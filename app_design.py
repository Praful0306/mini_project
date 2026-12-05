"""Redesigned web front end for AI-Based Skin Disease Detection. Runs locally."""
import base64
import io
import math
import os
import urllib.parse
from pathlib import Path

import requests
import torch
from flask import Flask, jsonify, request
from PIL import Image, ImageOps
from torch import nn
from torchvision import models, transforms

MODEL_FILE = Path(__file__).parent / "skin_model_clean.pt"
if not MODEL_FILE.exists():
    _alt_model = Path(__file__).resolve().parent.parent / "skin_project" / "skin_model_clean.pt"
    if _alt_model.exists():
        MODEL_FILE = _alt_model

# Load the model once, when the app starts
saved = torch.load(MODEL_FILE, map_location="cpu")
CLASSES = saved["classes"]
model = models.efficientnet_b0()
model.classifier[1] = nn.Linear(model.classifier[1].in_features, len(CLASSES))
model.load_state_dict(saved["state"])
model.eval()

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
        rows.append({"name": name, "precision": hit / guessed, "recall": hit / total,
                     "f1": 2 * hit / (total + guessed), "info": INFO.get(name, "")})
    correct = sum(MATRIX[i][i] for i in range(len(CLASSES)))
    count = sum(map(sum, MATRIX))
    return {"rows": rows, "matrix": MATRIX, "correct": correct, "count": count,
            "macro_f1": sum(r["f1"] for r in rows) / len(rows)}


def to_data_url(image):
    buffer = io.BytesIO()
    image.save(buffer, "PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode()


def analyse(image):
    """Return class scores and a Grad-CAM heatmap for the top class."""
    shown = transforms.functional.center_crop(transforms.functional.resize(image, 256), 224)
    x = prepare(image).unsqueeze(0).requires_grad_(True)
    maps = model.features(x)
    out = model.classifier(torch.flatten(model.avgpool(maps), 1))
    scores = out.softmax(1)[0]
    grads = torch.autograd.grad(out[0, scores.argmax()], maps)[0]
    cam = (grads.mean((2, 3), keepdim=True) * maps).sum(1, keepdim=True).relu()
    cam = nn.functional.interpolate(cam, (224, 224), mode="bilinear", align_corners=False)[0, 0]
    cam = (cam / cam.max().clamp(min=1e-8)).detach()
    mask = transforms.functional.to_pil_image((cam * 0.65).unsqueeze(0))
    heat = Image.composite(Image.new("RGB", shown.size, (255, 230, 0)), shown, mask)
    return scores.detach().tolist(), to_data_url(shown), to_data_url(heat)


app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024  # 10 MB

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
    return PAGE


@app.post("/predict")
def predict():
    file = request.files.get("image")
    if file is None:
        return jsonify(error="No picture was received."), 400
    try:
        image = ImageOps.exif_transpose(Image.open(file.stream)).convert("RGB")
    except Exception:
        return jsonify(error="That file could not be read as a picture."), 400

    scores, shown, heat = analyse(image)
    ranked = sorted(zip(CLASSES, scores), key=lambda pair: -pair[1])
    return jsonify(shown=shown, heat=heat, results=[
        {"name": n, "score": v, "info": INFO.get(n, ""),
         "precautions": PRECAUTIONS.get(n, [])} for n, v in ranked
    ])


HEADERS = {"User-Agent": "skin-classifier-college-project/1.0"}


def fetch_json(url, data=None):
    if data is None:
        response = requests.get(url, headers=HEADERS, timeout=20)
    else:
        form = dict(urllib.parse.parse_qsl(data.decode()))
        response = requests.post(url, data=form, headers=HEADERS, timeout=30)
    response.raise_for_status()
    return response.json()


def find_elements(lat, lon, query):
    """Try two Overpass servers, then fall back to a simpler Nominatim search."""
    problems = []
    body = urllib.parse.urlencode({"data": query}).encode()
    for url in ("https://overpass-api.de/api/interpreter",
                "https://overpass.private.coffee/api/interpreter"):
        try:
            found = fetch_json(url, body).get("elements", [])
            if found:
                return found
        except (OSError, ValueError) as error:
            print("Hospital search failed:", url, error)
            problems.append(type(error).__name__)
    try:
        params = urllib.parse.urlencode({
            "q": "hospital", "format": "json", "limit": 20, "bounded": 1,
            "viewbox": f"{lon - 0.14},{lat + 0.14},{lon + 0.14},{lat - 0.14}"})
        found = fetch_json("https://nominatim.openstreetmap.org/search?" + params)
        return [{"lat": float(f["lat"]), "lon": float(f["lon"]),
                 "tags": {"name": f.get("name") or f["display_name"].split(",")[0]}}
                for f in found]
    except (OSError, ValueError) as error:
        print("Hospital search failed: Nominatim", error)
        problems.append(type(error).__name__)
        raise OSError(", ".join(problems))


def distance_km(lat1, lon1, lat2, lon2):
    """Straight-line distance between two points on Earth."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = (math.sin((p2 - p1) / 2) ** 2 +
         math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2)
    return 12742 * math.asin(math.sqrt(a))


@app.post("/hospitals")
def hospitals():
    body = request.get_json(silent=True) or {}
    try:
        if body.get("city"):
            query = urllib.parse.urlencode({"q": str(body["city"])[:100], "format": "json", "limit": 1})
            found = fetch_json("https://nominatim.openstreetmap.org/search?" + query)
            if not found:
                return jsonify(error="Place not found. Try adding the state or country."), 404
            lat, lon = float(found[0]["lat"]), float(found[0]["lon"])
        else:
            lat, lon = float(body["lat"]), float(body["lon"])
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError
    except (KeyError, TypeError, ValueError):
        return jsonify(error="Please give a valid location."), 400
    except OSError as error:
        print("Place search failed:", error)
        return jsonify(error=f"Could not reach the map service ({type(error).__name__})."), 502

    around = f"(around:15000,{lat},{lon})"
    query = ('[out:json][timeout:25];('
             f'nwr["amenity"="hospital"]{around};'
             f'nwr["healthcare:speciality"~"dermatology"]{around};'
             ');out center;')
    try:
        elements = find_elements(lat, lon, query)
    except OSError as error:
        return jsonify(error=f"Hospital search failed ({error}). Use the Google Maps link below."), 502

    places = {}
    for item in elements:
        tags = item.get("tags", {})
        point = item.get("center", item)
        name = tags.get("name:en") or tags.get("name")
        if not name or "lat" not in point:
            continue
        text = (name + " " + tags.get("healthcare:speciality", "")).lower()
        place = {"name": name, "lat": point["lat"], "lon": point["lon"],
                 "km": distance_km(lat, lon, point["lat"], point["lon"]),
                 "skin": "derma" in text or "skin" in text,
                 "phone": tags.get("phone") or tags.get("contact:phone", "")}
        if name not in places or place["km"] < places[name]["km"]:
            places[name] = place
    ranked = sorted(places.values(), key=lambda p: (not p["skin"], p["km"]))
    return jsonify(lat=lat, lon=lon, places=ranked[:8])


@app.get("/performance")
def show_performance():
    return jsonify(performance())


if __name__ == "__main__":
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", 5050))
    print(f"Open http://{host}:{port} in your browser")
    app.run(host=host, port=port)
