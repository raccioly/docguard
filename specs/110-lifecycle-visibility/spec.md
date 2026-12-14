# Feature Specification: Lifecycle Visibility and the Warning Gate

**Feature Branch**: `feat/110-lifecycle-visibility`

**Created**: 2026-12-02

**Status**: Active

**Spec ID**: `docguard.lifecycle-visibility`

**Lineage**: Requests 1 to 3 of issue 636 and the open items of its 2026-11-30 triage, approved by the maintainer on 2026-12-02. Request 4 (agent approvals) is a separate spec. Amends nothing: `outcome`, every exit code and every existing code keep their meaning.

**Input**: "The registry said every spec was draft and planned while the specs said complete, and nothing said so loudly. A pipeline swallowed exit 2, so warnings never gated. `ci` says `blocked` for an error and for a validator that examined nothing alike."

## Problem

1. A spec whose own text says it is done (a `**Status**:` line of complete or delivered, or every task checked) while `.docguard-specs.json` still records `draft` or `planned` is reported only as DLC002, a retirement hint among many warnings. The two sources of truth disagree, and nothing names the commands that resolve it.
2. `specs --check` passes on a registry where no spec was ever approved or delivered, and prints nothing about that.
3. Nobody runs `specs approve` and `specs complete` one spec at a time across 40 specs. There is no read-only view of the transition each spec's evidence supports.
4. `ci` exits 2 on warnings, and a wrapper that accepts exit 2 swallows every warning. Nothing tells the reader how to ratchet: commit a baseline, then gate on new warnings.
5. In `ci --format json`, `outcome: blocked` covers an error and an applicable validator that examined nothing under strict. A pipeline cannot tell them apart without parsing `assessment.reasons`.
6. `init --with ci` writes a gate that accepts every warning.

## User Scenarios & Testing

### User Story 1 - The registry and the spec text disagree, loudly (Priority: P1)

**Independent Test**: a spec with every task checked and a registry entry `draft`/`planned`: guard reports SPR012 at the spec, disposition `act`, naming `docguard specs approve --id <id> --delivery implemented --write` and then `docguard specs complete --id <id> --since <ref> --reason "<text>" --write`.

**Acceptance Scenarios**:

1. **Given** a `**Status**: Complete` (or `Completed`, `Delivered`, `Done`, `Implemented`) line, or every task checked with at least one task, **and** approval `draft` or delivery `planned`, **Then** SPR012 fires, once per spec.
2. **Given** approval `approved` and delivery `implemented` or later, **Then** no SPR012.
3. **Given** a spec with open tasks and no completion status, **Then** no SPR012.

### User Story 2 - The lifecycle is visible in a passing run (Priority: P2)

**Independent Test**: `specs --check` on a current registry of 3 specs, one approved: it prints `3 specs: 1 approved, 0 delivered` and still exits 0.

### User Story 3 - Every spec's next step, in one read-only command (Priority: P1)

**Independent Test**: `specs approve --all --plan` and `specs complete --all --plan` on a registry with one draft spec whose tasks are all checked and one approved implemented spec: the approve plan proposes `--delivery implemented` for the first; the complete plan lists the second with its SPC blockers. Nothing is written, and `--write` is refused.

### User Story 4 - The warning gate can ratchet (Priority: P1)

**Independent Test**: `ci` on a project with warnings, no `.docguard.baseline.json` and no `--fail-on-warning` prints one closing line naming `docguard guard --update-baseline` and then `--fail-on-warning`. With a baseline file or with `--fail-on-warning`, the line is absent.

### User Story 5 - Why a run is blocked (Priority: P1)

**Independent Test**: `ci --format json` and `guard --format json` on a strict project with an unexamined validator and no error carry `blockedBy: ["unexamined"]`; with an error, `blockedBy` includes `errors`. `outcome` and `exitCode` are the same as before.

### User Story 6 - A new project starts with a ratchet (Priority: P2)

**Independent Test**: `init --with ci` in a project with no workflow writes `.github/workflows/docguard.yml` whose `docguard ci` call has `--fail-on-warning`, and writes `.docguard.baseline.json` when none exists. With an existing workflow nothing changes; `upgrade` never writes either file.

