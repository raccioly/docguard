# Implementation Plan: Configurable Spec Roots

**Spec**: [spec.md](spec.md) (`docguard.spec-roots`)

## Summary

One resolver for spec folders, configured by `specKit.specRoots`, used by every consumer. Without the key, each consumer keeps its 0.51.0 rule.

## Technical Context

Node.js ESM CLI, no new dependency. Discovery is synchronous file-system reads. The registry and `trace` read specs through `detectSpecKit`, so they follow it.

## Project Structure

New: `cli/shared-spec-roots.mjs`, `tests/spec-roots.test.mjs`. Changed: the consumers listed in FR-004, `cli/commands/generate-as-built.mjs`, `cli/findings.mjs`, the config schema and docs.

## Changes

| FR | Change |
|---|---|
| FR-001, FR-002, FR-003 | `cli/shared-spec-roots.mjs`: `specRootConfig`, `specRoots(projectDir, config, rule)`, `specRootOf`, `isSpecArtifact`. |
| FR-004 | Each consumer calls the resolver; `config` is passed where a consumer did not take it. |
| FR-005 | `detectSpecNumberCollisions` per root. |
| FR-006 | `generate-as-built.mjs` target and `as-built.mjs` numbering. |
| FR-007 | SPK017 and SPK018 in `validateSpecKitIntegration` (`cli/scanners/speckit.mjs`); `cli/findings.mjs`. |
| FR-008 | Schema, `docs/configuration.md`, `docs-canonical/ARCHITECTURE.md`, CHANGELOG. |

## What stays, and why

- `cli/shared-file-kind.mjs` and `cli/validators/test-spec.mjs` treat a folder named `specs` or `spec` as test vocabulary (RSpec), and `cli/shared-ignore.mjs` decides whether a top-level `specs/` is documentation. These classify folder names, not spec roots.
- `cli/shared-glossary.mjs` and the second test in `metrics-consistency.mjs` already match a `specs` segment at any depth; they also accept the configured roots now.
- `cli/scanners/spec-registry.mjs` `specs` is a JSON key of the registry, not a folder.
- `decision-records.mjs` also walks `specs` for `*questions.md` together with `docs` and `aidlc`; with the key set, it walks the configured roots instead.

## Decisions

1. **Per-consumer defaults.** The 0.51.0 consumers disagree (discovery prefers `.specify/specs`, the gate reads only `specs`). Unifying them without the key would change results on a project with both folders, so the default keeps each rule; the key unifies them.
2. **`*` only, no `**`.** One level per wildcard keeps expansion bounded and predictable.
3. **Spec IDs are not derived here.** 0.51.0 has no default Spec ID (a spec without one is SPR002). Deriving one from the path, with the root, is issue 729.
4. **A separate `newSpecRoot`.** A glob cannot name one write target, so the target is its own key and must be one of the expanded roots.
