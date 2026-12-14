# Tasks: Phase 4 Precision Corpus, MCP Retrieval & Agent Benchmark v4

**Spec**: `specs/122-benchmarks-and-mcp-retrieval/spec.md`
**Plan**: `specs/122-benchmarks-and-mcp-retrieval/plan.md`

- [x] T001 FR-001: Create 10 deterministic benchmark fixtures across core doc-drift validators, expand `benchmarks/corpus.json` (20 cases), update `benchmarks/baseline.json`, and run `npm run generate:precision-evidence`.
- [x] T002 FR-001: Update `tests/benchmark-manifest.test.mjs` and `tests/benchmark-baseline.test.mjs` aggregate counts for the 60-case reviewed corpus.
- [x] T003 FR-002: Implement `cli/scanners/mcp-retrieval.mjs`, wire `docguard_search_docs` and `docguard_requirement` into `cli/commands/mcp.mjs`, and update `tests/mcp*.test.mjs` and `docs/reference/mcp.md`.
- [x] T004 FR-003: Freeze `benchmarks/agent-context/manifest-v4.json`, update `benchmarks/agent-context/run.mjs` for `--protocol v4` + `mcp-retrieval`, and write `benchmarks/agent-context/results/README-v4.md`.
- [x] T005 SC-001..SC-002: Add `tests/benchmarks-and-mcp-retrieval.test.mjs`, update `CHANGELOG.md`, sync docs/llms.
- [ ] T006 FR-001 FR-002 FR-003 SC-003: Complete review remediations (`mcp-retrieval` wiring & telemetry in v4 harness, query/byte/match bounds & gitignored `CLAUDE.local.md` exclusion, restored `baseline.json` limitations) and obtain maintainer approval/completion sign-off.
