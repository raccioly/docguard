# Feature Specification: Phase 4 Precision Corpus, MCP Retrieval & Agent Benchmark v4

**Spec ID**: `docguard.benchmarks-and-mcp-retrieval`
**Status**: Active
**Created**: 2026-12-14

## Overview

Close the largest remaining product and empirical credibility gaps: expand `benchmarks/corpus.json` and `benchmarks/baseline.json` (plus generated `cli/precision-evidence-data.mjs`) across ten previously unmeasured core doc-drift validators (`drift`, `environment`, `apiSurface`, `schemaSync`, `testSpec`, `docQuality`, `changelog`, `traceability`, `generatedStaleness`, `crossReference`), double down on bounded MCP retrieval by adding `docguard_search_docs` and `docguard_requirement` in `cli/scanners/mcp-retrieval.mjs` and `cli/commands/mcp.mjs`, and freeze the `docguard-agent-context-v4` protocol evaluating on-demand `mcp-retrieval` with isolated `CODEX_HOME`.

## User Scenarios & Testing

> **Framing note**: The scenarios below summarize post-implementation verification workflows and were added for Spec Kit completeness rather than authored as upfront design prior to coding.

### User Story 1 - Precision Corpus Expansion

Running `node benchmarks/run.mjs` exercises all ten newly added doc-drift validator pairs with 0 failures and updates `PRECISION_EVIDENCE` cleanly. Each added validator pair is one synthetic 4-line fixture (limitations documented in `benchmarks/baseline.json`).

### User Story 2 - Bounded MCP Retrieval

Agents calling `docguard_search_docs` and `docguard_requirement` over stdio or HTTP MCP receive ranked bounded sections, requirement anchors, and tests inside confined project roots, excluding gitignored local files (such as `CLAUDE.local.md`) by default.

### User Story 3 - Agent Context Benchmark v4

Running `node benchmarks/agent-context/run.mjs --protocol v4` verifies the frozen v4 manifest digest and all six pinned fixtures under `isolatedCodexHome: true`, wiring `mcp_servers.docguard` exclusively on `mcp-retrieval` trials with pre-flight verification and `mcp_tool_call` recording.

## Functional Requirements

- **FR-001 (Precision Corpus Expansion)**: Add ten clean-control / defect pairs across ten previously unmeasured core doc-drift validators (`drift`, `environment`, `apiSurface`, `schemaSync`, `testSpec`, `docQuality`, `changelog`, `traceability`, `generatedStaleness`, `crossReference`) in `benchmarks/fixtures/*` and `benchmarks/corpus.json`, update `benchmarks/baseline.json` (preserving single-pair and `PSR008` real-repository limitations and explicitly noting the ten synthetic 4-line fixture pairs and Wilson bound caveat), and regenerate `cli/precision-evidence-data.mjs` via `npm run generate:precision-evidence` without disturbing existing invariant codes.
- **FR-002 (Bounded MCP Retrieval Tools)**: Add `docguard_search_docs` (scoped full-text search across canonical docs, specs, and non-gitignored agent files — excluding `CLAUDE.local.md` and gitignored notes by default — with 512-char query cap, 24-term cap, 512 KiB per-file / 4 MiB total read byte caps with `truncated`, bounded snippets, and `docguard_read_section` read hints) and `docguard_requirement` (requirement lookup cached per `treeKey`, capped at 25 bare-ID matches with `totalMatches`/`truncated`, enriched with registry state, `@implements` anchors, and `@req` tests) via `cli/scanners/mcp-retrieval.mjs` and `cli/commands/mcp.mjs`, enforcing `mcp-project-confinement`.
- **FR-003 (Agent Context Benchmark v4 Protocol)**: Freeze `benchmarks/agent-context/manifest-v4.json`, support `--protocol v4` in `benchmarks/agent-context/run.mjs` (evaluating `task-only`, `context-pack`, and `mcp-retrieval` with `isolatedCodexHome: true`, `-c mcp_servers.docguard.*` registration ONLY on `mcp-retrieval`, pre-flight assertion, and `mcp_tool_call` telemetry), and document freeze/model verification status (`codex-cli 0.177.4` verified locally; `gpt-6.1-sol` carried forward from v3 and unverified offline) in `benchmarks/agent-context/results/README-v4.md`.

## Success Criteria

- **SC-001**: `node benchmarks/run.mjs` passes all 55 local fixture cases (`54 PASS` + `1 UNSUPPORTED`, `0 FAIL`); the 65 case corpus is these 55 plus 10 cases from pinned repository revisions and `PRECISION_EVIDENCE.byValidator` marks all ten added doc-drift validators as `measured` (verified by benchmark runner / CI).
- **SC-002**: `docguard_search_docs` and `docguard_requirement` work over unit dispatch and JSON-RPC stdio MCP calls, enforce served-root confinement, enforce query/byte/match bounds, exclude gitignored local instruction files, and are documented in `docs/reference/mcp.md`.
- **SC-003**: `node benchmarks/agent-context/run.mjs --protocol v4` verifies v4 manifest digest, frozen fixtures, and MCP-server condition wiring cleanly; full `npm test`, `npm run fuzz`, and `docguard guard` pass with 0 errors (CI-verified).
