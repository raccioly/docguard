# Tasks: Pending Changes, Comment Evidence and Backup Growth (Issue 769)

**Spec**: `specs/128-pending-change-and-backup-fixes/spec.md`
**Plan**: `specs/128-pending-change-and-backup-fixes/plan.md`

## Phase 1: Tests

- [ ] T001 `tests/pending-change-and-backup-fixes.test.mjs`: one group per user story, with the controls; each behavior test fails on main.

## Phase 2: Implementation

- [ ] T002 FR-001, FR-002: recoverable content gets no timestamped copy; the Spec Kit scanner uses the shared write.
- [ ] T003 FR-003, FR-004: Diff-Suspicion in the `--changed-only` set; the pending range.
- [ ] T004 FR-005: comment text is not removed code.

## Phase 3: Verification

- [ ] T005 FR-006: CHANGELOG, guides, `explain`, findings reference.
- [ ] T006 Full suite, DocGuard's guard, budget, hermetic A/B (full guard, and the pending pass).
- [ ] T007 Scrub check, pull request, CI.
