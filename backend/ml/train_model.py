
from pathlib import Path
from datetime import datetime, timezone
import platform

import joblib
import pandas as pd
import sklearn

from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score
)

from .preprocessing import preprocess_dataframe


# --------------------------------------------------
# 1. Define paths and configuration
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
MODEL_DIR = BASE_DIR / "models"

MODEL_DIR.mkdir(parents=True, exist_ok=True)

TRAIN_FILE = "disaster_urgency_train_final.csv"
TEST_FILE = "disaster_urgency_test_final.csv"

MODEL_PATH = MODEL_DIR / "random_forest_final.joblib"

FEATURES = [
    "immediate_danger",
    "injured_count",
    "trapped_count",
    "urgent_medical_need"
]

TARGET = "urgency_label"

EXPECTED_CLASSES = {"Critical", "High", "Medium"}


# --------------------------------------------------
# 2. Load datasets
# --------------------------------------------------

train_path = DATA_DIR / TRAIN_FILE
test_path = DATA_DIR / TEST_FILE

if not train_path.is_file():
    raise FileNotFoundError(f"Training dataset not found: {train_path}")

if not test_path.is_file():
    raise FileNotFoundError(f"Testing dataset not found: {test_path}")

train_df = pd.read_csv(train_path)
test_df = pd.read_csv(test_path)

print("Training records:", len(train_df))
print("Testing records:", len(test_df))


# --------------------------------------------------
# 3. Validate datasets
# --------------------------------------------------

required_columns = FEATURES + [TARGET]

for name, dataset in [
    ("Training", train_df),
    ("Testing", test_df)
]:

    missing = [
        column for column in required_columns
        if column not in dataset.columns
    ]

    if missing:
        raise ValueError(
            f"{name} dataset is missing columns: {missing}"
        )

    if dataset[required_columns].isnull().any().any():
        raise ValueError(
            f"{name} dataset contains missing required values."
        )

    if set(dataset[TARGET].unique()) != EXPECTED_CLASSES:
        raise ValueError(
            f"{name} dataset does not contain all expected classes."
        )


# --------------------------------------------------
# 4. Prepare training and testing data
# --------------------------------------------------

X_train = preprocess_dataframe(train_df[FEATURES])
y_train = train_df[TARGET]

X_test = preprocess_dataframe(test_df[FEATURES])
y_test = test_df[TARGET]


# --------------------------------------------------
# 5. Create and train Random Forest
# --------------------------------------------------

print("\n========== RANDOM FOREST TRAINING ==========")

model = RandomForestClassifier(
    n_estimators=300,
    random_state=42,
    n_jobs=-1
)

model.fit(X_train, y_train)

print("Random Forest training completed.")


# --------------------------------------------------
# 6. Evaluate the model
# --------------------------------------------------

y_pred = model.predict(X_test)

accuracy = accuracy_score(y_test, y_pred)

macro_f1 = f1_score(
    y_test,
    y_pred,
    average="macro"
)

print("\n========== MODEL EVALUATION ==========")

print("Accuracy:", round(accuracy, 4))
print("Macro F1:", round(macro_f1, 4))

print("\nClassification Report:")

print(
    classification_report(
        y_test,
        y_pred,
        labels=list(model.classes_),
        zero_division=0
    )
)

print("Confusion Matrix:")

print(
    confusion_matrix(
        y_test,
        y_pred,
        labels=list(model.classes_)
    )
)


# --------------------------------------------------
# 7. Save model metadata
# --------------------------------------------------

metadata = {
    "algorithm": "Random Forest",

    "training_date_utc": datetime.now(
        timezone.utc
    ).isoformat(),

    "python_version": platform.python_version(),

    "scikit_learn_version": sklearn.__version__,

    "pandas_version": pd.__version__,

    "joblib_version": joblib.__version__,

    "training_dataset": {
        "filename": TRAIN_FILE,
        "rows": len(train_df)
    },

    "testing_dataset": {
        "filename": TEST_FILE,
        "rows": len(test_df)
    },

    "training_class_counts": {
        str(label): int(count)
        for label, count in y_train.value_counts().items()
    },

    "testing_class_counts": {
        str(label): int(count)
        for label, count in y_test.value_counts().items()
    },

    "accuracy": float(accuracy),

    "macro_f1": float(macro_f1),

    "preprocessing": {
        "injured_count_cap": 3,
        "trapped_count_cap": 1,
        "binary_features": [
            "immediate_danger",
            "urgent_medical_need"
        ],
        "description": (
            "Injured count is capped at 3 and trapped count "
            "at 1 using shared preprocessing."
        )
    }
}


# --------------------------------------------------
# 8. Save the trained model
# --------------------------------------------------

artifact = {
    "model": model,
    "features": FEATURES,
    "classes": [
        str(class_name) for class_name in model.classes_
    ],
    "target": TARGET,
    "metadata": metadata
}

joblib.dump(artifact, MODEL_PATH)

print("\n========== MODEL SAVING ==========")
print("Model saved:", MODEL_PATH)
print("Classes:", artifact["classes"])
print("Metadata saved successfully.")

print("\nRANDOM FOREST TRAINING AND EVALUATION COMPLETED!")
