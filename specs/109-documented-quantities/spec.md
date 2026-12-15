# Feature Specification: Quantities in Instruction Documents

**Feature Branch**: `feat/109-documented-quantities`

**Created**: 2026-11-27

**Status**: Active

**Spec ID**: `docguard.documented-quantities`

**Lineage**: Closes issue 629, the last open part of issue 628. Parts b and c of 628 were delivered by specs 095 and 097 (issues 631 and 632, closed with evidence). Recommendation H of the 628 investigation is this spec.

**Input**: "TestGuard's AGENTS.md said `npm test` takes about 15 seconds. The suite takes about 200 s, and CI enforces a 300 s budget. The claim extractor skipped the number twice: it was in a shell fence, and a bare `s` was not a unit. Compare the checkable subset where the source of truth is unambiguous."

## Problem

1. `semantic-claims.mjs` skips fenced code, but in an instruction file the trailing `#` comment of a shell command is prose about the command (`npm test # unit + fixture acceptance (~15s)`).
2. A bare `s` (`~15s`, `(20s)`) is not a duration unit, so `(~15s)` is no claim even outside a fence.
3. Two quantities have an unambiguous source of truth and are not compared: a documented minimum Node.js version (`engines.node`), and a documented command duration against the CI budget of the same command. A CI budget is a ceiling, not a duration, so "~15 s against 300 s" is evidence of drift, not a contradiction. A documented time above the budget is a contradiction.

## User Scenarios & Testing

### User Story 1 - The TestGuard case is seen (Priority: P1)

**Independent Test**: AGENTS.md with `npm test # ... (~15s)` in a bash fence, and a workflow step `run: npm test` with `TEST_BUDGET_MS: 300000`: MET007 (informational) says CI budgets 20x the documented time.

### User Story 2 - A wrong Node.js minimum is reported (Priority: P2)

**Independent Test**: `engines.node: ">=18"` and a README "Requires Node.js 20+": MET005 at the README line.

## Requirements

### Functional Requirements

