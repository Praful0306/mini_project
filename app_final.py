"""Web page for the skin image classifier. Runs only on your own computer."""
import base64
import io
import json
import math
import urllib.parse
from pathlib import Path

import requests
import torch
from flask import Flask, jsonify, request
from PIL import Image, ImageOps
from torch import nn
from torchvision import models, transforms

MODEL_FILE = Path(__file__).parent / "skin_model_clean.pt"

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

PAGE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AI-Based Skin Disease Detection</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, system-ui, sans-serif;
         background: #f4f6f8; color: #1d2733; }
  main { max-width: 620px; margin: 0 auto; padding: 32px 16px; }
  h1 { margin: 0 0 4px; font-size: 28px; }
  .sub { margin: 0 0 20px; color: #5b6877; }
  .card { background: #fff; border-radius: 14px; padding: 20px; margin-bottom: 16px;
          box-shadow: 0 1px 4px rgba(0,0,0,.08); }
  .warn { background: #fff6e0; border: 1px solid #f0d58c; font-size: 14px; }
  #drop { display: block; border: 2px dashed #9db0c4; border-radius: 12px;
          padding: 28px; text-align: center; cursor: pointer; }
  #drop.over, #drop:focus-within { border-color: #1769e0; background: #eef5ff; }
  #file { position: absolute; opacity: 0; width: 1px; height: 1px; }
  #preview { display: block; max-width: 100%; max-height: 320px;
             margin: 16px auto 0; border-radius: 10px; }
  .buttons { display: flex; gap: 10px; margin-top: 16px; }
  button { flex: 1; padding: 12px; font-size: 16px; border-radius: 10px;
           border: 0; cursor: pointer; background: #1769e0; color: #fff; }
  button.plain { background: #e6ebf1; color: #1d2733; }
  button:disabled { opacity: .45; cursor: default; }
  .row { margin-bottom: 14px; }
  .label { display: flex; justify-content: space-between; margin-bottom: 5px; }
  .track { height: 10px; background: #e6ebf1; border-radius: 6px; overflow: hidden; }
  .bar { height: 100%; background: #1769e0; }
  #error { color: #b3261e; }
  #city { width: 100%; padding: 12px; margin-top: 10px; font-size: 16px;
          border: 1px solid #c5d0dc; border-radius: 10px; }
  .place { padding: 10px 0; border-bottom: 1px solid #e6ebf1; }
  nav { display: flex; gap: 8px; margin-bottom: 16px; }
  nav button.off { background: #e6ebf1; color: #1d2733; }
  .pair { display: flex; gap: 10px; }
  figure { margin: 0; flex: 1; text-align: center; font-size: 13px; }
  figure img { width: 100%; border-radius: 10px; }
  .scroll { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  td, th { border: 1px solid #dde3ea; padding: 6px; text-align: center; }
  td:first-child { text-align: left; }
  .history { display: flex; gap: 10px; align-items: center; margin-bottom: 8px; }
  .history img { width: 48px; height: 48px; border-radius: 8px; }
  @media print { nav, .input, #past, button { display: none !important; }
    * { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
  [hidden] { display: none !important; }
</style>
</head>
<body>
<main>
  <h1>AI-Based Skin Disease Detection</h1>
  <p class="sub">A learning project with 9 classes. Pictures stay on this computer.</p>

  <div class="card warn">
    <strong>Not a medical diagnosis.</strong> The model makes mistakes, including
    on skin cancers, and always picks one of its 9 classes, even for healthy skin.
    If a spot is new, changing, bleeding or not healing, see a dermatologist.
  </div>

  <nav>
    <button id="tab-test">Test a picture</button>
    <button id="tab-perf" class="off">Model performance</button>
  </nav>

  <section id="test">
  <div class="card input">
    <label id="drop">
      <input type="file" id="file" accept="image/jpeg,image/png">
      <strong>Drop a picture here</strong><br>or click to choose (JPG or PNG)
    </label>
    <img id="preview" alt="Selected picture" hidden>
    <h3>Your location</h3>
    <div class="buttons"><button id="locate" class="plain">Use my current location</button></div>
    <input id="city" placeholder="or type your area and city" aria-label="Area and city">
    <p id="where" role="status"></p>
    <small>Your location or typed place is sent to OpenStreetMap services to find hospitals.</small>
    <div class="buttons">
      <button id="go" disabled>Analyse picture</button>
      <button id="clear" class="plain">Clear</button>
    </div>
    <p id="error" role="alert" hidden></p>
  </div>

  <div class="card" id="result" hidden>
    <h2>Result</h2>
    <p id="when"></p>
    <p id="unsure" class="card warn" hidden>The model is unsure about this picture.</p>
    <div class="pair">
      <figure><img id="shown" alt="Area the model saw"><figcaption>What the model saw</figcaption></figure>
      <figure><img id="heat" alt="Heatmap"><figcaption>Yellow: areas that influenced the top guess</figcaption></figure>
    </div>
    <p><strong id="topname"></strong>: <span id="topinfo"></span></p>
    <h3 id="caretitle"></h3>
    <ul id="care"></ul>
    <p><small>General information, not personal medical advice. The model's guess is not a
    diagnosis, so confirm with a doctor.</small></p>
    <h3>Scores for all classes</h3>
    <div id="bars"></div>
    <small>Percentages show how strongly the model leans to a class,
    not the chance that it is correct. Not a medical diagnosis.</small>
    <div class="buttons"><button id="print">Print or save as PDF</button></div>
  </div>

  <div class="card" id="near" hidden>
    <h2>Hospitals near you</h2>
    <p id="advice" class="card warn"></p>
    <p id="status" role="status"></p>
    <div id="places"></div>
    <p><a id="maps" target="_blank" rel="noopener">Search dermatologists on Google Maps</a></p>
    <small>Data from OpenStreetMap contributors. It can be incomplete or outdated, and
    distances are straight lines. Call first to confirm there is a skin specialist.</small>
  </div>

  <div class="card" id="past" hidden><h3>History (this session)</h3><div id="list"></div></div>
  </section>

  <section id="perf" hidden>
    <div class="card"><h2>Validation results</h2><p id="summary"></p>
      <div class="scroll"><table id="scores"></table></div></div>
    <div class="card"><h3>Confusion matrix</h3>
      <p>Rows are the true class, columns the predicted class (same numbering).</p>
      <div class="scroll"><table id="matrix"></table></div></div>
    <div class="card"><h3>About the classes</h3><div id="about"></div></div>
  </section>
</main>
<script>
const $ = id => document.getElementById(id);
let chosen = null, version = 0, position = null;

function reset() {
  version++; chosen = null; $("file").value = "";
  $("unsure").hidden = $("near").hidden = true;
  $("preview").hidden = $("result").hidden = $("error").hidden = true;
  $("go").disabled = true; $("go").textContent = "Analyse picture";
}
function showError(message) {
  $("error").textContent = message; $("error").hidden = false;
}
function pick(file) {
  if (!file) return;
  reset();
  if (!["image/jpeg", "image/png"].includes(file.type))
    return showError("Please choose a JPG or PNG picture.");
  if (file.size > 10 * 1024 * 1024)
    return showError("The picture must be smaller than 10 MB.");
  chosen = file;
  $("preview").src = URL.createObjectURL(file);
  $("preview").hidden = false;
  $("go").disabled = false;
}

$("file").onchange = e => pick(e.target.files[0]);
$("clear").onclick = reset;
["dragover", "dragleave", "drop"].forEach(name =>
  $("drop").addEventListener(name, e => {
    e.preventDefault();
    $("drop").classList.toggle("over", name === "dragover");
    if (name === "drop") pick(e.dataTransfer.files[0]);
  }));

$("locate").onclick = () => {
  if (!navigator.geolocation) return $("where").textContent = "Not supported. Please type your city.";
  $("where").textContent = "Finding your location...";
  navigator.geolocation.getCurrentPosition(
    p => { position = { lat: p.coords.latitude, lon: p.coords.longitude };
           $("city").value = ""; $("where").textContent = "Location received."; },
    () => $("where").textContent = "Could not get your location. Please type your city.",
    { timeout: 15000 });
};
$("city").oninput = () => { position = null; $("where").textContent = ""; };

async function findHospitals(results, mine) {
  const place = position || { city: $("city").value.trim() };
  const concern = ["Melanoma", "Squamous cell carcinoma", "Actinic keratosis"];
  $("advice").textContent = results.slice(0, 3).some(r => concern.includes(r.name))
    ? "The top guesses include a cancer or pre-cancer class. Please book a dermatologist soon. This is not a diagnosis."
    : "If you are worried about your skin, see a dermatologist, whatever the model says.";
  $("places").innerHTML = ""; $("near").hidden = false;
  $("status").textContent = "Searching within 15 km...";
  const search = at => $("maps").href = "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent("dermatologist near " + at);
  search(place.city || place.lat + "," + place.lon);
  try {
    const response = await fetch("/hospitals", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(place) });
    const body = await response.json();
    if (mine !== version) return;
    if (!response.ok) throw new Error(body.error);
    $("status").textContent = body.places.length ? "Skin-related places are listed first, then by distance."
      : "No hospitals found on the map nearby. Try the Google Maps link.";
    for (const h of body.places) {
      const row = document.createElement("div"), name = document.createElement("a"),
            info = document.createElement("div"), link = document.createElement("a");
      row.className = "place"; name.textContent = h.name;
      info.textContent = h.km.toFixed(1) + " km" + (h.skin ? ", skin-related" : "") +
                         (h.phone ? ", " + h.phone : "");
      name.href = `https://www.google.com/maps/search/?api=1&query=${h.lat},${h.lon}`;
      name.target = "_blank"; name.rel = "noopener"; name.style.fontWeight = "bold";
      link.textContent = "Directions"; link.target = "_blank"; link.rel = "noopener";
      link.href = `https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lon}`;
      row.append(name, info, link); $("places").appendChild(row);
    }
  } catch (err) {
    if (mine === version) $("status").textContent = err.message || "Hospital search failed.";
  }
}

$("go").onclick = async () => {
  if (!position && !$("city").value.trim())
    return showError("Please share your location or type your city.");
  const mine = version, data = new FormData();
  data.append("image", chosen);
  $("go").disabled = true; $("go").textContent = "Analysing...";
  $("error").hidden = $("result").hidden = true;
  try {
    const response = await fetch("/predict", { method: "POST", body: data });
    const body = await response.json();
    if (mine !== version) return;
    if (!response.ok) throw new Error(body.error);
    $("bars").innerHTML = "";
    const best = body.results[0];
    $("shown").src = body.shown; $("heat").src = body.heat;
    $("topname").textContent = best.name; $("topinfo").textContent = best.info;
    $("unsure").hidden = best.score >= 0.7;
    $("when").textContent = chosen.name + ", " + new Date().toLocaleString();
    remember(body.shown, best);
    $("caretitle").textContent = "Precautions if a doctor confirms " + best.name;
    $("care").replaceChildren(...best.precautions.map(text => {
      const li = document.createElement("li"); li.textContent = text; return li;
    }));
    for (const item of body.results) {
      const percent = (item.score * 100).toFixed(1) + "%";
      const row = document.createElement("div");
      row.className = "row";
      row.innerHTML = '<div class="label"><span></span><strong></strong></div>' +
                      '<div class="track"><div class="bar"></div></div>';
      row.querySelector("span").textContent = item.name;
      row.querySelector("strong").textContent = percent;
      row.querySelector(".bar").style.width = percent;
      $("bars").appendChild(row);
    }
    $("result").hidden = false;
    findHospitals(body.results, mine);
  } catch (err) {
    if (mine === version) showError(err.message || "Something went wrong.");
  }
  if (mine === version) {
    $("go").disabled = false; $("go").textContent = "Analyse picture";
  }
};

function remember(src, best) {
  const row = document.createElement("div"), img = new Image(), text = document.createElement("span");
  row.className = "history"; img.src = src; img.alt = "";
  text.textContent = best.name + " (" + (best.score * 100).toFixed(1) + "%)";
  row.append(img, text); $("list").prepend(row); $("past").hidden = false;
}
$("print").onclick = () => window.print();

function show(tab) {
  for (const name of ["test", "perf"]) {
    $(name).hidden = name !== tab;
    $("tab-" + name).classList.toggle("off", name !== tab);
  }
}
$("tab-test").onclick = () => show("test");
$("tab-perf").onclick = () => show("perf");

function addRow(table, cells, tag = "td") {
  const tr = table.insertRow();
  for (const value of cells) {
    const cell = document.createElement(tag); cell.textContent = value; tr.appendChild(cell);
  }
  return tr;
}
fetch("/performance").then(r => r.json()).then(p => {
  const pct = v => (v * 100).toFixed(0) + "%";
  $("summary").textContent = `${p.correct} of ${p.count} correct (${(100 * p.correct / p.count).toFixed(1)}%), ` +
    `macro F1 ${p.macro_f1.toFixed(3)}. The validation set was also used to pick the best model.`;
  addRow($("scores"), ["Class", "Precision", "Recall", "F1"], "th");
  addRow($("matrix"), ["True class", ...p.rows.map((_, i) => i + 1)], "th");
  p.rows.forEach((r, i) => {
    addRow($("scores"), [r.name, pct(r.precision), pct(r.recall), pct(r.f1)]);
    const tr = addRow($("matrix"), [`${i + 1}. ${r.name}`, ...p.matrix[i]]);
    const total = p.matrix[i].reduce((a, b) => a + b);
    p.matrix[i].forEach((v, j) => tr.cells[j + 1].style.background = `rgba(23,105,224,${v / total * .5})`);
    const para = document.createElement("p"), name = document.createElement("strong");
    name.textContent = r.name + ": "; para.append(name, r.info); $("about").appendChild(para);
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
    print("Open http://127.0.0.1:5050 in your browser")
    app.run(host="127.0.0.1", port=5050)
