# Implementation Plan: Lifecycle Visibility and the Warning Gate

**Spec**: [spec.md](spec.md) (`docguard.lifecycle-visibility`)

| FR | Change |
|---|---|
| FR-001 | `cli/validators/spec-registry.mjs` SPR012 from the projection (`observed.taskCompletion`, the spec's status line); `cli/findings.mjs`. |
| FR-002 | `cli/commands/specs.mjs` `lifecycleSummary`, printed by `printResult` and carried in JSON. |
| FR-003, FR-004 | `cli/commands/specs.mjs` `approveAllPlan`, `completeAllPlan`; dispatch on `--all` with `--plan`; help text in `cli/docguard.mjs`. |
| FR-005 | `cli/commands/ci.mjs` closing line; `docs-canonical/CI-RECIPES.md`. |
| FR-006 | `cli/assessment.mjs` `blockedBy`; `cli/enforcement.mjs` `guardBlockedBy`; `cli/commands/guard.mjs`; `cli/commands/ci.mjs`; both result schemas. |
| FR-007 | `cli/commands/init.mjs` `scaffoldCI`. |
| FR-008 | CHANGELOG, `docs/commands.md`, `npm run docs:reference`, `npm run llms`. |

## Decisions

1. **A new code, not a stronger DLC002.** DLC002 asks a retirement question about any document; SPR012 says the registry and the spec disagree, which is the first thing to fix. Both may fire on the same spec: they ask for different actions.
2. **A warning with `act`, never a gate.** Gating codes need measured precision (30 labelled cases); SPR012 has none yet.
3. **`blockedBy` beside `outcome`.** A new `outcome` value would break pipelines that read it today.
4. **The ratchet only for a new workflow.** Rewriting an existing gate changes a project's CI behind its back.
