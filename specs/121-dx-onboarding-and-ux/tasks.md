# Tasks: Phase 3 Product, Onboarding & DX Overhaul

**Spec**: `specs/121-dx-onboarding-and-ux/spec.md`
**Plan**: `specs/121-dx-onboarding-and-ux/plan.md`

- [x] T001 FR-001: Support `--yes`/`-y`, `--baseline`, and Smart Mode `--write` onboarding in `cli/docguard.mjs` and `cli/commands/init.mjs`.
- [x] T002 FR-002: Move ALCOA+ table behind `--alcoa` in human `score` output while preserving JSON/report/MCP fidelity (`cli/commands/score.mjs`, `cli/docguard.mjs`, `tests/commands.test.mjs`).
- [x] T003 FR-003: Create `cli/shared-state-paths.mjs`, wire `resolveStatePath` across state readers/writers, and add `upgrade --consolidate-state [--write]`.
- [x] T004 FR-004: Add `--warnings-exit-zero`, `enforcement.warningsExitZero`, and `--fail-on-warning` support across `cli/enforcement.mjs`, `cli/commands/guard.mjs`, `cli/docguard.mjs`, and `schemas/docguard-config.schema.json`.
- [x] T005 FR-005 FR-006: Trim `AGENTS.md` under 8 KB (moving reference guide to `docs/contributing-agents.md`) and reorganize `docguard --help` into four tiers.
- [x] T006 SC-001..SC-003: Add `tests/dx-onboarding-and-ux.test.mjs`, update docs/CHANGELOG/llms.
- [ ] T007 FR-001 FR-003 FR-005 SC-004: Complete review remediations (`init --baseline` preservation/gap guard, complete `.docguard/` consolidation across git history, restored `AGENTS.md` rules, banner alignment) and obtain maintainer approval/completion sign-off.
