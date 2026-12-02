# Tasks: Agent Approvals

**Spec**: `specs/111-agent-approvals/spec.md`
**Plan**: `specs/111-agent-approvals/plan.md`

## Phase 1: Tests

- [x] T001 `tests/agent-approvals.test.mjs`: one test per user story and acceptance scenario; record which fail on the base code.

## Phase 2: Implementation

- [x] T002 FR-001: `approvedBy` in the registry and its validation.
- [x] T003 FR-002: the `specs.approvers` policy.
- [x] T004 FR-003: the flags on approve, complete, complete --stale and reanchor; SPC009.
- [x] T005 FR-004: `approvers` in the two plans.
- [x] T006 FR-005: SPR013.

## Phase 3: Verification

- [x] T007 FR-006, FR-007: schemas, docs, glossary, extension command, CHANGELOG.
- [ ] T008 Full suite, hermetic A/B, release-gate rehearsal.
- [ ] T009 Scrub check, pull request, CI.
