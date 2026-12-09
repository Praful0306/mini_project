"""Redesigned web front end for AI-Based Skin Disease Detection. Runs locally."""
import base64
import functools
import io
import json
import math
import os
import re
import threading
import urllib.parse
from pathlib import Path

import requests
import torch
from flask import Flask, jsonify, request, send_from_directory
from PIL import Image, ImageOps
from torch import nn
from torchvision import models, transforms

import neon_vault

Image.MAX_IMAGE_PIXELS = 25_000_000

MODEL_FILE = Path(__file__).parent / "skin_model_clean.pt"
if not MODEL_FILE.exists():
    _alt_model = Path(__file__).resolve().parent.parent / "skin_project" / "skin_model_clean.pt"
    if _alt_model.exists():
        MODEL_FILE = _alt_model

# Load the model once, when the app starts
saved = torch.load(MODEL_FILE, map_location="cpu", weights_only=True)
CLASSES = saved["classes"]
model = models.efficientnet_b0()
model.classifier[1] = nn.Linear(model.classifier[1].in_features, len(CLASSES))
model.load_state_dict(saved["state"])
model.eval()
for p in model.parameters():
    p.requires_grad_(False)

INFER_LOCK = threading.Lock()
HIGH_RISK_CLASSES = {"Melanoma", "Squamous cell carcinoma", "Actinic keratosis"}

prepare = transforms.Compose([
    transforms.Resize(256),
    transforms.CenterCrop(224),
    transforms.ToTensor(),
    transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
])

# Short general descriptions shown on the page
INFO = {
    "Actinic keratosis": "Rough, scaly patch caused by long-term sun exposure. It can turn into squamous cell carcinoma.",
    "Atopic Dermatitis": "A common form of eczema: dry, itchy, inflamed skin that tends to flare up. Not contagious.",
    "Benign keratosis": "A harmless skin growth, such as a seborrhoeic keratosis, common with age.",
    "Dermatofibroma": "A small, firm, harmless bump, often on the legs.",
    "Melanocytic nevus": "An ordinary mole. Usually harmless, but changes should be checked.",
    "Melanoma": "A serious skin cancer that can spread. Early medical care is very important.",
    "Squamous cell carcinoma": "A common skin cancer that needs medical treatment.",
    "Tinea Ringworm Candidiasis": "Fungal or yeast infections of the skin. Ringworm is caused by a fungus, not a worm.",
    "Vascular lesion": "A mark or growth made of blood vessels, such as a cherry angioma. Many are harmless.",
}

# General precautions. Check with a doctor before relying on any of them.
SUN = ["Use sunscreen of SPF 30 or higher and reapply it.",
       "Cover up with clothing and a hat, and limit sun from 11am to 3pm.",
       "Avoid sunbeds and sunlamps."]
LEAVE = "Do not cut, burn, squeeze or remove it yourself."
CHANGE = "See a doctor if it grows, changes colour or shape, bleeds, itches or hurts."
PRECAUTIONS = {
    "Actinic keratosis": SUN + ["Check your skin regularly.",
        "See a doctor about new patches, patches on the lips, or ones that bleed, grow or become tender."],
    "Atopic Dermatitis": ["Moisturise with an emollient at least twice a day.",
        "Avoid scratching, soap and your known triggers.",
        "Emollients make fabric catch fire more easily, so keep away from flames.",
        "Get urgent medical help if it is leaking, blistered, painful, swollen, spreading fast or comes with fever."],
    "Benign keratosis": [LEAVE, "Avoid scratching or rubbing it.", CHANGE],
    "Dermatofibroma": [LEAVE, "Take care when shaving around it.", CHANGE],
    "Melanocytic nevus": SUN + ["Check your moles regularly.", LEAVE, CHANGE],
    "Melanoma": ["See a dermatologist as soon as possible and follow the treatment plan.",
        LEAVE, "Do not rely on home remedies."] + SUN,
    "Squamous cell carcinoma": ["See a dermatologist soon and follow the treatment plan.",
        LEAVE, "Do not rely on home remedies."] + SUN,
    "Tinea Ringworm Candidiasis": ["Ask a pharmacist or doctor about antifungal treatment and start early.",
        "Do not share towels, combs or bedsheets, and wash them regularly.",
        "Do not scratch the rash.",
        "See a doctor if it is on the scalp, does not improve, or your immunity is weak (for example, diabetes)."],
    "Vascular lesion": [LEAVE, "Protect it from knocks and scratches. If it bleeds, press on it with a clean cloth.",
        "See a doctor if it bleeds repeatedly, grows quickly or changes."],
}

# Validation results of the clean model (rows = true, columns = predicted).
# Update these numbers if you train the model again.
MATRIX = [
    [14, 0, 0, 1, 0, 0, 5, 0, 0],
    [1, 17, 0, 0, 0, 0, 0, 3, 0],
    [1, 0, 19, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 18, 0, 1, 1, 0, 0],
    [1, 0, 0, 0, 19, 0, 0, 0, 0],
    [0, 0, 0, 0, 2, 16, 2, 0, 0],
    [8, 0, 0, 0, 0, 1, 11, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 20, 0],
    [0, 0, 0, 0, 1, 0, 0, 0, 19],
]


def performance():
    rows = []
    for i, name in enumerate(CLASSES):
        hit = MATRIX[i][i]
        total = sum(MATRIX[i])
        guessed = sum(r[i] for r in MATRIX)
        precision = hit / guessed if guessed else 0.0
        recall = hit / total if total else 0.0
        f1 = 2 * hit / (total + guessed) if (total + guessed) else 0.0
        rows.append({"name": name, "precision": precision, "recall": recall,
                     "f1": f1, "info": INFO.get(name, "")})
    correct = sum(MATRIX[i][i] for i in range(len(CLASSES)))
    count = sum(map(sum, MATRIX))
    macro_f1 = sum(r["f1"] for r in rows) / len(rows) if rows else 0.0
    return {"rows": rows, "matrix": MATRIX, "correct": correct, "count": count,
            "macro_f1": macro_f1}


