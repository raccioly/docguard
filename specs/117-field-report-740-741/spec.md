# Feature Specification: Field Report Fixes (Issues 740 and 741)

**Feature Branch**: `fix/740-741-field-report`

**Created**: 2026-12-13

**Status**: Active

**Spec ID**: `docguard.field-report-740-741`

**Lineage**: Issues 740 and 741, from an outside reporter on DocGuard 0.52.0, each item reproduced on main (804fcd8). Amends `docguard.product-secrets-fail` (spec 116) for demo values, and `docguard.language-registry` (spec 107) for Objective-C++ and the symbol-existence file list. The declaration reader that issue 740 asks for (its items 1 to 3) is spec 118.

**Input**: "PSR002 reports paths that exist; SEC001 fails a demo value; MET003 treats a dated handoff as a current claim; `@implements` tags in `.mm` files are not read and nothing says so; guard does not say that C++ and Swift claims were not checked."

## Problem

1. PSR002 (an instruction file points at a path that does not exist) is wrong in three shapes. It drops a backup suffix (`x.py.bak` becomes `x.py`). It reads "A/B" shorthand (`DESIGN.md/dry_run.py`) as one path. And it calls a sub-folder path missing (`Resources/bridge.py`) when a tracked file ends with it (`plugin/App/Resources/bridge.py`).
2. Since spec 116, SEC001 in product code fails the build. `export const PASSWORD = 'demo-studio';` in `demo/seed.mjs` fails it, although both the value and the place say "demo".
3. MET003 compares "34 tests passed." under `## Handoff (2026-12-01)` with today's suite, although a dated section records history.
4. The anchor scanner reads only extensions that have a lexer. Objective-C has none, so a `.mm` or `.m` file's `@implements` tag is skipped with no word, as is every other language without a lexer. The symbol-existence search uses a hand-kept file list that misses `.hpp`, `.hh`, `.cc`, `.cxx`, `.m` and `.mm`. The env scan reads no C, C++, Objective-C or Swift file.
5. Guard does not say that it does not read C++, Swift or Objective-C++ declarations, so an empty result reads as a clean one.

## User Scenarios & Testing

### User Story 1 - PSR002 reports only missing paths (Priority: P1)

**Independent Test**: the reporter's `CLAUDE.md`, with `scripts/tool_before_fix.py.bak`, `scripts/dry_run.py`, `DESIGN.md` and `plugin/App/Resources/bridge.py` present. Guard reports PSR002 only for `scripts/gone.py`. A missing `scripts/old.py.bak` is still reported, with its suffix.

### User Story 2 - A demo value in a demo place is a review signal (Priority: P1)

**Independent Test**: `PASSWORD = 'demo-studio'` in `demo/seed.mjs` is SEC001 at warn, low confidence, with the reason. The same value in `src/auth.js`, and a real-looking value in `demo/seed.mjs`, still fail.

### User Story 3 - History is not a current claim (Priority: P1)

**Independent Test**: "34 tests passed." under `## Handoff (2026-12-01)`, with 40 tests declared: no MET003. The same line under a following undated `## Status` heading at the same level: MET003.

### User Story 4 - No file type is skipped silently (Priority: P1)

**Independent Test**: `// @implements docs-canonical/REQUIREMENTS.md#FR-002` in `src/PanelView.mm` is listed by `docguard anchors`, like the same tag in `.cpp` and `.swift`. A tag in a code language the anchor scanner cannot read is reported (ANC012), never dropped. `getenv("X")` in C++ and `ProcessInfo.processInfo.environment["X"]` in Swift count as env reads.

### User Story 5 - Guard names what it did not verify (Priority: P1)

**Independent Test**: a project with C++ and Swift files: guard's `unanalyzed` lists them with `declarations` missing, and the text says documented symbols and values in them are not verified. A project with only JavaScript names none.

## Requirements

### Functional Requirements

- **FR-001**: A path pointer keeps its whole token. A file with a backup suffix (`.bak`, `.orig`, `.old`, `.tmp`, `.swp`, `.rej`, `.backup`, or `~`) after a known extension is a pointer with that suffix. A token whose last extension is unknown is not a pointer, and is never cut back to a shorter one.
- **FR-002**: An unresolved pointer with a segment before the last that has a known file extension (`DESIGN.md/dry_run.py`) is "A/B" shorthand, not a path: it is not reported.
- **FR-003**: An unresolved pointer that a tracked file's path ends with, at a segment boundary (`Resources/bridge.py` and `plugin/App/Resources/bridge.py`), resolves. A pointer that matches nothing is still PSR002.
- **FR-004**: SEC001 to SEC004 in product code is a warning (low confidence, `context: demo`) only when both the value and the place say demo. The value has a whole segment `demo`, `sample` or `test`. The path has a segment, or a file-name word, `demo` or `seed`, or the shared file-kind classifier calls it a fixture (a folder such as `fixtures`, `examples` or `samples`). Either signal alone keeps the error, so a real credential in a seed script, or a "demo" password in product code, still fails.
- **FR-005**: A metric occurrence under a heading that carries a date (`YYYY-MM-DD`) or names a record (`Handoff`, `History`, `Changelog`, `Release notes`, `Session log`) is history, and so is one under a deeper heading inside such a section. The next heading at the same or a higher level ends the section.
- **FR-006**: Objective-C (`.m`) reads with the C lexer and Objective-C++ (`.mm`) with the C++ lexer; the registry lists Objective-C++ as its own language.
- **FR-007**: The anchor scanner reports a tracked code file that carries an `@implements` or `@req` tag in a language it cannot read: ANC012 (warn, `act`), naming the language and the file count, so a skipped file type is never silent.
- **FR-008**: The symbol-existence search (`CODE_GLOBS`) is derived from the language registry. The env scan reads `getenv`, `std::getenv` and `secure_getenv` in C, C++, Objective-C and Objective-C++, and `ProcessInfo.processInfo.environment["X"]` in Swift.
- **FR-009**: Guard reports the tracked code languages whose declarations DocGuard does not read, so documented symbols and values in them are not verified. The language registry marks a language with a declaration reader (routes, entities, exports) as `structure: true`; the existing `unanalyzed` list gains the capability `declarations` for every other code language, and the text output adds one line naming them. It is a note, never a finding, and changes no exit code.
- **FR-010**: CHANGELOG, `docs-canonical/ARCHITECTURE.md` (the registry), the findings reference and the schema (`guard` result) describe the changes.

## Success Criteria

- **SC-001**: Every user story's test fails on main and passes after the change.
- **SC-002**: The full suite passes by exit code, and DocGuard's own guard exits as before.
- **SC-003**: A hermetic A/B against main on DocGuard and the local projects: every changed finding is one of the shapes above, reviewed.

## Verification Notes

- **SC-001**: `tests/field-report-740-741.test.mjs` has one test per user story (7 tests). All 7 failed on main 804fcd8 and pass on this branch.
- **SC-002**: The full suite (6,106 tests) passes, apart from one timing-sensitive benchmark test that passes on its own. DocGuard's own guard exits 2, as on main, and adds no finding; the stale README test count it reported on main is fixed.
- **SC-003**: A hermetic A/B against main 804fcd8 on DocGuard and 34 local projects: no exit code or outcome changed and no finding was added. Six MET003 findings were removed in two projects; each count sits under a dated heading (`## Validation — 2026-08-27`, `## Implementation preflight update (2026-10-29)`, a dated document title). One project's only count is now history, so Metrics-Consistency is not applicable there. In one Swift project, Environment changed from `partial` to `checked`, because Swift env reads are now read, with the same warning count.
