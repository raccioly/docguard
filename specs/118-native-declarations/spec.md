# Feature Specification: Declarations from C and C++ (Native Declarations)

**Feature Branch**: `feat/118-native-declarations`

**Created**: 2026-12-13

**Status**: Active

**Spec ID**: `docguard.native-declarations`

**Lineage**: Issue 740, items 1 and 2, from an outside reporter who builds audio plug-ins (C++ with an Objective-C++ interface) and Mac tools (Swift). Item 4 and the `.mm` bug shipped in spec 117. Item 3 (plug-in parameters) is the follow-up FR-005. Builds on the opt-in tree-sitter tier of specs/070-requirement-anchors (FR-009) and on the Reference-Existence validator (REF001).

**Input**: "Read declarations from C++, Swift and Objective-C++, and flag documented symbols that do not exist; let the evidence file point at a value in source; recognize audio plug-in parameters."

## Decisions (2026-12-13, approved by the maintainer's standing instruction)

1. **Languages: C and C++ only**, on the tree-sitter grammars already vetted and pinned in `schemas/docguard-anchor-treesitter.manifest.json`. Swift and Objective-C need new vetted grammars and stay a follow-up.
2. **Parser only.** No pattern tier: a language without a parser stays under `unanalyzed`, so a result is never a guess.
3. **The tree-sitter tier stays opt-in** (`anchors.treeSitter.artifacts`). When it is off, guard's `unanalyzed` list keeps C and C++ under `declarations` and says which setting turns the reader on.
4. **Canonical documents only.** The check reads the documents `listCanonicalDocs` returns, not agent instructions, the constitution or other Markdown.

## What was true before

- No language had a check for a documented symbol that does not exist. REF001 reports a symbol that existed when the document was last changed and is gone now; a symbol that never existed (a typo, an invented name) was out of scope by design.
- C and C++ had vetted tree-sitter grammars, used only for anchor spans and fingerprints.
- `.docguard-evidence.json` read source values for Python only (`python-literal-count`).

## User Scenarios & Testing

### User Story 1 - A documented function that does not exist (Priority: P1)

The reporter's case: `src/GainParams.cpp` declares `kGain` and `applyGain`. `docs-canonical/ARCHITECTURE.md` says "`applyLimiter()` caps the output."

**Independent Test**: with the tier configured for C++, guard reports REF003 for `applyLimiter` (warn, disposition `escalate`). The control document, which names `applyGain()` and `kGain`, gets no finding. With the tier off, there is no REF003, and `unanalyzed` lists C++ under `declarations` with the setting that turns the reader on.

### User Story 2 - A documented value checked against the source (Priority: P2)

**Independent Test**: an evidence declaration names `src/GainParams.cpp`, the symbol `kGain` and field 3. "default {{value}} dB" with "default 3 dB" in the document is contradicted, because the source says `0.0f`. "default 0 dB" is verified. Fields 1 and 2 verify "-24" and "24". With the tier off, the declaration is inconclusive, never verified.

### User Story 3 - Audio plug-in parameters (Priority: P3, follow-up)

A JUCE `AudioParameterFloat("gain_db", …, NormalisableRange<float>(-24.0f, 24.0f), 0.0f)` read as a parameter fact (id, range, default), compared with the documented range and default. Not in this change: see Follow-ups.

### Edge Cases

- A name the code uses but does not declare, such as a library call (`juce::dsp::Gain`, `std::getenv`), exists: a whole-word match in any tracked code file of any language counts.
- A name that appears only in a C or C++ comment does not exist: in a parsed file only identifiers and string contents count.
- A C or C++ file that does not parse (an Objective-C header named `.h`) is read as plain words, so it can only make a symbol exist, never missing; the check is `partial` and names the count.
- `.m` and `.mm` files are never parsed with the C or C++ grammars.
- A qualified name whose leading namespace the project does not declare (`std::`, `juce::`) is an external name and is not reported.
- A project with no C or C++ file read by the tier gets no REF003.

## Requirements

