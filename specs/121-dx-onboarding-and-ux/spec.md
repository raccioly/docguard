# Feature Specification: Phase 3 Product, Onboarding & DX Overhaul

**Spec ID**: `docguard.dx-onboarding-and-ux`
**Status**: Active
**Created**: 2026-12-14

## Overview

Make DocGuard dramatically friendlier on Day 1 without sacrificing enterprise governance depth: support `init --write` / `--yes` / `--baseline` end to end in Smart Mode, declutter default `score` output by gating full ALCOA+ tables behind `--alcoa` (or `enterprise` profile), consolidate committed state files under `.docguard/` with backwards-compatible fallback and `upgrade --consolidate-state`, expose explicit `--warnings-exit-zero` and `--fail-on-warning` ergonomics on `guard`, trim repository `AGENTS.md` under 8 KB by moving reference material to `docs/contributing-agents.md`, and group `docguard --help` into Everyday Core vs AI Navigation vs Enterprise Governance tiers.

## User Scenarios & Testing

### User Story 1 - Day-1 Onboarding

Running `docguard init --write --baseline` in a fresh repo scans code, writes canonical docs plus starter `CHANGELOG.md` and `DRIFT-LOG.md`, and writes a baseline cleanly.

### User Story 2 - Compact Score & Tiered Help

Running `docguard score` in a standard repo prints a 1-line ALCOA+ summary unless `--alcoa` or `enterprise` profile is enabled, and `docguard --help` groups commands into four tiers.

### User Story 3 - Consolidated State & Warning Exit

Running `docguard upgrade --consolidate-state --write` moves committed state files under `.docguard/` with root fallback, while `docguard guard --warnings-exit-zero` exits 0 on advisory warnings.

## Functional Requirements

- **FR-001 (Day-1 Smart Onboarding)**: Support `--yes`/`-y` and `--baseline` on `init`; in Smart Mode, `init --write` runs `generate --plan --write` plus missing `CHANGELOG.md`/`DRIFT-LOG.md` scaffolds; `init --baseline` preserves any existing baseline unless `--force` is given, evaluates `guard` with `baseline: false`, and refuses to write when coverage gaps exist.
- **FR-002 (ALCOA+ behind `--alcoa`)**: Keep ALCOA+ computed in JSON/report/MCP outputs, render only a 1-line summary in default human `score` output, and display the full ALCOA+ table under `--alcoa` or `profile: "enterprise"`.
- **FR-003 (`.docguard/` State Consolidation)**: Provide `cli/shared-state-paths.mjs` (`STATE_FILES`, `resolveStatePath`, `planStateConsolidation`, `applyStateConsolidation`, `findDuplicateStateFiles`), wire `resolveStatePath` and cross-consolidation git history fallbacks across all readers/writers (`generate-as-built`, `evidence`, `task-context`, `spec-registry`, `revision-anchor`, `anchor-lock`, `ratchet`, `ci`, `init`, `guard`), track `.docguard/.gitignore` (`!.gitignore` + state files), update `.gitattributes` on consolidation, warn when duplicate state files exist, and expose `docguard upgrade --consolidate-state [--write]`.
- **FR-004 (Guard Warning Exit Ergonomics)**: Support `--warnings-exit-zero`, `enforcement.warningsExitZero`, and `--fail-on-warning` in `cli/enforcement.mjs`, `cli/commands/guard.mjs`, `cli/docguard.mjs`, and `schemas/docguard-config.schema.json`.
- **FR-005 (Concise `AGENTS.md`)**: Keep repository `AGENTS.md` under 8,000 bytes (~2k tokens) while retaining critical governance rules (`merge=union`, `CODEOWNERS`, `reanchor`/SPR008, `agent --task`, `retire --plan`, `TEST_CEILING_MS`, claim probing) and linking `docs/contributing-agents.md`.
- **FR-006 (4-Tier `--help` Surface)**: Reorganize `docguard --help` into four tiers (The Daily 5, Everyday Fix & AI Tools, AI Navigation & Diagnostics, and Enterprise Governance & Lifecycle) while preserving every subcommand name, aligning the banner edge cleanly, and documenting `--alcoa`, `--warnings-exit-zero`, `--yes`, and `--consolidate-state`.

## Success Criteria

- **SC-001**: `docguard init --write --baseline` produces an immediately passing or baselined Day-1 repository layout while preserving existing baselines and refusing coverage gaps.
- **SC-002**: Default `docguard score` output omits the FDA Data Integrity Framework table while `--alcoa` and JSON/MCP outputs keep full fidelity.
- **SC-003**: `docguard upgrade --consolidate-state --write` moves legacy root state dotfiles into `.docguard/` cleanly across `generate --spec`, `guard`, `agent --task`, `specs --check`, `ratchet --base`, and `anchors accept --gitattributes`.
- **SC-004**: Repository `AGENTS.md` < 8,000 bytes (unit-checked) and full test suite + `npm run fuzz` + `docguard guard` pass (verified by CI / full-suite run, not unit `@req` tags).
