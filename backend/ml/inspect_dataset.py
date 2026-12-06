
from pathlib import Path
import pandas as pd

# Locate the dataset files
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"

train_path = DATA_DIR / "disaster_urgency_train_final.csv"
test_path = DATA_DIR / "disaster_urgency_test_final.csv"

# Load the CSV files
train_df = pd.read_csv(train_path)
test_df = pd.read_csv(test_path)

# Display dataset information
print("TRAINING DATASET")
print("Shape:", train_df.shape)

print("\nColumns:")
print(train_df.columns.tolist())

print("\nFirst five records:")
print(train_df.head())

print("\nTraining class distribution:")
print(train_df["urgency_label"].value_counts())

print("\nMissing values:")
print(train_df.isnull().sum())

print("\nTESTING DATASET")
print("Shape:", test_df.shape)

print("\nTesting class distribution:")
print(test_df["urgency_label"].value_counts())


# Step 2: Prepare ML features and target

FEATURES = [
    "immediate_danger",
    "injured_count",
    "trapped_count",
    "urgent_medical_need"
]

TARGET = "urgency_label"

# Separate input features (X) and target labels (y)
X_train = train_df[FEATURES]
y_train = train_df[TARGET]

X_test = test_df[FEATURES]
y_test = test_df[TARGET]

print("\n--- FEATURE INFORMATION ---")

print("\nFeature data types:")
print(X_train.dtypes)

print("\nFeature statistics:")
print(X_train.describe())

print("\nMissing values in testing dataset:")
print(test_df.isnull().sum())

print("\nUnique feature combinations:")
print("Training:", X_train.drop_duplicates().shape[0])
print("Testing:", X_test.drop_duplicates().shape[0])

print("\nUnique combinations by training class:")
print(
    train_df.groupby(TARGET)[FEATURES]
    .apply(lambda group: group.drop_duplicates().shape[0])
)

print("\n--- DATA VALIDATION ---")

# Check whether identical inputs have conflicting labels
conflicts = (
    train_df.groupby(FEATURES)[TARGET]
    .nunique()
    .gt(1)
    .sum()
)

print("Conflicting labels for identical inputs:", conflicts)

# Check feature combinations shared between train and test
train_vectors = set(map(tuple, X_train.drop_duplicates().to_numpy()))
test_vectors = set(map(tuple, X_test.drop_duplicates().to_numpy()))

print(
    "Shared feature combinations:",
    len(train_vectors.intersection(test_vectors))
)

print("\nTraining feature shape:", X_train.shape)
print("Training target shape:", y_train.shape)
print("Testing feature shape:", X_test.shape)
print("Testing target shape:", y_test.shape)


# Step 3: Validate urgency labels against R1-R7

import numpy as np

def apply_urgency_rules(df):

    danger = df["immediate_danger"]
    injured = df["injured_count"]
    trapped = df["trapped_count"]
    medical = df["urgent_medical_need"]

    conditions = [
        medical == 1,
        (trapped >= 1) & ((injured >= 1) | (danger == 1)),
        (danger == 1) & (injured >= 3),
        trapped >= 1,
        danger == 1,
        injured >= 2
    ]

    labels = [
        "Critical",
        "Critical",
        "Critical",
        "High",
        "High",
        "High"
    ]

    return np.select(conditions, labels, default="Medium")


for name, df in [
    ("Training", train_df),
    ("Testing", test_df)
]:
    expected = apply_urgency_rules(df)

    mismatches = (expected != df["urgency_label"]).sum()

    print(f"\n{name} R1-R7 validation:")
    print("Label mismatches:", mismatches)

# Validate binary features
for df in [train_df, test_df]:
    assert set(df["immediate_danger"].unique()).issubset({0, 1})
    assert set(df["urgent_medical_need"].unique()).issubset({0, 1})

    assert (df["injured_count"] >= 0).all()
    assert (df["trapped_count"] >= 0).all()
    assert (df["people_affected"] >= 0).all()

print("\nFeature validation passed!")


# Inspect unique High and Medium combinations

for label in ["High", "Medium"]:

    print(f"\n===== {label} FEATURE COMBINATIONS =====")

    class_data = train_df[
        train_df["urgency_label"] == label
    ]

    combinations = (
        class_data
        .groupby(FEATURES)
        .size()
        .reset_index(name="record_count")
        .sort_values("record_count", ascending=False)
    )

    print(combinations.to_string(index=False))
