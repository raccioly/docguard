# Implementation Plan: Agent Approvals

**Spec**: [spec.md](spec.md) (`docguard.agent-approvals`)

## Summary

Record who approved and who completed a spec (a person or an agent), and let the project decide, per step, which kinds it accepts. The default accepts a person only, so nothing changes for a project that sets nothing.

## Technical Context

Node.js ESM CLI, no new dependency. The registry is `.docguard-specs.json`, validated by `cli/scanners/spec-registry.mjs` and re-projected after every write, so a new field must round-trip byte for byte. Config is `.docguard.json`, read leniently.

## Project Structure

New: `cli/scanners/spec-approvers.mjs`, `tests/agent-approvals.test.mjs`. Changed: `cli/scanners/spec-registry.mjs`, `cli/commands/specs.mjs`, `cli/validators/spec-registry.mjs`, `cli/writers/spec-outcomes.mjs`, `cli/findings.mjs`, `cli/docguard.mjs`, both schemas, the docs below.

## Changes

| FR | Change |
|---|---|
| FR-001 | `cli/scanners/spec-registry.mjs`: `validApprover`, the lifecycle and outcome key sets, the lifecycle spread, `canonicalOutcome`. |
| FR-002 | `cli/scanners/spec-approvers.mjs` (new): `approverPolicy(config)` and `checkApprover(projectDir, config, step, flags)`. |
| FR-003 | `cli/commands/specs.mjs`: `approveSpec`, `completeSpec`, `completeStale`, `reanchorSpec`, `prepareCompletion`; `cli/docguard.mjs` flag parsing and help. |
| FR-004 | `cli/commands/specs.mjs`: `approveAllPlan`, `completeAllPlan`, `printAllPlan`. |
| FR-005 | `cli/validators/spec-registry.mjs` SPR013; `cli/findings.mjs` SPC009 and SPR013. |
| FR-006 | Both schemas; `docs-canonical/DATA-MODEL.md`, `docs-canonical/SECURITY.md`; `docs/commands.md`, `docs/configuration.md`, `docs/GLOSSARY.md`; `extensions/spec-kit-docguard/commands/complete.md`. |
| FR-007 | CHANGELOG; `npm run docs:reference`; `npm run llms`. |

## Decisions

1. **Absent means person, and nothing writes the default.** If a default `{ kind: "person" }` were projected, every adopter's registry would differ from its projection after an upgrade (SPR001). A field written only on request keeps every registry byte-identical.
2. **One check for every command that records a judgment.** `approve`, `complete`, `complete --stale` and an attested `reanchor` all record what someone reviewed, so all four go through `checkApprover`. A plain `reanchor` moves a record by blob equality and records no judgment, so it records no approver.
3. **A bad policy fails closed.** A typo in `specs.approvers` must not quietly allow agents, or quietly forbid them. It blocks the command and names the key.
4. **SPR013 is a warning.** A policy can be narrowed after agents approved under a wider one. The record is still true, so it is reported for review, not gated.
5. **`--evidence` is a tracked project file.** The registry is committed and public in many projects. An absolute or outside path would leak a local path and could not be checked by anyone else.
6. **`person`, not `human`.** The glossary adds `person` and `approver`. `human` stays allowed in prose, because existing documents use it for other things.
