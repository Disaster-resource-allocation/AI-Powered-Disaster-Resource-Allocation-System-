
from pathlib import Path
import logging

import joblib
import pandas as pd

from .preprocessing import preprocess_inputs


logger = logging.getLogger(__name__)


# --------------------------------------------------
# 1. Locate the saved Random Forest model
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent

MODEL_PATH = BASE_DIR / "models" / "random_forest_final.joblib"


# --------------------------------------------------
# 2. Define the expected model configuration
# --------------------------------------------------

EXPECTED_FEATURES = [
    "immediate_danger",
    "injured_count",
    "trapped_count",
    "urgent_medical_need"
]

EXPECTED_CLASSES = {"Critical", "High", "Medium"}


# --------------------------------------------------
# 3. Load the trained model only once
# --------------------------------------------------

model = None
FEATURES = EXPECTED_FEATURES.copy()

try:
    if not MODEL_PATH.is_file():
        raise FileNotFoundError(
            f"Trained Random Forest model not found: {MODEL_PATH}"
        )

    artifact = joblib.load(MODEL_PATH)

    if not isinstance(artifact, dict) or "model" not in artifact:
        raise ValueError("Invalid model artifact.")

    model = artifact["model"]
    FEATURES = artifact["features"]

    # Verify the model feature order.
    if FEATURES != EXPECTED_FEATURES:
        raise ValueError(
            "Model feature configuration does not match "
            "the expected feature order."
        )

    # Verify the model classes.
    if set(model.classes_) != EXPECTED_CLASSES:
        raise ValueError(
            f"Unexpected model classes: {model.classes_}"
        )

    # Verify probability prediction support.
    if not hasattr(model, "predict_proba"):
        raise ValueError(
            "The model does not support predict_proba."
        )

    # Single-request prediction does not need parallel execution.
    if hasattr(model, "n_jobs"):
        model.set_params(n_jobs=1)

    logger.info("Random Forest model loaded successfully.")

except Exception:
    logger.exception(
        "Random Forest model could not be loaded. "
        "Predictions will require manual review."
    )

    model = None
    FEATURES = EXPECTED_FEATURES.copy()


# --------------------------------------------------
# 4. Create the urgency prediction function
# --------------------------------------------------

def predict_urgency(
    immediate_danger,
    injured_count,
    trapped_count,
    urgent_medical_need
):
    """
    Predict the urgency of an emergency request.

    Inputs:
        immediate_danger: 0 or 1
        injured_count: Non-negative integer
        trapped_count: Non-negative integer
        urgent_medical_need: 0 or 1

    Returns:
        Dictionary containing:
        - urgency
        - display_urgency
        - probabilities

    Raises:
        ValueError: If the input values are invalid.
        RuntimeError: If the trained model is unavailable.
    """

    # Step 1: Validate inputs and apply shared preprocessing.
    processed_inputs = preprocess_inputs(
        immediate_danger=immediate_danger,
        injured_count=injured_count,
        trapped_count=trapped_count,
        urgent_medical_need=urgent_medical_need
    )

    # Step 2: Check whether the model is available.
    if model is None:
        raise RuntimeError(
            "Random Forest model is unavailable. "
            "This emergency request requires manual review."
        )

    # Step 3: Convert inputs into a DataFrame.
    # Keep the exact feature order used during training.
    input_data = pd.DataFrame(
        [processed_inputs],
        columns=FEATURES
    )

    # Step 4: Predict urgency.
    prediction = str(model.predict(input_data)[0])

    # Step 5: Calculate class probability estimates.
    probability_values = model.predict_proba(input_data)[0]

    probabilities = {
        str(label): round(float(probability), 4)
        for label, probability in zip(
            model.classes_,
            probability_values
        )
    }

    # Step 6: Prepare the application display label.
    display_label = (
        "Medium/Low"
        if prediction == "Medium"
        else prediction
    )

    # Step 7: Return prediction results.
    return {
        "urgency": prediction,
        "display_urgency": display_label,
        "probabilities": probabilities
    }
