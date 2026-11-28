from dataclasses import dataclass
from datetime import datetime
from typing import List, Optional, Sequence

from app.models.commit import CommitRecord


@dataclass
class SuspectCommitCandidate:
    commit: CommitRecord
    suspicion_score: float
    rank: int
    reasons: List[str]
    matched_files: List[str]
    correlation_note: str


def _path_matches(changed_file: str, error_file: str) -> bool:
    cf = changed_file.replace("\\", "/").lstrip("./").lower()
    ef = error_file.replace("\\", "/").lstrip("./").lower()
    if not cf or not ef:
        return False
    return cf == ef or cf.endswith("/" + ef) or ef.endswith("/" + cf) or (cf.rsplit("/", 1)[-1] == ef.rsplit("/", 1)[-1])


def rank_suspect_commits(
    commits: Sequence[CommitRecord],
    run_commit_sha: str,
    run_started_at: datetime,
    last_success_at: Optional[datetime],
    error_files: Sequence[str],
    error_messages: Sequence[str],
    limit: int = 5,
) -> List[SuspectCommitCandidate]:
    """
    Score and rank candidate commits for correlation with a failed workflow run.
    Clearly frames all results as heuristic correlation signals, never proven causation.
    """
    if not commits:
        return []

    error_text_blob = " ".join(error_messages).lower()
    candidates: List[SuspectCommitCandidate] = []

    for commit in commits:
        # Ignore commits authored strictly after the workflow run started
        if commit.committed_at and run_started_at and commit.committed_at > run_started_at:
            continue

        score = 0.0
        reasons: List[str] = []
        matched_files: List[str] = []

        if run_commit_sha and commit.sha.startswith(run_commit_sha[:7]) or run_commit_sha.startswith(commit.sha[:7]):
            score += 0.28
            reasons.append("Head commit directly associated with this failed workflow execution.")

        if last_success_at and commit.committed_at and commit.committed_at > last_success_at:
            score += 0.27
            reasons.append("Committed after the most recent passing workflow run on this branch.")
        elif not last_success_at:
            score += 0.10
            reasons.append("Recent commit preceding the failed workflow execution.")

        changed = commit.changed_files or []
        for cf in changed:
            for ef in error_files:
                if _path_matches(cf, ef) and cf not in matched_files:
                    matched_files.append(cf)

        if matched_files:
            file_bonus = min(0.35, 0.20 + 0.08 * (len(matched_files) - 1))
            score += file_bonus
            reasons.append(
                f"Modified {len(matched_files)} file(s) referenced in error logs/traces: {', '.join(matched_files[:3])}."
            )

        # Check dependency / config / module keyword alignment
        if any(f.endswith(("requirements.txt", "pyproject.toml", "package.json", "package-lock.json")) for f in changed):
            if any(k in error_text_blob for k in ("modulenotfound", "importerror", "cannot find module", "npm err", "dependency")):
                score += 0.20
                reasons.append("Modified dependency manifest while failure involves missing module or dependency resolution.")

        # Check directory/module keyword overlap in commit message or changed files
        msg_lower = commit.message.lower()
        for cf in changed:
            stem = cf.replace("\\", "/").rsplit("/", 1)[-1].split(".")[0].lower()
            if len(stem) >= 4 and stem in error_text_blob and cf not in matched_files:
                score += 0.10
                reasons.append(f"Module keyword '{stem}' from changed file '{cf}' appears in failure output.")
                break

        if not reasons:
            # Keep baseline minimal score if it's in the recent commit window
            score += 0.05
            reasons.append("Recent repository change prior to workflow failure.")

        final_score = round(min(0.99, score), 4)
        if final_score >= 0.15:
            candidates.append(
                SuspectCommitCandidate(
                    commit=commit,
                    suspicion_score=final_score,
                    rank=0,
                    reasons=reasons,
                    matched_files=matched_files,
                    correlation_note=(
                        "Correlation hypothesis based on commit recency relative to passing runs and "
                        "file-path/module overlap with error logs. Not proven causation."
                    ),
                )
            )

    candidates.sort(key=lambda c: (c.suspicion_score, c.commit.committed_at), reverse=True)
    top = candidates[:limit]
    for idx, item in enumerate(top, start=1):
        item.rank = idx
    return top
