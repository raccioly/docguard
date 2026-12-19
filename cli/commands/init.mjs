import { enforcementClosingLines, enforcementToWrite, modeAfterInit, freshProjectLines, parseEnforcementFlag, parseWizardAnswer, WIZARD_QUESTION } from '../init-enforcement.mjs';
import { assertDefaultDocWrites } from '../shared-doc-roles.mjs';
/**
 * Init Command — Initialize CDD documentation from templates
 *
 * Extension-First: When `specify` CLI is available, DocGuard delegates
 * LLM/IDE detection and spec-kit skill installation to spec-kit.
 * DocGuard then layers CDD-specific docs on top.
 *
 * Fallback: When `specify` is not available, DocGuard runs standalone
 * with a warning suggesting spec-kit installation.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, lstatSync, realpathSync, copyFileSync, statSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { listCanonicalDocs } from '../shared-ignore.mjs';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { execSync } from 'node:child_process';
import { c, PROFILES, CURRENT_SCHEMA_VERSION } from '../shared.mjs';
import { detectCanonicalLayout, applyDocRoles, mappedDefaultPaths } from '../shared-doc-roles.mjs';
import { autoDetectProjectType, getProjectTypeDefaults, loadConfig } from '../config.mjs';
import { hasE2ESuite } from '../shared-source.mjs';
import { detectProjectProfile } from '../scanners/project-type.mjs';
import { ensureSkills, detectAgentMode } from '../ensure-skills.mjs';
import { delegateSpecKitInit, MIN_SPEC_KIT_VERSION } from '../spec-kit-delegation.mjs';
import { readAgentSurface, readIntegrationLayout, readExtensionCommands, agentCommand, commandHint } from '../agent-surface.mjs';
import { safeWrite } from '../writers/generate-io.mjs';
import { labelContext } from '../shared-labels.mjs';
import { languageReadyScaffold } from '../shared-scaffold.mjs';
import { buildMemoryPlan } from '../scanners/memory-plan.mjs';
import { glossaryPath, starterGlossary } from '../shared-glossary.mjs';
import { CODE_EXTENSIONS as LANGUAGE_CODE_EXTENSIONS } from '../shared-languages.mjs';
import { runGuardInternal } from './guard.mjs';
import { saveBaseline, BASELINE_FILE } from '../writers/baseline.mjs';
import { resolveStatePath } from '../shared-state-paths.mjs';

// v0.20: scaffolder names that can be passed via `init --with <name>` and
// dispatched to their writers. CI scaffolding is distinct from the standalone
// `ci` validation gate; it copies the maintained workflow starter.
const SCAFFOLDER_DISPATCH = {
  __proto__: null,
  agents:  async (dir, cfg, flags) => (await import('./agents.mjs')).runAgents(dir, cfg, flags),
  hooks:   async (dir, cfg, flags) => (await import('./hooks.mjs')).runHooks(dir, cfg, flags),
  ci:      (dir, cfg, flags) => scaffoldCI(dir, flags, cfg),
  badge:   async (dir, cfg, flags) => (await import('./badge.mjs')).runBadge(dir, cfg, flags),
  llms:    async (dir, cfg, flags) => (await import('./llms.mjs')).runLlms(dir, cfg, flags),
  publish: async (dir, cfg, flags) => (await import('./publish.mjs')).runPublish(dir, cfg, flags),
  glossary: (dir, cfg) => scaffoldGlossary(dir, cfg),
};

/**
 * Write the starter glossary (docguard.glossary-and-plain-writing FR-017) at the configured path,
 * default docs/GLOSSARY.md. It never overwrites, `--force` included: a glossary is the project's own
 * decisions, so an existing file (or a symlink, which could lead outside the project) is left alone
 * and the command says so.
 * @implements docguard.glossary-and-plain-writing#FR-017
 * @returns {boolean} whether a file was written
 */
function scaffoldGlossary(projectDir, config) {
  const target = glossaryPath(projectDir, config);
  let present = target.exists;
  if (!present) { try { lstatSync(target.abs); present = true; } catch { /* nothing there */ } }
  if (present) {
    console.log(`  ${c.dim}⏭️  ${target.rel} exists; left alone${c.reset}`);
    return false;
  }
  safeWrite(target.abs, starterGlossary(projectDir, config));
  console.log(`  ${c.green}✅ ${target.rel} created${c.reset} ${c.dim}(a Use and Avoid table; proposals from your documents are in a comment)${c.reset}`);
  return true;
}

/**
 * Run one or more scaffolders after init has completed.
 * Called when `docguard init --with agents,hooks,ci` is invoked.
 * Each scaffolder runs in sequence; if one throws, the rest are skipped
 * (matches the standalone command's failure semantics).
 */
async function runScaffolders(projectDir, config, flags, names, { quietHeader = false } = {}) {
  const unknown = names.filter(n => !SCAFFOLDER_DISPATCH[n]);
  if (unknown.length > 0) {
    console.error(`${c.red}Unknown --with target(s): ${unknown.join(', ')}${c.reset}`);
    console.log(`${c.dim}Valid: ${Object.keys(SCAFFOLDER_DISPATCH).join(', ')}${c.reset}`);
    process.exit(1);
  }

  if (!quietHeader) console.log(`\n${c.bold}🧰 Scaffolders:${c.reset} ${c.cyan}${names.join(', ')}${c.reset}\n`);

  for (const name of names) {
    if (!quietHeader) console.log(`${c.dim}── ${name} ───────────────────────────────────────${c.reset}`);
    try {
      await SCAFFOLDER_DISPATCH[name](projectDir, config, flags);
    } catch (err) {
      console.error(`${c.red}✗ ${name} failed: ${err.message}${c.reset}`);
      process.exit(1);
    }
  }
}

// Project-type detection lives in config.mjs. This file used to carry its own
// copy, which never learned about Cloudflare Workers, so `init` typed a Worker as
// a library and disabled the env/database/E2E checks that matter most for it.

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const TEMPLATES_DIR = resolve(__dirname, '../../templates');

/**
 * `init --with ci` (docguard.lifecycle-visibility#FR-007): a workflow written where none existed is a ratcheted gate:
 * `docguard ci --fail-on-warning` over a baseline of today's findings, so existing warnings stay accepted and a new
 * one fails. An existing workflow is left alone (and replaced as before only with --force, without the ratchet);
 * an existing baseline is never rewritten. `upgrade` writes neither.
 * @implements docguard.lifecycle-visibility#FR-007
 */
export function ratchetedWorkflow(template, baselineFile = BASELINE_FILE) {
  const gate = 'docguard ci --format json --threshold 70 --no-history';
  if (!template.includes(gate)) throw new Error('CI template no longer carries the expected `docguard ci` call; update ratchetedWorkflow.');
  return template.replace(gate, `${gate} --fail-on-warning`)
    .replace('          # Exit 4 (strict enforcement', `          # Warning gate: ${baselineFile} accepts today's findings, and --fail-on-warning fails a new one.\n          # Accept a finding on purpose with \`docguard guard --update-baseline\` and commit the file.\n          # Exit 4 (strict enforcement`);
}

