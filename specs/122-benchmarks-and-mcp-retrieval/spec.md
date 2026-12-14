# Feature Specification: Phase 4 Precision Corpus, MCP Retrieval & Agent Benchmark v4

**Spec ID**: `docguard.benchmarks-and-mcp-retrieval`
**Status**: Active
**Created**: 2026-12-14

## Overview

Close the largest remaining product and empirical credibility gaps: expand `benchmarks/corpus.json` and `benchmarks/baseline.json` (plus generated `cli/precision-evidence-data.mjs`) across ten previously unmeasured core doc-drift validators (`drift`, `environment`, `apiSurface`, `schemaSync`, `testSpec`, `docQuality`, `changelog`, `traceability`, `generatedStaleness`, `crossReference`), double down on bounded MCP retrieval by adding `docguard_search_docs` and `docguard_requirement` in `cli/scanners/mcp-retrieval.mjs` and `cli/commands/mcp.mjs`, and freeze the `docguard-agent-context-v4` protocol evaluating on-demand `mcp-retrieval` with isolated `CODEX_HOME`.

## User Scenarios & Testing

### User Story 1 - Precision Corpus Expansion

Running `node benchmarks/run.mjs` exercises all ten newly added doc-drift validator pairs with 0 failures and updates `PRECISION_EVIDENCE` cleanly.

### User Story 2 - Bounded MCP Retrieval

Agents calling `docguard_search_docs` and `docguard_requirement` over stdio or HTTP MCP receive ranked bounded sections, requirement anchors, and tests inside confined project roots.

### User Story 3 - Agent Context Benchmark v4

Running `node benchmarks/agent-context/run.mjs --protocol v4` verifies the frozen v4 manifest digest and all six pinned fixtures under `isolatedCodexHome: true`.

## Functional Requirements

- **FR-001 (Precision Corpus Expansion)**: Add ten clean-control / defect pairs across ten previously unmeasured core doc-drift validators (`drift`, `environment`, `apiSurface`, `schemaSync`, `testSpec`, `docQuality`, `changelog`, `traceability`, `generatedStaleness`, `crossReference`) in `benchmarks/fixtures/*` and `benchmarks/corpus.json`, update `benchmarks/baseline.json`, and regenerate `cli/precision-evidence-data.mjs` via `npm run generate:precision-evidence` without disturbing existing invariant codes.
- **FR-002 (Bounded MCP Retrieval Tools)**: Add `docguard_search_docs` (scoped full-text search across canonical docs, specs, and agent files with bounded snippets and `docguard_read_section` read hints) and `docguard_requirement` (requirement lookup by full or bare ID enriched with registry state, `@implements` anchors, and `@req` tests) via `cli/scanners/mcp-retrieval.mjs` and `cli/commands/mcp.mjs`, enforcing `mcp-project-confinement`.
- **FR-003 (Agent Context Benchmark v4 Protocol)**: Freeze `benchmarks/agent-context/manifest-v4.json`, support `--protocol v4` in `benchmarks/agent-context/run.mjs` (evaluating `task-only`, `context-pack`, and `mcp-retrieval` with `isolatedCodexHome: true`), and document the protocol in `benchmarks/agent-context/results/README-v4.md`.

## Success Criteria

- **SC-001**: `node benchmarks/run.mjs` passes all 51 local fixture cases (`50 PASS` + `1 UNSUPPORTED`, `0 FAIL`) and `PRECISION_EVIDENCE.byValidator` marks all ten added doc-drift validators as `measured`.
- **SC-002**: `docguard_search_docs` and `docguard_requirement` work over unit dispatch and JSON-RPC stdio MCP calls, enforce served-root confinement, and are documented in `docs/reference/mcp.md`.
- **SC-003**: `node benchmarks/agent-context/run.mjs --protocol v4` verifies v4 manifest digest and frozen fixtures cleanly, and full `npm test`, `npm run fuzz`, and `docguard guard` pass with 0 errors.

<!-- docguard:implementation-outcomes:start -->
## Implementation Outcomes

- `a2e934520b72c94139486120f19d3b03404477b0` — Verified against tests, parser fuzzing, benchmarks, and guard on PR #746 Evidence: `cli/scanners/mcp-retrieval.mjs`, `docs-canonical/ARCHITECTURE.md`, `tests/benchmarks-and-mcp-retrieval.test.mjs`. Accepted deviations: none. Successor: none. Recorded by: agent (, g). Blobs: `cli/scanners/mcp-retrieval.mjs`=`cf7ea903ed78e118c9379f55bd3515b49e176763`, `docs-canonical/ARCHITECTURE.md`=`e4d2b3f07571e7205a62de475745c5eb473ed7f8`, `tests/benchmarks-and-mcp-retrieval.test.mjs`=`86af3388dd7f9904a47b1910e4e4a35d8c2b70e1`.
<!-- docguard:implementation-outcomes:end -->
