# Feature Specification: Declarations from C, C++, Swift and Objective-C++ (Design)

**Feature Branch**: `fix/740-741-field-report`

**Created**: 2026-12-13

**Status**: Draft

**Spec ID**: `docguard.native-declarations`

**Lineage**: Issue 740, items 1 to 3, from an outside reporter who builds audio plug-ins (C++ with an Objective-C++ interface) and Mac tools (Swift). Item 4 of the issue (say what was not checked) and its `.mm` bug shipped in spec 117. Related: the env-var gap the issue links (#718), closed for C, C++, Objective-C and Swift by spec 117 FR-008. This spec is a design: it waits for the decisions listed under Open Decisions before any code.

**Input**: "Read declarations from C++, Swift and Objective-C++, and flag documented symbols that do not exist; let the evidence file point at a value in source; recognize audio plug-in parameters."

## What is true today

- No language has a check for a documented symbol that does not exist. A prose mention of a nonexistent function, such as `` `applyLimiter()` ``, passes for JavaScript too. The checks that do read code compare structured facts: routes, entities, exports and env vars in generated sections and as-built specs, for the languages marked `structure: true` in `cli/shared-languages.mjs`.
- C and C++ have vetted tree-sitter grammars in the opt-in tree-sitter tier (`schemas/docguard-anchor-treesitter.manifest.json`, specs 070 FR-009). Swift and Objective-C have none.
- `.docguard-evidence.json` reads source values for Python only (`python-literal-count`).
- Since spec 117, guard names C, C++, Objective-C++ and Swift under `unanalyzed` with `declarations`, so an empty result is not read as a clean one.

## User Scenarios (proposed)

### User Story 1 - A documented symbol that does not exist (Priority: P1)

**Independent Test**: `src/GainParams.cpp` declares `applyGain` and `kGain`. `docs-canonical/ARCHITECTURE.md` says "`applyLimiter()` caps the output." Guard reports a new code, at warn with disposition `escalate`, that `applyLimiter` is not declared in any source file. "`applyGain()` scales it" passes.

### User Story 2 - A documented value against the source (Priority: P2, follow-up)

**Independent Test**: an evidence entry names `src/GainParams.cpp`, the initializer of `kGain`, and its fourth field. The documentation says "default 3 dB" and the source says `0.0f`: the evidence check fails. "default 0 dB" passes.

### User Story 3 - Audio plug-in parameters (Priority: P3, follow-up)

**Independent Test**: a JUCE `AudioParameterFloat("gain_db", …, NormalisableRange<float>(-24.0f, 24.0f), 0.0f)` is read as a parameter fact (id, range, default), and the documented range and default are compared with it.

## Requirements (proposed)

- **FR-001**: A declaration reader per language returns `{ name, kind, file, line }` for classes, structs, functions, methods, constants and enum members. C and C++ use the vetted tree-sitter grammars. Swift and Objective-C++ follow the decision below.
- **FR-002**: A documented symbol is a code span in a canonical document that has a call form (`name()`), a qualified form (`Type::name`, `Type.name`) or a constant form (`kName`, `NAME_CASE`). Plain words are never symbols. A symbol that no reader declares is reported, but only when the project has at least one file in a language with a declaration reader. A symbol in a language without a reader is never called missing.
- **FR-003**: The new code is warn with disposition `escalate` until 30 labelled cases measure its precision (the rule for gating codes).
- **FR-004** (follow-up): an evidence adapter `native-initializer`, which reads a constant's initializer field by position or by name, through the same readers.
- **FR-005** (follow-up): parameter facts from JUCE, AU and AAX parameter declarations.

## Open Decisions (for the maintainer)

1. **Languages in the first step.**
   - (A) C and C++ only, on the grammars already vetted. Recommended: it adds no new artifact, and it covers the reporter's core code.
   - (B) Add Swift and Objective-C in the same step. This needs `tree-sitter-swift` and `tree-sitter-objc` grammar files vetted and pinned (about 1 to 3 MB of wasm each) under the same manifest rules.
2. **Parser or pattern for languages without a vetted grammar.**
   - (A) Parser only: a language without a grammar stays under `unanalyzed`. Recommended: the result is never a guess.
   - (B) A pattern tier for Swift (`func name(`, `struct Name`, `let kName`), marked `pattern` and low confidence.
3. **The tree-sitter tier is opt-in today.**
   - (A) Keep it opt-in; declarations read only where it is on, and `unanalyzed` says so otherwise. Recommended for the first step.
   - (B) Turn it on by default for C and C++ declaration reading.
4. **Which documents are read.** Canonical documents only (recommended), or every tracked Markdown file.

## Success Criteria

- **SC-001**: The reporter's reproduction gives one finding (`applyLimiter`), and the control (`applyGain`, `kGain`) gives none.
- **SC-002**: A hermetic A/B on DocGuard and local projects shows no new finding outside canonical documents and no change in exit codes.
- **SC-003**: The reporter tests a branch on a real C++ plug-in project (offered in issue 740).

## Verification Notes

- **SC-001**: not started; waits for the Open Decisions.
- **SC-002**: not started.
- **SC-003**: not started.
