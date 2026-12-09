"""Neon Postgres, Neon Object Storage, and Firebase ID token verification helpers."""
import base64
import html
import json
import os
import smtplib
import ssl
import threading
import uuid
from datetime import datetime, timezone
from email.message import EmailMessage
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse

import boto3
import psycopg
from botocore.config import Config
from dotenv import load_dotenv
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as firebase_id_token

_BASE_DIR = Path(__file__).resolve().parent
load_dotenv(_BASE_DIR / ".env")

DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
FIREBASE_PROJECT_ID = os.environ.get("FIREBASE_PROJECT_ID", "").strip()
FIREBASE_SERVICE_ACCOUNT_PATH = os.environ.get("FIREBASE_SERVICE_ACCOUNT_PATH", "").strip()
FIREBASE_SERVICE_ACCOUNT_JSON = os.environ.get("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
AWS_ENDPOINT_URL_S3 = os.environ.get("AWS_ENDPOINT_URL_S3", "").strip()
AWS_REGION = os.environ.get("AWS_REGION", "ap-southeast-1").strip()
AWS_ACCESS_KEY_ID = os.environ.get("AWS_ACCESS_KEY_ID", "").strip()
AWS_SECRET_ACCESS_KEY = os.environ.get("AWS_SECRET_ACCESS_KEY", "").strip()
NEON_STORAGE_BUCKET = os.environ.get("NEON_STORAGE_BUCKET", "scan-objects").strip()

SMTP_HOST = os.environ.get("SMTP_HOST", "smtp.gmail.com").strip()
SMTP_PORT = int(os.environ.get("SMTP_PORT", "465") or "465")
SMTP_USER = os.environ.get("SMTP_USER", "").strip()
SMTP_PASS = os.environ.get("SMTP_PASS", "").strip().replace(" ", "")
SMTP_FROM = os.environ.get("SMTP_FROM", "").strip() or (f"DermaAI Care Team <{SMTP_USER}>" if SMTP_USER else "")
GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "").strip()
ADMIN_EMAILS = {
    e.strip().lower()
    for e in (os.environ.get("ADMIN_EMAILS") or SMTP_USER or "").split(",")
    if e.strip() and "@" in e
}

_GOOGLE_REQ = google_requests.Request()
_SCHEMA_LOCK = threading.Lock()
_SCHEMA_READY = False
_FB_ADMIN_LOCK = threading.Lock()
_FB_ADMIN_APP = None


def ensure_schema() -> None:
    """Create Neon Postgres vault tables and indexes idempotently once per process."""
    global _SCHEMA_READY
    if _SCHEMA_READY or not DATABASE_URL:
        return
    with _SCHEMA_LOCK:
        if _SCHEMA_READY:
            return
        ddl_statements = (
            """
            CREATE TABLE IF NOT EXISTS app_users (
              uid TEXT PRIMARY KEY,
              display_name TEXT NOT NULL DEFAULT '',
              email TEXT NOT NULL DEFAULT '',
              photo_url TEXT NOT NULL DEFAULT '',
              updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS scans (
              id TEXT PRIMARY KEY,
              uid TEXT NOT NULL,
              top_class TEXT NOT NULL,
              risk_tier TEXT NOT NULL,
              risk_label TEXT NOT NULL DEFAULT '',
              confidence DOUBLE PRECISION NOT NULL,
              red_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
              scores JSONB NOT NULL DEFAULT '[]'::jsonb,
              notes TEXT NOT NULL DEFAULT '',
              clinic_name TEXT NOT NULL DEFAULT '',
              image_key TEXT NOT NULL DEFAULT '',
              heat_key TEXT NOT NULL DEFAULT '',
              thumbnail TEXT NOT NULL DEFAULT '',
              created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """,
            "CREATE INDEX IF NOT EXISTS scans_uid_created_idx ON scans (uid, created_at DESC)",
            """
            CREATE TABLE IF NOT EXISTS prescriptions (
              id TEXT PRIMARY KEY,
              uid TEXT NOT NULL,
              doctor_name TEXT NOT NULL,
              clinic_name TEXT NOT NULL DEFAULT '',
              visit_date TEXT NOT NULL,
              condition TEXT NOT NULL DEFAULT '',
              medications JSONB NOT NULL DEFAULT '[]'::jsonb,
              follow_up_date TEXT NOT NULL DEFAULT '',
              notes TEXT NOT NULL DEFAULT '',
              scan_id TEXT NOT NULL DEFAULT '',
              created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """,
            "CREATE INDEX IF NOT EXISTS prescriptions_uid_created_idx ON prescriptions (uid, created_at DESC)",
            """
            CREATE TABLE IF NOT EXISTS saved_doctors (
              id TEXT PRIMARY KEY,
              uid TEXT NOT NULL,
              name TEXT NOT NULL,
              lat DOUBLE PRECISION NOT NULL,
              lon DOUBLE PRECISION NOT NULL,
              phone TEXT NOT NULL DEFAULT '',
              skin BOOLEAN NOT NULL DEFAULT FALSE,
              saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
              UNIQUE (uid, name)
            )
            """,
            "CREATE INDEX IF NOT EXISTS saved_doctors_uid_idx ON saved_doctors (uid, saved_at DESC)",
            "ALTER TABLE scans ADD COLUMN IF NOT EXISTS spot_label TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE scans ADD COLUMN IF NOT EXISTS triggers JSONB NOT NULL DEFAULT '[]'::jsonb",
            "ALTER TABLE scans ADD COLUMN IF NOT EXISTS urgency_window TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS outcome TEXT NOT NULL DEFAULT 'ongoing'",
            "ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS follow_up_time TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS reminder_minutes INTEGER NOT NULL DEFAULT 1440",
            "ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS report_name TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS report_key TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS report_data TEXT NOT NULL DEFAULT ''",
            """
            CREATE TABLE IF NOT EXISTS user_settings (
              uid TEXT PRIMARY KEY,
              full_name TEXT NOT NULL DEFAULT '',
              phone TEXT NOT NULL DEFAULT '',
              email TEXT NOT NULL DEFAULT '',
              groq_api_key TEXT NOT NULL DEFAULT '',
              extra_api_keys JSONB NOT NULL DEFAULT '{}'::jsonb,
              updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS platform_config (
              config_key TEXT PRIMARY KEY,
              config_value TEXT NOT NULL DEFAULT '',
              updated_by TEXT NOT NULL DEFAULT '',
              updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """,
        )
        with psycopg.connect(DATABASE_URL) as conn:
            with conn.cursor() as cur:
                for stmt in ddl_statements:
                    cur.execute(stmt)
        _SCHEMA_READY = True


