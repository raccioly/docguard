# Feature Specification: Configurable Spec Roots

**Feature Branch**: `feat/112-spec-roots`

**Created**: 2026-12-02

**Status**: Active

**Spec ID**: `docguard.spec-roots`

**Lineage**: Issue 728 (field use of 0.51.0), routed by the maintainer on 2026-12-02. Spec IDs derived from the path are issue 729, a separate spec that builds on these roots.

**Input**: "A repository that keeps one `specs/` folder under each feature area cannot use the Spec Kit checks, the registry, the spec-first gate or traceability at the repository root. Discovery is fixed in code at several places."

## Problem

1. The places that look for spec folders name `specs` and `.specify/specs` in code, each with its own rule. No configuration key changes them.
2. A layout such as `docs/features/<area>/specs/<NNN>-<name>/` is invisible from the repository root. The workaround (one run, one config and one baseline per area) breaks the spec-first gate for a change that touches two areas.
3. Numbering restarts in every area, so `001-export` in two areas is normal. A per-repository duplicate-number check would call it a collision.

## User Scenarios & Testing

### User Story 1 - Specs in feature areas are read from the root (Priority: P1)

**Independent Test**: the two-area layout from issue 728 (`docs/features/billing/specs/001-export`, `docs/features/search/specs/001-index`) with `"specKit": { "specRoots": ["docs/features/*/specs"] }`, run at the repository root. Spec-Kit, Spec-Registry and Traceability examine both specs; the registry records both paths; `trace` lists both.

### User Story 2 - Nothing changes without the key (Priority: P1)

**Independent Test**: without `specKit.specRoots`, every consumer reads exactly the folders it read in 0.51.0, including a project that has both `.specify/specs` and `specs`. The hermetic A/B against v0.51.0 shows no change on DocGuard and the local projects.

### User Story 3 - Numbers are unique per root (Priority: P1)

**Independent Test**: `001-export` under the billing root and `001-index` under the search root: no SPK012. Two `001-*` folders under one root: SPK012, naming both full paths.

### User Story 4 - The spec-first gate sees every root (Priority: P1)

**Independent Test**: a change to code plus a commit message naming `docs/features/billing/specs/001-export` is covered. A change that edits a spec under any root is covered by that edit. Files under a root are not governed paths.

### User Story 5 - A bad key is reported, never ignored (Priority: P2)

**Independent Test**: `specRoots` with an absolute path, `..`, a non-string or an empty list: guard reports SPK017 at `.docguard.json`, and the consumers fall back to the default rule. A valid pattern that matches no folder is reported as SPK018 (info), so a typo is visible.

## Requirements

### Functional Requirements

- **FR-001**: One module, `cli/shared-spec-roots.mjs`, owns spec-root discovery. Every consumer asks it for the roots and for whether a path is a spec artifact. No consumer names a root folder itself.
- **FR-002**: `specKit.specRoots` is a non-empty list of patterns relative to the project root. A segment may be `*` (one folder name). A pattern is never absolute and never contains `..`. Each pattern expands to the existing folders it matches, sorted, deduplicated, at most 200; every segment is always consumed, so a partial path is never a root, and never inside `node_modules` or `.git`. When the key is set, every consumer reads exactly the expanded roots.
- **FR-003**: Without the key, the module reproduces each consumer's 0.51.0 rule: Spec Kit discovery reads `.specify/specs` when it holds a feature, and otherwise `specs`; requirement documents read both; the spec-first gate, as-built numbering, decision records and SPK012 read `specs`. The default is described as `["specs", ".specify/specs"]`.
- **FR-004**: Consumers: Spec Kit discovery and its messages (`cli/scanners/speckit.mjs`), the registry (through discovery), requirement documents and traceability (`cli/scanners/requirement-docs.mjs`), `trace` (through discovery), the spec-first gate (`cli/scanners/spec-first.mjs`: inventory, edited specs, path references and governed paths), as-built numbering (`cli/scanners/as-built.mjs`), unanswered clarifications (`cli/validators/decision-records.mjs`), and the spec-artifact tests in `cli/commands/guard.mjs`, `cli/scanners/document-lifecycle.mjs` and `cli/validators/metrics-consistency.mjs`. Messages name the full path of a spec folder, never a path rebuilt from `specs/`.
- **FR-005**: SPK012 compares numbers within one root. A collision message names both full paths.
- **FR-006**: `generate --spec` writes to `specs/` as it does today. `specKit.newSpecRoot` (a folder path) changes that target; it must be one of the expanded roots, or SPK017 reports it and `generate --spec` refuses to write.
- **FR-007**: SPK017 (Spec-Kit, warn, disposition `act`): `specKit.specRoots` or `specKit.newSpecRoot` is invalid, or the patterns match more than 200 folders (only the first 200 in sorted order are read). SPK018 (Spec-Kit, info): a valid pattern matches no folder. Neither gates.
- **FR-008**: The config schema, `docs/configuration.md`, `docs-canonical/ARCHITECTURE.md` and the CHANGELOG describe the key, the default and which code places moved. The extension's skills and hooks name no root folder of their own.

## Success Criteria

- **SC-001**: The full suite passes by exit code.
- **SC-002**: A hermetic A/B against v0.51.0 on DocGuard and the local projects: no finding, verdict or exit code changes.
- **SC-003**: The two-area fixture from issue 728, run at the repository root, reads both areas in Spec-Kit, Spec-Registry and Traceability.

## Verification Notes

- **SC-001**: The full suite passed by exit code on 2026-12-02: 6062 tests, 6061 passed, 0 failed, 1 skipped. `tests/spec-roots.test.mjs` has 10 tests; of the first 7, 5 failed on the base code (the other two are the 0.51.0 control and the default rules); the 3 added after review cover SPK018's info severity and unchanged exit, a `*` level over the walk cap, and more than 200 roots.
- **SC-002**: A hermetic A/B against v0.51.0 over DocGuard and 26 local projects (one has both `.specify/specs` and `specs`): no exit code or outcome changed. The only finding changes are spec 110's SPR012 (1, 6 and 20 on three projects), which is already on main; nothing comes from this spec. Re-run on cbcb442 after the review fixes, with the same result.
- **SC-003**: recorded by `tests/spec-roots.test.mjs`.