function scaffoldTemplateFile(projectDir, templateName, destRel, labels) {
  const destPath = resolve(projectDir, destRel);
  const templatePath = resolve(TEMPLATES_DIR, templateName);
  if (existsSync(destPath)) return 'exists';
  const destDir = dirname(destPath);
  if (!existsSync(destDir)) mkdirSync(destDir, { recursive: true });
  if (!existsSync(templatePath)) return 'missing-template';
  const content = readFileSync(templatePath, 'utf-8');
  const today = new Date().toISOString().split('T')[0];
  let processed = content.replace(/YYYY-MM-DD/g, today);
  if (destRel.startsWith('docs-canonical/') && !/docguard:last-reviewed/.test(processed)) {
    processed = stampLastReviewed(processed, today);
  }
  writeFileSync(destPath, languageReadyScaffold(destRel, processed, labels), 'utf-8');
  return 'created';
}

function captureInitBaseline(projectDir, flags = {}) {
  const existing = resolveStatePath(projectDir, 'baseline');
  if (existing.exists && !flags.force) {
    console.log(`  ${c.dim}⏭️  Existing baseline preserved at ${existing.rel}; pass --force or run \`docguard guard --update-baseline\` to replace it${c.reset}\n`);
    return;
  }
  try {
    const freshConfig = loadConfig(projectDir);
    const data = runGuardInternal(projectDir, { ...freshConfig, baseline: false });
    const gaps = data.verdicts?.gaps || [];
    if (gaps.length > 0) {
      const ops = [...new Set(gaps.map(g => g.operation || 'observation'))].join(', ');
      console.log(`  ${c.yellow}⚠${c.reset}  Baseline not written: ${gaps.length} observation(s) failed (${ops}), so some findings were withheld; run \`docguard guard --update-baseline\` once healthy\n`);
      return;
    }
    const count = saveBaseline(projectDir, data.findings || []);
    console.log(`  ${c.green}✅${c.reset} Captured baseline: ${count} finding(s) recorded (${c.dim}they no longer fail \`docguard guard\`; a check that examined nothing still exits 4${c.reset})\n`);
  } catch (err) {
    console.log(`  ${c.yellow}⚠${c.reset}  Baseline not written (${err.message}); run \`docguard guard --update-baseline\`\n`);
  }
}

function scaffoldCI(projectDir, flags, config = null) {
  // Resolve the user's root once (e.g. macOS /tmp), then refuse symlinks in
  // every destination component, including the backup safeWrite will use.
  const root = realpathSync(projectDir);
  const target = resolve(root, '.github/workflows/docguard.yml');
  let existing;
  for (const [path, directory] of [
    [resolve(root, '.github'), true],
    [dirname(target), true],
    [target, false],
    [target + '.bak', false],
  ]) {
    let stat;
    try { stat = lstatSync(path); } catch (err) {
      if (err.code === 'ENOENT') continue;
      throw err;
    }
    if (stat.isSymbolicLink() || (directory ? !stat.isDirectory() : !stat.isFile())) {
      throw new Error(`Unsafe CI scaffold path: ${path} (expected a real ${directory ? 'directory' : 'file'}, not a symlink)`);
    }
    if (!directory && stat.nlink > 1) throw new Error(`Unsafe CI scaffold path: ${path} (hard-linked file)`);
    if (path === target) existing = stat;
  }
  if (existing && !flags.force) {
    console.log(`  ${c.dim}⏭️  .github/workflows/docguard.yml exists; use --force to overwrite${c.reset}`);
    return;
  }
  // Copy literally: the starter's fixed package pin is release-tested, and
  // GitHub expressions must not go through canonical-doc interpolation.
  let content = readFileSync(resolve(TEMPLATES_DIR, 'ci/github-actions.yml'), 'utf-8');
  const ratchet = !existing;
  if (ratchet) content = ratchetedWorkflow(content, resolveStatePath(projectDir, 'baseline').rel);
  // safeWrite's generic backup is best-effort and skips empty files. Here a
  // forced replacement requires a successful backup, including empty files.
  if (existing) copyFileSync(target, target + '.bak');
  safeWrite(target, content);
  console.log(`  ${c.green}✅ .github/workflows/docguard.yml ${existing ? 'replaced (backup: docguard.yml.bak)' : 'created, gated with --fail-on-warning'}${c.reset}`);
  const existingBaseline = resolveStatePath(projectDir, 'baseline');
  if (ratchet && !existingBaseline.exists) {
    try {
      const data = runGuardInternal(projectDir, { ...(config || {}), baseline: false });
      const gaps = data.verdicts?.gaps || [];
      if (gaps.length > 0) {
        const ops = [...new Set(gaps.map(g => g.operation || 'observation'))].join(', ');
        console.log(`  ${c.yellow}⚠ ${existingBaseline.rel} not written (${gaps.length} observation(s) failed: ${ops}); run \`docguard guard --update-baseline\` before the first pipeline run${c.reset}`);
      } else {
        const n = saveBaseline(projectDir, data.findings || []);
        console.log(`  ${c.green}✅ ${existingBaseline.rel} written (${n} finding(s) accepted as they are today); commit it with the workflow${c.reset}`);
      }
    } catch (err) {
      console.log(`  ${c.yellow}⚠ ${existingBaseline.rel} not written (${err.message}); run \`docguard guard --update-baseline\` before the first pipeline run${c.reset}`);
    }
  }
}

/**
 * v0.28 (field report #11): inject a `<!-- docguard:last-reviewed DATE -->`
 * marker right after the first H1, so a canonical doc has a freshness signal the
 * Freshness validator reads directly (not git mtime). No-op if one is present.
 */
function stampLastReviewed(content, date) {
  const marker = `<!-- docguard:last-reviewed ${date} -->`;
  const lines = content.split('\n');
  const h1 = lines.findIndex(l => /^#\s/.test(l));
  if (h1 === -1) return `${marker}\n\n${content}`;
  lines.splice(h1 + 1, 0, '', marker);
  return lines.join('\n');
}

// ── Readline helper ──────────────────────────────────────────────────────

function askQuestion(prompt) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(res => {
    rl.question(prompt, answer => {
      rl.close();
      res(answer);
    });
  });
}

/**
 * Confirm where a project actually keeps its canonical documents.
 *
 * Runs before init creates anything. If the role filenames already exist
 * somewhere other than the directory the config points at, say so and offer to
 * adopt that location, instead of reporting "no canonical docs" and scaffolding
 * a second copy next to the real one.
 *
 * Writes `docs.roles` (the mechanism every validator already resolves through)
 * plus a matching `requiredFiles.canonical`. Declaring only the latter leaves
 * the content validators walking the conventional directory, where they find
 * nothing and report "no matches" — checks disappear without anyone saying so.
 *
 * @returns {Promise<Record<string,string>|null>} adopted roles, or null
 */
