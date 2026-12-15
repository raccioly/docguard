#!/usr/bin/env bash
# DocGuard — Suggest fixes based on guard/diagnose results
# @implements docguard.audit-code-fixes#FR-004
# Runs guard, parses results, outputs prioritized fix suggestions as JSON
#
# Usage:
#   ./docguard-suggest-fix.sh [--json] [--top N]
#
# Reads `guard --format json`, never guard's text output.
#
# JSON output fields:
#   guardPass      — number of passing checks
#   guardTotal     — total checks
#   guardExitCode  — guard's exit code (0 pass, 1 errors, 2 warnings only,
#                    3 not initialized, 4 a check that applies examined nothing)
#   findings       — the top N findings, errors first:
#                    {code, validator, severity, message, location, fix}

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/common.sh"

JSON_MODE=false
TOP_N=5

while [ $# -gt 0 ]; do
    case "$1" in
        --json) JSON_MODE=true ;;
        --top)
            shift
            TOP_N="${1:-5}"
            ;;
        --help|-h)
            echo "Usage: $0 [--json] [--top N]"
            echo ""
            echo "Options:"
            echo "  --json     Output in JSON format"
            echo "  --top N    Show top N fix suggestions (default: 5)"
            echo "  --help     Show this help"
            exit 0
            ;;
        *) echo "Unknown option: $1" >&2; exit 1 ;;
    esac
    shift
done

case "$TOP_N" in
    ''|*[!0-9]*|0) echo "Error: --top needs a positive whole number, got '$TOP_N'." >&2; exit 1 ;;
esac

# Find project
PROJECT_ROOT=$(find_docguard_root "$(pwd)") || {
    echo "Error: No DocGuard project found." >&2
    exit 1
}

CLI_CMD=$(find_docguard_cli "$PROJECT_ROOT") || {
    echo "Error: DocGuard CLI not found." >&2
    exit 1
}

cd "$PROJECT_ROOT"

# Run guard. Every exit code 0-4 is a report; anything else, or output that
# is not guard JSON, is an error.
GUARD_STATUS=0
GUARD_OUTPUT=$(eval "$CLI_CMD guard --format json" 2>/dev/null) || GUARD_STATUS=$?

REPORT=$(printf '%s' "$GUARD_OUTPUT" | node -e '
  let d;
  try { d=JSON.parse(require("fs").readFileSync(0,"utf8")); } catch { console.error("Error: guard did not print JSON."); process.exit(1); }
  const exit=Number(process.argv[1]), top=Number(process.argv[2]);
  if(!Number.isInteger(d.exitCode) || d.exitCode<0 || d.exitCode>4 || d.exitCode!==exit ||
     !Number.isInteger(d.passed) || !Number.isInteger(d.total) || !Array.isArray(d.findings)) {
    console.error("Error: not a DocGuard guard report (exit " + exit + ")."); process.exit(1);
  }
  const rank={error:0,warn:1,warning:1,info:2};
  const findings=d.findings.map((f,i)=>({f,i})).sort((a,b)=>((rank[a.f.severity]??3)-(rank[b.f.severity]??3))||a.i-b.i)
    .slice(0,top).map(({f})=>({code:f.code,validator:f.validator,severity:f.severity,message:f.message,
      location:f.location??null,fix:f.suggestion?.command??f.suggestion?.text??null}));
  process.stdout.write(JSON.stringify({guardPass:d.passed,guardTotal:d.total,guardExitCode:d.exitCode,findings}));
' "$GUARD_STATUS" "$TOP_N")

if $JSON_MODE; then
    echo "$REPORT"
else
    printf '%s' "$REPORT" | node -e '
      const d=JSON.parse(require("fs").readFileSync(0,"utf8"));
      console.log(`Guard: ${d.guardPass}/${d.guardTotal} passed (exit ${d.guardExitCode})`);
      console.log("");
      if(!d.findings.length){ console.log("No findings. Nothing to fix."); process.exit(0); }
      console.log(`Suggested fixes (top ${d.findings.length}):`);
      for(const f of d.findings) console.log(`  → [${f.code}] ${f.severity}: ${f.message}${f.fix?`\n      fix: ${f.fix}`:""}`);
    '
fi