- **FR-001**: The claim extractor reads the trailing `#` comment of a line in a shell fence (`bash`, `sh`, `shell`, `zsh`, `console`, `terminal`), and treats a bare `s` attached to a number of up to three digits as seconds, except before ` of` (`10s of`); a decade (`1990s`) is not a duration.
- **FR-002**: MET005 (warn): a document line states a minimum Node.js version (`Node.js 20+`, `Node ≥ 20`, `Node 20 or later`) whose major differs from the first number of `engines.node`. CHANGELOG and `specs/` are not read.
- **FR-003**: MET006 (warn): a document line (in prose, only when the duration is phrased as how long the command takes, never after `every`, `per`, `after` or `within`) names a package-script command (`npm test`, `npm run x`, `pnpm x`, `yarn x`, `bun run x`) and a duration that exceeds the budget CI gives the same command: the smallest of a `*_BUDGET_*`/`*_TIMEOUT_*`/`*_CEILING_*` env var with a unit suffix on the step, job or workflow, and `timeout-minutes` on the step or job. In a shell fence the command is the code and the duration its comment.
- **FR-004**: MET007 (informational, `defaultLevel: info`): the same comparison when an explicit budget variable (not a job's `timeout-minutes`, which is a safety net) is ten times or more the documented duration.
- **FR-005**: The codes are registered, explained, named in the CHANGELOG, and tested on the TestGuard shape.

## Success Criteria

- **SC-001**: The full suite passes by exit code.
- **SC-002**: A hermetic A/B against main on DocGuard and the local projects: no exit-code change; every new MET finding and every semantic-claim count change is listed.

## Verification Notes

- **SC-001**: `npm test` by exit code: 6010 pass, 0 fail.
- **SC-002**: hermetic A/B, main (`86a46ca`) against this branch, one fresh `git archive` per CLI, run one at a time. No exit code changed. The first candidate added 4 MET007 in one project, against a generic job `timeout-minutes`, and 1 MET006 in another, for a schedule interval ("every 24 hours") on a line that names a command. Both are false positives. FR-003 and FR-004 now require an explicit budget variable for MET007, and a prose duration phrased as how long the command takes; each shape has a test. On the rerun no MET005 to MET007 fires on any local project. Metrics-Consistency compares more lines (DocGuard: 7 → 17 checks), and the semantic-claim count grows in 8 projects, by 1 to 10 claims (fenced shell comments and bare `s`).

<!-- docguard:implementation-outcomes:start -->
## Implementation Outcomes

- `f240a8e1d14c9bfa41a6068e690d655625906a46` — Issue 629: shell-fence comments and bare s are claims; MET005 Node minimum vs engines.node, MET006 duration above the CI budget, MET007 (info) explicit budget = 10x; A/B shows no exit change and no new finding on local projects. Evidence: `cli/scanners/semantic-claims.mjs`, `cli/validators/metrics-consistency.mjs`, `docs-canonical/DATA-MODEL.md`, `tests/documented-quantities.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Blobs: `cli/scanners/semantic-claims.mjs`=`2cf43006f5a9064dc526cb2070a7553c86a0ef76`, `cli/validators/metrics-consistency.mjs`=`8400ab54745fcc2bd7958620d830a89ba5c685c1`, `docs-canonical/DATA-MODEL.md`=`c9ef1c35b559a2bb55d153b10cc3b9bf18000402`, `tests/documented-quantities.test.mjs`=`addf5281448d5def40726641c802e0b4c40d6765`, `tests/program-verification.test.mjs`=`5a8e961da6236a80dc7e9d0dffa9424ea4c55720`.
- `9c0f0556facd40156eb7e64d3144ab92c45f8025` — Merged main (spec 109) into specs 107/108: the language registry and config scan changed files these specs list as evidence; reviewed, their recorded behavior holds Evidence: `cli/scanners/semantic-claims.mjs`, `cli/validators/metrics-consistency.mjs`, `docs-canonical/DATA-MODEL.md`, `tests/documented-quantities.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Blobs: `cli/scanners/semantic-claims.mjs`=`b9a2acc26c686a91485ec27f07126b26320300ed`, `cli/validators/metrics-consistency.mjs`=`8400ab54745fcc2bd7958620d830a89ba5c685c1`, `docs-canonical/DATA-MODEL.md`=`c9ef1c35b559a2bb55d153b10cc3b9bf18000402`, `tests/documented-quantities.test.mjs`=`addf5281448d5def40726641c802e0b4c40d6765`, `tests/program-verification.test.mjs`=`90e3cbff6d127a59a78d2627b9e1a59368556519`.
- `6ab896050c85c3a192be03cc1027a36adf6c3cb8` — Reviewed each changed evidence file: decision-records, shared-glossary and metrics-consistency (spec 112 spec roots), docs-coverage (spec 115 ratchet files), enforcement.mjs and the amended spec 106 test (spec 116, product secrets fail by default). The recorded behavior holds; spec 116 amends spec 106 FR-001 for SEC001-SEC006 Evidence: `cli/scanners/semantic-claims.mjs`, `cli/validators/metrics-consistency.mjs`, `docs-canonical/DATA-MODEL.md`, `tests/documented-quantities.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Recorded by: agent (, c). Blobs: `cli/scanners/semantic-claims.mjs`=`b9a2acc26c686a91485ec27f07126b26320300ed`, `cli/validators/metrics-consistency.mjs`=`f3c1f4ace1ea569853f783dbcde585a3a30aa4f5`, `docs-canonical/DATA-MODEL.md`=`4a987a61a8e91977244402283e4b3afd40bf0e0d`, `tests/documented-quantities.test.mjs`=`addf5281448d5def40726641c802e0b4c40d6765`, `tests/program-verification.test.mjs`=`78ad5a62b2ea1ee24d540e57511f31cc10f45182`.
- `05dcd3a8235708253aa1612b65a33111194317ca` — Spec 117 changed shared evidence: the language registry (Objective-C++, structure flag), the coverage test for unanalyzed declarations, and the history scope in metrics-consistency. The full suite passed with these changes; the behavior each spec records is unchanged. Evidence: `cli/scanners/semantic-claims.mjs`, `cli/validators/metrics-consistency.mjs`, `docs-canonical/DATA-MODEL.md`, `tests/documented-quantities.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Recorded by: agent (, c). Blobs: `cli/scanners/semantic-claims.mjs`=`b9a2acc26c686a91485ec27f07126b26320300ed`, `cli/validators/metrics-consistency.mjs`=`0c1f7700309d9e7bd09112dd864e567f5e7d43c2`, `docs-canonical/DATA-MODEL.md`=`55c073798d28a9048df0455719dc04cb33204c0d`, `tests/documented-quantities.test.mjs`=`addf5281448d5def40726641c802e0b4c40d6765`, `tests/program-verification.test.mjs`=`b40457c44031669e72862cf417309cc9d98200f5`.
- `8bbb8624b40d52298ee816c60d872a5b0cfa55c4` — spec 125 respelled comments and console text in this spec's evidence files (American English); the behavior its requirements cover is unchanged and its tests pass Evidence: `cli/scanners/semantic-claims.mjs`, `cli/validators/metrics-consistency.mjs`, `docs-canonical/DATA-MODEL.md`, `tests/documented-quantities.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Recorded by: agent (maintainer-agent, claude-opus-5-5). Blobs: `cli/scanners/semantic-claims.mjs`=`b9a2acc26c686a91485ec27f07126b26320300ed`, `cli/validators/metrics-consistency.mjs`=`21753e84623135606e7321415378d6b7a2825fd3`, `docs-canonical/DATA-MODEL.md`=`9731261ef9959a3cd054cbbe3c488d2358145d4a`, `tests/documented-quantities.test.mjs`=`addf5281448d5def40726641c802e0b4c40d6765`, `tests/program-verification.test.mjs`=`77fc0feec9c68f0ed559b0834ccabead7033b41b`.
<!-- docguard:implementation-outcomes:end -->
