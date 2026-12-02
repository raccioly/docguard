# Implementation Plan: Required References and the Trace Row

**Spec**: [spec.md](spec.md) (`docguard.required-references`)

## Summary

`specFirst.references` adds required reference kinds to `specs require`, each with its own exemption line and an optional pipeline-supplied existence check. The JSON result gains one trace row tying the cited requirements to work items and tests.

## Technical Context

Node.js ESM CLI, no new dependency. Patterns come from configuration, so they are untrusted: Node's regular expressions backtrack, and no linear-time engine is available without a dependency, so the safe subset is enforced before a pattern runs. `existsCommand` runs through `spawnSync` with `shell: false`.

## Project Structure

New: `cli/scanners/spec-references.mjs`, `schemas/docguard-spec-first-result.schema.json`, `tests/required-references.test.mjs`. Changed: `cli/scanners/spec-first.mjs`, `cli/commands/specs.mjs`, `cli/validators/spec-registry.mjs`, `cli/findings.mjs`, the config schema and docs.

## Changes

| FR | Change |
|---|---|
| FR-001 | `referenceRules` in `cli/scanners/spec-references.mjs`. |
| FR-002, FR-003 | `checkReferences`; `checkSpecFirst` adds `referenceChecks`, `missingReferences`, `unresolvedReferences`; `printSpecFirst` prints each kind. |
| FR-004 | `unsafePatternReason`; SPR015 in `cli/validators/spec-registry.mjs`. |
| FR-005 | `traceRow` in `cli/scanners/spec-first.mjs`. |
| FR-006 | `schemas/docguard-spec-first-result.schema.json`. |
| FR-007 | Config schema, `docs/configuration.md`, `docs/commands.md`, `docs-canonical/SECURITY.md`, CHANGELOG. |

## Decisions

1. **A safe subset instead of a timeout.** A regular expression cannot be interrupted inside one `exec` call in Node, so a timeout would not stop catastrophic backtracking. The pattern is refused before it runs: back-references and quantifiers nested in a quantified group are the shapes that make matching super-linear.
2. **The id is one argument.** `existsCommand` is a list, never a string, and the id is appended as the last argument with no shell, so shell characters in a cited id are data.
3. **SPR015 lives in the Spec-Registry validator.** Guard has no spec-first validator; the registry validator already reports configuration it depends on (SPR013, SPR014).
4. **Each kind is required alongside the spec.** The issue asks for both; a team that wants only the work item keeps the spec rule satisfied with `Spec-Exempt`.
