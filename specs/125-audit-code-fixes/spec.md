# Feature Specification: Code Fixes From the 0.54 Audit

**Feature Branch**: `fix/125-audit-code-fixes`

**Created**: 2026-12-15

**Status**: Active

**Spec ID**: `docguard.audit-code-fixes`

**Lineage**: The audit of the v0.54.0 release (2026-12-15). This spec covers code, scripts and shipped templates only. A separate change handles the markdown under `docs/`, `docs-canonical/`, the root files and `llms*.txt`. Amends `docguard.trust-and-safety-fixes` FR-009 (the exit code of an invalid `ci --threshold`) and `docguard.requirement-anchors` FR-041 (which tracked files make the anchor cache untrusted).

**Input**: The audit list, items 1 to 11: a false ANC010 after state consolidation, a profile enum that rejects two profiles `init` offers, the `ci --threshold` exit code, extension scripts that break on exit 4, CI templates and hooks that fail on warnings, `action.yml` outputs and exit 3, the `npx docguard` command in the AGENTS.md template, British spelling, and stale command and skill files.

## Problem

Each item below was reproduced on `main` at v0.54.0 before any change:

1. After `docguard upgrade --consolidate-state --write` and a commit, `anchors` reports ANC010 and ignores its cache. The check treats every tracked file under `.docguard/` as a planted cache, but consolidation makes the nine state files and `.docguard/.gitignore` trackable on purpose.
2. `init --profile cli` and `init --profile library` write a `profile` that `schemas/docguard-config.schema.json` rejects. The enum lists three profiles; `PROFILES` has six (`starter`, `standard`, `enterprise`, `enterprise-ai`, `cli`, `library`). DocGuard itself accepts all five.
3. `ci --threshold 80%` exits 2. For `ci`, 2 means "warnings only", so a script cannot tell a usage error from a run with warnings.
4. `docguard-check-docs.sh --json --verbose` throws on a project where guard exits 4, because it accepts only exits 0, 1 and 2. `docguard-suggest-fix.sh` reads guard's text output with `grep`, which breaks when the text changes.
5. The GitLab component treats exit 2 as a pass only for `guard`, so `command: ci` fails on warnings. The GitHub Actions template says `ci` can exit 4; it cannot.
6. The pre-commit framework hooks run `guard` without `--warnings-exit-zero`, so a commit is blocked by warnings. The hooks that `init --with hooks` writes already let 0, 2 and 3 through.
7. `action.yml` does not say that `score` and `grade` are set only for `command: score`, or that `result` needs `format: json` too. Guard exit 3 gets no message.
8. The AGENTS.md template tells every reader to run `npx docguard <cmd>`. The npm package named `docguard` does not exist, so the command fails.
9. Shipped text uses British spelling ("judgement", "initialised", "behaviour" and others). A comment in `cli/release-age.mjs` says the package includes CHANGELOG.md; since 0.54.0 it does not.
10. Shipped command and skill files are out of date: grade thresholds (A is 80, not 85), the `init`, `guard` and `complete` flags, the `fix` targets, the version in the autofix workflow comment, the validator count in the MCP bundle manifest, `$schema` URLs that return 404, and one unwrapped comment line in `smithery.yaml`.

## Decisions (2026-12-15)

1. **The anchor cache exemption is an exact list.** It is the canonical path of each entry in `STATE_FILES` plus `.docguard/.gitignore`, the same source as the consolidation allowlist. Any other tracked file under `.docguard/` still makes the cache untrusted and is still reported, the cache file above all.
2. **The schema follows `PROFILES`.** The enum lists all six profiles, and a test keeps the two equal. No new rejection of an unknown profile is added: that would change an exit code that is not on the list.
3. **An invalid `ci --threshold` exits 1**, in the exit code and in the JSON `exitCode` field. The message is unchanged. The `--ratchet` conflict refusal also exits 2, but it is documented as 2 and is not changed here.
4. **Finding messages keep their spelling.** A baseline fingerprint includes the message text, so a respelled message would drop out of every committed baseline and fail `ci --fail-on-warning`. Help text, console prose, scaffolds, skills, templates and comments are respelled. Exported names, option keys, JSON field names and patterns that match user text (the `Licence` heading alias, the `{{behaviour}}` template slot) keep their spelling. The precision benchmark caveat ("labelled cases") also stays: it is checked against the reviewed envelope in `benchmarks/baseline.json`, and changing it needs a new benchmark review.
5. **Schemas are published where their URLs already point.** Every schema `$id`, and every `$schema` that DocGuard has written since v0.15.0, names `https://raccioly.github.io/docguard/schemas/…`. GitHub Pages builds `main:/docs`, so the files are copied to `docs/schemas/`, and a test keeps each copy byte-identical to `schemas/`. A changed URL would fix only new files and would change the identity of every schema.
6. **No `-y` change in the Python wrapper.** `docguard_cli/wrapper.py` already runs `npx -y`, and `packaging/` has no `npx` call (audit item 10(l), not reproduced).
7. **The GitHub Actions template still fails `ci` on exit 2.** Only its comment is fixed here. Whether it should pass warnings like the GitLab component is a separate decision.

