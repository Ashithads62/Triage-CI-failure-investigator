import re
from dataclasses import dataclass, field
from typing import List, Optional

ANSI_ESCAPE_RE = re.compile(r"\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])")
GH_TIMESTAMP_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\s?")

# Pytest patterns:
#   tests/test_auth.py::test_login PASSED [ 25%]
#   FAILED tests/test_auth.py::test_login - AssertionError: ...
PYTEST_LINE_RE = re.compile(
    r"^(?P<test>[A-Za-z0-9_./\\-]+::[A-Za-z0-9_.\[\]-]+)\s+(?P<status>PASSED|FAILED|ERROR|SKIPPED)(?:\s+\[.*\])?$"
)
PYTEST_SUMMARY_RE = re.compile(
    r"^(?P<status>FAILED|ERROR)\s+(?P<test>[A-Za-z0-9_./\\-]+::[A-Za-z0-9_.\[\]-]+)(?:\s+-\s+(?P<msg>.+))?$"
)

# Jest / Vitest patterns:
#   ✓ should login user (45 ms)
#   × should refresh token (120 ms)
#   PASS src/auth.test.ts
#   FAIL src/auth.test.ts
JEST_TEST_RE = re.compile(
    r"^\s*(?P<symbol>[✓✔×✕✗]|PASS|FAIL)\s+(?P<test>.+?)(?:\s+\((?P<ms>\d+)\s*m?s\))?$"
)

# Python traceback file line: File "app/auth/service.py", line 42, in verify_token
PY_FILE_LINE_RE = re.compile(r'File\s+"(?P<path>[^"]+)",\s+line\s+(?P<line>\d+)')
# JS/TS stack frame: at Object.<anonymous> (src/services/auth.ts:48:15)
JS_FILE_LINE_RE = re.compile(r"\(?(?P<path>[A-Za-z0-9_./\\-]+\.(?:ts|tsx|js|jsx|py|go|java)):(?P<line>\d+)(?::\d+)?\)?")

ERROR_PATTERNS = [
    ("import_error", "critical", re.compile(r"\b(ModuleNotFoundError|ImportError|ERR_MODULE_NOT_FOUND|Cannot find module)\b[:\s]*(.*)")),
    ("syntax_error", "critical", re.compile(r"\b(SyntaxError|IndentationError|TS\d{4}:)\b[:\s]*(.*)")),
    ("timeout", "high", re.compile(r"\b(TimeoutError|ReadTimeout|ConnectTimeout|timed out|Exceeded timeout)\b[:\s]*(.*)", re.IGNORECASE)),
    ("network", "high", re.compile(r"\b(ConnectionRefusedError|ConnectionError|ECONNREFUSED|ENOTFOUND|HTTPError|502 Bad Gateway|503 Service Unavailable)\b[:\s]*(.*)")),
    ("assertion", "high", re.compile(r"\b(AssertionError|AssertionFailed|Expected .* to (?:equal|be|contain|match)|Failed: DID NOT RAISE)\b[:\s]*(.*)")),
    ("dependency", "high", re.compile(r"(npm ERR!|pip(?:3)? .*ERROR:|Could not find a version that satisfies|ERESOLVE unable to resolve)(.*)")),
    ("exception", "high", re.compile(r"\b([A-Z][A-Za-z]+(?:Error|Exception))\b:\s*(.+)")),
    ("build_error", "medium", re.compile(r"^##\[error\](.+)$")),
]


@dataclass
class ParsedError:
    category: str
    severity: str
    raw_message: str
    stack_trace: str
    file_path: Optional[str] = None
    line_number: Optional[int] = None
    log_excerpt: str = ""


@dataclass
class ParsedTestResult:
    test_name: str
    status: str  # passed, failed, skipped
    file_path: Optional[str] = None
    duration_ms: Optional[int] = None
    error_message: Optional[str] = None


@dataclass
class ParsedLogBundle:
    cleaned_lines: List[str] = field(default_factory=list)
    errors: List[ParsedError] = field(default_factory=list)
    test_results: List[ParsedTestResult] = field(default_factory=list)
    referenced_files: List[str] = field(default_factory=list)


def strip_log_line(line: str) -> str:
    """Remove ANSI color codes and GitHub Actions timestamp prefixes."""
    no_ansi = ANSI_ESCAPE_RE.sub("", line)
    return GH_TIMESTAMP_RE.sub("", no_ansi).rstrip("\r\n")


def _normalize_repo_path(path: str) -> str:
    """Strip CI runner workspace prefixes to expose repository-relative paths."""
    cleaned = path.replace("\\", "/")
    markers = ["/work/", "/workspace/", "/app/"]
    for marker in markers:
        if marker in cleaned:
            parts = cleaned.split(marker, 1)[1]
            # GitHub runner uses /work/<repo>/<repo>/...
            segments = parts.split("/")
            if len(segments) >= 3 and segments[0] == segments[1]:
                return "/".join(segments[2:])
            return parts
    return cleaned.lstrip("./")


