# Tasks: Macros the C and C++ Reader Ignores

**Spec**: `specs/124-ignore-macros/spec.md`
**Plan**: `specs/124-ignore-macros/plan.md`

## Phase 1: Tests

- [x] T001 `tests/ignore-macros.test.mjs`: the three reporter snippets with and without the key; exact positions; each reader; other languages unchanged; configuration errors; the `partial` note. Each fails on main.

## Phase 2: Implementation

- [x] T002 FR-001: validation, `ConfigError` with the usual exit code 1, schema.
- [x] T003 FR-002: `blankMacros` in `cli/scanners/ts-macros.mjs`.
- [x] T004 FR-003, FR-004: `prepareTreeSitter`, `treeSitterBatch`, `prepareNativeReader`, anchor cache identity.

## Phase 3: Verification

- [x] T005 FR-005: docs, findings reference, CHANGELOG; the anchor-oracle CI job runs the new test.
- [x] T006 Full suite, DocGuard's guard, budget, hermetic A/B.
- [x] T007 Scrub check, pull request, CI.