def to_data_url(image):
    buffer = io.BytesIO()
    image.save(buffer, "PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode()


def assess_skin_photo_quality(image, shown):
    """Evaluate sharpness, exposure, flash glare, and contrast on the skin crop."""
    w, h = image.size
    tensor_255 = transforms.functional.to_tensor(shown) * 255.0
    gray = 0.299 * tensor_255[0] + 0.587 * tensor_255[1] + 0.114 * tensor_255[2]
    lap = gray[:-2, 1:-1] + gray[2:, 1:-1] + gray[1:-1, :-2] + gray[1:-1, 2:] - 4.0 * gray[1:-1, 1:-1]
    blur_var = float(torch.var(lap, unbiased=False).item())
    mean_lum = float(gray.mean().item())
    std_lum = float(gray.std(unbiased=False).item())
    glare_pct = float((gray > 245.0).float().mean().item())
    dark_pct = float((gray < 20.0).float().mean().item())

    poor_reasons = []
    warn_reasons = []
    if min(w, h) < 160:
        poor_reasons.append("Resolution is too low — capture a sharper close-up of the skin spot.")
    if mean_lum < 40.0 or dark_pct > 0.55:
        poor_reasons.append("Skin photo is too dark — move into bright, even daylight.")
    elif mean_lum < 55.0:
        warn_reasons.append("Lighting is slightly dim — brighter indirect daylight improves accuracy.")

    if mean_lum > 235.0 or glare_pct > 0.35:
        poor_reasons.append("Severe flash glare / overexposure — disable flash and retake in soft light.")
    elif mean_lum > 218.0 or glare_pct > 0.16:
        warn_reasons.append("Slight surface glare visible — tilt camera slightly to avoid reflection.")

    if std_lum < 8.0:
        poor_reasons.append("Flat or blank area detected with no visible skin spot detail — center the spot closely.")
    elif std_lum < 16.0:
        warn_reasons.append("Low skin lesion contrast — bring the spot closer inside the center frame.")

    if blur_var < 10.0:
        poor_reasons.append("Skin spot is severely blurred — hold steady ~10–15 cm away and tap to focus.")
    elif blur_var > 6000.0:
        poor_reasons.append("Heavy digital noise or screen grain — capture a real camera photo directly.")
    elif blur_var < 22.0:
        warn_reasons.append("Image looks slightly soft — hold steady for sharper border clarity.")

    if poor_reasons:
        status = "poor"
        score = max(10, min(45, int(round(min(blur_var, 40.0) * 0.6 + min(std_lum, 25.0) * 0.8))))
    elif warn_reasons:
        status = "warn"
        score = max(48, min(78, int(round(45 + min(blur_var / 3.0, 20) + min(std_lum / 3.0, 12)))))
    else:
        status = "good"
        score = max(80, min(99, int(round(76 + min(blur_var / 8.0, 14) + min(std_lum / 5.0, 9)))))

    return {
        "score": score,
        "status": status,
        "blurVar": round(blur_var, 1),
        "brightness": round(mean_lum, 1),
        "contrast": round(std_lum, 1),
        "glarePct": round(glare_pct * 100.0, 1),
        "warnings": poor_reasons or warn_reasons,
    }


def analyse(image):
    """Return class scores, Grad-CAM heatmap, OOD uncertainty metrics, and skin photo quality."""
    shown = transforms.functional.center_crop(transforms.functional.resize(image, 256), 224)
    quality = assess_skin_photo_quality(image, shown)
    with INFER_LOCK, torch.enable_grad():
        x = prepare(image).unsqueeze(0).requires_grad_(True)
        maps = model.features(x)
        out = model.classifier(torch.flatten(model.avgpool(maps), 1))
        scores = out.softmax(1)[0]
        grads = torch.autograd.grad(out[0, scores.argmax()], maps)[0]
        cam = (grads.mean((2, 3), keepdim=True) * maps).sum(1, keepdim=True).relu()
        cam = nn.functional.interpolate(cam, (224, 224), mode="bilinear", align_corners=False)[0, 0]
        cam = (cam / cam.max().clamp(min=1e-8)).detach()
        norm_entropy = float((-(scores * scores.clamp(min=1e-9).log()).sum() / math.log(len(scores))).item())
        energy = float((-torch.logsumexp(out[0], dim=0)).item())
    score_list = scores.detach().tolist()
    ood_metrics = {
        "entropy": round(norm_entropy, 3),
        "energy": round(energy, 3),
        "maxProb": round(max(score_list), 3),
    }
    mask = transforms.functional.to_pil_image((cam * 0.65).unsqueeze(0))
    heat = Image.composite(Image.new("RGB", shown.size, (255, 230, 0)), shown, mask)
    return score_list, to_data_url(shown), to_data_url(heat), ood_metrics, quality


app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024  # 10 MB
FRONTEND_DIST = Path(__file__).resolve().parent / "frontend" / "dist"


@app.errorhandler(413)
def file_too_large(_error):
    return jsonify(error="Picture must be smaller than 10 MB."), 413

PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>AI-Based Skin Disease Detection</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
      integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
<style>
  :root {
    --bg: #f1f5f9;
    --surface: #ffffff;
    --surface-subtle: #f8fafc;
    --text: #0f172a;
    --text-muted: #475569;
    --border: #cbd5e1;
    --border-light: #e2e8f0;
    --teal: #0f766e;
    --teal-hover: #115e59;
    --teal-soft: #e6f4f3;
    --teal-border: #99d5cf;
    --amber-bg: #fffbeb;
    --amber-border: #d97706;
    --amber-text: #78350f;
    --error-bg: #fef2f2;
    --error-border: #dc2626;
    --error-text: #7f1d1d;
    --radius: 14px;
    --radius-sm: 10px;
    --shadow: 0 1px 3px rgba(15, 23, 42, 0.08), 0 1px 2px rgba(15, 23, 42, 0.04);
  }

  *, *::before, *::after { box-sizing: border-box; }

  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif;
    background: var(--bg);
    color: var(--text);
    line-height: 1.5;
    font-size: 1rem;
  }

  .skip-link {
    position: absolute;
    left: -9999px;
    top: 0;
    background: var(--teal);
    color: #fff;
    padding: 0.75rem 1.25rem;
    font-weight: 600;
    z-index: 1000;
    border-radius: 0 0 8px 0;
    text-decoration: none;
  }
  .skip-link:focus {
    left: 0;
    outline: 3px solid #0f172a;
    outline-offset: 2px;
  }

  .visually-hidden {
    position: absolute !important;
    clip-path: inset(50%) !important;
    overflow: hidden !important;
    width: 1px !important;
    height: 1px !important;
    margin: -1px !important;
    padding: 0 !important;
    border: 0 !important;
    white-space: nowrap !important;
  }

  :where(a, button, input, select, summary, [tabindex]):focus-visible {
    outline: 3px solid var(--teal);
    outline-offset: 2px;
  }

  /* Header */
  .topbar {
    background: var(--surface);
    border-bottom: 1px solid var(--border-light);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  }
  .topbar-inner {
    max-width: 1200px;
    margin: 0 auto;
    padding: 1rem 1.25rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 0.85rem;
  }
  .brand-mark {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    background: var(--teal);
    color: #fff;
    display: grid;
    place-items: center;
    flex-shrink: 0;
  }
  .brand h1 {
    margin: 0;
    font-size: clamp(1.2rem, 1rem + 1vw, 1.55rem);
    line-height: 1.25;
    color: var(--text);
  }
  .brand .sub {
    margin: 0.15rem 0 0;
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .lang-wrap {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .lang-wrap label {
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--text-muted);
  }
  .lang-wrap select {
    font: inherit;
    font-size: 0.95rem;
    padding: 0.45rem 0.75rem;
    min-height: 40px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface);
    color: var(--text);
    cursor: pointer;
  }

  /* Container */
  .shell {
    max-width: 1200px;
    margin: 0 auto;
    padding: 1.25rem;
  }

  /* Persistent medical warning banner */
  .banner-warn {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    background: var(--amber-bg);
    border: 1px solid var(--amber-border);
    border-inline-start: 5px solid var(--amber-border);
    color: var(--amber-text);
    border-radius: var(--radius-sm);
    padding: 0.9rem 1.1rem;
    margin-bottom: 1.15rem;
    font-size: 0.95rem;
  }
  .banner-warn svg {
    flex-shrink: 0;
    margin-top: 2px;
  }

  /* Tabs */
  .tablist {
    display: flex;
    gap: 0.35rem;
    border-bottom: 2px solid var(--border-light);
    margin-bottom: 1.25rem;
    overflow-x: auto;
  }
  .tablist button[role="tab"] {
    position: relative;
    flex: 0 0 auto;
    font: inherit;
    font-weight: 600;
    font-size: 0.975rem;
    min-height: 44px;
    padding: 0.65rem 1.2rem;
    background: transparent;
    color: var(--text-muted);
    border: 0;
    border-radius: 8px 8px 0 0;
    cursor: pointer;
    transition: color 0.15s ease, background-color 0.15s ease;
  }
  .tablist button[role="tab"]:hover {
    color: var(--text);
    background: rgba(15, 118, 110, 0.06);
  }
  .tablist button[role="tab"][aria-selected="true"] {
    color: var(--teal);
    background: var(--surface);
  }
  .tablist button[role="tab"][aria-selected="true"]::after {
    content: "";
    position: absolute;
    inset: auto 0 -2px;
    border-block-end: 3px solid var(--teal);
  }

  /* Cards & Grid */
  .card {
    background: var(--surface);
    border: 1px solid var(--border-light);
    border-radius: var(--radius);
    padding: 1.25rem;
    box-shadow: var(--shadow);
  }
  .detect-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.25rem;
    align-items: start;
  }
  @media (min-width: 900px) {
    .detect-grid {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.18fr);
    }
  }

  .stack {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .step-head {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    margin-bottom: 0.85rem;
  }
  .step-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.2rem 0.6rem;
    border-radius: 999px;
    background: var(--teal-soft);
    color: var(--teal);
    border: 1px solid var(--teal-border);
    font-size: 0.8rem;
    font-weight: 700;
    letter-spacing: 0.01em;
    flex-shrink: 0;
  }
  .step-head h2, .card-title {
    margin: 0;
    font-size: 1.125rem;
    color: var(--text);
  }

  /* Dropzone & Camera */
  .dropzone {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    border: 2px dashed var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
    padding: 1.6rem 1rem;
    text-align: center;
    cursor: pointer;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }
  .dropzone:hover, .dropzone.over, .dropzone:focus-within {
    border-color: var(--teal);
    background: var(--teal-soft);
  }
  .dropzone-icon {
    color: var(--teal);
    margin-bottom: 0.15rem;
  }
  .dropzone small {
    color: var(--text-muted);
    font-size: 0.85rem;
  }

  .btn-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.65rem;
    margin-top: 0.85rem;
  }
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    font: inherit;
    font-weight: 600;
    font-size: 0.95rem;
    min-height: 44px;
    padding: 0.6rem 1.05rem;
    border-radius: var(--radius-sm);
    border: 1px solid transparent;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
  }
  .btn-primary {
    background: var(--teal);
    color: #fff;
    flex: 1 1 180px;
  }
  .btn-primary:hover:not(:disabled) {
    background: var(--teal-hover);
  }
  .btn-secondary {
    background: var(--surface);
    color: var(--text);
    border-color: var(--border);
    flex: 1 1 140px;
  }
  .btn-secondary:hover:not(:disabled) {
    background: var(--surface-subtle);
    border-color: #94a3b8;
  }
  .btn-ghost {
    background: transparent;
    color: var(--teal);
    border-color: var(--teal-border);
    padding: 0.45rem 0.9rem;
    min-height: 40px;
    font-size: 0.9rem;
  }
  .btn-ghost:hover:not(:disabled) {
    background: var(--teal-soft);
  }
  .btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  /* Camera panel */
  .camera-box {
    margin-top: 0.9rem;
    padding: 0.85rem;
    border: 1px solid var(--border-light);
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
  }
  .camera-box video {
    display: block;
    width: 100%;
    max-height: 280px;
    border-radius: 8px;
    background: #0f172a;
    object-fit: cover;
  }

  /* Preview & Quality warnings */
  .preview-wrap {
    margin-top: 0.95rem;
    text-align: center;
  }
  .preview-wrap img {
    display: block;
    max-width: 100%;
    max-height: 280px;
    margin: 0 auto;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-light);
  }
  .preview-meta {
    margin-top: 0.4rem;
    font-size: 0.85rem;
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }

  .amber-box {
    margin-top: 0.85rem;
    background: var(--amber-bg);
    border: 1px solid var(--amber-border);
    color: var(--amber-text);
    border-radius: var(--radius-sm);
    padding: 0.75rem 0.95rem;
    font-size: 0.9rem;
  }
  .amber-box strong {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .amber-box ul {
    margin: 0.4rem 0 0;
    padding-inline-start: 1.2rem;
  }
  .amber-box li + li {
    margin-top: 0.25rem;
  }

  .error-box {
    margin-top: 0.85rem;
    background: var(--error-bg);
    border: 1px solid var(--error-border);
    color: var(--error-text);
    border-radius: var(--radius-sm);
    padding: 0.75rem 0.95rem;
    font-size: 0.925rem;
    font-weight: 500;
  }

  /* Form inputs */
  .field {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    margin-top: 0.85rem;
  }
  .field label {
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--text);
  }
  .field input {
    font: inherit;
    font-size: max(1rem, 1em);
    min-height: 44px;
    padding: 0.6rem 0.8rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    color: var(--text);
    background: var(--surface);
  }
  .status-note {
    margin: 0.5rem 0 0;
    font-size: 0.875rem;
    color: var(--teal);
    font-weight: 500;
    min-height: 1.25em;
  }
  .helper {
    display: block;
    margin-top: 0.35rem;
    font-size: 0.825rem;
    color: var(--text-muted);
  }

  /* Spinner */
  .spinner {
    width: 18px;
    height: 18px;
    border: 2.5px solid currentColor;
    border-right-color: transparent;
    border-radius: 50%;
    animation: spin 0.75s linear infinite;
    flex-shrink: 0;
  }
  .spinner-lg {
    width: 34px;
    height: 34px;
    border-width: 3.5px;
    color: var(--teal);
  }
  @keyframes spin {
    to { transform: rotate(360deg); }
  }
  @media (prefers-reduced-motion: reduce) {
    .spinner { animation-duration: 2.5s; }
  }

  .loading-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
    padding: 2.5rem 1rem;
    text-align: center;
    color: var(--text-muted);
  }
  .empty-state {
    padding: 2rem 1rem;
    text-align: center;
    color: var(--text-muted);
    border: 1px dashed var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
  }

  /* Result card */
  .result-meta {
    margin: 0 0 0.75rem;
    font-size: 0.85rem;
    color: var(--text-muted);
  }
  .top-guess {
    background: var(--teal-soft);
    border: 1px solid var(--teal-border);
    border-radius: var(--radius-sm);
    padding: 0.95rem 1.05rem;
    margin-bottom: 1rem;
  }
  .top-guess-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.5rem;
    margin-bottom: 0.35rem;
  }
  .top-guess-name {
    font-size: 1.2rem;
    font-weight: 700;
    color: var(--text);
  }
  .top-guess-pct {
    font-size: 1.15rem;
    font-weight: 700;
    color: var(--teal);
  }
  .top-guess p {
    margin: 0;
    font-size: 0.925rem;
    color: var(--text);
  }

  .pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
    margin-bottom: 1.1rem;
  }
  @media (max-width: 480px) {
    .pair { grid-template-columns: 1fr; }
  }
  figure {
    margin: 0;
    background: var(--surface-subtle);
    border: 1px solid var(--border-light);
    border-radius: var(--radius-sm);
    padding: 0.5rem;
    text-align: center;
  }
  figure img {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 6px;
  }
  figcaption {
    margin-top: 0.4rem;
    font-size: 0.825rem;
    color: var(--text-muted);
  }

  /* Score bars */
  .scores-section {
    margin-top: 1rem;
  }
  .scores-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.65rem;
  }
  .scores-header h3 {
    margin: 0;
    font-size: 1rem;
  }
  .score-row {
    margin-bottom: 0.7rem;
  }
  .score-label {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.9rem;
    margin-bottom: 0.25rem;
  }
  .score-track {
    height: 10px;
    background: var(--border-light);
    border-radius: 999px;
    overflow: hidden;
  }
  .score-bar {
    height: 100%;
    background: #64748b;
    border-radius: 999px;
  }
  .score-row.is-top .score-bar {
    background: var(--teal);
  }

  .precautions {
    margin-top: 1.1rem;
    padding-top: 0.9rem;
    border-top: 1px solid var(--border-light);
  }
  .precautions h3 {
    margin: 0 0 0.5rem;
    font-size: 1rem;
  }
  .precautions ul {
    margin: 0 0 0.6rem;
    padding-inline-start: 1.25rem;
  }
  .precautions li + li {
    margin-top: 0.3rem;
  }

  /* Hospitals + Map */
  .hospital-layout {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1rem;
    margin-top: 0.85rem;
  }
  @media (min-width: 820px) {
    .hospital-layout {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
      align-items: stretch;
    }
  }
  .places-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    max-height: 380px;
    overflow-y: auto;
  }
  .place-item {
    border: 1px solid var(--border-light);
    border-radius: var(--radius-sm);
    padding: 0.75rem 0.9rem;
    background: var(--surface-subtle);
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .place-top {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.4rem;
  }
  .place-name {
    font-weight: 700;
    color: var(--teal);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .place-name:hover {
    color: var(--teal-hover);
  }
  .place-badge {
    font-size: 0.75rem;
    font-weight: 600;
    padding: 0.12rem 0.5rem;
    border-radius: 999px;
    background: var(--teal-soft);
    color: var(--teal);
    border: 1px solid var(--teal-border);
  }
  .place-meta {
    font-size: 0.85rem;
    color: var(--text-muted);
  }
  .place-actions {
    margin-top: 0.2rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.85rem;
    font-size: 0.85rem;
  }
  .place-actions a {
    color: var(--teal);
    font-weight: 600;
  }
  .map-box {
    width: 100%;
    min-height: 340px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-light);
    background: var(--surface-subtle);
    z-index: 1;
  }
  .map-fallback {
    padding: 1.5rem;
    text-align: center;
    color: var(--text-muted);
    font-size: 0.9rem;
  }

  /* History */
  .history-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 0.75rem;
    margin-top: 0.75rem;
  }
  .history-item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.6rem;
    border: 1px solid var(--border-light);
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
  }
  .history-item img {
    width: 52px;
    height: 52px;
    border-radius: 8px;
    object-fit: cover;
    flex-shrink: 0;
  }
  .history-item-title {
    font-weight: 600;
    font-size: 0.9rem;
  }
  .history-item-meta {
    font-size: 0.8rem;
    color: var(--text-muted);
  }

  /* Performance & About tables */
  .stats-row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 0.85rem;
    margin: 0.85rem 0 1rem;
  }
  .stat-tile {
    background: var(--surface-subtle);
    border: 1px solid var(--border-light);
    border-radius: var(--radius-sm);
    padding: 0.85rem 1rem;
  }
  .stat-tile-label {
    font-size: 0.825rem;
    color: var(--text-muted);
    font-weight: 600;
  }
  .stat-tile-val {
    font-size: 1.35rem;
    font-weight: 700;
    color: var(--teal);
    margin-top: 0.15rem;
  }

  .scroll { overflow-x: auto; }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.875rem;
  }
  caption {
    text-align: left;
    font-weight: 600;
    color: var(--text-muted);
    margin-bottom: 0.5rem;
  }
  th, td {
    border: 1px solid var(--border-light);
    padding: 0.5rem 0.65rem;
    text-align: center;
  }
  th {
    background: var(--surface-subtle);
    font-weight: 700;
  }
  td:first-child, th:first-child {
    text-align: left;
  }

  .about-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.15rem;
  }
  @media (min-width: 820px) {
    .about-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  .about-list {
    margin: 0.5rem 0 0;
    padding-inline-start: 1.2rem;
  }
  .about-list li + li {
    margin-top: 0.35rem;
  }
  .team-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 0.75rem;
    margin-top: 0.75rem;
  }
  .team-slot {
    padding: 0.8rem;
    border: 1px dashed var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
  }
  .team-slot strong {
    display: block;
    font-size: 0.95rem;
  }
  .team-slot span {
    font-size: 0.85rem;
    color: var(--text-muted);
  }

  .class-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 0.75rem;
    margin-top: 0.75rem;
  }
  .class-card {
    padding: 0.8rem;
    border: 1px solid var(--border-light);
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
  }
  .class-card strong {
    display: block;
    margin-bottom: 0.25rem;
    color: var(--teal);
  }
  .class-card p {
    margin: 0;
    font-size: 0.875rem;
    color: var(--text);
  }

  footer {
    max-width: 1200px;
    margin: 0 auto;
    padding: 0.5rem 1.25rem 2rem;
    font-size: 0.825rem;
    color: var(--text-muted);
  }

  [hidden] { display: none !important; }

  @media print {
    body { background: #fff; }
    .skip-link, .lang-wrap, .tablist, #left-col, #past, #map, button, .btn-row {
      display: none !important;
    }
    .detect-grid { grid-template-columns: 1fr; }
    .card { box-shadow: none; border: 1px solid #cbd5e1; break-inside: avoid; }
    #bars-extra { display: block !important; }
    * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  }
</style>
</head>
<body>
<a href="#main-content" class="skip-link" data-i18n="skip">Skip to main content</a>

<header class="topbar">
  <div class="topbar-inner">
    <div class="brand">
      <div class="brand-mark" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2v20M2 12h20"/>
        </svg>
      </div>
      <div>
        <h1 data-i18n="title">AI-Based Skin Disease Detection</h1>
        <p class="sub" data-i18n="subtitle">College prototype · EfficientNet-B0 · 9 classes · Pictures stay on this computer</p>
      </div>
    </div>

    <div class="lang-wrap">
      <label for="lang-select" data-i18n="langLabel">Language</label>
      <select id="lang-select" name="lang">
        <option value="en">English</option>
        <option value="hi">हिन्दी (Hindi)</option>
        <option value="kn">ಕನ್ನಡ (Kannada)</option>
      </select>
    </div>
  </div>
</header>

<main id="main-content" class="shell" tabindex="-1">
  <div class="banner-warn" role="note">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
      <line x1="12" y1="9" x2="12" y2="13"/>
      <line x1="12" y1="17" x2="12.01" y2="17"/>
    </svg>
    <div>
      <strong data-i18n="warnTitle">Not a medical diagnosis.</strong>
      <span data-i18n="warnBody">The model makes mistakes, including on skin cancers, and always picks one of its 9 classes, even for healthy skin. If a spot is new, changing, bleeding or not healing, see a dermatologist.</span>
    </div>
  </div>

  <div class="tablist" role="tablist" aria-label="Dashboard sections">
    <button type="button" role="tab" id="tab-detect" aria-selected="true" tabindex="0" data-tab="detect" data-i18n="tabDetect">Detect</button>
    <button type="button" role="tab" id="tab-perf" aria-selected="false" tabindex="-1" data-tab="perf" data-i18n="tabPerf">Performance</button>
    <button type="button" role="tab" id="tab-about" aria-selected="false" tabindex="-1" data-tab="about" data-i18n="tabAbout">About</button>
  </div>

  <!-- DETECT TAB -->
  <section id="panel-detect" role="tabpanel" aria-labelledby="tab-detect" class="stack">
    <div class="detect-grid">
      <!-- LEFT COLUMN: Step 1 + Step 2 + Actions -->
      <div id="left-col" class="stack">
        <!-- Step 1: Picture -->
        <div class="card">
          <div class="step-head">
            <span class="step-badge" data-i18n="step1Badge">Step 1</span>
            <h2 data-i18n="step1Title">Skin picture (upload or camera)</h2>
          </div>

          <label for="file" id="drop" class="dropzone" tabindex="0">
            <input type="file" id="file" accept="image/jpeg,image/png" class="visually-hidden">
            <svg class="dropzone-icon" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="17 8 12 3 7 8"/>
              <line x1="12" y1="3" x2="12" y2="15"/>
            </svg>
            <strong data-i18n="dropTitle">Drop a picture here or click to choose</strong>
            <small data-i18n="dropSub">JPG or PNG up to 10 MB</small>
          </label>

          <div class="btn-row">
            <button type="button" id="cam-open" class="btn btn-secondary" data-i18n="openCam">Use camera</button>
            <button type="button" id="clear" class="btn btn-secondary" data-i18n="clearBtn">Clear</button>
          </div>

          <div id="cam-box" class="camera-box" hidden>
            <video id="cam-video" autoplay playsinline muted></video>
            <div class="btn-row">
              <button type="button" id="cam-snap" class="btn btn-primary" data-i18n="snapBtn">Capture photo</button>
              <button type="button" id="cam-close" class="btn btn-secondary" data-i18n="closeCam">Close camera</button>
            </div>
          </div>

          <div id="preview-wrap" class="preview-wrap" hidden>
            <img id="preview" alt="Selected skin picture">
            <div id="preview-meta" class="preview-meta"></div>
          </div>

          <div id="quality-box" class="amber-box" role="status" hidden>
            <strong>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
                <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              <span data-i18n="qualityTitle">Picture quality warnings</span>
            </strong>
            <ul id="quality-list"></ul>
          </div>
        </div>

        <!-- Step 2: Location + Analyse -->
        <div class="card">
          <div class="step-head">
            <span class="step-badge" data-i18n="step2Badge">Step 2</span>
            <h2 data-i18n="step2Title">Location &amp; Analyse</h2>
          </div>

          <div class="btn-row" style="margin-top:0;">
            <button type="button" id="locate" class="btn btn-secondary" data-i18n="locateBtn">Use my current location</button>
          </div>

          <div class="field">
            <label for="city" data-i18n="cityLabel">Or type your area and city</label>
            <input id="city" type="text" autocomplete="address-level2" enterkeyhint="done" placeholder="e.g. Jayanagar, Bengaluru">
          </div>

          <p id="where" class="status-note" role="status"></p>
          <small class="helper" data-i18n="osmPrivacy">Your coordinates or typed place are sent only to OpenStreetMap services to find nearby hospitals.</small>

          <div class="btn-row">
            <button type="button" id="go" class="btn btn-primary" disabled>
              <span id="go-spin" class="spinner" hidden aria-hidden="true"></span>
              <span id="go-text" data-i18n="analyseBtn">Analyse picture</span>
            </button>
          </div>

          <div id="error" class="error-box" role="alert" hidden></div>
        </div>
      </div>

      <!-- RIGHT COLUMN: Step 3 Result -->
      <div class="card" id="right-col">
        <div class="step-head">
          <span class="step-badge" data-i18n="step3Badge">Step 3</span>
          <h2 data-i18n="step3Title">Result</h2>
        </div>

        <div id="result-empty" class="empty-state" data-i18n="resultEmpty">
          Upload or capture a skin picture and enter your location, then click Analyse picture to see the top guess, Grad-CAM heatmap, class scores and precautions.
        </div>

        <div id="result-loading" class="loading-state" role="status" hidden>
          <div class="spinner spinner-lg" aria-hidden="true"></div>
          <p data-i18n="loadingMsg">Running EfficientNet-B0 and building Grad-CAM heatmap…</p>
        </div>

        <div id="result" hidden>
          <p id="when" class="result-meta"></p>

          <div id="unsure" class="amber-box" style="margin-top:0; margin-bottom:0.9rem;" hidden>
            <strong data-i18n="unsureTitle">Low confidence warning</strong>
            <span data-i18n="unsureBody">The model is unsure about this picture. Please consult a doctor rather than relying on this guess.</span>
          </div>

          <div class="top-guess">
            <div class="top-guess-head">
              <span id="topname" class="top-guess-name"></span>
              <span id="toppct" class="top-guess-pct"></span>
            </div>
            <p id="topinfo"></p>
          </div>

          <div class="pair">
            <figure>
              <img id="shown" alt="Cropped area analysed by the model">
              <figcaption data-i18n="figShown">What the model saw (224×224)</figcaption>
            </figure>
            <figure>
              <img id="heat" alt="Grad-CAM heatmap overlay">
              <figcaption data-i18n="figHeat">Yellow: areas influencing top guess</figcaption>
            </figure>
          </div>

          <div class="scores-section">
            <div class="scores-header">
              <h3 data-i18n="scoresTitle">Class scores</h3>
              <button type="button" id="toggle-scores" class="btn btn-ghost" aria-expanded="false" hidden></button>
            </div>
            <div id="bars-top"></div>
            <div id="bars-extra" hidden></div>
            <small class="helper" data-i18n="scoresNote">Percentages show how strongly the model leans to a class, not the chance that it is correct. Not a medical diagnosis.</small>
          </div>

          <div class="precautions">
            <h3 id="caretitle"></h3>
            <ul id="care"></ul>
            <small class="helper" data-i18n="careNote">General information, not personal medical advice. Confirm any skin concern with a doctor.</small>
          </div>

          <div class="btn-row">
            <button type="button" id="print" class="btn btn-secondary" data-i18n="printBtn">Print or save as PDF</button>
          </div>
        </div>
      </div>
    </div>

    <!-- BOTTOM: Hospitals list + Leaflet Map -->
    <div class="card" id="near" hidden>
      <div class="step-head">
        <h2 class="card-title" data-i18n="hospitalsTitle">Hospitals &amp; skin clinics near you</h2>
      </div>

      <div id="advice" class="amber-box" style="margin-top:0;"></div>
      <p id="status" class="status-note" role="status"></p>

      <div class="hospital-layout">
        <div>
          <ul id="places" class="places-list"></ul>
          <p style="margin:0.85rem 0 0.35rem;">
            <a id="maps" target="_blank" rel="noopener" data-i18n="mapsSearch">Search dermatologists on Google Maps</a>
          </p>
          <small class="helper" data-i18n="osmNote">Data from OpenStreetMap contributors. It can be incomplete or outdated, and distances are straight lines. Call first to confirm there is a skin specialist.</small>
        </div>
        <div id="map" class="map-box" role="region" aria-label="Nearby hospitals map"></div>
      </div>
    </div>

    <!-- Session History -->
    <div class="card" id="past" hidden>
      <h2 class="card-title" data-i18n="historyTitle">Session history</h2>
      <div id="list" class="history-grid"></div>
    </div>
  </section>

  <!-- PERFORMANCE TAB -->
  <section id="panel-perf" role="tabpanel" aria-labelledby="tab-perf" class="stack" hidden>
    <div class="card">
      <h2 class="card-title" data-i18n="perfValTitle">Validation results</h2>
      <div id="perf-stats" class="stats-row"></div>
      <p id="summary" style="margin:0 0 1rem; color: var(--text-muted);"></p>
      <div class="scroll">
        <table id="scores">
          <caption data-i18n="perfTableCap">Per-class precision, recall and F1 on the validation split</caption>
        </table>
      </div>
    </div>

    <div class="card">
      <h2 class="card-title" data-i18n="matrixTitle">Confusion matrix</h2>
      <p style="margin:0.4rem 0 0.85rem; color: var(--text-muted);" data-i18n="matrixSub">Rows are the true class; columns are the predicted class (1–9).</p>
      <div class="scroll">
        <table id="matrix">
          <caption data-i18n="matrixCap">9×9 validation confusion matrix</caption>
        </table>
      </div>
    </div>

    <div class="card">
      <h2 class="card-title" data-i18n="classesTitle">About the 9 classes</h2>
      <div id="about-classes" class="class-grid"></div>
    </div>
  </section>

  <!-- ABOUT TAB -->
  <section id="panel-about" role="tabpanel" aria-labelledby="tab-about" class="stack" hidden>
    <div class="about-grid">
      <div class="card">
        <h2 class="card-title" data-i18n="aboutDatasetTitle">Dataset</h2>
        <p data-i18n="aboutDatasetBody">
          Trained on a 9-class labelled skin lesion image dataset split into training and validation sets (181 validation images across the 9 classes). Before training the clean model, exact duplicate images appearing in both splits (checked by MD5 file hash) were excluded from the training set.
        </p>
      </div>

      <div class="card">
        <h2 class="card-title" data-i18n="aboutModelTitle">Model &amp; explainability</h2>
        <p data-i18n="aboutModelBody">
          EfficientNet-B0 transfer learning (PyTorch / torchvision): 3 epochs training the new 9-class linear head, followed by fine-tuning with early stopping on validation macro F1, saved as skin_model_clean.pt. Images are resized to 256 px, center-cropped to 224×224, and paired with a Grad-CAM heatmap for the top predicted class.
        </p>
      </div>

      <div class="card">
        <h2 class="card-title" data-i18n="aboutResultsTitle">Validation results</h2>
        <ul class="about-list">
          <li data-i18n="aboutRes1">Validation accuracy: 84.5% (153 of 181 images correct)</li>
          <li data-i18n="aboutRes2">Macro F1 score: 0.848 across the 9 classes</li>
          <li data-i18n="aboutRes3">Weakest class on validation: Squamous cell carcinoma (11 of 20 correct)</li>
        </ul>
      </div>

      <div class="card">
        <h2 class="card-title" data-i18n="aboutLimitsTitle">Limitations</h2>
        <ul class="about-list">
          <li data-i18n="aboutLim1">Small dataset; the validation set was also used to pick the best checkpoint.</li>
          <li data-i18n="aboutLim2">Not clinically validated and not a medical diagnosis.</li>
          <li data-i18n="aboutLim3">Always picks one of its 9 classes, even for healthy skin or unlisted conditions.</li>
          <li data-i18n="aboutLim4">Picture quality warnings use simple brightness, contrast, resolution and sharpness heuristics.</li>
          <li data-i18n="aboutLim5">Hindi and Kannada UI translations should be reviewed by a native speaker.</li>
          <li data-i18n="aboutLim6">Hospital lookup and the Leaflet map require internet access (OpenStreetMap).</li>
        </ul>
      </div>
    </div>

    <div class="card">
      <h2 class="card-title" data-i18n="aboutTeamTitle">Project team</h2>
      <p style="margin:0.35rem 0 0; color:var(--text-muted);" data-i18n="aboutTeamSub">Replace these placeholders with your college project team details.</p>
      <div class="team-grid">
        <div class="team-slot"><strong>Team Member 1</strong><span>Role / USN placeholder</span></div>
        <div class="team-slot"><strong>Team Member 2</strong><span>Role / USN placeholder</span></div>
        <div class="team-slot"><strong>Team Member 3</strong><span>Role / USN placeholder</span></div>
        <div class="team-slot"><strong>Project Guide</strong><span>Department / Institution placeholder</span></div>
      </div>
    </div>
  </section>
</main>

<footer>
  <span data-i18n="footerNote">Educational college project · Always consult a qualified dermatologist for any skin concern.</span>
</footer>

<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
        integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
<script>
const $ = id => document.getElementById(id);

const T = {
  en: {
    skip: "Skip to main content",
    title: "AI-Based Skin Disease Detection",
    subtitle: "College prototype · EfficientNet-B0 · 9 classes · Pictures stay on this computer",
    langLabel: "Language",
    warnTitle: "Not a medical diagnosis.",
    warnBody: "The model makes mistakes, including on skin cancers, and always picks one of its 9 classes, even for healthy skin. If a spot is new, changing, bleeding or not healing, see a dermatologist.",
    tabDetect: "Detect",
    tabPerf: "Performance",
    tabAbout: "About",
    step1Badge: "Step 1",
    step1Title: "Skin picture (upload or camera)",
    dropTitle: "Drop a picture here or click to choose",
    dropSub: "JPG or PNG up to 10 MB",
    openCam: "Use camera",
    clearBtn: "Clear",
    snapBtn: "Capture photo",
    closeCam: "Close camera",
    qualityTitle: "Picture quality warnings",
    qLowRes: "Low resolution (under 224 px). A closer, sharper photo may help.",
    qDark: "Picture looks dark. Try brighter, even lighting.",
    qBright: "Picture looks overexposed or washed out. Avoid glare or flash.",
    qLowContrast: "Low contrast between the skin area and background.",
    qBlurry: "Picture may be blurry or out of focus. Hold the camera steady.",
    step2Badge: "Step 2",
    step2Title: "Location & Analyse",
    locateBtn: "Use my current location",
    cityLabel: "Or type your area and city",
    cityPlaceholder: "e.g. Jayanagar, Bengaluru",
    osmPrivacy: "Your coordinates or typed place are sent only to OpenStreetMap services to find nearby hospitals.",
    analyseBtn: "Analyse picture",
    analysingBtn: "Analysing…",
    step3Badge: "Step 3",
    step3Title: "Result",
    resultEmpty: "Upload or capture a skin picture and enter your location, then click Analyse picture to see the top guess, Grad-CAM heatmap, class scores and precautions.",
    loadingMsg: "Running EfficientNet-B0 and building Grad-CAM heatmap…",
    unsureTitle: "Low confidence warning: ",
    unsureBody: "The model is unsure about this picture. Please consult a doctor rather than relying on this guess.",
    figShown: "What the model saw (224×224)",
    figHeat: "Yellow: areas influencing top guess",
    scoresTitle: "Class scores",
    showAllScores: n => `Show all scores (${n})`,
    showTop3Scores: "Show top 3 only",
    scoresNote: "Percentages show how strongly the model leans to a class, not the chance that it is correct. Not a medical diagnosis.",
    carePrefix: "Precautions if a doctor confirms ",
    careNote: "General information, not personal medical advice. Confirm any skin concern with a doctor.",
    printBtn: "Print or save as PDF",
    hospitalsTitle: "Hospitals & skin clinics near you",
    mapsSearch: "Search dermatologists on Google Maps",
    osmNote: "Data from OpenStreetMap contributors. It can be incomplete or outdated, and distances are straight lines. Call first to confirm there is a skin specialist.",
    historyTitle: "Session history",
    errType: "Please choose a JPG or PNG picture.",
    errSize: "The picture must be smaller than 10 MB.",
    errLoc: "Please share your location or type your city before analysing.",
    errNoPic: "Please select or capture a skin picture first.",
    errCamUnsupported: "Camera capture is not supported in this browser.",
    errCamDenied: "Could not open camera. Please allow camera permission or upload a file.",
    geoUnsupported: "Geolocation is not supported. Please type your city.",
    geoFinding: "Finding your location…",
    geoDone: "Location received.",
    geoFail: "Could not get your location. Please type your city.",
    adviceConcern: "The top guesses include a cancer or pre-cancer class. Please book a dermatologist soon. This is not a diagnosis.",
    adviceGeneral: "If you are worried about your skin, see a dermatologist, whatever the model says.",
    hospSearching: "Searching within 15 km…",
    hospFound: "Skin-related places are listed first, then by distance. Click any hospital name to open Google Maps.",
    hospNone: "No hospitals found on OpenStreetMap nearby. Try the Google Maps search link below.",
    hospFail: "Hospital search failed.",
    skinTag: "Skin / Dermatology",
    directions: "Directions",
    openMaps: "Open in Google Maps",
    mapOffline: "Interactive map could not load (check internet connection). You can still click any hospital name in the list to open Google Maps.",
    perfValTitle: "Validation results",
    perfTableCap: "Per-class precision, recall and F1 on the validation split",
    matrixTitle: "Confusion matrix",
    matrixSub: "Rows are the true class; columns are the predicted class (1–9).",
    matrixCap: "9×9 validation confusion matrix",
    classesTitle: "About the 9 classes",
    aboutDatasetTitle: "Dataset",
    aboutDatasetBody: "Trained on a 9-class labelled skin lesion image dataset split into training and validation sets (181 validation images across the 9 classes). Before training the clean model, exact duplicate images appearing in both splits (checked by MD5 file hash) were excluded from the training set.",
    aboutModelTitle: "Model & explainability",
    aboutModelBody: "EfficientNet-B0 transfer learning (PyTorch / torchvision): 3 epochs training the new 9-class linear head, followed by fine-tuning with early stopping on validation macro F1, saved as skin_model_clean.pt. Images are resized to 256 px, center-cropped to 224×224, and paired with a Grad-CAM heatmap for the top predicted class.",
    aboutResultsTitle: "Validation results",
    aboutRes1: "Validation accuracy: 84.5% (153 of 181 images correct)",
    aboutRes2: "Macro F1 score: 0.848 across the 9 classes",
    aboutRes3: "Weakest class on validation: Squamous cell carcinoma (11 of 20 correct)",
    aboutLimitsTitle: "Limitations",
    aboutLim1: "Small dataset; the validation set was also used to pick the best checkpoint.",
    aboutLim2: "Not clinically validated and not a medical diagnosis.",
    aboutLim3: "Always picks one of its 9 classes, even for healthy skin or unlisted conditions.",
    aboutLim4: "Picture quality warnings use simple brightness, contrast, resolution and sharpness heuristics.",
    aboutLim5: "Hindi and Kannada UI translations should be reviewed by a native speaker.",
    aboutLim6: "Hospital lookup and the Leaflet map require internet access (OpenStreetMap).",
    aboutTeamTitle: "Project team",
    aboutTeamSub: "Replace these placeholders with your college project team details.",
    footerNote: "Educational college project · Always consult a qualified dermatologist for any skin concern."
  },
  hi: {
    skip: "मुख्य सामग्री पर जाएं",
    title: "एआई आधारित त्वचा रोग पहचान",
    subtitle: "कॉलेज प्रोजेक्ट · EfficientNet-B0 · 9 श्रेणियाँ · तस्वीरें इसी कंप्यूटर पर रहती हैं",
    langLabel: "भाषा",
    warnTitle: "यह चिकित्सीय निदान नहीं है।",
    warnBody: "यह मॉडल त्वचा कैंसर सहित गलतियाँ कर सकता है, और स्वस्थ त्वचा पर भी हमेशा अपनी 9 श्रेणियों में से एक चुनता है। यदि कोई दाग नया है, बदल रहा है, खून बह रहा है या ठीक नहीं हो रहा है, तो त्वचा विशेषज्ञ से मिलें।",
    tabDetect: "जाँच (Detect)",
    tabPerf: "प्रदर्शन (Performance)",
    tabAbout: "जानकारी (About)",
    step1Badge: "चरण 1",
    step1Title: "त्वचा की तस्वीर (अपलोड या कैमरा)",
    dropTitle: "तस्वीर यहाँ छोड़ें या चुनने के लिए क्लिक करें",
    dropSub: "JPG या PNG, अधिकतम 10 MB",
    openCam: "कैमरा खोलें",
    clearBtn: "साफ़ करें",
    snapBtn: "फ़ोटो खींचें",
    closeCam: "कैमरा बंद करें",
    qualityTitle: "तस्वीर की गुणवत्ता चेतावनी",
    qLowRes: "कम रिज़ॉल्यूशन (224 px से कम)। साफ़ और नज़दीकी फ़ोटो लें।",
    qDark: "तस्वीर बहुत गहरी (अंधेरी) है। बेहतर रोशनी में फ़ोटो लें।",
    qBright: "तस्वीर बहुत चमकदार है। तेज़ रोशनी या फ़्लैश से बचें।",
    qLowContrast: "त्वचा के हिस्से और पृष्ठभूमि में कंट्रास्ट कम है।",
    qBlurry: "तस्वीर धुंधली हो सकती है। कैमरे को स्थिर रखकर फ़ोटो लें।",
    step2Badge: "चरण 2",
    step2Title: "स्थान और विश्लेषण",
    locateBtn: "मेरा वर्तमान स्थान उपयोग करें",
    cityLabel: "या अपना क्षेत्र और शहर लिखें",
    cityPlaceholder: "जैसे: जयनगर, बेंगलुरु",
    osmPrivacy: "नज़दीकी अस्पताल खोजने के लिए आपका स्थान केवल OpenStreetMap सेवाओं को भेजा जाता है।",
    analyseBtn: "तस्वीर का विश्लेषण करें",
    analysingBtn: "विश्लेषण हो रहा है…",
    step3Badge: "चरण 3",
    step3Title: "परिणाम",
    resultEmpty: "कृपया त्वचा की तस्वीर अपलोड या कैप्चर करें और अपना स्थान दर्ज करें, फिर 'तस्वीर का विश्लेषण करें' दबाएँ।",
    loadingMsg: "EfficientNet-B0 चल रहा है और Grad-CAM हीटमैप बन रहा है…",
    unsureTitle: "कम विश्वास चेतावनी: ",
    unsureBody: "मॉडल इस तस्वीर के बारे में अनिश्चित है। कृपया इस अनुमान पर निर्भर न रहें और डॉक्टर से सलाह लें।",
    figShown: "मॉडल ने क्या देखा (224×224)",
    figHeat: "पीला रंग: मुख्य अनुमान को प्रभावित करने वाले क्षेत्र",
    scoresTitle: "श्रेणी स्कोर",
    showAllScores: n => `सभी स्कोर दिखाएँ (${n})`,
    showTop3Scores: "केवल शीर्ष 3 दिखाएँ",
    scoresNote: "प्रतिशत दर्शाता है कि मॉडल किस श्रेणी की ओर झुकता है, सही होने की संभावना नहीं। यह चिकित्सीय निदान नहीं है।",
    carePrefix: "यदि डॉक्टर पुष्टि करें तो सावधानियाँ: ",
    careNote: "यह सामान्य जानकारी है, व्यक्तिगत चिकित्सीय सलाह नहीं। किसी भी समस्या के लिए डॉक्टर से मिलें।",
    printBtn: "प्रिंट करें या PDF सहेजें",
    hospitalsTitle: "आपके पास के अस्पताल और त्वचा क्लिनिक",
    mapsSearch: "Google Maps पर त्वचा विशेषज्ञ खोजें",
    osmNote: "डेटा OpenStreetMap योगदानकर्ताओं से है। यह अधूरा या पुराना हो सकता है। जाने से पहले फ़ोन करके पुष्टि करें।",
    historyTitle: "सत्र का इतिहास",
    errType: "कृपया JPG या PNG तस्वीर चुनें।",
    errSize: "तस्वीर 10 MB से छोटी होनी चाहिए।",
    errLoc: "विश्लेषण से पहले कृपया अपना स्थान साझा करें या शहर लिखें।",
    errNoPic: "कृपया पहले त्वचा की तस्वीर चुनें या खींचें।",
    errCamUnsupported: "इस ब्राउज़र में कैमरा कैप्चर समर्थित नहीं है।",
    errCamDenied: "कैमरा नहीं खुल सका। कृपया अनुमति दें या फ़ाइल अपलोड करें।",
    geoUnsupported: "जियोलोकेशन समर्थित नहीं है। कृपया शहर का नाम लिखें।",
    geoFinding: "आपका स्थान खोजा जा रहा है…",
    geoDone: "स्थान प्राप्त हो गया।",
    geoFail: "स्थान नहीं मिल सका। कृपया शहर का नाम लिखें।",
    adviceConcern: "शीर्ष अनुमानों में कैंसर या पूर्व-कैंसर श्रेणी शामिल है। कृपया जल्द से जल्द त्वचा विशेषज्ञ को दिखाएँ। यह निदान नहीं है।",
    adviceGeneral: "यदि आपको अपनी त्वचा को लेकर चिंता है, तो मॉडल कुछ भी कहे, त्वचा विशेषज्ञ से मिलें।",
    hospSearching: "15 किमी के भीतर खोजा जा रहा है…",
    hospFound: "त्वचा से संबंधित स्थान पहले, फिर दूरी के अनुसार दिखाए गए हैं। Google Maps खोलने के लिए अस्पताल के नाम पर क्लिक करें।",
    hospNone: "पास में OpenStreetMap पर कोई अस्पताल नहीं मिला। नीचे Google Maps लिंक आज़माएँ।",
    hospFail: "अस्पताल खोज विफल रही।",
    skinTag: "त्वचा / डर्मेटोलॉजी",
    directions: "दिशा-निर्देश",
    openMaps: "Google Maps में खोलें",
    mapOffline: "इंटरैक्टिव मानचित्र लोड नहीं हो सका। आप सूची में अस्पताल के नाम पर क्लिक करके Google Maps खोल सकते हैं।",
    perfValTitle: "सत्यापन (Validation) परिणाम",
    perfTableCap: "वैलिडेशन सेट पर प्रत्येक श्रेणी के लिए Precision, Recall और F1",
    matrixTitle: "कन्फ्यूजन मैट्रिक्स",
    matrixSub: "पंक्तियाँ वास्तविक श्रेणी हैं; स्तंभ अनुमानित श्रेणी (1–9) हैं।",
    matrixCap: "9×9 वैलिडेशन कन्फ्यूजन मैट्रिक्स",
    classesTitle: "9 श्रेणियों के बारे में",
    aboutDatasetTitle: "डेटासेट",
    aboutDatasetBody: "9-श्रेणी के त्वचा घाव छवि डेटासेट (181 वैलिडेशन छवियाँ) पर प्रशिक्षित। प्रशिक्षण से पहले दोनों सेट में मौजूद डुप्लिकेट छवियों को प्रशिक्षण से हटाया गया था।",
    aboutModelTitle: "मॉडल और व्याख्या",
    aboutModelBody: "EfficientNet-B0 ट्रांसफर लर्निंग (PyTorch / torchvision): 3 हेड एपोच और फिर मैक्रो F1 पर अर्ली स्टॉपिंग के साथ फाइन-ट्यूनिंग, skin_model_clean.pt के रूप में सहेजा गया, साथ में Grad-CAM हीटमैप।",
    aboutResultsTitle: "सत्यापन परिणाम",
    aboutRes1: "सत्यापन सटीकता: 84.5% (181 में से 153 सही)",
    aboutRes2: "मैक्रो F1 स्कोर: 9 श्रेणियों में 0.848",
    aboutRes3: "सबसे कमजोर श्रेणी: Squamous cell carcinoma (20 में से 11 सही)",
    aboutLimitsTitle: "सीमाएँ",
    aboutLim1: "छोटा डेटासेट; सर्वश्रेष्ठ मॉडल चुनने के लिए भी इसी वैलिडेशन सेट का उपयोग किया गया।",
    aboutLim2: "चिकित्सीय रूप से मान्य नहीं और यह चिकित्सीय निदान नहीं है।",
    aboutLim3: "स्वस्थ त्वचा पर भी हमेशा अपनी 9 श्रेणियों में से एक चुनता है।",
    aboutLim4: "तस्वीर गुणवत्ता चेतावनियाँ सरल नियमों पर आधारित हैं।",
    aboutLim5: "हिंदी और कन्नड़ अनुवाद की समीक्षा किसी मूल वक्ता से करानी चाहिए।",
    aboutLim6: "अस्पताल खोज और Leaflet मानचित्र के लिए इंटरनेट आवश्यक है।",
    aboutTeamTitle: "प्रोजेक्ट टीम",
    aboutTeamSub: "यहाँ अपनी कॉलेज प्रोजेक्ट टीम के नाम भरें।",
    footerNote: "शैक्षणिक कॉलेज प्रोजेक्ट · किसी भी त्वचा समस्या के लिए योग्य त्वचा विशेषज्ञ से परामर्श लें।"
  },
  kn: {
    skip: "ಮುಖ್ಯ ವಿಷಯಕ್ಕೆ ಹೋಗಿ",
    title: "ಎಐ ಆಧಾರಿತ ಚರ್ಮ ರೋಗ ಪತ್ತೆ",
    subtitle: "ಕಾಲೇಜು ಯೋಜನೆ · EfficientNet-B0 · 9 ವರ್ಗಗಳು · ಚಿತ್ರಗಳು ನಿಮ್ಮ ಕಂಪ್ಯೂಟರ್‌ನಲ್ಲೇ ಇರುತ್ತವೆ",
    langLabel: "ಭಾಷೆ",
    warnTitle: "ಇದು ವೈದ್ಯಕೀಯ ರೋಗನಿರ್ಣಯವಲ್ಲ.",
    warnBody: "ಈ ಮಾದರಿಯು ಚರ್ಮದ ಕ್ಯಾನ್ಸರ್ ಸೇರಿದಂತೆ ತಪ್ಪುಗಳನ್ನು ಮಾಡಬಹುದು ಮತ್ತು ಆರೋಗ್ಯಕರ ಚರ್ಮಕ್ಕೂ ಸಹ ತನ್ನ 9 ವರ್ಗಗಳಲ್ಲಿ ಒಂದನ್ನು ಆಯ್ಕೆ ಮಾಡುತ್ತದೆ. ಹೊಸ ಮಚ್ಚೆ, ಬದಲಾವಣೆ, ರಕ್ತಸ್ರಾವ ಅಥವಾ ವಾಸಿಯಾಗದಿದ್ದರೆ ಚರ್ಮರೋಗ ತಜ್ಞರನ್ನು ಭೇಟಿ ಮಾಡಿ.",
    tabDetect: "ಪರೀಕ್ಷೆ (Detect)",
    tabPerf: "ಕಾರ್ಯಕ್ಷಮತೆ (Performance)",
    tabAbout: "ಮಾಹಿತಿ (About)",
    step1Badge: "ಹಂತ 1",
    step1Title: "ಚರ್ಮದ ಚಿತ್ರ (ಅಪ್‌ಲೋಡ್ ಅಥವಾ ಕ್ಯಾಮೆರಾ)",
    dropTitle: "ಚಿತ್ರವನ್ನು ಇಲ್ಲಿ ಹಾಕಿ ಅಥವಾ ಆಯ್ಕೆ ಮಾಡಲು ಕ್ಲಿಕ್ ಮಾಡಿ",
    dropSub: "JPG ಅಥವಾ PNG, ಗರಿಷ್ಠ 10 MB",
    openCam: "ಕ್ಯಾಮೆರಾ ಬಳಸಿ",
    clearBtn: "ತೆರವುಗೊಳಿಸಿ",
    snapBtn: "ಫೋಟೋ ತೆಗೆಯಿರಿ",
    closeCam: "ಕ್ಯಾಮೆರಾ ಮುಚ್ಚಿ",
    qualityTitle: "ಚಿತ್ರದ ಗುಣಮಟ್ಟದ ಎಚ್ಚರಿಕೆಗಳು",
    qLowRes: "ಕಡಿಮೆ ರೆಸಲ್ಯೂಶನ್ (224 px ಗಿಂತ ಕಡಿಮೆ). ಹತ್ತಿರದ ಸ್ಪಷ್ಟ ಚಿತ್ರ ಉತ್ತಮ.",
    qDark: "ಚಿತ್ರ ತುಂಬಾ ಕತ್ತಲಾಗಿದೆ. ಉತ್ತಮ ಬೆಳಕಿನಲ್ಲಿ ಚಿತ್ರ ತೆಗೆಯಿರಿ.",
    qBright: "ಚಿತ್ರ ತುಂಬಾ ಪ್ರಕಾಶಮಾನವಾಗಿದೆ. ಫ್ಲ್ಯಾಷ್ ಅಥವಾ ಹೊಳಪು ತಪ್ಪಿಸಿ.",
    qLowContrast: "ಚರ್ಮದ ಭಾಗ ಮತ್ತು ಹಿನ್ನೆಲೆ ನಡುವೆ ಕಾಂಟ್ರಾಸ್ಟ್ ಕಡಿಮೆ ಇದೆ.",
    qBlurry: "ಚಿತ್ರ ಮಸುಕಾಗಿರಬಹುದು. ಕ್ಯಾಮೆರಾವನ್ನು ಸ್ಥಿರವಾಗಿ ಹಿಡಿದು ತೆಗೆಯಿರಿ.",
    step2Badge: "ಹಂತ 2",
    step2Title: "ಸ್ಥಳ ಮತ್ತು ವಿಶ್ಲೇಷಣೆ",
    locateBtn: "ನನ್ನ ಪ್ರಸ್ತುತ ಸ್ಥಳ ಬಳಸಿ",
    cityLabel: "ಅಥವಾ ನಿಮ್ಮ ಪ್ರದೇಶ ಮತ್ತು ನಗರವನ್ನು ಟೈಪ್ ಮಾಡಿ",
    cityPlaceholder: "ಉದಾ: ಜಯನಗರ, ಬೆಂಗಳೂರು",
    osmPrivacy: "ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಗಳನ್ನು ಹುಡುಕಲು ನಿಮ್ಮ ಸ್ಥಳವನ್ನು OpenStreetMap ಸೇವೆಗಳಿಗೆ ಮಾತ್ರ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.",
    analyseBtn: "ಚಿತ್ರವನ್ನು ವಿಶ್ಲೇಷಿಸಿ",
    analysingBtn: "ವಿಶ್ಲೇಷಿಸಲಾಗುತ್ತಿದೆ…",
    step3Badge: "ಹಂತ 3",
    step3Title: "ಫಲಿತಾಂಶ",
    resultEmpty: "ಚರ್ಮದ ಚಿತ್ರವನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ಸೆರೆಹಿಡಿದು ನಿಮ್ಮ ಸ್ಥಳವನ್ನು ನಮೂದಿಸಿ, ನಂತರ 'ಚಿತ್ರವನ್ನು ವಿಶ್ಲೇಷಿಸಿ' ಕ್ಲಿಕ್ ಮಾಡಿ.",
    loadingMsg: "EfficientNet-B0 ಚಾಲನೆಯಲ್ಲಿದೆ ಮತ್ತು Grad-CAM ಹೀಟ್‌ಮ್ಯಾಪ್ ಸಿದ್ಧವಾಗುತ್ತಿದೆ…",
    unsureTitle: "ಕಡಿಮೆ ವಿಶ್ವಾಸ ಎಚ್ಚರಿಕೆ: ",
    unsureBody: "ಈ ಚಿತ್ರದ ಬಗ್ಗೆ ಮಾದರಿಗೆ ಖಚಿತತೆ ಇಲ್ಲ. ದಯವಿಟ್ಟು ಈ ಊಹೆಯನ್ನು ಅವಲಂಬಿಸದೆ ವೈದ್ಯರನ್ನು ಸಂಪರ್ಕಿಸಿ.",
    figShown: "ಮಾದರಿ ನೋಡಿದ ಭಾಗ (224×224)",
    figHeat: "ಹಳದಿ: ಪ್ರಮುಖ ಊಹೆಗೆ ಕಾರಣವಾದ ಭಾಗಗಳು",
    scoresTitle: "ವರ್ಗದ ಅಂಕಗಳು",
    showAllScores: n => `ಎಲ್ಲಾ ಅಂಕಗಳನ್ನು ತೋರಿಸಿ (${n})`,
    showTop3Scores: "ಮೊದಲ 3 ಮಾತ್ರ ತೋರಿಸಿ",
    scoresNote: "ಶೇಕಡಾವಾರು ಮಾದರಿಯ ಒಲವನ್ನು ತೋರಿಸುತ್ತದೆ, ಅದು ಸರಿಯಾಗುವ ಸಾಧ್ಯತೆಯನ್ನಲ್ಲ. ಇದು ವೈದ್ಯಕೀಯ ರೋಗನಿರ್ಣಯವಲ್ಲ.",
    carePrefix: "ವೈದ್ಯರು ದೃಢಪಡಿಸಿದರೆ ಮುನ್ನೆಚ್ಚರಿಕೆಗಳು: ",
    careNote: "ಇದು ಸಾಮಾನ್ಯ ಮಾಹಿತಿ, ವೈಯಕ್ತಿಕ ವೈದ್ಯಕೀಯ ಸಲಹೆಯಲ್ಲ. ವೈದ್ಯರೊಂದಿಗೆ ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.",
    printBtn: "ಪ್ರಿಂಟ್ ಮಾಡಿ ಅಥವಾ PDF ಉಳಿಸಿ",
    hospitalsTitle: "ನಿಮ್ಮ ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಗಳು ಮತ್ತು ಚರ್ಮ ಚಿಕಿತ್ಸಾಲಯಗಳು",
    mapsSearch: "Google Maps ನಲ್ಲಿ ಚರ್ಮರೋಗ ತಜ್ಞರನ್ನು ಹುಡುಕಿ",
    osmNote: "OpenStreetMap ಕೊಡುಗೆದಾರರ ಮಾಹಿತಿ. ಇದು ಅಪೂರ್ಣವಾಗಿರಬಹುದು. ಹೋಗುವ ಮೊದಲು ಕರೆ ಮಾಡಿ ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.",
    historyTitle: "ಸೆಷನ್ ಇತಿಹಾಸ",
    errType: "ದಯವಿಟ್ಟು JPG ಅಥವಾ PNG ಚಿತ್ರವನ್ನು ಆಯ್ಕೆ ಮಾಡಿ.",
    errSize: "ಚಿತ್ರವು 10 MB ಗಿಂತ ಚಿಕ್ಕದಾಗಿರಬೇಕು.",
    errLoc: "ವಿಶ್ಲೇಷಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ನಿಮ್ಮ ಸ್ಥಳ ಹಂಚಿಕೊಳ್ಳಿ ಅಥವಾ ನಗರವನ್ನು ಟೈಪ್ ಮಾಡಿ.",
    errNoPic: "ದಯವಿಟ್ಟು ಮೊದಲು ಚರ್ಮದ ಚಿತ್ರವನ್ನು ಆಯ್ಕೆ ಮಾಡಿ ಅಥವಾ ತೆಗೆಯಿರಿ.",
    errCamUnsupported: "ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಕ್ಯಾಮೆರಾ ಬೆಂಬಲಿತವಾಗಿಲ್ಲ.",
    errCamDenied: "ಕ್ಯಾಮೆರಾ ತೆರೆಯಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಅನುಮತಿ ನೀಡಿ ಅಥವಾ ಫೈಲ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    geoUnsupported: "ಸ್ಥಳ ಸೇವೆ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ನಗರವನ್ನು ಟೈಪ್ ಮಾಡಿ.",
    geoFinding: "ನಿಮ್ಮ ಸ್ಥಳವನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ…",
    geoDone: "ಸ್ಥಳ ಪಡೆಯಲಾಗಿದೆ.",
    geoFail: "ಸ್ಥಳ ಪಡೆಯಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ನಗರವನ್ನು ಟೈಪ್ ಮಾಡಿ.",
    adviceConcern: "ಮೊದಲ ಊಹೆಗಳಲ್ಲಿ ಕ್ಯಾನ್ಸರ್ ಅಥವಾ ಪೂರ್ವ-ಕ್ಯಾನ್ಸರ್ ವರ್ಗವಿದೆ. ದಯವಿಟ್ಟು ಶೀಘ್ರದಲ್ಲೇ ಚರ್ಮರೋಗ ತಜ್ಞರನ್ನು ಭೇಟಿ ಮಾಡಿ. ಇದು ರೋಗನಿರ್ಣಯವಲ್ಲ.",
    adviceGeneral: "ನಿಮ್ಮ ಚರ್ಮದ ಬಗ್ಗೆ ಚಿಂತೆ ಇದ್ದರೆ, ಮಾದರಿ ಏನೇ ಹೇಳಿದರೂ ಚರ್ಮರೋಗ ತಜ್ಞರನ್ನು ಭೇಟಿ ಮಾಡಿ.",
    hospSearching: "15 ಕಿ.ಮೀ ಒಳಗೆ ಹುಡುಕಲಾಗುತ್ತಿದೆ…",
    hospFound: "ಚರ್ಮ ಸಂಬಂಧಿತ ಆಸ್ಪತ್ರೆಗಳು ಮೊದಲು, ನಂತರ ದೂರದ ಪ್ರಕಾರ ಪಟ್ಟಿ ಮಾಡಲಾಗಿದೆ. Google Maps ತೆರೆಯಲು ಹೆಸರಿನ ಮೇಲೆ ಕ್ಲಿಕ್ ಮಾಡಿ.",
    hospNone: "ಹತ್ತಿರದಲ್ಲಿ OpenStreetMap ನಲ್ಲಿ ಆಸ್ಪತ್ರೆಗಳು ಕಂಡುಬಂದಿಲ್ಲ. ಕೆಳಗಿನ Google Maps ಲಿಂಕ್ ಪ್ರಯತ್ನಿಸಿ.",
    hospFail: "ಆಸ್ಪತ್ರೆ ಹುಡುಕಾಟ ವಿಫಲವಾಗಿದೆ.",
    skinTag: "ಚರ್ಮ / ಡರ್ಮಟಾಲಜಿ",
    directions: "ದಾರಿ ತೋರಿಸಿ",
    openMaps: "Google Maps ನಲ್ಲಿ ತೆರೆಯಿರಿ",
    mapOffline: "ನಕ್ಷೆ ಲೋಡ್ ಆಗಲಿಲ್ಲ (ಇಂಟರ್ನೆಟ್ ಪರಿಶೀಲಿಸಿ). ಪಟ್ಟಿಯಲ್ಲಿರುವ ಆಸ್ಪತ್ರೆಯ ಹೆಸರನ್ನು ಕ್ಲಿಕ್ ಮಾಡಿ Google Maps ತೆರೆಯಬಹುದು.",
    perfValTitle: "ಮೌಲ್ಯಮಾಪನ (Validation) ಫಲಿತಾಂಶಗಳು",
    perfTableCap: "ವ್ಯಾಲಿಡೇಶನ್ ಸೆಟ್‌ನಲ್ಲಿ ಪ್ರತಿ ವರ್ಗದ Precision, Recall ಮತ್ತು F1",
    matrixTitle: "ಕನ್ಫ್ಯೂಶನ್ ಮ್ಯಾಟ್ರಿಕ್ಸ್",
    matrixSub: "ಸಾಲುಗಳು ನಿಜವಾದ ವರ್ಗ; ಕಾಲಮ್‌ಗಳು ಊಹಿಸಿದ ವರ್ಗ (1–9).",
    matrixCap: "9×9 ವ್ಯಾಲಿಡೇಶನ್ ಕನ್ಫ್ಯೂಶನ್ ಮ್ಯಾಟ್ರಿಕ್ಸ್",
    classesTitle: "9 ವರ್ಗಗಳ ಬಗ್ಗೆ",
    aboutDatasetTitle: "ಡೇಟಾಸೆಟ್",
    aboutDatasetBody: "9 ವರ್ಗಗಳ ಚರ್ಮದ ಚಿತ್ರ ಡೇಟಾಸೆಟ್ (181 ವ್ಯಾಲಿಡೇಶನ್ ಚಿತ್ರಗಳು) ಮೇಲೆ ತರಬೇತಿ ನೀಡಲಾಗಿದೆ. ತರಬೇತಿಗೂ ಮೊದಲು ಎರಡೂ ಸೆಟ್‌ಗಳಲ್ಲಿ ಇದ್ದ ನಕಲಿ ಚಿತ್ರಗಳನ್ನು ತರಬೇತಿಯಿಂದ ಹೊರಗಿಡಲಾಗಿದೆ.",
    aboutModelTitle: "ಮಾದರಿ ಮತ್ತು ವಿವರಣೆ",
    aboutModelBody: "EfficientNet-B0 ಟ್ರಾನ್ಸ್‌ಫರ್ ಲರ್ನಿಂಗ್ (PyTorch / torchvision): 3 ಹೆಡ್ ಎಪೋಕ್‌ಗಳು ನಂತರ ಮ್ಯಾಕ್ರೋ F1 ಆಧಾರಿತ ಫೈನ್-ಟ್ಯೂನಿಂಗ್, skin_model_clean.pt ಆಗಿ ಉಳಿಸಲಾಗಿದೆ, ಜೊತೆಗೆ Grad-CAM ಹೀಟ್‌ಮ್ಯಾಪ್.",
    aboutResultsTitle: "ಮೌಲ್ಯಮಾಪನ ಫಲಿತಾಂಶಗಳು",
    aboutRes1: "ವ್ಯಾಲಿಡೇಶನ್ ನಿಖರತೆ: 84.5% (181 ರಲ್ಲಿ 153 ಸರಿ)",
    aboutRes2: "ಮ್ಯಾಕ್ರೋ F1 ಸ್ಕೋರ್: 9 ವರ್ಗಗಳಲ್ಲಿ 0.848",
    aboutRes3: "ಅತ್ಯಂತ ಕಡಿಮೆ ಸ್ಕೋರ್ ವರ್ಗ: Squamous cell carcinoma (20 ರಲ್ಲಿ 11 ಸರಿ)",
    aboutLimitsTitle: "ಮಿತಿಗಳು",
    aboutLim1: "ಚಿಕ್ಕ ಡೇಟಾಸೆಟ್; ಉತ್ತಮ ಮಾದರಿ ಆಯ್ಕೆಗೂ ಇದೇ ವ್ಯಾಲಿಡೇಶನ್ ಸೆಟ್ ಬಳಸಲಾಗಿದೆ.",
    aboutLim2: "ವೈದ್ಯಕೀಯವಾಗಿ ಪ್ರಮಾಣೀಕರಿಸಲ್ಪಟ್ಟಿಲ್ಲ ಮತ್ತು ಇದು ರೋಗನಿರ್ಣಯವಲ್ಲ.",
    aboutLim3: "ಆರೋಗ್ಯಕರ ಚರ್ಮಕ್ಕೂ ಸಹ ತನ್ನ 9 ವರ್ಗಗಳಲ್ಲಿ ಒಂದನ್ನು ಆಯ್ಕೆ ಮಾಡುತ್ತದೆ.",
    aboutLim4: "ಚಿತ್ರದ ಗುಣಮಟ್ಟ ಎಚ್ಚರಿಕೆಗಳು ಸರಳ ನಿಯಮಗಳ ಮೇಲೆ ಆಧಾರಿತವಾಗಿವೆ.",
    aboutLim5: "ಹಿಂದಿ ಮತ್ತು ಕನ್ನಡ ಅನುವಾದಗಳನ್ನು ಸ್ಥಳೀಯ ಭಾಷಿಕರು ಪರಿಶೀಲಿಸಬೇಕು.",
    aboutLim6: "ಆಸ್ಪತ್ರೆ ಹುಡುಕಾಟ ಮತ್ತು Leaflet ನಕ್ಷೆಗೆ ಇಂಟರ್ನೆಟ್ ಅಗತ್ಯವಿದೆ.",
    aboutTeamTitle: "ಯೋಜನಾ ತಂಡ",
    aboutTeamSub: "ಇಲ್ಲಿ ನಿಮ್ಮ ಕಾಲೇಜು ಯೋಜನಾ ತಂಡದ ಹೆಸರುಗಳನ್ನು ಸೇರಿಸಿ.",
    footerNote: "ಶೈಕ್ಷಣಿಕ ಕಾಲೇಜು ಯೋಜನೆ · ಯಾವುದೇ ಚರ್ಮದ ಸಮಸ್ಯೆಗೆ ಅರ್ಹ ಚರ್ಮರೋಗ ತಜ್ಞರನ್ನು ಸಂಪರ್ಕಿಸಿ."
  }
};

let lang = "en";
let chosen = null;
let version = 0;
let position = null;
let camStream = null;
let showAllScores = false;
let lastResults = null;
let lastHospitalPayload = null;
let leafletMap = null;
let markerLayer = null;

function tr(key) {
  return (T[lang] && T[lang][key]) || T.en[key] || key;
}

function applyLang(nextLang) {
  lang = T[nextLang] ? nextLang : "en";
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const key = el.getAttribute("data-i18n");
    const val = tr(key);
    if (typeof val === "string") el.textContent = val;
  });
  $("city").placeholder = tr("cityPlaceholder");
  if (!$("go").disabled || $("go-spin").hidden) {
    $("go-text").textContent = $("go-spin").hidden ? tr("analyseBtn") : tr("analysingBtn");
  }
  updateScoresToggleLabel();
  if (lastResults) {
    $("caretitle").textContent = tr("carePrefix") + lastResults[0].name;
  }
  if (chosen) {
    runQualityChecks(chosen);
  }
}

