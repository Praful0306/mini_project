"""Graphs of the clean training run (values copied from the Terminal log)."""
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

train_loss = [1.903,1.300,1.057,1.515,1.024,.772,.621,.512,.450,.369,.322,.283,.248,.233,.207,.166,.136,.136,.115,.114]
val_loss = [1.504,1.144,.985,1.186,.973,.809,.715,.632,.586,.548,.522,.503,.482,.485,.458,.467,.469,.505,.474,.488]
train_f1 = [.343,.659,.703,.493,.706,.776,.818,.841,.853,.875,.895,.910,.927,.931,.947,.953,.965,.960,.973,.969]
val_f1 = [.575,.676,.715,.586,.625,.735,.761,.783,.780,.811,.830,.820,.848,.843,.848,.831,.845,.843,.837,.836]

xs = range(1, len(val_f1) + 1)
fig, axes = plt.subplots(1, 2, figsize=(11, 4))
for ax, a, b, title in [(axes[0], train_loss, val_loss, "Loss"), (axes[1], train_f1, val_f1, "Macro F1")]:
    ax.plot(xs, a, label="train")
    ax.plot(xs, b, label="validation")
    ax.axvline(3.5, color="gray", linestyle=":", label="fine-tuning starts")
    ax.set(title=title, xlabel="epoch")
    ax.legend()
fig.tight_layout()
fig.savefig("training_curves.png", dpi=150)
print("Saved training_curves.png")
