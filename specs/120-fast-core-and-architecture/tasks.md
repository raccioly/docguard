# Tasks: Phase 2 Fast Core, Registry Consolidation & Slimmer Package

**Spec**: `specs/120-fast-core-and-architecture/spec.md`
**Plan**: `specs/120-fast-core-and-architecture/plan.md`

## Phase 1: Per-Run Caching & Validator Fast Paths

- [x] T001 [US1] FR-001: Implement `cli/run-context.mjs` and wrap `runGuardInternal()` in `cli/commands/guard.mjs`.
- [x] T002 [US1] FR-002: Add compiled glob/filter caches and `RunContext` caching across `cli/shared-ignore.mjs`, `cli/shared-git.mjs`, `cli/scanners/spec-registry.mjs`, and `cli/scanners/js-ast.mjs`.
- [x] T003 [US2] FR-003: Add `batchLastGitDates()` in `cli/validators/freshness.mjs` and scoped `onlySections` diagram path in `cli/validators/generated-staleness.mjs` + `cli/scanners/memory-plan.mjs`.

## Phase 2: Registry Consolidation, Lazy CLI, Modular Lexer & Slim Package

- [x] T004 [US3] FR-004: Create `cli/validator-registry.mjs` and remove duplicate validator registries in `cli/config.mjs`, `cli/commands/guard.mjs`, and `cli/validator-coverage.mjs`.
- [x] T005 [US3] FR-005: Replace eager command imports in `cli/docguard.mjs` with lazy `loadCommand()` dynamic imports.
- [x] T006 [US4] FR-006: Split `cli/scanners/pattern-lexer.mjs` into `cli/scanners/lexer/{core,literals,floor,outline}.mjs` while keeping all public exports and `@implements` tags intact.
- [x] T007 [US4] FR-007: Trim `package.json` `files`, add `releaseDate` fallback in `cli/release-age.mjs`, and update `README.md` docs links.

## Phase 3: Tests, Benchmarks, Docs & Verification

- [x] T008 [US1] [US2] [US3] [US4] SC-001 SC-002 SC-003: Add `tests/fast-core-and-architecture.test.mjs` covering `FR-001`..`FR-007` and record benchmark timings/tarball measurements in `specs/120-fast-core-and-architecture/spec.md`.
- [x] T009 [US1] [US2] [US3] [US4] Update `CHANGELOG.md` and `docs-canonical/ARCHITECTURE.md`, and run `npm run llms`.
- [ ] T010 SC-004: Complete review remediations (I2 `releaseDate` release automation, I3 `EXTRACTOR_MODULES` + recursive scanner hash, LRU AST cache, frozen cached arrays) and obtain maintainer approval/completion sign-off.