async function confirmCanonicalLocation(projectDir, flags) {
  const configPath = resolve(projectDir, '.docguard.json');
  let existing = {};
  if (existsSync(configPath)) {
    try { existing = JSON.parse(readFileSync(configPath, 'utf-8')); } catch { return false; }
  }
  // An explicit mapping is the user's answer already; do not second-guess it.
  if (existing.docs?.roles) return null;

  const hits = detectCanonicalLayout(projectDir).filter(h => h.count >= 2);
  if (hits.length === 0) return null;
  const best = hits[0];
  if (best.dir === 'docs-canonical') return null; // already conventional

  console.log(`\n${c.bold}📁 Found existing canonical documents${c.reset}`);
  console.log(`${c.dim}   DocGuard defaults to docs-canonical/, but ${Object.keys(best.roles).length} of its documents${c.reset}`);
  console.log(`${c.dim}   already live in ${c.reset}${c.cyan}${best.dir}/${c.reset}${c.dim}:${c.reset}`);
  for (const [role, path] of Object.entries(best.roles)) {
    console.log(`     ${c.green}•${c.reset} ${path} ${c.dim}(${role})${c.reset}`);
  }

  if (!flags.skipPrompts && !flags.force) {
    const answer = (await askQuestion(`\n   Use ${best.dir}/ as the canonical location? [Y/n] `)).trim().toLowerCase();
    if (answer === 'n' || answer === 'no') {
      console.log(`${c.dim}   Keeping docs-canonical/. Map them later with docs.roles in .docguard.json.${c.reset}\n`);
      return null;
    }
  } else {
    // Non-interactive: adopting what is on disk is the safe default, because
    // the alternative is scaffolding a duplicate the user never asked for.
    console.log(`${c.dim}   Adopting ${best.dir}/ (non-interactive).${c.reset}`);
  }

  // Deliberately no write here. init owns the single .docguard.json write, so a
  // run that fails later leaves no half-configured project behind, and the
  // adopted mapping reaches the full generated config instead of short-circuiting
  // it with a two-key file that has no profile, projectType or validators.
  console.log(`  ${c.green}✅${c.reset} Canonical documents will be read from ${c.cyan}${best.dir}/${c.reset}\n`);
  return best.roles;
}

// ── Init Command ─────────────────────────────────────────────────────────


/**
 * The `.docguard.json` init writes: one shape for the skeleton path and the
 * smart path, so both record the same facts.
 * @implements docguard.output-ux#FR-007
 */
function buildInitConfig({ projectDir, config, profileName, profile, detectedType, canonical, adoptedOrConfiguredRoles = {}, enforcement = null, pointersOnly = false }) {
  // Shared with runtime config loading, so a type means the same thing wherever
  // it is decided. Only the four documented booleans are written.
  const shared = getProjectTypeDefaults(detectedType);
  const ptc = {
    needsEnvVars: shared.needsEnvVars,
    needsEnvExample: shared.needsEnvExample,
    // A detected suite outranks the type default, which is only a guess.
    needsE2E: shared.needsE2E || hasE2ESuite(projectDir),
    needsDatabase: shared.needsDatabase,
  };

  const defaultConfig = {
    // v0.15-P4: $schema reference enables VS Code / IDE autocomplete +
    // validation for .docguard.json fields. Picked up by any
    // JSON-Schema-aware editor; ignored by DocGuard itself.
    $schema: 'https://raccioly.github.io/docguard/schemas/docguard-config.schema.json',
    projectName: config.projectName,
    version: CURRENT_SCHEMA_VERSION, // single source of truth (shared.mjs) — never hardcode
    profile: profileName,
    // Written only for an explicit choice (`--enforcement`, or a wizard answer that is not the default).
    ...(enforcement ? { enforcement } : {}),
    ...(pointersOnly ? { codeComments: { mode: 'pointers-only' } } : {}),
    projectType: detectedType,
    projectTypeConfig: ptc,
    // Present only for a mapped layout; a default layout needs no docs.roles.
    ...(Object.keys(adoptedOrConfiguredRoles).length
      ? { docs: { ...(config.docs || {}), roles: { ...adoptedOrConfiguredRoles } } }
      : {}),
    // Mapped documents are canonical too: list them beside the scaffolded ones,
    // or adoption silently drops them from every check.
    requiredFiles: {
      canonical: [...canonical, ...Object.values(adoptedOrConfiguredRoles)].sort(),
    },
    // Init writes no `false` entry (FR-003): under strict such an entry switches nothing off, and under standard a
    // `false` the person never chose would silently disable a check. Architecture and security are left to the mode.
    validators: profile.validators || {
      structure: true,
      docsSync: true,
      drift: true,
      changelog: true,
      testSpec: true,
      environment: true,
      freshness: true,
    },
    // Per-validator severity overrides (v0.5+).
    //   'high':   warnings from this validator fail CI (exit 1)
    //   'medium': default — warnings exit 2 (informational)
    //   'low':    warnings ignored for exit code (exit 0)
    // Empty by default — every validator uses 'medium'. Add entries to dial
    // strictness up (CI-critical checks) or down (experimental validators).
    severity: {},
    // Exact stable-code overrides. Use this when one rule needs a different
    // policy without weakening or escalating every finding in its validator.
    findingSeverity: {},
  };

  return defaultConfig;
}

/**
 * v0.21 — Smart first-run detection.
 *
 * Heuristic: if the user is running `docguard init` against a project that
 * already has substantial source code (cli/, src/, lib/, app/, or 10+ source
 * files at depth 1-2) AND has no docs-canonical/ yet, switch from the
 * skeleton-first path to the "scan and propose" path — i.e. dispatch to
 * `docguard generate --plan` which reverse-engineers canonical docs from
 * existing code.
 *
 * Rationale: blank skeletons feel useless for existing projects (the dev
 * has to write everything from scratch). The scan path delivers immediate
 * value: "here's what your project actually does, mapped to canonical doc
 * shape." That's a 30-second wow for the 80% of adopters who arrive with
 * an existing codebase.
 *
 * Opt out: `docguard init --skeleton` forces the blank-template path
 * (preserves the v0.20 behavior for greenfield projects and CI flows).
 *
 * @returns {boolean} true if smart-detection fired and dispatched
 */
const PYTHON_WEB_FRAMEWORKS = new Set(['Django', 'Flask', 'FastAPI', 'Starlette']);

