# Implementation Plan: Field Report Fixes (Issues 740 and 741)

**Spec**: [spec.md](spec.md) (`docguard.field-report-740-741`)

## Summary

Five fixes from one outside field report: PSR002 path tokens, a demo value in a demo place, history under dated headings, code languages the anchor scanner skipped silently, and a guard line that names the languages whose declarations are not read.

## Technical Context

Node.js ESM CLI, no new dependency. Every language list comes from `cli/shared-languages.mjs` (spec 107); a list tied to one parser keeps its `LANGUAGE EXEMPTION` comment.

## Project Structure

New: `tests/field-report-740-741.test.mjs`. Changed: `cli/scanners/instruction-audit.mjs`, `cli/validators/path-scoped-rules.mjs`, `cli/validators/security.mjs`, `cli/findings.mjs`, `cli/validators/metrics-consistency.mjs`, `cli/shared-languages.mjs`, `cli/scanners/anchors.mjs`, `cli/validators/requirement-anchors.mjs`, `cli/shared-git.mjs`, `cli/shared-source.mjs`, `cli/validators/environment.mjs`, `cli/commands/guard.mjs`, the guard-result schema, CHANGELOG, `docs-canonical/ARCHITECTURE.md`.

## Changes

| FR | Change |
|---|---|
| FR-001 | `pathCandidates`: the whole bare token, tested against the known extensions with an optional backup suffix; no cut-back at `\b`. |
| FR-002, FR-003 | `validatePathScopedRules`: an unresolved pointer that a tracked path ends with, or that is "A/B" shorthand (`FILE_NAME_SEGMENT_RE`), is not reported. |
| FR-004 | `isDemoValue` and `isDemoPath` in `cli/validators/security.mjs`; `context: demo` in `mkFinding`. |
| FR-005 | `isHistoricalMetricContext`: the heading chain, with dated and record headings. |
| FR-006 | Registry: Objective-C on the C lexer, Objective-C++ (`.mm`) on the C++ lexer. |
| FR-007 | `computeLinks`: `unreadCodeFiles`, ANC012. |
| FR-008 | `CODE_GLOBS` from `CODE_EXTENSIONS`; C-family `getenv` and Swift `ProcessInfo` env patterns. |
| FR-009 | `structure: true` in the registry; `declarations` in `computeUnanalyzed`; one guard text line. |
| FR-010 | CHANGELOG, ARCHITECTURE, findings reference, schema. |

## Audit (the classes, not the cases)

- **Path tokens (PSR002).** `pathCandidates` is the one tokenizer for instruction pointers; links go through `LINK_RE`, which keeps the whole target. Both now keep a backup suffix. The rooted and local resolutions in `validatePathScopedRules` are the only normalization.
- **Source-extension lists.** Anchors read `LEXER_BY_EXTENSION` (registry). Traceability evidence, TODO and secret scans read `codeExtensions()` (registry). `CODE_GLOBS` was the one general hand-kept list; it now derives from the registry. The env scan, the schema scanner and the Python/JS AST lists stay as `LANGUAGE EXEMPTION` lists, because each is tied to a parser or a read pattern.

## Decisions

1. **SEC001 demo values: both signals, not one.** A seed script often holds a real credential, and a "demo" account in product code is a real login. Requiring a demo word in the value and a demo, seed, fixture, example or sample path keeps both cases failing, while `'demo-studio'` in `demo/seed.mjs` becomes a review signal.
2. **"A/B" shorthand and sub-folder tails are skipped, not lowered.** A lower-confidence finding would still be noise in an instruction file read by every agent session; the control (a path that matches nothing) stays PSR002.
3. **The guard line reuses `unanalyzed`.** It already says which check does not read which language; `declarations` is one more capability, so there is one place to read coverage gaps.
