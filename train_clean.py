"""Skin disease image classifier (transfer learning, EfficientNet-B0)."""
import copy
import hashlib
from pathlib import Path

import torch
from torch import nn
from torch.utils.data import DataLoader
from torchvision import datasets, models, transforms
from sklearn.metrics import classification_report, confusion_matrix, f1_score

BASE = Path("/Users/sujantavarenavar/Downloads/Split_smol")
TRAIN_DIR, VAL_DIR = BASE / "train", BASE / "val"
OUT = Path("skin_model_clean.pt")

IMG_SIZE = 224
BATCH = 32
HEAD_EPOCHS = 3       # train only the new final layer
FINE_EPOCHS = 20      # then fine-tune the whole network
PATIENCE = 5          # stop if val macro F1 stops improving


def file_hashes(ds):
    return {hashlib.md5(Path(p).read_bytes()).hexdigest() for p, _ in ds.samples}


def run_epoch(model, loader, loss_fn, device, optimizer=None, frozen=False):
    training = optimizer is not None
    model.train(training)
    if frozen:
        model.features.eval()  # keep pretrained batch-norm statistics
    total, preds, labels = 0.0, [], []
    with torch.set_grad_enabled(training):
        for x, y in loader:
            x, y = x.to(device), y.to(device)
            out = model(x)
            loss = loss_fn(out, y)
            if training:
                optimizer.zero_grad()
                loss.backward()
                optimizer.step()
            total += loss.item() * len(y)
            preds += out.argmax(1).cpu().tolist()
            labels += y.cpu().tolist()
    f1 = f1_score(labels, preds, average="macro", zero_division=0)
    return total / len(labels), f1, labels, preds


def main():
    torch.manual_seed(42)
    device = ("mps" if torch.backends.mps.is_available()
              else "cuda" if torch.cuda.is_available() else "cpu")
    print("Device:", device)

    norm = transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225])
    train_tf = transforms.Compose([
        transforms.RandomResizedCrop(IMG_SIZE, scale=(0.7, 1.0)),
        transforms.RandomHorizontalFlip(),
        transforms.RandomVerticalFlip(),
        transforms.RandomRotation(20),
        transforms.ColorJitter(0.15, 0.15, 0.1),
        transforms.ToTensor(),
        norm,
    ])
    val_tf = transforms.Compose([
        transforms.Resize(256),
        transforms.CenterCrop(IMG_SIZE),
        transforms.ToTensor(),
        norm,
    ])

    train_ds = datasets.ImageFolder(TRAIN_DIR, train_tf)
    val_ds = datasets.ImageFolder(VAL_DIR, val_tf)
    assert train_ds.classes == val_ds.classes, "train and val folders differ"
    classes = train_ds.classes

    # Leave out training images that also appear in val (files stay on disk)
    val_hashes = file_hashes(val_ds)
    before = len(train_ds.samples)
    train_ds.samples = [(p, t) for p, t in train_ds.samples
                        if hashlib.md5(Path(p).read_bytes()).hexdigest() not in val_hashes]
    train_ds.imgs = train_ds.samples
    train_ds.targets = [t for _, t in train_ds.samples]
    print(f"Removed {before - len(train_ds.samples)} duplicate images from training")

    counts = torch.bincount(torch.tensor(train_ds.targets), minlength=len(classes))
    val_counts = torch.bincount(torch.tensor(val_ds.targets), minlength=len(classes))
    print(f"\n{'class':32s}{'train':>7s}{'val':>7s}")
    for name, a, b in zip(classes, counts.tolist(), val_counts.tolist()):
        print(f"{name:32s}{a:7d}{b:7d}")

    overlap = file_hashes(train_ds) & file_hashes(val_ds)
    print(f"\nIdentical images in both train and val: {len(overlap)}\n")

    train_dl = DataLoader(train_ds, BATCH, shuffle=True, num_workers=4,
                          persistent_workers=True)
    val_dl = DataLoader(val_ds, BATCH, num_workers=4, persistent_workers=True)

    # Give rarer classes more weight (square root keeps it moderate)
    weights = (counts.sum() / (len(classes) * counts.float())).sqrt().to(device)
    loss_fn = nn.CrossEntropyLoss(weight=weights)

    model = models.efficientnet_b0(weights=models.EfficientNet_B0_Weights.DEFAULT)
    model.classifier[1] = nn.Linear(model.classifier[1].in_features, len(classes))
    model.to(device)

    best_f1, best_state, wait = -1.0, None, 0
    for stage, epochs, lr, frozen in [("head", HEAD_EPOCHS, 1e-3, True),
                                      ("fine", FINE_EPOCHS, 1e-4, False)]:
        for p in model.features.parameters():
            p.requires_grad = not frozen
        opt = torch.optim.AdamW(
            [p for p in model.parameters() if p.requires_grad],
            lr=lr, weight_decay=1e-4)
        wait = 0
        for epoch in range(1, epochs + 1):
            tr_loss, tr_f1, _, _ = run_epoch(model, train_dl, loss_fn, device, opt, frozen)
            va_loss, va_f1, _, _ = run_epoch(model, val_dl, loss_fn, device)
            print(f"{stage} {epoch:2d} | train loss {tr_loss:.3f} F1 {tr_f1:.3f}"
                  f" | val loss {va_loss:.3f} F1 {va_f1:.3f}")
            if va_f1 > best_f1:
                best_f1, wait = va_f1, 0
                best_state = copy.deepcopy(model.state_dict())
                torch.save({"state": best_state, "classes": classes}, OUT)
            else:
                wait += 1
                if not frozen and wait >= PATIENCE:
                    break

    model.load_state_dict(best_state)
    _, f1, y, p = run_epoch(model, val_dl, loss_fn, device)
    ids = list(range(len(classes)))
    print(f"\nBest val macro F1: {f1:.3f}\n")
    print(classification_report(y, p, labels=ids, target_names=classes,
                                digits=3, zero_division=0))
    print("Confusion matrix (rows = true, columns = predicted), order:", classes)
    print(confusion_matrix(y, p, labels=ids))
    print("\nSaved:", OUT.resolve())


if __name__ == "__main__":
    main()