## Requirements

### Functional Requirements

- **FR-001**: SPR012 (Spec-Registry, warn, disposition `act`): the spec's `**Status**:` line reads Complete, Completed, Delivered, Done or Implemented, or its task ledger has at least one task and every task checked, while the registry records approval `draft` or delivery `planned`. The suggestion names the approve command (with `--delivery implemented`) and then the complete command. It never gates: no measured precision exists, and it is not in the strict gating set. It lives in an existing validator that counts every spec as a check, so it adds no empty result.
- **FR-002**: `specs --check` (text and JSON) reports the lifecycle summary: total specs, approved, delivered (implemented, verified or released). The exit code is unchanged.
- **FR-003**: `specs approve --all --plan`: for every current spec with approval `draft` or delivery `planned`, the approval the evidence supports (`--delivery implemented` when every task is checked or the status says complete, `in_progress` when some are, `planned` otherwise), the exact command, and the blockers `approveSpec` would report. Read-only; `--write` is refused.
- **FR-004**: `specs complete --all --plan`: for every current spec that is approved and not yet verified or released, the plan `planSpecCompletion` builds (READY or BLOCKED with SPC001 to SPC007), with one guard run and one reconciliation per distinct base. Read-only; `--write` is refused.
- **FR-005**: `ci` text output ends with one line when there are advisory warnings, no `.docguard.baseline.json` exists and `--fail-on-warning` is not set: it names `docguard guard --update-baseline` (commit the file) and then `docguard ci --fail-on-warning`. `docs-canonical/CI-RECIPES.md` says that exit 2 means "warnings, not gated" and that accepting it in a wrapper hides every warning.
- **FR-006**: `ci --format json` and `guard --format json` carry `blockedBy`: the causes present among `errors`, `unexamined`, `undecided`, `warnings` (only when `--fail-on-warning` made them block), `threshold` and `unknown`, in that order; an empty list when nothing blocks. `outcome` and `exitCode` keep their values. The two result schemas describe it.
- **FR-007**: `init --with ci`, when it creates `.github/workflows/docguard.yml` (no workflow existed), writes the `docguard ci` call with `--fail-on-warning` and writes `.docguard.baseline.json` from the current findings when no baseline exists. An existing workflow or baseline is never changed (unless `--force` for the workflow, as today). `upgrade` writes neither.
- **FR-008**: CHANGELOG `[Unreleased]` names SPR012, `blockedBy`, the new commands, and the exit-code effect (none).

## Success Criteria

- **SC-001**: The full suite passes by exit code.
- **SC-002**: A hermetic A/B against v0.51.0 on DocGuard and the local projects: no exit-code change; every new SPR012 is reviewed.
- **SC-003**: The release-gate rehearsal passes (`tools/release-ab.mjs`, `tools/budget.mjs ab`, the benchmark).

## Verification Notes

- **SC-001**: The full suite passed by exit code on 2026-12-02: 6036 tests, 6035 passed, 0 failed, 1 skipped.
- **SC-002**: A hermetic A/B against v0.51.0 over DocGuard and 25 local projects: no exit code or outcome changed. The only new findings are SPR012: 3 on DocGuard, 1, 6 and 20 on three local projects. Each one was reviewed by shape: a spec with a Complete status line or with every task checked, whose registry entry is draft or planned. All are true. The 3 on DocGuard were specs 106, 107 and 108, which shipped in v0.51.0 but were never closed; this change closes them.
- **SC-003**: The release-gate rehearsal against v0.51.0 passed: `tools/release-ab.mjs` PASS over 26 corpus directories (every finding change named in [Unreleased]), `tools/budget.mjs ab` PASS, and `benchmarks/run.mjs` against the released baseline PASS.

<!-- docguard:implementation-outcomes:start -->
## Implementation Outcomes

