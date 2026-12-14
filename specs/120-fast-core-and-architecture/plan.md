# Implementation Plan: Phase 2 Fast Core, Registry Consolidation & Slimmer Package

**Spec**: `specs/120-fast-core-and-architecture/spec.md`

## Summary

Introduce stack-scoped per-run caching (`RunContext`), bounded glob compilation caches, single-query freshness history, diagram-scoped `generated-staleness` scans, a unified validator registry, lazy CLI command imports, modular `lexer/` decomposition, and a slim npm distribution footprint.

## Technical Context

- **Language / Runtime**: JavaScript (ES modules), Node.js 18+ (`import.meta.dirname` forbidden; use `fileURLToPath`).
- **Runtime Dependencies**: `@babel/parser` (exact-pinned, optional load); Node.js built-ins only otherwise.
- **Testing**: `node:test`, `npm run fuzz`, `docguard guard`.
- **Constraints**: Zero behavior drift on validator verdicts, finding codes, exit codes, or `plan.cache.json`; preserve every existing anchor lock key and public export.

## Project Structure

- `cli/run-context.mjs`: Stack-based synchronous per-run cache lifecycle.
- `cli/validator-registry.mjs`: Single source of truth for validator metadata (`key`, `name`, `defaultEnabled`, `volatile`, `lite`, `prerequisiteRole`, `postLoop`).
- `cli/scanners/lexer/{core,literals,floor,outline}.mjs`: Split lexer/outliner modules re-exported via `cli/scanners/pattern-lexer.mjs`.
- `cli/{config,docguard,release-age,shared-git,shared-ignore,validator-coverage}.mjs`, `cli/commands/guard.mjs`, `cli/validators/{freshness,generated-staleness}.mjs`, `cli/scanners/{js-ast,memory-plan,spec-registry}.mjs`: Consumers wired to `RunContext`, unified registry, lazy dispatch, and tarball fallback.
- `tests/fast-core-and-architecture.test.mjs`: Regression tests covering `FR-001`..`FR-007`.
