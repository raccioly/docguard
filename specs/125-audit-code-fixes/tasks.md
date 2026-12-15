# Tasks: Code Fixes From the 0.54 Audit

**Spec**: `specs/125-audit-code-fixes/spec.md`
**Plan**: `specs/125-audit-code-fixes/plan.md`

## Phase 1: Tests

- [x] T001 `tests/audit-code-fixes.test.mjs`: one failing test per FR (FR-001 to FR-011), and the FR-003 update in `tests/trust-and-safety-fixes.test.mjs`. Each fails on main.

## Phase 2: Implementation

- [x] T002 FR-001: the anchor cache exemption.
- [x] T003 FR-002, FR-003: the profile enum and the threshold exit code.
- [x] T004 FR-004 to FR-007: extension scripts, CI templates, pre-commit hooks, `action.yml`.
- [x] T005 FR-008 to FR-010: the AGENTS.md template, spelling, command and skill files.
- [x] T006 FR-011: `docs/schemas/`.
- [x] T007 CHANGELOG under `[Unreleased]`, with the exit code and CI changes first.

## Phase 3: Verification

- [x] T008 Full suite, guard, budget, hermetic A/B; fill in the Verification Notes; close the spec.
