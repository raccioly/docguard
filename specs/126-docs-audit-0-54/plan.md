# Implementation Plan: Public Text Audit After 0.54.0

**Spec**: [spec.md](spec.md) (`docguard.docs-audit-0-54`)

## Summary

Correct public text after the 0.54.0 release. Ground truth comes from the CLI itself, not from the audit notes: every number and flag is read from `--help`, `cli/enforcement.mjs`, `cli/validator-registry.mjs`, `cli/shared-state-paths.mjs` and `schemas/` before it is written.

## Technical Context

Markdown only. No dependency, no configuration change, no code change. The code session changes `ci --threshold` bad value exit from 2 to 1 and the `.docguard/` consolidation in a separate pull request; this change writes the behavior after that pull request and depends on it.

## Project Structure

Changed: `CHANGELOG.md`, `README*.md`, `docs/**`, `docs-canonical/**`, root policy pages (`SECURITY.md`, `PRIVACY.md`, `SUPPORT.md`, `STANDARD.md`, `CONTRIBUTING.md`, `VALIDATION.md`, `ROADMAP.md`, `DRIFT-LOG.md`), `packaging/submissions.md`, extension README files, `specs/122` and `specs/123`, `docs/GLOSSARY.md`, `package.json` (`description` and `keywords` only). Regenerated: `llms.txt`, `llms-full.txt`, `docs/reference/*`.

## Changes

| FR | Change |
|---|---|
| FR-001 | CHANGELOG `[0.54.0]` rewrite |
| FR-002 | Exit code lists on every page that has one |
| FR-003 | New flags, tools and the State files table |
| FR-004 | Statement by statement corrections |
| FR-005 | `docs-canonical/` refresh |
| FR-006 | Spec task and wording fixes |
| FR-007 | Glossary |
| FR-008 | Spanish and Portuguese README mirror |
| FR-009 | Spelling sweep |
| FR-010 | `npm run llms`, `npm run docs:reference` last |

## Decisions

1. **One counting wording.** "37 validators" means the shipped validator modules. The registry has 38 entries because Doc Sections runs under Structure and is listed on its own. The README counting note explains it; other pages link to it.
2. **Behavior after the code pull request.** `ci --threshold` with a bad value exits 1, and the State files table says new projects still write root names until `upgrade --consolidate-state` moves them.
3. **No approval change.** Spec registry status for specs 097 and 112 to 123 is a person's decision, so it is a question in the pull request.
4. **Translations wait for review.** The `reviewed=` header stays until a person approves the text.