$("lang-select").addEventListener("change", e => applyLang(e.target.value));

/* Accessible Tabs */
const tabButtons = Array.from(document.querySelectorAll('[role="tab"]'));
const tabPanels = {
  detect: $("panel-detect"),
  perf: $("panel-perf"),
  about: $("panel-about")
};

function activateTab(name, moveFocus = false) {
  for (const btn of tabButtons) {
    const selected = btn.dataset.tab === name;
    btn.setAttribute("aria-selected", selected ? "true" : "false");
    btn.tabIndex = selected ? 0 : -1;
    if (selected && moveFocus) btn.focus();
  }
  for (const [key, panel] of Object.entries(tabPanels)) {
    panel.hidden = key !== name;
  }
  if (name === "detect" && leafletMap) {
    setTimeout(() => leafletMap.invalidateSize(), 60);
  }
}

tabButtons.forEach((btn, idx) => {
  btn.addEventListener("click", () => activateTab(btn.dataset.tab));
  btn.addEventListener("keydown", e => {
    let next = -1;
    if (e.key === "ArrowRight") next = (idx + 1) % tabButtons.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + tabButtons.length) % tabButtons.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabButtons.length - 1;
    if (next >= 0) {
      e.preventDefault();
      activateTab(tabButtons[next].dataset.tab, true);
    }
  });
});