def is_smtp_configured() -> bool:
    return bool(SMTP_HOST and SMTP_USER and SMTP_PASS)


def _find_service_account_path() -> Path | None:
    if FIREBASE_SERVICE_ACCOUNT_PATH:
        p = Path(FIREBASE_SERVICE_ACCOUNT_PATH)
        if not p.is_absolute():
            p = _BASE_DIR / p
        if p.is_file():
            return p
    for candidate_glob in ("*firebase-adminsdk*.json", ".firebase-admin.json", "service-account*.json"):
        matches = sorted(_BASE_DIR.glob(candidate_glob))
        if matches:
            return matches[0]
    return None


def _parse_service_account_json() -> dict | None:
    if not FIREBASE_SERVICE_ACCOUNT_JSON:
        return None
    try:
        parsed = json.loads(FIREBASE_SERVICE_ACCOUNT_JSON)
        return parsed if isinstance(parsed, dict) and parsed.get("private_key") else None
    except Exception:
        return None


def is_firebase_admin_configured() -> bool:
    return _parse_service_account_json() is not None or _find_service_account_path() is not None


def is_custom_reset_email_configured() -> bool:
    return is_smtp_configured() and is_firebase_admin_configured()


def _get_firebase_admin_auth():
    global _FB_ADMIN_APP
    import firebase_admin
    from firebase_admin import auth as fb_auth, credentials

    with _FB_ADMIN_LOCK:
        if _FB_ADMIN_APP is None:
            sa_dict = _parse_service_account_json()
            if sa_dict is not None:
                cred = credentials.Certificate(sa_dict)
            else:
                sa_path = _find_service_account_path()
                if not sa_path:
                    raise RuntimeError("Firebase service account JSON not configured.")
                cred = credentials.Certificate(str(sa_path))
            try:
                _FB_ADMIN_APP = firebase_admin.get_app()
            except ValueError:
                _FB_ADMIN_APP = firebase_admin.initialize_app(cred)
    return fb_auth


def _send_html_email(to_email: str, subject: str, html_body: str, text_body: str) -> None:
    if not is_smtp_configured():
        raise RuntimeError("SMTP settings are not configured.")
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = SMTP_FROM or SMTP_USER
    msg["To"] = to_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    if SMTP_PORT == 465:
        with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, context=ssl.create_default_context(), timeout=15) as server:
            server.login(SMTP_USER, SMTP_PASS)
            server.send_message(msg)
    else:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15) as server:
            server.starttls(context=ssl.create_default_context())
            server.login(SMTP_USER, SMTP_PASS)
            server.send_message(msg)


def _brand_email_html(title: str, intro: str, cta_label: str, cta_url: str, footer_note: str) -> str:
    safe_title = html.escape(title)
    safe_intro = html.escape(intro)
    safe_cta = html.escape(cta_label)
    safe_url = html.escape(cta_url, quote=True)
    safe_footer = html.escape(footer_note)
    return f"""<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#020406;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:520px;margin:0 auto;background:#070c10;border:1px solid rgba(255,255,255,0.14);border-radius:20px;padding:28px;">
    <p style="margin:0 0 10px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#2dd4bf;font-weight:700;">DermaAI · Clinical Skin Triage</p>
    <h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#ffffff;">{safe_title}</h1>
    <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#cbd5e1;">{safe_intro}</p>
    <a href="{safe_url}" style="display:inline-block;padding:12px 22px;border-radius:12px;background:#0f766e;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;">{safe_cta}</a>
    <p style="margin:22px 0 0;font-size:12px;line-height:1.5;color:#94a3b8;">{safe_footer}</p>
  </div>
</body>
</html>"""


