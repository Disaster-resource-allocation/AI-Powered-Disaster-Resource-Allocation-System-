
from pathlib import Path
import sys
from itertools import product

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from ml.predictor import predict_urgency
else:
    from .predictor import predict_urgency


def expected_urgency(danger, injured, trapped, medical):
    # Apply approved R1-R7 rules in order.
    if medical == 1:
        return "Critical"

    if trapped >= 1 and (injured >= 1 or danger == 1):
        return "Critical"

    if danger == 1 and injured >= 3:
        return "Critical"

    if trapped >= 1:
        return "High"

    if danger == 1:
        return "High"

    if injured >= 2:
        return "High"

    return "Medium"


def main():
    print("========== EXHAUSTIVE MODEL-RULE VALIDATION ==========")

    total = 0
    passed = 0
    failed = 0

    combinations = product(
        [0, 1],
        range(4),
        [0, 1],
        [0, 1]
    )

    for danger, injured, trapped, medical in combinations:
        total += 1

        expected = expected_urgency(
            danger, injured, trapped, medical
        )

        try:
            result = predict_urgency(
                immediate_danger=danger,
                injured_count=injured,
                trapped_count=trapped,
                urgent_medical_need=medical
            )

            predicted = result["urgency"]

            if predicted == expected:
                passed += 1
            else:
                failed += 1
                print(
                    f"FAIL: Input {(danger, injured, trapped, medical)} "
                    f"| Expected: {expected} "
                    f"| Predicted: {predicted}"
                )

        except Exception as error:
            failed += 1
            print(
                f"ERROR: Input {(danger, injured, trapped, medical)} "
                f"| {error}"
            )

    print("\n========== FINAL SUMMARY ==========")
    print(f"Total combinations checked: {total}")
    print(f"Passed: {passed}")
    print(f"Failed: {failed}")

    if failed == 0:
        print("\nALL 32 COMBINATIONS MATCH R1-R7!")
        return 0

    print("\nMODEL DOES NOT MATCH ALL R1-R7 RULES.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
