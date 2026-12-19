# Feature Specification: Code Comment Integrity

**Feature Branch**: `feat/127-code-comment-integrity`

**Created**: 2026-12-19

**Status**: Draft

**Spec ID**: `docguard.code-comment-integrity`

**Input**: Empirical research (including *CodeCrash* NeurIPS 2025, Wen et al. ICPC 2019, Tan et al. SOSP 2007, and SWE-bench comment-stripping evaluations) shows that unverified narrative comments in code drift from implementation and actively degrade LLM/agent reasoning, whereas machine-verified pointers (`@implements`, `@req`, `docguard:*`, `DRIFT:`) paired with canonical docs prevent silent drift.

## User Scenarios & Testing

### User Story 1 — Deterministic stale-comment and dead-code detection by default (Priority: P1)
As a developer or AI coding agent running `docguard guard` with zero extra configuration, DocGuard catches provably stale doc-comment parameters (`CMT001`), AST-verified commented-out code blocks (`CMT002`), and functions whose implementation changed substantially in the current diff while their leading prose comment remained untouched (`CMT003`), while staying silent on clean code and valid destructured `@param` JSDoc patterns.

### User Story 2 — Opt-in pointers-only comment policy & Day-1 agent guidance (Priority: P2)
As a team adopting a "pointers-only in code, truth in canonical docs" workflow, I can pass `docguard init --pointers-only` or set `"codeComments": { "mode": "pointers-only" }` in `.docguard.json` so `CMT004` flags multi-line narrative prose blocks in code while preserving structured tags (`@implements`, `@req`, `docguard:*`, `DRIFT:`, `TODO:`), linter/compiler pragmas, license headers, and optional exported docstrings. New `AGENTS.md` files also include the CDD comment rule by default.

## Technical Context
- **Runtime**: Node.js 18+ ES modules, zero new dependencies (uses existing `@babel/parser` in `cli/scanners/js-ast.mjs` and optional `python3` AST in `cli/scanners/py-ast.mjs`).
- **Git access**: Centralized in `cli/shared-git.mjs` (`getWorkingTreeDiffText`, `getDiffText`, `gitMetadataStatus`).
- **Validator integration**: Registered in `cli/validator-registry.mjs` as `codeComments` (`Code-Comments`), invoked in `cli/commands/guard.mjs`, with codes `CMT001`–`CMT004` registered in `cli/findings.mjs`.

## Functional Requirements

