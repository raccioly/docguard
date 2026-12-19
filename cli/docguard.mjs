#!/usr/bin/env node

/**
 * DocGuard CLI — The enforcement tool for Canonical-Driven Development (CDD)
 * 
 * Zero NPM runtime dependencies. Pure Node.js.
 * 
 * Usage:
 *   npx docguard-cli audit     — Scan project, report what docs exist/missing
 *   npx docguard-cli init      — Initialize CDD docs from templates
 *   npx docguard-cli guard     — Validate project against its canonical docs
 *   npx docguard-cli --help    — Show help
 * 
 * @see https://github.com/raccioly/docguard
 * @implements docguard.document-lifecycle#FR-012
 * @implements docguard.document-lifecycle#FR-020
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Version comes from shared.mjs, which reads package.json (single source of truth).
// audit is now an alias for guard (old audit.mjs deleted — guard does everything it did + more)
// @implements docguard.fast-core-and-architecture#FR-005
async function loadCommand(modulePath, exportName) {
  const mod = await import(modulePath);
  return mod[exportName];
}

// ── Shared constants (imported to break circular dependencies) ──────────
import { c, PROFILES, TOOL_VERSION as VERSION } from './shared.mjs';
export { c, PROFILES };

// ── Banner ─────────────────────────────────────────────────────────────────
function printBanner() {
  console.log(`
${c.cyan}${c.bold}  ╔═══════════════════════════════════════════╗
  ║         DocGuard v${VERSION.padEnd(24)}║
  ║   Canonical-Driven Development (CDD)      ║
  ╚═══════════════════════════════════════════╝${c.reset}
`);
}

// ── Help ───────────────────────────────────────────────────────────────────
// Each summary line names every subcommand and mode its command's own --help
// lists (tests/release-readiness.test.mjs).
// @implements docguard.release-readiness#FR-005
function printHelp() {
  printBanner();
  console.log(`${c.bold}Usage:${c.reset}
  docguard <command> [options]

${c.bold}First-time? Try the demo (no install, no setup):${c.reset}
  ${c.green}npx docguard-cli demo${c.reset}    ${c.dim}— 30-second tour against a sample project${c.reset}

${c.bold}The Daily 5${c.reset} ${c.dim}— everyday core (95% of your workflow)${c.reset}
  ${c.green}init${c.reset}       Bootstrap a project — auto-detects existing code and scans (${c.cyan}--write${c.reset}, ${c.cyan}--baseline${c.reset}, ${c.cyan}--yes${c.reset}, ${c.cyan}--skeleton${c.reset}, ${c.cyan}--wizard${c.reset}, ${c.cyan}--with <name>${c.reset})
  ${c.green}guard${c.reset}      Validate against canonical docs (${c.cyan}--warnings-exit-zero${c.reset}, ${c.cyan}--fail-on-warning${c.reset}, ${c.cyan}--format json${c.reset})
  ${c.green}diff${c.reset}       Show gaps between docs and code (add ${c.cyan}--since <ref>${c.reset} for changed-file impact)
  ${c.green}sync${c.reset}       Refresh code-truth doc sections — keeps memory always up to date
  ${c.green}score${c.reset}      CDD maturity score (0-100; ${c.cyan}--alcoa${c.reset}, ${c.cyan}--diff${c.reset}, ${c.cyan}--trend${c.reset}, ${c.cyan}--dora${c.reset})

${c.bold}Everyday Fix & AI Tools${c.reset} ${c.dim}— repair, generation, and local editor loop${c.reset}
  ${c.green}diagnose${c.reset}   AI orchestrator — guard → emit fix prompts in one command
  ${c.green}fix${c.reset}        Generate AI fix instructions for specific docs
  ${c.green}generate${c.reset}   Reverse-engineer canonical docs from existing code (${c.cyan}--plan${c.reset} for AI scan, ${c.cyan}--spec <area>${c.reset} for an as-built Spec Kit spec)
  ${c.green}mcp${c.reset}        MCP server (stdio, or ${c.cyan}--transport http${c.reset} on loopback) — guard, score, verify, doc navigation and task context as agent tools
  ${c.green}watch${c.reset}      Live mode: re-run guard on file changes

${c.bold}AI Navigation & Diagnostics${c.reset} ${c.dim}— task packets, evidence checks, and upgrades${c.reset}
  ${c.green}demo${c.reset}       Zero-install tour: see what DocGuard catches against a sample project in 30s
  ${c.green}agent${c.reset}      Agent task graph or bounded task context (${c.cyan}--task <text>${c.reset}, ${c.cyan}--format json${c.reset})
  ${c.green}memory${c.reset}     Show what DocGuard remembers (${c.cyan}--diff${c.reset} drills into drift)
  ${c.green}rules${c.reset}      Which agent instruction files each harness loads for a path (${c.cyan}--for <path>${c.reset}, ${c.cyan}--harness <name>${c.reset})
  ${c.green}explain${c.reset}    Explain a validator key, warning text, or finding code (${c.cyan}docguard explain SEC001${c.reset})
  ${c.green}verify${c.reset}     Check declared local evidence or extract claims for review (${c.cyan}--evidence${c.reset}, ${c.cyan}--semantic${c.reset})
  ${c.green}feedback${c.reset}   Report likely false positives back to DocGuard (local-first + 1-click prefilled issue)
  ${c.green}upgrade${c.reset}    Migrate ${c.cyan}.docguard.json${c.reset} schema + CLI (${c.cyan}--apply --pr${c.reset}, ${c.cyan}--consolidate-state${c.reset})

${c.bold}Enterprise Governance & Lifecycle${c.reset} ${c.dim}— CI gates, specs, anchors, and compliance${c.reset}
  ${c.green}ci${c.reset}         Pipeline gate: guard + score in one command (${c.cyan}--threshold <n>${c.reset}, ${c.cyan}--fail-on-warning${c.reset}, ${c.cyan}--format json${c.reset}; records score history)
  ${c.green}ratchet${c.reset}    Non-regression totals gate (${c.cyan}--update${c.reset}, ${c.cyan}--ratchet <file>${c.reset}, ${c.cyan}--base <ref>${c.reset}, ${c.cyan}--base-baseline <file>${c.reset}, ${c.cyan}--exceptions <file>${c.reset})
  ${c.green}report${c.reset}     Compliance-evidence bundle — guard + score + ALCOA+ + integrity hash (${c.cyan}--format json${c.reset}, ${c.cyan}--out <file>${c.reset})
  ${c.green}policy${c.reset}     Enforcement ladder: which advisory codes CI history shows are ready to promote
  ${c.green}specs${c.reset}      Track spec lifecycle and evidence (${c.cyan}--check|--write${c.reset}; ${c.cyan}preflight${c.reset}, ${c.cyan}approve${c.reset}, ${c.cyan}complete${c.reset}, ${c.cyan}require${c.reset}, ${c.cyan}reanchor${c.reset})
  ${c.green}reconcile${c.reset}  Classify code/spec changes since a Git ref before changing intent
  ${c.green}retire${c.reset}     Remove reviewed docs from active AI context (${c.cyan}--plan${c.reset}; explicit ${c.cyan}--write --path${c.reset})
  ${c.green}review${c.reset}     Doc sections whose covered code changed (${c.cyan}--accept <doc>#<id>${c.reset}, ${c.cyan}--prune${c.reset}, ${c.cyan}--suggest <doc>${c.reset})
  ${c.green}anchors${c.reset}    Code→requirement links, what each anchors to and whether it changed since review (${c.cyan}accept${c.reset}, ${c.cyan}merge --check|--write${c.reset}, ${c.cyan}--state <s>${c.reset}, ${c.cyan}--format json${c.reset})
  ${c.green}trace${c.reset}      Requirements traceability matrix (${c.cyan}--reverse${c.reset} for code→doc map, ${c.cyan}--features${c.reset} for per-feature adherence)
  ${c.green}ignore${c.reset}     Every suppression with its reason and expiry (${c.cyan}--format claimspec${c.reset} exports the reasoned ones)

${c.bold}init --with <name>${c.reset} ${c.dim}— optional scaffolders, picked at init time${c.reset}
  ${c.dim}agents${c.reset}     AGENTS.md / CLAUDE.md / .cursor/rules / Copilot instructions
  ${c.dim}hooks${c.reset}      Git pre-commit / pre-push hooks
  ${c.dim}ci${c.reset}         GitHub Actions workflow that runs the CI gate (.github/workflows/docguard.yml)
  ${c.dim}badge${c.reset}      Shields.io score badges for README
  ${c.dim}llms${c.reset}       llms.txt generation
  ${c.dim}publish${c.reset}    External doc-site scaffold (Mintlify) ${c.dim}— experimental${c.reset}

${c.bold}Deprecation aliases${c.reset} ${c.dim}— supported until v1.0 with a yellow warning${c.reset}
  ${c.dim}setup${c.reset} → ${c.cyan}init --wizard${c.reset}
  ${c.dim}agents · hooks · badge · llms · publish${c.reset} → ${c.cyan}init --with <name>${c.reset}
  ${c.dim}impact${c.reset} → ${c.cyan}diff --since <ref>${c.reset}
  ${c.dim}audit${c.reset} → ${c.green}guard${c.reset} ${c.dim}(permanent — no warning, no removal planned)${c.reset}
  ${c.dim}Run the legacy form to see its replacement.${c.reset}

${c.bold}Options:${c.reset}
  --dir <path>    Project directory (default: current directory; explicit paths suppress ancestor-root guidance)
  --verbose       Show detailed output
  --format json   Output results as JSON (for CI)
  --fix           Auto-create missing files from templates
  --force         Overwrite existing files (for agents/init)
  --agent <name>  Target specific agent (for agents command)
  --type <name>   Hook type: pre-commit, pre-push, commit-msg
  --list          List available hooks and their status
  --remove        Remove installed DocGuard hooks
  --threshold <n> Minimum score for CI pass (used with ci command)
  --fail-on-warning       Fail on warnings with exit 1 (with guard / ci)
  --warnings-exit-zero    Exit 0 instead of 2 on advisory warnings (with guard)
  --fail-on-inconclusive  Fail when a check could not decide (guard exits 4; ci blocks)
  --auto          Auto-fix what's possible (used with fix command)
  --write         Apply a command's explicit deterministic write path. For fix,
                  mapped human docs require unique source=code ownership and
                  --force cannot grant ownership; specs
                  refreshes observed registry evidence; retire requires --path.
  --plan          AI-powered Generate (generate command): scan any project
                  (JS/Python/Rust/Go/Java/…), emit the agent task manifest +
                  code-truth skeleton. Add --write to scaffold, --format json
                  for the machine-readable manifest.
  --doc <name>    Generate AI prompt for specific doc (architecture, security, etc.)
  --profile <p>   Profile: starter, standard, cli, library, enterprise, enterprise-ai (init command)
  --enforcement <m>  strict | standard: the enforcement mode init writes (init command)
  --yes, -y               Skip interactive prompts (alias for --skip-prompts)
  --consolidate-state     Move legacy root .docguard-* files into .docguard/ (with upgrade --write)
  --alcoa                 Show full ALCOA+ data integrity table (with score)
  --tax                   Show estimated documentation maintenance cost (with score)
  --dora                  Show DORA documentation-quality and AI-capability evidence (with score)
  --help          Show this help message
  --version       Show version

${c.bold}Profiles:${c.reset}
  ${c.green}starter${c.reset}      Minimal CDD — just ARCHITECTURE.md + CHANGELOG (side projects)
  ${c.green}standard${c.reset}     Full CDD — all 5 canonical docs (default, team projects)
  ${c.green}cli${c.reset}          CLI tool — no HTTP API / DB (ARCHITECTURE, TEST-SPEC, SECURITY, ENVIRONMENT)
  ${c.green}library${c.reset}      Library — public API, no HTTP/DB (ARCHITECTURE, API-REFERENCE, TEST-SPEC)
  ${c.green}enterprise${c.reset}   Strict CDD — all docs + all validators + freshness enforced
  ${c.green}enterprise-ai${c.reset} EU AI Act — Annex IV documentation, ALCOA+ alignment, strict freshness

${c.bold}Examples:${c.reset}
  ${c.dim}# AI auto-diagnose and fix${c.reset}
  docguard diagnose

  ${c.dim}# Interactive setup (asks which docs you need)${c.reset}
  docguard init

  ${c.dim}# Quick start for a side project${c.reset}
  docguard init --profile starter --skip-prompts

  ${c.dim}# See documentation tax estimate${c.reset}
  docguard score --tax

${c.bold}Configuration:${c.reset}
  Create ${c.cyan}.docguard.json${c.reset} in your project root to customize validators.
  See: https://github.com/raccioly/docguard

${c.bold}Learn more:${c.reset}
  Canonical-Driven Development: ${c.cyan}PHILOSOPHY.md${c.reset}
  Full standard: ${c.cyan}STANDARD.md${c.reset}
`);
}

// ── Per-command help (v0.24, field report B6) ───────────────────────────────
// `docguard <command> --help` now prints the flags + examples for THAT command,
// so a flag like `generate --plan --write` or `init --skeleton` is discoverable.
// Only flags that genuinely apply to each command are listed (derived from the
// vetted global help above). Commands without a focused entry fall back to the
// global help, which still lists them.
const COMMAND_HELP = {
  __proto__: null,
  init: {
    summary: 'Bootstrap CDD docs — smart-scans existing code, or writes blank templates.',
    usage: 'docguard init [--write] [--baseline] [--pointers-only] [--skeleton|--wizard] [--profile <p>] [--enforcement strict|standard] [--with <name>] [--fix] [--yes] [--no-spec-kit|--spec-kit]',
    flags: [
      ['--write', 'With smart scan: write generated canonical docs to disk on Day 1'],
      ['--baseline', 'Freeze pre-existing findings into a baseline after initialization'],
      ['--pointers-only', 'Configure codeComments.mode = "pointers-only" (flag narrative prose blocks in code, preferring canonical docs + @implements pointers)'],
      ['--skeleton', 'Blank templates instead of the smart scan-and-propose'],
      ['--wizard', 'Guided interactive onboarding'],
      ['--with <name>', 'Add a scaffolder: agents, hooks, ci, badge, llms, publish, glossary'],
      ['--type <hook>', 'With --with hooks: install one hook (pre-commit, pre-push, commit-msg); in a project with .docguard.json, --with runs only the scaffolders'],
      ['--sync, --check', 'With --with agents: regenerate, or check, the agent-file family without scaffolding'],
      ['--profile <p>', 'starter | standard | cli | library | enterprise | enterprise-ai (default: standard)'],
      ['--enforcement <m>', 'strict | standard: write the mode into .docguard.json (default: no key, which is strict)'],
      ['--yes, -y, --skip-prompts', 'Non-interactive; create the profile defaults (CI)'],
      ['--fix', 'Headless: create any missing required docs from templates'],
      ['--force', 'Overwrite existing files (.bak backup kept)'],
      ['--no-spec-kit', 'Skip Spec Kit: no `specify` call, no .specify/ (DocGuard\'s own agent skills still install)'],
      ['--spec-kit', 'With --profile starter: initialize Spec Kit too (starter skips it by default)'],
    ],
    examples: ['docguard init', 'docguard init --skeleton', 'docguard init --profile starter --skip-prompts', 'docguard init --no-spec-kit', 'docguard init --with ci', 'docguard init --with hooks --type pre-commit', 'docguard init --with agents --check'],
  },
  generate: {
    summary: 'Reverse-engineer canonical docs from existing code.',
    usage: 'docguard generate [--doc <name>] [--force] | docguard generate --plan [--write] [--format json] | docguard generate --spec <area> [--id <spec-id>] [--write] [--format json]',
    flags: [
      ['--spec <area>', 'As-built Spec Kit spec for one code area: one requirement candidate per route, export, env var or entity found there'],
      ['--id <spec-id>', 'With --spec: Spec ID for the new spec (default: <project>.as-built-<area>)'],
      ['--plan', 'AI scan: emit the agent task manifest + code-truth skeleton'],
      ['--write', 'With --plan: scaffold the skeleton docs to disk. With --spec: create the spec and register it (origin: as_built)'],
      ['--format json', 'With --plan: machine-readable manifest'],
      ['--doc <name>', 'Generate one document only: architecture, api-reference, data-model, environment, test-spec or security'],
      ['--force', 'Overwrite existing docs (.bak backup kept)'],
    ],
    examples: ['docguard generate', 'docguard generate --doc security', 'docguard generate --plan', 'docguard generate --plan --write', 'docguard generate --plan --format json', 'docguard generate --spec src/billing --write'],
  },
  agent: {
    summary: 'Agent task graph, or a bounded evidence packet for one explicit task.',
    usage: 'docguard agent [--task <text>] [--profile <name>] [--format json]',
    flags: [
      ['--task <text>', 'Select current task-linked requirements and evidence; abstain when relevance is weak'],
      ['--format json', 'Machine-readable task graph or deterministic task packet'],
      ['--profile <name>', 'Preview a profile (cli/library/standard/…) without running init first'],
    ],
    examples: ['docguard agent', 'docguard agent --task "Fix SEC001 in src/config.mjs"', 'docguard agent --task "Implement acme.feature#FR-001" --format json'],
  },
  guard: {
    summary: 'Validate code against canonical docs (all validators).',
    usage: 'docguard guard [--format json|sarif|junit] [--changed-only]',
    flags: [
      ['--format json', 'Machine-readable results for CI (also: sarif, junit)'],
      ['--compact', 'With --format json: each fact once (the form MCP returns by default); the default JSON is unchanged'],
      ['--changed-only', 'Only validate docs/code touched in the working tree'],
      ['--update-baseline', 'Freeze current findings to .docguard/baseline.json (or .docguard.baseline.json) — adopt on a legacy repo without a red day one'],
      ['--no-baseline', 'Ignore the committed baseline for this run (show everything)'],
      ['--warnings-exit-zero', 'Exit 0 instead of 2 on advisory warnings (useful in non-blocking hooks)'],
      ['--fail-on-warning', 'Exit 1 instead of 2 on warnings'],
      ['--fail-on-inconclusive', 'Exit 4 when any check could not decide (verdict inconclusive or blocked); empty and skipped checks never trip it'],
    ],
    examples: ['docguard guard', 'docguard guard --format json', 'docguard guard --update-baseline', 'docguard guard --fail-on-inconclusive'],
  },
  score: {
    summary: 'CDD maturity score (0–100).',
    usage: 'docguard score [--alcoa] [--diff] [--tax] [--dora] [--format json]',
    flags: [
      ['--alcoa', 'Show full ALCOA+ data integrity compliance breakdown'],
      ['--diff', 'Delta between two refs'],
      ['--tax', 'Estimated documentation maintenance cost'],
      ['--dora', 'Repository evidence for DORA documentation quality and AI capabilities'],
      ['--format json', 'Machine-readable score'],
    ],
    examples: ['docguard score', 'docguard score --alcoa', 'docguard score --tax', 'docguard score --dora'],
  },
  diff: {
    summary: 'Show gaps between docs and code.',
    usage: 'docguard diff [--since <ref>]',
    flags: [['--since <ref>', 'Restrict to files changed since <ref> (impact mode)']],
    examples: ['docguard diff', 'docguard diff --since HEAD~5'],
  },
  sync: {
    summary: 'Refresh code-truth doc sections (preview by default). `--tests` reconciles the TEST-SPEC Source-to-Test Map from disk.',
    usage: 'docguard sync [--write] [--since <ref>] [--tests] [--force] [--allow-partial]',
    flags: [
      ['--write', 'Apply the refresh (default is a dry-run preview)'],
      ['--since <ref>', 'Only sync sections whose source files changed since <ref>'],
      ['--force', 'Also sync docs not marked docguard:generated'],
      ['--allow-partial', 'Write a section drawn from incomplete evidence (e.g. a module graph without a Python interpreter)'],
      ['--tests', 'Reconcile the TEST-SPEC Source-to-Test Map: drop ghost-source rows, append newly-covered source↔test pairs (report ghost tests). Pair with --write to apply.'],
    ],
    examples: ['docguard sync', 'docguard sync --write', 'docguard sync --tests', 'docguard sync --tests --write'],
  },
  fix: {
    summary: 'Generate AI fix instructions for docs (or apply deterministic fixes).',
    usage: 'docguard fix [--doc <name>] [--auto] [--write] [--force]',
    flags: [
      ['--doc <name>', 'Target a specific doc (architecture, security, …)'],
      ['--auto', 'Auto-fix what is mechanically possible'],
      ['--write', 'Apply deterministic fixes in place (docguard:generated docs)'],
      ['--force', 'Allow edits outside docguard:generated docs'],
    ],
    examples: ['docguard fix --doc architecture', 'docguard diagnose'],
  },
  trace: {
    summary: 'Requirements traceability matrix.',
    usage: 'docguard trace [--reverse <path>] [--features] [--owners [--suggest]] | docguard trace --matrix [--format csv|reqif|json] [--spec <id>] [--out <path>]',
    flags: [
      ['--matrix', 'Export every requirement → anchor → test path (CSV by default, or --format reqif|json)'],
      ['--out <path>', 'With --matrix: write the export to this file instead of stdout (also --output)'],
      ['--spec <id>', 'With --matrix: only this Spec ID\'s requirements'],
      ['--reverse', 'Code→doc map instead of doc→code (the declared owner first, when an ownership map exists)'],
      ['--owners', 'The ownership map: files per entry, unowned directories, ties'],
      ['--owners --suggest', 'Print a draft ownership block from the source layout; never writes'],
    ],
    examples: ['docguard trace', 'docguard trace --reverse', 'docguard trace --matrix --format reqif --out trace.reqif'],
  },
  upgrade: {
    // docguard.output-ux#FR-006: two jobs, both named.
    summary: 'Check npm for a newer DocGuard release and the project\'s .docguard.json schema; --apply installs the release globally (npm install -g) and migrates the schema.',
    usage: 'docguard upgrade [--check-only] [--apply [--schema-only] [--pr]] | docguard upgrade --consolidate-state [--write]',
    flags: [
      ['--apply', 'Act on what is behind: npm install -g docguard-cli@latest when npm has a newer release, and migrate .docguard.json (default is a report)'],
      ['--schema-only', 'Migrate .docguard.json only: no npm check, no install'],
      ['--check-only', 'Report, and exit 1 when the CLI or the schema is behind (CI)'],
      ['--pr', 'With --apply: open a team-wide PR with the schema migration'],
      ['--consolidate-state', 'Move legacy root .docguard-* state files into .docguard/ (dry-run without --write)'],
      ['--write', 'With --consolidate-state: apply the migration into .docguard/'],
    ],
    examples: ['docguard upgrade', 'docguard upgrade --apply --schema-only', 'docguard upgrade --consolidate-state --write'],
  },
  ci: {
    summary: 'Pipeline gate: guard + score in one command (exit 1 on errors, threshold or --fail-on-warning).',
    usage: 'docguard ci [--threshold <n>] [--fail-on-warning | --warnings-exit-zero] [--fail-on-inconclusive] [--ratchet [file] [--base <ref> | --base-baseline <file>] [--exceptions <file>]]',
    flags: [
      ['--threshold <n>', 'Minimum score for CI pass'],
      ['--fail-on-warning', 'Fail CI on warnings'],
      ['--warnings-exit-zero', 'Exit 0 instead of 2 when the run has warnings only (non-blocking hooks)'],
      ['--fail-on-inconclusive', 'Fail CI when any check could not decide (verdict inconclusive or blocked)'],
      ['--ratchet [file]', 'Fail (exit 1) when the score, blocking findings or any validator\'s failures got worse than the ratchet file (default .docguard/ratchet.json or .docguard-ratchet.json); exit 2 when it cannot be compared'],
      ['--base <ref>', 'With --ratchet: compare with the ratchet file as committed at <ref> (the previous commit on a push), and fail if the committed file was lowered'],
      ['--base-baseline <file>', 'With --ratchet: compare with this ratchet file instead'],
      ['--exceptions <file>', 'With --ratchet: accepted values with a reason (default .docguard/ratchet-exceptions.json or .docguard-ratchet-exceptions.json when it exists)'],
    ],
    examples: ['docguard ci', 'docguard ci --ratchet', 'docguard ci --ratchet --base HEAD~1'],
  },
  ratchet: {
    summary: 'Write or check the ratchet file: totals that may not get worse (score, blocking findings, failures per validator).',
    usage: 'docguard ratchet --update [--ratchet <file>] | docguard ratchet [--ratchet <file>] [--base <ref> | --base-baseline <file>] [--exceptions <file>]',
    flags: [
      ['--update', 'Write the current totals to the ratchet file (default .docguard/ratchet.json or .docguard-ratchet.json); commit it'],
      ['--ratchet <file>', 'The ratchet file'],
      ['--base <ref>', 'Compare with the ratchet file as committed at <ref>'],
      ['--base-baseline <file>', 'Compare with this ratchet file'],
      ['--exceptions <file>', 'Accepted values with a reason'],
    ],
    examples: ['docguard ratchet --update', 'docguard ratchet --base origin/main'],
  },
  memory: {
    summary: 'Show what DocGuard remembers about the project.',
    usage: 'docguard memory [--diff] | docguard memory --pack [--stdout] [--symbols] | docguard memory --export aidlc [--space <name>] [--write] | docguard memory --consolidate aidlc [--space <name>] [--format json]',
    flags: [
      ['--diff', 'Drill into drift between memory and code'],
      ['--pack', 'Write .docguard/context-pack.md, a session-start snapshot for an agent'],
      ['--stdout', 'With --pack: print the pack instead of writing it'],
      ['--export aidlc', 'Write verified facts (only comparisons that matched code) to aidlc/spaces/<space>/knowledge/docguard/canonical-memory.md; dry run without --write. Prints, never runs, the aidlc onboard command'],
      ['--consolidate aidlc', 'Group repeated AI-DLC stage-diary entries and flag those naming paths that are gone. Writes nothing'],
      ['--space <name>', 'With --export/--consolidate: the AI-DLC space (default: default)'],
      ['--symbols', 'With --pack: add a symbol map (the most central files and their exported names, within memory.symbolMap.maxBytes). Opt-in: the agent-context benchmark found no benefit'],
    ],
    examples: ['docguard memory', 'docguard memory --diff', 'docguard memory --pack --symbols'],
  },
  feedback: {
    summary: 'Review detection feedback locally, or validate and reduce a synthetic fixture manifest. Duplicate searches cover open and closed work; nothing is submitted automatically.',
    usage: 'docguard feedback [--code <CODE> | --all] [--classification <class>] [--fixture-manifest <path> [--reduce] [--contribution <path>]] [--preview] [--format json]',
    flags: [['--code <CODE>', 'Select a finding regardless of confidence'], ['--all', 'Select every active finding'], ['--classification <class>', 'false_positive, false_negative, unsupported_syntax, ambiguous, or policy_disagreement'], ['--fixture-manifest <path>', 'Validate a reviewed synthetic fixture and opposite control'], ['--reduce', 'Deterministically reduce a reproducing fixture'], ['--contribution <path>', 'Write a test-only contribution when required evidence is present'], ['--preview', 'Skip local writes and return contribution text inline'], ['--format json', 'Machine-readable evidence and issue/search URLs']],
    examples: ['docguard feedback', 'docguard feedback --code TRC005 --preview', 'docguard feedback --fixture-manifest feedback.json --reduce --preview --format json'],
  },
  verify: {
    summary: 'Verify exact declared evidence, extract heuristic semantic claims, or audit agent instructions.',
    usage: 'docguard verify [--evidence|--semantic|--instructions] [--format json]',
    flags: [
      ['--evidence', 'Evaluate `.docguard/evidence.json` (or `.docguard-evidence.json`) using local bounded JSON, collection, oasdiff, and Buf evidence'],
      ['--semantic', 'Extract documented numbers/limits/enums to verify against code (the current — and default — mode)'],
      ['--instructions', 'Audit AGENTS.md/CLAUDE.md for duplicate, contradictory, and stale-pointer rules (deterministic findings + agent conflict tasks)'],
      ['--format json', 'Machine-readable task list (the agent-executable artifact)'],
    ],
    examples: ['docguard verify --evidence', 'docguard verify --evidence --format json', 'docguard verify --semantic --format json'],
  },
  retire: {
    summary: 'Remove reviewed docs from active AI context while preserving recovery from a retained Git ref.',
    usage: 'docguard retire [--plan|--check] | --write --path <document> [--path <document>...] --reason <text> [--superseded-by <document>] [--evidence <document>...] [--retention-ref <ref>]',
    flags: [
      ['--plan', 'Read-only lifecycle candidate inventory (default behavior)'],
      ['--check', 'Exit 2 when high-confidence lifecycle candidates remain'],
      ['--fail-on-warning', 'With --check: also gate low-confidence review candidates'],
      ['--write', 'Retire only the explicitly selected clean tracked documents'],
      ['--path <path>', 'Documentation file or document-only directory; repeatable'],
      ['--reason <text>', 'Required explanation recorded in the archive manifest'],
      ['--superseded-by <path>', 'Current document that replaces the archived material'],
      ['--evidence <path>', 'Clean current document that contains the consolidated outcome; repeatable'],
      ['--retention-ref <ref>', 'Branch ref that must retain the source revision'],
      ['--format json', 'Machine-readable plan or result'],
    ],
    examples: ['docguard retire --plan', 'docguard retire --check --format json', 'docguard retire --write --path specs/001-done --reason "Implemented in v1.2"'],
  },
  specs: {
    summary: 'Maintain the deterministic spec lifecycle and evidence registry.',
    usage: 'docguard specs [--check|--write] | docguard specs preflight [--path <spec>] | docguard specs approve --id <spec-id> [--delivery <state>] [--persistence <model>] [--canonical-doc <path>]... [--write] | docguard specs complete --stale --reason <text> [--write] | docguard specs complete --id <spec-id> [--since <ref>] [--persistence <model>] [--canonical-doc <path>]... [--write --reason <text>] | docguard specs require --since <ref> [--message-file <path>] | docguard specs reanchor --id <spec-id> [--from <revision>] [--to <revision>] [--write --reason <text>]',
    flags: [
      ['--check', 'Exit 2 when the committed registry is missing, stale, or inconsistent; planned lifecycle deferral requires a clean tracked registry'],
      ['--write', 'Refresh observed evidence while preserving reviewed lifecycle fields'],
      ['preflight', 'Brief prior specs, or gate a generated draft with --path'],
      ['approve', 'Record the approval of a spec, and with --delivery its planned, in_progress or implemented state; --as says whether a person or an agent approved'],
      ['complete', 'Plan or apply the implemented→verified evidence transaction'],
      ['require', 'Spec-first gate: a change to governed paths must name its spec or declare Spec-Exempt (exit 1 uncovered, 2 inconclusive)'],
      ['reanchor', 'Move recorded revisions a squash merge discarded (SPR008) to a commit on HEAD\'s history with byte-identical evidence'],
      ['--to <revision>', 'With reanchor: target commit (a SHA, branch, tag or HEAD; the full SHA is recorded); required, with --reason, when the old revision no longer resolves'],
      ['--from <revision>', 'With reanchor --to: move only this recorded revision, when a spec\'s dangling revisions came from different merges'],
      ['--message-file <path>', 'With require: PR description or extra text to search for spec references'],
      ['--id <spec-id>', 'Immutable spec identity to approve, complete or re-anchor'],
      ['--canonical-doc <path>', 'With approve or complete: the reviewed canonical document the spec affects (SPC005); repeatable, must exist, stored sorted and deduplicated, replaces the recorded list'],
      ['--stale', 'With complete: close again every spec whose evidence changed after its last review (SPR011), each keeping its canonical documents and persistence, in one transaction; writes nothing and lists every blocker when any spec is blocked. Takes no --id, --since, --canonical-doc, --persistence or --successor'],
      ['--persistence <model>', 'With approve or complete: living, flow_forward or flow_back. A verified living spec stays in active context (DLC002 is not raised for it)'],
      ['--delivery <state>', 'With approve: planned, in_progress or implemented (verified is recorded by complete)'],
      ['--all --plan', 'With approve or complete: read-only; list every spec\'s next lifecycle step, the approvers it accepts, the command that records it and what blocks it'],
      ['--as <person|agent>', 'With approve, complete or an attested reanchor: who records it (default person). specs.approvers in .docguard.json decides which kinds each step accepts; the default is person only'],
      ['--role <text>', 'With --as: the approver\'s role, for example maintainer or reviewer (required for an agent)'],
      ['--model <text>', 'With --as agent: the model that reviewed it'],
      ['--evidence <path>', 'With --as: a tracked file in this project that holds the review'],
      ['--since <ref>', 'Reconciliation baseline: required when none is recorded; otherwise an older ref widens the review, and a newer one is accepted only when the recorded range exceeds the diff budgets even read in batches, and is recorded as narrowedFrom'],
      ['--reason <text>', 'Reviewed implementation outcome required for completion writes'],
      ['--deviation <text>', 'Accepted deviation to record; repeatable'],
      ['--successor <id>', 'Approved current successor spec to record'],
      ['--path <spec>', 'Generated spec to compare against current lifecycle state'],
      ['--format json', 'Machine-readable registry or preflight result'],
    ],
    examples: ['docguard specs --check', 'docguard specs --write', 'docguard specs preflight --path specs/007-feature/spec.md', 'docguard specs approve --id acme.feature --delivery implemented --write', 'docguard specs require --since origin/main --message-file pr-body.txt', 'docguard specs complete --id acme.feature --since main --canonical-doc docs-canonical/ARCHITECTURE.md --persistence living --write --reason "Reviewed implementation"', 'docguard specs complete --stale --reason "Reviewed the edits" --write', 'docguard specs reanchor --id acme.feature --write'],
  },
  anchors: {
    summary: 'List every code→requirement link, the symbol, statement, route or file it anchors to, and the tier that resolved it.',
    usage: 'docguard anchors [--spec <id>] [--state <state>] [--file <path>] [--format json] [--no-cache] | docguard anchors --orphans [--spec <id>] [--file <path>] [--format json] | docguard anchors accept (--link <key> | --spec <id> | --file <path>) --reason <text> [--bulk] [--gitattributes] | docguard anchors accept --baseline --bulk --reason <text> | docguard anchors accept --remove <key> --reason <text> | docguard anchors disposition (--symbol <file>#<name> | --file <path> --bulk) --kind derived|dead|infrastructure --reason <text> | docguard anchors disposition --remove <file>#<name> --reason <text> | docguard anchors merge (--check | --write)',
    flags: [
      ['accept', 'Record a review of the selected links in .docguard/anchor-lock.jsonl (or .docguard-anchor-lock.jsonl), bound to the fingerprints it saw'],
      ['disposition', 'Record why an untagged symbol implements no requirement: --kind derived, dead or infrastructure'],
      ['merge', 'Normalize the lock: one line per link (the line that matches the code now stands), conflict markers resolved. --check exits 2 when it is not normalized; --write rewrites it and lists the links that still need review'],
      ['--orphans', 'List the exported or top-level symbols under the governed paths that no tag anchors'],
      ['--symbol <file>#<name>', 'With disposition: the one untagged symbol'],
      ['--kind <kind>', 'With disposition: derived (an unwritten requirement), dead, or infrastructure'],
      ['--spec <id>', 'Only links to this Spec ID (with accept: select them)'],
      ['--file <path>', 'Only links in this file (with accept: select them)'],
      ['--link <key>', 'With accept: the one link to accept'],
      ['--state <state>', 'Only links in this state: unreviewed, baselined, reviewed, suspect, lost, retired-target, unverifiable'],
      ['--reason <text>', 'With accept: what you checked (10-500 characters)'],
      ['--bulk', 'With accept: confirm a selection of more than one link'],
      ['--baseline', 'With accept --bulk: stamp every unreviewed link as baselined (adoption), never as reviewed'],
      ['--remove <key>', 'With accept: delete a lock entry, such as a lost link; with disposition: <file>#<name>'],
      ['--gitattributes', 'With accept: also add the lock\'s merge=union line to .gitattributes'],
      ['--check', 'With merge: exit 2 when the lock is not one line per link in canonical order; writes nothing'],
      ['--write', 'With merge: normalize the lock (resolve duplicate lines and git conflict markers) and list the links that still need review'],
      ['--no-cache', 'Ignore the per-file extraction cache in .docguard/'],
      ['--format json', 'Machine-readable output'],
    ],
    examples: ['docguard anchors', 'docguard anchors --state suspect --format json', 'docguard anchors accept --baseline --bulk --gitattributes --reason "adopt requirement anchors"', 'docguard anchors merge --check', 'docguard anchors merge --write', "docguard anchors accept --link 'acme.billing#FR-003|src/pricing.mjs|applyDiscount|symbol' --reason \"rounding fix keeps FR-003\""],
  },
  review: {
    summary: 'Record what a document review checked, and review a document or section when the code it names changes.',
    usage: 'docguard review [--format json] | docguard review --accept <doc>#<section>|<doc> --reason <text> | docguard review --prune | docguard review --suggest <doc>',
    flags: [
      ['--accept <doc>', 'Record a document review in .docguard/doc-reviews.json (or .docguard-doc-reviews.json): the commit and a fingerprint of every file the document references (requires --reason; spec 095)'],
      ['--accept <doc>#<id>', 'Record a section review: fingerprint the section\'s covers= dependencies at HEAD (requires --reason)'],
      ['--reason <text>', 'With --accept: what you checked (8-500 characters)'],
      ['--prune', 'Remove lock entries whose section no longer declares covers='],
      ['--suggest <doc>', 'Propose covers= values from paths the doc already mentions (low confidence; never writes)'],
      ['--format json', 'Machine-readable status'],
    ],
    examples: ['docguard review', 'docguard review --accept AGENTS.md --reason "Key files checked against src/probe and package scripts"', 'docguard review --accept docs-canonical/ARCHITECTURE.md#as-built --reason "Checked against checkAsBuiltSync"', 'docguard review --suggest docs-canonical/ARCHITECTURE.md'],
  },
  rules: {
    summary: 'Which agent instruction files each harness loads for a path, why, and how many bytes.',
    usage: 'docguard rules --for <path> [--harness <name>] [--format json]',
    flags: [
      ['--for <path>', 'Project-relative path to resolve (it need not exist)'],
      ['--harness <name>', 'Only one harness: codex, claude, cursor, copilot, openhands'],
      ['--format json', 'Machine-readable listing'],
    ],
    examples: ['docguard rules --for src/api/users.ts', 'docguard rules --for src/api/users.ts --harness cursor --format json'],
  },
  sensor: {
    summary: 'Run guard as an AWS AI-DLC sensor: one JSON line { pass, findings_count, findings, verdicts }, cached per tree state. Used by the docguard AI-DLC plugin.',
    usage: 'docguard sensor --aidlc [--stage <slug>] [--output-path <path>]',
    flags: [
      ['--aidlc', 'Speak the AI-DLC sensor contract (required)'],
      ['--stage <slug>', 'The AI-DLC stage firing the sensor (recorded in the cache)'],
      ['--output-path <path>', 'The output file the gate fired for (the whole project is checked either way)'],
    ],
    examples: ['docguard sensor --aidlc --stage code-generation'],
  },
  policy: {
    summary: 'Enforcement ladder: each finding code\'s configured level, and which advisory codes this project\'s CI history shows are ready to promote. Writes nothing.',
    usage: 'docguard policy [--window <n>] [--format json]',
    flags: [
      ['--window <n>', 'Usable CI runs to weigh (default 5); runs with observation gaps never count'],
      ['--format json', 'The full report'],
    ],
    examples: ['docguard policy', 'docguard policy --window 10 --format json'],
  },
  ignore: {
    summary: 'Every suppression in the project, with its reason, expiry, state and source. Writes nothing.',
    usage: 'docguard ignore [--owner <owner>] [--format json|claimspec]',
    flags: [
      ['--owner <owner>', 'Only the suppressions that name this owner (owner:@handle, team/name or email)'],
      ['--format json', 'The suppression model plus the claimspec export report'],
      ['--format claimspec', 'A claimspec v1 ignore document on stdout (reasoned .docguardignore entries only); what it leaves out goes to stderr'],
    ],
    examples: ['docguard ignore', 'docguard ignore --format claimspec > ignore.claimspec.json'],
  },
  mcp: {
    summary: 'MCP server (stdio, or --transport http on loopback/API-key host) exposing guard, score, verify, and doc retrieval tools.',
    usage: 'docguard mcp [--transport stdio|http] [--host <addr>] [--port <n>] [--path </mcp>] [--api-key <key>] [--allowed-hosts <csv>] [--root <dir>]...',
    flags: [
      ['--transport <mode>', 'stdio (default) or http (Streamable HTTP)'],
      ['--host <addr>', 'Bind address for http (default 127.0.0.1; non-loopback requires --api-key)'],
      ['--port <n>', 'HTTP port (default 8585; 0 for ephemeral)'],
      ['--path <path>', 'HTTP mount path (default /mcp)'],
      ['--api-key <key>', 'Bearer / X-API-Key secret (or DOCGUARD_API_KEY)'],
      ['--allowed-hosts <csv>', 'Comma-separated Host header allowlist (or DOCGUARD_ALLOWED_HOSTS)'],
      ['--root <dir>', 'Additional served project root (repeatable)'],
    ],
    examples: ['docguard mcp', 'docguard mcp --transport http --port 8585', 'docguard mcp --transport http --host 0.0.0.0 --api-key secret --allowed-hosts proxy.example'],
  },
  diagnose: {
    summary: 'Run guard and print one fix prompt per issue, for you or an AI agent.',
    usage: 'docguard diagnose [--auto [--force]] [--format text|json|prompt] [--debate]',
    flags: [
      ['--auto', 'Apply the mechanical fixes first, then print prompts for what is left'],
      ['--force', 'With --auto: allow edits outside docguard:generated docs'],
      ['--format json', 'Machine-readable issues with fixKind, command and llmCommand'],
      ['--format prompt', 'One prompt to paste into an AI agent'],
      ['--debate', 'Print a multi-perspective review prompt instead of the single AI prompt'],
    ],
    examples: ['docguard diagnose', 'docguard diagnose --auto', 'docguard diagnose --format json'],
  },
  explain: {
    summary: 'Explain a finding code, a validator key or warning text: what it means, why, and how to fix it.',
    usage: 'docguard explain <code | validator | text> [--format json]',
    flags: [
      ['--format json', 'Machine-readable explanation'],
    ],
    examples: ['docguard explain SEC001', 'docguard explain requirementAnchors', 'docguard explain "is not on this branch"'],
  },
  report: {
    summary: 'Compliance-evidence bundle: guard, score, ALCOA+ and an integrity hash.',
    usage: 'docguard report [--format json] [--out <file>]',
    flags: [
      ['--format json', 'The machine bundle instead of Markdown'],
      ['--out <file>', 'Write the report to a file instead of stdout'],
    ],
    examples: ['docguard report', 'docguard report --format json --out docguard-report.json'],
  },
  watch: {
    summary: 'Run guard again each time a watched file changes.',
    usage: 'docguard watch [--auto-fix]',
    flags: [
      ['--auto-fix', 'When guard finds issues, print the fix prompts too'],
    ],
    examples: ['docguard watch', 'docguard watch --auto-fix'],
  },
  demo: {
    summary: 'A 30-second tour: run guard and score against a sample project in a temporary folder.',
    usage: 'docguard demo [--keep] [--quiet]',
    flags: [
      ['--keep', 'Keep the temporary sample project and print its path'],
      ['--quiet', 'Do not print the cleanup line'],
    ],
    examples: ['npx docguard-cli demo'],
  },
  hooks: {
    summary: 'Git hooks (deprecated form of `docguard init --with hooks`) and the Claude Code nudge hook.',
    usage: 'docguard hooks [--type <hook>] [--list] [--remove] [--auto-fix] | docguard hooks --claude [--remove]',
    flags: [
      ['--type <hook>', 'Install one hook: pre-commit, pre-push or commit-msg (installs only the hook)'],
      ['--list', 'List the hooks and whether each is installed'],
      ['--remove', 'Remove the hooks DocGuard installed'],
      ['--auto-fix', 'With pre-commit: apply mechanical fixes before guard'],
      ['--claude', 'Install (or with --remove, remove) the Claude Code PostToolUse nudge hook; not deprecated'],
    ],
    examples: ['docguard init --with hooks --type pre-commit', 'docguard hooks --claude'],
  },
  reconcile: {
    summary: 'Classify changed implementation facts, approved intent, decisions, and unsupported evidence.',
    usage: 'docguard reconcile --since <ref> [--check|--write] [--format json]',
    flags: [
      ['--since <ref>', 'Required Git baseline for the review graph'],
      ['--check', 'Exit 2 while reviewed reconciliation remains'],
      ['--write', 'Apply only deterministic generated-section refreshes'],
      ['--format json', 'Machine-readable nodes, edges, classifications, and write plan'],
    ],
    examples: ['docguard reconcile --since main --format json', 'docguard reconcile --since HEAD~1 --write'],
  },
};

// The --format values each command produces besides text. A command not listed reads no --format.
const FORMATS_BY_COMMAND = {
  __proto__: null,
  agent: ['json'], anchors: ['json'], badge: ['json'], ci: ['json'], diagnose: ['json', 'prompt'], diff: ['json'],
  explain: ['json'], feedback: ['json'], fix: ['json', 'prompt'], generate: ['json'], guard: ['json', 'sarif', 'junit'],
  audit: ['json', 'sarif', 'junit'], ignore: ['json', 'claimspec'], impact: ['json'], memory: ['json'], policy: ['json'],
  ratchet: ['json'], reconcile: ['json'], report: ['json'], retire: ['json'], review: ['json'], rules: ['json'],
  score: ['json'], specs: ['json'], sync: ['json'], trace: ['json', 'csv', 'reqif'], verify: ['json'],
};

// Aliases print their target's page, with one line that says so.
const HELP_ALIASES = {
  __proto__: null,
  audit: { target: 'guard', note: '`docguard audit` is a permanent alias of `docguard guard`.' },
  setup: { target: 'init', note: '`docguard setup` is deprecated: use `docguard init --wizard`.' },
  agents: { target: 'init', note: '`docguard agents` is deprecated: use `docguard init --with agents` (with --sync or --check for maintenance).' },
  badge: { target: 'init', note: '`docguard badge` is deprecated: use `docguard init --with badge`.' },
  llms: { target: 'init', note: '`docguard llms` is deprecated: use `docguard init --with llms`.' },
  publish: { target: 'init', note: '`docguard publish` is deprecated: use `docguard init --with publish`.' },
  impact: { target: 'diff', note: '`docguard impact` is deprecated: use `docguard diff --since <ref>`.' },
};

function printCommandHelp(command) {
  const alias = HELP_ALIASES[command];
  if (alias) {
    console.log(`${c.yellow}${alias.note}${c.reset}`);
    command = alias.target;
  }
  const h = COMMAND_HELP[command];
  if (!h) { printHelp(); return; } // no focused entry — global help still lists it
  printBanner();
  console.log(`${c.bold}docguard ${command}${c.reset} — ${h.summary}\n`);
  console.log(`${c.bold}Usage:${c.reset}\n  ${h.usage}\n`);
  if (h.flags?.length) {
    console.log(`${c.bold}Options:${c.reset}`);
    for (const [flag, desc] of h.flags) console.log(`  ${c.cyan}${flag.padEnd(18)}${c.reset} ${desc}`);
    console.log('');
  }
  if (h.examples?.length) {
    console.log(`${c.bold}Examples:${c.reset}`);
    for (const ex of h.examples) console.log(`  ${c.dim}${ex}${c.reset}`);
    console.log('');
  }
  console.log(`${c.dim}All commands: ${c.cyan}docguard --help${c.reset}`);
}

// ── Main ───────────────────────────────────────────────────────────────────
async function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  // Parse flags
  const flags = {
    dir: '.',
    dirExplicit: false,
    verbose: false,
    format: 'text',
    fix: false,
    force: false,
    agent: null,
  };

  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--dir' && args[i + 1]) {
      flags.dir = args[i + 1];
      flags.dirExplicit = true;
      i++;
    } else if (args[i] === '--verbose') {
      flags.verbose = true;
    } else if (args[i] === '--format' && args[i + 1]) {
      flags.format = args[i + 1];
      i++;
    } else if (args[i] === '--fix') {
      flags.fix = true;
    } else if (args[i] === '--force') {
      flags.force = true;
    } else if (args[i] === '--allow-partial') {
      flags.allowPartial = true;
    } else if (args[i] === '--agent' && args[i + 1]) {
      flags.agent = args[i + 1];
      i++;
    } else if (args[i] === '--type' && args[i + 1]) {
      flags.type = args[i + 1];
      i++;
    } else if (args[i] === '--list') {
      flags.list = true;
    } else if (args[i] === '--remove' && command !== 'anchors') {
      flags.remove = true;
    } else if (args[i] === '--aidlc' && command === 'sensor') {
      flags.aidlc = true;
    } else if ((args[i] === '--stage' || args[i] === '--output-path') && args[i + 1] && command === 'sensor') {
      flags[args[i] === '--stage' ? 'stage' : 'outputPath'] = args[i + 1];
      i++;
    } else if (args[i] === '--window' && args[i + 1]) {
      flags.window = args[i + 1];
      i++;
    } else if (args[i] === '--ratchet' && (command === 'ci' || command === 'ratchet')) {
      // `ci --ratchet [file]` (docguard.ratchet-gate#FR-001): the file is optional; default .docguard-ratchet.json.
      flags.ratchet = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
    } else if ((args[i] === '--base' || args[i] === '--base-baseline' || args[i] === '--exceptions') && args[i + 1] && (command === 'ci' || command === 'ratchet')) {
      flags[args[i] === '--base' ? 'base' : args[i] === '--base-baseline' ? 'baseBaseline' : 'exceptions'] = args[++i];
    } else if (args[i] === '--update' && command === 'ratchet') {
      flags.update = true;
    } else if (args[i] === '--threshold' && args[i + 1]) {
      flags.threshold = args[i + 1];
      i++;
    } else if (args[i] === '--fail-on-warning') {
      flags.failOnWarning = true;
    } else if (args[i] === '--fail-on-inconclusive') {
      flags.failOnInconclusive = true;
    } else if (args[i] === '--auto') {
      flags.auto = true;
    } else if (args[i] === '--write') {
      flags.write = true;
    } else if (args[i] === '--tests') {
      // v0.28 (field report #10): `docguard sync --tests` reconciles the
      // TEST-SPEC Source-to-Test Map from disk.
      flags.tests = true;
    } else if (args[i] === '--semantic') {
      // v0.28 (field report #5): `docguard verify --semantic` extracts
      // documented numbers/enums/limits for the agent to check against code.
      flags.semantic = true;
    } else if ((args[i] === '--as' || args[i] === '--role' || args[i] === '--model') && args[i + 1] && command === 'specs') {
      // `specs approve|complete|reanchor --as <kind> --role <r> --model <m>` (docguard.agent-approvals#FR-003)
      flags[args[i].slice(2)] = args[++i];
    } else if (args[i] === '--evidence' && args[i + 1] && !args[i + 1].startsWith('--') && command === 'specs') {
      // `specs approve|complete|reanchor --evidence <path>`: the approver's tracked review file.
      flags.approverEvidence = args[++i];
    } else if (args[i] === '--evidence' && args[i + 1] && !args[i + 1].startsWith('--') && (command === 'retire' || command === 'archive')) {
      flags.evidencePaths = flags.evidencePaths || [];
      flags.evidencePaths.push(args[++i]);
    } else if (args[i] === '--evidence') {
      flags.evidence = true;
    } else if (args[i] === '--instructions') {
      // v0.30: `docguard verify --instructions` audits AGENTS.md/CLAUDE.md for
      // duplicate/contradictory/stale rules (MemoryLint-inspired).
      flags.instructions = true;
    } else if (args[i] === '--full') {
      // v0.29: `docguard llms --full` emits llms-full.txt (inline doc bodies,
      // the Mintlify-popularized companion to the llms.txt index).
      flags.full = true;
    } else if (args[i] === '--pack') {
      // v0.29: `docguard memory --pack` writes .docguard/context-pack.md — a
      // compact code-truth-stamped session-start context for AI agents.
      flags.pack = true;
    } else if (args[i] === '--sync') {
      // v0.29: `docguard agents --sync` regenerates the agent-file family
      // (CLAUDE.md, GEMINI.md, copilot-instructions, .cursor rules) from
      // AGENTS.md — the canonical source. Kills hand-duplication drift.
      flags.sync = true;
    } else if (args[i] === '--check') {
      // v0.29: `docguard agents --check` — CI staleness gate for the synced
      // agent-file family (exit 2 when a variant is missing or stale).
      flags.check = true;
    } else if (args[i] === '--plan') {
      flags.plan = true;
    } else if (args[i] === '--since' && args[i + 1]) {
      flags.since = args[i + 1];
      i++;
    } else if (args[i] === '--show-failing') {
      flags.showFailing = true;
    } else if (args[i] === '--check-only') {
      flags.checkOnly = true;
    } else if (args[i] === '--apply') {
      flags.apply = true;
    } else if (args[i] === '--schema-only') {
      flags.schemaOnly = true;
    } else if (args[i] === '--changed-only') {
      flags.changedOnly = true;
    } else if (args[i] === '--reverse') {
      flags.reverse = true;
    } else if (args[i] === '--compact') {
      flags.compact = true;
    } else if (args[i] === '--symbols') {
      flags.symbols = true;
    } else if (args[i] === '--owners') {
      flags.owners = true;
    } else if ((args[i] === '--export' || args[i] === '--consolidate') && args[i + 1] && command === 'memory') {
      flags[args[i].slice(2)] = args[i + 1];
      i++;
    } else if (args[i] === '--space' && args[i + 1] && command === 'memory') {
      flags.space = args[i + 1];
      i++;
    } else if (args[i] === '--owner' && args[i + 1] && command === 'ignore') {
      flags.owner = args[i + 1];
      i++;
    } else if (args[i] === '--suggest' && command === 'trace') {
      flags.suggest = true;
    } else if (args[i] === '--features') {
      // v0.30: `docguard trace --features` — per-feature spec-adherence report.
      flags.features = true;
    } else if (args[i] === '--history') {
      flags.history = true;
    } else if (args[i] === '--force-redo') {
      flags.forceRedo = true;
    } else if (args[i] === '--pr') {
      flags.pr = true;
    } else if (args[i] === '--timings' || args[i] === '--show-timings') {
      // v0.14-Q2: per-validator timing display. Renamed from `--profile` to
      // avoid collision with `docguard init --profile <name>`. `--show-timings`
      // is the long form for users who prefer explicit verbs.
      flags.timings = true;
    } else if (args[i] === '--trend') {
      flags.trend = true;
    } else if (args[i] === '--no-history') {
      flags.noHistory = true;
    } else if (args[i] === '--update-baseline') {
      flags.updateBaseline = true;
    } else if (args[i] === '--no-baseline') {
      flags.noBaseline = true;
    } else if (args[i] === '--out' && args[i + 1]) {
      flags.out = args[i + 1];
      i++;
    } else if (args[i] === '--quiet' || args[i] === '-q') {
      // v0.16-P5: suppress the banner.
      // Useful inside git hooks (every commit prints the banner otherwise)
      // and any CI/script that pipes docguard's output.
      flags.quiet = true;
    } else if (args[i] === '--no-spec-kit') {
      // v0.16-P8: opt-out of automatic Spec Kit init during `docguard init`.
      // Skips Spec Kit only (no `specify` call, no .specify/); DocGuard's own
      // agent skills still install (docguard.spec-kit-integration-honesty#FR-007).
      flags.noSpecKit = true;
    } else if (args[i] === '--spec-kit') {
      // v0.24: explicit opt-IN to the Spec Kit framework scaffold. The
      // `starter` profile skips that scaffold by default (minimal, for side
      // projects — it would otherwise drop ~30 files); pass --spec-kit to
      // include it anyway. No effect on other profiles (already on by default).
      flags.specKit = true;
    } else if (args[i] === '--pin') {
      // v0.17-P1: `docguard guard --pin` records the running CLI version
      // into .docguard.json (`docguardVersion` field) after a successful run.
      // Different from `--pr` (used by upgrade) — this is for guard.
      flags.pin = true;
    } else if (args[i] === '--diff') {
      // v0.17-P2: `docguard memory --diff` drills into accuracy mismatches.
      // Distinct from the `diff` command itself (which is a top-level cmd).
      flags.diff = true;
    } else if (args[i] === '--with' && args[i + 1]) {
      // v0.20: `docguard init --with agents,hooks,ci,badge,llms,publish`
      // folds the six standalone scaffolders into init. Comma-separated
      // names, each dispatched to the matching runner after init finishes.
      flags.with = args[i + 1].split(',').map(s => s.trim()).filter(Boolean);
      i++;
    } else if (args[i] === '--wizard') {
      // v0.20: `docguard init --wizard` runs the 7-step interactive
      // onboarding flow (previously `docguard setup`). `setup` keeps
      // working as a deprecation alias.
      flags.wizard = true;
    } else if (args[i] === '--skeleton') {
      // v0.21: `docguard init --skeleton` opts out of smart "scan and propose"
      // detection and forces the blank-template path. Useful for greenfield
      // projects and CI flows that want deterministic output.
      flags.skeleton = true;
    } else if (args[i] === '--keep') {
      // v0.21: `docguard demo --keep` doesn't delete the temp fixture after
      // running (useful for poking around what DocGuard set up).
      flags.keep = true;
    } else if (args[i] === '--for' && args[i + 1]) {
      flags.for = args[++i];
    } else if (args[i] === '--harness' && args[i + 1]) {
      flags.harness = args[++i];
    } else if (args[i] === '--task') {
      flags.task = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : '';
    } else if (args[i] === '--skip-prompts' || args[i] === '--yes' || args[i] === '-y') {
      flags.skipPrompts = true;
    } else if (args[i] === '--help' || args[i] === '-h') {
      // Capture --help / -h before the positional-argument fallback so `-h`
      // never falls into `flags.args` and executes the subcommand.
      flags.help = true;
    } else if (!args[i].startsWith('--') && i > 0) {
      // Positional args go into flags.args for commands that take them (e.g.
      // `docguard trace --reverse <path>`). Skip the command itself (i === 0).
      flags.args = flags.args || [];
      flags.args.push(args[i]);
    } else if (args[i] === '--doc' && args[i + 1]) {
      flags.doc = args[i + 1];
      i++;
    } else if (args[i] === '--profile' && args[i + 1]) {
      flags.profile = args[i + 1];
      i++;
    } else if (args[i] === '--enforcement' && args[i + 1]) {
      flags.enforcement = args[i + 1];
      i++;
    } else if (args[i] === '--tax') {
      flags.tax = true;
    } else if (args[i] === '--alcoa') {
      flags.alcoa = true;
    } else if (args[i] === '--warnings-exit-zero') {
      flags.warningsExitZero = true;
    } else if (args[i] === '--consolidate-state') {
      flags.consolidateState = true;
    } else if (args[i] === '--auto-fix') {
      flags.autoFix = true;
    } else if (args[i] === '--platform' && args[i + 1]) {
      flags.platform = args[i + 1];
      i++;
    } else if (args[i] === '--no-fix') {
      flags.noFix = true;
    } else if (args[i] === '--no-indirect') {
      // impact: skip the reverse-import-graph (indirect code→doc) analysis.
      flags.indirect = false;
    } else if (args[i] === '--prs') {
      // impact: open-PR doc-conflict analysis (needs the gh CLI).
      flags.prs = true;
    } else if (args[i] === '--claude') {
      // hooks: install/remove the Claude Code agent nudge hook.
      flags.claude = true;
    } else if (args[i] === '--transport' && args[i + 1]) {
      // mcp: stdio (default) or http (Streamable HTTP, team-shared server).
      flags.transport = args[i + 1];
      i++;
    } else if (args[i] === '--port' && args[i + 1]) {
      flags.port = args[i + 1];
      i++;
    } else if (args[i] === '--host' && args[i + 1]) {
      flags.host = args[i + 1];
      i++;
    } else if (args[i] === '--api-key' && args[i + 1]) {
      flags.apiKey = args[i + 1];
      i++;
    } else if (args[i] === '--allowed-hosts' && args[i + 1] && command === 'mcp') {
      flags.allowedHosts = args[i + 1];
      i++;
    } else if (args[i] === '--root' && args[i + 1]) {
      // mcp: another directory tree tool calls may target with projectDir
      // (repeatable). The served directory is always one
      // @implements docguard.mcp-project-confinement#FR-005 {scope=statement}
      flags.roots = flags.roots || [];
      flags.roots.push(args[i + 1]);
      i++;
    } else if (args[i] === '--message-file' && args[i + 1]) {
      // `specs require`: pull-request description or commit text, read from a
      // file so CI never interpolates an untrusted body into a shell command.
      flags.messageFile = args[i + 1];
      i++;
    } else if (args[i] === '--path' && args[i + 1]) {
      if (command === 'retire' || command === 'archive') {
        flags.paths = flags.paths || [];
        flags.paths.push(args[i + 1]);
      } else {
        // mcp --transport http: HTTP mount path (default /mcp).
        flags.path = args[i + 1];
      }
      i++;
    } else if (args[i] === '--accept' && args[i + 1] && command === 'review') {
      flags.accept = args[i + 1];
      i++;
    } else if (args[i] === '--suggest' && command === 'review') {
      // docguard.output-ux#FR-012: `--suggest` with no document is a usage
      // error, not a silent fall-through to the status view.
      if (args[i + 1] && !args[i + 1].startsWith('--')) { flags.suggest = args[i + 1]; i++; }
      else flags.suggest = true;
    } else if (args[i] === '--prune' && command === 'review') {
      flags.prune = true;
    } else if (args[i] === '--spec' && args[i + 1] && command === 'anchors') {
      flags.spec = args[++i];
    } else if (args[i] === '--file' && args[i + 1] && command === 'anchors') {
      flags.file = args[++i];
    } else if (args[i] === '--state' && args[i + 1] && command === 'anchors') {
      flags.state = args[++i];
    } else if (args[i] === '--no-cache' && command === 'anchors') {
      flags.noCache = true;
    } else if (args[i] === '--link' && args[i + 1] && command === 'anchors') {
      flags.link = args[++i];
    } else if (args[i] === '--remove' && args[i + 1] && command === 'anchors') {
      flags.remove = args[++i];
    } else if (args[i] === '--bulk' && command === 'anchors') {
      flags.bulk = true;
    } else if (args[i] === '--baseline' && (command === 'anchors' || command === 'init')) {
      flags.baseline = true;
    } else if (args[i] === '--pointers-only' && command === 'init') {
      flags.pointersOnly = true;
    } else if (args[i] === '--gitattributes' && command === 'anchors') {
      flags.gitattributes = true;
    } else if (args[i] === '--matrix' && command === 'trace') {
      flags.matrix = true;
    } else if (args[i] === '--output' && args[i + 1] && command === 'trace') {
      flags.out = args[++i];
    } else if (args[i] === '--spec' && args[i + 1] && command === 'trace') {
      flags.spec = args[++i];
    } else if (args[i] === '--orphans' && command === 'anchors') {
      flags.orphans = true;
    } else if (args[i] === '--symbol' && args[i + 1] && command === 'anchors') {
      flags.symbol = args[++i];
    } else if (args[i] === '--kind' && args[i + 1] && command === 'anchors') {
      flags.kind = args[++i];
    } else if (args[i] === '--from' && args[i + 1] && command === 'specs') {
      flags.from = args[++i];
    } else if (args[i] === '--to' && args[i + 1] && command === 'specs') {
      // `specs reanchor --to <revision>` (docguard.completion-revision-anchoring#FR-003)
      flags.to = args[i + 1];
      i++;
    } else if (args[i] === '--reason' && args[i + 1]) {
      flags.reason = args[i + 1];
      i++;
    } else if (args[i] === '--superseded-by' && args[i + 1]) {
      flags.supersededBy = args[i + 1];
      i++;
    } else if (args[i] === '--evidence' && args[i + 1]) {
      flags.evidencePaths = flags.evidencePaths || [];
      flags.evidencePaths.push(args[i + 1]);
      i++;
    } else if (args[i] === '--retention-ref' && args[i + 1]) {
      flags.retentionRef = args[i + 1];
      i++;
    } else if (args[i] === '--spec' && args[i + 1] && command === 'generate') {
      // `generate --spec <area>`: as-built spec for one code area.
      flags.spec = args[i + 1];
      i++;
    } else if (args[i] === '--delivery' && args[i + 1] && command === 'specs') {
      // `specs approve --delivery <state>` (docguard.first-spec-preflight#FR-005)
      flags.delivery = args[++i];
    } else if (args[i] === '--canonical-doc' && args[i + 1] && command === 'specs') {
      // `specs complete|approve --canonical-doc <path>`, repeatable (docguard.completion-one-commit#FR-002)
      flags.canonicalDocs = flags.canonicalDocs || [];
      flags.canonicalDocs.push(args[++i]);
    } else if (args[i] === '--stale' && command === 'specs') {
      // `specs complete --stale`: close again every spec SPR011 flags (docguard.completion-upkeep#FR-004)
      flags.stale = true;
    } else if (args[i] === '--persistence' && args[i + 1] && command === 'specs') {
      // `specs complete|approve --persistence <model>` (docguard.completion-one-commit#FR-003)
      flags.persistence = args[++i];
    } else if (args[i] === '--id' && args[i + 1]) {
      flags.id = args[i + 1];
      i++;
    } else if (args[i] === '--deviation' && args[i + 1]) {
      flags.deviations = flags.deviations || [];
      flags.deviations.push(args[i + 1]);
      i++;
    } else if (args[i] === '--successor' && args[i + 1]) {
      flags.successor = args[i + 1];
      i++;
    } else if (args[i] === '--code') {
      flags.code = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : '';
    } else if (args[i] === '--all') {
      flags.all = true;
    } else if (args[i] === '--preview') {
      flags.preview = true;
    } else if (args[i] === '--classification' && args[i + 1]) {
      flags.classification = args[i + 1].replaceAll('-', '_');
      i++;
    } else if (args[i] === '--fixture-manifest' && args[i + 1]) {
      flags.fixtureManifest = args[i + 1];
      i++;
    } else if (args[i] === '--reduce') {
      flags.reduce = true;
    } else if (args[i] === '--contribution' && args[i + 1]) {
      flags.contribution = args[i + 1];
      i++;
    } else if (args[i] === '--signals') {
      flags.signals = true;
    } else if (args[i] === '--dora') {
      flags.dora = true;
    } else if (args[i] === '--debate') {
      flags.debate = true;
    } else if (args[i] === '--stdout') {
      flags.stdout = true;
    } else if (args[i].startsWith('-')) {
      // Nothing above read it: a misspelled flag (`--fail-on-warnng`) must not
      // silently drop the gate it meant to set.
      (flags.unknownFlags ||= []).push(args[i]);
    }
  }

  const projectDir = resolve(flags.dir);
  const usageError = (message) => {
    if (flags.format === 'json') process.stdout.write(`${JSON.stringify({ status: 'ERROR', error: message, exitCode: 1 }, null, 2)}\n`);
    else console.error(`${c.red}Error: ${message}${c.reset}`);
    process.exit(1);
  };
  const isCommand = command && !command.startsWith('-');
  if (isCommand && flags.unknownFlags?.length && !flags.help) {
    usageError(`unknown option ${flags.unknownFlags.join(', ')} for \`docguard ${command}\`. Run \`docguard ${command} --help\` for its options.`);
  }
  // A --format the command does not produce is an error, not a silent fall back to text.
  const formats = FORMATS_BY_COMMAND[command];
  if (isCommand && formats && flags.format !== 'text' && !formats.includes(flags.format) && !flags.help) {
    usageError(`\`docguard ${command}\` has no --format ${flags.format}; use ${['text', ...formats].join(', ')}.`);
  }
  if (isCommand && flags.dirExplicit && !existsSync(projectDir) && command !== 'init') {
    usageError(`directory not found: ${flags.dir}`);
  }

  if (!command || command === '--help' || command === '-h') {
    printHelp();
    process.exit(0);
  }

  if (command === '--version' || command === '-v') {
    console.log(`docguard v${VERSION}`);
    process.exit(0);
  }

  // v0.24: `docguard <command> --help` shows that command's own flags +
  // examples (field report B6); commands without a focused entry fall back to
  // the global help. Non-destructive (generate no longer scaffolds on --help).
  if (flags.help) {
    printCommandHelp(command);
    process.exit(0);
  }

  // `trace --matrix` exports CSV unless asked for ReqIF or JSON
  // (docguard.requirement-anchors#FR-037); the export is the whole of stdout.
  if (command === 'trace' && flags.matrix && !args.includes('--format')) flags.format = 'csv';

  // In JSON mode the entire stdout MUST be parseable JSON. The banner would
  // corrupt the output for any
  // programmatic consumer (CI, dashboards, the Score-on-PR Action recipe).
  // Headless flags (`--write`, `--check-only`, `--auto`) also suppress chrome.
  // v0.16-P5: --quiet (-q) joins the headless club for users who want
  // banner-free output without committing to a specific machine format.
  // v0.24 (field report): `--plan` is a read-only preview — "show me, don't
  // touch" — so it joins the club. (Skill installation no longer depends on
  // this flag: only init installs skills; see the scaffolding rule below.)
  // v0.29: 'sarif' joins 'json' — any machine format where stdout IS the
  // artifact belongs here, or the banner corrupts the payload.
  // v0.33: 'junit' joins for the same reason (GitLab/Jenkins parse stdout XML).
  // 'claimspec' (docguard ignore): stdout IS the claimspec document.
  // 'csv' and 'reqif' (`trace --matrix`): stdout IS the exported matrix.
  const jsonMode = flags.format === 'json' || flags.format === 'sarif' || flags.format === 'junit' || flags.format === 'claimspec'
    || flags.format === 'csv' || flags.format === 'reqif';
  // `agent` emits a machine task graph (JSON by default) — it must be banner-
  // free and side-effect-free like the other read-only commands.
  // `mcp`: stdout IS the JSON-RPC transport — any banner byte corrupts the stream.
  // `nudge-hook`: stdout is the Claude Code hook feedback channel — any banner
  // byte corrupts the JSON the hook runner parses.
  // `report` and `sensor` (an AI-DLC sensor line): stdout IS the artifact — banner
  // bytes would corrupt it for redirection/piping in both formats.
  // `--stdout` (memory --pack, llms): stdout IS the artifact, so no banner
  // (docguard.output-ux#FR-001).
  const headless = jsonMode || flags.stdout || flags.write || flags.checkOnly || flags.changedOnly || flags.quiet || flags.plan || command === 'agent' || command === 'mcp' || command === 'nudge-hook' || command === 'report' || command === 'sensor';

  if (!headless) printBanner();

  const { detectRepositoryRootGuidance, renderRepositoryRootGuidance } = await import('./repository-root.mjs');
  const rootGuidance = detectRepositoryRootGuidance(projectDir, {
    explicitDir: flags.dirExplicit,
    argv: args,
  });
  if (rootGuidance) {
    process.stderr.write(renderRepositoryRootGuidance(rootGuidance, { machine: jsonMode }) + '\n');
  }
  // MCP loads config per tool call (with throwOnError: true) so a broken cwd
  // .docguard.json does not prevent the server from starting.
  const config = command === 'mcp' ? {} : (await import('./config.mjs')).loadConfig(projectDir);
  // Init and diagnose --auto can scaffold several unrelated files and retain
  // their legacy default-layout contract. Generate, sync, and fix perform their
  // own target/section authorization so mapped layouts can use bounded writers.
  // `init` is deliberately absent: it configures a mapped layout and scaffolds
  // only the roles the mapping has not placed, so it never generates into a mapped
  // document. `setup` and `diagnose --auto` do generate and repair whole documents.
  const assertDefaultDocWrites = command === 'setup' || command === 'diagnose' && flags.auto
    ? (await import('./shared-doc-roles.mjs')).assertDefaultDocWrites
    : null;
  if (command === 'setup' || command === 'diagnose' && flags.auto) assertDefaultDocWrites(config);

  // `--no-baseline` disables the committed adoption baseline for this run —
  // threaded through config so guard, ci, report, and mcp all honor it the
  // same way runGuardInternal sees everything else.
  if (flags.noBaseline) config.baseline = false;

  // Scaffolding rule (docguard.read-only-commands#FR-001): only `init`, and the
  // aliases that run it (setup, agents, hooks, badge, llms, publish), may install
  // DocGuard's agent skills and slash commands. runInit calls ensureSkills
  // itself; the dispatcher never does. Every other command, in
  // every mode, writes only the outputs it documents. The v0.26 deny-list of
  // read-only commands that gated a dispatcher-wide install here failed open:
  // `rules`, `reconcile`, `upgrade`, `watch`, the `generate --spec` and `sync`
  // previews, and even an unknown command name scaffolded ~17 files.
  // @implements docguard.read-only-commands#FR-001 {scope=file}
  // @implements docguard.read-only-commands#FR-002 {scope=file}
  // @implements docguard.read-only-commands#FR-003 {scope=file}
  // @implements docguard.read-only-commands#FR-004 {scope=file}

  // v0.20: deprecation aliases. The legacy command keeps working until v1.0
  // and emits a yellow stderr warning suggesting the new shape. Quiet mode
  // (e.g. inside hooks) suppresses the warning so CI output stays clean.
  const DEPRECATED_COMMANDS = { __proto__: null,
    setup:   { since: '0.20', replacement: 'docguard init --wizard' },
    agents:  { since: '0.20', replacement: 'docguard init --with agents' },
    hooks:   { since: '0.20', replacement: 'docguard init --with hooks' },
    // `ci` was deprecated here in v0.20 → un-deprecated in v0.33: it is the
    // documented pipeline gate (guard + score + threshold), not a scaffolder.
    badge:   { since: '0.20', replacement: 'docguard init --with badge' },
    llms:    { since: '0.20', replacement: 'docguard init --with llms' },
    publish: { since: '0.20', replacement: 'docguard init --with publish' },
    impact:  { since: '0.20', replacement: 'docguard diff --since <ref>' },
  };

  // v0.20: dropped aliases — the 10 cute variants the audit identified.
  // `audit` is intentionally NOT here; it remains a permanent silent alias
  // for `guard` (per SURFACE-AUDIT §8.1 — older CI scripts depend on it).
  const DROPPED_ALIASES = { __proto__: null,
    onboard:        'setup (deprecated) — try `docguard init --wizard`',
    gen:            'generate',
    badges:         'badge (deprecated) — try `docguard init --with badge`',
    pipeline:       'ci (deprecated) — try `docguard init --with ci`',
    repair:         'fix',
    dx:             'diagnose',
    pub:            'publish (deprecated) — try `docguard init --with publish`',
    traceability:   'trace',
    'help-warning': 'explain',
    update:         'upgrade',
  };

  if (DROPPED_ALIASES[command]) {
    console.error(`${c.red}Unknown command: ${command}${c.reset}`);
    console.error(`${c.yellow}Hint: this alias was removed in v0.20. Try ${c.cyan}docguard ${DROPPED_ALIASES[command]}${c.yellow}.${c.reset}`);
    console.error(`${c.dim}Use the replacement shown above; removed aliases are not restored.${c.reset}`);
    process.exit(1);
  }

  // `hooks --claude` is a first-class new surface (agent nudge hook), not the
  // deprecated git-hooks alias — no deprecation warning for it.
  if (DEPRECATED_COMMANDS[command] && !flags.quiet && !(command === 'hooks' && flags.claude)) {
    const { since, replacement } = DEPRECATED_COMMANDS[command];
    console.error(`${c.yellow}⚠ Deprecated since v${since}:${c.reset} ${c.cyan}docguard ${command}${c.reset} → use ${c.cyan}${replacement}${c.reset}`);
    console.error(`${c.dim}  The old form remains compatible until v1.0.${c.reset}`);
  }

  switch (command) {
    case 'audit':
      // Permanent silent alias for guard (SURFACE-AUDIT §8.1).
      (await loadCommand('./commands/guard.mjs', 'runGuard'))(projectDir, config, flags);
      break;
    case 'init':
      await (await loadCommand('./commands/init.mjs', 'runInit'))(projectDir, config, flags);
      break;
    case 'setup':
      // v0.20: deprecated → dispatches to init --wizard
      await (await loadCommand('./commands/init.mjs', 'runInit'))(projectDir, config, { ...flags, wizard: true });
      break;
    case 'guard':
      (await loadCommand('./commands/guard.mjs', 'runGuard'))(projectDir, config, flags);
      break;
    case 'score':
      (await loadCommand('./commands/score.mjs', 'runScore'))(projectDir, config, flags);
      break;
    case 'diff':
      // v0.20: `docguard diff --since <ref>` dispatches to the impact-mode
      // analyzer (post-commit "which docs reference files changed since X").
      // Without --since it's the standard current-state drift report.
      if (flags.since) {
        (await loadCommand('./commands/impact.mjs', 'runImpact'))(projectDir, config, flags);
      } else {
        (await loadCommand('./commands/diff.mjs', 'runDiff'))(projectDir, config, flags);
      }
      break;
    case 'agents':
      // A staleness check or a sync must bypass init's scaffolding, skill
      // installation and Spec Kit step (docguard.docs-verification-findings#FR-003).
      if (flags.check || flags.sync) (await loadCommand('./commands/agents.mjs', 'runAgents'))(projectDir, config, flags);
      else await (await loadCommand('./commands/init.mjs', 'runInit'))(projectDir, config, { ...flags, with: ['agents'], skipPrompts: true });
      break;
    case 'generate':
      (await loadCommand('./commands/generate.mjs', 'runGenerate'))(projectDir, config, flags);
      break;
    case 'agent':
      // v0.26 (field report §2): one-shot, dependency-ordered task graph with
      // pre-filled code-truth + per-task verify. Read-only; JSON by default.
      // @implements docguard.task-specific-agent-context#FR-010 {scope=statement}
      (await loadCommand('./commands/agent.mjs', 'runAgent'))(projectDir, config, flags);
      break;
    case 'hooks':
      // Hooks only: never the setup wizard, the documents or the Spec Kit step,
      // in a set-up project or a bare git repository alike.
      (await loadCommand('./commands/hooks.mjs', 'runHooks'))(projectDir, config, flags);
      break;
    case 'nudge-hook':
      // Runtime for the Claude Code PostToolUse hook. stdout is the machine
      // channel (headless — see the jsonMode/banner gate above).
      (await loadCommand('./commands/hooks.mjs', 'runNudgeHook'))(projectDir);
      break;
    case 'badge':
      await (await loadCommand('./commands/init.mjs', 'runInit'))(projectDir, config, { ...flags, with: ['badge'], skipPrompts: true });
      break;
    case 'ratchet':
      (await loadCommand('./commands/ratchet.mjs', 'runRatchet'))(projectDir, config, flags);
      break;
    case 'ci':
      // v0.33: restored as a first-class command. The v0.20 deprecation
      // routed `ci` through runInit --with ci, which (a) scaffolded missing
      // docs INTO the CI workspace — a validate command mutating the tree —
      // and (b) printed init chrome into `--format json` stdout, corrupting
      // it for parsers. A pipeline gate must be read-only and machine-clean,
      // so it dispatches straight to runCI like guard/score.
      (await loadCommand('./commands/ci.mjs', 'runCI'))(projectDir, config, flags);
      break;
    case 'fix':
      (await loadCommand('./commands/fix.mjs', 'runFix'))(projectDir, config, flags);
      break;
    case 'diagnose':
      (await loadCommand('./commands/diagnose.mjs', 'runDiagnose'))(projectDir, config, flags);
      break;
    case 'watch':
      (await loadCommand('./commands/watch.mjs', 'runWatch'))(projectDir, config, flags);
      break;
    case 'sync':
      (await loadCommand('./commands/sync.mjs', 'runSync'))(projectDir, config, flags);
      break;
    case 'publish':
      await (await loadCommand('./commands/init.mjs', 'runInit'))(projectDir, config, { ...flags, with: ['publish'], skipPrompts: true });
      break;
    case 'trace':
      (await loadCommand('./commands/trace.mjs', 'runTrace'))(projectDir, config, flags);
      break;
    case 'llms':
      await (await loadCommand('./commands/init.mjs', 'runInit'))(projectDir, config, { ...flags, with: ['llms'], skipPrompts: true });
      break;
    case 'upgrade':
      await (await loadCommand('./commands/upgrade.mjs', 'runUpgrade'))(projectDir, config, flags);
      break;
    case 'impact':
      // v0.20: deprecated alias for `diff --since`. Default --since HEAD~1
      // matches impact's historical behavior.
      (await loadCommand('./commands/impact.mjs', 'runImpact'))(projectDir, config, { ...flags, since: flags.since || 'HEAD~1' });
      break;
    case 'explain':
      (await loadCommand('./commands/explain.mjs', 'runExplain'))(projectDir, config, flags);
      break;
    case 'feedback':
      // v0.27 (field report #3 / LLM feedback loop): collect low-confidence
      // findings (likely false positives) → local record + 1-click prefilled,
      // redacted, capped GitHub issue URL. Opt-in; nothing filed automatically.
      (await loadCommand('./commands/feedback.mjs', 'runFeedback'))(projectDir, config, flags);
      break;
    case 'verify':
      // v0.28 (field report #5): extract documented numbers/limits/enums as a
      // verification task list for the agent to check against code (semantic
      // drift — the class regex/AST can't see). Read-only.
      (await loadCommand('./commands/verify.mjs', 'runVerify'))(projectDir, config, flags);
      break;
    case 'report':
      // Compliance-evidence bundle (guard + score + ALCOA+ + fix history +
      // integrity hash). Evidence, not a gate — always exits 0; guard/ci fail
      // builds. Auditors need evidence collection that never self-censors.
      (await loadCommand('./commands/report.mjs', 'runReport'))(projectDir, config, flags);
      break;
    case 'mcp':
      // MCP stdio server — guard/score/explain/verify-claims/diagnose as tools
      // for MCP clients. Long-lived; resolves when stdin closes.
      await (await loadCommand('./commands/mcp.mjs', 'runMcp'))(projectDir, config, flags);
      break;
    case 'memory':
      (await loadCommand('./commands/memory.mjs', 'runMemory'))(projectDir, config, flags);
      break;
    case 'retire':
    case 'archive': // Development alias; `retire` avoids collision with Spec Kit Archive.
      (await loadCommand('./commands/retire.mjs', 'runArchive'))(projectDir, config, flags);
      break;
    case 'specs':
      (await loadCommand('./commands/specs.mjs', 'runSpecs'))(projectDir, config, flags);
      break;
    case 'reconcile':
      (await loadCommand('./commands/reconcile.mjs', 'runReconcile'))(projectDir, config, flags);
      break;
    case 'review':
      // docguard.doc-dependency-lock#FR-005: the doc lock's only writer.
      (await loadCommand('./commands/review.mjs', 'runReview'))(projectDir, config, flags);
      break;
    case 'anchors':
      // docguard.requirement-anchors#FR-021: read-only listing.
      (await loadCommand('./commands/anchors.mjs', 'runAnchors'))(projectDir, config, flags);
      break;
    case 'rules':
      // docguard.path-scoped-rules#FR-005: read-only.
      (await loadCommand('./commands/rules.mjs', 'runRules'))(projectDir, config, flags);
      break;
    case 'ignore':
      // docguard.ignore-reasons#FR-007, FR-008: read-only.
      (await loadCommand('./commands/ignore.mjs', 'runIgnore'))(projectDir, config, flags);
      break;
    case 'sensor':
      // docguard.aidlc-plugin#FR-001: AWS AI-DLC sensor contract (one JSON line).
      (await loadCommand('./commands/sensor.mjs', 'runSensor'))(projectDir, config, flags);
      break;
    case 'policy':
      // docguard.enforcement-ladder#FR-006–FR-010: read-only.
      (await loadCommand('./commands/policy.mjs', 'runPolicy'))(projectDir, config, flags);
      break;
    case 'demo':
      // v0.21: zero-install "ah-ha" moment — runs guard against a baked-in
      // fixture (templates/demo-fixture/) and prints curated drift findings
      // with real-world-impact annotations. No state changes outside the
      // temp fixture dir, which is cleaned up on exit.
      (await loadCommand('./commands/demo.mjs', 'runDemo'))(projectDir, config, flags);
      break;
    default:
      console.error(`${c.red}Unknown command: ${command}${c.reset}`);
      console.log(`Run ${c.cyan}docguard --help${c.reset} for usage.`);
      process.exit(1);
  }
}

main().catch((err) => {
  if (err?.code === 'EWRITE_PATH' || err?.name === 'WritePathError' || err?.name === 'ConfigError') {
    console.error(`Error: ${err.message}`);
    process.exitCode = err.exitCode || 1;
    return;
  }
  console.error(err?.stack || err?.message || String(err));
  process.exitCode = 1;
});
