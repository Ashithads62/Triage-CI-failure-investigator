import json
import logging
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any, Dict, List, Optional

import httpx
from pydantic import BaseModel, Field

from app.core.config import get_settings

logger = logging.getLogger(__name__)


class InvestigationContext(BaseModel):
    repository_name: str
    workflow_name: str
    branch: str
    commit_sha: str
    errors: List[Dict[str, Any]] = Field(default_factory=list)
    log_excerpts: List[str] = Field(default_factory=list)
    flaky_tests: List[Dict[str, Any]] = Field(default_factory=list)
    suspect_commits: List[Dict[str, Any]] = Field(default_factory=list)
    referenced_files: List[str] = Field(default_factory=list)


@dataclass
class InvestigationOutput:
    provider: str
    model_name: str
    failure_summary: str
    likely_root_cause: str
    supporting_evidence: List[str]
    observed_facts: List[str]
    ai_hypotheses: List[str]
    related_files: List[str]
    potentially_relevant_commits: List[Dict[str, Any]]
    suggested_steps: List[str]
    confidence_score: float
    confidence_label: str
    uncertainty_notes: str


class BaseLLMProvider(ABC):
    """Provider-agnostic interface so additional LLM backends can be plugged in later."""

    @abstractmethod
    def analyze_failure(self, context: InvestigationContext) -> InvestigationOutput:
        raise NotImplementedError


def _sanitize_grounding(
    raw_json: Dict[str, Any],
    context: InvestigationContext,
    provider_name: str,
    model_name: str,
) -> InvestigationOutput:
    """
    Validate LLM output against supplied context so hallucinated file paths or commit SHAs
    are filtered out before persistence.
    """
    allowed_files = set(context.referenced_files)
    for err in context.errors:
        if err.get("file_path"):
            allowed_files.add(err["file_path"])
    for c in context.suspect_commits:
        for f in c.get("changed_files", []):
            allowed_files.add(f)

    allowed_shas = {c["sha"][:7]: c for c in context.suspect_commits if c.get("sha")}

    raw_files = raw_json.get("related_files") or []
    verified_files = [f for f in raw_files if isinstance(f, str) and f in allowed_files]
    if not verified_files:
        verified_files = sorted(allowed_files)[:8]

    verified_commits: List[Dict[str, Any]] = []
    for item in raw_json.get("potentially_relevant_commits") or []:
        if isinstance(item, dict) and item.get("sha"):
            short = str(item["sha"])[:7]
            if short in allowed_shas:
                verified_commits.append(
                    {
                        "sha": allowed_shas[short]["sha"],
                        "message": allowed_shas[short].get("message", ""),
                        "reason": str(item.get("reason", ""))[:300],
                    }
                )
    if not verified_commits and context.suspect_commits:
        verified_commits = [
            {
                "sha": c["sha"],
                "message": c.get("message", ""),
                "reason": "; ".join(c.get("reasons", [])),
            }
            for c in context.suspect_commits[:3]
        ]

    conf = float(raw_json.get("confidence_score", 0.72))
    conf = max(0.1, min(0.95, conf))
    conf_label = "high" if conf >= 0.78 else ("medium" if conf >= 0.5 else "low")

    return InvestigationOutput(
        provider=provider_name,
        model_name=model_name,
        failure_summary=str(raw_json.get("failure_summary") or "CI workflow failed during execution."),
        likely_root_cause=str(raw_json.get("likely_root_cause") or "Unable to isolate a single root cause."),
        supporting_evidence=[str(x) for x in (raw_json.get("supporting_evidence") or context.log_excerpts[:4])][:6],
        observed_facts=[str(x) for x in (raw_json.get("observed_facts") or [])][:6],
        ai_hypotheses=[str(x) for x in (raw_json.get("ai_hypotheses") or [])][:6],
        related_files=verified_files[:10],
        potentially_relevant_commits=verified_commits[:5],
        suggested_steps=[str(x) for x in (raw_json.get("suggested_steps") or [])][:6],
        confidence_score=round(conf, 2),
        confidence_label=conf_label,
        uncertainty_notes=str(
            raw_json.get("uncertainty_notes")
            or "AI hypotheses are derived strictly from extracted CI logs and commit metadata; verify locally."
        ),
    )


