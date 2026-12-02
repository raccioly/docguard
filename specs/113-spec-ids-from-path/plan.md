# Implementation Plan: Spec IDs from the Folder

**Spec**: [spec.md](spec.md) (`docguard.spec-ids-from-path`)

## Summary

An opt-in rule, `specRegistry.idFrom: "path"`, gives a spec without a `**Spec ID**` line an ID from its folder. One resolver answers every "what is this spec's ID" question.

## Technical Context

Node.js ESM CLI, no new dependency. The registry is re-projected after every write and compared byte for byte, so the new `idSource` field is written only for a derived ID. Built on spec 112's roots: the folders a `*` matched become ID segments.

## Project Structure

New: `cli/scanners/spec-ids.mjs`, `tests/spec-ids-from-path.test.mjs`. Changed: `cli/shared-spec-roots.mjs` (`specRootWildcards`), `cli/scanners/spec-registry.mjs`, `cli/scanners/requirement-docs.mjs`, `cli/scanners/spec-first.mjs`, `cli/commands/retire.mjs`, `cli/commands/specs.mjs`, `cli/validators/spec-registry.mjs`, `cli/findings.mjs`, both schemas, docs.

## Changes

| FR | Change |
|---|---|
| FR-001, FR-009 | `specIdRule` in `cli/scanners/spec-ids.mjs`; SPR014 in `cli/validators/spec-registry.mjs`. |
| FR-002 | `deriveSpecId`, with `specRootWildcards` from `cli/shared-spec-roots.mjs`. |
| FR-003, FR-004, FR-007 | `resolveSpecId` and `contentMatchesEntry`, used by the registry projection, the trusted-lifecycle checks, preflight, requirement documents, the spec-first gate and `retire`. |
| FR-005 | The registry's existing duplicate check, with "derived from the folder" in the message. |
| FR-006 | `specs --check` text and `derivedIds` in JSON. |
| FR-008 | Schemas, `docs/configuration.md`, `docs-canonical/DATA-MODEL.md`, CHANGELOG. |

## Decisions

1. **Several roots: the `*` folders become segments.** The issue leaves open what prefix to use with several roots. A per-root prefix map would need a key per area. Using the folder each `*` matched (`docs/features/billing/specs` under `docs/features/*/specs` gives `billing`) needs none, and keeps two areas that both start at `001` apart. `idPrefix` then names the repository.
2. **Recorded IDs are kept by path.** Immutability means a changed prefix must not rename recorded specs. The registry marks a derived ID with `idSource: "path"`, and the resolver keeps it while the path is the same. A folder rename is a new path, so it is visible: the old ID must be retired, as the issue asks.
3. **A collision is the existing SPR002.** SPR002 already blocks `specs --write` for a duplicate ID, so a derived collision uses it, with "derived from the folder" in the message.
