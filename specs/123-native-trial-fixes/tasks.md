# Tasks: Native Trial Fixes (Issue 740 Trial Report)

**Spec**: `specs/123-native-trial-fixes/spec.md`
**Plan**: `specs/123-native-trial-fixes/plan.md`

## Phase 1: Tests

- [x] T001 `tests/native-trial-fixes.test.mjs`: one test per user story, with the controls; each fails on main.

## Phase 2: Implementation

- [x] T002 FR-001: one-word members of declared types in `nativeRefs`.
- [x] T003 FR-002: shared system-variable list; ENV003 and `diffEnvVars` skip system variables on the code side.

## Phase 3: Verification

- [x] T004 FR-003: CHANGELOG, findings reference.
- [x] T005 Full suite, DocGuard's guard, budget, hermetic A/B.
- [x] T006 Scrub check, pull request, CI.
