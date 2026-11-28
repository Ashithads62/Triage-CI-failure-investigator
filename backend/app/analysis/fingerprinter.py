import hashlib
import re
from difflib import SequenceMatcher
from typing import Optional, Sequence, Tuple

from app.models.error import ErrorGroup

ISO_TS_RE = re.compile(r"\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?")
UUID_RE = re.compile(r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b")
HEX_ADDR_RE = re.compile(r"\b0x[0-9a-fA-F]+\b")
TMP_PATH_RE = re.compile(r"(?:/tmp/|/var/folders/|C:\\Users\\[^\\]+\\AppData\\Local\\Temp\\)[^\s'\"]+")
RUNNER_PATH_RE = re.compile(r"/(?:home/runner/work|github/workspace)/[^\s'\"]+/")
LINE_NUM_RE = re.compile(r"\bline\s+\d+\b", re.IGNORECASE)
PORT_RE = re.compile(r":\d{4,5}\b")
LONG_NUM_RE = re.compile(r"\b\d{3,}\b")
MULTI_SPACE_RE = re.compile(r"\s+")


def normalize_error_message(message: str) -> str:
    """Normalize dynamic tokens from an error message so recurring errors share a signature."""
    text = message.strip()
    text = ISO_TS_RE.sub("<TIMESTAMP>", text)
    text = UUID_RE.sub("<UUID>", text)
    text = HEX_ADDR_RE.sub("<ADDR>", text)
    text = TMP_PATH_RE.sub("<TMP_PATH>", text)
    text = RUNNER_PATH_RE.sub("<WORKSPACE>/", text)
    text = LINE_NUM_RE.sub("line <N>", text)
    text = PORT_RE.sub(":<PORT>", text)
    text = LONG_NUM_RE.sub("<NUM>", text)
    text = MULTI_SPACE_RE.sub(" ", text)
    return text.strip()


def compute_fingerprint(category: str, normalized_message: str) -> str:
    """Compute a deterministic fingerprint hash from error category and normalized message."""
    payload = f"{category.lower()}::{normalized_message.lower()}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()[:32]


def compute_similarity(msg_a: str, msg_b: str) -> float:
    """Combine sequence ratio and Jaccard token overlap for robust error similarity matching."""
    a = msg_a.lower().strip()
    b = msg_b.lower().strip()
    if a == b:
        return 1.0
    if not a or not b:
        return 0.0

    seq_ratio = SequenceMatcher(None, a, b).ratio()
    tokens_a = set(re.findall(r"[a-z0-9_]+", a))
    tokens_b = set(re.findall(r"[a-z0-9_]+", b))
    if not tokens_a or not tokens_b:
        return seq_ratio
    jaccard = len(tokens_a & tokens_b) / len(tokens_a | tokens_b)
    return round(0.6 * seq_ratio + 0.4 * jaccard, 4)


def derive_group_title(category: str, normalized_message: str) -> str:
    """Create a concise human-readable title for an error group."""
    cleaned = normalized_message.replace("##[error]", "").strip()
    if len(cleaned) > 110:
        cleaned = cleaned[:107] + "..."
    return cleaned or f"{category} failure"


def find_matching_error_group(
    existing_groups: Sequence[ErrorGroup],
    category: str,
    fingerprint: str,
    normalized_message: str,
    threshold: float = 0.72,
) -> Tuple[Optional[ErrorGroup], float]:
    """Find an exact fingerprint match or highest-similarity existing ErrorGroup."""
    for group in existing_groups:
        if group.fingerprint == fingerprint:
            return group, 1.0

    best_group: Optional[ErrorGroup] = None
    best_score = 0.0
    for group in existing_groups:
        if group.category != category:
            continue
        score = compute_similarity(normalized_message, group.normalized_message)
        if score >= threshold and score > best_score:
            best_score = score
            best_group = group

    return best_group, best_score
