# Tasks: Configurable Spec Roots

**Spec**: `specs/112-spec-roots/spec.md`
**Plan**: `specs/112-spec-roots/plan.md`

## Phase 1: Tests

- [x] T001 `tests/spec-roots.test.mjs`: the two-area fixture, the default rules, SPK012 per root, the gate, the invalid key.

## Phase 2: Implementation

- [x] T002 FR-001 to FR-003: `cli/shared-spec-roots.mjs`.
- [x] T003 FR-004: every consumer.
- [x] T004 FR-005: SPK012 per root.
- [x] T005 FR-006: `generate --spec` target.
- [x] T006 FR-007: SPK017 and SPK018.

## Phase 3: Verification

- [x] T007 FR-008: schema, docs, CHANGELOG.
- [x] T008 Full suite, hermetic A/B against v0.51.0.
- [ ] T009 Scrub check, pull request, CI.
