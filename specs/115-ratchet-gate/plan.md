# Implementation Plan: The Ratchet Gate

**Spec**: [spec.md](spec.md) (`docguard.ratchet-gate`)

## Summary

A ratchet over the totals `ci` computes, with a base read from git for push pipelines, a validator marker for clock- and commit-dependent checks, and reasoned exceptions.

## Technical Context

Node.js ESM CLI, no new dependency. `git show <ref>:<file>` runs through `execFileSync` without a shell.

## Project Structure

New: `cli/commands/ratchet.mjs`, `tests/ratchet-gate.test.mjs`. Changed: `cli/commands/ci.mjs`, `cli/commands/guard.mjs` (the `volatile` marker), `cli/docguard.mjs` (flags, command, help), `cli/validators/docs-coverage.mjs` (the ratchet files are DocGuard's own), schemas and docs.

## Changes

| FR | Change |
|---|---|
| FR-001 to FR-004, FR-006, FR-007 | `ratchetSnapshot`, `readRatchetSources`, `readExceptions`, `compareRatchet`, `evaluateRatchet` in `cli/commands/ratchet.mjs`; `runCI` uses them. |
| FR-005 | `volatile` on four entries of the validator map in `cli/commands/guard.mjs`, passed into each result. |
| FR-008 | `runRatchet`; DocGuard's own files in `cli/validators/docs-coverage.mjs`; docs, glossary, schemas, CHANGELOG. |

## Decisions

1. **The base is the committed file, not a second run.** `--base <ref>` reads the ratchet file at that ref. Running guard on the base commit would be a second analysis and would not work on a push where the base tree is gone.
2. **Exit 2 means "cannot compare".** With `--ratchet`, `ci`'s exit 2 for warnings does not apply: the ratchet answers only whether something got worse. Combining it with another gate flag is refused (exit 2) instead of taking the worse of two exits: two gates in one exit code hide which one failed, and separate steps say it plainly.
3. **The marker lives on the validator registration.** A hand-kept list would drift; a validator added later declares its own dependency where it is registered.
4. **A version change needs `--update`.** Rules change between versions, so totals from two versions are not comparable.
5. **Exceptions are their own file.** The ratchet file is written by a command; exceptions are written by a person, with a reason, and reviewed on their own.
