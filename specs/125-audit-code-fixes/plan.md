# Implementation Plan: Code Fixes From the 0.54 Audit

**Spec**: `specs/125-audit-code-fixes/spec.md` (`docguard.audit-code-fixes`)

## Summary

Fix the code, script and shipped-template findings of the 0.54 audit. Each fix starts with a test that fails on `main`. Three fixes change an exit code or CI behavior: `ci --threshold` usage errors, `ci` warnings in the GitLab component, and the pre-commit framework hooks.

## Technical Context

Node.js ESM CLI, Bash helper scripts and YAML templates. No new dependency and no new configuration key. Finding messages keep their text, because the baseline fingerprint includes the message.

## Project Structure

`cli/` (anchor cache, `ci`, hooks, help text), `schemas/` and its published copy `docs/schemas/`, `templates/`, `extensions/spec-kit-docguard/`, `.agent/`, `commands/`, `action.yml`, `.pre-commit-hooks.yaml`, `mcpb/`, `smithery.yaml`, and the tests in `tests/`.

## Approach

Each requirement gets a test that fails on `main` first, then the smallest change that makes it pass. No new dependency, no new configuration key and no change to finding messages (spec decision 4).

| FR | Change | Test |
|----|--------|------|
| FR-001 | `cli/scanners/anchor-cache.mjs`: `trackedStateFiles` drops the exempt paths, built from `STATE_FILES` canonical paths and `${STATE_DIR}/.gitignore` | `tests/audit-code-fixes.test.mjs`: consolidate, commit, run `anchors` with `CI` removed from the environment; then force the cache file into git |
| FR-002 | `schemas/docguard-config.schema.json` `profile.enum` and description | enum equals `Object.keys(PROFILES)`; `init --profile <p>` for all six validates against the schema and loads with `loadConfig({ throwOnError: true })` |
| FR-003 | `cli/commands/ci.mjs` threshold branch: `exitCode` 1 | `tests/trust-and-safety-fixes.test.mjs` asserts 1; the JSON field too |
| FR-004 | `extensions/spec-kit-docguard/scripts/bash/docguard-check-docs.sh`, `docguard-suggest-fix.sh` | run both on an exit-4 project and an exit-1 project; JSON parses; `build-extension` zip lists both |
| FR-005 | `templates/ci/gitlab-component.yml`, `templates/ci/github-actions.yml` comment | text assertions on the template |
| FR-006 | `.pre-commit-hooks.yaml`; "initialized" in `cli/commands/hooks.mjs` echo lines | both entries carry the flag; generated hook passes 0, 2 and 3 |
| FR-007 | `action.yml` output descriptions and an exit-3 branch | text assertions |
| FR-008 | `templates/AGENTS.md.template` | no `npx docguard ` line; `init` output equals the template |
| FR-009 | prose and comments in `cli/`, `templates/`, `extensions/`, `.agent/`, `commands/`; `cli/release-age.mjs` comment | a spelling guard over the shipped text, with an allowlist for decision 4 |
| FR-010 | `commands/*.md`, `.agent/commands/*.md`, `extensions/spec-kit-docguard/commands/*.md`, skills, autofix workflow, `mcpb/manifest.template.json`, `smithery.yaml` | grade table equals `getGrade`; flags in `init.md` and `guard.md` exist in `docguard <cmd> --help`; `.agent/` copies byte-identical; version and count assertions |
| FR-011 | `docs/schemas/*.json` copies | each file byte-identical to `schemas/` |

## Risks

- Respelled console text can break tests that pin it: update each test in the same change.
- Docs that quote changed output are left to the docs change and listed in the pull request.
- `docs/schemas/` is JSON under `docs/`. The docs change does not touch it.

## Verification

Full suite, guard on DocGuard against `main`, `node tools/budget.mjs ab`, and a hermetic A/B (a fresh `git archive` copy per CLI, run one after the other). The A/B diff compares code, severity, location and exit code apart from message text.
