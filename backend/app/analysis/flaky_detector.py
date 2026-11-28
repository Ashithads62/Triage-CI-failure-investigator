from dataclasses import dataclass
from typing import List


@dataclass
class FlakyMetrics:
    total_runs: int
    pass_count: int
    fail_count: int
    transition_count: int
    flakiness_score: float
    classification: str  # insufficient_data, stable, potentially_flaky, highly_flaky


def calculate_flakiness(statuses: List[str], min_runs: int = 3) -> FlakyMetrics:
    """
    Evaluate historical pass/fail statuses (ordered oldest -> newest) for flakiness.
    Skips 'skipped' executions when computing pass/fail transitions.
    """
    relevant = [s.lower() for s in statuses if s.lower() in ("passed", "failed")]
    total = len(relevant)
    pass_count = sum(1 for s in relevant if s == "passed")
    fail_count = sum(1 for s in relevant if s == "failed")

    transitions = 0
    for i in range(1, total):
        if relevant[i] != relevant[i - 1]:
            transitions += 1

    if total < min_runs:
        return FlakyMetrics(
            total_runs=total,
            pass_count=pass_count,
            fail_count=fail_count,
            transition_count=transitions,
            flakiness_score=0.0,
            classification="insufficient_data",
        )

    # Consistent passes or consistent deterministic failures have 0 transitions -> not flaky
    if transitions == 0:
        return FlakyMetrics(
            total_runs=total,
            pass_count=pass_count,
            fail_count=fail_count,
            transition_count=0,
            flakiness_score=0.0,
            classification="stable",
        )

    # Combine flip rate (transitions / (total - 1)) and failure-rate balance (4 * p * (1 - p))
    flip_rate = transitions / max(1, total - 1)
    fail_ratio = fail_count / total
    balance = 4.0 * fail_ratio * (1.0 - fail_ratio)  # peaks at 1.0 when 50/50 pass/fail
    score = round(min(1.0, 0.65 * flip_rate + 0.35 * balance), 4)

    if score >= 0.55:
        classification = "highly_flaky"
    elif score >= 0.20:
        classification = "potentially_flaky"
    else:
        classification = "stable"

    return FlakyMetrics(
        total_runs=total,
        pass_count=pass_count,
        fail_count=fail_count,
        transition_count=transitions,
        flakiness_score=score,
        classification=classification,
    )