function shouldRunGenerate(projectDir, flags) {
  if (flags.skeleton)        return false; // explicit opt-out
  if (flags.skipPrompts && !flags.write) return false; // non-interactive (CI) keeps deterministic skeleton path unless --write requests Smart Mode
  if (flags.wizard)          return false; // wizard has its own scan step
  if (flags.profile)         return false; // explicit profile = user knows what they want
  if (flags.fix)             return false; // --fix = deterministic create-missing-from-templates (headless)

  // If canonical docs already exist, this is a re-init, not a first-run.
  // Recursive — a project whose only canonical docs are nested must still be
  // detected as already-initialized, or the wizard re-triggers on every run.
  if (listCanonicalDocs(projectDir).length > 0) return false;

  // listCanonicalDocs only walks the directories the config points at, so a
  // project keeping the same documents somewhere else (docs/canonical/) read as
  // EMPTY. Init then offered to reverse-engineer docs from code and would
  // scaffold a second canonical directory beside the real one. Look for the
  // role filenames anywhere before concluding a project has no documentation.
  if (detectCanonicalLayout(projectDir).some(hit => hit.count >= 2)) return false;

  // Existing-code signals: any of cli/, src/, lib/, app/ as a directory.
  const codeDirs = ['cli', 'src', 'lib', 'app'];
  for (const d of codeDirs) {
    if (existsSync(resolve(projectDir, d))) return true;
  }

  // Python web layouts keep their code in a project package and app packages
  // (Django: manage.py, mysite/, blog/), not in src/ or app/.
  // @implements docguard.python-extraction#FR-011
  if (existsSync(resolve(projectDir, 'manage.py'))) return true;
  try {
    const { ecosystems } = detectProjectProfile(projectDir);
    if (ecosystems.some(e => e.language === 'Python' && PYTHON_WEB_FRAMEWORKS.has(e.framework))) return true;
  } catch { /* fall through to the file count */ }

  // Fallback: count source files at top level (Python / Rust / Go projects
  // often don't use src/ — files live at the root).
  try {
    const exts = [...LANGUAGE_CODE_EXTENSIONS]; // specs/107-language-registry
    const topLevel = readdirSync(projectDir).filter(f => {
      return exts.some(e => f.endsWith(e));
    });
    if (topLevel.length >= 10) return true;
  } catch { /* fall through */ }

  return false;
}

/**
 * Print a Spec Kit delegation result. Every failure names its cause and the
 * command to run by hand; nothing here prints a count it did not measure.
 *
 * @implements docguard.specify-init-delegation#FR-007
 * @implements docguard.specify-init-delegation#FR-008
 * @implements docguard.specify-init-delegation#FR-010
 * @implements docguard.specify-init-delegation#FR-011
 */
function renderSpecKitDelegation(result, flags) {
  const integration = result.integration ? ` ${c.dim}(integration: ${result.integration.key})${c.reset}` : '';
  switch (result.status) {
    case 'skipped': {
      const why = flags.noSpecKit
        ? '--no-spec-kit'
        : 'starter profile is minimal — pass --spec-kit to include the framework scaffold';
      console.log(`\n  ${c.dim}⏭️  Spec Kit framework scaffold skipped (${why}).${c.reset}`);
      return;
    }
    case 'unavailable':
      console.log(`\n  ${c.yellow}⚠️${c.reset}  Spec Kit CLI not found — running DocGuard standalone.`);
      console.log(`     ${c.dim}DocGuard is a Spec Kit extension. Install Spec Kit (>= ${MIN_SPEC_KIT_VERSION}), then re-run ${c.cyan}docguard init${c.reset}${c.dim}:${c.reset}`);
      console.log(`     ${c.cyan}uv tool install specify-cli --from git+https://github.com/github/spec-kit.git${c.reset}`);
      return;
    case 'unsupported-version':
      console.log(`\n  ${c.yellow}⚠️${c.reset}  Spec Kit not initialized: ${result.reason}`);
      console.log(`     ${c.dim}Upgrade, then re-run docguard init:${c.reset} ${c.cyan}${result.manualCommand}${c.reset}`);
      return;
    case 'failed':
      console.log(`\n  ${c.red}❌${c.reset} Spec Kit init failed${integration}: ${result.reason}`);
      console.log(`     ${c.dim}Continuing with DocGuard standalone. To retry by hand:${c.reset} ${c.cyan}${result.manualCommand}${c.reset}`);
      return;
    case 'already-initialized':
      console.log(`\n  ${c.green}✅${c.reset} Spec Kit already initialized${integration}`);
      break;
    case 'initialized':
      console.log(`\n  ${c.bold}🌱 Spec Kit Integration${c.reset}`);
      console.log(`  ${c.green}✅${c.reset} Spec Kit initialized${integration}`);
      break;
    default:
      return;
  }
  const ext = result.extension;
  if (ext.status === 'registered') {
    console.log(`  ${c.green}✅${c.reset} DocGuard extension registered with Spec Kit`);
  } else if (ext.status === 'refreshed') {
    console.log(`  ${c.green}✅${c.reset} DocGuard extension updated in Spec Kit ${c.dim}(${ext.from} → ${ext.to})${c.reset}`);
  } else if (ext.status === 'already-registered') {
    console.log(`  ${c.green}✅${c.reset} DocGuard extension already registered with Spec Kit`);
  } else if (ext.status === 'disabled') {
    console.log(`  ${c.yellow}⚠️${c.reset}  DocGuard extension is registered but disabled${ext.from ? ` (v${ext.from}; this CLI ships v${ext.to})` : ''}. Re-enable it: ${c.cyan}${ext.manualCommand}${c.reset}`);
  } else if (ext.status === 'unsupported-version') {
    console.log(`  ${c.yellow}⚠️${c.reset}  DocGuard extension not registered: ${ext.reason}`);
    console.log(`     ${c.dim}Upgrade, then re-run docguard init:${c.reset} ${c.cyan}${ext.manualCommand}${c.reset}`);
  } else if (ext.status === 'failed') {
    console.log(`  ${c.red}❌${c.reset} DocGuard extension registration failed: ${ext.reason}`);
    console.log(`     ${c.dim}To retry by hand:${c.reset} ${c.cyan}${ext.manualCommand}${c.reset}`);
  }
  renderHookStatus(result);
}

/**
 * "Hooks active" is said only after every mandatory hook resolved to a file
 * the agent can run (docguard.spec-kit-integration-honesty#FR-002).
 *
 * @implements docguard.spec-kit-integration-honesty#FR-002
 */
