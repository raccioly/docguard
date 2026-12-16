# Feature Specification: Phase 2 Fast Core, Registry Consolidation & Slimmer Package

**Spec ID**: `docguard.fast-core-and-architecture`
**Status**: Active
**Created**: 2026-12-14

## Overview

Eliminate redundant filesystem walks, repeated git subprocesses, uncached glob compilation, repeated `@babel/parser` parses, eager CLI module graphs, duplicated validator registries, monolithic lexer structure, and bloated documentation payloads in the published npm package while preserving byte-for-byte validator outputs and exit codes.

## User Scenarios & Testing

### User Story 1 — Per-run RunContext Caching & Single-Pass Guard (Priority: P1)
As a developer running `docguard guard`, shared git status/tracked-file queries, recursive directory reads, ignore filters, spec registry projections, and Babel AST parses execute once per run and release cleanly when the run ends.

### User Story 2 — Fast Freshness & Scoped Generated-Staleness (Priority: P1)
As a maintainer on repositories with dozens of tracked documents, `freshness` batches document git date lookups into one `git log` call and `generatedStaleness` builds only requested diagram sections (`module-graph`, `entity-diagram`) instead of running the full deep scanner suite.

### User Story 3 — Unified Validator Registry & Lazy CLI Dispatch (Priority: P1)
As a contributor and CLI user, all validator metadata lives in one canonical registry and CLI startup imports only the command module being executed (`--version` and `--help` load nothing extra).

### User Story 4 — Modular Pattern Lexer & Slim npm Tarball (Priority: P2)
As a maintainer and package consumer, `cli/scanners/pattern-lexer.mjs` is split into cohesive `cli/scanners/lexer/` modules while preserving all exports and anchor contracts, and the npm tarball omits `docs/` and `CHANGELOG.md` using `package.json` `releaseDate` for update-age awareness.

## Functional Requirements

- **FR-001 (`RunContext`)**: Provide stack-scoped `cli/run-context.mjs` (`openRunContext`, `currentRunContext`, `closeRunContext`, `cachedInRun`) wrapping `runGuardInternal()` with `try/finally` cleanup so zero state leaks between calls.
- **FR-002 (Hot-Path Caching)**: Cache compiled globs (`globToRegex`, `buildIgnoreFilter`, `compileGlob`, `globMatch`), hoisted 3+-star linear glob tokens, `walkFiles` directory reads, immutable/frozen cached arrays (`loadDocguardIgnoreEntries`, `listTrackedFiles`), `gitMetadataStatus`, `isGitRepo`, `isShallowRepository`, `projectSpecRegistry` (`!draftPath`), and LRU/byte-bounded `parseJsTs` ASTs under the active `RunContext`.
- **FR-003 (Validator Fast Paths)**: Batch per-doc git date lookups in `cli/validators/freshness.mjs` via `batchLastGitDates()`, paginate `getCodeHistory()` so large histories never hit `ENOBUFS`, and pass `onlySections` from `cli/validators/generated-staleness.mjs` to `cli/scanners/memory-plan.mjs` (whose cache identity hashes `cli/scanners/` recursively) so diagram-only runs skip unrelated deep scans.
- **FR-004 (Single Validator Registry)**: Consolidate validator metadata across `cli/validator-registry.mjs`, `cli/config.mjs`, `cli/commands/guard.mjs`, and `cli/validator-coverage.mjs` without altering validator keys, display names, default enablement, or `--changed-only` scope.
- **FR-005 (Lazy CLI Commands)**: Replace eager command module imports in `cli/docguard.mjs` with lazy `loadCommand()` dynamic imports so `--version`, `-v`, `--help`, `-h`, and `<cmd> --help` load minimal modules.
- **FR-006 (Modular Lexer)**: Decompose `cli/scanners/pattern-lexer.mjs` into `cli/scanners/lexer/{core,literals,floor,outline}.mjs` with `pattern-lexer.mjs` re-exporting all existing public exports, keeping `EXTRACTOR_MODULES` in `cli/scanners/anchors.mjs` synchronized with every transitive module, and preserving requirement anchors.
- **FR-007 (Slim npm Tarball)**: Add `releaseDate` to `package.json`, update `.github/workflows/scheduled-release.yml` to write UTC `releaseDate` alongside `version`, exclude `docs/` and `CHANGELOG.md` from `package.json` `files`, fall back from `CHANGELOG.md` to `package.json` `releaseDate` in `cli/release-age.mjs`, and rewrite relative `](docs/...)` links in `README.md` to GitHub URLs.

## Success Criteria

- **SC-001**: Guard execution wall time on this repository improves substantially from the 12,009 ms baseline with identical error/warning counts and outcomes.
- **SC-002**: `node cli/docguard.mjs --version` avoids importing command handlers and completes rapidly.
- **SC-003**: `npm pack --dry-run` unpacked size dropped below 5.0 MB (down from 6.02 MB) when this spec was completed, while `tests/update-awareness.test.mjs`, `tests/release-readiness.test.mjs`, and `tests/adoption-workflow.test.mjs` pass. This is a point-in-time figure. The package has since grown to about 5.006 MB, and the package budget in `budgets.json` now limits further growth.
- **SC-004**: Full `npm test`, `npm run fuzz`, and `docguard guard` pass after all changes (verified by CI / full-suite run, not unit `@req` tags).

## Verification Notes

- Measured baseline before Phase 2: `runGuardInternal` = 12,009 ms (`generatedStaleness`: 2,682 ms); `npm pack --dry-run` = 1,852,164 bytes tarball / 6,022,864 bytes unpacked / 373 files.
- Measured after Phase 2 implementation:
  - `runGuardInternal` = 7,838 ms (35% faster overall; `generatedStaleness`: 323 ms, 8.3x faster).
  - `node cli/docguard.mjs --version` = 30–35 ms across 5 runs.
  - `npm pack --dry-run` = 1,453,888 bytes tarball / 4,899,328 bytes unpacked / 351 files (`docsFiles: 0`, `CHANGELOG.md` omitted).
