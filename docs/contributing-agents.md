---
title: Contributing Agents
parent: Reference
nav_order: 9
---

<!-- docguard:last-reviewed 2026-12-14 -->

# Contributing Agents — Reference Guide

This guide holds the extended command surface, machine-output contract details,
historical automation policies, and TestGuard claim-probing instructions for
DocGuard contributors. Keep `AGENTS.md` concise; consult this document when you
need full command or governance details.

## Command Surface Reference

`docguard --help` is the authoritative list of commands and flags:

- **The Daily 5**: `init` (`--write`, `--baseline`, `--yes`, `--skeleton`, `--wizard`, `--with <name>`), `guard` (`--warnings-exit-zero`, `--format json|sarif|junit`), `diff` (`--since <ref>`), `sync` (`--write`, `--tests`, `--since <ref>`), `score` (`--alcoa`, `--tax`, `--dora`, `--diff`, `--trend`).
- **Everyday Fix & AI Tools**: `diagnose`, `fix` (`--doc <name>`, `--auto`, `--write`), `generate` (`--plan`, `--spec <area>`), `mcp` (stdio or loopback HTTP; confined to served root and `--root`s), `watch`.
- **AI Navigation & Diagnostics**: `demo`, `agent` (`--task <text>`), `memory` (`--pack [--symbols]`, `--export`/`--consolidate aidlc`), `rules` (`--for <path>`), `explain` (`<CODE>`), `verify` (`--evidence`, `--semantic`, `--instructions`), `feedback`, `upgrade` (`--apply`, `--schema-only`, `--consolidate-state [--write]`).
- **Enterprise Governance & Lifecycle**: `ci`, `ratchet`, `report`, `policy`, `specs` (`--check|--write`, `preflight`, `approve`, `complete`, `require`, `reanchor`), `reconcile`, `retire`, `review` (`--accept`, `--prune`, `--suggest`), `anchors` (`accept`, `merge`), `trace` (`--reverse`, `--owners`, `--matrix`), `ignore`, plus machine-only `sensor --aidlc`.
- **`init --with <name>` scaffolders**: `agents`, `hooks`, `ci`, `badge`, `llms`, `publish`, `glossary`.
- **Deprecation aliases**: `setup` -> `init --wizard`; `audit` -> `guard` (permanent); `impact` -> `diff --since`.

## Consuming `docguard guard --format json`

`schemas/docguard-guard-result.schema.json` defines the JSON contract:

- Gate on `exitCode` (`0`, `1`, `2`, `3`, `4`) and `outcome` (`pass`, `warnings`, `errors`, `not-initialized`, `unexamined`, `undecided`), not on `status` or `errors` alone (`effectiveErrors` drives failures).
- Under `--warnings-exit-zero` or `"enforcement": { "mode": "strict", "warningsExitZero": true }`, advisory warnings exit `0` while keeping `outcome: "warnings"`. Under `--fail-on-warning`, warnings exit `1`.
- Inspect stderr for `docguard.repository-root-guidance` diagnostics when running from a nested package.
- Triage on `disposition`: `act` means DocGuard asserts a defect and names a fix; `escalate` is a signal requiring judgment before edits.
- Check `evidence.status` (`measured` with sample size `n` vs `not-measured`) and `parserTier` (`regex-fallback` / `fallback-language` mean partial source coverage).
- When `evidence.configured` is true, run `docguard verify --evidence --format json` first; when `agent --task` returns `selection.status: "abstained"`, fall back to direct repository discovery.

## Spec Kit Hooks & Extension Layout

`extensions/spec-kit-docguard/extension.yml` declares the extension hooks, AI skills (`extensions/spec-kit-docguard/skills/*/SKILL.md`), scripts (`extensions/spec-kit-docguard/scripts/bash/`), commands, and templates:

| Hook | Command | Required? |
|------|---------|-----------|
| `before_specify` | `speckit.docguard.brief` | Mandatory |
| `before_tasks` | `speckit.docguard.preflight` | Mandatory |
| `after_tasks` | `speckit.docguard.score` | Optional |
| `after_implement` | `speckit.docguard.guard`, then `speckit.docguard.complete` | Mandatory, then optional |
| `after_converge` | `speckit.docguard.complete` | Optional |

## Claim Probing (TestGuard)

`testguard.claims.json` declares behavioral claims and mechanical faults. Because `node --test` has no built-in JSON reporter, `tools/node-test-json-reporter.mjs` translates output per `testguard.config.json`:

```bash
npx testguard-cli@0.26.0 probe --changed origin/main
npx testguard-cli@0.26.0 gate --changed origin/main
```

If `~/.npmrc` sets `min-release-age`, use Homebrew `testguard probe` until the npm release satisfies the age window. Files only observable as subprocesses live in `testguard.ignore.json` with a documented alternative safeguard.

## Automated Agent Policy & Contributions

- `.jules/preflight.mjs` and `.github/scripts/jules-policy.mjs` enforce automated PR scope (`auto-merge.yml` only auto-merges green newly added `tests/<name>.test.mjs` files). Agents must not edit `.github/` or `.jules/` workflows without explicit confirmation.
- Report suspected false positives via `docguard feedback --code <CODE> --preview` with a synthetic failing example paired with a neighboring valid control.
