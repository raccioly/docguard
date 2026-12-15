# Environment

<!-- docguard:quality negation-load off — an environment doc precisely describes the ABSENCE of requirements (no install step, no database, no credential for the CLI); the prohibitive phrasing is accurate and intentional, not sloppy writing -->

<!-- docguard:version 0.17.0 -->
<!-- docguard:status active -->
<!-- docguard:last-reviewed 2026-12-15 -->

> The DocGuard CLI needs no environment variables. Five optional ones exist: `DOCGUARD_API_KEY` and `DOCGUARD_ALLOWED_HOSTS` for the HTTP MCP server, `DOCGUARD_BIN` for the DocGuard AI-DLC sensor wrapper, `DOCGUARD_SPECIFY_TIMEOUT_MS` for the calls `docguard init` and `docguard upgrade --apply` make to the `specify` CLI, and `DOCGUARD_NO_UPDATE_HINT` to silence the version-age note. DocGuard has a single optional-load npm dependency (`@babel/parser`) and optionally uses the developer's own `python3`; everything else is Node.js built-ins.

| Metadata | Value |
|----------|-------|
| **Status** | ![Status](https://img.shields.io/badge/status-active-brightgreen) |
| **Version** | `0.17.0` |

---

## Prerequisites

| Tool | Version | Installation |
|------|---------|-------------|
| Node.js | ≥18.0.0 | [nodejs.org](https://nodejs.org) |
| npm | ≥8 | Included with Node.js |
| Git | Any | [git-scm.com](https://git-scm.com) |
| Python 3 | **Optional** — ≥3.8, enables the AST-accurate Python scanning tier; the scanners use regex otherwise | [python.org](https://python.org) |
| Spec Kit (`specify`) | **Optional** — ≥ 0.11.2 for `docguard init` to initialize Spec Kit and register the DocGuard extension, and for `docguard upgrade --apply` to refresh a registered one (`requires.speckit_version`; an older `specify` is neither initialized nor registered) | [github/spec-kit](https://github.com/github/spec-kit) |

## Environment Variables

> **None required.** Every CLI command (`guard`, `score`, `diff`, `trace`, …)
> reads project files directly — no `.env` file, no database connections, no
> credential of any kind. (Its one npm dependency, `@babel/parser`, needs no
> configuration.)

Five **optional** variables exist:

| Variable | When it applies | Purpose |
|----------|-----------------|---------|
| `DOCGUARD_API_KEY` | `docguard mcp --transport http`: optional on loopback; **required to bind a non-loopback host** | Shared secret for the HTTP MCP server. Equivalent to `--api-key <key>`, which takes precedence. When set, every request must carry `Authorization: Bearer <key>` or `X-API-Key: <key>`, else `401`. |
| `DOCGUARD_ALLOWED_HOSTS` | `docguard mcp --transport http` | Comma-separated list of `Host` header names the HTTP MCP server accepts. Equivalent to `--allowed-hosts <csv>`, which takes precedence. A request whose `Host` header is not allowed gets `403`. Without a list, a loopback server accepts loopback names, a server bound to another address accepts that address, and a wildcard bind with an API key accepts any name. |
| `DOCGUARD_BIN` | The DocGuard AI-DLC plugin's sensor wrapper (`extensions/aidlc/docguard/tools/aidlc-sensor-docguard-guard.ts`) | The DocGuard executable the wrapper runs. Defaults to `docguard` on `PATH`. A path that cannot start makes the sensor report `could-not-run`, never a pass (spec 090). |
| `DOCGUARD_NO_UPDATE_HINT` | guard text output, the MCP server's instructions, `memory --pack` | `1` turns off the note that the installed release is more than 14 days old (spec 038). The note makes no network call; `CI` set to a non-empty value other than `false` or `0` also silences it in guard's text output. |
| `DOCGUARD_SPECIFY_TIMEOUT_MS` | `docguard init` and `docguard upgrade --apply` with the `specify` CLI installed | Timeout in milliseconds for each `specify` call. Defaults: 15000 for `specify --version` and `specify init --help`, 60000 for `specify init` and `specify extension add`. A missing, zero or non-numeric value uses the default. |

The server binds `127.0.0.1` by default and **refuses to start** on a
non-loopback host without a key, rather than exposing project read access to
the network. The stdio transport (`docguard mcp`, the default) never reads `DOCGUARD_API_KEY`.
See [SECURITY.md](SECURITY.md) for the full posture.

`CI` set to any non-empty value (even `false`) also turns off the requirement-anchor cache
(`.docguard/anchors.cache.json`), so each CI run parses every tagged file; `--no-cache` does
the same locally.

## Setup Steps

1. Clone the repository: `git clone https://github.com/raccioly/docguard.git`
2. Run `npm ci` to install the locked Babel parser dependency for the full JS/TS extraction tier
3. Run directly: `node cli/docguard.mjs --help`
4. Or use via npx: `npx docguard-cli --help`

## Development

```bash
# Run CLI locally
node cli/docguard.mjs audit

# Run the full test suite (node:test)
npm test

# Test a command on a target project
node cli/docguard.mjs diagnose --dir /path/to/project

# Quick health check
node cli/docguard.mjs guard --format json

# Regenerate llms.txt / llms-full.txt after editing a canonical or optional doc
# (tests/llms-bundle-drift.test.mjs fails and names this command)
npm run llms

# Regenerate docs/reference/findings.md after changing a finding code or a
# validator's display name (tests/user-docs.test.mjs fails and names this command)
npm run docs:reference

# Measure this tree against the budgets in budgets.json (the CI `budget` job
# runs the same comparison against the base branch)
npm run budget

# Check every test against the CI per-test runtime ceiling (the CI test job sets
# TEST_CEILING_MS=100000, 100 s at reference-runner speed; specs/051-release-cut-green)
node --test --test-reporter=tap tests/*.test.mjs > /tmp/docguard-tests.tap
node tools/suite-runtime-budget.mjs check --tap /tmp/docguard-tests.tap --ceiling-ms 100000
```

## CI/CD

```bash
# GitHub Actions — use the shipped template
cp templates/ci/github-actions.yml .github/workflows/docguard.yml

# GitLab CI — the shipped component (see CI-RECIPES.md, Recipe 1b)
cp templates/ci/gitlab-component.yml .gitlab-ci.yml

# Or run CI command directly
node cli/docguard.mjs ci --threshold 70 --format json
```

---

## Running inside an agent sandbox

Analysis commands need no network access and no credentials. Only `upgrade` contacts the npm registry. So a sandbox such as ai-jail can run it
with the default read-write project mount. `docguard guard` runs fine under `--lockdown`, which
makes everything read-only. Commands that write into the project need the normal mount:
`init`, `generate`, `hooks`, `fix --write`, `sync --write`, `review --accept` / `--prune`,
`specs --write`, `specs approve --write`, `specs complete --write`, `specs reanchor --write`,
`anchors accept`, `anchors disposition`, `trace --matrix --out`, `retire --write`,
`memory --pack`, `guard --update-baseline` and `upgrade --apply`. The
[Command Safety Levels](SECURITY.md#command-safety-levels) table in SECURITY.md is the full
list. Read and preview modes (`sync` and `generate --spec` without `--write`, `rules --for`)
write at most the plan cache and other local state in `.docguard/`, which is best-effort and
ignores itself.

What must be visible:

- **Git metadata.** Freshness, Diff-Suspicion, Reference-Existence and the Spec-Kit
  untouched-task check (SPK010) read history. In a linked worktree, `.git` is a file that
  points at a gitdir elsewhere, and sandboxes hide that gitdir by default (ai-jail needs
  `--worktree`). DocGuard detects the case. The affected checks report `missing-prerequisite`,
  or `partial` for Spec-Kit, naming git's own error and the remedy, and never report a clean
  "no matches". Path-scoped rules and the doc ownership map list files with `git ls-files`
  and fall back to a directory walk; path-scoped rules also ask `git check-ignore`, and a path
  git cannot classify is reported as unknown rather than as missing.
- **`python3` (optional).** It provides AST-accurate Python analysis. Without it, the regex
  tier runs, and each affected validator reports the degraded parser tier. A doc section that
  covers a Python symbol cannot be compared, so the doc-dependency check reports `partial`, and
  the generated module graph says the interpreter was unavailable instead of drawing Python
  edges it cannot see. `generate --plan` names the parser tier of its endpoints and entities,
  reports `low` confidence with a note, and marks those sections partial; `generate --spec`
  reports the tier and `low` confidence; SPR007 findings on routes and entities carry
  `parserTier: regex-fallback` and `low` confidence. The pattern tier still composes router
  prefixes and Django URL configurations the same way, so on standard layouts it reports the
  same facts. Requirement anchors in Python files fall to the pattern tier, which guard reports
  as ANC010 once the project has opted in to anchors.
- **The Git configuration's `core.hooksPath`.** `docguard hooks` and the hook step of
  `docguard setup` write only into a hooks folder the repository owns. A sandbox or machine
  whose global, system or command-line configuration sets `core.hooksPath` gets a refusal
  that names the folder and the alternatives; `core.hooksPath=/dev/null` (hooks disabled, as
  in the Jules VM) falls back to the repository's `.git/hooks` (specs/065-hooks-repo-scope).
- **The `specify` CLI (optional).** It is only needed for `docguard init` to set up Spec Kit and
  for `docguard upgrade --apply` to refresh the registered DocGuard extension.

## Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 0.17.0 | 2026-12-15 | DocGuard Team | Freshness review after v0.54.0: `DOCGUARD_ALLOWED_HOSTS` for the HTTP MCP server (five optional variables); the marker and metadata version follow the revision table |
| 0.16.0 | 2026-11-03 | DocGuard Team | Freshness review after specs 081–092: `DOCGUARD_BIN` for the AI-DLC plugin's sensor wrapper; no other variable was added |
| 0.15.0 | 2026-10-13 | DocGuard Team | Freshness review after specs 070–078: `CI` turns off the anchor cache; the commands that write the anchor lock and the trace matrix; Python anchors without `python3`; the local per-test runtime check (spec 051 FR-007) |
| 0.14.0 | 2026-10-11 | DocGuard Team | A global `core.hooksPath` makes `hooks` refuse; `/dev/null` falls back to `.git/hooks` (spec 065) |
| 0.13.0 | 2026-10-10 | DocGuard Team | Freshness review for specs 038–053: `upgrade --apply` also calls `specify` (spec 048) and `specify --version` uses the 15-second default; `npm run docs:reference`; the commands that write, with SECURITY.md as the full list |
| 0.12.0 | 2026-09-30 | DocGuard Team | `sync --write`, not a bare `sync`, writes into the project; read and preview modes write only the self-ignoring `.docguard/` (spec 042) |
| 0.11.0 | 2026-09-30 | DocGuard Team | `DOCGUARD_NO_UPDATE_HINT` and the `CI` rule for the version-age note (spec 038) |
| 0.10.0 | 2026-09-30 | DocGuard Team | Freshness review: `npm run budget`; the full list of commands that write; how path-scoped rules and ownership read git; what a missing `python3` makes partial (specs 030, 033, 034, 035) |
| 0.9.0 | 2026-09-29 | DocGuard Team | Freshness review: documented `DOCGUARD_SPECIFY_TIMEOUT_MS` and the optional Spec Kit prerequisite; the agent-sandbox section (spec 022) is recorded here |
| 0.8.0 | 2026-09-18 | DocGuard Team | Freshness review: verified the MCP key contract against `cli/commands/mcp.mjs`; added `npm run llms` and the shipped GitLab CI component, both of which were missing |
| 0.7.0 | 2026-09-17 | @raccioly | Documented `DOCGUARD_API_KEY` (HTTP MCP server); corrected the blanket "no API keys" claim that contradicted SECURITY.md |
| 0.6.0 | 2026-05-31 | DocGuard Team | v0.24.0: documented Python 3 as an optional prerequisite (enables the AST Python tier; regex fallback when absent); de-bristled the test-count example |
| 0.5.0 | 2026-03-13 | @raccioly | Added diagnose, CI template, development examples |
| 0.3.0 | 2026-03-12 | @raccioly | Proper CLI environment docs, no env vars |
| 0.1.0 | 2026-03-12 | DocGuard Generate | Auto-generated (corrected) |