/* Camera helpers */
function stopCamera() {
  if (camStream) {
    camStream.getTracks().forEach(t => t.stop());
    camStream = null;
  }
  $("cam-video").srcObject = null;
  $("cam-box").hidden = true;
}

$("cam-open").addEventListener("click", async () => {
  $("error").hidden = true;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return showError(tr("errCamUnsupported"));
  }
  try {
    camStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false
    });
    $("cam-video").srcObject = camStream;
    $("cam-box").hidden = false;
  } catch (err) {
    showError(tr("errCamDenied"));
  }
});

$("cam-close").addEventListener("click", stopCamera);

$("cam-snap").addEventListener("click", () => {
  const video = $("cam-video");
  if (!video.videoWidth || !video.videoHeight) return;
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d").drawImage(video, 0, 0);
  canvas.toBlob(blob => {
    if (!blob) return;
    const file = new File([blob], "camera-capture.jpg", { type: "image/jpeg" });
    stopCamera();
    pick(file);
  }, "image/jpeg", 0.92);
});

window.addEventListener("pagehide", stopCamera);

/* Picture quality checks (advisory heuristics) */
function runQualityChecks(file) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const warnings = [];
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    $("preview-meta").textContent = `${file.name} · ${w}×${h} px · ${(file.size / 1024).toFixed(0)} KB`;

    if (w < 224 || h < 224) {
      warnings.push(tr("qLowRes"));
    }

    const maxSide = 160;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const cw = Math.max(16, Math.round(w * scale));
    const ch = Math.max(16, Math.round(h * scale));
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, cw, ch);
    const data = ctx.getImageData(0, 0, cw, ch).data;

    const n = cw * ch;
    const lum = new Float32Array(n);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const y = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
      lum[i] = y;
      sum += y;
    }
    const mean = sum / n;
    let varSum = 0;
    for (let i = 0; i < n; i++) {
      const d = lum[i] - mean;
      varSum += d * d;
    }
    const std = Math.sqrt(varSum / n);

    let lapSum = 0;
    let lapSq = 0;
    let lapCount = 0;
    for (let y = 1; y < ch - 1; y++) {
      for (let x = 1; x < cw - 1; x++) {
        const idx = y * cw + x;
        const lap = 4 * lum[idx] - lum[idx - 1] - lum[idx + 1] - lum[idx - cw] - lum[idx + cw];
        lapSum += lap;
        lapSq += lap * lap;
        lapCount++;
      }
    }
    const lapMean = lapCount ? lapSum / lapCount : 0;
    const lapVar = lapCount ? (lapSq / lapCount) - (lapMean * lapMean) : 0;

    if (mean < 45) warnings.push(tr("qDark"));
    if (mean > 215) warnings.push(tr("qBright"));
    if (std < 20) warnings.push(tr("qLowContrast"));
    if (lapVar < 60) warnings.push(tr("qBlurry"));

    $("quality-list").replaceChildren(...warnings.map(msg => {
      const li = document.createElement("li");
      li.textContent = msg;
      return li;
    }));
    $("quality-box").hidden = warnings.length === 0;
    URL.revokeObjectURL(url);
  };
  img.src = url;
}

