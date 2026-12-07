
from numbers import Integral

import pandas as pd


FEATURES = [
    "immediate_danger",
    "injured_count",
    "trapped_count",
    "urgent_medical_need"
]


def validate_binary(name, value):
    """Validate Yes/No features."""

    if isinstance(value, bool):
        return int(value)

    if not isinstance(value, Integral) or value not in (0, 1):
        raise ValueError(f"{name} must be 0 or 1.")

    return int(value)


def validate_count(name, value):
    """Validate non-negative integer counts."""

    if isinstance(value, bool) or not isinstance(value, Integral):
        raise ValueError(f"{name} must be a non-negative integer.")

    if value < 0:
        raise ValueError(f"{name} cannot be negative.")

    return int(value)


def preprocess_inputs(
    immediate_danger,
    injured_count,
    trapped_count,
    urgent_medical_need
):
    """Apply R1-R7 threshold-based feature transformation."""

    danger = validate_binary("immediate_danger", immediate_danger)
    medical = validate_binary(
        "urgent_medical_need", urgent_medical_need
    )

    injured = validate_count("injured_count", injured_count)
    trapped = validate_count("trapped_count", trapped_count)

    return {
        "immediate_danger": danger,
        "injured_count": min(injured, 3),
        "trapped_count": min(trapped, 1),
        "urgent_medical_need": medical
    }


def preprocess_dataframe(df):
    """Transform a complete dataset using the same rules."""

    missing = set(FEATURES) - set(df.columns)

    if missing:
        raise ValueError(f"Missing features: {sorted(missing)}")

    transformed = [
        preprocess_inputs(*values)
        for values in df[FEATURES].itertuples(
            index=False, name=None
        )
    ]

    return pd.DataFrame(
        transformed,
        columns=FEATURES,
        index=df.index
    )
