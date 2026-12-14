# Tasks: Phase 1 Trust, Safety, Security, CLI & Accuracy Fixes

**Spec**: `specs/119-trust-and-safety-fixes/spec.md`
**Plan**: `specs/119-trust-and-safety-fixes/plan.md`

## Phase 1: Safe Writers, Distribution & Security Hardening

- [x] T001 [US1] FR-001: Fix `applyReplaceVersion`, `applyReplaceCount`, `applyReplaceAnchor`, and `applyMechanicalFixes` in `cli/writers/mechanical.mjs` and `cli/validators/metadata-sync.mjs`.
- [x] T002 [US1] FR-002: Make `cli/writers/sections.mjs` and `cli/writers/api-reference.mjs` fence-aware; harden `cli/writers/file-transaction.mjs`.
- [x] T003 [US2] FR-003: Fix `action.yml` binary invocation, fix log/staging, `$GITHUB_OUTPUT` parsing/heredocs, and exit-4 comment rendering.
- [x] T004 [US2] FR-004: Add `.dockerignore`, harden `Dockerfile`, and fix `docguard_cli/wrapper.py`.
- [x] T005 [US3] FR-005: Add `ConfigError` / `throwOnError` and `deepMerge` safety in `cli/config.mjs`; harden `cli/commands/mcp.mjs` and `cli/scanners/doc-references.mjs`.
- [x] T006 [US3] FR-006: Harden `cli/shared-ignore.mjs`, `cli/sensor-cache.mjs`, `cli/commands/sensor.mjs`, and `cli/commands/ratchet.mjs` (plus `README.md` surface sync).
- [x] T007 [US3] FR-007: Fix `cli/evidence/markdown.mjs` `{{value}}` bounds and `cli/validators/security.mjs` config/dotenv/gitignore checks.

## Phase 2: CLI, Scanners, Parsers & Validators

- [x] T008 [US4] FR-008: Fix `cli/docguard.mjs`, `cli/commands/guard.mjs`, `cli/findings.mjs`, and `cli/shared-git.mjs`.
- [x] T009 [US4] FR-009: Fix `cli/commands/ci.mjs`, `cli/commands/fix.mjs`, `cli/commands/retire.mjs`, and `cli/scanners/task-context.mjs`.
- [x] T010 [US5] FR-010: Fix `cli/scanners/import-graph.mjs`, `cli/scanners/schemas.mjs`, and `cli/scanners/js-ast.mjs`.
- [x] T011 [US5] FR-011: Fix `cli/scanners/py-outline.mjs`, `cli/scanners/python-routes.mjs`, `cli/scanners/py-ast.mjs`, `cli/scanners/pattern-lexer.mjs`, `cli/scanners/anchor-tags.mjs`, `cli/scanners/route-lexing.mjs`, `cli/scanners/routes.mjs`, and `cli/shared-source.mjs`.
- [x] T012 [US6] FR-012: Break `spec-ids.mjs` <-> `spec-registry.mjs` cycle; fix `docs-sync.mjs`, `doc-quality.mjs`, `freshness.mjs`, `spec-registry.mjs`, `speckit.mjs`, `reference-existence.mjs`, and `docs-diff.mjs`.

## Phase 3: Tests, Docs & Verification

- [x] T013 [US1] [US2] [US3] [US4] [US5] [US6] SC-001: Add comprehensive regression tests in `tests/trust-and-safety-fixes.test.mjs`.
- [x] T014 [US6] FR-012: Update `CHANGELOG.md` and `docs-canonical/`, regenerate `llms` / `docs:reference`, and run `npm test` + `npm run fuzz`.
- [ ] T015 [US1..US6] Complete independent review remediations (B1 duplicate YAML key, I4–I7 symlinks/MCP host/gitignore, Nits, `Dockerfile`, missing behavior tests) and obtain maintainer approval/completion sign-off.
