# Feature Specification: Public Text Audit After 0.54.0

**Spec ID**: `docguard.docs-audit-0-54`
**Status**: Active
**Created**: 2026-12-15

## Overview

Three read-only audits of the 0.54.0 release found public text that disagrees with the CLI or with other pages. This spec makes every public page agree with the CLI and with each other. It changes text only: no code, script, shipped template, skill file, command file, `action.yml` or CI template changes here.

## User Scenarios & Testing

> **Framing note**: The scenarios below were written after the audit, as the checks a reader or a script can repeat.

### User Story 1 - Upgrade without surprise

A person who reads the 0.54.0 release notes learns which exit codes and findings can change on upgrade, which new flags are opt in, and which behavior is new for the HTTP MCP server, the npm package and the Docker image.

### User Story 2 - One set of exit codes

A person who writes a CI step finds the same exit codes (0, 1, 2, 3, 4 for `guard`; 0, 1, 2 for `ci`) on every page that lists them.

### User Story 3 - Every new feature has a page

A person who reads the README, `docs/commands.md`, `docs/configuration.md` and `docs/reference/mcp.md` finds each 0.54.0 flag, tool and state file described.

## Functional Requirements

- **FR-001 (Release notes)**: The `[0.54.0]` section of `CHANGELOG.md` starts with an "Upgrading from 0.53" block (exit codes first, then findings that can change, then new behavior, then opt in features), uses one plain sentence for each change, names no internal type, lists the commits of the release, and keeps the machine read `### Budgets` lines unchanged.
- **FR-002 (Exit codes)**: Every page that lists exit codes lists `guard` exit codes 0 to 4 and `ci` exit codes 0 to 2 (a blocked run is 1), names `--fail-on-warning` and `--warnings-exit-zero`, says "until `guard` exits 0" for fix loops, and shows the guard JSON fields `exitCode`, `outcome`, `blockedBy`, `enforcement` and `checkCoverage`.
- **FR-003 (New features)**: The README, the command reference, the configuration reference, the installation and quickstart pages, the MCP reference and the strict upgrade guide describe `init --yes` and `init --baseline`, `score --alcoa`, `upgrade --consolidate-state`, the guard warning flags, `mcp --allowed-hosts` and `--root`, the tools `docguard_search_docs` and `docguard_requirement`, the grouped `--help`, product secrets under strict, the `glossary` scaffolder, and a State files table (canonical name, legacy name, committed or local).
- **FR-004 (Stale statements)**: Each statement the audits found wrong is corrected against the CLI: command and alias lists, the number of commands, validators, finding codes and tools, security and privacy claims, the claim that the package ships `CHANGELOG.md` and `docs/`, support and contributing instructions, validation counts, roadmap and drift log dates, packaging and extension pages.
- **FR-005 (Canonical docs)**: `docs-canonical/` agrees with the code: environment variables, state files, module counts, the component map, the source to test map, CI recipes. Each file has `last-reviewed 2026-12-15` and a Revision History row.
- **FR-006 (Specs)**: Task T006 of spec 123 is checked, the corpus count in spec 122 is exact, and the gap at spec 096 is explained in the spec itself: there is no spec 096, because spec 097 (strict by default) absorbed its staleness visibility work. Approval and delivery status stay unchanged: they are a person's decision.
- **FR-007 (Glossary)**: `docs/GLOSSARY.md` holds the State files terms, and the Avoid column holds the terms that are clear. Proposed terms that need a decision are listed in the pull request.
- **FR-008 (Translations)**: `README.es.md` and `README.pt-BR.md` follow the English structure. Their `reviewed=` date does not change until a person reviews the text.
- **FR-009 (American English)**: Markdown that this change owns uses American English.
- **FR-010 (Generated files)**: `llms.txt`, `llms-full.txt` and the generated reference pages are regenerated last and pass their `--check` forms.

## Success Criteria

- **SC-001**: Each changed claim is checked against the CLI (`--help` output, `cli/enforcement.mjs`, `cli/validator-registry.mjs`, `cli/shared-state-paths.mjs`) and the PR body lists the command that proved it.
- **SC-002**: `node cli/docguard.mjs guard` reports no new warning in a file this change wrote, the full test suite passes, and `node tools/budget.mjs` stays inside `budgets.json`.
- **SC-003**: `npm run llms -- --check` and `npm run docs:reference -- --check` pass.
