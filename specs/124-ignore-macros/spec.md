# Feature Specification: Macros the C and C++ Reader Ignores

**Feature Branch**: `feat/124-ignore-macros`

**Created**: 2026-12-15

**Status**: Active

**Spec ID**: `docguard.ignore-macros`

**Lineage**: Item 1 of the reporter's trial of spec 118 (`docguard.native-declarations`) on issue 740, 2026-12-14. Spec 123 (`docguard.native-trial-fixes`) fixed items 2 and 3 and left item 1 for a maintainer decision. Amends `docguard.requirement-anchors` FR-009 (the tree-sitter tier) for C and C++ only.

**Input**: "12 of 34 files did not parse, and they are the core of the plug-in. Each of these fails on its own: `class Gain { static Gain* AAX_CALLBACK Create(); };`, `class Gain { ~Gain() AAX_OVERRIDE; };`, `Gain* AAX_CALLBACK Gain::Create() { return new Gain(); }`. A list of macros to ignore in the config would cover AAX."

## Problem

The tree-sitter tier parses source text as written. It does not run the preprocessor. An SDK macro that expands to a calling convention or a specifier (`AAX_CALLBACK`, `AAX_OVERRIDE`) is an unknown word between a type and a name, so the C and C++ grammars report a syntax error. A file with a syntax error is read as plain words: REF003 reports `partial`, a name left only in a comment counts as present, the `native-initializer` adapter answers `inconclusive`, and anchors in the file fall back to the pattern tier. In a plug-in built on such an SDK, most core files are in this state.

## Decisions (2026-12-15, the maintainer's decision on issue 740, item 1)

