# Tasks: Declarations from C and C++ (Native Declarations)

**Spec**: `specs/118-native-declarations/spec.md`
**Plan**: `specs/118-native-declarations/plan.md`

## Phase 1: Tests

- [ ] T001 `tests/native-declarations.test.mjs`: the reporter's case, controls, tier off, the evidence adapter, `unanalyzed`; they fail before the change.
- [ ] T002 `tests/fixtures/native-declarations/corpus.json`: at least 30 labeled REF003 findings and clean controls (FR-007).

## Phase 2: Implementation

- [ ] T003 FR-001: `ts-names.mjs` and the child request mode.
- [ ] T004 FR-002, FR-003: REF003 in Reference-Existence.
- [ ] T005 FR-004: the `native-initializer` adapter, manifest, schema.
- [ ] T006 FR-006: `unanalyzed` follows the tier.

## Phase 3: Verification

- [ ] T007 CI oracle job runs the new test; docs, CHANGELOG, findings reference.
- [ ] T008 Full suite, guard, A/B with the tier off and on.