- **FR-001**: A names reader, separate from the anchor declaration reader (whose spans and fingerprints are unchanged), returns for each parsed C or C++ file the names it declares (functions, prototypes, classes, structs, unions, enums and their members, typedefs, aliases, namespaces, variables and constants, fields, macros) and every identifier and string content it uses. `.c` files read with the C grammar; `.h` and the C++ extensions read with the C++ grammar when it is configured, else C.
- **FR-002**: A documented symbol is a code span in a canonical document in one of three forms: a call (`name()`), a C++ qualified name (`Type::name`, checked by its last segment when the project declares its first), or a `k`-prefixed constant (`kGain`). The name must be a compound identifier, as REF001 defines it. Plain words, `NAME_CASE` keys and `snake_case` ids are not symbols here: they are most often environment, configuration or parameter keys that live outside the code.
- **FR-003**: REF003 (warn, disposition `escalate`, confidence low) reports a documented symbol that no parsed C or C++ file declares or uses, that has no whole-word match in any other tracked code file, and that REF001 does not already report. It runs only when the tier is prepared with the `c` or `cpp` grammar and the project tracks at least one file it parses.
- **FR-004**: The evidence adapter `native-initializer` reads a C or C++ constant's initializer through the same tier: `path`, `symbol` and an optional `field` (zero-based position in a braced initializer). Number literals are normalized (`-24.0f`, `24.f`, `0x10`), strings and `true`/`false` are read as values, and anything else is inconclusive. It combines with `equals` only. With the tier off, or the grammar missing, the declaration is inconclusive with the reason.
- **FR-006**: Guard's `unanalyzed` list drops C and C++ from `declarations` only when the tier is prepared with their grammar. Otherwise the text line names the setting (`anchors.treeSitter.artifacts`) that turns the reader on.
- **FR-007**: The REF003 precision is measured on a labeled corpus of at least 30 REF003 findings plus clean controls, run with the real grammars, and the count and the Wilson 95% lower bound are recorded. REF003 is not added to the gating benchmark and stays a warning.

## Follow-ups (not requirements of this change)

- **Plug-in parameters** (issue 740, item 3): parameter facts (id, range, default) from JUCE `AudioParameterFloat`, AU and AAX parameter declarations, compared with the documented range and default. It builds on the same reader: a constructor call's arguments are already readable by position (FR-004).
- **Swift and Objective-C** (decision 1): each needs a grammar vetted and pinned under the manifest rules.
- **Struct field names** for `native-initializer` (`field: "def"` instead of a position).

The requirement numbers skip FR-005: it was the plug-in parameters requirement in the design draft, and the number is not reused.

## Success Criteria

- **SC-001**: The reporter's reproduction gives one REF003 (`applyLimiter`), and the controls (`applyGain()`, `kGain`, -24 to +24 dB, default 0) give none; the evidence declarations verify the controls and contradict 3 dB and ±12 dB.
- **SC-002**: Anchor spans and fingerprints are unchanged: the tree-sitter, oracle and volatile-anchor tests pass as before.
- **SC-003**: A hermetic A/B on DocGuard and local projects shows no change with the tier off, and a reviewed list of every REF003 with the tier on for the local projects that track C or C++ files.

## Verification Notes

- **SC-001**: `tests/native-declarations.test.mjs` (12 tests, all failing on a3528a8 before the change): the reporter's document gives one REF003, `applyLimiter`; the controls give none; the `native-initializer` declarations verify `gain_db`, -24 and 0, and contradict -12 dB and 3 dB; with the tier off they are inconclusive (`native-reader-not-configured`).
- **SC-002**: `ts-decls.mjs` is unchanged, and the child's anchor path is unchanged (the new modes answer before it). The tree-sitter, oracle and volatile-anchor tests pass with the vetted artifacts installed, with no test skipped.
- **SC-003**: A hermetic A/B against main a3528a8 on DocGuard and 34 local projects, each archived copy committed into a fresh git repository: with the tier off and with the tier injected into every project's config, 0 of 35 projects changed exit code, outcome, findings or validator verdicts. No local project tracks C or C++ files, and DocGuard's own are fixtures, so REF003 had nothing to read there; its behavior on C and C++ is measured by the labeled corpus (FR-007): 44 cases, 35 findings, 32 true and 3 false, precision 0.914, Wilson 95% lower bound 0.776.