def parse_workflow_log(raw_log: str) -> ParsedLogBundle:
    """Parse raw GitHub Actions log text into structured errors, tests, and file references."""
    bundle = ParsedLogBundle()
    if not raw_log:
        return bundle

    lines = [strip_log_line(line) for line in raw_log.splitlines()]
    bundle.cleaned_lines = lines

    seen_tests: dict[str, ParsedTestResult] = {}
    seen_error_sigs: set[str] = set()
    referenced_files: set[str] = set()

    i = 0
    n = len(lines)
    while i < n:
        line = lines[i].strip()
        if not line:
            i += 1
            continue

        # 1. Extract test results (pytest line)
        m_pytest = PYTEST_LINE_RE.match(line)
        if m_pytest:
            test_name = m_pytest.group("test")
            raw_status = m_pytest.group("status")
            status = "passed" if raw_status == "PASSED" else ("skipped" if raw_status == "SKIPPED" else "failed")
            file_part = test_name.split("::", 1)[0]
            referenced_files.add(_normalize_repo_path(file_part))
            seen_tests[test_name] = ParsedTestResult(
                test_name=test_name,
                status=status,
                file_path=_normalize_repo_path(file_part),
            )
            i += 1
            continue

        m_summary = PYTEST_SUMMARY_RE.match(line)
        if m_summary:
            test_name = m_summary.group("test")
            msg = m_summary.group("msg")
            file_part = test_name.split("::", 1)[0]
            referenced_files.add(_normalize_repo_path(file_part))
            existing = seen_tests.get(test_name)
            if existing:
                existing.status = "failed"
                if msg:
                    existing.error_message = msg.strip()
            else:
                seen_tests[test_name] = ParsedTestResult(
                    test_name=test_name,
                    status="failed",
                    file_path=_normalize_repo_path(file_part),
                    error_message=msg.strip() if msg else None,
                )

        # 2. Extract Jest / Vitest lines
        m_jest = JEST_TEST_RE.match(line)
        if m_jest:
            sym = m_jest.group("symbol")
            test_name = m_jest.group("test").strip()
            ms_str = m_jest.group("ms")
            if len(test_name) > 2 and not test_name.startswith("http"):
                status = "passed" if sym in ("✓", "✔", "PASS") else "failed"
                if test_name.endswith((".ts", ".tsx", ".js", ".jsx")):
                    referenced_files.add(_normalize_repo_path(test_name))
                else:
                    seen_tests[test_name] = ParsedTestResult(
                        test_name=test_name,
                        status=status,
                        duration_ms=int(ms_str) if ms_str else None,
                    )

        # 3. Extract Python tracebacks
        if line.startswith("Traceback (most recent call last):"):
            tb_start = i
            tb_lines = [lines[i]]
            j = i + 1
            last_file: Optional[str] = None
            last_line_no: Optional[int] = None
            while j < n and j < i + 45:
                cur = lines[j]
                tb_lines.append(cur)
                fm = PY_FILE_LINE_RE.search(cur)
                if fm:
                    last_file = _normalize_repo_path(fm.group("path"))
                    last_line_no = int(fm.group("line"))
                    referenced_files.add(last_file)
                # Exception line usually sits unindented after File/code lines
                stripped_cur = cur.strip()
                if j > i + 1 and not cur.startswith(" ") and not stripped_cur.startswith("File ") and stripped_cur:
                    cat = "exception"
                    sev = "high"
                    for p_cat, p_sev, p_re in ERROR_PATTERNS:
                        if p_re.search(stripped_cur):
                            cat, sev = p_cat, p_sev
                            break
                    sig = f"{cat}:{stripped_cur}:{last_file}"
                    if sig not in seen_error_sigs:
                        seen_error_sigs.add(sig)
                        excerpt_start = max(0, tb_start - 2)
                        excerpt_end = min(n, j + 3)
                        bundle.errors.append(
                            ParsedError(
                                category=cat,
                                severity=sev,
                                raw_message=stripped_cur,
                                stack_trace="\n".join(tb_lines),
                                file_path=last_file,
                                line_number=last_line_no,
                                log_excerpt="\n".join(lines[excerpt_start:excerpt_end]),
                            )
                        )
                    break
                j += 1
            i = j + 1
            continue

        # 4. Extract standalone / JS / CI errors
        for cat, sev, pattern in ERROR_PATTERNS:
            m_err = pattern.search(line)
            if m_err:
                raw_msg = line
                # Ignore generic pytest header noise like "1 failed, 2 passed"
                if "passed" in raw_msg.lower() and "failed" in raw_msg.lower() and raw_msg.startswith("="):
                    break
                # Look around for file:line references
                ctx_start = max(0, i - 3)
                ctx_end = min(n, i + 8)
                ctx_block = "\n".join(lines[ctx_start:ctx_end])
                file_path: Optional[str] = None
                line_no: Optional[int] = None
                for probe in lines[i:ctx_end]:
                    jm = JS_FILE_LINE_RE.search(probe) or PY_FILE_LINE_RE.search(probe)
                    if jm:
                        file_path = _normalize_repo_path(jm.group("path"))
                        line_no = int(jm.group("line"))
                        referenced_files.add(file_path)
                        break

                sig = f"{cat}:{raw_msg[:160]}"
                if sig not in seen_error_sigs:
                    seen_error_sigs.add(sig)
                    bundle.errors.append(
                        ParsedError(
                            category=cat,
                            severity=sev,
                            raw_message=raw_msg,
                            stack_trace=ctx_block,
                            file_path=file_path,
                            line_number=line_no,
                            log_excerpt=ctx_block,
                        )
                    )
                break

        # Also collect any file paths seen in log lines
        for m_js in JS_FILE_LINE_RE.finditer(line):
            referenced_files.add(_normalize_repo_path(m_js.group("path")))

        i += 1

    # Fallback if log failed with exit code but no structured exception matched
    if not bundle.errors:
        for idx, line in enumerate(lines):
            if "exit code" in line.lower() or "error:" in line.lower() or "failed" in line.lower():
                ctx = "\n".join(lines[max(0, idx - 3) : min(n, idx + 4)])
                bundle.errors.append(
                    ParsedError(
                        category="build_error",
                        severity="medium",
                        raw_message=line.strip(),
                        stack_trace=ctx,
                        log_excerpt=ctx,
                    )
                )
                break

    bundle.test_results = list(seen_tests.values())
    bundle.referenced_files = sorted(f for f in referenced_files if f and not f.startswith("/usr/"))
    return bundle