- **FR-001**: Register `codeComments` (`Code-Comments`) in `cli/validator-registry.mjs` with `defaultEnabled: true`, `inConfigDefaults: true`, and `changedOnly: true`, exporting `applies(projectDir, config)` and `validateCodeComments(projectDir, config)` honoring `validateResultContract` and strict-by-default rules.
- **FR-002**: Emit `CMT001` (`warn`, `disposition: 'act'`, `confidence: 'high'`, default-on) when an AST-attached JSDoc (`@param`) or Python docstring (`:param:` / `Args:`) documents a parameter name that does not exist on the attached function signature, resolving destructured `ObjectPattern` properties (`@param opts.foo`) accurately without false positives.
- **FR-003**: Emit `CMT002` (`warn`, `disposition: 'act'`, `confidence: 'high'`, default-on) when a non-JSDoc multi-line (`>= 3` lines) comment block in JS/TS or Python parses cleanly via the language AST as `>= 2` executable code statements (excluding `@example`, markdown fences, license headers, pragmas, and English prose).
- **FR-004**: Emit `CMT003` (`warn`, `disposition: 'escalate'`, `confidence: 'high'`, default-on) when a function in the active git diff (`HEAD` working-tree diff or `changedSinceRef` / `codeComments.diffRef`) has its signature modified or `>= 30%` of its body lines changed (`>= 3` lines) while its leading prose comment block (`>= minProseLines`, default `4`, excluding structured pointer/directive blocks) has zero touched lines; skip `CMT003` without error when git is unavailable or inapplicable.
- **FR-005**: When `codeComments.mode` is `"pointers-only"`, emit `CMT004` (`warn`, `disposition: 'act'`, `confidence: 'high'`) across `realComments()`-supported languages on multi-line (`>= minProseLines`, default `3`) free-form narrative comment blocks, exempting structured CDD/debt pointers (`@implements`, `@req`, `docguard:*`, `DRIFT:`, `TODO`, `FIXME`, `HACK`, `XXX`, `TEMP`, `WORKAROUND`), linter/compiler/coverage pragmas, SPDX/license headers, and exported function docstrings when `allowExportedDocstrings` is `true`.
- **FR-006**: Support `validators.codeComments` (boolean) and `codeComments` (`mode`, `minProseLines`, `allowExportedDocstrings`, `minBodyChangeRatio`, `diffRef`) in `cli/config.mjs` and `schemas/docguard-config.schema.json`.
- **FR-007**: Include the CDD minimal-verifiable-comments rule in generated `AGENTS.md` (`cli/writers/doc-generators.mjs`) and support `docguard init --pointers-only` (`cli/commands/init.mjs`, `cli/docguard.mjs`).
- **FR-008**: Add precision benchmark cases for `CMT001` and `CMT002` in `benchmarks/corpus.json` and `benchmarks/baseline.json`, regenerate `cli/precision-evidence-data.mjs`, and verify zero false positives when running `codeComments` on DocGuard's own `cli/` codebase.
- **FR-009**: Provide an experimental comment-ablation harness (`benchmarks/agent-context/comment-ablation.mjs`) supporting `none`, `strip-prose`, `pointers-only`, and `inject-drift` modes over disposable fixture copies across JS/TS and Python without mutating any frozen `manifest*.json` or `benchmarks/agent-context/run.mjs`.

## Success Criteria

- **SC-001**: `tests/code-comment-integrity.test.mjs` verifies `CMT001`, `CMT002`, `CMT003`, `CMT004`, `init --pointers-only`, `AGENTS.md` generation, comment ablation (`FR-009`), and verdict contracts end-to-end.
- **SC-002**: Full `npm test`, `npm run fuzz`, `docguard specs --check`, `docguard anchors --format json`, and `docguard guard --format json` pass with zero errors and zero false positives in `cli/`.
- **SC-003**: `node benchmarks/run.mjs --baseline benchmarks/baseline.json` passes with `CMT001` and `CMT002` measured in `cli/precision-evidence-data.mjs`.
- **SC-004**: `schemas/docguard-config.schema.json` and `docs-canonical/` (`ARCHITECTURE.md`, `DATA-MODEL.md`) reflect `codeComments` cleanly.

## Verification Notes

- **SC-001**: `tests/code-comment-integrity.test.mjs` exercises `CMT001`–`CMT004`, `init --pointers-only`, generated `AGENTS.md` comment rules, Phase E comment ablation (`FR-009`), and `validateResultContract` end-to-end (`9` passing tests, `0` failures).
- **SC-002**: Full `npm test` (`6276` tests, `6265` pass, `0` fail, `11` skipped), `npm run fuzz` (`32` parsers, `2000` cases each + `20` pathological inputs, `0` failures), `npm run budget` against `origin/main` (`guard-ms:.` `5431ms` → `5831ms`, `+400ms`, budget `≤ 6246ms`), `docguard specs --check` (`CURRENT`), `docguard anchors --format json` (`PASS`, `1183` links, `0` problems), and `docguard guard --format json` (`exit 2`, `0` errors, `0` findings in `cli/`) all passed after adding the `verified` pre-filter fast path.
- **SC-003**: `node benchmarks/run.mjs --baseline benchmarks/baseline.json` returns `PASS` (`measures: benchmark-precision`) with `CMT001` and `CMT002` measured in `cli/precision-evidence-data.mjs`.
- **SC-004**: `schemas/docguard-config.schema.json` and `docs/schemas/docguard-config.schema.json` stay byte-identical and declare `codeComments`, while `docs-canonical/ARCHITECTURE.md` and `docs-canonical/DATA-MODEL.md` document `codeComments` and `CMT001`–`CMT004`.
