# Implementation Plan: Native Trial Fixes (Issue 740 Trial Report)

**Spec**: [spec.md](spec.md) (`docguard.native-trial-fixes`)

## Summary

Two fixes from the reporter's trial of spec 118: REF003 checks a one-word member of a declared type, and the environment checks skip operating-system variables on the code side as they already do on the documentation side.

## Technical Context

Node.js ESM CLI, no new dependency, no configuration change. The REF003 tests that parse need the vetted tree-sitter artifacts (`tools/anchor-oracle`), which the anchor-oracle CI job installs; `tests/native-declarations.test.mjs` is already in that job. `nativeRefs()` is tested directly too, without a parser.

## Project Structure

New: `tests/native-trial-fixes.test.mjs`. Changed: `cli/validators/reference-existence.mjs`, `cli/shared-source.mjs`, `cli/validators/environment.mjs`, `cli/commands/diff.mjs`, `cli/findings.mjs`, `docs/reference/findings.md`, `tests/native-declarations.test.mjs` (the REF003 cases that parse, so the anchor-oracle CI job runs them), CHANGELOG.

## Changes

| FR | Change |
|---|---|
| FR-001 | `nativeRefs`: a qualified name with a non-empty scope skips `isCodeIdentifier`; the validator's declared-scope test is unchanged. |
| FR-002 | `SYSTEM_ENV_VARS` and `isSystemEnvVar` in `cli/shared-source.mjs`; ENV003 filters the code-side names; `diffEnvVars` filters its code-side set. |
| FR-003 | CHANGELOG `[Unreleased]` Fixed; ENV003 and REF003 help in `cli/findings.mjs`; `npm run docs:reference`. |

## Audit (the classes, not the cases)

- **Forms REF003 checks.** Three forms: call, qualified, `k` constant. The `k` constant is compound by its regex. Only the qualified form carries syntax that proves code and a scope the validator can test, so only it is relaxed. Bare one-word calls (`free()`, `init()`) are the external-name class behind the three false positives in spec 118's labeled set, so they keep the compound rule.
- **System-variable lists.** Two copies (environment, diff), both docs-side only. The runner-variable filter (`isRunnerEnvVar`) is the code-side precedent and sits inside `grepEnvUsage`. System variables are filtered at the comparison instead, so `generate` and the as-built scan, which describe reads rather than judge documentation, keep listing them.

## Decisions

1. **Item 1 of the trial (SDK macros) is not in this batch.** The reporter asks for a list of macros to ignore in the configuration, a new configuration key. Spec 118 decided "a parser only (no pattern guessing)", so stripping macros without configuration would reverse that decision. Both need the maintainer; the issue carries a plan comment.
2. **Filter system variables at the comparison, not in the scan.** Keeps the read inventory complete and changes only the judgment that was asymmetric.
