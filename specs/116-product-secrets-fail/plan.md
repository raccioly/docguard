# Implementation Plan: Product-Code Secrets Fail by Default

**Spec**: [spec.md](spec.md) (`docguard.product-secrets-fail`)

## Summary

Under strict, a product-code secret resolves to an error even when `security` is not turned on; `enforcement.productSecrets: "warn"` opts out.

## Technical Context

Node.js ESM CLI, no new dependency. Severity is resolved once per finding in `resolveFindingEnforcement` (`cli/shared.mjs`) from the strict context `strictFindingContext` builds (`cli/enforcement.mjs`).

## Project Structure

Changed: `cli/enforcement.mjs` (`PRODUCT_SECRET_CODE`, `resolveEnforcement` reads `productSecrets`, the context carries it, the summary line), `cli/shared.mjs` (the rule), the config schema and docs. Tests: `tests/product-secrets-fail.test.mjs` (new), `tests/field-report-fixes.test.mjs` (the spec 106 test that asserted the old default).

## Changes

| FR | Change |
|---|---|
| FR-001 | `resolveFindingEnforcement`: before the off-by-default demotion, a product-code SEC001 to SEC006 error resolves to `error`. |
| FR-002 | `resolveEnforcement` validates `productSecrets`; `strictFindingContext` carries it; `strictSummaryLines` names the opt-out. |
| FR-003 | The rule applies only when `security` is off by default, so a switched-on validator keeps `intrinsic`; test paths are excluded first. |
| FR-004 | Schema, docs, CHANGELOG. |

## Decisions

1. **The opt-out lives in `enforcement`.** It changes what strict does, so it sits beside `mode` and `asOf`. `validators.security: false` cannot be the opt-out: strict does not honor it (spec 097).
2. **No measured-precision gate.** Spec 106 held product secrets back until SEC001 had 30 labelled cases. The maintainer decided the default on policy grounds instead; the A/B reviews each new failure by shape.