- `6e8cd27d01a7fe6c0b4e9e46be9f9eeb1aab6e90` — Issue 636 part 1: SPR012, the lifecycle summary, --all --plan, blockedBy, the ci ratchet line and the init ratchet; suite, A/B and release-gate rehearsal pass Evidence: `cli/commands/init.mjs`, `cli/commands/specs.mjs`, `cli/enforcement.mjs`, `cli/validators/spec-registry.mjs`, `docs-canonical/CI-RECIPES.md`, `tests/lifecycle-visibility.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Blobs: `cli/commands/init.mjs`=`d23a84f8cb716bd6a4a53799fb3debbde58c64d8`, `cli/commands/specs.mjs`=`f697b12bae62ed27f60ee9ac66ea75219a1d0e60`, `cli/enforcement.mjs`=`348631bb85cdfc45f0a231e777975ffeb0e57e0e`, `cli/validators/spec-registry.mjs`=`80851e87a0e275b5c3e8e0dd983a9a08f4cd4c3c`, `docs-canonical/CI-RECIPES.md`=`2166ebcd29bbe8db4ed18e2cfdc703c7c67867db`, `tests/lifecycle-visibility.test.mjs`=`7a120cbea77d9c5e1e67f69204b804d5b560e0e9`, `tests/program-verification.test.mjs`=`822f05ba00ebc63da67011a43bdf0d1450486852`.
- `6ab896050c85c3a192be03cc1027a36adf6c3cb8` — Reviewed each changed evidence file: decision-records, shared-glossary and metrics-consistency (spec 112 spec roots), docs-coverage (spec 115 ratchet files), enforcement.mjs and the amended spec 106 test (spec 116, product secrets fail by default). The recorded behavior holds; spec 116 amends spec 106 FR-001 for SEC001-SEC006 Evidence: `cli/commands/init.mjs`, `cli/commands/specs.mjs`, `cli/enforcement.mjs`, `cli/validators/spec-registry.mjs`, `docs-canonical/CI-RECIPES.md`, `tests/lifecycle-visibility.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Recorded by: agent (, c). Blobs: `cli/commands/init.mjs`=`1f36eff28f411d0c9af82ca2215fe3e5ae331d52`, `cli/commands/specs.mjs`=`31e1083ad17881ee5b06b10d1433bc2959e23731`, `cli/enforcement.mjs`=`a0049472dab7c946c9000121525212ea70611c1b`, `cli/validators/spec-registry.mjs`=`0ea3b63934c5cbb8ae4898414129d269acde5061`, `docs-canonical/CI-RECIPES.md`=`a0701aedcf6bd28811a4ce57bf8073cd390705f7`, `tests/lifecycle-visibility.test.mjs`=`7a120cbea77d9c5e1e67f69204b804d5b560e0e9`, `tests/program-verification.test.mjs`=`78ad5a62b2ea1ee24d540e57511f31cc10f45182`.
- `661be3c93918978efe7d826e354c31c99107f0bb` — Phase 3 DX/UX improvements reviewed; tests, fuzz, and guard green Evidence: `cli/commands/init.mjs`, `cli/commands/specs.mjs`, `cli/enforcement.mjs`, `cli/validators/spec-registry.mjs`, `docs-canonical/CI-RECIPES.md`, `tests/lifecycle-visibility.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Recorded by: agent (, g). Blobs: `cli/commands/init.mjs`=`d2d857d595e76ec1e6dfe21e717d3a9f16e012d9`, `cli/commands/specs.mjs`=`f7d3050241b685b2f8632a2880fad489e2fd0e0b`, `cli/enforcement.mjs`=`a6673cf7450c44982532290e5b1e7f297a856136`, `cli/validators/spec-registry.mjs`=`c8135861d960a07f88591aae1da27983aff29f47`, `docs-canonical/CI-RECIPES.md`=`a0701aedcf6bd28811a4ce57bf8073cd390705f7`, `tests/lifecycle-visibility.test.mjs`=`7a120cbea77d9c5e1e67f69204b804d5b560e0e9`, `tests/program-verification.test.mjs`=`af7daf37a97bb624bcd85d58eb0b1dfee3d49b3e`.
<!-- docguard:implementation-outcomes:end -->