def send_custom_password_reset_email(email: str, origin: str) -> str:
    """Generate Firebase reset oobCode via Admin SDK and send branded link directly to /auth/action."""
    clean_email = email.strip()
    if "@" not in clean_email or len(clean_email) > 160:
        raise ValueError("Enter a valid email address.")
    if not is_custom_reset_email_configured():
        raise RuntimeError("Custom reset email requires SMTP_* and Firebase service account JSON.")

    fb_auth = _get_firebase_admin_auth()
    clean_origin = origin.rstrip("/")
    generated = fb_auth.generate_password_reset_link(clean_email)
    parsed = urlparse(generated)
    qs = parse_qs(parsed.query)
    oob_code = (qs.get("oobCode") or [""])[0]
    if not oob_code:
        raise RuntimeError("Could not extract password reset code.")

    action_url = f"{clean_origin}/auth/action?{urlencode({'mode': 'resetPassword', 'oobCode': oob_code})}"
    subject = "Reset your DermaAI Vault password"
    intro = (
        "Click the button below to open your encrypted DermaAI password reset screen "
        "and choose a strong 8+ character password."
    )
    footer = (
        "If you did not request a password reset, you can safely ignore this email. "
        f"Direct link: {action_url}"
    )
    html_body = _brand_email_html("Reset your password", intro, "Reset DermaAI Password", action_url, footer)
    text_body = f"{intro}\n\nReset Password: {action_url}\n\n{footer}"
    _send_html_email(clean_email, subject, html_body, text_body)
    return action_url


def _send_welcome_async(display_name: str, email: str, app_origin: str = "") -> None:
    if not is_smtp_configured() or "@" not in email:
        return
    def _worker():
        try:
            name = display_name.strip() or "Patient"
            url = app_origin.rstrip("/") or "https://mini-project-49c95.firebaseapp.com"
            html_body = _brand_email_html(
                f"Welcome to DermaAI, {name}",
                "Your private skin-triage history, Grad-CAM comparisons, and lost-prescription vault are synced and ready.",
                "Open DermaAI Vault",
                url,
                "Educational AI screening aid only — always consult a licensed dermatologist for clinical decisions.",
            )
            text_body = f"Welcome to DermaAI, {name}. Open your vault at {url}."
            _send_html_email(email, "Welcome to your DermaAI Vault", html_body, text_body)
        except Exception:
            pass
    threading.Thread(target=_worker, daemon=True).start()


def send_followup_reminder_email(
    to_email: str,
    doctor_name: str,
    clinic_name: str,
    follow_up_date: str,
    follow_up_time: str,
    app_origin: str = "",
) -> None:
    """Send a strictly transactional dermatology check-up reminder to the signed-in user's email."""
    clean_email = to_email.strip()
    if "@" not in clean_email or len(clean_email) > 160:
        raise ValueError("Verified email address required for follow-up reminder.")
    if not is_smtp_configured():
        raise RuntimeError("Email reminders require SMTP configuration.")
    doc = (doctor_name or "your dermatologist").strip()[:100]
    clinic = f" at {clinic_name.strip()[:120]}" if clinic_name and clinic_name.strip() else ""
    url = app_origin.rstrip("/") or "https://mini-project-49c95.firebaseapp.com"
    subject = f"DermaAI Skin Check-Up Reminder: {follow_up_date} ({follow_up_time or '10:00'})"
    intro = (
        f"Reminder for your upcoming dermatology skin spot follow-up with {doc}{clinic} "
        f"on {follow_up_date} at {follow_up_time or '10:00'}. "
        "Remember to avoid heavy makeup on the examined skin area and carry your Day-1 scan comparison."
    )
    footer = (
        "You requested this check-up reminder from DermaAI Calendar. "
        "Educational screening aid only — consult your dermatologist for medical decisions."
    )
    html_body = _brand_email_html("Dermatology Check-Up Reminder", intro, "Open DermaAI Calendar", url, footer)
    text_body = f"{intro}\n\nOpen DermaAI: {url}\n\n{footer}"
    _send_html_email(clean_email, subject, html_body, text_body)


def is_neon_configured() -> bool:
    return bool(DATABASE_URL and FIREBASE_PROJECT_ID)


def is_storage_configured() -> bool:
    return bool(
        AWS_ENDPOINT_URL_S3
        and AWS_ACCESS_KEY_ID
        and AWS_SECRET_ACCESS_KEY
        and NEON_STORAGE_BUCKET
    )


def _s3_client():
    if not is_storage_configured():
        return None
    return boto3.client(
        "s3",
        endpoint_url=AWS_ENDPOINT_URL_S3,
        region_name=AWS_REGION,
        aws_access_key_id=AWS_ACCESS_KEY_ID,
        aws_secret_access_key=AWS_SECRET_ACCESS_KEY,
        config=Config(s3={"addressing_style": "path"}, signature_version="s3v4"),
    )


def verify_bearer_token(auth_header: str | None) -> tuple[str, dict]:
    """Verify Firebase ID token from Authorization: Bearer <jwt> and return (uid, claims)."""
    if not FIREBASE_PROJECT_ID:
        raise ValueError("Firebase project ID is not configured on the server.")
    if not auth_header or not auth_header.startswith("Bearer "):
        raise ValueError("Missing or invalid Authorization header.")
    token = auth_header.split(" ", 1)[1].strip()
    if not token:
        raise ValueError("Empty authentication token.")
    claims = firebase_id_token.verify_firebase_token(
        token, _GOOGLE_REQ, audience=FIREBASE_PROJECT_ID
    )
    uid = claims.get("user_id") or claims.get("sub")
    if not uid or not isinstance(uid, str):
        raise ValueError("Invalid token subject.")
    return uid, claims