## Decisions for the pre-0.55 findings (2026-12-15)

8. **Guard's JSON `status` stays computed from severity.** A run that exits 4 can still report `status: "PASS"`; the schema already says `status` counts severity only and tells consumers to read `exitCode` and `outcome`. The text verdict changes instead (FR-015).
9. **The `--ratchet` clash keeps exit 2** (decision 3 stands). Spec 115 uses exit 2 for every ratchet refusal (FR-007, FR-009, FR-010), so 2 means "could not compare" across ratchet mode. An unknown flag on any command, `ci --ratchet` included, exits 1 (FR-019).
10. **"recognises" in anchor notes stays** (decision 4): the notes are part of finding messages, and so of baseline fingerprints.
11. **The precision baseline is not replaced.** The benchmark run on this branch matches the reviewed 0.52.0 baseline with no regression; a new baseline is written as a candidate and becomes reviewed only by a maintainer, so `PRECISION_EVIDENCE` keeps its 0.52.0 stamp.
12. **"Not honored under strict" lists only entries someone wrote.** A `validators: false` that comes from the registry default (security, architecture) is not a setting the project made, so guard runs the validator without the line.

## Also fixed (audit item 11)

Found in the same files while fixing items 1 to 10:

- `init --help` and the main help left out the `enterprise-ai` profile, and the `init` options named `--skip-prompts, -y` but not `--yes`.
- `guard --help` left out `--fail-on-warning`, which guard accepts.
- The AGENTS.md template named only the legacy `.docguard-evidence.json`.
- The score command file graded A at 90 and had no A+ or F row.
- The autofix workflow comment carried a version that the release script does not update; it now points at the `uses:` line.

## User Scenarios & Testing

### User Story 1 — State files can be committed (Priority: P1)

A team consolidates its state into `.docguard/` and commits it. `anchors` uses its cache and reports no ANC010.

**Acceptance Scenarios**:

1. **Given** a consolidated and committed project, **When** `anchors` runs outside CI, **Then** no ANC010 is reported and the cache is written and read.
2. **Given** the same project with `.docguard/anchors.cache.json` forced into git, **When** `anchors` runs, **Then** ANC010 is reported.

### User Story 2 — Exit codes and CI templates agree (Priority: P1)

A pipeline author reads one exit code contract everywhere: 0 pass, 1 errors or a usage error, 2 warnings only, 3 not initialized, 4 a check examined nothing.

**Acceptance Scenarios**:

1. **Given** `ci --threshold 85.5`, **Then** the exit code is 1 and the JSON `exitCode` is 1.
2. **Given** the GitLab component with `command: ci` and exit 2, **Then** the job passes unless `fail_on_warning` is true.
3. **Given** the pre-commit framework hooks, **Then** each runs guard with `--warnings-exit-zero`.
4. **Given** the action with `command: guard` and exit 3, **Then** it prints an error that names the cause and still fails.

### User Story 3 — Shipped files tell the truth (Priority: P2)

A user or agent who reads a shipped template, command file or skill gets commands that run, flags that exist and thresholds that match the code.

**Acceptance Scenarios**:

1. **Given** the AGENTS.md that `init` writes, **Then** no line runs `npx docguard ` and the commands use `docguard <cmd>` or `npx docguard-cli <cmd>`.
2. **Given** each profile, **When** `init --profile <p>` runs, **Then** the config validates against the schema and loads without a configuration error.
3. **Given** the extension scripts on a project where guard exits 4 and on one where it exits 1, **Then** both scripts print valid JSON.

### User Story 4 — The commands do what they say before 0.55 (Priority: P1)

A user who runs a command, reads its help or wires it into CI gets the behavior the output describes: a blocked run says it is blocked, a mistyped flag is refused, a pointer names a command that is not deprecated, and a shipped file names both state file locations.

**Acceptance Scenarios**:

