# Feature Specification: Product-Code Secrets Fail by Default

**Feature Branch**: `feat/116-three-decisions`

**Created**: 2026-12-09

**Status**: Active

**Spec ID**: `docguard.product-secrets-fail`

**Lineage**: The maintainer's decision of 2026-12-09, applying his rule of 2026-11-12 (strict is the default, opt-out not opt-in). Amends `docguard.field-report-fixes#FR-001` (spec 106), which left product secrets as warnings under strict when `security` was not turned on, and `docguard.strict-by-default#FR-008` (spec 097) for SEC001 to SEC006.

**Input**: "A secret found in product code must fail by default, with an explicit opt-out in config."

## Problem

Under the default strict enforcement, a possible secret in product code (SEC001 to SEC006) was a warning unless the project turned `security` on. A project that never set that switch shipped with a hardcoded credential and a passing gate. The strict default exists so that a check fails unless the project opts out; for secrets it was the reverse.

## User Scenarios & Testing

### User Story 1 - A product secret fails (Priority: P1)

**Independent Test**: a project made by `init`, with no `enforcement` key and `security` not turned on, and `export const password = "…"` in `src/config.js`: `guard` exits 1, the finding's `effectiveSeverity` is `error` and its `enforcement.source` is `strict-product-secret`, and `blockedBy` includes `errors`.

### User Story 2 - An explicit opt-out (Priority: P1)

**Independent Test**: the same project with `"enforcement": { "mode": "strict", "productSecrets": "warn" }`: the secret is a warning, `strict.demotedProductSecrets` counts it, and the text output says why and how to make it fail again.

### User Story 3 - Test paths and explicit switches keep their rules (Priority: P1)

**Independent Test**: a secret in `tests/config.test.js` stays a warning. A project that turned `security` on keeps its errors as intrinsic errors, as in spec 106. An invalid `productSecrets` value is refused with a message.

## Requirements

### Functional Requirements

- **FR-001**: Under strict, an SEC001 to SEC006 finding with intrinsic severity `error`, not in a test path, in a project that did not turn `security` on, resolves to `error` (`enforcement.source: strict-product-secret`).
- **FR-002**: `"enforcement": { "mode": "strict", "productSecrets": "warn" }` is the explicit opt-out: such a finding resolves to `warn` (`strict-demoted`), is counted in `strict.demotedProductSecrets`, and the text output names the key and the way back. `productSecrets` takes `fail` (the default) or `warn`; any other value is refused.
- **FR-003**: Unchanged: a finding in a test path stays a warning; a project that turned `security` on keeps its intrinsic errors; `findingSeverity` for one code sets its level exactly; `standard` is unchanged.
- **FR-005**: Before a product secret can fail a build, the false-positive shapes the A/B found are not product failures: every SEC001 to SEC006 finding carries `context` (SEC005 and SEC006 had none, so a test file counted as product); a file named `name-test.js` or `name_test.mjs` is a test path; a provider key whose body is one repeated character (`sk_live_aaaa…`) is a placeholder; and a keyword inside a string literal (message text) is a low-confidence warning.
- **FR-004**: The config schema, `docs/configuration.md`, `docs/upgrading-to-strict.md`, `docs-canonical/SECURITY.md` and the CHANGELOG (with an `Exit codes:` line) describe the change.

## Success Criteria

- **SC-001**: The full suite passes by exit code.
- **SC-002**: A hermetic A/B against v0.52.0 on DocGuard and the local projects: every exit code change is a product-code secret that now fails, and each one is reviewed by shape; nothing else changes.

## Verification Notes

- **SC-001**: The full suite passes by exit code on the final commit (recorded in the pull request).
- **SC-002**: A hermetic A/B against v0.52.0 over DocGuard and 32 local projects. The first run found four false-positive shapes among nine product-classed secrets (SEC006 with no `context` in test files, a `-test.mjs` file, a repeated-character placeholder key in a docstring, a password keyword inside a message string); FR-005 fixes them. After the fix, one project changes its exit code (4 to 1), for three hardcoded demo passwords in product code (a demo login page and a seed script), which are true positives. DocGuard's own run improves (1 to 2): a repeated-character placeholder key is no longer an error. No other exit code or outcome changes.
