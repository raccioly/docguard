# Implementation Plan: Code Comment Integrity

**Spec**: [spec.md](./spec.md) (`docguard.code-comment-integrity`)

## Architecture

1. **Git Helper (`cli/shared-git.mjs`)**: Add `getWorkingTreeDiffText(dir, pathspec)` alongside `getDiffText(dir, ref, pathspec)` so `CMT003` inspects staged + unstaged working-tree edits through the centralized git module.
2. **AST & Comment Scanner (`cli/scanners/code-comments.mjs`)**:
   - JS/TS AST pass via `@babel/parser` (`cli/scanners/js-ast.mjs`): function spans, destructured `ObjectPattern` parameter extraction, `@param` verification (`CMT001`), strict-parse commented-out code detection (`CMT002`), and leading prose comment spans (`CMT003`/`CMT004`).
   - Batched Python AST pass via `pythonCommand()` (`cli/scanners/py-ast.mjs`): `def` / `async def` parameter verification against `:param:` and `Args:` (`CMT001`), `ast.parse` commented-out code detection (`CMT002`), and function spans.
   - Multi-language `pointers-only` pass (`CMT004`) via `realComments()` in `cli/scanners/anchor-tags.mjs`.
   - Diff-overlap helper `detectStaleChangedComments()` (`CMT003`) using `parseUnifiedDiff()` in `cli/shared-diff.mjs`.
3. **Validator (`cli/validators/code-comments.mjs`)**:
   - Exports `applies()` and `validateCodeComments()` with strict-by-default and verdict contract compliance.
4. **CLI, Config, Schema & Docs**:
   - Register `codeComments` in `cli/validator-registry.mjs`, `cli/commands/guard.mjs`, `cli/findings.mjs`, `cli/config.mjs`, and `schemas/docguard-config.schema.json`.
   - Add CDD comment rule to `cli/writers/doc-generators.mjs` and `--pointers-only` to `cli/commands/init.mjs` + `cli/docguard.mjs`.
   - Update `benchmarks/corpus.json`, `benchmarks/baseline.json`, `cli/precision-evidence-data.mjs`, `docs-canonical/`, and `CHANGELOG.md`.
