# Implementation Plan: Phase 1 Trust, Safety, Security, CLI & Accuracy Fixes

**Spec**: [spec.md](spec.md) (`docguard.trust-and-safety-fixes`)

## Summary

Phase 1 resolves the verified trust, safety, security, distribution, CLI, scanner, and validator bugs uncovered in the full codebase review before Phase 2 architectural consolidation and performance optimization.

## Technical Context

Node.js 18+ ES modules CLI with single pinned runtime dependency `@babel/parser`, optional `python3` AST tier, optional Python `docguard_cli` wrapper, `Dockerfile`, and GitHub Action `action.yml`. Standalone writes use `safeWrite()` and multi-file operations use `commitFileTransaction()`.

## Project Structure

New: `.dockerignore`, `tests/trust-and-safety-fixes.test.mjs`. Changed: `action.yml`, `Dockerfile`, `docguard_cli/wrapper.py`, `README.md`, `CHANGELOG.md`, `docs-canonical/ARCHITECTURE.md`, `docs-canonical/ENVIRONMENT.md`, `cli/docguard.mjs`, `cli/config.mjs`, `cli/findings.mjs`, `cli/sensor-cache.mjs`, `cli/shared-git.mjs`, `cli/shared-ignore.mjs`, `cli/shared-source.mjs`, `cli/evidence/markdown.mjs`, `cli/writers/*`, `cli/commands/*`, `cli/scanners/*`, `cli/validators/*`.

## Changes

| ID | Change |
|---|---|
| FR-001 | Scoped `applyReplaceVersion`, collection-aware `applyReplaceCount`, same-doc `applyReplaceAnchor`, static `fix-memory` fingerprint matching. |
| FR-002 | Fence-aware `inspectSections`, `hasGeneratedMarker`, and `removeEndpoints`; normalized, symlink-safe, rollback-reporting `commitFileTransaction`. |
| FR-003 | `action.yml` uses installed `docguard` bin, writes logs outside workspace, stages only changed fix files, uses random heredoc delimiters and Node JSON parsing, and honors `exitCode` 4. |
| FR-004 | `.dockerignore` and hardened `Dockerfile` (`git`, `USER node`); version-pinned, bounded, `OSError`-safe `docguard_cli/wrapper.py`. |
| FR-005 | `ConfigError` / `throwOnError` in `config.mjs` with `deepMerge` prototype guards; hardened HTTP & stdio MCP handling, `docguard_diagnose`, `docguard_anchors`, and UTF-8 section pagination. |
| FR-006 | Symlink-safe `walkFiles()`, bounded/error-safe `globToRegex()`, `[` in `countGlobFiles()`, rename-safe `sensor-cache.mjs` & `sensor.mjs`, realpath-safe `ratchet.mjs` documented in help & `README.md`. |
| FR-007 | Fixed `{{value}}` regex bounds in `cli/evidence/markdown.mjs`; full config/dotenv/gitignore secret checks in `cli/validators/security.mjs`. |
| FR-008 | Fixed banner padding, `-h`, `retire --evidence`, `hooks --remove` in `cli/docguard.mjs`; `guard.mjs`, `findings.mjs`, and `shared-git.mjs` escalation visibility, `observations` `try/finally`, `-z` paths, and `PRAGMA_RE`. |
| FR-009 | Validated `ci --threshold`, `ci --ratchet --format json` `exitCode`, `fix --auto` args, `retire --write` `rmdirSync` & extensions, and score-before-slice `task-context.mjs`. |
| FR-010 | Fixed `import-graph.mjs` barrel resolution, `.mts`/`.cts`/ESM remapping, `import type` edges, and `readScannable`; fixed Rails/Go/JPA/Zod/`new Hono()` extraction. |
| FR-011 | Fixed `py-outline.mjs` `\U`/f-strings, `python-routes.mjs` prefix scope, `py-ast.mjs` `ast.Match`, `pattern-lexer.mjs` & `anchor-tags.mjs`, `route-lexing.mjs` Rust strings, `routes.mjs` tier reporting, and `shared-source.mjs` Go/Rust lexing. |
| FR-012 | Broke `spec-ids.mjs` <-> `spec-registry.mjs` cycle; fixed `docs-sync.mjs`, `doc-quality.mjs`, `freshness.mjs`, `spec-registry.mjs`, `speckit.mjs`, `reference-existence.mjs`, `docs-diff.mjs`, `CHANGELOG.md`, and canonical docs. |
| SC-001, SC-002, SC-003, SC-004 | Regression suite `tests/trust-and-safety-fixes.test.mjs`, full `npm test`, `npm run fuzz`, clean `docguard guard`, and clean Spec Kit validation. |
