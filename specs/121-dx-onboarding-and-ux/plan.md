# Implementation Plan: Phase 3 Product, Onboarding & DX Overhaul

**Branch**: `feat/phase-3-dx-and-ux` | **Spec**: `specs/121-dx-onboarding-and-ux/spec.md`

1. Wire `--yes`/`-y`, `--baseline`, and Smart Mode `--write` + missing starter `CHANGELOG.md`/`DRIFT-LOG.md` scaffolds in `cli/docguard.mjs` and `cli/commands/init.mjs` (`FR-001`).
2. Add `--alcoa` flag and compact human summary in `cli/commands/score.mjs` (`FR-002`).
3. Create `cli/shared-state-paths.mjs`, integrate `resolveStatePath()` across all 9 state readers/writers with legacy fallback, and add `upgrade --consolidate-state [--write]` (`FR-003`).
4. Add `--warnings-exit-zero`, `--fail-on-warning`, and `enforcement.warningsExitZero` across `cli/enforcement.mjs`, `cli/commands/guard.mjs`, `cli/docguard.mjs`, and `schemas/docguard-config.schema.json` (`FR-004`).
5. Move reference prose from `AGENTS.md` to `docs/contributing-agents.md` and organize `docguard --help` into 3 tiers (`FR-005`, `FR-006`).
6. Add `tests/dx-onboarding-and-ux.test.mjs`, update docs/CHANGELOG/llms, run full verification, and commit cleanly on `feat/phase-3-dx-and-ux`.
