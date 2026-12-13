# Implementation Plan: Declarations from C and C++ (Native Declarations)

**Spec**: [spec.md](spec.md) (`docguard.native-declarations`)

## Summary

Read C and C++ names through the opt-in tree-sitter tier, report a documented symbol that does not exist (REF003), and read a constant's initializer as evidence (`native-initializer`).

## Technical Context

Node.js ESM CLI, no new dependency. The tier (spec 070 FR-009) verifies pinned artifacts and parses in one child process with no environment. This change adds a second request mode to that child; the anchor declaration reader (`ts-decls.mjs`) is not changed.

## Project Structure

New: `cli/scanners/ts-names.mjs` (pure: names, uses and initializers from a parsed tree), `cli/scanners/native-names.mjs` (prepares the tier and batches the files), `tests/native-declarations.test.mjs`, `tests/fixtures/native-declarations/corpus.json`. Changed: `cli/scanners/ts-anchors-child.mjs` (request mode), `cli/validators/reference-existence.mjs` (REF003), `cli/evidence/manifest.mjs`, `cli/evidence/adapters.mjs`, `schemas/docguard-evidence.schema.json`, `cli/commands/guard.mjs` (`computeUnanalyzed`), `cli/findings.mjs`, `.github/workflows/ci.yml` (the oracle job runs the new test), docs.

## Design choices

1. **REF003 lives in Reference-Existence.** It reads the same documents and the same identifier walk as REF001; REF003 is the other half of the same question (absent now, and never present).
2. **Parse trees replace raw words only for files the tier parsed.** Every other code file still counts by whole-word match, so a mixed-language project or an unread language can only make a symbol exist.
3. **`structure` stays false for C and C++ in the registry.** Coverage depends on the project's config, so `computeUnanalyzed` asks the tier.
4. **The corpus is separate from `benchmarks/baseline.json`.** The benchmark runner has no tree-sitter artifacts, so REF003 would never fire there.
