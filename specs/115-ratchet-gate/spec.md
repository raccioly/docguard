# Feature Specification: The Ratchet Gate

**Feature Branch**: `feat/115-ratchet`

**Created**: 2026-12-02

**Status**: Active

**Spec ID**: `docguard.ratchet-gate`

**Lineage**: Issue 731 (field use of 0.51.0), routed by the maintainer on 2026-12-02. It sits beside spec 110's warning gate (`docguard.lifecycle-visibility`), which ratchets findings with `.docguard.baseline.json` and `--fail-on-warning`; this spec ratchets totals.

**Input**: "A team with many old findings wants nothing to block on day one and nothing to get worse after. Today that is a 270-line script around `ci --format json`, rewritten whenever the JSON or the validator list changes."

## Problem

1. `--update-baseline` hides known findings and fails on new ones; `--threshold` fails below a fixed score. Neither says "this number may only go up".
2. A gate that compares with the target branch means nothing on a push after the merge, so pipelines that run only on push cannot use it.
3. Some validators change with the clock or with the size of the last commit; a team has to read every validator to find them.

## Two baselines

- **Finding baseline** (`.docguard.baseline.json`, written by `guard --update-baseline`): each known finding is hidden; a new finding fails with `--fail-on-warning`. Use it to start gating new findings.
- **Ratchet file** (`.docguard-ratchet.json`, written by `ratchet --update`): totals (score, blocking findings, failures per validator) that may not get worse. Use it to promise that nothing gets worse while old findings are paid down. They can be used together.

## User Scenarios & Testing

### User Story 1 - Nothing gets worse (Priority: P1)

**Independent Test**: `docguard ratchet --update` writes `.docguard-ratchet.json`; `docguard ci --ratchet` then exits 0. With a ratchet whose score is higher, it exits 1 and names `score`. With no ratchet file, it exits 2.

### User Story 2 - On a push, compare with a ref (Priority: P1)

**Independent Test**: `ci --ratchet --base HEAD~1` reads the ratchet file as committed at `HEAD~1`. A commit that lowers the ratchet file fails, naming it. An unknown ref exits 2.

### User Story 3 - Clock and commit validators are reported, not gated (Priority: P1)

**Independent Test**: freshness, generated-staleness and suppressions carry `volatile: "clock"`, diff-suspicion `volatile: "commit"`, in the `ci` JSON. More failures in one of them is printed as not gated, unless `ratchet.gate` lists it. The run lists all of them.

### User Story 4 - A reasoned exception (Priority: P2)

**Independent Test**: `.docguard-ratchet-exceptions.json` with `{ "target": "score", "accept": 75, "reason": "…" }` lets the score drop to 75, and every run prints the exception while it is used.

### User Story 5 - Versions (Priority: P2)

**Independent Test**: a ratchet written by another DocGuard version exits 2 and says to run `ratchet --update` first.

## Requirements

### Functional Requirements

- **FR-001**: `docguard ci --ratchet [file]` compares this run's totals with the ratchet file (default `.docguard-ratchet.json`). The totals are those `ci` already computes; there is no second analysis. With `--ratchet`, the exit code is 0 when nothing got worse, 1 when something got worse, and 2 when an input cannot be read or compared. The JSON carries `ratchet`.
- **FR-002**: Worse means a lower score, or more blocking findings.
- **FR-003**: Worse also means more failures (total minus passed) in any validator than the ratchet records, and a validator the ratchet records that this run does not have (turned off or skipped: "validator X no longer runs"), unless an exception names it. Fewer passes alone is not worse.
- **FR-004**: `--base <ref>` reads the ratchet file as committed at `<ref>`; `--base-baseline <file>` reads another file. With either, the working ratchet file may not be lower than the base (a lowered file, or one with a validator removed, fails). An unreadable base exits 2. Without a base, the run compares with the ratchet file in the checkout, which the change can lower: the docs tell CI to always pass `--base <target branch ref>`, and a run with `CI` set and no base prints a note that the file is not protected.
- **FR-005**: A validator whose result depends on the clock or on the size of the last commit carries `volatile` (`clock` or `commit`) in its registration, and its result carries it. Its changes are reported and not gated, unless `ratchet.gate` in `.docguard.json` lists it. The ratchet output lists every such validator.
- **FR-006**: An exceptions file (`.docguard-ratchet-exceptions.json`, or `--exceptions <file>`) holds `{ target, accept, reason }`: the lowest accepted score, or the highest accepted blocking findings or validator failures, with a reason of at least 10 characters. Every exception in use is printed. A malformed file exits 2.
- **FR-007**: A ratchet written by another DocGuard version is not compared: exit 2, with the instruction to run `ratchet --update`.
- **FR-009**: `--base` that starts with `-` is refused (exit 2), and `git show` gets `--end-of-options` before the object. `--ratchet <file>`, `--base-baseline <file>` and `--exceptions <file>` must resolve inside the project (exit 2 otherwise), because `ratchet --update` writes to the first.
- **FR-010**: `--ratchet` is one gate on its own. Combined with `--threshold`, `--fail-on-warning` or `--fail-on-inconclusive` it is refused with a usage error (exit 2), rather than one gate silently replacing the other.
- **FR-008**: `docguard ratchet --update` writes the current totals; `docguard ratchet` compares as `ci --ratchet` does. Neither ratchet file is ever itself a finding. `docs/commands.md`, `docs/configuration.md`, `docs-canonical/CI-RECIPES.md`, the glossary (finding baseline, ratchet file), the config and `ci` result schemas, and the CHANGELOG describe it.

## Success Criteria

- **SC-001**: The full suite passes by exit code.
- **SC-002**: A hermetic A/B against v0.51.0 on DocGuard and the local projects: no finding, verdict or exit code changes.

## Verification Notes

- **SC-001**: The full suite passed by exit code on 2026-12-02: 6095 tests, 6094 passed, 0 failed, 1 skipped (re-run after the review fixes). `tests/ratchet-gate.test.mjs` has 13 tests; on the base code the file cannot load, because `cli/commands/ratchet.mjs` does not exist there.
- **SC-002**: A hermetic A/B against v0.51.0 over DocGuard and 26 local projects: no exit code or outcome changed. The only finding changes are spec 110's SPR012 (1, 6 and 20 on three projects), which is already on main; nothing comes from this spec. Four validator results gain a `volatile` field in the JSON.