function renderHookStatus(result) {
  const commands = result.commands;
  if (commands?.written?.length) {
    console.log(`  ${c.green}✅${c.reset} DocGuard's Spec Kit commands written for the generic integration ${c.dim}(${commands.written.length} file${commands.written.length === 1 ? '' : 's'})${c.reset}`);
  }
  if (commands?.skipped) console.log(`  ${c.yellow}⚠️${c.reset}  DocGuard's Spec Kit commands not written: ${commands.skipped}`);
  const hooks = result.hooks;
  if (!hooks) return;
  if (hooks.status === 'active') {
    const list = hooks.resolved.map(h => `${h.event} → ${h.invocation}`).join(', ');
    console.log(`  ${c.green}✅${c.reset} Workflow hooks active ${c.dim}(${list})${c.reset}`);
  } else if (hooks.status === 'unresolved' && hooks.unresolved.length) {
    console.log(`  ${c.yellow}⚠️${c.reset}  Workflow hooks are NOT active — ${hooks.unresolved.length} mandatory hook command(s) have no file:`);
    for (const h of hooks.unresolved) {
      console.log(`     ${c.yellow}•${c.reset} ${h.command} ${c.dim}(${h.event}) — expected ${h.path}${c.reset}`);
    }
  } else {
    console.log(`  ${c.yellow}⚠️${c.reset}  Workflow hooks not verified: ${hooks.reason}`);
  }
}

/**
 * Files Spec Kit wrote during this run: everything under `.specify/` plus the
 * agent files its install manifests and the extension commands name, counted
 * one by one (docguard.spec-kit-integration-honesty#FR-010).
 */