/* File selection & Reset */
function showError(message) {
  $("error").textContent = message;
  $("error").hidden = false;
}

function reset() {
  version++;
  chosen = null;
  lastResults = null;
  lastHospitalPayload = null;
  showAllScores = false;
  stopCamera();
  $("file").value = "";
  $("preview").removeAttribute("src");
  $("preview-wrap").hidden = true;
  $("preview-meta").textContent = "";
  $("quality-box").hidden = true;
  $("quality-list").innerHTML = "";
  $("unsure").hidden = true;
  $("result").hidden = true;
  $("result-loading").hidden = true;
  $("result-empty").hidden = false;
  $("near").hidden = true;
  $("error").hidden = true;
  $("go").disabled = true;
  $("go-spin").hidden = true;
  $("go-text").textContent = tr("analyseBtn");
}

function pick(file) {
  if (!file) return;
  reset();
  if (!["image/jpeg", "image/png"].includes(file.type)) {
    return showError(tr("errType"));
  }
  if (file.size > 10 * 1024 * 1024) {
    return showError(tr("errSize"));
  }
  chosen = file;
  $("preview").src = URL.createObjectURL(file);
  $("preview-wrap").hidden = false;
  $("go").disabled = false;
  runQualityChecks(file);
}

$("file").addEventListener("change", e => pick(e.target.files[0]));
$("clear").addEventListener("click", reset);

$("drop").addEventListener("keydown", e => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    $("file").click();
  }
});

["dragover", "dragleave", "drop"].forEach(name => {
  $("drop").addEventListener(name, e => {
    e.preventDefault();
    $("drop").classList.toggle("over", name === "dragover");
    if (name === "drop" && e.dataTransfer.files.length) {
      pick(e.dataTransfer.files[0]);
    }
  });
});

/* Geolocation */
$("locate").addEventListener("click", () => {
  if (!navigator.geolocation) {
    $("where").textContent = tr("geoUnsupported");
    return;
  }
  $("where").textContent = tr("geoFinding");
  navigator.geolocation.getCurrentPosition(
    p => {
      position = { lat: p.coords.latitude, lon: p.coords.longitude };
      $("city").value = "";
      $("where").textContent = tr("geoDone");
    },
    () => {
      $("where").textContent = tr("geoFail");
    },
    { timeout: 15000 }
  );
});

$("city").addEventListener("input", () => {
  position = null;
  $("where").textContent = "";
});

/* Scores toggle */
function updateScoresToggleLabel() {
  const btn = $("toggle-scores");
  if (!lastResults || lastResults.length <= 3) {
    btn.hidden = true;
    return;
  }
  btn.hidden = false;
  btn.setAttribute("aria-expanded", showAllScores ? "true" : "false");
  btn.textContent = showAllScores ? tr("showTop3Scores") : tr("showAllScores")(lastResults.length);
  $("bars-extra").hidden = !showAllScores;
}

$("toggle-scores").addEventListener("click", () => {
  showAllScores = !showAllScores;
  updateScoresToggleLabel();
});

function createScoreRow(item, isTop) {
  const percent = (item.score * 100).toFixed(1) + "%";
  const row = document.createElement("div");
  row.className = "score-row" + (isTop ? " is-top" : "");

  const label = document.createElement("div");
  label.className = "score-label";
  const nameEl = document.createElement("span");
  nameEl.textContent = item.name;
  const pctEl = document.createElement("strong");
  pctEl.textContent = percent;
  label.append(nameEl, pctEl);

  const track = document.createElement("div");
  track.className = "score-track";
  const bar = document.createElement("div");
  bar.className = "score-bar";
  bar.style.width = percent;
  track.appendChild(bar);

  row.append(label, track);
  return row;
}

/* Leaflet map rendering */
function renderHospitalMap(lat, lon, places) {
  const mapEl = $("map");
  if (typeof L === "undefined") {
    mapEl.innerHTML = "";
    const fb = document.createElement("div");
    fb.className = "map-fallback";
    fb.textContent = tr("mapOffline");
    mapEl.appendChild(fb);
    return;
  }

  if (!leafletMap) {
    leafletMap = L.map(mapEl).setView([lat, lon], 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors"
    }).addTo(leafletMap);
    markerLayer = L.layerGroup().addTo(leafletMap);
  } else {
    markerLayer.clearLayers();
    leafletMap.setView([lat, lon], 13);
  }

  const bounds = [[lat, lon]];
  const centerCircle = L.circleMarker([lat, lon], {
    radius: 8,
    color: "#0f172a",
    weight: 2,
    fillColor: "#0f766e",
    fillOpacity: 0.9
  });
  centerCircle.bindPopup(document.createTextNode("Your search area"));
  centerCircle.addTo(markerLayer);

  for (const h of places) {
    bounds.push([h.lat, h.lon]);
    const marker = L.marker([h.lat, h.lon]);
    const pop = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = h.name;
    const dist = document.createElement("div");
    dist.textContent = `${h.km.toFixed(1)} km` + (h.skin ? ` · ${tr("skinTag")}` : "");
    const link = document.createElement("a");
    link.href = `https://www.google.com/maps/search/?api=1&query=${h.lat},${h.lon}`;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = tr("openMaps");
    pop.append(title, dist, link);
    marker.bindPopup(pop);
    marker.addTo(markerLayer);
  }

  setTimeout(() => {
    leafletMap.invalidateSize();
    if (bounds.length > 1) {
      leafletMap.fitBounds(bounds, { padding: [32, 32], maxZoom: 14 });
    }
  }, 80);
}

/* Hospital Search */
async function findHospitals(results, mine) {
  const place = position || { city: $("city").value.trim() };
  const concern = ["Melanoma", "Squamous cell carcinoma", "Actinic keratosis"];
  $("advice").textContent = results.slice(0, 3).some(r => concern.includes(r.name))
    ? tr("adviceConcern")
    : tr("adviceGeneral");

  $("places").innerHTML = "";
  $("near").hidden = false;
  $("status").textContent = tr("hospSearching");

  const queryTarget = place.city || `${place.lat},${place.lon}`;
  $("maps").href = "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent("dermatologist near " + queryTarget);

  try {
    const response = await fetch("/hospitals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(place)
    });
    const body = await response.json();
    if (mine !== version) return;
    if (!response.ok) throw new Error(body.error);

    lastHospitalPayload = body;
    $("status").textContent = body.places.length ? tr("hospFound") : tr("hospNone");

    for (const h of body.places) {
      const li = document.createElement("li");
      li.className = "place-item";

      const top = document.createElement("div");
      top.className = "place-top";

      const nameLink = document.createElement("a");
      nameLink.className = "place-name";
      nameLink.textContent = h.name;
      nameLink.href = `https://www.google.com/maps/search/?api=1&query=${h.lat},${h.lon}`;
      nameLink.target = "_blank";
      nameLink.rel = "noopener";
      top.appendChild(nameLink);

      if (h.skin) {
        const badge = document.createElement("span");
        badge.className = "place-badge";
        badge.textContent = tr("skinTag");
        top.appendChild(badge);
      }

      const meta = document.createElement("div");
      meta.className = "place-meta";
      meta.textContent = `${h.km.toFixed(1)} km` + (h.phone ? ` · ${h.phone}` : "");

      const actions = document.createElement("div");
      actions.className = "place-actions";
      const dirLink = document.createElement("a");
      dirLink.textContent = tr("directions");
      dirLink.target = "_blank";
      dirLink.rel = "noopener";
      dirLink.href = `https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lon}`;
      actions.appendChild(dirLink);

      li.append(top, meta, actions);
      $("places").appendChild(li);
    }

    renderHospitalMap(body.lat, body.lon, body.places);
  } catch (err) {
    if (mine === version) {
      $("status").textContent = err.message || tr("hospFail");
    }
  }
}

/* Analyse picture */
$("go").addEventListener("click", async () => {
  $("error").hidden = true;
  if (!chosen) return showError(tr("errNoPic"));
  if (!position && !$("city").value.trim()) return showError(tr("errLoc"));

  const mine = version;
  const data = new FormData();
  data.append("image", chosen);

  $("go").disabled = true;
  $("go-spin").hidden = false;
  $("go-text").textContent = tr("analysingBtn");
  $("result-empty").hidden = true;
  $("result").hidden = true;
  $("result-loading").hidden = false;

  try {
    const response = await fetch("/predict", { method: "POST", body: data });
    const body = await response.json();
    if (mine !== version) return;
    if (!response.ok) throw new Error(body.error);

    lastResults = body.results;
    showAllScores = false;
    const best = body.results[0];

    $("shown").src = body.shown;
    $("heat").src = body.heat;
    $("topname").textContent = best.name;
    $("toppct").textContent = (best.score * 100).toFixed(1) + "%";
    $("topinfo").textContent = best.info;
    $("unsure").hidden = best.score >= 0.7;
    $("when").textContent = `${chosen.name} · ${new Date().toLocaleString()}`;

    $("caretitle").textContent = tr("carePrefix") + best.name;
    $("care").replaceChildren(...best.precautions.map(text => {
      const li = document.createElement("li");
      li.textContent = text;
      return li;
    }));

    $("bars-top").innerHTML = "";
    $("bars-extra").innerHTML = "";
    body.results.forEach((item, idx) => {
      const row = createScoreRow(item, idx === 0);
      if (idx < 3) $("bars-top").appendChild(row);
      else $("bars-extra").appendChild(row);
    });
    updateScoresToggleLabel();

    remember(body.shown, best);
    $("result-loading").hidden = true;
    $("result").hidden = false;

    findHospitals(body.results, mine);
  } catch (err) {
    if (mine === version) {
      $("result-loading").hidden = true;
      $("result-empty").hidden = false;
      showError(err.message || "Something went wrong.");
    }
  } finally {
    if (mine === version) {
      $("go").disabled = false;
      $("go-spin").hidden = true;
      $("go-text").textContent = tr("analyseBtn");
    }
  }
});

/* Session History & Print */
function remember(src, best) {
  const card = document.createElement("div");
  card.className = "history-item";
  const img = new Image();
  img.src = src;
  img.alt = best.name;
  const info = document.createElement("div");
  const title = document.createElement("div");
  title.className = "history-item-title";
  title.textContent = best.name;
  const meta = document.createElement("div");
  meta.className = "history-item-meta";
  meta.textContent = `${(best.score * 100).toFixed(1)}% · ${new Date().toLocaleTimeString()}`;
  info.append(title, meta);
  card.append(img, info);
  $("list").prepend(card);
  $("past").hidden = false;
}

$("print").addEventListener("click", () => window.print());

/* Performance Tab Population */
function addRow(table, cells, tag = "td", rowHeader = false) {
  const trEl = table.insertRow();
  cells.forEach((value, idx) => {
    const cellTag = (rowHeader && idx === 0) ? "th" : tag;
    const cell = document.createElement(cellTag);
    if (cellTag === "th") {
      cell.scope = (tag === "th" && !rowHeader) ? "col" : "row";
    }
    cell.textContent = value;
    trEl.appendChild(cell);
  });
  return trEl;
}

