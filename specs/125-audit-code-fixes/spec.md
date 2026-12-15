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

## Success Criteria

- **SC-001**: Each FR has a test that failed on `main` at v0.54.0 and passes after the change.
- **SC-002**: The full suite passes, and guard on DocGuard has the same exit code and finding codes as `main`.
- **SC-003**: A hermetic A/B over the local project set shows no change in finding code, severity, location or exit code, except the expected ANC010 removals in consolidated projects.

## Verification Notes

- **SC-001**: `tests/audit-code-fixes.test.mjs` has 40 tests, one group per FR. 34 failed on main a54cc00, and the 6 that passed are controls (behavior that must not change). All 40 pass on this branch. `tests/trust-and-safety-fixes.test.mjs` asserts exit 1 for a bad `--threshold`.
- **SC-002**: The full suite (6,224 tests) passes; the only failure before this note was the check that asks for this section. Tests that pinned the old spelling, the old `guard --help` and the old helper contract were updated in the same change. DocGuard's own guard exits 2, as on main. It adds two warnings for this spec only: SPR012 and DLC002 say every task is checked while the registry still records draft and planned. They clear when a person approves the spec (`specs approve`), which agents may not record. SPR011 warns for three more closed specs (093, 106, 109) because this change respelled comments and messages in their evidence files. Main already warns for four specs, and re-closing them with `specs complete --stale` is a follow-up. `node tools/budget.mjs ab` against main passes every metric.
- **SC-003**: A hermetic A/B against main a54cc00 over 62 local projects, with a fresh `git archive` copy per CLI and a fresh clone per project and side, run one after the other: 0 projects changed in finding code, severity, location or exit code, and 0 changed in message text. No project in the set had consolidated state, so no ANC010 removal appears; `tests/audit-code-fixes.test.mjs` covers that case.

## Follow-ups

- Finding messages with British spelling (for example "recognises" in anchor notes), with a baseline migration that accepts both fingerprints.
- Whether the GitHub Actions template should pass `ci` warnings (decision 7).
- Docs that quote changed text are listed in the pull request under "Docs follow-ups".
- Re-close the seven specs SPR011 flags with `specs complete --stale`, after their evidence files are annotated or listed under `reviewed.scope.assetPaths` (SPC006).
