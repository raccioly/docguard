# Tasks: Code Comment Integrity

- [x] T001 Add `getWorkingTreeDiffText` in `cli/shared-git.mjs` and strict parse helper in `cli/scanners/js-ast.mjs`
- [x] T002 Implement `cli/scanners/code-comments.mjs` (`CMT001`, `CMT002`, `CMT003`, `CMT004`)
- [x] T003 Implement `cli/validators/code-comments.mjs` (`applies`, `validateCodeComments`)
- [x] T004 Wire `codeComments` into `cli/validator-registry.mjs`, `cli/commands/guard.mjs`, `cli/findings.mjs`, `cli/config.mjs`, and `schemas/docguard-config.schema.json`
- [x] T005 Add CDD comment rule to `cli/writers/doc-generators.mjs`, `templates/AGENTS.md.template`, and `--pointers-only` to `cli/commands/init.mjs` + `cli/docguard.mjs`
- [x] T006 Update validator-registry test fixtures and add `tests/code-comment-integrity.test.mjs`
- [x] T007 Dogfood on `cli/` (0 findings across 681 source files) and add precision benchmark cases in `benchmarks/corpus.json`, `benchmarks/baseline.json`, and `cli/precision-evidence-data.mjs`
- [x] T008 Update `docs-canonical/ARCHITECTURE.md`, `docs-canonical/DATA-MODEL.md`, `CHANGELOG.md`, regenerate `docs:reference` & `llms`, refresh `specs --write` & anchors, and pass all verification checks
