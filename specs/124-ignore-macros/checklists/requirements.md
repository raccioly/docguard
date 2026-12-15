# Specification Quality Checklist: Macros the C and C++ Reader Ignores

**Spec**: [../spec.md](../spec.md)

- [x] Each requirement is testable and has an independent test in a user story.
- [x] The maintainer's decision is recorded with its date and the options it rejected.
- [x] Without the new key nothing changes: no exit code, finding, cache identity or tier label.
- [x] Every reader of the parser is named and tested (names, anchors, `native-initializer`).
- [x] The limits of the key (function-like macros, no presets) are named as follow-ups.
- [x] Success criteria are measurable (tests red on main, suite green, A/B reviewed).
