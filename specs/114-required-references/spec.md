# Feature Specification: Required References and the Trace Row

**Feature Branch**: `feat/114-required-references`

**Created**: 2026-12-02

**Status**: Active

**Spec ID**: `docguard.required-references`

**Lineage**: Issue 730 (field use of 0.51.0), routed by the maintainer on 2026-12-02. Extends the spec-first gate (`docguard.spec-first-gate`) and builds on spec 112's roots and spec 113's IDs.

**Input**: "A team that keeps stories in a tracker wants the pull request to name both the spec and the story, and wants one machine-readable row tying requirement, work item, change and test together. Today the tracker half is a separate script that can disagree with the gate."

## Problem

1. `specs require` accepts a spec path or a Spec ID only. A team cannot also require a work-item reference.
2. Nothing machine-readable ties the requirements a change cites to its work items and to the tests that carry `@req` for them.

## User Scenarios & Testing

### User Story 1 - A work item is required too (Priority: P1)

**Independent Test**: `"specFirst": { "references": [{ "kind": "work-item", "pattern": "\\bABC-\\d+\\b", "exemptWith": "Work-Item-Exempt" }] }`. A change to code whose message names a spec and `ABC-123` is covered. Naming only the spec is uncovered (exit 1), and the result says the work-item reference is missing. `Work-Item-Exempt: hotfix — production outage rollback` covers it, and the reason is recorded.

### User Story 2 - The pipeline says whether the item exists (Priority: P2)

**Independent Test**: `existsCommand: ["node", "check.js"]` runs once per cited id as `node check.js ABC-123`, without a shell. Exit 0 means it exists; any other exit means it does not, and the reference does not count. A command that cannot start or runs past 10 seconds makes the result inconclusive (exit 2). An id with shell characters is passed as one argument and runs nothing.

### User Story 3 - An unsafe pattern is refused (Priority: P1)

**Independent Test**: a pattern longer than 200 characters, with a back-reference, or with a quantified group that itself contains a quantifier (`(a+)+`) is refused. `specs require` exits 2 with the reason, and guard reports SPR015 at `.docguard.json`. The gate never runs a refused pattern.

### User Story 4 - One trace row per change (Priority: P1)

**Independent Test**: `specs require --format json` carries `trace`: the Spec IDs and requirement IDs (`<specId>#FR-001`) the messages cite, the work items by kind, and the test files and lines that carry `@req` for each cited requirement. `schemas/docguard-spec-first-result.schema.json` describes the whole result.

### User Story 5 - Nothing changes without the key (Priority: P1)

**Independent Test**: without `specFirst.references`, `specs require` decides exactly as in 0.51.0; the JSON gains only `trace`.

## Requirements

### Functional Requirements

- **FR-001**: `specFirst.references` is a list of `{ kind, pattern, exemptWith?, existsCommand? }`. `kind` is lowercase letters, digits and hyphens. `pattern` is a regular expression, matched case-sensitively against the pull request text and commit messages of the range. `exemptWith` is the exemption label (default: the kind, capitalized word by word, followed by `-Exempt`). `existsCommand` is a non-empty list of strings.
- **FR-002**: When a change has governed paths, each listed kind needs at least one match that counts, or a valid exemption line `<exemptWith>: <reason>` with a reason of at least 10 characters. A missing kind makes the result `uncovered` (exit 1) and is listed in `missingReferences`. The spec reference rule is unchanged and still applies.
- **FR-003**: With `existsCommand`, each distinct cited id (at most 20 per kind) runs the command once, with the id appended as the last argument, without a shell, with a 10-second timeout and no inherited input. An id that starts with `-` is never passed: it is listed in `unresolvedReferences` with the reason. The command runs with the process environment, so the docs say that a pull request editing `.docguard.json` changes what runs. Exit 0: the id counts. Another exit: it is listed in `unresolvedReferences` and does not count. A command that cannot start or times out makes the result `inconclusive` (exit 2).
- **FR-004**: A pattern is refused when it is longer than 200 characters, does not compile, has a back-reference, or repeats a group (`*`, `+`, `{n,}`, `{n,m}`) whose body contains a quantifier or `|` (exponential backtracking). Adjacent unbounded quantifiers (`\w+\w+`, polynomial) are not refused. A refused pattern is never run: `specs require` is `inconclusive` (exit 2) with the reason, and guard reports SPR015 (Spec-Registry, warn, disposition `act`) at `.docguard.json`. As a second guard that does not depend on the check, matching runs in a separate process stopped after 5 seconds (the result is then `inconclusive`), line by line, each line cut at 1000 characters, at most 2000 lines.
- **FR-005**: The JSON result carries `trace`: `specIds`, `requirementIds` (cited as `<specId>#<REQ>`), `workItems` (by kind), and `tests` (`{ requirementId, file, line }` for each cited requirement, from the registry's test evidence).
- **FR-006**: `schemas/docguard-spec-first-result.schema.json` describes the `specs require --format json` result, and every status (covered, exempt, not-governed, uncovered, and inconclusive from each cause) carries every required field.
- **FR-007**: The config schema, `docs/configuration.md`, `docs/commands.md`, `docs-canonical/SECURITY.md` (the command runs a program the project names) and the CHANGELOG describe the key, the exits and the trace row.

## Success Criteria

- **SC-001**: The full suite passes by exit code.
- **SC-002**: A hermetic A/B against v0.51.0 on DocGuard and the local projects: no finding, verdict or exit code changes.

## Verification Notes

- **SC-001**: The full suite passed by exit code on 2026-12-02: 6080 tests, 6079 passed, 0 failed, 1 skipped (re-run after the review fixes). `tests/required-references.test.mjs` has 8 tests; on the base code the file cannot load, because `cli/scanners/spec-references.mjs` does not exist there.
- **SC-002**: A hermetic A/B against v0.51.0 over DocGuard and 26 local projects: no exit code or outcome changed. The only finding changes are spec 110's SPR012 (1, 6 and 20 on three projects), which is already on main; nothing comes from this spec.
