# Implementation Plan: Phase 4 Precision Corpus, MCP Retrieval & Agent Benchmark v4

**Spec**: `specs/122-benchmarks-and-mcp-retrieval/spec.md` (`docguard.benchmarks-and-mcp-retrieval`)

1. **FR-001 — Precision Corpus Expansion**:
   - Author 10 deterministic fixture directories under `benchmarks/fixtures/` covering `DRF002`, `ENV003`, `API005`, `SCH002`, `TSP003`, `DQ009`, `CHG001`, `TRC004`, `GST002`, and `XRF001`.
   - Validate exact clean-control vs defect findings using `node cli/docguard.mjs guard --format json`.
   - Register all 20 new cases in `benchmarks/corpus.json` (sorted by ID), regenerate `benchmarks/baseline.json` (preserving the 10 external git cases), and run `npm run generate:precision-evidence` to update `cli/precision-evidence-data.mjs`.
   - Update aggregate case count and Wilson interval expectations in `tests/benchmark-manifest.test.mjs` and `tests/benchmark-baseline.test.mjs`.
2. **FR-002 — Bounded MCP Retrieval Tools**:
   - Create `cli/scanners/mcp-retrieval.mjs` exporting `searchDocs` and `lookupRequirement`.
   - Register `docguard_search_docs` and `docguard_requirement` in `cli/commands/mcp.mjs` (`TOOLS` + `HANDLERS`, routed through `resolveTarget` confinement).
   - Update `tests/mcp.test.mjs`, `tests/mcp-http.test.mjs`, and `docs/reference/mcp.md`.
3. **FR-003 — Agent Context Benchmark v4**:
   - Author `benchmarks/agent-context/manifest-v4.json` with `conditions: ['task-only', 'context-pack', 'mcp-retrieval']` and `isolatedCodexHome: true`.
   - Add v4 manifest digest validation and `mcp-retrieval` prompt generation to `benchmarks/agent-context/run.mjs`.
   - Document v4 in `benchmarks/agent-context/results/README-v4.md`.
4. **Tests & Verification**:
   - Add `tests/benchmarks-and-mcp-retrieval.test.mjs`, update `CHANGELOG.md` and `llms-full.txt`, accept Phase 4 anchors, commit cleanly, complete stale specs, and verify full suite + fuzz + guard.
