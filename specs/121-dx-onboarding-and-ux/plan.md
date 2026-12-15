# Implementation Plan: Phase 3 Product, Onboarding & DX Overhaul

**Branch**: `feat/phase-3-dx-and-ux` | **Spec**: `specs/121-dx-onboarding-and-ux/spec.md`

## Summary

Implement Day-1 Smart Mode onboarding (`init --write --baseline`, `-y`), gate full ALCOA+ tables behind `score --alcoa`, consolidate committed state files under `.docguard/` via `cli/shared-state-paths.mjs` and `upgrade --consolidate-state`, add `--warnings-exit-zero` / `enforcement.warningsExitZero`, reorganize `docguard --help` into three tiers, and trim `AGENTS.md` under 8 KB by extracting reference material to `docs/contributing-agents.md`.

## Technical Context

- **Language / Runtime**: JavaScript (ES modules), Node.js 18+, `node:test`.
- **Key Modules**: `cli/shared-state-paths.mjs`, `cli/commands/{init,score,guard,upgrade}.mjs`, `cli/docguard.mjs`, `cli/enforcement.mjs`, `schemas/docguard-config.schema.json`.

## Project Structure

- `cli/shared-state-paths.mjs`: single resolver for `.docguard/<name>` with legacy root fallback and migration planning.
- `tests/dx-onboarding-and-ux.test.mjs`: `@req`-tagged verification suite for `FR-001`..`FR-006` and `SC-001`..`SC-004`.

1. Wire `--yes`/`-y`, `--baseline`, and Smart Mode `--write` + missing starter `CHANGELOG.md`/`DRIFT-LOG.md` scaffolds in `cli/docguard.mjs` and `cli/commands/init.mjs` (`FR-001`).
2. Add `--alcoa` flag and compact human summary in `cli/commands/score.mjs` (`FR-002`).
3. Create `cli/shared-state-paths.mjs`, integrate `resolveStatePath()` across all 9 state readers/writers with legacy fallback, and add `upgrade --consolidate-state [--write]` (`FR-003`).
4. Add `--warnings-exit-zero`, `--fail-on-warning`, and `enforcement.warningsExitZero` across `cli/enforcement.mjs`, `cli/commands/guard.mjs`, `cli/docguard.mjs`, and `schemas/docguard-config.schema.json` (`FR-004`).
5. Move reference prose from `AGENTS.md` to `docs/contributing-agents.md` and organize `docguard --help` into four tiers (`FR-005`, `FR-006`).
6. Add `tests/dx-onboarding-and-ux.test.mjs`, update docs/CHANGELOG/llms, run full verification, and commit cleanly on `feat/phase-3-dx-and-ux`.
