---
description: "Initialize Canonical-Driven Development in a project"
handoffs:
  - label: Generate Docs
    agent: docguard.fix
    prompt: Generate documentation content from codebase
  - label: Check Status
    agent: docguard.guard
    prompt: Run guard to see initial status
---

# DocGuard Init

Initialize CDD in your project. Creates the `docs-canonical/` directory, required files (CHANGELOG.md, DRIFT-LOG.md, AGENTS.md), and optionally sets a compliance profile.

## Running DocGuard

Run `docguard` from PATH when it is installed. Otherwise run
`npx --yes docguard-cli@0.55.0`, the release these instructions ship with, in its
place. Every `docguard …` command below means one of the two.

## User Input

$ARGUMENTS

## Steps

1. Run DocGuard init on the current project. As an agent, always pass `--yes`:
   without it, init asks questions in the terminal.

```bash
docguard init --yes $ARGUMENTS
```

2. Choose a compliance profile with `--profile <name>` (default: standard):
   - **starter** — Minimal CDD (architecture + changelog only, no Spec Kit scaffold)
   - **standard** — Full CDD (all 5 canonical docs)
   - **cli** — A command-line tool: no HTTP API or database assumed
   - **library** — A package whose public API matters: no HTTP server or database assumed
   - **enterprise** — Strict CDD (all docs, all validators, freshness enforced)
   - **enterprise-ai** — EU AI Act: Annex IV documentation, ALCOA+ alignment, strict freshness

3. After init, run `speckit.docguard.generate` to populate the canonical docs with real data from your codebase.

## Flags

`docguard init --help` lists them all.

- `--yes`, `-y` — Non-interactive: create the profile defaults (agents and CI)
- `--profile <name>` — Set the compliance profile (see step 2)
- `--baseline` — Freeze the findings that already exist into a baseline after init
- `--write` — With the smart scan: write the generated canonical docs to disk
- `--skeleton` — Blank templates instead of the smart scan
- `--wizard` — Guided interactive onboarding (a person at a terminal, not an agent)
- `--with <name>` — Add a scaffolder: agents, hooks, ci, badge, llms, publish, glossary
- `--enforcement strict|standard` — Write the mode into `.docguard.json` (no key means strict)
- `--no-spec-kit` — Skip Spec Kit: no `specify` call, no `.specify/`
- `--dir <path>` — Run on a different directory
