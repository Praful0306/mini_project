"""Show the model's top 3 guesses for one image."""
import sys
from pathlib import Path

import torch
from PIL import Image, ImageOps
from torch import nn
from torchvision import models, transforms

MODEL_FILE = Path(__file__).parent / "skin_model_clean.pt"


def main():
    if len(sys.argv) != 2:
        sys.exit("Usage: python predict.py path/to/image.jpg")

    saved = torch.load(MODEL_FILE, map_location="cpu")
    classes = saved["classes"]
    model = models.efficientnet_b0()
    model.classifier[1] = nn.Linear(model.classifier[1].in_features, len(classes))
    model.load_state_dict(saved["state"])
    model.eval()

    prepare = transforms.Compose([
        transforms.Resize(256),
        transforms.CenterCrop(224),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])
    image = ImageOps.exif_transpose(Image.open(sys.argv[1])).convert("RGB")

    with torch.no_grad():
        scores = model(prepare(image).unsqueeze(0)).softmax(1)[0]

    top = scores.topk(3)
    print("\nTop 3 guesses:")
    for score, index in zip(top.values.tolist(), top.indices.tolist()):
        print(f"  {classes[index]:32s}{score:6.1%}")
    print("\nLearning project only. This is not a medical diagnosis.")


if __name__ == "__main__":
    main()