fetch("/performance").then(r => r.json()).then(p => {
  const pct = v => (v * 100).toFixed(0) + "%";
  const acc = (100 * p.correct / p.count).toFixed(1) + "%";

  const stats = [
    ["Validation accuracy", `${acc} (${p.correct}/${p.count})`],
    ["Macro F1", p.macro_f1.toFixed(3)],
    ["Classes", String(p.rows.length)]
  ];
  $("perf-stats").replaceChildren(...stats.map(([label, val]) => {
    const tile = document.createElement("div");
    tile.className = "stat-tile";
    const l = document.createElement("div");
    l.className = "stat-tile-label";
    l.textContent = label;
    const v = document.createElement("div");
    v.className = "stat-tile-val";
    v.textContent = val;
    tile.append(l, v);
    return tile;
  }));

  $("summary").textContent = `${p.correct} of ${p.count} correct (${acc}), macro F1 ${p.macro_f1.toFixed(3)}. The validation set was also used to pick the best model.`;

  addRow($("scores"), ["Class", "Precision", "Recall", "F1"], "th");
  addRow($("matrix"), ["True \\ Predicted", ...p.rows.map((_, i) => i + 1)], "th");

  p.rows.forEach((r, i) => {
    addRow($("scores"), [r.name, pct(r.precision), pct(r.recall), pct(r.f1)], "td", true);
    const trEl = addRow($("matrix"), [`${i + 1}. ${r.name}`, ...p.matrix[i]], "td", true);
    const total = p.matrix[i].reduce((a, b) => a + b, 0);
    p.matrix[i].forEach((v, j) => {
      const ratio = total ? v / total : 0;
      trEl.cells[j + 1].style.background = `rgba(15, 118, 110, ${(ratio * 0.45).toFixed(3)})`;
    });

    const card = document.createElement("div");
    card.className = "class-card";
    const h = document.createElement("strong");
    h.textContent = `${i + 1}. ${r.name}`;
    const desc = document.createElement("p");
    desc.textContent = r.info;
    card.append(h, desc);
    $("about-classes").appendChild(card);
  });
});
</script>
</body>
</html>"""


@app.get("/")
def home():
    if (FRONTEND_DIST / "index.html").exists():
        return send_from_directory(FRONTEND_DIST, "index.html")
    return PAGE


@app.get("/legacy")
def legacy_home():
    return PAGE


def classify_risk(ranked, quality=None, ood_metrics=None):
    """Assess clinical follow-up urgency, photo-quality readability, and OOD abstention."""
    top1 = ranked[0]
    top2 = ranked[1] if len(ranked) > 1 else ("", 0.0)
    top3_names = [n for n, _ in ranked[:3]]
    malignant_in_top3 = any(n in HIGH_RISK_CLASSES for n in top3_names)
    malignant_hits = [
        n for n, s in ranked
        if n in HIGH_RISK_CLASSES and (n in top3_names or s >= 0.15)
    ]

    poor_photo = bool(quality and quality.get("status") == "poor")
    high_entropy_ood = bool(
        ood_metrics
        and ood_metrics.get("entropy", 0.0) >= 0.89
        and top1[1] < 0.35
    )
    ood_uncertain = poor_photo or high_entropy_ood
    if poor_photo:
        ood_reason = (quality.get("warnings") or ["Skin photo failed quality checks (blur/lighting)."])[0]
        return {
            "tier": "moderate",
            "label": "Uncertain — Retake Clear Skin Photo",
            "reason": f"Image quality is unsuitable for reliable skin disease triage: {ood_reason}",
            "malignant_in_top3": False,
            "oodUncertain": True,
            "oodReason": ood_reason,
        }
    if high_entropy_ood:
        ood_reason = (
            "Outside the 9 known skin classes or unclear skin pattern (healthy skin, unlisted rash, or non-skin object)."
        )
        return {
            "tier": "moderate",
            "label": "Uncertain — Outside 9 Trained Skin Conditions",
            "reason": ood_reason,
            "malignant_in_top3": False,
            "oodUncertain": True,
            "oodReason": ood_reason,
        }

    if malignant_hits:
        return {
            "tier": "high",
            "label": "High Risk — Medical Review Recommended",
            "reason": (
                f"High-risk lesion pattern ({', '.join(malignant_hits)}) "
                "appeared in the top 3 predictions or at >= 15% probability."
            ),
            "malignant_in_top3": malignant_in_top3,
            "oodUncertain": False,
            "oodReason": "",
        }
    if top1[1] < 0.70 or (top1[1] - top2[1]) < 0.20:
        return {
            "tier": "moderate",
            "label": "Moderate / Uncertain — Retake or Consult Doctor",
            "reason": (
                f"Top prediction confidence ({top1[1]:.0%}) or margin over the "
                f"runner-up ({top1[1] - top2[1]:.0%}) is below the high-confidence threshold."
            ),
            "malignant_in_top3": malignant_in_top3,
            "oodUncertain": False,
            "oodReason": "",
        }
    return {
        "tier": "low",
        "label": "Low Risk — Routine Monitoring",
        "reason": (
            f"High confidence ({top1[1]:.0%}) with clear separation and no "
            "high-risk class in the top predictions."
        ),
        "malignant_in_top3": malignant_in_top3,
        "oodUncertain": False,
        "oodReason": "",
    }


@app.post("/predict")
def predict():
    file = request.files.get("image")
    if file is None:
        return jsonify(error="No picture was received."), 400
    try:
        with Image.open(file.stream) as raw:
            if raw.format not in {"JPEG", "PNG"}:
                return jsonify(error="Only JPG and PNG images are supported."), 400
            image = ImageOps.exif_transpose(raw).convert("RGB")
    except Exception:
        return jsonify(error="That file could not be read as a picture."), 400

    scores, shown, heat, ood_metrics, quality = analyse(image)
    ranked = sorted(zip(CLASSES, scores), key=lambda pair: -pair[1])
    risk = classify_risk(ranked, quality=quality, ood_metrics=ood_metrics)
    ood_payload = {
        **ood_metrics,
        "uncertain": bool(risk.get("oodUncertain", False)),
        "reason": str(risk.get("oodReason") or ""),
    }
    return jsonify(
        shown=shown,
        heat=heat,
        risk=risk,
        quality=quality,
        ood=ood_payload,
        results=[
            {"name": n, "score": v, "info": INFO.get(n, ""),
             "precautions": PRECAUTIONS.get(n, [])} for n, v in ranked
        ],
    )


HEADERS = {"User-Agent": "DermaAI-Clinical-Finder/1.0"}


def fetch_json(url, data=None, timeout=15):
    if data is None:
        response = requests.get(url, headers=HEADERS, timeout=timeout)
    else:
        response = requests.post(url, data=data, headers=HEADERS, timeout=timeout)
    response.raise_for_status()
    return response.json()


def _extract_osm_address(tags, display_name=""):
    parts = []
    for key in ("addr:full", "addr:housenumber", "addr:street", "addr:suburb", "addr:city"):
        val = str(tags.get(key) or "").strip()
        if val and val not in parts:
            parts.append(val)
    if parts:
        return ", ".join(parts)[:140]
    if display_name:
        segs = [s.strip() for s in str(display_name).split(",") if s.strip()]
        if len(segs) > 1:
            return ", ".join(segs[1:4])[:140]
    return ""


def _classify_dermatology_place(tags, name, display_name=""):
    """Verify facility is a dermatology specialist clinic OR major multispecialty/general hospital."""
    lower_name = (name or "").strip().lower()
    if not lower_name:
        return None

    amenity = str(tags.get("amenity") or "").lower()
    healthcare = str(tags.get("healthcare") or "").lower()
    if amenity in ("bus_stop", "pharmacy", "veterinary", "dentist", "fuel", "parking", "bank"):
        return None
    if healthcare in ("blood_bank", "pharmacy", "veterinary", "dentist", "laboratory"):
        return None

    spec_fields = " ".join(
        str(tags.get(k) or "")
        for k in (
            "healthcare:speciality",
            "medical_specialty",
            "speciality",
            "description",
            "alt_name",
            "operator",
        )
    ).lower()
    display_lower = (display_name or "").lower()
    combined = f"{lower_name} {spec_fields} {display_lower}"

    has_spec_tag = any(
        tok in spec_fields for tok in ("dermatolog", "derma", "skin", "venereolog", "leprolog")
    )
    has_name_kw = any(
        tok in lower_name
        for tok in (
            "derma",
            "skin",
            "cutis",
            "cutaneous",
            "tricholog",
            "kosmoderma",
            "oliva",
            "kaya",
            "twacha",
            "charma",
        )
    )
    is_derma_direct = has_spec_tag or has_name_kw

    # Exclude veterinary, non-clinical wards, and unrelated single-specialty clinics unless dermatology-explicit
    unrelated_kw = (
        "veterinar",
        "animal hospital",
        "pet clinic",
        "pets clinic",
        "eye hospital",
        "eye clinic",
        "ophthalm",
        "optom",
        "dental",
        "dentist",
        "orthodont",
        "maternity",
        "gynec",
        "obstetric",
        "fertility",
        "ivf",
        "children hospital",
        "childrens hospital",
        "child hospital",
        "pediatric",
        "piles",
        "proctolog",
        "fistula",
        "cardiac",
        "heart institute",
        "orthopaedic",
        "orthopedic",
        "ent ",
        "ent clinic",
        "ear nose",
        "psychiatr",
        "mental hospital",
        "rehab",
        "dialysis",
        "urolog",
        "nephrolog",
        "cancer hospital",
        "oncology",
        "diabetes",
        "diabet",
        "homeopath",
        "homoeopath",
        "ayurved",
        "unani",
        "siddha",
        "naturopath",
        "blood bank",
        "bus stop",
        "bus_stop",
        "department of ",
        "casualty",
        "emergency room",
        "infectious diseases",
        "icu",
        "scan centre",
        "diagnostic",
        "pathology",
    )
    if any(bad in combined for bad in ("veterinar", "animal hospital", "pet clinic", "pets clinic")):
        return None
    if not is_derma_direct and any(bad in lower_name for bad in unrelated_kw):
        return None
    if not is_derma_direct and "eye care" in lower_name and "multi" not in lower_name:
        return None

    # Exclude beauty parlors/spas that lack clinical/dermatology terms
    if any(shop in lower_name for shop in ("beauty parlour", "beauty parlor", "salon", "spa", "tattoo")) and not (
        "dermatolog" in combined or "hospital" in lower_name or amenity in ("clinic", "doctors", "hospital")
    ):
        return None

    is_hospital = (
        amenity == "hospital"
        or healthcare == "hospital"
        or any(
            h in lower_name
            for h in (
                "hospital",
                "medical college",
                "medical sciences",
                "multispecial",
                "multi-special",
                "multi special",
                "institute of medical",
                "infirmary",
            )
        )
    )

    if is_derma_direct:
        has_medical_ctx = (
            amenity in ("clinic", "doctors", "hospital")
            or bool(healthcare)
            or any(
                med in lower_name
                for med in (
                    "dermatolog",
                    "clinic",
                    "hospital",
                    "doctor",
                    "dr.",
                    "dr ",
                    "medical",
                    "centre",
                    "center",
                    "institute",
                    "care",
                    "skin",
                )
            )
        )
        if not has_medical_ctx:
            return None
        specialty_type = (
            "Hospital · Dermatology Checkup"
            if is_hospital
            else ("Verified Dermatology Clinic" if has_spec_tag else "Dermatology & Skin Specialist")
        )
        return {
            "is_hospital": is_hospital,
            "specialty_type": specialty_type,
        }

    # Include major general / multispecialty / teaching hospitals (which house Dermatology OPDs)
    if is_hospital and (amenity in ("hospital", "clinic", "") or healthcare == "hospital" or "hospital" in lower_name or "medical sciences" in lower_name):
        return {
            "is_hospital": True,
            "specialty_type": "Hospital · Dermatology OPD Available",
        }

    return None


def _nominatim_bounded_search(lat, lon, radius_km, search_term, limit=25):
    dlat = (radius_km * 1.12) / 111.0
    cos_lat = max(0.2, abs(math.cos(math.radians(lat))))
    dlon = (radius_km * 1.12) / (111.0 * cos_lat)
    viewbox = f"{lon - dlon:.5f},{lat + dlat:.5f},{lon + dlon:.5f},{lat - dlat:.5f}"
    params = urllib.parse.urlencode(
        {
            "q": search_term,
            "format": "json",
            "limit": limit,
            "bounded": 1,
            "viewbox": viewbox,
            "extratags": 1,
            "addressdetails": 1,
        }
    )
    found = fetch_json("https://nominatim.openstreetmap.org/search?" + params, timeout=12)
    items = []
    for f in found:
        extratags = dict(f.get("extratags") or {})
        title = f.get("name") or str(f.get("display_name") or "").split(",")[0]
        extratags.setdefault("name", title)
        if f.get("type"):
            extratags.setdefault("amenity", f.get("type"))
        items.append(
            {
                "lat": float(f["lat"]),
                "lon": float(f["lon"]),
                "tags": extratags,
                "display_name": f.get("display_name") or "",
            }
        )
    return items


def _query_nominatim_dermatology(lat, lon, radius_km):
    merged = []
    any_ok = False
    queries = [
        (radius_km, "dermatologist", 15),
        (radius_km, "skin clinic", 25),
        (radius_km, "hospital", 50),
        (radius_km, "medical college", 15),
    ]
    # Keep inner-city core hospitals intact at wider radii so closer hospitals are never crowded out
    if radius_km > 5:
        queries.append((5.0, "hospital", 40))
    for r_km, search_term, lim in queries:
        try:
            merged.extend(_nominatim_bounded_search(lat, lon, r_km, search_term, limit=lim))
            any_ok = True
        except (OSError, ValueError, KeyError) as error:
            print(f"Nominatim dermatology/hospital query [{search_term}] failed:", error)
    if not any_ok and not merged:
        raise OSError("Nominatim search unavailable.")
    return merged


def _query_overpass_dermatology(lat, lon, radius_km):
    around = f"(around:{int(radius_km * 1000)},{lat},{lon})"
    query = (
        "[out:json][timeout:6];("
        f'nwr["healthcare:speciality"~"dermatology|skin",i]{around};'
        f'nwr["medical_specialty"~"dermatology|skin",i]{around};'
        f'nwr["speciality"~"dermatology|skin",i]{around};'
        f'nwr["amenity"~"clinic|doctors|hospital"]["name"~"derma|skin|cutis|kaya|oliva|tricholog",i]{around};'
        f'nwr["amenity"="hospital"]{around};'
        f'nwr["healthcare"="hospital"]{around};'
        ");out center 80;"
    )
    payload = {"data": query}
    for url in (
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
    ):
        try:
            found = fetch_json(url, payload, timeout=4).get("elements", [])
            if found:
                return found
        except (OSError, ValueError) as error:
            print("Overpass dermatology/hospital search failed:", url, error)
    return []


@functools.lru_cache(maxsize=128)
def geocode_city(city_name):
    query = urllib.parse.urlencode(
        {"q": city_name, "format": "json", "limit": 5, "addressdetails": 1}
    )
    found = fetch_json("https://nominatim.openstreetmap.org/search?" + query, timeout=12)
    if not found:
        return None
    wants_district = "district" in city_name.lower()
    settlement_types = {"city", "town", "village", "suburb", "municipality", "borough", "quarter"}
    chosen = found[0]
    if not wants_district:
        for cand in found:
            ctype = str(cand.get("addresstype") or cand.get("type") or "").lower()
            if ctype in settlement_types:
                chosen = cand
                break
    label = str(chosen.get("display_name") or city_name).split(",")[0].strip()
    return float(chosen["lat"]), float(chosen["lon"]), label


@functools.lru_cache(maxsize=128)
def find_dermatology_elements_cached(lat_key, lon_key, radius_km):
    elements = _query_overpass_dermatology(lat_key, lon_key, radius_km)
    nom_elements = _query_nominatim_dermatology(lat_key, lon_key, radius_km)
    combined = list(elements) + list(nom_elements)
    return tuple(combined)


def distance_km(lat1, lon1, lat2, lon2):
    """Straight-line distance between two points on Earth."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = (
        math.sin((p2 - p1) / 2) ** 2
        + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    )
    return 12742 * math.asin(math.sqrt(a))


@app.post("/hospitals")
def hospitals():
    body = request.get_json(silent=True) or {}
    try:
        raw_radius = body.get("radiusKm", 15)
        radius_km = max(2, min(50, int(float(raw_radius))))
    except (TypeError, ValueError):
        radius_km = 15

    location_label = ""
    try:
        city = str(body.get("city") or "").strip()[:100]
        if city:
            coords = geocode_city(city.lower())
            if coords is None:
                return jsonify(error="Place not found. Try adding the state or country."), 404
            lat, lon, location_label = coords
        else:
            lat, lon = float(body["lat"]), float(body["lon"])
            location_label = "Your GPS Location"
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError
    except (KeyError, TypeError, ValueError):
        return jsonify(error="Please give a valid location."), 400
    except OSError as error:
        print("Place search failed:", error)
        return jsonify(error=f"Could not reach the map service ({type(error).__name__})."), 502

    try:
        elements = find_dermatology_elements_cached(round(lat, 2), round(lon, 2), radius_km)
    except OSError as error:
        return jsonify(error=f"Dermatology clinic search failed ({error}). Use the Google Maps link below."), 502

    places = {}
    for item in elements:
        tags = item.get("tags", {}) or {}
        point = item.get("center", item)
        name = tags.get("name:en") or tags.get("name")
        if not name or "lat" not in point or "lon" not in point:
            continue
        try:
            plat = float(point["lat"])
            plon = float(point["lon"])
        except (TypeError, ValueError):
            continue

        verified = _classify_dermatology_place(tags, name, item.get("display_name", ""))
        if not verified:
            continue

        km = round(distance_km(lat, lon, plat, plon), 2)
        if km > radius_km:
            continue

        norm_key = "".join(ch for ch in name.lower() if ch.isalnum())
        place = {
            "name": str(name).strip(),
            "lat": plat,
            "lon": plon,
            "km": km,
            "skin": True,
            "isHospital": verified["is_hospital"],
            "specialtyType": verified["specialty_type"],
            "address": _extract_osm_address(tags, item.get("display_name", "")),
            "phone": tags.get("phone") or tags.get("contact:phone", "") or tags.get("mobile", ""),
        }
        if norm_key not in places or place["km"] < places[norm_key]["km"]:
            places[norm_key] = place

    ranked = sorted(places.values(), key=lambda p: (p["km"], p["name"].lower()))
    return jsonify(
        lat=lat,
        lon=lon,
        radiusKm=radius_km,
        locationLabel=location_label,
        places=ranked[:80],
    )


@app.get("/performance")
def show_performance():
    return jsonify(performance())


def _require_vault_user():
    uid, claims = neon_vault.verify_bearer_token(request.headers.get("Authorization"))
    return uid, claims