1. **A configuration key, option 1 of the plan comment on issue 740.** `anchors.treeSitter.ignoreMacros` is a list of macro names. DocGuard replaces each one with spaces before parsing. Option 2 (blank an all-caps word near a parse error, then parse again) is the pattern guessing that spec 118 decision 2 ruled out. Option 3 (shipped presets for AAX, JUCE and VST3) is a follow-up if more SDKs report the problem.
2. **C and C++ only.** Macros are a preprocessor feature. A Go, Rust or Java identifier with the same spelling is code, so files read with any other grammar are never changed.
3. **Only identifier tokens are blanked.** DocGuard's C and C++ pattern lexer finds them. Comments, string and character literals, raw strings and preprocessor lines (`#define AAX_CALLBACK`, `#ifdef AAX_OVERRIDE`) are kept as written, so a macro's own definition still reads as a definition.
4. **Columns are kept.** Each blanked name becomes the same number of spaces. Names are ASCII identifiers, so every other character keeps its line, column and byte offset, and every location DocGuard reports stays exact.
5. **An invalid value is a configuration error with exit code 1, like every other configuration error.** It stops every command, whether or not the tier is on. Exit code 2 was considered and rejected (2026-12-15, the maintainer's correction): for `guard` it means "warnings only", so a script could not tell a broken configuration from a run with warnings.
6. **The key without `artifacts` is valid and has no effect.** It is checked anyway, so a mistake is found before the tier is turned on.
7. **The anchor cache knows the list.** A non-empty list is part of the anchor cache identity, so a change to it parses the C and C++ files again. The tier label recorded in each anchor (`treesitter@<hash>`) is unchanged, so anchors in other languages do not change.

## User Scenarios & Testing

### User Story 1 - SDK macros no longer stop a file from parsing (Priority: P1)

**Independent Test**: each of the three reporter snippets is read with the tree-sitter tier for C and C++. Without the key, the file does not parse. With `"ignoreMacros": ["AAX_CALLBACK", "AAX_OVERRIDE"]`, it parses. For REF003, a name that survives only in a comment of such a file is reported with the key and not without it. The `partial` note still names a file that fails for another reason (an unlisted macro).

### User Story 2 - Every reader sees the same source (Priority: P1)

**Independent Test**: with the key set, the C and C++ names reader (REF003), the anchor resolver and the `native-initializer` adapter each read a file that uses the listed macros: each parses it. A Go file that contains the same word is passed to its grammar unchanged.

### User Story 3 - A wrong value is a clear configuration error (Priority: P1)

**Independent Test**: `.docguard.json` sets `ignoreMacros` to a string, a list with a number, a list with `""`, a list with `AAX-CALLBACK`, and a list of 1,001 names. Each makes `docguard guard` exit 1, as every other configuration error does, with one message that names the key and the problem. `loadConfig(dir, { throwOnError: true })` throws `ConfigError`. No command crashes or prints a stack trace.

### Edge Cases

- A listed name inside a comment, a string, a raw string or a preprocessor line is kept.
- A listed name that is part of a longer identifier (`AAX_CALLBACK_TYPE`) is kept: only whole identifier tokens match.
- A function-like macro (`AAX_DEPRECATED("use X")`): blanking the name leaves the arguments. This key does not cover it (a follow-up).
- A file the pattern lexer cannot read is passed unchanged. It then fails to parse as before, and REF003 reports `partial`.
- Adding or changing the key changes the parse of C and C++ files that contain a listed name. Their tree-sitter fingerprints can change, so anchors in those files may need `docguard anchors accept`.
- The same name listed twice is kept once.

## Requirements

### Functional Requirements

- **FR-001**: `.docguard.json` accepts `anchors.treeSitter.ignoreMacros`: an array of at most 1,000 strings, each a C identifier (`^[A-Za-z_][A-Za-z0-9_]*$`) of at most 128 characters. Anything else is a configuration error with a message that names the key and the problem, and the exit code of every other configuration error (1).
- **FR-002**: Before the tree-sitter tier parses a C or C++ file, each identifier token whose text is a listed name is replaced with spaces of the same length. Comments, literals and preprocessor lines are kept. Files in other languages are never changed.
- **FR-003**: The replacement happens in the one function every reader uses to parse (`treeSitterBatch`), so REF003's names reader, the anchor resolver and the `native-initializer` adapter parse the same text.
- **FR-004**: A non-empty list is part of the anchor cache identity. Without the key, the identity, the tier label and every result are as before.
- **FR-005**: `docs/configuration.md` documents the key and the setup note (only the C and C++ grammars are needed). The findings reference and CHANGELOG describe the change.

## Success Criteria

- **SC-001**: Each user story's test fails on main and passes after the change.
- **SC-002**: The full suite passes by exit code, and DocGuard's own guard exits as before.
- **SC-003**: A hermetic A/B against main on DocGuard and the local projects: no exit code or finding changes (no project sets the key).

## Follow-ups

- Shipped presets (`"ignoreMacros": ["@aax"]`) if other SDKs report the same problem.
- Function-like macros: a form that also drops the argument list.

## Verification Notes

- **SC-001**: `tests/ignore-macros.test.mjs` has 17 tests. Against main with a stub module, the 15 behavior tests failed and the 2 controls passed: the configuration accepts a valid list, and other configuration errors exit 1. All 17 pass on this branch. Each of the three reporter snippets fails to parse without the key and parses with it. REF003 reports the name left only in a comment, and the `partial` note still names a file with an unlisted macro. The `native-initializer` adapter moves from `inconclusive` to `verified-within-scope`. The anchored C++ function moves to the tree-sitter tier at lines 4 to 6, with the same tier label. The Go anchor that uses the same word does not change, and turning the list on or off is never answered from a stale cache.
- **SC-002**: The full suite passes by exit code (6,191 tests on the closed tree). DocGuard's own guard exits 2, as on main a54cc00, with the same 55 findings; only the FRS002 commit counts differ, by this branch's own commits. `tools/budget.mjs ab` against main passes every metric.
- **SC-003**: A hermetic A/B against main 3772b8a on 62 local projects, DocGuard included (a fresh `clone --local` per CLI, one project at a time): no exit code and none of the 4,610 findings changed. No project sets the key.