function countSpecKitWrites(projectDir, sinceMs, docguardWritten = []) {
  const seen = new Set();
  const walk = (rel) => {
    let entries;
    try { entries = readdirSync(resolve(projectDir, rel), { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const child = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(child);
      else if (e.isFile()) seen.add(child);
    }
  };
  walk('.specify');
  try {
    for (const name of readdirSync(resolve(projectDir, '.specify', 'integrations'))) {
      if (!name.endsWith('.manifest.json')) continue;
      const files = JSON.parse(readFileSync(resolve(projectDir, '.specify', 'integrations', name), 'utf-8'))?.files;
      for (const f of Object.keys(files || {})) seen.add(f);
    }
  } catch { /* no manifests */ }
  const layout = readIntegrationLayout(projectDir);
  if (layout) for (const { id } of readExtensionCommands()) seen.add(layout.pathFor(id));
  for (const rel of docguardWritten) seen.delete(rel);
  let count = 0;
  for (const rel of seen) {
    // ctime, not just mtime: specify copies templates with their packaged
    // modification times, so only the status-change time shows this run wrote them.
    try {
      const st = statSync(resolve(projectDir, rel));
      if (Math.max(st.mtimeMs, st.ctimeMs) >= sinceMs) count++;
    } catch { /* absent */ }
  }
  return count;
}

export async function runInit(projectDir, configArg, flags) {
  let config = configArg;
  // `--enforcement` is checked before anything is written.
  let flagMode = null;
  if (flags.enforcement !== undefined) {
    try { flagMode = parseEnforcementFlag(flags.enforcement); } catch (e) {
      console.error(`${c.red}${e.message}${c.reset}`);
      process.exitCode = 1;
      return;
    }
  }
  // `--list` is read-only inventory owned by the hooks scaffolder. Routing it
  // through normal init can start prompts or create documentation before the
  // requested inventory is shown, which violates the command's read-only intent.
  if (flags.list && Array.isArray(flags.with)) {
    if (flags.with.length !== 1 || flags.with[0] !== 'hooks') {
      console.error(`${c.red}--list is supported only with \`docguard init --with hooks\`.${c.reset}`);
      process.exitCode = 1;
      return;
    }
    const { runHooks } = await import('./hooks.mjs');
    return runHooks(projectDir, config, flags);
  }
  // `--with` in a project that is already set up (it has .docguard.json) runs only the
  // named scaffolders: `init --with hooks` installs the hook and asks nothing about
  // documents. `init --with agents --sync|--check` is the replacement for
  // `docguard agents --sync|--check` and never scaffolds, set up or not.
  const withTargets = Array.isArray(flags.with) ? flags.with : [];
  const agentsMaintenance = withTargets.length === 1 && withTargets[0] === 'agents' && (flags.sync || flags.check);
  if (withTargets.length > 0 && (agentsMaintenance || existsSync(resolve(projectDir, '.docguard.json')))) {
    await runScaffolders(projectDir, config, flags, withTargets, { quietHeader: agentsMaintenance });
    // Every alias that runs init keeps the project's DocGuard skills and commands current
    // (docguard.read-only-commands#FR-001). A hook install and agent-file maintenance
    // write only what they name.
    if (!agentsMaintenance && withTargets.some(t => t !== 'hooks')) {
      ensureSkills(projectDir, { ...flags, noSpecKit: true, specKitHandled: true }, readAgentSurface(projectDir));
    }
    return;
  }
  // Ask where the documents live before creating any. The adopted mapping has
  // to reach the in-memory config as well: the skeleton path below reads it,
  // and would otherwise create a second canonical directory it was just told
  // not to use.
  const adoptedRoles = await confirmCanonicalLocation(projectDir, flags);
  if (adoptedRoles) {
    config.docs = { ...(config.docs || {}), roles: { ...adoptedRoles } };
    config.requiredFiles = {
      ...(config.requiredFiles || {}),
      canonical: Object.values(adoptedRoles).sort(),
    };
    config = applyDocRoles(projectDir, config);
  }
  // Deliberately NOT assertDefaultDocWrites here. That guard forbids generating
  // INTO a mapped document, which is right, but init's job on a mapped layout is to
  // configure it and scaffold the roles the mapping has not placed. Those documents
  // are filtered out of the scaffold list below, so nothing is generated into them
  // and no duplicate is created beside them.
  // v0.20: `--wizard` dispatches to the full interactive onboarding (formerly
  // `docguard setup`). Done before profile validation so the wizard can ask
  // for the profile itself if needed.
  if (flags.wizard) {
    // The wizard generates whole documents, so the mapped-layout guard still
    // applies here even though plain init no longer trips it.
    assertDefaultDocWrites(config);
    const { runSetup } = await import('./setup.mjs');
    return runSetup(projectDir, config, flags);
  }

  // v0.21: smart first-run — for existing projects without canonical docs,
  // dispatch to `generate --plan` (the "scan and propose" path). Opt out
  // with --skeleton or by setting --profile/--skip-prompts/--wizard explicitly.
  if (shouldRunGenerate(projectDir, flags)) {
    console.log(`${c.bold}🔍 DocGuard Init — Smart Mode${c.reset}`);
    console.log(`${c.dim}   Detected existing project with code but no canonical docs.${c.reset}`);
    console.log(`${c.dim}   Switching to "scan and propose" mode — DocGuard will reverse-engineer${c.reset}`);
    console.log(`${c.dim}   canonical docs from your code instead of dumping a blank skeleton.${c.reset}`);
    console.log(`${c.dim}   (Opt out: ${c.cyan}docguard init --skeleton${c.dim} for the blank-template path.)${c.reset}\n`);
    const { runGenerate } = await import('./generate.mjs');
    const result = await runGenerate(projectDir, config, { ...flags, plan: true, write: Boolean(flags.write) });
    if (flags.write) {
      const labels = labelContext(config);
      for (const [tmpl, dest] of [['CHANGELOG.md.template', 'CHANGELOG.md'], ['DRIFT-LOG.md.template', 'DRIFT-LOG.md']]) {
        if (scaffoldTemplateFile(projectDir, tmpl, dest, labels) === 'created') {
          console.log(`  ${c.green}✅${c.reset} Created: ${c.cyan}${dest}${c.reset}`);
        }
      }
    }
    // docguard.output-ux#FR-007: the plan is a preview, but the project is now
    // adopted. Without a config every later command said "run docguard init"
    // and guard exited 3 for a project that had just run it.
    const smartConfigPath = resolve(projectDir, '.docguard.json');
    if (!existsSync(smartConfigPath)) {
      const plan = result?.plan || buildMemoryPlan(projectDir, config);
      const canonical = plan.docs.map(d => d.path).filter(p => p.startsWith('docs-canonical/'));
      const detectedType = autoDetectProjectType(projectDir);
      const inferred = buildInitConfig({
        projectDir, config, profileName: 'standard', profile: PROFILES.standard, detectedType, canonical,
        adoptedOrConfiguredRoles: { ...(config.docs?.roles || {}) },
        enforcement: enforcementToWrite({ flagMode }),
        pointersOnly: Boolean(flags.pointersOnly || flags['pointers-only']),
      });
      writeFileSync(smartConfigPath, JSON.stringify(inferred, null, 2) + '\n', 'utf-8');
      console.log(`  ${c.green}✅${c.reset} Created: ${c.cyan}.docguard.json${c.reset} ${c.dim}(profile: standard, type: ${detectedType}, ${canonical.length} canonical doc(s) from the plan)${c.reset}\n`);
      for (const line of enforcementClosingLines(modeAfterInit(enforcementToWrite({ flagMode })), { written: Boolean(flagMode) })) console.log(`  ${c.dim}${line}${c.reset}`);
    } else {
      console.log(`  ${c.yellow}⏭️${c.reset}  .docguard.json ${c.dim}(already exists)${c.reset}\n`);
    }
    if (!flags.write) {
      console.log(`  ${c.dim}Next: run \`docguard generate --plan --write\` (or \`docguard init --write\`) to write the scanned docs above, then \`docguard guard\`.${c.reset}\n`);
    } else if (flags.baseline) {
      captureInitBaseline(projectDir, flags);
    }
    // Smart init still honors explicit workflow/scaffolder requests after the
    // plan, with the same ordering and stop-on-failure semantics as skeletons.
    if (Array.isArray(flags.with) && flags.with.length > 0) {
      await runScaffolders(projectDir, config, flags, flags.with);
    }
    return result;
  }

  const profileName = flags.profile || 'standard';
  const profile = PROFILES[profileName];

  if (!profile) {
    console.error(`${c.red}Unknown profile: ${profileName}${c.reset}`);
    console.log(`Available profiles: ${Object.keys(PROFILES).join(', ')}`);
    process.exit(1);
  }

  console.log(`${c.bold}🏗️  DocGuard Init — ${config.projectName}${c.reset}`);
  console.log(`${c.dim}   Directory: ${projectDir}${c.reset}`);
  console.log(`${c.dim}   Profile:   ${profileName} — ${profile.description}${c.reset}\n`);

  // Detect project type
  const detectedType = autoDetectProjectType(projectDir);
  console.log(`  ${c.dim}Auto-detected project type: ${c.cyan}${detectedType}${c.reset}\n`);

  // ── Doc catalog ────────────────────────────────────────────────────────
  const allDocs = [
    { key: 'ARCHITECTURE', file: 'docs-canonical/ARCHITECTURE.md', template: 'ARCHITECTURE.md.template', desc: 'System architecture, tech stack, layer boundaries', defaultYes: true },
    { key: 'DATA-MODEL', file: 'docs-canonical/DATA-MODEL.md', template: 'DATA-MODEL.md.template', desc: 'Database schemas, entities, relationships', defaultYes: ['webapp', 'api'].includes(detectedType) },
    { key: 'SECURITY', file: 'docs-canonical/SECURITY.md', template: 'SECURITY.md.template', desc: 'Auth, secrets, security controls', defaultYes: ['webapp', 'api'].includes(detectedType) },
    { key: 'TEST-SPEC', file: 'docs-canonical/TEST-SPEC.md', template: 'TEST-SPEC.md.template', desc: 'Test strategy, coverage requirements', defaultYes: true },
    { key: 'ENVIRONMENT', file: 'docs-canonical/ENVIRONMENT.md', template: 'ENVIRONMENT.md.template', desc: 'Environment variables, deployment config', defaultYes: ['webapp', 'api'].includes(detectedType) },
    { key: 'REQUIREMENTS', file: 'docs-canonical/REQUIREMENTS.md', template: 'REQUIREMENTS.md.template', desc: 'Functional requirements, user stories (spec-kit aligned)', defaultYes: true },
  ];

  // Default paths of roles an adopted or configured mapping already places
  // elsewhere. Scaffolding these would create the duplicate directory that
  // adoption exists to avoid.
  const mappedDefaults = mappedDefaultPaths(config);
  // Roles this run adopted, plus any the loaded config already mapped.
  const adoptedOrConfiguredRoles = { ...(config.docs?.roles || {}) };
  if (mappedDefaults.size) {
    console.log(`  ${c.dim}Mapped documents are read in place; skipping ${mappedDefaults.size} default template(s).${c.reset}\n`);
  }

  let selectedDocs;
  let wizardMode = null;

  if (flags.skipPrompts || flags.force || flags.fix) {
    // Non-interactive — use profile defaults. `--fix` lands here too: its
    // documented contract is "auto-create missing files from templates", so it
    // must never block on prompts (CI / headless / agent use). The create-loop
    // below already skips existing files, so --fix only fills gaps.
    const profileCanonical = profile.requiredFiles?.canonical || allDocs.map(d => d.file);
    selectedDocs = allDocs.filter(d => profileCanonical.includes(d.file) && !mappedDefaults.has(d.file));
    console.log(`  ${c.dim}Non-interactive mode — using ${profileName} profile defaults${c.reset}\n`);
  } else {
    // Interactive — ask about each doc
    console.log(`  ${c.bold}Which canonical docs does your project need?${c.reset}`);
    console.log(`  ${c.dim}(press Enter for default, type y or n)${c.reset}\n`);

    selectedDocs = [];
    for (const doc of allDocs.filter(d => !mappedDefaults.has(d.file))) {
      const defaultLabel = doc.defaultYes ? 'Y/n' : 'y/N';
      const answer = await askQuestion(`    ${doc.key} — ${doc.desc} [${defaultLabel}]: `);
      const trimmed = answer.trim().toLowerCase();

      const include = doc.defaultYes
        ? (trimmed === '' || trimmed === 'y' || trimmed === 'yes')
        : (trimmed === 'y' || trimmed === 'yes');

      if (include) {
        selectedDocs.push(doc);
      }
    }
    console.log('');
    // The strictness question, once, in plain words; an explicit --enforcement already answered it.
    if (!flagMode) {
      for (const line of WIZARD_QUESTION) console.log(`  ${line.startsWith('How') ? c.bold + line + c.reset : c.dim + line + c.reset}`);
      let answer = null;
      while (answer === null) answer = parseWizardAnswer(await askQuestion('    Keep strict? [Y/n]: '));
      wizardMode = answer;
      console.log('');
    }
  }

  // ── Create selected doc files ──────────────────────────────────────────
  const created = [];
  const skipped = [];

  // Always create tracking files
  const alwaysCreate = [
    { template: 'AGENTS.md.template', dest: 'AGENTS.md' },
    { template: 'CHANGELOG.md.template', dest: 'CHANGELOG.md' },
    { template: 'DRIFT-LOG.md.template', dest: 'DRIFT-LOG.md' },
  ];

  const fileMappings = [
    ...selectedDocs.map(d => ({ template: d.template, dest: d.file })),
    ...alwaysCreate,
  ];

  // spec 104 D7: a new document is written language-ready (marker under each
  // registered heading, the language's first alias when it has a built-in set).
  // An existing document is skipped below and never rewritten.
  const labels = labelContext(config);

  for (const mapping of fileMappings) {
    const outcome = scaffoldTemplateFile(projectDir, mapping.template, mapping.dest, labels);
    if (outcome === 'exists') {
      skipped.push(mapping.dest);
      console.log(`  ${c.yellow}⏭️${c.reset}  ${mapping.dest} ${c.dim}(already exists)${c.reset}`);
    } else if (outcome === 'created') {
      created.push(mapping.dest);
      console.log(`  ${c.green}✅${c.reset} Created: ${c.cyan}${mapping.dest}${c.reset}`);
    } else {
      console.log(`  ${c.red}❌${c.reset} Template not found: ${mapping.template}`);
    }
  }

  // ── Create .docguard.json ──────────────────────────────────────────────
  const configPath = resolve(projectDir, '.docguard.json');
  if (!existsSync(configPath)) {
    const defaultConfig = buildInitConfig({
      projectDir, config, profileName, profile, detectedType,
      canonical: selectedDocs.map(d => d.file), adoptedOrConfiguredRoles,
      enforcement: enforcementToWrite({ flagMode, wizardMode }),
      pointersOnly: Boolean(flags.pointersOnly || flags['pointers-only']),
    });
    writeFileSync(configPath, JSON.stringify(defaultConfig, null, 2) + '\n', 'utf-8');
    created.push('.docguard.json');
    console.log(`  ${c.green}✅${c.reset} Created: ${c.cyan}.docguard.json${c.reset} ${c.dim}(${selectedDocs.length} docs selected, type: ${detectedType})${c.reset}`);
  } else if (adoptedRoles) {
    // An adoption decided in this run must survive even when the config file
    // already exists, otherwise the mapping is announced and then thrown away.
    const existing = JSON.parse(readFileSync(configPath, 'utf-8'));
    existing.docs = { ...(existing.docs || {}), roles: { ...adoptedRoles } };
    existing.requiredFiles = {
      ...(existing.requiredFiles || {}),
      canonical: [...new Set([
        ...(existing.requiredFiles?.canonical || []).filter(p => !mappedDefaults.has(p)),
        ...Object.values(adoptedRoles),
      ])].sort(),
    };
    writeFileSync(configPath, JSON.stringify(existing, null, 2) + '\n', 'utf-8');
    console.log(`  ${c.green}✅${c.reset} .docguard.json now reads documents from their mapped locations`);
  } else {
    skipped.push('.docguard.json');
    console.log(`  ${c.yellow}⏭️${c.reset}  .docguard.json ${c.dim}(already exists)${c.reset}`);
  }

  // An explicit `--enforcement` on a project that already has a configuration sets the key there.
  const configWasNew = created.includes('.docguard.json');
  let enforcementInFile = configWasNew ? enforcementToWrite({ flagMode, wizardMode }) : null;
  if (!configWasNew) {
    const existing = JSON.parse(readFileSync(configPath, 'utf-8'));
    if (flagMode) {
      existing.enforcement = flagMode;
      writeFileSync(configPath, JSON.stringify(existing, null, 2) + '\n', 'utf-8');
      console.log(`  ${c.green}✅${c.reset} .docguard.json: "enforcement": "${flagMode}"`);
      enforcementInFile = flagMode;
    } else {
      enforcementInFile = typeof existing.enforcement === 'string' ? existing.enforcement : (existing.enforcement?.mode || null);
    }
  }

  // ── Create .docguardignore ────────────────────────────────────────────
  // Starter ignore file with gitignore-style syntax. Patterns here are merged
  // into config.ignore at load time so every validator honors them.
  const ignorePath = resolve(projectDir, '.docguardignore');
  if (!existsSync(ignorePath)) {
    const ignoreContent = `# .docguardignore — paths to exclude from DocGuard validation.
# Gitignore-style syntax: one pattern per line, # for comments.
# Merged into config.ignore (in .docguard.json) at runtime.
#
# Common examples:
#   build/                   # exclude a directory
#   **/__generated__/**      # exclude anything in any __generated__ dir
#   vendor/legacy.ts         # exclude a single file
#   **/*.snap                # exclude all files matching a glob
#
# Build outputs, vendored libs, generated code are good candidates here.

# Vendored / generated code that's not yours to document
**/__generated__/**
**/generated/**
**/*.generated.*

# Migrations and lock files
**/migrations/**
**/*.lock
package-lock.json
yarn.lock
pnpm-lock.yaml
Cargo.lock
poetry.lock

# Common build artifacts (defaults also cover these, but listing here is clearer)
# dist/
# build/
# coverage/
`;
    writeFileSync(ignorePath, ignoreContent, 'utf-8');
    created.push('.docguardignore');
    console.log(`  ${c.green}✅${c.reset} Created: ${c.cyan}.docguardignore${c.reset} ${c.dim}(gitignore-style exclusions)${c.reset}`);
  } else {
    skipped.push('.docguardignore');
    console.log(`  ${c.yellow}⏭️${c.reset}  .docguardignore ${c.dim}(already exists)${c.reset}`);
  }

  // ── Spec-Kit Integration (Extension-First) ────────────────────────────
  // Delegate agent scaffolding to `specify init`, then register DocGuard's own
  // packaged extension so its workflow hooks run. The subprocess contract lives
  // in cli/spec-kit-delegation.mjs (specs/014-specify-init-delegation); this
  // block only renders its structured result and never reports a failed step as
  // done. --no-spec-kit skips Spec Kit entirely (no `specify` call, no
  // .specify/); DocGuard's own skills below still install, because they are
  // not Spec Kit (docguard.spec-kit-integration-honesty#FR-007).
  //
  // v0.24 (field report #1): the `starter` profile is "minimal, for side
  // projects" — it skips the heavy Spec Kit framework scaffold by default.
  // Opt back in with --spec-kit. Other profiles are unaffected.
  const starterSkipsSpecKit = profileName === 'starter' && !flags.specKit;
  const skipSpecKit = Boolean(flags.noSpecKit || starterSkipsSpecKit);
  const delegationStart = Date.now();
  const delegation = delegateSpecKitInit(projectDir, { skip: skipSpecKit });
  renderSpecKitDelegation(delegation, flags);

  // DocGuard's own skills and commands, where this project's agent reads them
  // (docguard.spec-kit-integration-honesty#FR-009). Installed before the
  // summary and the next steps, so both describe what is now on disk. Thread
  // the spec-kit skip decision through so ensureSkills doesn't re-trigger the
  // framework scaffold we just declined.
  console.log('');
  const assets = ensureSkills(projectDir, { ...flags, noSpecKit: skipSpecKit, specKitHandled: true }, readAgentSurface(projectDir));

  // ── Summary ────────────────────────────────────────────────────────────
  // Every number is a count of files (docguard.spec-kit-integration-honesty#FR-010).
  const genericCommands = delegation.commands?.written || [];
  const agentFiles = assets.written.length + genericCommands.length;
  const specKitFiles = ['initialized', 'already-initialized'].includes(delegation.status)
    ? countSpecKitWrites(projectDir, delegationStart, genericCommands)
    : 0;
  console.log(`\n${c.bold}  ─────────────────────────────────────${c.reset}`);
  console.log(`  ${c.green}Created:${c.reset} ${created.length} DocGuard file${created.length === 1 ? '' : 's'}`);
  if (agentFiles > 0) {
    console.log(`  ${c.green}Agent files:${c.reset} ${agentFiles} installed or updated`);
  }
  if (specKitFiles > 0) {
    console.log(`  ${c.green}Spec Kit:${c.reset} ${specKitFiles} file${specKitFiles === 1 ? '' : 's'} written by specify`);
  }
  if (skipped.length > 0) {
    console.log(`  ${c.yellow}Skipped:${c.reset} ${skipped.length} files (already exist)`);
  }

  // The mode this project runs under, and how to change it (specs/097 FR-017).
  console.log('');
  const modeNow = modeAfterInit(enforcementInFile);
  for (const line of enforcementClosingLines(modeNow, { written: Boolean(enforcementInFile) })) console.log(`  ${c.dim}${line}${c.reset}`);
  if (modeNow === 'strict' && configWasNew) for (const line of freshProjectLines()) console.log(`  ${c.dim}${line}${c.reset}`);

  // ── Hooks suggestion ──────────────────────────────────────────────────
  console.log(`\n  ${c.bold}💡 Automation:${c.reset}`);
  console.log(`  ${c.dim}Auto-guard on commit:${c.reset}  ${c.cyan}docguard init --with hooks --type pre-commit${c.reset}`);
  console.log(`  ${c.dim}Auto-guard on push:${c.reset}   ${c.cyan}docguard init --with hooks --type pre-push${c.reset}`);

  // ── Next Steps ─────────────────────────────────────────────────────────
  // A slash command is named only when its file exists for this project's
  // agent; anything else is the CLI command (docguard.spec-kit-integration-
  // honesty#FR-006).
  const agentMode = detectAgentMode(projectDir);
  const surface = readAgentSurface(projectDir);
  const guardHint = commandHint(projectDir, surface, 'guard');
  const createdDocs = created.filter(f => f.startsWith('docs-canonical/'));

  if (createdDocs.length > 0) {
    console.log(`\n  ${c.bold}🤖 Next Steps${c.reset} ${c.dim}(${agentMode === 'llm' ? 'LLM mode' : 'CLI mode'})${c.reset}`);
    console.log(`  ${c.dim}The files above are skeleton templates. Your AI agent should fill them.${c.reset}`);

    if (agentMode === 'llm') {
      const constitution = agentCommand(projectDir, surface, 'constitution', '', { speckit: true });
      const steps = [];
      if (constitution) steps.push([constitution, 'establish project principles']);
      steps.push([guardHint, 'validate documentation']);
      console.log(`\n  ${c.bold}In your AI agent:${c.reset}`);
      steps.forEach(([cmd, why], i) => console.log(`  ${c.cyan}${i + 1}. ${cmd}${c.reset} ${c.dim}← ${why}${c.reset}`));

      const docNameMap = {
        'docs-canonical/ARCHITECTURE.md': 'architecture',
        'docs-canonical/DATA-MODEL.md': 'data-model',
        'docs-canonical/SECURITY.md': 'security',
        'docs-canonical/TEST-SPEC.md': 'test-spec',
        'docs-canonical/ENVIRONMENT.md': 'environment',
      };

      const fixTargets = createdDocs.map(d => docNameMap[d]).filter(Boolean);
      if (fixTargets.length > 0) {
        console.log(`\n  ${c.dim}Get a research prompt for each document:${c.reset}`);
        for (const target of fixTargets) {
          console.log(`  ${c.cyan}${commandHint(projectDir, surface, 'fix', `--doc ${target}`)}${c.reset}`);
        }
      }
      console.log(`\n  ${c.dim}Then verify:${c.reset} ${c.cyan}${guardHint}${c.reset}`);
    } else {
      // CLI fallback
      console.log(`\n  ${c.dim}Get a full remediation plan:${c.reset}`);
      console.log(`  ${c.cyan}${c.bold}docguard diagnose${c.reset}\n`);
      console.log(`  ${c.dim}Then verify:${c.reset} ${c.cyan}docguard guard${c.reset}`);
    }
    console.log('');
  } else if (agentMode === 'llm') {
    console.log(`\n  ${c.dim}Use${c.reset} ${c.cyan}${guardHint}${c.reset} ${c.dim}to check for issues.${c.reset}\n`);
  } else {
    console.log(`\n  ${c.dim}Run${c.reset} ${c.cyan}docguard diagnose${c.reset} ${c.dim}to check for issues.${c.reset}\n`);
  }

  // v0.20: `docguard init --with agents,hooks,ci,badge,llms,publish` runs
  // the named scaffolders after init has finished. Each one runs in sequence
  // and uses the same flags object (so --force / --skip-prompts propagate).
  // A project with no glossary gets the starter (FR-017); `--with glossary` already runs it below.
  if (!(Array.isArray(flags.with) && flags.with.includes('glossary')) && !glossaryPath(projectDir, config).exists) {
    console.log(`  ${c.bold}📖 Glossary${c.reset}`);
    scaffoldGlossary(projectDir, config);
    console.log('');
  }
  if (flags.baseline) captureInitBaseline(projectDir, flags);
  if (Array.isArray(flags.with) && flags.with.length > 0) {
    await runScaffolders(projectDir, config, flags, flags.with);
  }
}
