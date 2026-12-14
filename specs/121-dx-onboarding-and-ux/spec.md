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

Running `docguard score` in a standard repo prints a 1-line ALCOA+ summary unless `--alcoa` or `enterprise` profile is enabled, and `docguard --help` groups commands into three tiers.

### User Story 3 - Consolidated State & Warning Exit

Running `docguard upgrade --consolidate-state --write` moves committed state files under `.docguard/` with root fallback, while `docguard guard --warnings-exit-zero` exits 0 on advisory warnings.

## Functional Requirements

- **FR-001 (Day-1 Smart Onboarding)**: Support `--yes`/`-y` and `--baseline` on `init`; in Smart Mode, `init --write` runs `generate --plan --write` plus missing `CHANGELOG.md`/`DRIFT-LOG.md` scaffolds, and `init --baseline` captures a baseline after setup while preserving Smart Mode preview when `--write` is absent.
- **FR-002 (ALCOA+ behind `--alcoa`)**: Keep ALCOA+ computed in JSON/report/MCP outputs, render only a 1-line summary in default human `score` output, and display the full ALCOA+ table under `--alcoa` or `profile: "enterprise"`.
- **FR-003 (`.docguard/` State Consolidation)**: Provide `cli/shared-state-paths.mjs` (`STATE_FILES`, `resolveStatePath`, `planStateConsolidation`, `applyStateConsolidation`), wire `resolveStatePath` across the 9 committed state file readers/writers with root-legacy fallback, and expose `docguard upgrade --consolidate-state [--write]`.
- **FR-004 (Guard Warning Exit Ergonomics)**: Support `--warnings-exit-zero`, `enforcement.warningsExitZero`, and `--fail-on-warning` in `cli/enforcement.mjs`, `cli/commands/guard.mjs`, `cli/docguard.mjs`, and `schemas/docguard-config.schema.json`.
- **FR-005 (Concise `AGENTS.md`)**: Keep repository `AGENTS.md` under 8,000 bytes (~2k tokens) while extracting detailed command/schema/TestGuard reference prose into `docs/contributing-agents.md`.
- **FR-006 (3-Tier `--help` Surface)**: Reorganize `docguard --help` into Everyday Core (`The Daily 5` + fix/AI tools), AI Navigation & Diagnostics, and Enterprise Governance & Lifecycle while preserving every subcommand name and documenting `--alcoa`, `--warnings-exit-zero`, `--yes`, and `--consolidate-state`.

## Success Criteria

- **SC-001**: `docguard init --write --baseline` produces an immediately passing or baselined Day-1 repository layout in one command.
- **SC-002**: Default `docguard score` output omits the FDA Data Integrity Framework table while `--alcoa` and JSON/MCP outputs keep full fidelity.
- **SC-003**: `docguard upgrade --consolidate-state --write` moves legacy root state dotfiles into `.docguard/` without breaking `guard`, `specs`, `anchors`, or `ratchet`.
- **SC-004**: Repository `AGENTS.md` < 8,000 bytes and full test suite + `npm run fuzz` + `docguard guard` (0 errors) pass.

<!-- docguard:implementation-outcomes:start -->
## Implementation Outcomes

- `a2e934520b72c94139486120f19d3b03404477b0` — Verified against tests, parser fuzzing, benchmarks, and guard on PR #746 Evidence: `cli/shared-state-paths.mjs`, `docs-canonical/ARCHITECTURE.md`, `tests/dx-onboarding-and-ux.test.mjs`. Accepted deviations: none. Successor: none. Recorded by: agent (, g). Blobs: `cli/shared-state-paths.mjs`=`c773bd51ca55d835d5a28ac27e476be3702f7c70`, `docs-canonical/ARCHITECTURE.md`=`e4d2b3f07571e7205a62de475745c5eb473ed7f8`, `tests/dx-onboarding-and-ux.test.mjs`=`028ec4d7ee526f9670a20e67f9a12aa27c6a958f`.
<!-- docguard:implementation-outcomes:end -->
