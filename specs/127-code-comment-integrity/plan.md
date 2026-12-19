# Implementation Plan: Code Comment Integrity

**Spec**: `specs/127-code-comment-integrity/spec.md` (`docguard.code-comment-integrity`)

## Summary

Detect provably stale, dead, or drifted code comments by default (`codeComments.mode: "verified"` emitting `CMT001`–`CMT003`), provide an opt-in `pointers-only` mode (`CMT004`, also via `docguard init --pointers-only`), and include the minimal-verifiable-comments rule in generated `AGENTS.md` files.

## Technical Context

Node.js 18+ ES modules with zero new dependencies: JS/TS AST inspection uses `@babel/parser` (`cli/scanners/js-ast.mjs`), Python AST inspection batches through `pythonCommand()` (`cli/scanners/py-ast.mjs`), multi-language comment extraction uses `realComments()` (`cli/scanners/anchor-tags.mjs`), and diff parsing uses `cli/shared-git.mjs` + `cli/shared-diff.mjs`.

## Project Structure

`cli/shared-git.mjs`, `cli/scanners/js-ast.mjs`, `cli/scanners/code-comments.mjs`, `cli/validators/code-comments.mjs`, `cli/validator-registry.mjs`, `cli/commands/{guard,init,explain}.mjs`, `cli/findings.mjs`, `cli/config.mjs`, `cli/strict-additions.mjs`, `cli/writers/doc-generators.mjs`, `templates/AGENTS.md.template`, `schemas/docguard-config.schema.json` + `docs/schemas/docguard-config.schema.json`, `benchmarks/`, `docs-canonical/`, `docs/`, and `tests/code-comment-integrity.test.mjs`.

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
   - Update `benchmarks/corpus.json`, `benchmarks/baseline.json`, `cli/precision-evidence-data.mjs`, `docs-canonical/`, `docs/`, and `CHANGELOG.md`.
5. **Phase E Comment-Ablation Harness (`benchmarks/agent-context/comment-ablation.mjs`)**:
   - Provide `none`, `strip-prose`, `pointers-only`, and `inject-drift` AST-safe transformations on disposable copies of frozen fixtures without modifying `benchmarks/agent-context/run.mjs` or `manifest*.json`.
