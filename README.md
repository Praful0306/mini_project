# AI-Based Skin Disease Detection
Educational prototype. Not a medical diagnosis.

## Setup
    cd ~/Downloads/skin_project
    source skinenv/bin/activate
    pip install torch torchvision scikit-learn flask requests matplotlib

## Files
- app_final.py: main web app
- app_plus.py: main app plus language, camera, picture warnings and map (needs app_final.py)
- skin_model_clean.pt: trained model
- train_clean.py: training script
- compare.py: compares EfficientNet-B0, MobileNetV3-Large and ResNet50 (results in comparison/)
- evaluate_test.py: scores new pictures in Split_smol/test/<class name>/
- plot_graphs.py: graphs of the clean training run

## Run
    python app_plus.py      # then open http://127.0.0.1:5050

## Results (validation, clean model)
153 of 181 correct (84.5%), macro F1 0.848. Weakest: squamous cell carcinoma (11 of 20).

## Limitations
Small dataset; validation set also used to pick the model; not clinically validated.
Picture warnings are rough rules. Translations need review by a native speaker.
Map, hospital search need internet.
