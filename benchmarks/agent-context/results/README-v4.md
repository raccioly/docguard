# Agent context — protocol v4 (MCP retrieval)

<!-- docguard:last-reviewed 2026-12-14 -->

**Status: `frozen` (awaiting full matrix run).** Protocol v4 evaluates on-demand
DocGuard MCP retrieval (`mcp-retrieval`: `docguard_search_docs`,
`docguard_requirement`, `docguard_docs_for_path`, `docguard_read_section`)
against the baseline static `context-pack` and bare `task-only` conditions
across the six frozen fixtures (54 trials = 6 tasks x 3 conditions x 3 repetitions).

## Manifest freeze & verification notes

- Commit `a2e9345` last updated [manifest-v4.json](../manifest-v4.json) (pinning `protocol.model.cliVersion` to `0.177.4` and updating `V4_MANIFEST_DIGEST`, verified locally via `/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex --version` -> `codex-cli 0.177.4`). No changes were made to `manifest-v4.json` or its digest on `fix/review-specs-119-122`.
- Branch `fix/review-specs-119-122` updated [run.mjs](../run.mjs) to wire `mcp_servers.docguard` exclusively for `mcp-retrieval` trials (`task-only` and `context-pack` receive no MCP server), add pre-flight assertion checks, track `mcpToolCalls` / `mcpToolsUsed` / `usedMcpRetrieval`, and add `--smoke-mcp` for live one-shot smoke checks.
- Model ID `gpt-6.1-sol` is carried forward from [protocol v3](../manifest-v3.json). Use `node benchmarks/agent-context/run.mjs --protocol v4 --smoke-mcp` to verify whether live authentication and `codex exec` invoke `docguard_search_docs` in your environment.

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
