
from pathlib import Path
import sys

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from ml.predictor import predict_urgency
else:
    from .predictor import predict_urgency


# --------------------------------------------------
# 1. Valid prediction test cases
# --------------------------------------------------

test_cases = [
    {
        "name": "R1 - Urgent medical need",
        "inputs": (0, 0, 0, 1),
        "expected": "Critical"
    },
    {
        "name": "R2 - Trapped with injury",
        "inputs": (0, 1, 1, 0),
        "expected": "Critical"
    },
    {
        "name": "R2 - Trapped with immediate danger",
        "inputs": (1, 0, 1, 0),
        "expected": "Critical"
    },
    {
        "name": "R3 - Danger with three injured",
        "inputs": (1, 3, 0, 0),
        "expected": "Critical"
    },
    {
        "name": "R4 - Trapped only",
        "inputs": (0, 0, 1, 0),
        "expected": "High"
    },
    {
        "name": "R5 - Immediate danger only",
        "inputs": (1, 0, 0, 0),
        "expected": "High"
    },
    {
        "name": "R6 - Two injured",
        "inputs": (0, 2, 0, 0),
        "expected": "High"
    },
    {
        "name": "R7 - No immediate emergency",
        "inputs": (0, 0, 0, 0),
        "expected": "Medium"
    },
    {
        "name": "R7 - One injured",
        "inputs": (0, 1, 0, 0),
        "expected": "Medium"
    },

    # Large-count tests
    {
        "name": "Large injury and trapped counts",
        "inputs": (1, 100, 50, 0),
        "expected": "Critical"
    },
    {
        "name": "Large trapped count without danger",
        "inputs": (0, 0, 100, 0),
        "expected": "High"
    },
    {
        "name": "Large injury count",
        "inputs": (0, 100, 0, 0),
        "expected": "High"
    }
]


# --------------------------------------------------
# 2. Invalid input test cases
# --------------------------------------------------

invalid_cases = [
    {
        "name": "Negative injured count",
        "inputs": (0, -1, 0, 0)
    },
    {
        "name": "Negative trapped count",
        "inputs": (0, 0, -1, 0)
    },
    {
        "name": "Invalid danger value",
        "inputs": (2, 0, 0, 0)
    },
    {
        "name": "Invalid medical value",
        "inputs": (0, 0, 0, 2)
    },
    {
        "name": "Decimal injured count",
        "inputs": (0, 2.5, 0, 0)
    },
    {
        "name": "String injured count",
        "inputs": (0, "1", 0, 0)
    },
    {
        "name": "Float injured count",
        "inputs": (0, 1.0, 0, 0)
    },
    {
        "name": "None injured count",
        "inputs": (0, None, 0, 0)
    },
    {
        "name": "Boolean injured count",
        "inputs": (0, True, 0, 0)
    }
]


# --------------------------------------------------
# 3. Run all tests
# --------------------------------------------------

def main():

    passed = 0
    failed = 0

    print("\n========== RANDOM FOREST PREDICTOR TESTING ==========")

    for case in test_cases:

        try:
            danger, injured, trapped, medical = case["inputs"]

            result = predict_urgency(
                immediate_danger=danger,
                injured_count=injured,
                trapped_count=trapped,
                urgent_medical_need=medical
            )

            actual = result["urgency"]
            expected = case["expected"]

            if actual == expected:
                print(f"PASS: {case['name']} -> {actual}")
                passed += 1
            else:
                print(
                    f"FAIL: {case['name']} | "
                    f"Expected: {expected}, Got: {actual}"
                )
                failed += 1

        except Exception as error:
            print(f"FAIL: {case['name']} | Unexpected error: {error}")
            failed += 1

    # --------------------------------------------------
    # 4. Test invalid inputs
    # --------------------------------------------------

    print("\n========== INVALID INPUT TESTING ==========")

    invalid_passed = 0
    invalid_failed = 0

    for case in invalid_cases:

        try:
            predict_urgency(*case["inputs"])

            print(f"FAIL: {case['name']} was accepted")
            invalid_failed += 1

        except ValueError:
            print(f"PASS: {case['name']} rejected correctly")
            invalid_passed += 1

        except Exception as error:
            print(
                f"FAIL: {case['name']} | "
                f"Unexpected error: {error}"
            )
            invalid_failed += 1

    # --------------------------------------------------
    # 5. Final test summary
    # --------------------------------------------------

    total_passed = passed + invalid_passed
    total_failed = failed + invalid_failed
    total_tests = len(test_cases) + len(invalid_cases)

    print("\n========== FINAL TEST SUMMARY ==========")

    print(f"Valid prediction tests: {passed}/{len(test_cases)}")
    print(
        f"Invalid input tests: "
        f"{invalid_passed}/{len(invalid_cases)}"
    )

    print(f"Total passed: {total_passed}/{total_tests}")
    print(f"Total failed: {total_failed}")

    if total_failed == 0:
        print("\nALL TESTS PASSED!")
        return 0

    print("\nSOME TESTS FAILED. Please investigate.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
