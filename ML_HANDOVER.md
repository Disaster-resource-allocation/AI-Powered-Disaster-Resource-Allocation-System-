# ML Module Handover
## AI-Powered Disaster Resource Allocation System

### 1. Overview

The ML module predicts the urgency of emergency requests using a trained Random Forest Classifier.

The model produces three internal urgency categories:

- Critical
- High
- Medium

The frontend may display Medium as "Medium/Low". The internal database and backend value should remain `Medium`.

The model provides decision support. It does not independently approve requests or dispatch resources. The coordinator makes the final decisions.

### 2. Model Details

| Item | Details |
|---|---|
| Algorithm | Random Forest Classifier |
| Library | Scikit-learn |
| Estimators | 300 |
| Random state | 42 |
| Input features | 4 |
| Output classes | Critical, High, Medium |
| Model file | `backend/ml/models/random_forest_final.joblib` |
| Python version used | 3.14.0 |
| Scikit-learn version | 1.9.1 |

### 3. Input Features

The model uses four features:

| Feature | Description |
|---|---|
| `immediate_danger` | Whether an active or imminent threat exists |
| `injured_count` | Number of injured people |
| `trapped_count` | Number of physically trapped people |
| `urgent_medical_need` | Whether an urgent medical need exists |

Other emergency form fields, such as emergency type, location, people affected and type of help needed, are not ML input features.

### 4. Preprocessing and Validation

The shared preprocessing module is:

`backend/ml/preprocessing.py`

It performs input validation and applies these thresholds:

- `injured_count` is capped at 3.
- `trapped_count` is capped at 1.
- `immediate_danger` and `urgent_medical_need` must be binary values.

Counts must be nonnegative integers. The preprocessing caps are not maximum values for the original emergency request.

The backend must retain the original counts in the database.

The backend must also validate:

`people_affected >= max(injured_count, trapped_count)`

Injured and trapped counts may overlap and must not simply be added together.

### 5. Urgency Classification Rules

The synthetic dataset was labelled using the approved project rules:

| Rule | Condition | Result |
|---|---|---|
| R1 | Urgent medical need = 1 | Critical |
| R2 | Trapped people >= 1 and (injured people >= 1 or immediate danger = 1) | Critical |
| R3 | Immediate danger = 1 and injured people >= 3 | Critical |
| R4 | Trapped people >= 1 | High |
| R5 | Immediate danger = 1 | High |
| R6 | Injured people >= 2 | High |
| R7 | None of the above | Medium |

Rules are evaluated in the listed order.

These are project-defined classification rules, not official disaster triage standards.

### 6. Predictor Integration

The prediction function is located in:

`backend/ml/predictor.py`

When Flask is launched with `backend/` as its working directory, import it using:

```python
from ml.predictor import predict_urgency
```

Example:

```python
result = predict_urgency(
    immediate_danger=1,
    injured_count=3,
    trapped_count=0,
    urgent_medical_need=0
)

print(result)
```

Example return structure:

```python
{
    "urgency": "Critical",
    "display_urgency": "Critical",
    "probabilities": {
        "Critical": 1.0,
        "High": 0.0,
        "Medium": 0.0
    }
}
```

The values above illustrate the return structure; they are not fixed outputs.

Use `result["urgency"]` as the internal urgency value. Probability estimates should not be presented as verified real-world confidence.

### 7. Backend Responsibilities and Error Handling

The Flask backend should:

1. Validate and convert incoming request values into the expected Python types.
2. Validate the relationship between people affected, injured count and trapped count.
3. Call `predict_urgency()` with the four ML features.
4. Store the original emergency counts and the predicted urgency.
5. Allow coordinator review and manual override.

Expected errors:

| Error | Meaning | Backend handling |
|---|---|---|
| `ValueError` | Invalid feature input | Return HTTP 400 |
| `RuntimeError` | Model unavailable | Preserve the request and flag for manual review |
| Other unexpected errors | Prediction failure | Log error and preserve request for manual review |

The model is loaded once when the predictor module is imported. If model loading fails, the module remains importable, but prediction raises `RuntimeError`.

The backend should never lose an emergency request just because model prediction fails.

### 8. Model Evaluation and Validation

Training and testing dataset sizes:

| Dataset | Records |
|---|---:|
| Training | 942 |
| Testing | 315 |

Random Forest evaluation:

- Accuracy: 100%
- Macro F1-score: 1.00

Predictor testing:

- Valid prediction tests: 12/12 passed.
- Invalid input tests: 9/9 passed.
- Total: 21/21 passed.

Exhaustive rule validation:

- All 32 possible preprocessed feature combinations checked.
- Passed: 32.
- Failed: 0.

**Limitation:** The dataset is synthetic, with labels generated using R1–R7. The 100% test accuracy demonstrates agreement with synthetic labels. It does not establish 100% accuracy on real-world emergency requests.

### 9. Important ML Files

| File | Purpose |
|---|---|
| `backend/ml/data/` | Training and testing datasets |
| `backend/ml/models/random_forest_final.joblib` | Final trained model |
| `backend/ml/preprocessing.py` | Input validation and preprocessing |
| `backend/ml/predictor.py` | Prediction function |
| `backend/ml/train_model.py` | Random Forest training and evaluation |
| `backend/ml/test_predictor.py` | Predictor tests |
| `backend/ml/validate_model_rules.py` | Exhaustive rule validation |
| `backend/requirements.txt` | Python dependencies |

### 10. Commands

Run from the project root:

```powershell
python -m backend.ml.train_model

python -m backend.ml.test_predictor

python -m backend.ml.validate_model_rules

python -m pip check
```

### 11. Integration Notes

- Use Random Forest as the selected final model.
- Keep the four feature names consistent across the frontend, backend and ML module.
- Store `Critical`, `High` or `Medium` internally.
- Treat `Medium/Low` as a frontend display label only.
- Preserve original emergency counts in the database.
- Do not modify the approved R1–R7 rules or retrain the model without coordinating with the ML module owner.
- The saved model should be used with compatible dependency versions from `backend/requirements.txt`.