def _decode_data_url_image(data_url: str) -> tuple[bytes, str] | None:
    if not data_url or not data_url.startswith("data:image/"):
        return None
    try:
        header, b64 = data_url.split(",", 1)
        mime = header.split(";")[0].replace("data:", "")
        if mime not in {"image/png", "image/jpeg"}:
            return None
        raw = base64.b64decode(b64, validate=True)
        if len(raw) > 2 * 1024 * 1024:
            return None
        return raw, mime
    except Exception:
        return None


def _presign_get(s3, key: str) -> str:
    if not s3 or not key:
        return ""
    try:
        return s3.generate_presigned_url(
            "get_object",
            Params={"Bucket": NEON_STORAGE_BUCKET, "Key": key},
            ExpiresIn=3600,
        )
    except Exception:
        return ""


def _upload_data_url(s3, key: str, data_url: str) -> str:
    if not s3:
        return ""
    parsed = _decode_data_url_image(data_url)
    if not parsed:
        return ""
    raw, mime = parsed
    try:
        s3.put_object(
            Bucket=NEON_STORAGE_BUCKET,
            Key=key,
            Body=raw,
            ContentType=mime,
        )
        return key
    except Exception:
        return ""


def upsert_user_profile(
    uid: str, display_name: str, email: str, photo_url: str, origin: str = ""
) -> None:
    if not DATABASE_URL:
        return
    ensure_schema()
    inserted = False
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO app_users (uid, display_name, email, photo_url, updated_at)
                VALUES (%s, %s, %s, %s, NOW())
                ON CONFLICT (uid) DO UPDATE SET
                  display_name = EXCLUDED.display_name,
                  email = EXCLUDED.email,
                  photo_url = EXCLUDED.photo_url,
                  updated_at = NOW()
                RETURNING (xmax = 0)
                """,
                (uid, display_name[:120], email[:160], photo_url[:500]),
            )
            row = cur.fetchone()
            inserted = bool(row and row[0])
    if inserted and email:
        _send_welcome_async(display_name, email, origin)


def list_user_scans(uid: str) -> list[dict]:
    if not DATABASE_URL:
        return []
    ensure_schema()
    s3 = _s3_client()
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, uid, top_class, risk_tier, risk_label, confidence,
                       red_flags, scores, notes, clinic_name, image_key, heat_key,
                       thumbnail, spot_label, triggers, urgency_window, created_at
                FROM scans
                WHERE uid = %s
                ORDER BY created_at DESC
                LIMIT 50
                """,
                (uid,),
            )
            rows = cur.fetchall()
    out = []
    for row in rows:
        (
            scan_id,
            row_uid,
            top_class,
            risk_tier,
            risk_label,
            confidence,
            red_flags,
            scores,
            notes,
            clinic_name,
            image_key,
            heat_key,
            thumbnail,
            spot_label,
            triggers,
            urgency_window,
            created_at,
        ) = row
        out.append(
            {
                "id": scan_id,
                "uid": row_uid,
                "topClass": top_class,
                "riskTier": risk_tier,
                "riskLabel": risk_label,
                "confidence": float(confidence),
                "redFlags": red_flags or [],
                "scores": scores or [],
                "notes": notes or "",
                "clinicName": clinic_name or "",
                "thumbnail": thumbnail or "",
                "spotLabel": spot_label or "",
                "triggers": triggers or [],
                "urgencyWindow": urgency_window or "",
                "imageUrl": _presign_get(s3, image_key or ""),
                "heatUrl": _presign_get(s3, heat_key or ""),
                "createdAt": created_at.isoformat() if hasattr(created_at, "isoformat") else str(created_at),
            }
        )
    return out