1. **Given** a project set up by `init --baseline --yes`, **When** guard exits 4, **Then** the text verdict says BLOCKED and never PASS or "commit with confidence".
2. **Given** `guard --fail-on-warnng`, `guard --format xml` or `guard --dir <missing>`, **Then** the command exits 1 with a message and runs nothing.
3. **Given** the GitHub Action with `command: audit` or `command: ci`, **Then** audit runs the guard branch and ci gets the threshold and fail-on-warning inputs.
4. **Given** `init --with agents --sync` and `--check`, **Then** they do what `docguard agents --sync` and `--check` did, and every pointer names the new form.

### Edge Cases

- A project that tracks `.docguard/.gitignore` only (consolidation with no state yet): no ANC010.
- A tracked file in a subfolder of `.docguard/`: ANC010, because only exact paths are exempt.
- `ci --threshold` with an empty value or `-5`: exit 1, the same message.
- `docguard-suggest-fix.sh` when guard prints no JSON (a crash): it reports an error, not an empty list.

## Requirements

- **FR-001**: The anchor cache is untrusted only when git tracks a file under `.docguard/` that is not a canonical `STATE_FILES` path or `.docguard/.gitignore`. ANC010 names only those files.
- **FR-002**: The `profile` enum in the configuration schema equals the keys of `PROFILES`.
- **FR-003**: An invalid `ci --threshold` exits 1, and its JSON output has `exitCode: 1`. The message is unchanged.
- **FR-004**: `docguard-check-docs.sh` reads guard's JSON `exitCode` and accepts 0 to 4. `docguard-suggest-fix.sh` reads `guard --format json` (`findings`, `exitCode`) instead of the text output.
- **FR-005**: The GitLab component treats exit 2 from `guard` and from `ci` the same way. The GitHub Actions template comment states the exit codes `ci` can return.
- **FR-006**: Both pre-commit framework hooks run guard with `--warnings-exit-zero`.
- **FR-007**: `action.yml` says when `score`, `grade` and `result` are set, and prints an error for guard exit 3. No input, default or exit code changes.
- **FR-008**: The AGENTS.md template uses `docguard <cmd>` and `npx docguard-cli <cmd>`.
- **FR-009**: Shipped prose, comments, skills and templates use American spelling, within the limits of decision 4. No code comment says the package includes CHANGELOG.md.
- **FR-010**: Shipped command and skill files match the code: grade thresholds, `init`, `guard` and `complete` flags and exit codes, `fix` targets, the autofix workflow version, the validator count, and wrapped comments. The `.agent/` copies stay byte-identical to their sources.
- **FR-011**: Every `schemas/*.json` file is published byte-identical under `docs/schemas/`.
- **FR-012**: `demo` grades with `getGrade` from `score`, so its grade matches `docguard score`.
- **FR-013**: A `diagnose` fix command that ends in `fix --doc` names the document, read from the finding's file or message; with no known document it drops `--doc`.
- **FR-014**: `generate --doc <name>` generates only that document; an unknown name exits 1 and lists the names. The help and the extension's `generate.md` show the flag, and the command file's steps are numbered in order.
- **FR-015**: A guard run that exits 4 prints BLOCKED with the count of checks that examined nothing, never PASS or "commit with confidence"; `ci` prints `Guard: ⛔ BLOCKED` for it. The `init --baseline` line says a baselined finding no longer fails guard while a check that examined nothing still exits 4.
- **FR-016**: No output points at `docguard hooks` or `docguard llms`; it names `init --with hooks` and `init --with llms`. `docguard hooks` and `init --with hooks` in a project that is set up install only the hook. The hook-manager lines and `ci` accept `--warnings-exit-zero`.
- **FR-017**: Every schema `$id`, and every `$schema` in `configs/*.json`, is a `https://raccioly.github.io/docguard/schemas/<file>` URL.
- **FR-018**: `diagnose`, `explain`, `report`, `watch`, `demo` and `hooks` have help pages, and each alias (`audit`, `setup`, `agents`, `hooks`, `badge`, `llms`, `publish`, `impact`) prints a note and its target's page.
- **FR-019**: An unknown option, a `--format` value the command does not support, and an explicit `--dir` that does not exist exit 1 with a message (JSON with `--format json`), before the command runs.
- **FR-020**: `action.yml` runs `command: audit` through the guard branch, with its annotations and comment steps, and runs `command: ci` with `--threshold` from `score-threshold` and `--fail-on-warning`, treating exit 2 as a warning. This amends FR-007's "no input, default or exit code changes" for these two commands only.
- **FR-021**: American spelling extends to "capitalized", "colored" and "license" in shipped prose, and the extension's `complete.md` says "check off". DDF001's help links the published languages page.
- **FR-022**: A message, help text, MCP tool description or template line that names a legacy state file also names its `.docguard/` location. A code span followed by `(` does not end a sentence for PSR002, so "If `a/b.json` (or `c.json`) exists" stays one condition and names no pointer to check.
- **FR-023**: The `.pre-commit-hooks.yaml` comments say that the `--changed-only` hook never evaluates the exit 4 rule and that the hook `init --with hooks` writes lets exit 2 through itself.
- **FR-024**: The extension's `fix.md` names all three `fixKind` values, `sync.md` says what `--since` does, `packaging/submissions.md` says where the tool list is, the AGENTS.md template points at the JSON that carries `ai_instruction`, `fix --format prompt` prints no stray period, and guard reports only `validators: false` entries the project or its profile wrote.
- **FR-025**: `init --with agents --sync` and `--check` replace `docguard agents --sync` and `--check`, run without scaffolding, and every pointer and generated marker names the new form.
- **FR-026**: The fuzz test's slowed run injects 3x the baseline cost, so it clears the unchanged ceiling by about 50% and not 25%.
- **FR-027**: `llms.txt` and `llms-full.txt` describe each document with its curated line, else its first sentence of plain prose, else nothing; no description repeats the file name ("CI-RECIPES documentation").

