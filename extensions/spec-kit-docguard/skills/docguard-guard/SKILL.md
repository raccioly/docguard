---
name: docguard-guard
description: Run DocGuard guard validation against Canonical-Driven Development standards.
  Parses output, triages severity, suggests targeted fixes, and optionally chains to
  docguard-fix for automated remediation. Use as a quality gate before commits or after
  implementation phases.
compatibility: Requires DocGuard CLI installed (npm i -g docguard-cli, or npx --yes docguard-cli@0.55.0)
metadata:
  author: docguard
  version: 0.55.0
  source: extensions/spec-kit-docguard/skills/docguard-guard
---
<!-- docguard:version: 0.55.0 -->

# DocGuard Guard Skill

## Running DocGuard

Run `docguard` from PATH when it is installed. Otherwise run
`npx --yes docguard-cli@0.55.0`, the release these instructions ship with, in its
place. Every `docguard …` command below means one of the two.

## User Input

```text
$ARGUMENTS
```

You **MUST** consider the user input before proceeding (if not empty).

## Goal

Execute DocGuard's full guard validator suite against the current project, parse structured results, triage findings by **disposition and severity**, and produce an actionable remediation plan. This skill transforms raw CLI output into an AI-digestible quality assessment.

### Triage on `disposition` first, severity second

Every finding answers three independent questions. Reading only `severity` conflates them and leads to auto-fixing judgment calls.

| Field | Question | Values |
|-------|----------|--------|
| `disposition` | Who decides — the tool or a human? | `act`, `escalate` |
| `severity` / `effectiveSeverity` | Does CI block? | `error`, `warn`, `info` |
| `confidence` | How sure is the detector of its **observation**? | `high`, `low` |
| `evidence.status` | Has the reviewed corpus ever measured this code? | `measured`, `not-measured` |
| `parserTier` | Which analyzer produced it? | `js-ast`, `py-ast`, `regex-fallback`, `fallback-language`, `mixed`, `not-applicable` |

- **`act`** — DocGuard asserts a defect and names the correction. Safe to apply, including through the `docguard-fix` skill.
- **`escalate`** — DocGuard observed a signal; the judgment belongs to the reader. **Never auto-fix these.** Read the source, decide which side is wrong, and say so. FRS002 is the canonical example: the commit count is exact and the finding is `confidence: high`, yet it establishes only that a review is DUE, never that the document is stale.

These axes vary independently. A blocking `error` can be an `escalate`; a `high`-confidence finding can still need a human.

- Read `evidence.status` before trusting a confidence label. `measured` quotes the reviewed corpus with `n` and a Wilson interval; `not-measured` means the label is a maintainer's prior. Most codes are unmeasured — that does not make their findings wrong, only unverified. Report it rather than inflating or discounting the finding.
- Read `parserTier` when a finding concerns source code. `regex-fallback` or `fallback-language` means no syntax tree was available for that file, so **absence** of a finding there is weak evidence; the owning validator also reports `partial`.
- Read `checkCoverage` before writing any "all clear". `passed/total` counts checks and its denominator excludes every validator that could not run.

## Pre-Execution Checks

1. **Verify DocGuard is available**:
   - Check that `docguard --version` succeeds, run as "Running DocGuard" says
   - In DocGuard's own repository, `node cli/docguard.mjs` is the local build
   - If neither works: ERROR "DocGuard CLI not found. Install with: npm i -g docguard-cli"

2. **Detect project root**:
   - Look for `.docguard.json`, `docs-canonical/`, or `CHANGELOG.md` as project markers
   - If none found: ERROR "No CDD project detected. Run `docguard init` first."

## Execution Flow

### Step 1: Run Guard with Machine-Readable Output

Execute the guard command and capture full output:

```bash
docguard guard --format json
```

If in a DocGuard development environment (cli/docguard.mjs exists), use:
```bash
node cli/docguard.mjs guard --format json
```

Read `exitCode` and `outcome` in the JSON. They follow the process exit code:

| Code | Meaning | What to do |
|------|---------|------------|
| 0 | Pass | Report the result |
| 1 | Errors (or warnings with `--fail-on-warning`) | Fix the `act` findings |
| 2 | Warnings only | Fix or review them; the run does not fail |
| 3 | Not initialized: no `.docguard.json` | Tell the user to run `docguard init --yes` |
| 4 | A check that applies examined nothing (strict), or a check could not decide with `--fail-on-inconclusive` | Read the **Adopt** block |

**Exit 4 under the strict default.** A project with no `enforcement` key runs
under strict. The text output has an **Adopt** block that names each validator,
the cause and the fix (in JSON: `blockedBy` and each validator's
`applicability.reason`). Apply the fix, for example add the document the check
needs, and run guard again. Do not write `"enforcement": "standard"` to clear
the exit. That is the project's decision, not a way to finish the task.

Useful flags: `--changed-only` (only what the working tree touched),
`--warnings-exit-zero` (exit 0 instead of 2), `--fail-on-warning` (exit 1 on
warnings), `--fail-on-inconclusive`, `--update-baseline` (freeze the current
findings to adopt on an existing repository; only when the user asks),
`--no-baseline` and `--compact`. `docguard guard --help` lists them all.

### Step 2: Parse Validator Results

Extract from guard output each validator's status. Build an internal results table:

| Validator | Priority | Checks Passed | Total Checks | Status |
|-----------|----------|---------------|--------------|--------|
| Structure | HIGH | N | M | ✅/⚠️/❌ |
| Doc Sections | HIGH | N | M | ✅/⚠️/❌ |
| ... | ... | ... | ... | ... |

**Status mapping**:
- `✅` = All checks passed
- `⚠️` = Warning (non-blocking, but should fix)
- `❌` = Failure (blocking — must fix before commit)

### Step 3: Severity Triage

Classify every non-passing check using this priority matrix:

**CRITICAL (fix immediately)**:
- Structure failures (missing canonical docs)
- Security failures (hardcoded secrets, missing SECURITY.md)
- Test-Spec failures (tests don't match spec)
- Evidence contradictions or an invalid evidence manifest

**HIGH (fix before commit)**:
- Doc Sections failures (missing required sections)
- Drift-Comments (a `// DRIFT:` comment without a DRIFT-LOG.md entry)
- API-Surface (API-REFERENCE.md documents an endpoint that no longer exists in code)
- Changelog gaps
- Traceability breaks

**MEDIUM (fix this sprint)**:
- Freshness warnings (stale docs)
- Docs-Coverage gaps (undocumented config files)
- Doc-Quality issues (readability, negation language)
- Metrics-Consistency mismatches

**LOW (fix when convenient)**:
- TODO-Tracking items
- Schema-Sync gaps
- Metadata-Sync minor mismatches
- Spec-Kit warnings (spec structure gaps)

### Step 4: Generate Triage Report

Output a structured markdown report:

```markdown
## DocGuard Guard Report

**Score**: [X]/[Y] checks passed ([percentage]%)
**Overall Status**: ✅ PASS | ⚠️ WARN | ❌ FAIL

**Work**: [N] to fix · [M] to review
**Coverage**: [C] of [V] validators checked[, D partial/missing-prerequisite]

### Summary by Priority

| Priority | Count | To fix | To review | Validators Affected |
|----------|-------|--------|-----------|-------------------|
| CRITICAL | N | n | m | [list] |
| HIGH | N | n | m | [list] |
| MEDIUM | N | n | m | [list] |
| LOW | N | n | m | [list] |

### Findings to fix (`disposition: act`)

#### CRITICAL
1. [Validator]: [Specific issue] → **Fix**: [Exact action to take]

#### HIGH
1. [Validator]: [Specific issue] → **Fix**: [Exact action to take]

### Findings to review (`disposition: escalate`)

These need a human judgment; do NOT apply a fix to them.

1. [Validator]: [What DocGuard observed] → **Decide**: [what the reader must determine, and from which source]

[... continue for MEDIUM/LOW only if user requests or total findings < 10]
```

When a finding's code is `not-measured`, say so once in the report rather than per finding — it is a fact about DocGuard's benchmark coverage, not about that finding's correctness.

### Step 5: Remediation Recommendations

For each finding, provide a **specific, actionable fix** — not "fix the issue" but the exact file, section, and content to change:

- **Missing file**: "Create `docs-canonical/SECURITY.md` with metadata header and these sections: [list]"
- **Missing section**: "Add `## Threat Model` section to `docs-canonical/SECURITY.md` after line N"
- **Stale doc**: "Update `<!-- docguard:last-reviewed YYYY-MM-DD -->` in [file] to today's date"
- **Negation language**: "Replace 'Never store secrets in...' with 'Store secrets exclusively in...'"
- **Undocumented config**: "Add `.venv` documentation to `docs-canonical/ARCHITECTURE.md` under Developer Tools"

### Step 6: Offer Next Actions

Based on the triage results:

- **If all PASS**: "All configured validators passed. [C] of [V] validators were able to check; report declared evidence coverage and any remaining heuristic claims. Uncaptured prose is still unverified."
- **If only `act` warnings**: "Non-blocking warnings found, all of them things DocGuard can name a correction for. Safe to commit; the `docguard-fix` skill can remediate them."
- **If any `escalate` findings**: "[M] finding(s) need a human judgment — DocGuard observed a signal, it did not establish a defect. Review these against the source before changing anything; the `docguard-fix` skill will NOT resolve them."
- **If HIGH or CRITICAL failures**: "Blocking issues found. Fix these before committing. Suggest running the `docguard-fix` skill with `--doc [most impactful doc]` next — for the `act` findings only."

Present the user with options:
1. "Fix all automatically" → Suggest: the `docguard-fix` skill
2. "Fix specific doc" → Suggest: the `docguard-fix` skill with `--doc [name]`
3. "Ignore warnings and proceed" → Warn about CDD compliance gap

## Behavior Rules

- **ALWAYS run the actual CLI** — never simulate or guess guard results
- **Parse real output** — don't hallucinate check counts or validator names
- **Be specific** — every fix recommendation must reference an actual file path
- **Respect severity** — don't escalate LOW to CRITICAL or vice versa
- **Respect disposition** — never apply an automated fix to an `escalate` finding, and never present one as a defect DocGuard established. Severity says whether CI blocks; disposition says whether a human decides.
- **Never read absence as proof** — a `no-matches` validator found nothing applicable, a `partial` one could not check everything it was asked to, and a `regex-fallback` tier could not see the whole syntax. Report the gap rather than summarizing it as clean.
- **Track progress** — if user runs guard multiple times, compare before/after
- If user provides `$ARGUMENTS` like "just structure" or "only security", filter report to those validators

## Evidence State Rules

When the JSON payload contains `evidence`, preserve its state names exactly.
Treat `verified-within-scope` as a pass only for that declaration. Treat
`contradicted` as a high-confidence failure. For `stale`, regenerate the saved
upstream report and hashes before reviewing prose. For `inconclusive`, restore
or narrow the missing/ambiguous input. For `unsupported`, keep the finding
visible and request a paired synthetic fixture before expanding support. Never
rewrite approved intent from current code automatically.

## Integration with Spec Kit (Extension-First)

DocGuard is a spec-kit extension. When this project has a `.specify/` directory:
- Read `.specify/memory/constitution.md` for project principles that constrain documentation
- Include Spec-Kit validator results in the triage
- Cross-reference spec quality issues with the spec file paths the findings name (`specs/*/spec.md`, or the folders `specKit.specRoots` lists)
- When specification issues found → suggest `/speckit.specify` or `/speckit.clarify`
- When architecture gaps found → suggest `/speckit.plan`
- When cross-artifact inconsistencies exceed 3 → suggest `/speckit.analyze`
- When no constitution exists → suggest `/speckit.constitution` as first step

## When DocGuard says it is old

If DocGuard's output says its version was released more than 14 days ago, tell
the user and offer to run `docguard upgrade`, which checks npm for a newer
version only when it runs. Never upgrade DocGuard without the user's agreement,
and never treat the note as a failure: it says a newer version may exist, not
that one does.

## Context

$ARGUMENTS