def create_user_scan(uid: str, body: dict) -> dict:
    if not DATABASE_URL:
        raise RuntimeError("Neon database is not configured.")
    ensure_schema()
    scan_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    top_class = str(body.get("topClass", "")).strip()[:100]
    risk_tier = str(body.get("riskTier", "moderate")).strip()
    if risk_tier not in {"high", "moderate", "low"}:
        risk_tier = "moderate"
    risk_label = str(body.get("riskLabel", ""))[:140]
    confidence = min(1.0, max(0.0, float(body.get("confidence", 0.0))))
    red_flags = [str(x)[:120] for x in (body.get("redFlags") or [])[:5]]
    scores = [
        {"name": str(s.get("name", ""))[:100], "score": min(1.0, max(0.0, float(s.get("score", 0.0))))}
        for s in (body.get("scores") or [])[:9]
        if isinstance(s, dict)
    ]
    notes = str(body.get("notes") or "")[:1000]
    clinic_name = str(body.get("clinicName") or "")[:150]
    thumbnail = str(body.get("thumbnail") or "")[:150000]
    spot_label = str(body.get("spotLabel") or "").strip()[:80]
    triggers = [str(t)[:60] for t in (body.get("triggers") or [])[:8]]
    urgency_window = str(body.get("urgencyWindow") or "")[:120]

    if not top_class:
        raise ValueError("topClass is required.")

    s3 = _s3_client()
    image_key = _upload_data_url(
        s3, f"scans/{uid}/{scan_id}/crop.png", str(body.get("shownDataUrl") or "")
    )
    heat_key = _upload_data_url(
        s3, f"scans/{uid}/{scan_id}/heat.png", str(body.get("heatDataUrl") or "")
    )

    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO scans (
                  id, uid, top_class, risk_tier, risk_label, confidence,
                  red_flags, scores, notes, clinic_name, image_key, heat_key,
                  thumbnail, spot_label, triggers, urgency_window, created_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb, %s::jsonb, %s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s)
                """,
                (
                    scan_id,
                    uid,
                    top_class,
                    risk_tier,
                    risk_label,
                    confidence,
                    json.dumps(red_flags),
                    json.dumps(scores),
                    notes,
                    clinic_name,
                    image_key,
                    heat_key,
                    thumbnail,
                    spot_label,
                    json.dumps(triggers),
                    urgency_window,
                    now,
                ),
            )

    return {
        "id": scan_id,
        "uid": uid,
        "topClass": top_class,
        "riskTier": risk_tier,
        "riskLabel": risk_label,
        "confidence": confidence,
        "redFlags": red_flags,
        "scores": scores,
        "notes": notes,
        "clinicName": clinic_name,
        "thumbnail": thumbnail,
        "spotLabel": spot_label,
        "triggers": triggers,
        "urgencyWindow": urgency_window,
        "imageUrl": _presign_get(s3, image_key),
        "heatUrl": _presign_get(s3, heat_key),
        "createdAt": now.isoformat(),
    }


def delete_user_scan(uid: str, scan_id: str) -> None:
    if not DATABASE_URL:
        return
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM scans WHERE id = %s AND uid = %s RETURNING image_key, heat_key",
                (scan_id, uid),
            )
            deleted = cur.fetchone()
    if deleted:
        s3 = _s3_client()
        if s3:
            for key in deleted:
                if key:
                    try:
                        s3.delete_object(Bucket=NEON_STORAGE_BUCKET, Key=key)
                    except Exception:
                        pass


def _decode_data_url_report(data_url: str) -> tuple[bytes, str] | None:
    if not data_url or not data_url.startswith("data:"):
        return None
    try:
        header, b64 = data_url.split(",", 1)
        mime = header.split(";")[0].replace("data:", "").strip().lower()
        if mime == "image/jpg":
            mime = "image/jpeg"
        if mime not in {"application/pdf", "image/png", "image/jpeg", "image/webp"}:
            return None
        raw = base64.b64decode(b64, validate=True)
        if len(raw) > 4 * 1024 * 1024:
            return None
        return raw, mime
    except Exception:
        return None


def _upload_report_data_url(s3, key: str, data_url: str) -> str:
    if not s3:
        return ""
    parsed = _decode_data_url_report(data_url)
    if not parsed:
        return ""
    raw, mime = parsed
    try:
        s3.put_object(
            Bucket=NEON_STORAGE_BUCKET,
            Key=key,
            Body=raw,
            ContentType=mime,
        )
        return key
    except Exception:
        return ""


def _infer_report_mime(report_name: str, report_url: str) -> str:
    if report_url.startswith("data:"):
        return report_url.split(";", 1)[0].replace("data:", "").strip().lower()
    low = (report_name or "").lower()
    if low.endswith(".pdf"):
        return "application/pdf"
    if low.endswith(".png"):
        return "image/png"
    if low.endswith(".webp"):
        return "image/webp"
    if low.endswith(".jpg") or low.endswith(".jpeg"):
        return "image/jpeg"
    return ""


def _normalize_rx_row(row, s3=None) -> dict:
    (
        rx_id,
        row_uid,
        doctor_name,
        clinic_name,
        visit_date,
        condition,
        medications,
        follow_up_date,
        follow_up_time,
        reminder_minutes,
        outcome,
        notes,
        scan_id,
        report_name,
        report_key,
        report_data,
        created_at,
    ) = row
    report_url = _presign_get(s3, report_key) or (report_data or "")
    clean_report_name = report_name or ""
    return {
        "id": rx_id,
        "uid": row_uid,
        "doctorName": doctor_name,
        "clinicName": clinic_name or "",
        "visitDate": visit_date,
        "condition": condition or "",
        "medications": medications or [],
        "followUpDate": follow_up_date or "",
        "followUpTime": follow_up_time or "",
        "reminderMinutes": int(reminder_minutes) if reminder_minutes is not None else 1440,
        "outcome": outcome if outcome in {"helped", "irritated", "ongoing"} else "ongoing",
        "notes": notes or "",
        "scanId": scan_id or "",
        "reportName": clean_report_name,
        "reportUrl": report_url,
        "reportMime": _infer_report_mime(clean_report_name, report_url),
        "createdAt": created_at.isoformat() if hasattr(created_at, "isoformat") else str(created_at),
    }


def list_user_prescriptions(uid: str) -> list[dict]:
    if not DATABASE_URL:
        return []
    ensure_schema()
    s3 = _s3_client()
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, uid, doctor_name, clinic_name, visit_date, condition,
                       medications, follow_up_date, follow_up_time, reminder_minutes,
                       outcome, notes, scan_id, report_name, report_key, report_data, created_at
                FROM prescriptions
                WHERE uid = %s
                ORDER BY created_at DESC
                LIMIT 100
                """,
                (uid,),
            )
            rows = cur.fetchall()
    return [_normalize_rx_row(row, s3=s3) for row in rows]


