# Feature Specification: Destructured Parameter Names in JSDoc

**Feature Branch**: `maint/2026-12-28`

**Created**: 2026-12-28

**Status**: Active

**Spec ID**: `docguard.destructured-param-names`

**Lineage**: Corrects CMT001 of `docguard.code-comment-integrity` FR-002, found by the release A/B of v0.56.0 before publication.

**Input**: "A JSDoc that documents a destructured property by its bare name is reported as a parameter that does not exist."

## Problem

`function f({ a, b } = {})` with `@param a` and `@param b` reports `b`. The first tag passes because it takes the position of the object parameter. Every later bare name is refuted, although it is a property in the signature. A release A/B on real projects found five such reports among six new CMT001 reports.

## User Scenarios & Testing

### User Story 1 - A documented destructured property is not drift (Priority: P1)

**Independent Test**: several bare property names of one destructured parameter, with and without a positional parameter before it, produce no CMT001. The controls: a name that is in no pattern is still reported, and so is a stale name on a function with no destructured parameter.

## Requirements

### Functional Requirements

- **FR-001**: CMT001 does not report a bare `@param` name that is a property key of a destructured object parameter of the function.
- **FR-002**: When a destructured object parameter has a rest element, CMT001 does not report a bare name, as it already does for a dotted name.

### Out of scope

- The local alias of a renamed property (`{ a: b }` documented as `b`). No report of it was seen.
- Python. It has no destructured parameters.

## Success Criteria

- **SC-001**: The tests for FR-001 and FR-002 fail on main and pass after the change. The controls pass on both.
- **SC-002**: The full suite passes by exit code.
- **SC-003**: A hermetic A/B against v0.55.0 shows no new CMT001 for a documented destructured property.

## Implementation Outcomes