## Success Criteria

- **SC-001**: Each FR has a test that failed on `main` at v0.54.0 and passes after the change.
- **SC-002**: The full suite passes, and guard on DocGuard has the same exit code and finding codes as `main`.
- **SC-003**: A hermetic A/B over the local project set shows no change in finding code, severity, location or exit code, except the expected ANC010 removals in consolidated projects.

## Verification Notes

- **SC-001**: `tests/audit-code-fixes.test.mjs` had 40 tests when FR-001 to FR-011 landed, one group per FR. 34 failed on main a54cc00, and the 6 that passed are controls (behavior that must not change). It now has 43: FR-021 added the new spellings to the FR-009 check and two recorded exceptions. FR-012 to FR-025 are in `tests/pre-055-cleanup.test.mjs` (22 tests); FR-026 is the slowed-run assertion in `tests/validator-fuzz.test.mjs`. `tests/trust-and-safety-fixes.test.mjs` asserts exit 1 for a bad `--threshold`.
- **SC-002**: When FR-001 to FR-011 landed, the full suite (6,224 tests) passed (see the pre-0.55 note below for the current total); the only failure before this note was the check that asks for this section. Tests that pinned the old spelling, the old `guard --help` and the old helper contract were updated in the same change. DocGuard's own guard exits 2, as on main. It adds two warnings for this spec only: SPR012 and DLC002 say every task is checked while the registry still records draft and planned. They clear when a person approves the spec (`specs approve`), which agents may not record. Three closed specs (093, 106, 109) whose evidence files this change respelled are closed again in this change, so SPR011 warns for the same four specs as on main. `node tools/budget.mjs ab` against main passes every metric.
- **SC-003**: A hermetic A/B against main a54cc00 over 62 local projects, with a fresh `git archive` copy per CLI and a fresh clone per project and side, run one after the other: 0 projects changed in finding code, severity, location or exit code, and 0 changed in message text. No project in the set had consolidated state, so no ANC010 removal appears; `tests/audit-code-fixes.test.mjs` covers that case.
- **Pre-0.55 findings (FR-012 to FR-027)**: `tests/pre-055-cleanup.test.mjs` has 24 tests in one group per FR, and all 24 fail when run against main 7cf0700 (the stray-period test needed the shipped DATA-MODEL scaffold as its fixture to reproduce the bug). The full suite under a hostile Git configuration (failing global hooks, signing on, `trunk` as the default branch) runs 6,264 tests: 6,260 pass, 4 are skipped, none fail, and no temporary directory is left behind. DocGuard's own guard exits 2, as on main; the differences are that spec 125's DLC002 and SPR012 clear while its tasks are open, three closed specs whose evidence this change edited (093, 105, 106) are closed again in the last commit, and FRS002 asks for a review of AGENTS.md after 14 code commits. A hermetic A/B against main 7cf0700 over the same 62 projects shows 0 changes in finding code, severity, location, exit code or message. The precision benchmark with `--external` (60 cases) matches the reviewed baseline with identical metrics (decision 11).

## Follow-ups

- Finding messages with British spelling (for example "recognises" in anchor notes), with a baseline migration that accepts both fingerprints.
- Whether the GitHub Actions template should pass `ci` warnings (decision 7).
- Docs that quote changed text are listed in the pull request under "Docs follow-ups".
- Re-close the four specs SPR011 already flags on main (094, 095, 100, 104).