def create_user_prescription(uid: str, body: dict) -> dict:
    if not DATABASE_URL:
        raise RuntimeError("Neon database is not configured.")
    ensure_schema()
    rx_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    doctor_name = str(body.get("doctorName", "")).strip()[:120]
    visit_date = str(body.get("visitDate", "")).strip()[:40]
    meds_raw = body.get("medications") or []
    medications = []
    for m in meds_raw[:20]:
        if isinstance(m, dict) and str(m.get("name", "")).strip():
            medications.append(
                {
                    "name": str(m.get("name", "")).strip()[:120],
                    "dosage": str(m.get("dosage", "")).strip()[:80],
                    "frequency": str(m.get("frequency", "")).strip()[:80],
                    "duration": str(m.get("duration", "")).strip()[:80],
                    "instructions": str(m.get("instructions", "")).strip()[:240],
                }
            )
    if not doctor_name or not visit_date or not medications:
        raise ValueError("doctorName, visitDate, and at least one medication are required.")

    clinic_name = str(body.get("clinicName") or "")[:150]
    condition = str(body.get("condition") or "")[:120]
    follow_up_date = str(body.get("followUpDate") or "")[:40]
    follow_up_time = str(body.get("followUpTime") or "")[:20]
    reminder_minutes = max(0, min(10080, int(body.get("reminderMinutes") or 1440)))
    outcome = str(body.get("outcome") or "ongoing").strip()
    if outcome not in {"helped", "irritated", "ongoing"}:
        outcome = "ongoing"
    notes = str(body.get("notes") or "")[:2000]
    scan_id = str(body.get("scanId") or "")[:120]

    report_name = str(body.get("reportName") or "").strip()[:180]
    raw_report_url = str(body.get("reportDataUrl") or "").strip()
    parsed_report = _decode_data_url_report(raw_report_url)
    s3 = _s3_client() if parsed_report else None
    report_key = ""
    report_data = ""
    report_mime = ""
    if parsed_report:
        _, report_mime = parsed_report
        ext = "pdf" if report_mime == "application/pdf" else report_mime.split("/")[-1]
        if ext == "jpeg":
            ext = "jpg"
        report_key = _upload_report_data_url(s3, f"prescriptions/{uid}/{rx_id}/report.{ext}", raw_report_url)
        if not report_key:
            report_data = raw_report_url

    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO prescriptions (
                  id, uid, doctor_name, clinic_name, visit_date, condition,
                  medications, follow_up_date, follow_up_time, reminder_minutes,
                  outcome, notes, scan_id, report_name, report_key, report_data, created_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    rx_id,
                    uid,
                    doctor_name,
                    clinic_name,
                    visit_date,
                    condition,
                    json.dumps(medications),
                    follow_up_date,
                    follow_up_time,
                    reminder_minutes,
                    outcome,
                    notes,
                    scan_id,
                    report_name,
                    report_key,
                    report_data,
                    now,
                ),
            )

    report_url = _presign_get(s3, report_key) or report_data
    return {
        "id": rx_id,
        "uid": uid,
        "doctorName": doctor_name,
        "clinicName": clinic_name,
        "visitDate": visit_date,
        "condition": condition,
        "medications": medications,
        "followUpDate": follow_up_date,
        "followUpTime": follow_up_time,
        "reminderMinutes": reminder_minutes,
        "outcome": outcome,
        "notes": notes,
        "scanId": scan_id,
        "reportName": report_name,
        "reportUrl": report_url,
        "reportMime": report_mime or _infer_report_mime(report_name, report_url),
        "createdAt": now.isoformat(),
    }


def update_user_prescription(uid: str, rx_id: str, body: dict) -> dict | None:
    if not DATABASE_URL:
        return None
    ensure_schema()
    s3 = _s3_client()
    updates: list[str] = []
    params: list = []
    if "outcome" in body:
        outcome = str(body["outcome"]).strip()
        if outcome in {"helped", "irritated", "ongoing"}:
            updates.append("outcome = %s")
            params.append(outcome)
    if "followUpDate" in body:
        updates.append("follow_up_date = %s")
        params.append(str(body["followUpDate"] or "")[:40])
    if "followUpTime" in body:
        updates.append("follow_up_time = %s")
        params.append(str(body["followUpTime"] or "")[:20])
    if "reminderMinutes" in body:
        updates.append("reminder_minutes = %s")
        params.append(max(0, min(10080, int(body["reminderMinutes"] or 1440))))
    if not updates:
        raise ValueError("No valid fields to update.")

    params.extend([rx_id, uid])
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                UPDATE prescriptions
                SET {", ".join(updates)}
                WHERE id = %s AND uid = %s
                RETURNING id, uid, doctor_name, clinic_name, visit_date, condition,
                          medications, follow_up_date, follow_up_time, reminder_minutes,
                          outcome, notes, scan_id, report_name, report_key, report_data, created_at
                """,
                params,
            )
            row = cur.fetchone()
    return _normalize_rx_row(row, s3=s3) if row else None


def delete_user_prescription(uid: str, rx_id: str) -> None:
    if not DATABASE_URL:
        return
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM prescriptions WHERE id = %s AND uid = %s RETURNING report_key",
                (rx_id, uid),
            )
            deleted = cur.fetchone()
    if deleted and deleted[0]:
        s3 = _s3_client()
        if s3:
            try:
                s3.delete_object(Bucket=NEON_STORAGE_BUCKET, Key=deleted[0])
            except Exception:
                pass


def list_user_doctors(uid: str) -> list[dict]:
    if not DATABASE_URL:
        return []
    ensure_schema()
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, uid, name, lat, lon, phone, skin, saved_at
                FROM saved_doctors
                WHERE uid = %s
                ORDER BY saved_at DESC
                LIMIT 50
                """,
                (uid,),
            )
            rows = cur.fetchall()
    return [
        {
            "id": r[0],
            "uid": r[1],
            "name": r[2],
            "lat": float(r[3]),
            "lon": float(r[4]),
            "phone": r[5] or "",
            "skin": bool(r[6]),
            "savedAt": r[7].isoformat() if hasattr(r[7], "isoformat") else str(r[7]),
        }
        for r in rows
    ]


