# Implementation Plan: Pending Changes, Comment Evidence and Backup Growth (Issue 769)

**Spec**: [spec.md](spec.md) (`docguard.pending-change-and-backup-fixes`)

## Summary

Three fixes from one field report: `safeWrite` stops keeping copies of content that is already safe, `--changed-only` reads the commit being made, and DSP001 stops counting words of a removed comment.

## Technical Context

Node.js ESM CLI, no new dependency, no configuration change. JavaScript and TypeScript comments come from `@babel/parser` and Python comments from the interpreter's `tokenize`, in the same calls that already compare the syntax trees.

## Project Structure

New: `tests/pending-change-and-backup-fixes.test.mjs`. Changed: `cli/writers/generate-io.mjs`, `cli/scanners/speckit.mjs`, `cli/validator-registry.mjs`, `cli/commands/guard.mjs`, `cli/shared-git.mjs`, `cli/validators/diff-suspicion.mjs`, `cli/commands/explain.mjs`, `cli/findings.mjs`, the guides, CHANGELOG, `tests/changed-only.test.mjs` (Diff-Suspicion joins the pinned set), `tests/field-diff-precision.test.mjs` (decision 6).

## Changes

| FR | Change |
|---|---|
| FR-001 | `alreadyRecoverable()` guards the timestamped branch of `backupFile`. The first-slot branch and the foreign-`.bak` rule are unchanged. |
| FR-002 | `cli/scanners/speckit.mjs` imports `safeWrite`; its private copy is removed. |
| FR-003 | `changedOnly: true` on `diffSuspicion`; `liteValidatorsConfig` honors an explicit `false` outside `strict`. |
| FR-004 | `hasPendingTrackedChanges()` in `cli/shared-git.mjs`; guard sets `changedSinceRef: null` and `changedInWorkingTree: true`; Diff-Suspicion reads `getWorkingTreeDiffText()` with `HEAD` as the old side and the disk as the new side, resolved from the repository root. |
| FR-005 | `withoutCommentText()` blanks comment spans on the removed lines before `removedTokens()`. |
| FR-006 | CHANGELOG, guides, `explain`, findings reference. |

## Decisions

1. **Skip, never delete.** A retention ring deletes files that can hold the only copy of an edit. Skipping a copy whose content is provably safe cannot lose anything.
2. **Pending means a tracked change, not any change.** An untracked build artifact in CI must not turn off the `HEAD~1..HEAD` check.
3. **Working tree, not index.** Every other `--changed-only` validator reads the documents and code on disk, so one run compares one state.
4. **`changedSinceRef` is null in a pending run.** `HEAD` would make Code-Comments run `git diff HEAD HEAD`. With null it already reads only the working-tree diff.
5. **Only the removed side is filtered.** A word that an added comment repeats still cancels a removal, as before, so FR-005 cannot create a finding.
6. **One existing test changes its expectation.** `tests/field-diff-precision.test.mjs` expected DSP001 when a comment is removed and one returned number changes, which is the false positive in the report. It now expects no finding there, and a finding when the documented function is removed.
