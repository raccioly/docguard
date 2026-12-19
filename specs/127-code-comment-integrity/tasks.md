# Tasks: Code Comment Integrity

**Spec**: `specs/127-code-comment-integrity/spec.md` (`docguard.code-comment-integrity`)
**Plan**: `specs/127-code-comment-integrity/plan.md`

## Phase 1: Core Scanner & Validator

- [x] T001 FR-003, FR-004: Add `getWorkingTreeDiffText` in `cli/shared-git.mjs` and strict parse helper in `cli/scanners/js-ast.mjs`
- [x] T002 FR-002, FR-003, FR-004, FR-005: Implement `cli/scanners/code-comments.mjs` (`CMT001`, `CMT002`, `CMT003`, `CMT004`)
- [x] T003 FR-001: Implement `cli/validators/code-comments.mjs` (`applies`, `validateCodeComments`)

## Phase 2: CLI, Config & Agent Guidance

- [x] T004 FR-001, FR-006: Wire `codeComments` into `cli/validator-registry.mjs`, `cli/commands/guard.mjs`, `cli/findings.mjs`, `cli/config.mjs`, and `schemas/docguard-config.schema.json`
- [x] T005 FR-007: Add CDD comment rule to `cli/writers/doc-generators.mjs`, `templates/AGENTS.md.template`, and `--pointers-only` to `cli/commands/init.mjs` + `cli/docguard.mjs`

## Phase 3: Tests, Benchmarks & Documentation

- [x] T006 FR-001..FR-008: Update validator-registry test fixtures and add `tests/code-comment-integrity.test.mjs`
- [x] T007 FR-008: Dogfood on `cli/` (0 findings across 681 source files) and add precision benchmark cases in `benchmarks/corpus.json`, `benchmarks/baseline.json`, and `cli/precision-evidence-data.mjs`
- [x] T008 FR-001..FR-008: Update `docs-canonical/ARCHITECTURE.md`, `docs-canonical/DATA-MODEL.md`, `docs-canonical/TEST-SPEC.md`, `docs/configuration.md`, `CHANGELOG.md`, regenerate `docs:reference` & `llms`, refresh `specs --write` & anchors, and pass all verification checks
- [x] T009 FR-009: Implement standalone Phase E comment-ablation harness in `benchmarks/agent-context/comment-ablation.mjs` with end-to-end tests keeping frozen manifests unchanged
