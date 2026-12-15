# Feature Specification: Native Trial Fixes (Issue 740 Trial Report)

**Feature Branch**: `maint/2026-12-14`

**Created**: 2026-12-14

**Status**: Active

**Spec ID**: `docguard.native-trial-fixes`

**Lineage**: The reporter's trial of spec 118 (`docguard.native-declarations`) on a real audio plug-in, posted on issue 740 on 2026-12-14. Amends `docguard.native-declarations` (FR-002, the forms REF003 checks) and `docguard.field-report-740-741` (FR-008, C-family env reads). The trial's item 1 (SDK macros such as `AAX_CALLBACK` stop a file from parsing) asks for a new configuration key. It is out of scope here and waits for a maintainer decision on the issue.

**Input**: "`Prepared::RewindAll()` is flagged; `Prepared::Rewind()` is not, although `Prepared` is declared in the project and `Rewind` exists nowhere. `std::getenv(\"HOME\")` is reported as an undocumented environment variable."

## Problem

1. REF003 applies REF001's compound-name rule to every form. A qualified name whose type the project declares (`Prepared::Rewind()`) already shows that it is code, but a one-word member is never checked. A misspelled or removed one-word method is not reported.
2. The environment checks drop operating-system variables (`HOME`, `PATH`, `TMPDIR` and others) from the documentation side only. A read of one of them in code is therefore always "used but not documented" (ENV003), in every language, and documenting it does not help. Spec 117 made C and C++ `getenv` reads visible, so the gap now shows in C++ projects too. `docguard diff` has the same gap.

## User Scenarios & Testing

### User Story 1 - A one-word member of a declared type is checked (Priority: P1)

**Independent Test**: with the tree-sitter tier on, `struct Prepared { void RewindAll(); };` and a canonical document that names `Prepared::Rewind()` and `Prepared::RewindAll()`: REF003 reports `Rewind`. The controls stay silent: `Prepared::RewindAll()` (declared), `std::move()` (a scope the project does not declare), and a bare one-word call `free()` (the compound rule still holds for calls).

### User Story 2 - Operating-system variables are not undocumented configuration (Priority: P1)

**Independent Test**: `std::getenv("HOME")` and `std::getenv("API_URL")` in C++, with an `ENVIRONMENT.md` that documents neither: ENV003 names `API_URL` and not `HOME`. The same holds for `process.env.PATH` in JavaScript and `os.getenv("TMPDIR")` in Python. `NODE_ENV` read in code and not documented is still reported. `docguard diff` does not list `HOME` as in code but not in the docs.

## Requirements

### Functional Requirements

- **FR-001**: REF003 checks the member of a qualified name (`Type::name`) whose first segment is non-empty, whatever its shape, because the `::` syntax shows it is code. The scope rule is unchanged: a name whose first segment the project does not declare is external and is not checked. A bare call (`name()`) and a global-scope name (`::name`) keep REF001's compound-name rule.
- **FR-002**: One list of operating-system environment variables, exported from `cli/shared-source.mjs`, replaces the two copies in `cli/validators/environment.mjs` and `cli/commands/diff.mjs`. ENV003 and `docguard diff` skip these names on the code side as they already do on the documentation side. A project whose only env reads are system variables has nothing for ENV003 to assess. `grepEnvUsage` is unchanged, so `generate` and the as-built scan still see every read.
- **FR-003**: CHANGELOG and the findings reference describe the changes.

## Success Criteria

- **SC-001**: Each user story's test fails on main and passes after the change.
- **SC-002**: The full suite passes by exit code, and DocGuard's own guard exits as before.
- **SC-003**: A hermetic A/B against main on DocGuard and the local projects: every changed finding is one of the shapes above, reviewed.

## Implementation Outcomes

- **SC-001**: `tests/native-trial-fixes.test.mjs` (the `nativeRefs()` unit test and the four environment tests) and the two REF003 parse cases in `tests/native-declarations.test.mjs`: all six behavior tests failed on main f7c84a3 and pass on this branch. The two controls (the system-variable list, a declared one-word member) pass on both.
- **SC-002**: The full suite (6,174 tests) passes by exit code. DocGuard's own guard exits 2, as on main. `npm run budget` against main passes every metric.
- **SC-003**: A hermetic A/B against main f7c84a3 on DocGuard and 62 local projects (fresh `clone --local` per CLI, run one at a time): no exit code changed, and one finding changed in one project. Its ENV003 message dropped `PATH`, a read of an operating-system variable (FR-002), and keeps the two application variables. No REF003 changed: no local project turns on the tree-sitter tier.
