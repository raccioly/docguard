# Agent context — protocol v4 (MCP retrieval)

<!-- docguard:last-reviewed 2026-12-14 -->

**Status: `frozen` (awaiting model run; re-frozen 2026-12-14 prior to any live trial execution).** Protocol v4 evaluates on-demand
DocGuard MCP retrieval (`mcp-retrieval`: `docguard_search_docs`,
`docguard_requirement`, `docguard_docs_for_path`, `docguard_read_section`)
against the baseline static `context-pack` and bare `task-only` conditions
across the six frozen fixtures (54 trials = 6 tasks x 3 conditions x 3 repetitions).

## Manifest freeze & verification notes

- Re-frozen on `2026-12-14` before running any trials: pinned `protocol.model.cliVersion` to `0.177.4` (verified locally via `/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex --version` -> `codex-cli 0.177.4`) and wired `mcp_servers.docguard` via `-c` arguments exclusively for the `mcp-retrieval` condition (`task-only` and `context-pack` receive no MCP server).
- Model ID `gpt-6.1-sol` is carried forward from [protocol v3](manifest-v3.json) and could not be verified offline without live backend authentication.
- Each trial records `mcpToolCalls`, `mcpToolsUsed`, and `usedMcpRetrieval` from Codex JSONL events so trials that never invoke MCP retrieval remain explicitly visible in results.

## Why v4 exists

In [protocol v3](README-v3.md), pre-computing a larger static symbol map
(`memory --pack --symbols`) stayed `opt-in`: every trial solved the task, and a
static symbol list did not improve navigation cost enough on the 29-module
`ledger-*` fixtures to clear the pre-registered 15% reduction threshold.

Two changes separate v4 from v3:

1. **On-demand retrieval instead of up-front context bloat**: `mcp-retrieval`
   lets the agent pull only the sections and requirement anchors it actually
   needs through DocGuard's read-only MCP tools (`docguard_search_docs`,
   `docguard_requirement`, `docguard_docs_for_path`, `docguard_read_section`).
2. **Confound removal (`isolatedCodexHome: true`)**: v3 noted that
   `--ignore-user-config` did not prevent `$CODEX_HOME/AGENTS.md` from loading.
   v4 runs each trial under an isolated temporary `CODEX_HOME` containing only
   auth state so host instruction files never enter trial context.

## Pre-registered promotion rule

- **Candidate vs baseline**: `mcp-retrieval` vs `context-pack`.
- **No regression**: 0 additional failures (`maxAdditionalFailures: 0`), 0
  additional requirement violations, 0 additional unnecessary edits, and at most
  +5% increase in median uncached input tokens or median steps.
- **Benefit**: at least one additional success with no regression, OR >= 15%
  median reduction in `steps`, `uncachedInputTokens`, or `latency` across the
  `navigation-bound` tasks (`ledger-*`, 9 trials per condition).

## Verification and running

```sh
# Offline manifest digest and fixture integrity verification (no model required)
node benchmarks/agent-context/run.mjs --protocol v4

# Live benchmark matrix execution
node benchmarks/agent-context/run.mjs --protocol v4 --run --concurrency 2
```
