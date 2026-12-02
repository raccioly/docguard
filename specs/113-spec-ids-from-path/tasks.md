# Tasks: Spec IDs from the Folder

**Spec**: `specs/113-spec-ids-from-path/spec.md`
**Plan**: `specs/113-spec-ids-from-path/plan.md`

## Phase 1: Tests

- [x] T001 `tests/spec-ids-from-path.test.mjs`: one test per user story.

## Phase 2: Implementation

- [x] T002 FR-001, FR-009: the rule and SPR014.
- [x] T003 FR-002: the derived ID, with the root's `*` folders.
- [x] T004 FR-003, FR-004, FR-007: one resolver for every reader.
- [x] T005 FR-005, FR-006: collisions and the `specs --check` list.

## Phase 3: Verification

- [x] T006 FR-008: schemas, docs, CHANGELOG.
- [ ] T007 Full suite, hermetic A/B against v0.51.0.
- [ ] T008 Scrub check, pull request, CI.
