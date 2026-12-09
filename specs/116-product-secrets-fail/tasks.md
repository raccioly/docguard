# Tasks: Product-Code Secrets Fail by Default

**Spec**: `specs/116-product-secrets-fail/spec.md`
**Plan**: `specs/116-product-secrets-fail/plan.md`

## Phase 1: Tests

- [x] T001 `tests/product-secrets-fail.test.mjs`: fail, opt-out, test path, invalid value.

## Phase 2: Implementation

- [x] T002 FR-001: the rule in `resolveFindingEnforcement`.
- [x] T003 FR-002: `productSecrets` in `resolveEnforcement`, the context and the summary.

## Phase 3: Verification

- [x] T004 FR-004: schema, docs, CHANGELOG.
- [x] T007 FR-005: context on SEC005/SEC006, `-test` file names, repeated-character provider keys, keywords inside strings (found by the A/B).
- [x] T005 Full suite, hermetic A/B against v0.52.0 with every new failure reviewed.
- [ ] T006 Scrub check, pull request, CI.