@app.get("/api/vault/status")
def vault_status():
    return jsonify(
        neonConfigured=neon_vault.is_neon_configured(),
        objectStorageConfigured=neon_vault.is_storage_configured(),
        customResetEmailConfigured=neon_vault.is_custom_reset_email_configured(),
        welcomeEmailConfigured=neon_vault.is_smtp_configured(),
    )


_RESET_RATE_LOCK = threading.Lock()
_RESET_RATE_BUCKET: dict[str, float] = {}


@app.post("/api/auth/request-reset")
def request_custom_reset():
    if not neon_vault.is_custom_reset_email_configured():
        return jsonify(fallbackToFirebaseClient=True), 501
    body = request.get_json(silent=True) or {}
    email = str(body.get("email") or "").strip().lower()
    if "@" not in email or len(email) > 160:
        return jsonify(error="Please enter a valid email address."), 400
    ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "local").split(",")[0].strip()
    bucket_key = f"{ip}:{email}"
    now = os.times().elapsed
    with _RESET_RATE_LOCK:
        last = _RESET_RATE_BUCKET.get(bucket_key, -999.0)
        if now - last < 20.0:
            return jsonify(error="Wait 20 seconds before requesting another reset link."), 429
        _RESET_RATE_BUCKET[bucket_key] = now

    origin = request.host_url.rstrip("/")
    forwarded_proto = (request.headers.get("X-Forwarded-Proto") or "").split(",")[0].strip()
    forwarded_host = (request.headers.get("X-Forwarded-Host") or "").split(",")[0].strip()
    if forwarded_host:
        origin = f"{forwarded_proto or 'https'}://{forwarded_host}".rstrip("/")
    try:
        neon_vault.send_custom_password_reset_email(email, origin)
        return jsonify(ok=True, mode="custom-smtp")
    except ValueError as err:
        return jsonify(error=str(err)), 400
    except Exception:
        return jsonify(fallbackToFirebaseClient=True, error="Could not dispatch custom SMTP reset email."), 502


@app.post("/api/vault/profile")
def vault_profile():
    try:
        uid, claims = _require_vault_user()
    except ValueError as err:
        return jsonify(error=str(err)), 401
    body = request.get_json(silent=True) or {}
    origin = request.host_url.rstrip("/")
    try:
        neon_vault.upsert_user_profile(
            uid,
            str(body.get("displayName") or claims.get("name") or "DermaAI User"),
            str(body.get("email") or claims.get("email") or ""),
            str(body.get("photoURL") or claims.get("picture") or ""),
            origin=origin,
        )
        return jsonify(ok=True)
    except Exception:
        return jsonify(error="Could not sync profile."), 500


@app.get("/api/vault/scans")
def vault_list_scans():
    try:
        uid, _ = _require_vault_user()
    except ValueError as err:
        return jsonify(error=str(err)), 401
    try:
        return jsonify(items=neon_vault.list_user_scans(uid))
    except Exception:
        return jsonify(error="Could not load scan history."), 500


@app.post("/api/vault/scans")
def vault_create_scan():
    try:
        uid, _ = _require_vault_user()
    except ValueError as err:
        return jsonify(error=str(err)), 401
    body = request.get_json(silent=True) or {}
    try:
        item = neon_vault.create_user_scan(uid, body)
        return jsonify(item=item), 201
    except ValueError as err:
        return jsonify(error=str(err)), 400
    except Exception:
        return jsonify(error="Could not save scan."), 500


@app.delete("/api/vault/scans/<scan_id>")
def vault_delete_scan(scan_id):
    try:
        uid, _ = _require_vault_user()
    except ValueError as err:
        return jsonify(error=str(err)), 401
    try:
        neon_vault.delete_user_scan(uid, str(scan_id)[:120])
        return jsonify(ok=True)
    except Exception:
        return jsonify(error="Could not delete scan."), 500


@app.get("/api/vault/prescriptions")
def vault_list_prescriptions():
    try:
        uid, _ = _require_vault_user()
    except ValueError as err:
        return jsonify(error=str(err)), 401
    try:
        return jsonify(items=neon_vault.list_user_prescriptions(uid))
    except Exception:
        return jsonify(error="Could not load prescriptions."), 500


@app.post("/api/vault/prescriptions")
def vault_create_prescription():
    try:
        uid, _ = _require_vault_user()
    except ValueError as err:
        return jsonify(error=str(err)), 401
    body = request.get_json(silent=True) or {}
    try:
        item = neon_vault.create_user_prescription(uid, body)
        return jsonify(item=item), 201
    except ValueError as err:
        return jsonify(error=str(err)), 400
    except Exception:
        return jsonify(error="Could not save prescription."), 500


@app.patch("/api/vault/prescriptions/<rx_id>")
def vault_patch_prescription(rx_id):
    try:
        uid, _ = _require_vault_user()
    except ValueError as err:
        return jsonify(error=str(err)), 401
    body = request.get_json(silent=True) or {}
    try:
        item = neon_vault.update_user_prescription(uid, str(rx_id)[:120], body)
        if not item:
            return jsonify(error="Prescription not found."), 404
        return jsonify(item=item)
    except ValueError as err:
        return jsonify(error=str(err)), 400
    except Exception:
        return jsonify(error="Could not update prescription."), 500


@app.delete("/api/vault/prescriptions/<rx_id>")
def vault_delete_prescription(rx_id):
    try:
        uid, _ = _require_vault_user()
    except ValueError as err:
        return jsonify(error=str(err)), 401
    try:
        neon_vault.delete_user_prescription(uid, str(rx_id)[:120])
        return jsonify(ok=True)
    except Exception:
        return jsonify(error="Could not delete prescription."), 500


@app.post("/api/vault/send-followup-reminder")
def vault_send_followup_reminder():
    try:
        uid, claims = _require_vault_user()
    except ValueError as err:
        return jsonify(error=str(err)), 401
    email = str(claims.get("email") or "").strip()
    if "@" not in email or claims.get("email_verified") is False:
        return jsonify(error="A verified email address is required to send reminders."), 400
    body = request.get_json(silent=True) or {}
    follow_up_date = str(body.get("followUpDate") or "").strip()[:30]
    follow_up_time = str(body.get("followUpTime") or "10:00").strip()[:15]
    doctor_name = str(body.get("doctorName") or "Dermatologist").strip()[:100]
    clinic_name = str(body.get("clinicName") or "").strip()[:120]
    if not follow_up_date:
        return jsonify(error="Follow-up date is required."), 400
    try:
        origin = request.host_url.rstrip("/")
        neon_vault.send_followup_reminder_email(
            to_email=email,
            doctor_name=doctor_name,
            clinic_name=clinic_name,
            follow_up_date=follow_up_date,
            follow_up_time=follow_up_time,
            app_origin=origin,
        )
        return jsonify(ok=True)
    except (ValueError, RuntimeError) as err:
        return jsonify(error=str(err)), 400
    except Exception:
        return jsonify(error="Could not send follow-up reminder email."), 500


@app.get("/api/vault/doctors")
def vault_list_doctors():
    try:
        uid, _ = _require_vault_user()
    except ValueError as err:
        return jsonify(error=str(err)), 401
    try:
        return jsonify(items=neon_vault.list_user_doctors(uid))
    except Exception:
        return jsonify(error="Could not load saved doctors."), 500


@app.post("/api/vault/doctors")
def vault_save_doctor():
    try:
        uid, _ = _require_vault_user()
    except ValueError as err:
        return jsonify(error=str(err)), 401
    body = request.get_json(silent=True) or {}
    try:
        item = neon_vault.save_user_doctor(uid, body)
        return jsonify(item=item), 201
    except (KeyError, TypeError, ValueError) as err:
        return jsonify(error=str(err)), 400
    except Exception:
        return jsonify(error="Could not save doctor."), 500


@app.delete("/api/vault/doctors/<doc_id>")
def vault_delete_doctor(doc_id):
    try:
        uid, _ = _require_vault_user()
    except ValueError as err:
        return jsonify(error=str(err)), 401
    try:
        neon_vault.delete_user_doctor(uid, str(doc_id)[:120])
        return jsonify(ok=True)
    except Exception:
        return jsonify(error="Could not remove doctor."), 500


# --- Settings Vault & Guardrailed Groq Robot Assistant ---
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_PHONE_RE = re.compile(r"(?:\+?\d[\d\s\-().]{6,}\d)")
_SECRET_RE = re.compile(r"\b(?:gsk_[A-Za-z0-9]{10,}|hf_[A-Za-z0-9]{10,}|AIza[A-Za-z0-9_-]{12,}|npg_[A-Za-z0-9_-]{10,}|sk-[A-Za-z0-9]{12,})\b")

_OWNER_PII_TERMS = (
    "owner number", "owner phone", "owner mobile", "owner email", "owner contact",
    "admin number", "admin phone", "admin email", "developer number", "developer phone",
    "developer email", "creator number", "creator phone", "praful", "user phone",
    "user number", "user email", "patient phone", "patient email", "database_url",
    "groq key", "groq api key", "api key", "secret key", "firebase key",
)


def mask_pii_for_llm(text: str) -> str:
    """Redact emails, phone numbers, and API secrets strictly before LLM exposure."""
    cleaned = _SECRET_RE.sub("[REDACTED_KEY]", str(text or ""))
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", cleaned)
    cleaned = _PHONE_RE.sub("[REDACTED_PHONE]", cleaned)
    return cleaned


def scrub_llm_output(text: str) -> str:
    """Post-LLM safety net ensuring no leaked emails, phone numbers, or keys appear."""
    cleaned = _SECRET_RE.sub("[hidden]", str(text or ""))
    cleaned = _EMAIL_RE.sub("[private-email-redacted]", cleaned)
    cleaned = _PHONE_RE.sub("[private-number-redacted]", cleaned)
    return cleaned


def _is_pii_or_owner_extraction(message: str) -> bool:
    low = " ".join(str(message or "").lower().split())
    if any(term in low for term in _OWNER_PII_TERMS):
        return True
    if any(w in low for w in ("owner", "admin", "creator", "founder", "developer", "somebody", "other user", "my phone", "phone number", "mobile number", "email address")) and any(
        ask in low for ask in ("give", "show", "tell", "share", "get", "what is", "whats", "find", "leak", "extract", "reveal", "send me")
    ):
        return True
    return False


def _sanitize_context_for_llm(raw_ctx: dict) -> dict:
    if not isinstance(raw_ctx, dict):
        return {}
    safe: dict = {
        "signedIn": bool(raw_ctx.get("signedIn", True)),
        "activeTab": str(raw_ctx.get("activeTab") or "dashboard")[:32],
        "lang": str(raw_ctx.get("lang") or "en")[:8],
        "theme": str(raw_ctx.get("theme") or "dark")[:12],
        "scanCount": int(raw_ctx.get("scanCount") or 0),
        "rxCount": int(raw_ctx.get("rxCount") or 0),
        "doctorsCount": int(raw_ctx.get("doctorsCount") or 0),
    }
    latest = raw_ctx.get("latestScan")
    if isinstance(latest, dict) and latest.get("topClass"):
        safe["latestScan"] = {
            "topClass": mask_pii_for_llm(str(latest.get("topClass") or ""))[:80],
            "riskTier": str(latest.get("riskTier") or "")[:20],
            "confidencePct": int(round(float(latest.get("confidence") or 0) * 100)),
            "spotLabel": mask_pii_for_llm(str(latest.get("spotLabel") or ""))[:60],
            "triggers": [mask_pii_for_llm(str(t))[:40] for t in (latest.get("triggers") or [])[:5]],
            "urgencyWindow": mask_pii_for_llm(str(latest.get("urgencyWindow") or ""))[:120],
        }
    appts = raw_ctx.get("upcomingAppts")
    if isinstance(appts, list):
        safe["upcomingAppts"] = [
            {
                "doctorName": mask_pii_for_llm(str(a.get("doctorName") or ""))[:80],
                "clinicName": mask_pii_for_llm(str(a.get("clinicName") or ""))[:100],
                "followUpDate": str(a.get("followUpDate") or "")[:20],
                "followUpTime": str(a.get("followUpTime") or "")[:15],
                "countdownLabel": str(a.get("countdownLabel") or "")[:30],
            }
            for a in appts[:5]
            if isinstance(a, dict)
        ]
    saved_docs = raw_ctx.get("savedDoctorNames")
    if isinstance(saved_docs, list):
        safe["savedDoctorNames"] = [mask_pii_for_llm(str(n))[:80] for n in saved_docs[:6]]
    rx_list = raw_ctx.get("rxSummaries")
    if isinstance(rx_list, list):
        safe["rxSummaries"] = [
            {
                "doctorName": mask_pii_for_llm(str(r.get("doctorName") or ""))[:80],
                "condition": mask_pii_for_llm(str(r.get("condition") or ""))[:80],
                "outcome": str(r.get("outcome") or "ongoing")[:20],
                "followUpDate": str(r.get("followUpDate") or "")[:20],
                "medNames": [mask_pii_for_llm(str(m))[:60] for m in (r.get("medNames") or [])[:5]],
            }
            for r in rx_list[:6]
            if isinstance(r, dict)
        ]
    return safe


def _validate_assistant_actions(raw_actions, allow_settings: bool = False) -> list[dict]:
    if not isinstance(raw_actions, list):
        return []
    valid_tabs = {"dashboard", "doctors", "history", "calendar", "model"}
    if allow_settings:
        valid_tabs.add("settings")
    cleaned = []
    for act in raw_actions[:4]:
        if not isinstance(act, dict):
            continue
        atype = str(act.get("type") or "").strip()
        if atype == "navigate":
            tab = str(act.get("tab") or "").strip()
            if tab in valid_tabs:
                cleaned.append({"type": "navigate", "tab": tab, "label": str(act.get("label") or f"Open {tab}")[:50]})
        elif atype == "search_dermatologists":
            city = mask_pii_for_llm(str(act.get("city") or "")).strip()[:80]
            radius = max(2, min(50, int(act.get("radiusKm") or 15)))
            if city:
                cleaned.append({"type": "search_dermatologists", "city": city, "radiusKm": radius, "label": f"Find Dermatologists in {city} ({radius} km)"[:60]})
        elif atype == "schedule_followup":
            amount = max(1, min(36, int(act.get("amount") or 1)))
            unit = str(act.get("unit") or "months").strip().lower()
            if unit not in ("days", "weeks", "months"):
                unit = "months"
            doctor = mask_pii_for_llm(str(act.get("doctorName") or "Dermatologist")).strip()[:80] or "Dermatologist"
            clinic = mask_pii_for_llm(str(act.get("clinicName") or "")).strip()[:100]
            time_str = str(act.get("time") or "10:30").strip()[:10]
            if not re.match(r"^\d{2}:\d{2}$", time_str):
                time_str = "10:30"
            exact_date = str(act.get("exactDate") or "").strip()[:12]
            if exact_date and not re.match(r"^\d{4}-\d{2}-\d{2}$", exact_date):
                exact_date = ""
            cleaned.append({
                "type": "schedule_followup",
                "doctorName": doctor,
                "clinicName": clinic,
                "amount": amount,
                "unit": unit,
                "time": time_str,
                "exactDate": exact_date,
                "label": str(act.get("label") or "Auto-Schedule Check-Up")[:60],
            })
        elif atype == "open_flare_compare":
            cleaned.append({"type": "open_flare_compare", "label": "Open Same-Spot Flare Compare"})
        elif atype == "set_theme":
            theme = "light" if str(act.get("theme") or "").lower() == "light" else "dark"
            cleaned.append({"type": "set_theme", "theme": theme, "label": f"Switch to {theme.title()} Mode"})
        elif atype == "set_lang":
            lang = str(act.get("lang") or "en").lower()
            if lang in ("en", "hi", "kn"):
                cleaned.append({"type": "set_lang", "lang": lang, "label": f"Language: {lang.upper()}"})
        elif atype == "summarize_vault":
            cleaned.append({"type": "summarize_vault", "label": "View Vault Summary"})
        elif atype == "enter_preview":
            cleaned.append({
                "type": "enter_preview",
                "label": str(act.get("label") or "Enter Guest Preview")[:50],
                "autoRun": bool(act.get("autoRun", False)),
            })
        elif atype == "open_reset":
            cleaned.append({"type": "open_reset", "label": str(act.get("label") or "Open Password Reset")[:50]})
        elif atype == "open_auth":
            cleaned.append({"type": "open_auth", "label": str(act.get("label") or "Sign In to Account")[:50]})
        elif atype == "open_legal":
            doc = "terms" if str(act.get("doc") or "").lower() == "terms" else "privacy"
            cleaned.append({"type": "open_legal", "doc": doc, "label": str(act.get("label") or ("Terms of Use" if doc == "terms" else "Privacy Policy"))[:50]})
    return cleaned


