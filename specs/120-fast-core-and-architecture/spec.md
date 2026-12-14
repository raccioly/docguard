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
- **FR-002 (Hot-Path Caching)**: Cache compiled globs (`globToRegex`, `buildIgnoreFilter`, `globMatch`), hoisted 3+-star linear glob tokens, `walkFiles` directory reads, `loadDocguardIgnoreEntries`, `gitMetadataStatus`, `isGitRepo`, `isShallowRepository`, successful `listTrackedFiles`, `projectSpecRegistry` (`!draftPath`), and `parseJsTs` ASTs (capped, non-mutated) under the active `RunContext`.
- **FR-003 (Validator Fast Paths)**: Batch per-doc git date lookups in `cli/validators/freshness.mjs` via `batchLastGitDates()`, and pass `onlySections` from `cli/validators/generated-staleness.mjs` to `cli/scanners/memory-plan.mjs` so diagram-only runs skip unrelated deep scans.
- **FR-004 (Single Validator Registry)**: Consolidate validator metadata across `cli/validator-registry.mjs`, `cli/config.mjs`, `cli/commands/guard.mjs`, and `cli/validator-coverage.mjs` without altering validator keys, display names, default enablement, or `--changed-only` scope.
- **FR-005 (Lazy CLI Commands)**: Replace eager command module imports in `cli/docguard.mjs` with lazy `loadCommand()` dynamic imports so `--version`, `-v`, `--help`, `-h`, and `<cmd> --help` load minimal modules.
- **FR-006 (Modular Lexer)**: Decompose `cli/scanners/pattern-lexer.mjs` into `cli/scanners/lexer/{core,literals,floor,outline}.mjs` with `pattern-lexer.mjs` re-exporting all existing public exports and preserving requirement anchors.
- **FR-007 (Slim npm Tarball)**: Add `releaseDate` to `package.json`, exclude `docs/` and `CHANGELOG.md` from `package.json` `files`, fall back from `CHANGELOG.md` to `package.json` `releaseDate` in `cli/release-age.mjs`, and rewrite relative `](docs/...)` links in `README.md` to GitHub URLs.

## Success Criteria

- **SC-001**: Guard execution wall time on this repository improves substantially from the 12,009 ms baseline with identical error/warning counts and outcomes.
- **SC-002**: `node cli/docguard.mjs --version` avoids importing command handlers and completes rapidly.
- **SC-003**: `npm pack --dry-run` unpacked size drops below 5.0 MB (down from 6.02 MB) while `tests/update-awareness.test.mjs`, `tests/release-readiness.test.mjs`, and `tests/adoption-workflow.test.mjs` pass.
- **SC-004**: Full `npm test`, `npm run fuzz`, and `docguard guard` (0 errors, 0 `ANC*`, 0 `SPR011`, 0 `CSY*`) pass after all changes.

## Verification Notes

- Measured baseline before Phase 2: `runGuardInternal` = 12,009 ms (`generatedStaleness`: 2,682 ms); `npm pack --dry-run` = 1,852,164 bytes tarball / 6,022,864 bytes unpacked / 373 files.
- Measured after Phase 2 implementation:
  - `runGuardInternal` = 7,838 ms (35% faster overall; `generatedStaleness`: 323 ms, 8.3x faster).
  - `node cli/docguard.mjs --version` = 30–35 ms across 5 runs.
  - `npm pack --dry-run` = 1,453,888 bytes tarball / 4,899,328 bytes unpacked / 351 files (`docsFiles: 0`, `CHANGELOG.md` omitted).

<!-- docguard:implementation-outcomes:start -->
## Implementation Outcomes

- `a2e934520b72c94139486120f19d3b03404477b0` — Verified against tests, parser fuzzing, benchmarks, and guard on PR #746 Evidence: `cli/docguard.mjs`, `cli/run-context.mjs`, `cli/scanners/lexer/core.mjs`, `cli/scanners/lexer/floor.mjs`, `cli/scanners/lexer/literals.mjs`, `cli/scanners/lexer/outline.mjs`, `cli/validator-registry.mjs`, `docs-canonical/ARCHITECTURE.md`, `tests/fast-core-and-architecture.test.mjs`. Accepted deviations: none. Successor: none. Recorded by: agent (, g). Blobs: `cli/docguard.mjs`=`79db326cc57cab6369d6c44f3fd10f17b43169ba`, `cli/run-context.mjs`=`a1d5d419e017817af43bab432f300dca18afb5f4`, `cli/scanners/lexer/core.mjs`=`7e0a420280f52b5ccb685f43e7e90343b6894e5e`, `cli/scanners/lexer/floor.mjs`=`6c4b9f1104db21591d49777fa37c036cfd91c44d`, `cli/scanners/lexer/literals.mjs`=`6c9333b793c10a32229925499f38cbbc8b86410a`, `cli/scanners/lexer/outline.mjs`=`304c81e9dc1d22ec0dff77e7758ecdd395efec25`, `cli/validator-registry.mjs`=`fe78e0d1095752095d016b06b7aa224f494af9b0`, `docs-canonical/ARCHITECTURE.md`=`e4d2b3f07571e7205a62de475745c5eb473ed7f8`, `tests/fast-core-and-architecture.test.mjs`=`5366142e28b7b867161d0c9108781d5f7ec9b49c`.
<!-- docguard:implementation-outcomes:end -->
