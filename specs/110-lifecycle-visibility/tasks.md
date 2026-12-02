# Tasks: Lifecycle Visibility and the Warning Gate

**Spec**: `specs/110-lifecycle-visibility/spec.md`
**Plan**: `specs/110-lifecycle-visibility/plan.md`

## Phase 1: Tests

- [x] T001 `tests/lifecycle-visibility.test.mjs`: one test per user story; record which fail on the base code.

## Phase 2: Implementation

- [x] T002 FR-001: SPR012.
- [x] T003 FR-002: the `specs --check` summary.
- [x] T004 FR-003, FR-004: the two `--all --plan` commands.
- [x] T005 FR-005: the `ci` closing line and the CI recipe.
- [x] T006 FR-006: `blockedBy` and the schemas.
- [x] T007 FR-007: `init --with ci`.

## Phase 3: Verification

- [x] T008 FR-008: CHANGELOG and docs.
- [ ] T009 Full suite, hermetic A/B against v0.51.0, release-gate rehearsal.
- [ ] T010 Scrub check, pull request, CI.