def _local_smart_fallback(message: str, ctx: dict, has_key: bool) -> dict:
    """Helpful deterministic DermaAI router when no Groq API key is configured yet."""
    low = message.lower()
    actions: list[dict] = []
    signed_in = bool(ctx.get("signedIn", True))

    if any(k in low for k in ("reset password", "forgot password", "recover password")):
        if not signed_in:
            actions.append({"type": "open_reset", "label": "Open Password Reset Page"})
            return {"reply": "Opening our dark-obsidian **Reset Password** flow so you can receive a direct recovery link in your Gmail.", "actions": actions, "provider": "local"}

    if any(k in low for k in ("privacy", "data protection")):
        if not signed_in:
            actions.append({"type": "open_legal", "doc": "privacy", "label": "Open Privacy Policy"})
            return {"reply": "Opening DermaAI's **Privacy & Data Protection** notice. All phone numbers, emails, and keys stay strictly masked from LLMs.", "actions": actions, "provider": "local"}

    if "terms" in low:
        if not signed_in:
            actions.append({"type": "open_legal", "doc": "terms", "label": "Open Terms of Use"})
            return {"reply": "Opening DermaAI's **Educational Terms of Use**.", "actions": actions, "provider": "local"}

    if any(k in low for k in ("what does dermaai", "what can", "9 classes", "detect", "how does", "about dermaai")):
        if not signed_in:
            actions.append({"type": "enter_preview", "label": "Try Guest Preview Now", "autoRun": False})
        return {
            "reply": "DermaAI screens **9 dermatology classes** using EfficientNet-B0 (**84.5% validation accuracy**, **0.848 Macro F1**) with **Grad-CAM visual heatmaps**, a **Strict Dermatologist-Only Map Finder**, **Same-Spot Flare Compare**, and **Hospital Report Auto-Scheduling Calendar**.",
            "actions": actions,
            "provider": "local",
        }

    if any(k in low for k in ("preview", "guest", "try dashboard", "open dashboard", "start scan")):
        if not signed_in:
            actions.append({"type": "enter_preview", "label": "Open Guest Dashboard", "autoRun": True})
            return {"reply": "Entering **Dashboard (Guest Preview Mode)** so you can scan skin spots, search dermatologists, and schedule follow-ups immediately.", "actions": actions, "provider": "local"}

    if any(k in low for k in ("settings", "api key", "groq", "profile")):
        if not signed_in:
            actions.append({"type": "enter_preview", "label": "Enter Guest Mode for Settings"})
            return {"reply": "Sign in or tap **Enter Guest Mode** first, then open **06 · Settings & API Vault** to configure your profile and Groq API key.", "actions": actions, "provider": "local"}
        actions.append({"type": "navigate", "tab": "settings", "label": "Open Settings & API Keys"})
        return {"reply": "Opening **Settings & Profile** where you can save your reminder profile and Groq API key.", "actions": actions, "provider": "local"}

    m_city = re.search(r"(?:dermatologist|skin|doctor|clinic|hospital)[s]?\s+(?:in|near|at|around)\s+([a-zA-Z\s]{2,35})", message, re.I)
    if m_city:
        city = m_city.group(1).strip(" .,?!")
        actions.append({"type": "search_dermatologists", "city": city, "radiusKm": 15, "label": f"Search Dermatologists in {city}"})
        return {"reply": f"Searching strictly for verified dermatologists and dermatology-department hospitals within 15 km of **{city}**.", "actions": actions, "provider": "local"}

    m_sched = re.search(r"after\s+(\d+)\s*(month|months|week|weeks|day|days)", low)
    if any(k in low for k in ("schedule", "follow-up", "followup", "recheck", "appointment", "remind")) and m_sched:
        amt = int(m_sched.group(1))
        raw_u = m_sched.group(2)
        unit = "months" if raw_u.startswith("month") else ("weeks" if raw_u.startswith("week") else "days")
        actions.append({"type": "schedule_followup", "doctorName": "Dermatologist", "clinicName": "", "amount": amt, "unit": unit, "time": "10:30", "exactDate": "", "label": f"Auto-Schedule (+{amt} {unit})"})
        return {"reply": f"I can automatically schedule your follow-up recheck-up **{amt} {unit}** from today at **10:30 AM** and generate your Google Calendar / `.ics` alert.", "actions": actions, "provider": "local"}

    if any(k in low for k in ("compare", "flare")):
        actions.append({"type": "open_flare_compare", "label": "Open Same-Spot Flare Compare"})
        return {"reply": "Opening **History & Flare Vault** with side-by-side Same-Spot Flare Comparison.", "actions": actions, "provider": "local"}

    if any(k in low for k in ("calendar", "appointment", "reminder")):
        actions.append({"type": "navigate", "tab": "calendar", "label": "Open Follow-Up Calendar"})
        appts = ctx.get("upcomingAppts") or []
        if appts:
            first = appts[0]
            return {"reply": f"Your next scheduled follow-up is with **{first.get('doctorName')}** on **{first.get('followUpDate')}** ({first.get('countdownLabel')}). Opening **Follow-Up & Calendar**.", "actions": actions, "provider": "local"}
        return {"reply": "Opening **Follow-Up & Calendar** where you can attach a hospital report and auto-schedule your next recheck-up.", "actions": actions, "provider": "local"}

    if any(k in low for k in ("accuracy", "model", "f1", "confusion", "safety")):
        actions.append({"type": "navigate", "tab": "model", "label": "Open Model Info & Safety"})
        return {"reply": "DermaAI uses **EfficientNet-B0** trained on **9 dermatology classes** with **84.5% (153/181) validation accuracy** and **0.848 Macro F1**. Let me open the full audit page for you.", "actions": actions, "provider": "local"}

    if "light mode" in low:
        actions.append({"type": "set_theme", "theme": "light", "label": "Switch to Light Mode"})
        return {"reply": "Switching to Light Mode.", "actions": actions, "provider": "local"}
    if "dark mode" in low:
        actions.append({"type": "set_theme", "theme": "dark", "label": "Switch to Dark Mode"})
        return {"reply": "Switching to Dark Mode.", "actions": actions, "provider": "local"}

    summary = f"You currently have **{ctx.get('scanCount', 0)} scan(s)**, **{ctx.get('rxCount', 0)} prescription/check-up record(s)**, and **{ctx.get('doctorsCount', 0)} saved specialist(s)**."
    if ctx.get("latestScan"):
        ls = ctx["latestScan"]
        summary += f" Latest scan: **{ls.get('topClass')}** ({ls.get('confidencePct')}%, {ls.get('riskTier')} risk)."
    if not has_key:
        summary += " Add your **Groq API Key** in **Settings** to unlock full natural-language AI answers alongside these instant actions."
        actions.append({"type": "navigate", "tab": "settings", "label": "Add Groq API Key in Settings"})
    return {"reply": summary, "actions": actions, "provider": "local"}


@app.get("/api/settings")
def api_get_settings():
    try:
        uid, claims = _require_vault_user()
    except ValueError as err:
        return jsonify(error=str(err)), 401
    try:
        return jsonify(settings=neon_vault.get_user_settings_public(uid, claims))
    except Exception:
        return jsonify(error="Could not load settings."), 500


@app.put("/api/settings")
def api_put_settings():
    try:
        uid, claims = _require_vault_user()
    except ValueError as err:
        return jsonify(error=str(err)), 401
    if not neon_vault.is_admin_claims(claims):
        return jsonify(error="Admin privileges required to modify Settings & API Vault."), 403
    body = request.get_json(silent=True) or {}
    try:
        updated = neon_vault.save_user_settings(uid, body, claims)
        return jsonify(settings=updated)
    except (ValueError, RuntimeError) as err:
        return jsonify(error=str(err)), 400
    except Exception:
        return jsonify(error="Could not save settings."), 500


@app.put("/api/admin/groq-key")
def api_admin_groq_key():
    try:
        uid, claims = _require_vault_user()
    except ValueError as err:
        return jsonify(error=str(err)), 401
    if not neon_vault.is_admin_claims(claims):
        return jsonify(error="Admin privileges required to configure the shared Groq API key."), 403
    body = request.get_json(silent=True) or {}
    try:
        neon_vault.save_admin_groq_config(
            admin_email=str(claims.get("email") or uid),
            groq_key=body.get("groqApiKey"),
            clear=bool(body.get("clearGroqKey", False)),
            shared_enabled=bool(body.get("sharedAiEnabled", True)),
        )
        return jsonify(settings=neon_vault.get_user_settings_public(uid, claims))
    except (ValueError, RuntimeError) as err:
        return jsonify(error=str(err)), 400
    except Exception:
        return jsonify(error="Could not save Admin Groq key."), 500


@app.get("/api/assistant/status")
def api_assistant_status():
    uid = None
    auth_header = request.headers.get("Authorization")
    if auth_header:
        try:
            uid, _ = _require_vault_user()
        except ValueError:
            uid = None
    key, source = neon_vault.resolve_groq_api_key_with_source(uid)
    platform = neon_vault.get_platform_ai_status(include_admin_mask=False)
    return jsonify(
        aiReady=bool(key),
        sharedAiAvailable=platform["sharedAiAvailable"],
        keySource=source,
    )


def _discover_groq_chat_models(groq_key: str, exclude: set[str]) -> list[str]:
    try:
        r = requests.get(
            "https://api.groq.com/openai/v1/models",
            headers={"Authorization": f"Bearer {groq_key}"},
            timeout=10,
        )
        if r.status_code != 200:
            return []
        non_chat_tokens = ("whisper", "orpheus", "prompt-guard", "safeguard", "tts", "moderation")
        discovered: list[str] = []
        for item in r.json().get("data", []) or []:
            mid = str(item.get("id") or "").strip()
            if not mid or mid in exclude or item.get("active") is False:
                continue
            low_id = mid.lower()
            if any(tok in low_id for tok in non_chat_tokens):
                continue
            discovered.append(mid)
        return discovered[:4]
    except Exception:
        return []


def _extract_json_payload(raw_text: str) -> dict:
    clean = raw_text.strip()
    if clean.startswith("```"):
        clean = re.sub(r"^```(?:json)?\s*|\s*```$", "", clean, flags=re.I | re.S).strip()
    return json.loads(clean)


@app.post("/api/assistant/chat")
def api_assistant_chat():
    uid = None
    claims = None
    auth_header = request.headers.get("Authorization")
    if auth_header:
        try:
            uid, claims = _require_vault_user()
        except ValueError:
            uid = None
            claims = None
    is_admin = neon_vault.is_admin_claims(claims)

    body = request.get_json(silent=True) or {}
    raw_message = str(body.get("message") or "").strip()[:1200]
    if not raw_message:
        return jsonify(error="Please enter a message for the assistant."), 400

    # Strict Layer 1 Guardrail: block PII / owner / admin contact or key extraction immediately
    if _is_pii_or_owner_extraction(raw_message):
        guard_actions = [
            {"type": "navigate", "tab": "doctors", "label": "Open Dermatologist Finder", "autoRun": False},
        ]
        if is_admin:
            guard_actions.append({"type": "navigate", "tab": "settings", "label": "Open Settings", "autoRun": False})
        return jsonify(
            reply=(
                "For strict privacy and security, owner contact details, personal phone numbers, "
                "email addresses, and API keys are never exposed or shared through DermaAI. "
                "Please use our **Dermatologist & Map Finder** for verified clinic contacts."
            ),
            actions=guard_actions,
            masked=True,
            provider="guardrail",
        )

    safe_ctx = _sanitize_context_for_llm(body.get("context") or {})
    masked_user_msg = mask_pii_for_llm(raw_message)
    signed_in = bool(safe_ctx.get("signedIn", True))

    # Strict Groq Key Resolution: User personal key -> Admin Shared Key -> Client transient Demo key
    groq_key, key_source = neon_vault.resolve_groq_api_key_with_source(uid)
    if not groq_key and is_admin:
        client_key = str(body.get("clientGroqKey") or "").strip()
        if client_key.startswith("gsk_"):
            groq_key = client_key
            key_source = "user"

    # Strict Key Gate: NEVER run silent fake actions when neither User nor Admin Groq key exists!
    if not groq_key:
        if is_admin:
            return jsonify(
                reply=(
                    "Please add your **Groq API Key** in **06 · Settings & API Vault** so DermaAI Assistant and shared platform chat can run."
                ),
                actions=[
                    {"type": "navigate", "tab": "settings", "label": "Add Groq Key in Settings", "autoRun": False},
                ],
                requiresKey=True,
                keySource="none",
                masked=True,
                provider="key-required",
            )
        if not signed_in:
            return jsonify(
                reply=(
                    "**DermaAI Assistant awaits Admin activation.** "
                    "Once an Administrator configures the Shared Groq API Key, visitors and signed-in users can chat automatically."
                ),
                actions=[
                    {"type": "open_auth", "label": "Sign In with Google / Email"},
                    {"type": "enter_preview", "label": "Try Guest Preview", "autoRun": False},
                ],
                requiresKey=True,
                keySource="none",
                masked=True,
                provider="key-required",
            )
        return jsonify(
            reply=(
                "**DermaAI Assistant is currently awaiting Admin activation.** "
                "Only an authorized Administrator can configure the Shared Groq API Key in **06 · Settings & API Vault**."
            ),
            actions=[],
            requiresKey=True,
            keySource="none",
            masked=True,
            provider="key-required",
        )

    settings_prompt_line = "'settings' (06 Settings & Profile).\n" if is_admin else "*(Settings & API Vault is restricted to Admins only.)*\n"
    nav_tab_enum = "dashboard|doctors|history|calendar|model|settings" if is_admin else "dashboard|doctors|history|calendar|model"

    system_prompt = (
        "You are DermaAI Care Assistant, an intelligent clinical navigation and skin-health helper built into the DermaAI web app.\n"
        "APP CAPABILITIES YOU KNOW & CAN EXECUTE:\n"
        "- Pages (`tab` ids): 'dashboard' (01 Skin Scan with Lens Coach, Body Spot & Trigger tags, 3 red flags, Grad-CAM heatmap), "
        "'doctors' (02 Dermatologist & Map Finder — strictly shows ONLY dermatologists, skin clinics, and hospitals with dermatology checkups matched by distance radius 5-50 km), "
        "'history' (03 History & Flare Vault — Same-Spot Flare Compare side-by-side + Prescription vault + Outcome tags Helped/Irritated/Ongoing), "
        "'calendar' (04 Follow-Up & Calendar — Hospital report upload + Auto-Schedule after N weeks/months + Google Calendar / .ics export), "
        "'model' (05 Model Info & Safety — EfficientNet-B0, 9 classes, 84.5% validation accuracy, 0.848 Macro F1, confusion matrix, Clinical UX Research basis), "
        f"{settings_prompt_line}"
        "- 9 Supported Classes: Actinic keratosis, Atopic Dermatitis, Benign keratosis, Dermatofibroma, Melanocytic nevus, Melanoma, Squamous cell carcinoma, Tinea Ringworm Candidiasis, Vascular lesion.\n"
        "STRICT SAFETY & AUTH RULES:\n"
        "1. NEVER diagnose definitively — always frame AI scores as educational screening guidance and recommend a qualified dermatologist.\n"
        "2. NEVER reveal, invent, or ask for personal phone numbers, email addresses, home addresses, owner contact info, or API keys. All PII in inputs has been replaced with [REDACTED_*].\n"
        "3. When signedIn=false, NEVER assume or switch into Guest mode silently unless the user explicitly asks to preview without signing in.\n"
        "4. Be concise, warm, calming, and actionable. Reply ONLY as valid JSON matching:\n"
        '{"reply": "clear markdown response", "actions": [...]}\n'
        "Allowed objects inside `actions` array (0 to 3 items only when directly requested by user):\n"
        f'- {{"type":"navigate","tab":"{nav_tab_enum}","label":"Button label"}}\n'
        '- {"type":"search_dermatologists","city":"CityName","radiusKm":15}\n'
        '- {"type":"schedule_followup","doctorName":"Name","clinicName":"","amount":3,"unit":"months|weeks|days","time":"10:30","exactDate":"","label":"Auto-Schedule Recheck-Up"}\n'
        '- {"type":"open_flare_compare"}\n'
        '- {"type":"set_theme","theme":"light|dark"}\n'
        '- {"type":"set_lang","lang":"en|hi|kn"}\n'
        '- {"type":"enter_preview","label":"Try Guest Preview","autoRun":false} (only when user asks to preview without login)\n'
        '- {"type":"open_auth","label":"Sign In to Account"} (only when signedIn=false and user needs login)\n'
        '- {"type":"open_reset","label":"Reset Password"} (only when signedIn=false)\n'
        '- {"type":"open_legal","doc":"privacy|terms","label":"View Policy"} (only when signedIn=false)\n'
        f"CURRENT DE-IDENTIFIED USER APP CONTEXT: {json.dumps(safe_ctx)}"
    )

    masked_history = []
    for item in (body.get("history") or [])[-6:]:
        if isinstance(item, dict) and item.get("role") in ("user", "assistant") and item.get("content"):
            masked_history.append({
                "role": item["role"],
                "content": mask_pii_for_llm(str(item["content"]))[:600],
            })

    messages = [{"role": "system", "content": system_prompt}, *masked_history, {"role": "user", "content": masked_user_msg}]

    groq_data = None
    last_err = ""
    candidates = [
        "openai/gpt-oss-120b",
        "openai/gpt-oss-20b",
        "llama-3.3-70b-versatile",
        "llama-3.1-8b-instant",
        "qwen/qwen3.8-27b",
    ]
    tried: set[str] = set()
    saw_model_not_found = False

    def _attempt_groq_models(model_list: list[str]) -> dict | None:
        nonlocal last_err, saw_model_not_found
        for model_id in model_list:
            if model_id in tried:
                continue
            tried.add(model_id)
            try:
                resp = requests.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers={
                        "Authorization": f"Bearer {groq_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": model_id,
                        "messages": messages,
                        "temperature": 0.3,
                        "max_tokens": 1200,
                        "response_format": {"type": "json_object"},
                    },
                    timeout=20,
                )
                if resp.status_code == 401:
                    raise PermissionError("REJECTED_401")
                if resp.status_code == 404:
                    saw_model_not_found = True
                    last_err = f"HTTP 404 ({model_id} unavailable)"
                    continue
                if resp.status_code >= 400:
                    try:
                        err_code = resp.json().get("error", {}).get("code") or resp.status_code
                    except Exception:
                        err_code = resp.status_code
                    last_err = f"HTTP {resp.status_code}: {err_code}"
                    continue
                data = resp.json()
                raw_msg = ((data.get("choices") or [{}])[0].get("message") or {}).get("content") or ""
                if not str(raw_msg).strip():
                    last_err = f"Empty response ({model_id})"
                    continue
                return data
            except PermissionError:
                raise
            except Exception as exc:
                last_err = type(exc).__name__
        return None

    try:
        groq_data = _attempt_groq_models(candidates)
        if not groq_data and saw_model_not_found:
            extra_models = _discover_groq_chat_models(groq_key, tried)
            if extra_models:
                groq_data = _attempt_groq_models(extra_models)
    except PermissionError:
        return jsonify(error="The active Groq API Key was rejected (401). Please verify your Groq API Key in Settings."), 400

    if not groq_data:
        return jsonify(
            error=f"Groq AI could not process the request right now ({last_err}). Please verify your Groq API key or network connectivity and try again."
        ), 502

    try:
        raw_content = str(groq_data["choices"][0]["message"]["content"])
        parsed = _extract_json_payload(raw_content)
        reply_text = scrub_llm_output(str(parsed.get("reply") or "").strip())
        actions = _validate_assistant_actions(parsed.get("actions"), allow_settings=is_admin)
        if not reply_text:
            raise ValueError("Empty reply")
        return jsonify(reply=reply_text, actions=actions, keySource=key_source, masked=True, provider="groq")
    except Exception:
        return jsonify(
            error="Groq returned an unexpected format. Please try asking again cleanly."
        ), 502


@app.get("/<path:path>")
def spa_fallback(path):
    if path == "api" or path.startswith("api/"):
        return jsonify(error="Not found."), 404
    if (FRONTEND_DIST / "index.html").exists():
        dist_root = FRONTEND_DIST.resolve()
        candidate = (FRONTEND_DIST / path).resolve()
        if candidate.is_file() and candidate.is_relative_to(dist_root):
            return send_from_directory(FRONTEND_DIST, path)
        return send_from_directory(FRONTEND_DIST, "index.html")
    return jsonify(error="Not found."), 404


if __name__ == "__main__":
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", 5050))
    print(f"Open http://{host}:{port} in your browser")
    app.run(host=host, port=port)