def save_user_doctor(uid: str, body: dict) -> dict:
    if not DATABASE_URL:
        raise RuntimeError("Neon database is not configured.")
    ensure_schema()
    doc_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    name = str(body.get("name", "")).strip()[:150]
    if not name:
        raise ValueError("Doctor name is required.")
    lat = float(body["lat"])
    lon = float(body["lon"])
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise ValueError("Invalid coordinates.")
    phone = str(body.get("phone") or "")[:50]
    skin = bool(body.get("skin", False))

    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO saved_doctors (id, uid, name, lat, lon, phone, skin, saved_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (uid, name) DO UPDATE SET
                  lat = EXCLUDED.lat,
                  lon = EXCLUDED.lon,
                  phone = EXCLUDED.phone,
                  skin = EXCLUDED.skin,
                  saved_at = EXCLUDED.saved_at
                RETURNING id
                """,
                (doc_id, uid, name, lat, lon, phone, skin, now),
            )
            row = cur.fetchone()
            actual_id = row[0] if row else doc_id

    return {
        "id": actual_id,
        "uid": uid,
        "name": name,
        "lat": lat,
        "lon": lon,
        "phone": phone,
        "skin": skin,
        "savedAt": now.isoformat(),
    }


def delete_user_doctor(uid: str, doc_id: str) -> None:
    if not DATABASE_URL:
        return
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM saved_doctors WHERE id = %s AND uid = %s", (doc_id, uid))


def mask_secret_key(raw: str) -> str:
    clean = (raw or "").strip()
    if not clean:
        return ""
    if len(clean) <= 8:
        return "••••"
    prefix = clean[:4] if clean.startswith(("gsk_", "hf_", "sk-", "AIza")) else ""
    return f"{prefix}••••{clean[-4:]}"


def is_admin_claims(claims: dict | None) -> bool:
    if not isinstance(claims, dict) or not ADMIN_EMAILS:
        return False
    email = str(claims.get("email") or "").strip().lower()
    if not email or email not in ADMIN_EMAILS:
        return False
    # Accept Firebase-verified emails or explicitly listed dev emails
    if claims.get("email_verified") is False:
        return False
    return True


def _read_platform_config_map() -> dict[str, str]:
    if not DATABASE_URL:
        return {}
    ensure_schema()
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT config_key, config_value FROM platform_config")
            return {str(r[0]): str(r[1] or "") for r in cur.fetchall()}


def get_platform_ai_status(include_admin_mask: bool = False) -> dict:
    cfg = _read_platform_config_map() if DATABASE_URL else {}
    db_key = (cfg.get("admin_groq_api_key") or "").strip()
    shared_raw = cfg.get("shared_ai_enabled", "true").strip().lower()
    shared_enabled = shared_raw != "false"
    effective_admin_key = (db_key if shared_enabled else "") or GROQ_API_KEY
    out = {
        "sharedAiAvailable": bool(effective_admin_key),
        "sharedAiEnabled": shared_enabled,
    }
    if include_admin_mask:
        out["adminHasGroqKey"] = bool(db_key or GROQ_API_KEY)
        out["adminGroqMask"] = mask_secret_key(db_key or GROQ_API_KEY)
    return out


def save_admin_groq_config(
    admin_email: str,
    groq_key: str | None = None,
    clear: bool = False,
    shared_enabled: bool = True,
) -> dict:
    if not DATABASE_URL:
        raise RuntimeError("Neon database is not configured.")
    ensure_schema()
    now = datetime.now(timezone.utc)
    cfg = _read_platform_config_map()
    existing_key = (cfg.get("admin_groq_api_key") or "").strip()
    final_key = "" if clear else ((groq_key or "").strip()[:300] or existing_key)

    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            for k, v in (
                ("admin_groq_api_key", final_key),
                ("shared_ai_enabled", "true" if shared_enabled else "false"),
            ):
                cur.execute(
                    """
                    INSERT INTO platform_config (config_key, config_value, updated_by, updated_at)
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (config_key) DO UPDATE SET
                      config_value = EXCLUDED.config_value,
                      updated_by = EXCLUDED.updated_by,
                      updated_at = EXCLUDED.updated_at
                    """,
                    (k, v, admin_email[:160], now),
                )
    return get_platform_ai_status(include_admin_mask=True)


def get_user_settings_public(uid: str, claims: dict | None = None) -> dict:
    admin_flag = is_admin_claims(claims)
    platform_status = get_platform_ai_status(include_admin_mask=admin_flag)
    if not admin_flag or not DATABASE_URL:
        return {
            "fullName": "",
            "phone": "",
            "email": "",
            "hasGroqKey": bool(platform_status["sharedAiAvailable"]) if admin_flag else False,
            "groqKeyMask": "",
            "extraKeys": [],
            "updatedAt": "",
            "isAdmin": admin_flag,
            **platform_status,
        }
    ensure_schema()
    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT full_name, phone, email, groq_api_key, extra_api_keys, updated_at
                FROM user_settings
                WHERE uid = %s
                """,
                (uid,),
            )
            row = cur.fetchone()
    if not row:
        return {
            "fullName": "",
            "phone": "",
            "email": "",
            "hasGroqKey": bool(platform_status["sharedAiAvailable"]),
            "groqKeyMask": "",
            "extraKeys": [],
            "updatedAt": "",
            "isAdmin": admin_flag,
            **platform_status,
        }
    extra_raw = row[4] if isinstance(row[4], dict) else {}
    extra_keys = [
        {"label": str(k), "hasKey": bool(str(v).strip()), "mask": mask_secret_key(str(v))}
        for k, v in extra_raw.items()
        if str(v).strip()
    ]
    user_groq = (row[3] or "").strip()
    return {
        "fullName": row[0] or "",
        "phone": row[1] or "",
        "email": row[2] or "",
        "hasGroqKey": bool(user_groq or platform_status["sharedAiAvailable"]),
        "groqKeyMask": mask_secret_key(user_groq),
        "extraKeys": extra_keys,
        "updatedAt": row[5].isoformat() if hasattr(row[5], "isoformat") else str(row[5]),
        "isAdmin": admin_flag,
        **platform_status,
    }


