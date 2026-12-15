---
description: "Run the full quality gate with severity triage and actionable remediation"
handoffs:
  - label: Fix All Issues
    agent: docguard.fix
    prompt: Fix all documentation issues found by guard
  - label: Deep Review
    agent: docguard.review
    prompt: Perform semantic cross-document consistency analysis
  - label: Check Score
    agent: docguard.score
    prompt: Show CDD maturity score and improvement roadmap
---

# DocGuard Guard

Validate your project against its canonical documentation. Runs every enabled validator; `docguard --help` and the guard output report what ran.

## Running DocGuard

Run `docguard` from PATH when it is installed. Otherwise run
`npx --yes docguard-cli@0.54.0`, the release these instructions ship with, in its
place. Every `docguard …` command below means one of the two.

## User Input

```text
$ARGUMENTS
```

You **MUST** consider the user input before proceeding (if not empty).

## Execution

1. Run DocGuard guard validation:
```bash
docguard guard --format json $ARGUMENTS
```

2. Parse each validator's result and build a severity-ranked findings table. Status glyphs: ✅ pass, ⚠️ warning, ❌ fail, ➖ N/A (nothing to validate — NOT a pass; the dimension was not assessed).
   Read each validator's `verdict` first: `pass`, `fail`, `empty` (nothing to judge), `inconclusive` (could not decide — report its `applicability.reason`; it is never a pass), `blocked` (the validator threw — report it as a DocGuard failure, not a docs defect) or `skipped` (disabled or declared N/A). `verdicts.gaps` lists git calls that failed during the run; findings that depended on them were withheld, so rerun before concluding the docs are clean.

3. **Triage by severity**:
   - **CRITICAL**: Structure, Security, Test-Spec, Evidence contradiction/manifest failures → fix immediately
   - **HIGH**: Doc Sections, Drift-Comments, Changelog, Traceability, API-Surface → fix before commit
   - **MEDIUM**: Freshness, Docs-Coverage, Doc-Quality, Metrics → fix this sprint
   - **LOW**: TODO-Tracking, Schema-Sync, Spec-Kit, Metadata → fix when convenient

4. For each failing check, provide an **exact fix** — specific file, section, and content.

5. Re-run guard after fixes. Iterate until all checks pass (max 3 iterations).

## Validators

Run `docguard guard --help` for the options, and `docguard explain <code>` (for
example `docguard explain STR006`) for what a finding code checks and how to
fix it. The guard output names every validator that ran.

## Flags

- `--format json` — Output results as JSON (also `sarif`, `junit`)
- `--compact` — With `--format json`: each fact once, the form MCP returns
- `--changed-only` — Only validate the docs and code touched in the working tree
- `--warnings-exit-zero` — Exit 0 instead of 2 when there are only warnings
- `--fail-on-warning` — Exit 1 when there are warnings
- `--fail-on-inconclusive` — Exit 4 when any check could not decide (verdict `inconclusive` or `blocked`)
- `--update-baseline` — Freeze the current findings into the baseline (adopt on an existing repository)
- `--no-baseline` — Ignore the committed baseline for this run
- `--dir <path>` — Run on a different directory

## Exit codes

| Code | Meaning |
|------|---------|
| 0 | Pass |
| 1 | Errors (or warnings with `--fail-on-warning`) |
| 2 | Warnings only |
| 3 | Not initialized: no `.docguard.json` |
| 4 | A check that applies examined nothing (strict), or a check could not decide with `--fail-on-inconclusive` |

## Exit 4 under the strict default

A project with no `enforcement` key runs under strict: `guard` exits 4 when a validator that applies to the project examined nothing for a reason the project can resolve. The output has an **Adopt** block with each validator's cause and fix, and a "DocGuard could not read" block that never changes the exit code. Read the fix, apply it, and run guard again. Do not write `"enforcement": "standard"` to clear the exit; that is the project's decision, not a way to finish the task.