class GeminiProvider(BaseLLMProvider):
    """Google Gemini API provider using structured JSON responses."""

    def __init__(self, api_key: str, model: str = "gemini-2.5-flash") -> None:
        self.api_key = api_key
        self.model = model

    def analyze_failure(self, context: InvestigationContext) -> InvestigationOutput:
        endpoint = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self.model}:generateContent?key={self.api_key}"
        )
        system_prompt = (
            "You are Triage, a senior CI/CD debugging assistant. Analyze the provided CI failure evidence.\n"
            "STRICT GROUNDING RULES:\n"
            "1. NEVER invent log lines, stack traces, file paths, or commit SHAs that are not in the input.\n"
            "2. Clearly separate directly observed facts ('observed_facts') from hypotheses ('ai_hypotheses').\n"
            "3. Never claim a suspect commit definitely caused the failure unless directly proven; frame as correlation.\n"
            "4. Return valid JSON matching the requested schema."
        )
        user_payload = {
            "task": "Generate an evidence-grounded CI failure investigation report.",
            "context": context.model_dump(),
            "required_json_keys": {
                "failure_summary": "concise 1-2 sentence summary of what failed",
                "likely_root_cause": "clear explanation of the most likely cause",
                "supporting_evidence": ["verbatim log excerpts or error lines from context"],
                "observed_facts": ["directly observed facts from logs/tests"],
                "ai_hypotheses": ["reasoned hypotheses clearly marked as hypotheses"],
                "related_files": ["only file paths present in context"],
                "potentially_relevant_commits": [{"sha": "sha from context", "reason": "why relevant"}],
                "suggested_steps": ["actionable debugging step 1", "step 2", "step 3"],
                "confidence_score": 0.78,
                "uncertainty_notes": "note any missing context or ambiguity",
            },
        }
        body = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": json.dumps(user_payload)}]}],
            "generationConfig": {
                "temperature": 0.2,
                "responseMimeType": "application/json",
            },
        }

        with httpx.Client(timeout=30.0) as client:
            resp = client.post(endpoint, json=body)
            resp.raise_for_status()
            data = resp.json()

        text = data["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
        return _sanitize_grounding(parsed, context, provider_name="gemini", model_name=self.model)


class RuleBasedProvider(BaseLLMProvider):
    """Deterministic evidence-grounded fallback when Gemini API key is absent or unavailable."""

    def analyze_failure(self, context: InvestigationContext) -> InvestigationOutput:
        errors = context.errors
        primary = errors[0] if errors else None
        observed_facts: List[str] = []
        hypotheses: List[str] = []
        steps: List[str] = []

        if errors:
            observed_facts.append(
                f"Parser extracted {len(errors)} error signal(s) in workflow '{context.workflow_name}' on branch '{context.branch}'."
            )
            for err in errors[:3]:
                observed_facts.append(f"[{err.get('category', 'error')}] {err.get('raw_message', '')[:220]}")
        else:
            observed_facts.append(f"Workflow '{context.workflow_name}' concluded with failure on commit {context.commit_sha[:7]}.")

        if context.flaky_tests:
            flaky_names = ", ".join(t["test_name"] for t in context.flaky_tests[:3])
            observed_facts.append(f"Historical test tracking flags potentially flaky test(s): {flaky_names}.")

        cat = (primary.get("category") if primary else "unknown") or "unknown"
        msg = (primary.get("raw_message") if primary else "") or ""

        if cat == "import_error" or "modulenotfounderror" in msg.lower() or "cannot find module" in msg.lower():
            likely_cause = (
                "A required module or package dependency could not be imported during the CI job execution."
            )
            hypotheses.append(
                "Hypothesis: The dependency may be missing from requirements.txt / package.json, pinned incompatibly, or skipped in the CI install step."
            )
            steps = [
                "Verify the missing package is declared in requirements.txt, pyproject.toml, or package.json.",
                "Inspect the dependency installation step in the GitHub Actions workflow YAML and clear stale caches if needed.",
                "Reproduce the import locally in a clean virtual environment and re-run the workflow.",
            ]
            conf = 0.80
        elif cat == "assertion":
            likely_cause = "One or more automated test assertions failed against expected behavior."
            hypotheses.append(
                "Hypothesis: A recent code or fixture change altered returned values, status codes, or test assumptions."
            )
            steps = [
                "Run the failing test case(s) locally with verbose diff output (-vv).",
                "Compare recent diffs in matched files against the failing assertion expectations.",
                "Check whether test fixtures or environment variables differ between local and CI.",
            ]
            conf = 0.74
        elif cat == "timeout" or cat == "network":
            likely_cause = "A network call or asynchronous operation timed out or failed to reach a dependent service."
            hypotheses.append(
                "Hypothesis: The failure may stem from transient external network latency, a missing service container, or an unmocked API call in tests."
            )
            steps = [
                "Verify that tests mock external HTTP/API endpoints instead of relying on live network calls.",
                "Check Docker/service health checks and port bindings in the CI workflow.",
                "Re-run the job to confirm whether the timeout is intermittent or deterministic.",
            ]
            conf = 0.70
        elif cat == "syntax_error":
            likely_cause = "A syntax or TypeScript compilation error prevented the codebase from loading or building."
            hypotheses.append(
                "Hypothesis: An incomplete edit or incompatible language syntax was introduced in one of the modified files."
            )
            steps = [
                "Run the linter/compiler (e.g., tsc --noEmit or python -m py_compile) locally on the referenced file.",
                "Fix the syntax issue at the cited line number and commit the repair.",
            ]
            conf = 0.84
        else:
            likely_cause = (
                f"CI failed with a {cat.replace('_', ' ')} signal: {msg[:180]}"
                if msg
                else "CI workflow exited with a non-zero failure status."
            )
            hypotheses.append(
                "Hypothesis: Inspect the primary stack trace and recent file changes in the top suspect commit to isolate the fault."
            )
            steps = [
                "Inspect the extracted stack trace and log excerpt around the first failure.",
                "Review diffs in the highest-ranked suspect commit(s) if any files overlap.",
                "Reproduce the failing CI command locally with matching environment variables.",
            ]
            conf = 0.62

        if context.flaky_tests:
            hypotheses.append(
                "Hypothesis: Intermittent pass/fail history on flagged tests suggests non-determinism (timing, shared state, or ordering) may contribute."
            )

        summary = (
            f"{len(errors)} error(s) detected in '{context.workflow_name}': {msg[:150]}"
            if errors
            else f"Workflow '{context.workflow_name}' failed on branch '{context.branch}'."
        )

        conf_label = "high" if conf >= 0.78 else ("medium" if conf >= 0.5 else "low")
        return InvestigationOutput(
            provider="rule_based",
            model_name="triage-heuristic-v1",
            failure_summary=summary,
            likely_root_cause=likely_cause,
            supporting_evidence=context.log_excerpts[:5] or [msg] if msg else [],
            observed_facts=observed_facts,
            ai_hypotheses=hypotheses,
            related_files=context.referenced_files[:10],
            potentially_relevant_commits=[
                {
                    "sha": c["sha"],
                    "message": c.get("message", ""),
                    "reason": "; ".join(c.get("reasons", [])),
                }
                for c in context.suspect_commits[:3]
            ],
            suggested_steps=steps,
            confidence_score=conf,
            confidence_label=conf_label,
            uncertainty_notes=(
                "Generated by Triage's deterministic rule-based analyzer (Gemini API not configured or unreachable). "
                "Observed facts are extracted directly from logs; hypotheses should be verified locally."
            ),
        )


def get_llm_provider() -> BaseLLMProvider:
    settings = get_settings()
    if settings.LLM_PROVIDER.lower() == "gemini" and settings.is_gemini_configured:
        return GeminiProvider(api_key=settings.GEMINI_API_KEY, model=settings.GEMINI_MODEL)
    return RuleBasedProvider()


def generate_grounded_investigation(context: InvestigationContext) -> InvestigationOutput:
    """Run primary LLM provider with automatic safe fallback to rule-based analysis."""
    provider = get_llm_provider()
    if isinstance(provider, RuleBasedProvider):
        return provider.analyze_failure(context)
    try:
        return provider.analyze_failure(context)
    except Exception as exc:
        logger.warning("Gemini API call failed (%s); falling back to RuleBasedProvider.", exc)
        fallback = RuleBasedProvider().analyze_failure(context)
        fallback.uncertainty_notes = (
            f"Gemini API fallback triggered ({type(exc).__name__}). "
            + fallback.uncertainty_notes
        )
        return fallback