def save_user_settings(uid: str, body: dict, claims: dict | None = None) -> dict:
    if not DATABASE_URL:
        raise RuntimeError("Neon database is not configured.")
    ensure_schema()
    full_name = str(body.get("fullName") or "").strip()[:120]
    phone = str(body.get("phone") or "").strip()[:40]
    email = str(body.get("email") or "").strip()[:160]
    clear_groq = bool(body.get("clearGroqKey", False))
    new_groq = str(body.get("groqApiKey") or "").strip()[:300]

    with psycopg.connect(DATABASE_URL) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT groq_api_key, extra_api_keys FROM user_settings WHERE uid = %s",
                (uid,),
            )
            existing = cur.fetchone()
            existing_groq = (existing[0] or "").strip() if existing else ""
            existing_extra = dict(existing[1]) if existing and isinstance(existing[1], dict) else {}

            final_groq = "" if clear_groq else (new_groq or existing_groq)

            extra_updates = body.get("extraApiKeys")
            if isinstance(extra_updates, list):
                for item in extra_updates[:15]:
                    if not isinstance(item, dict):
                        continue
                    label = str(item.get("label") or "").strip()[:60]
                    if not label:
                        continue
                    if item.get("clear"):
                        existing_extra.pop(label, None)
                    else:
                        val = str(item.get("value") or "").strip()[:300]
                        if val:
                            existing_extra[label] = val

            now = datetime.now(timezone.utc)
            cur.execute(
                """
                INSERT INTO user_settings (uid, full_name, phone, email, groq_api_key, extra_api_keys, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s)
                ON CONFLICT (uid) DO UPDATE SET
                  full_name = EXCLUDED.full_name,
                  phone = EXCLUDED.phone,
                  email = EXCLUDED.email,
                  groq_api_key = EXCLUDED.groq_api_key,
                  extra_api_keys = EXCLUDED.extra_api_keys,
                  updated_at = EXCLUDED.updated_at
                """,
                (uid, full_name, phone, email, final_groq, json.dumps(existing_extra), now),
            )
    return get_user_settings_public(uid, claims)


def resolve_groq_api_key_with_source(uid: str | None) -> tuple[str, str]:
    if uid and DATABASE_URL:
        try:
            ensure_schema()
            with psycopg.connect(DATABASE_URL) as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT groq_api_key FROM user_settings WHERE uid = %s", (uid,))
                    row = cur.fetchone()
                    if row and (row[0] or "").strip():
                        return row[0].strip(), "user"
        except Exception:
            pass
    try:
        cfg = _read_platform_config_map() if DATABASE_URL else {}
        if cfg.get("shared_ai_enabled", "true").strip().lower() != "false":
            admin_key = (cfg.get("admin_groq_api_key") or "").strip()
            if admin_key:
                return admin_key, "admin"
    except Exception:
        pass
    if GROQ_API_KEY:
        return GROQ_API_KEY, "admin"
    return "", "none"


def resolve_groq_api_key(uid: str | None) -> str:
    key, _ = resolve_groq_api_key_with_source(uid)
    return key
