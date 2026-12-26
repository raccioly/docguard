# Feature Specification: Pending Changes, Comment Evidence and Backup Growth (Issue 769)

**Feature Branch**: `maint/2026-12-25`

**Created**: 2026-12-25

**Status**: Active

**Spec ID**: `docguard.pending-change-and-backup-fixes`

**Lineage**: Issue 769, filed by the maintainer on 2026-12-26 from a production workflow. Amends the `--changed-only` file scope of `docguard.trust-and-safety-fixes`, the overlap evidence of DSP001 (`docguard.consumer-report-precision` FR-005), and the backup slot of `safeWrite`.

**Input**: "Unbounded timestamped .bak accumulation in docs-canonical/, pre-commit --changed-only DSP001 diffing HEAD~1..HEAD instead of staged index, and comment-token DSP001 noise."

## Problem

1. `backupFile()` keeps the first `.bak` and writes a timestamped sibling for each later write that differs from it. A document that is synced and committed many times collects one copy per run, although Git already holds each version. One large document collected over a hundred copies (more than 200 MB).
2. In a pre-commit hook, `guard --changed-only` does not see a documented symbol that the commit removes. The report names one cause; there are two.
   - Diff-Suspicion is not in the `--changed-only` validator set, so DSP001 does not run at all unless the project raises it to `high`.
   - When it does run, it compares `HEAD~1..HEAD`, which is the previous commit. The changes about to be committed are in the index and the working tree. Code-Comments (CMT003) reads the same range in addition to the working tree. The changed-file scope also mixes in the previous commit's files.
3. DSP001 ignores a comment-only change only when the whole file's syntax tree is unchanged. One small code edit in the same file makes every word of a removed comment count as removed code.

## User Scenarios & Testing

### User Story 1 - Backups stop growing when nothing is at risk (Priority: P1)

**Independent Test**: in a Git repository, write a document through `safeWrite` and commit it, four times. One `.bak` exists and no timestamped copy. The controls keep a copy: an uncommitted edit by a person is still recoverable after the next write, and outside Git each distinct version is still kept.

### User Story 2 - The pre-commit gate reads the commit being made (Priority: P1)

**Independent Test**: the issue's reproduction. Two documented functions are removed and staged. `guard --changed-only --fail-on-warning` reports DSP001 and exits 1 before the commit. After the commit, staging an unrelated file does not report the earlier removal. The controls: `--since HEAD~1` still compares `HEAD~1..HEAD`; a clean tree still compares `HEAD~1..HEAD`; an untracked file alone does not turn that off; `validators.diffSuspicion: false` still turns the check off outside `strict`.

### User Story 3 - A removed comment is not removed code (Priority: P1)

**Independent Test**: the issue's reproduction in JavaScript, TypeScript and Python. A comment that names two documented functions is removed and one returned number changes: no DSP001. The control: removing a documented function together with the comment still reports DSP001. A file that does not parse keeps the current evidence.

## Requirements

### Functional Requirements

- **FR-001**: `backupFile()` always writes the first `.bak`, and never replaces or deletes a backup. When a different `.bak` exists, it skips the timestamped copy only when no content can be lost: `HEAD` holds the same bytes for that path, an existing timestamped backup holds the same bytes, or the file is Markdown and the write keeps every line outside unpinned `source=code` section bodies.
- **FR-002**: The Spec Kit scanner writes `REQUIREMENTS.md` through the shared `safeWrite`. Its private copy replaced the single `.bak` on every write, so the second write lost the first backup.
- **FR-003**: Diff-Suspicion is in the `--changed-only` validator set. In that set, `validators.<key>: false` turns a validator off unless enforcement is `strict`, as in a full guard.
- **FR-004**: With `--changed-only`, no `--since`, and a tracked file that differs from `HEAD` (staged or not), the compared range is `HEAD` to the working tree. DSP001 and CMT003 read that diff only, the changed-file scope holds only those files and untracked ones, and the note names `HEAD`. In every other case the range and the DSP001 message text are unchanged. The pending diff does not depend on the user's `diff.noprefix` or `diff.mnemonicPrefix` setting.
- **FR-005**: For a JavaScript, TypeScript or Python file whose old side parses, words inside a removed comment are not removed tokens. String literals and Python docstrings still count. The added side is unchanged, so this rule can only remove a DSP001 finding.
- **FR-006**: CHANGELOG, the command and configuration guides, `explain` and the findings reference describe the changes, and say that STR008 reads tracked files only and how to remove old timestamped copies.

### Out of scope

- **A cap that deletes old backups.** A timestamped copy can be the only copy of an uncommitted edit. A document rewritten many times with no commit between the writes, with a person's lines changed each time, still collects one copy per version. The maintainer decides that on the issue.
- **The full guard.** The hook that `docguard hooks` installs runs the full guard, whose default range stays `HEAD~1..HEAD`. Changing it would change every plain `guard` run on a tree with local changes.
- **STR008 on ignored files.** STR008 reads tracked files so that a laptop and CI agree (`docguard.file-kinds` FR-013).

## Success Criteria

- **SC-001**: Each user story's test fails on main and passes after the change; each control passes on both.
- **SC-002**: The full suite passes by exit code, and DocGuard's own guard exits as before.
- **SC-003**: A hermetic A/B of the full guard against main on DocGuard and the local projects: every changed finding is a removed or shorter DSP001 explained by FR-005.
- **SC-004**: In each project, undoing the last commit softly and running `--changed-only` reports the same DSP001 documents as the full guard on the committed tree.

## Implementation Outcomes

- **SC-001**: `tests/pending-change-and-backup-fixes.test.mjs`: 29 tests. The behavior tests failed on main c1c4849 and pass on this branch. The controls that main can run pass on both.
- **SC-002**: The full suite passes by exit code. DocGuard's own guard exits 2, as on main, with the same warnings. `npm run budget` against main passes every metric.
- **SC-003**: A hermetic A/B of the full guard against main on DocGuard and 51 local projects (fresh `clone --local` per CLI): no exit code and no finding changed (4,467 findings on both sides). No project's last commit removes a comment that a document overlaps, so DSP001 was also compared over the last 3, 10 and 30 commits of each project: 211 findings on main, 168 on this branch, none added. Of the 43 that went away, 21 shared only words of removed comments with the document. The other 22 also shared one word of removed code, which is below the two-word minimum (`minOverlap`). That is the cost of the rule: a real edit that removes one documented word is no longer reported because a comment beside it added more words.
- **SC-004**: In the 50 projects with a second commit, the pending `--changed-only` run reports the same DSP001 documents as the full guard on the committed tree. Two of them have DSP001 findings (7 in total); the others have none on either side.
