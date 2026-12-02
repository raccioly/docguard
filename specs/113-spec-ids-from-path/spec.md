# Feature Specification: Spec IDs from the Folder

**Feature Branch**: `feat/113-spec-ids-from-path`

**Created**: 2026-12-02

**Status**: Active

**Spec ID**: `docguard.spec-ids-from-path`

**Lineage**: Issue 729 (field use of 0.51.0), routed by the maintainer on 2026-12-02. Builds on spec 112 (`docguard.spec-roots`): the folders an ID is derived from are the spec roots.

**Input**: "Adopting the registry on a repository with existing specs means editing every `spec.md` to add a `**Spec ID**` line, and a mass edit of old files is not allowed."

## Problem

1. Every spec needs a `**Spec ID**` line, or the registry reports SPR002 and the spec has no identity for `@implements` and `@req`.
2. A repository with many existing specs cannot adopt the registry without editing every spec.

## User Scenarios & Testing

### User Story 1 - An ID from the folder (Priority: P1)

**Independent Test**: `"specRegistry": { "idFrom": "path", "idPrefix": "billing." }` and `specs/001-export/spec.md` with no `**Spec ID**` line: `specs --write` records `billing.001-export`, no SPR002, and `@implements billing.001-export#FR-001` links to it.

### User Story 2 - Several roots (Priority: P1)

**Independent Test**: `specKit.specRoots: ["docs/features/*/specs"]` with `idFrom: "path"` and `idPrefix: "synth."`: `docs/features/billing/specs/001-export` gets `synth.billing.001-export` and `docs/features/search/specs/001-index` gets `synth.search.001-index`. The folder each `*` matched becomes one segment, so two areas that both start at `001` never collide.

### User Story 3 - Declared IDs win, recorded IDs stay (Priority: P1)

**Independent Test**: a spec with a `**Spec ID**` line keeps it. A derived ID, once recorded, stays the same after `idPrefix` changes. Renaming the folder is a visible change, as it is today: the old ID is retired and a new one is recorded.

### User Story 4 - A collision blocks (Priority: P1)

**Independent Test**: two specs whose derived IDs are equal (for example `001+export` and `001-export` under one root): SPR002 for the second, naming both paths, and `specs --write` refuses to record either.

### User Story 5 - Nothing changes without the key (Priority: P1)

**Independent Test**: without `specRegistry.idFrom`, a spec with no `**Spec ID**` line is SPR002 as before, and the hermetic A/B against v0.51.0 shows no change. An invalid `idFrom` or `idPrefix` is SPR014 at `.docguard.json`.

## Requirements

### Functional Requirements

- **FR-001**: `specRegistry.idFrom` is `"declared"` (the default: only a `**Spec ID**` line or a `docguard:spec-id` comment) or `"path"`. `specRegistry.idPrefix` is optional text prepended to a derived ID.
- **FR-002**: With `idFrom: "path"`, a spec with no declared ID gets `<idPrefix><segments>.<folder>`, lowercased. `<segments>` are the folder names the `*` segments of its spec root's pattern matched, joined by dots, and are absent for a root without `*`. Characters outside letters, digits, `.`, `_` and `-` become `-`. The result must match the Spec ID rule (3-128 characters), or the spec gets SPR002 with the derived value.
- **FR-003**: A declared ID always wins over a derived one.
- **FR-004**: The registry records a derived ID with `idSource: "path"` on the spec entry. While the spec's path is unchanged, the recorded ID is kept even if `idPrefix` or the roots change later. A spec with a declared ID has no `idSource` field, so existing registries are byte-identical.
- **FR-005**: Two specs with the same ID, declared or derived, are SPR002 (error, blocking) for the second, naming both paths.
- **FR-006**: `specs --check` lists each derived ID with its path (text) and carries `derivedIds` (JSON).
- **FR-007**: Every reader of a spec's ID uses one resolver, `cli/scanners/spec-ids.mjs`: the registry projection and drift checks, requirement documents, the spec-first gate and `retire`.
- **FR-009**: SPR014 (Spec-Registry, warn, disposition `act`): `specRegistry.idFrom` or `specRegistry.idPrefix` is invalid; only declared IDs count until it is fixed. It never gates.
- **FR-008**: The config and registry schemas, `docs/configuration.md`, `docs-canonical/DATA-MODEL.md` and the CHANGELOG describe the keys and the field.

## Success Criteria

- **SC-001**: The full suite passes by exit code.
- **SC-002**: A hermetic A/B against v0.51.0 on DocGuard and the local projects: no finding, verdict or exit code changes.

## Verification Notes

- **SC-001**: The full suite passed by exit code on 2026-12-02: 6070 tests, 6069 passed, 0 failed, 1 skipped. `tests/spec-ids-from-path.test.mjs` has 6 tests; 5 failed on the base code (the sixth is the 0.51.0 control).
- **SC-002**: A hermetic A/B against v0.51.0 over DocGuard and 26 local projects: no exit code or outcome changed. The only finding changes are spec 110's SPR012 (1, 6 and 20 on three projects), which is already on main; nothing comes from this spec, and no registry changed.
