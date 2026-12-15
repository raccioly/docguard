# Implementation Plan: Macros the C and C++ Reader Ignores

**Spec**: [spec.md](spec.md) (`docguard.ignore-macros`)

## Summary

A configuration key, `anchors.treeSitter.ignoreMacros`, lists macro names that DocGuard replaces with spaces in C and C++ source before the tree-sitter tier parses it. Locations stay exact, and every reader that parses goes through the same function.

## Technical Context

Node.js ESM CLI, no new dependency. The pattern lexer for C and C++ (`cli/scanners/lexer/core.mjs`, `lex(content, 'cpp')`) already reads comments, literals, raw strings and preprocessor lines as single tokens, so it finds the identifier tokens to replace. The tests that parse need the vetted artifacts (`tools/anchor-oracle`); the anchor-oracle CI job runs them. Validation and the replacement are tested without a parser too.

## Project Structure

New: `cli/scanners/ts-macros.mjs` (replacement), `cli/shared-ignore-macros.mjs` (validation), `tests/ignore-macros.test.mjs`. Changed: `cli/config.mjs` (validation in `loadConfig`), `cli/scanners/ts-anchors.mjs` (`prepareTreeSitter` carries the list, `treeSitterBatch` replaces), `cli/scanners/native-names.mjs` (passes the key on), `cli/scanners/anchors.mjs` (cache identity), `schemas/docguard-config.schema.json`, `cli/findings.mjs` (REF003 help), `docs/configuration.md`, `docs/reference/findings.md`, `.github/workflows/ci.yml` (the anchor-oracle job runs the new test), CHANGELOG.

## Changes

| FR | Change |
|---|---|
| FR-001 | `ignoreMacrosProblem(value)` in `cli/shared-ignore-macros.mjs` (no imports, so `loadConfig` does not load a lexer); `loadConfig` throws, and its existing `catch` reports it like every other configuration error (`ConfigError`, exit code 1). Schema: `ignoreMacros` with the same pattern and limits. |
| FR-002 | `blankMacros(content, lang, names)`: for `c` and `cpp` only, each `id` token in `names` becomes spaces; anything else, or a lexer that cannot read the file, returns the text unchanged. |
| FR-003 | `prepareTreeSitter` adds `ignoreMacros` (a sorted, de-duplicated list) to the prepared tier; `treeSitterBatch` applies `blankMacros` to each request. `prepareNativeReader` passes the key in the configuration it builds. |
| FR-004 | `computeLinks` adds `|macros:<hash>` to the cache identity when the list is not empty. |
| FR-005 | Docs, `npm run docs:reference`, CHANGELOG `[Unreleased]`. |

## Audit (the class, not the case)

- **Every caller of the parser.** `treeSitterBatch` has three callers: `computeLinks` (anchors), `readNativeNames` (REF003) and `nativeInitializer` (evidence), the last two through `nativeBatch`. Replacing inside `treeSitterBatch` covers all three, and a test checks each one.
- **Every configuration the tier is prepared from.** `prepareTreeSitter` reads the project configuration. `prepareNativeReader` builds a new one with only `artifacts`; it now passes `ignoreMacros` too.
- **Every cache over parse results.** The anchor cache is keyed on file content and an identity string; the list joins the identity. The REF003 names and the adapter values are not cached.
- **Exit codes of configuration errors.** Every configuration error exits 1 through the same `catch`, and this key does too. Exit code 2 means "warnings only" for `guard`.

## Decisions

See the spec. The plan adds one: the replacement reuses the pattern lexer instead of a new scanner, so comments, literals and preprocessor lines are recognized the way the rest of DocGuard recognizes them.
