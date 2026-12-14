/**
 * `docguard upgrade` — check whether the installed CLI and the project's
 * .docguard.json schema are current, and (with --apply) migrate them.
 *
 * Why this exists:
 *   Users were running stale CLI versions against new project setups, getting
 *   confusing "validator missing" or "field unknown" warnings. A one-shot
 *   `docguard upgrade` lets them see the gap and fix it in seconds.
 *
 * Modes:
 *   docguard upgrade                       — report current vs latest, exit 0
 *   docguard upgrade --check-only          — same report, exit 1 if behind (for CI)
 *   docguard upgrade --apply               — run `npm i -g docguard-cli@latest` when
 *                                            npm has a newer release, and migrate
 *                                            .docguard.json if needed
 *   docguard upgrade --apply --schema-only — migrate .docguard.json only; no
 *                                            network, no install
 *
 * @implements docguard.output-ux#FR-006
 *
 * Network access (npm registry fetch) is OPTIONAL — if offline, we fall back
 * to "could not check remote version" without erroring.
 */
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import { c, CURRENT_SCHEMA_VERSION, compareVersions } from '../shared.mjs';
import { installAgentAssets, staleAgentAssets } from '../ensure-skills.mjs';
import { readAgentSurface } from '../agent-surface.mjs';
import { packagedExtensionVersion, readRegistryEntry, refreshSpecKitExtension } from '../spec-kit-delegation.mjs';
import { WAIVER_FORM, couldNotReadLines, modeLine, resolveEnforcement, strictRowLines } from '../enforcement.mjs';
import { applyStateConsolidation, findDuplicateStateFiles, planStateConsolidation } from '../shared-state-paths.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PKG = JSON.parse(readFileSync(resolve(__dirname, '..', '..', 'package.json'), 'utf-8'));
const INSTALLED_VERSION = PKG.version;

/**
 * Fetch the latest published version from the npm registry. Uses node's
 * built-in fetch (Node 18+). Returns null on timeout/error/offline.
 *
 * 3-second timeout — we never want this command to feel slow.
 */
async function fetchLatestNpmVersion() {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 3000);
  try {
    const r = await fetch('https://registry.npmjs.org/docguard-cli/latest', {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!r.ok) return null;
    const data = await r.json();
    return data && data.version ? data.version : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Read the project's stored schema version from .docguard.json. Returns:
 *   - null    : file missing OR unparseable (caller shows "init recommended")
 *   - '0.0'   : file exists but no `version` field (pre-0.4 schemas — these
 *               predate the version field and need migration)
 *   - 'x.y'   : the stored version string
 */
function readProjectSchemaVersion(projectDir) {
  const p = resolve(projectDir, '.docguard.json');
  if (!existsSync(p)) return null;
  try {
    const cfg = JSON.parse(readFileSync(p, 'utf-8'));
    // Pre-0.4 schemas (e.g. an enterprise client project's original config from 2024)
    // have no `version` field. Treat as 0.0 so the migration runs end-to-end.
    return cfg.version || '0.0';
  } catch {
    return null;
  }
}

/**
 * Normalize the `requiredFiles` block to the canonical object shape
 * (`{ canonical: [...], agentFile, changelog, driftLog }`). Validators read
 * `config.requiredFiles?.canonical || []`, so a config whose `requiredFiles` is
 * a bare array (a legacy/hand-edited shape) or an object that lost its
 * `canonical` key makes Traceability/Structure/Freshness silently see an empty
 * list and PASS — the exact false-green this tool exists to prevent.
 *
 * Returns `{ cfg, changed, notes }`. We only TRANSFORM the unambiguous case (a
 * bare array can only ever have been the canonical doc list); any other broken
 * shape is SURFACED as a note rather than guessed at.
 */
function normalizeRequiredFiles(cfg) {
  const rf = cfg.requiredFiles;
  const notes = [];
  if (rf === undefined || rf === null) {
    // No requiredFiles at all — validators default to empty and check nothing.
    // Don't fabricate a list (we can't know the project's docs); surface it.
    notes.push('⚠ requiredFiles is missing — Traceability/Structure/Freshness have nothing to verify (silent-pass risk). Run `docguard init` to generate it.');
    return { cfg, changed: false, notes };
  }
  if (Array.isArray(rf)) {
    notes.push('Normalized legacy requiredFiles array → { canonical: [...] } so canonical-doc checks see your docs again.');
    return { cfg: { ...cfg, requiredFiles: { canonical: rf } }, changed: true, notes };
  }
  if (typeof rf === 'object' && !Array.isArray(rf.canonical)) {
    notes.push('⚠ requiredFiles.canonical is missing or not an array — canonical-doc checks will silently pass. Restore it or run `docguard init`.');
  }
  return { cfg, changed: false, notes };
}

/**
 * Idempotent migration: walk the project config and add any fields introduced
 * since the stored schema version, then normalize the requiredFiles shape.
 * Returns { changed, newConfig, notes }.
 *
 * Each version migration is keyed by the version it migrates TO. Adding a new
 * schema version means adding one entry here. The requiredFiles normalization
 * runs regardless of the version delta — a config can sit at the current
 * version yet still carry a hand-edited shape that breaks validators silently.
 */
export function migrateSchema(cfg, fromVersion) {
  const migrations = {
    // v0.4 — pre-0.4 schemas (no `version` field, often `project` instead
    // of `projectName`) normalize here. Rename `project` → `projectName`
    // when only the old field is present, stamp the version, no other change.
    '0.4': (c) => {
      const out = { ...c, version: '0.4' };
      if (!out.projectName && out.project) {
        out.projectName = out.project;
        delete out.project;
      }
      return out;
    },
    // v0.5 — K-4 per-validator severity overrides. Migration is purely
    // additive: existing projects get an empty severity map and default
    // (medium) behavior. No behavioral change unless they explicitly opt in.
    '0.5': (c) => ({ ...c, severity: c.severity || {}, version: '0.5' }),
    // v0.6 — exact finding-code enforcement overrides. Empty by default, so
    // existing validator-level behavior remains unchanged after migration.
    '0.6': (c) => ({ ...c, findingSeverity: c.findingSeverity || {}, version: '0.6' }),
  };
  let current = { ...cfg };
  let changed = false;
  const target = CURRENT_SCHEMA_VERSION;

  // Version-keyed field migrations (additive). Skipped when already current.
  if (compareVersions(fromVersion, target) < 0) {
    for (const [ver, fn] of Object.entries(migrations)) {
      if (compareVersions(fromVersion, ver) < 0 && compareVersions(ver, target) <= 0) {
        current = fn(current);
        changed = true;
      }
    }
    if (changed) current.version = target;
  }

  // requiredFiles shape normalization — independent of the version delta.
  const norm = normalizeRequiredFiles(current);
  current = norm.cfg;
  if (norm.changed) changed = true;

  return { changed, newConfig: current, notes: norm.notes };
}

/**
 * Apply a CLI upgrade by running `npm install -g docguard-cli@latest`. We
 * shell out instead of importing npm — npm is not a runtime dependency and
 * we want zero-deps. Returns the spawn result.
 */
function applyCliUpgrade() {
  const r = spawnSync('npm', ['install', '-g', 'docguard-cli@latest'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  return r;
}

/**
 * v0.14-P4: open a PR with the schema migration. Used when the team wants
 * a reviewable change instead of an in-place edit. Requires `gh` CLI on
 * PATH. Returns { ok: bool, prUrl?: string, error?: string }.
 */
function openUpgradePR(projectDir, migratedConfig, fromVersion, toVersion) {
  // Pre-flight: gh must be installed
  const which = spawnSync('which', ['gh'], { encoding: 'utf-8' });
  if (which.status !== 0) {
    return { ok: false, error: 'gh CLI not found. Install: https://cli.github.com' };
  }

  const branch = `docguard/upgrade-schema-${toVersion}-${Date.now().toString(36)}`;
  const git = args => spawnSync('git', args, { cwd: projectDir, encoding: 'utf-8' });
  const cfgPath = resolve(projectDir, '.docguard.json');
  const priorConfig = existsSync(cfgPath) ? readFileSync(cfgPath, 'utf-8') : null;
  // Where to come back to: the branch name, or the commit when HEAD is detached.
  const head = git(['symbolic-ref', '-q', '--short', 'HEAD']);
  const start = head.status === 0 ? head.stdout.trim() : git(['rev-parse', 'HEAD']).stdout.trim();

  // Branch off current HEAD
  let r = git(['checkout', '-b', branch]);
  if (r.status !== 0) {
    // checkout -b can fail after switching (a failing post-checkout hook).
    const switched = git(['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim() === branch;
    const fail = `git checkout failed: ${r.stderr || r.stdout}`;
    return switched ? rollbackUpgradePR(projectDir, { start, branch, priorConfig, pushed: false }, fail) : { ok: false, error: fail };
  }
  const failed = (error, pushed = false) => rollbackUpgradePR(projectDir, { start, branch, priorConfig, pushed }, error);

  // Write the migrated config
  try {
    writeFileSync(cfgPath, JSON.stringify(migratedConfig, null, 2) + '\n', 'utf-8');
  } catch (e) {
    return failed(`write .docguard.json failed: ${e.message}`);
  }

  // Commit
  r = git(['add', '.docguard.json']);
  if (r.status !== 0) return failed(`git add failed: ${r.stderr}`);

  const commitMsg = `chore(docguard): migrate .docguard.json schema ${fromVersion} → ${toVersion}\n\nAutomated migration via \`docguard upgrade --apply --pr\`.`;
  r = git(['commit', '-m', commitMsg]);
  if (r.status !== 0) return failed(`git commit failed: ${r.stderr || r.stdout}`);

  // Push
  r = git(['push', '-u', 'origin', branch]);
  if (r.status !== 0) return failed(`git push failed: ${r.stderr || r.stdout}`);

  // Open PR
  const prBody =
    `Automated schema migration from \`${fromVersion}\` → \`${toVersion}\`.\n\n` +
    `This PR was opened by \`docguard upgrade --apply --pr\`. It updates the\n` +
    `\`.docguard.json\` schema version and any additive fields the new schema\n` +
    `introduces (for example \`findingSeverity: {}\` for v0.6).\n\n` +
    `Review and merge to keep your team's DocGuard config in sync.\n\n` +
    `> 🤖 Generated by [DocGuard](https://github.com/raccioly/docguard)`;
  r = spawnSync('gh', [
    'pr', 'create',
    '--title', `chore(docguard): migrate schema ${fromVersion} → ${toVersion}`,
    '--body', prBody,
  ], { cwd: projectDir, encoding: 'utf-8' });
  if (r.status !== 0) return failed(`gh pr create failed: ${r.stderr || r.stdout}`, true);

  const prUrl = (r.stdout || '').trim().split('\n').pop();
  return { ok: true, prUrl };
}

/**
 * Undo `openUpgradePR` after a failed step: back to the starting branch (or
 * commit), `.docguard.json` as it was, and the new branch deleted unless it
 * was pushed. A step that cannot be undone is reported with the manual fix.
 *
 * @implements docguard.hooks-repo-scope#FR-005
 */
function rollbackUpgradePR(projectDir, { start, branch, priorConfig, pushed }, error) {
  const git = args => spawnSync('git', args, { cwd: projectDir, encoding: 'utf-8' });
  const cfgPath = resolve(projectDir, '.docguard.json');
  const manual = [];

  // Drop the migration from the index and the working tree (it may be
  // committed on the new branch), so the switch back cannot be refused.
  git(['reset', '-q', '--', '.docguard.json']);
  git(['checkout', '-q', 'HEAD', '--', '.docguard.json']);

  const back = git(['checkout', '-q', start]);
  const onStart = git(['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim() !== branch;
  if (!onStart) {
    manual.push(`git checkout ${start}`);
  } else {
    if (back.status !== 0) {
      // Switched, but a checkout hook complained: say so, the switch stands.
      manual.push(`check the post-checkout hook output: ${(back.stderr || back.stdout).trim()}`);
    }
    // The exact text the user had, including uncommitted edits.
    try {
      if (priorConfig === null) { if (existsSync(cfgPath)) unlinkSync(cfgPath); }
      else if (!existsSync(cfgPath) || readFileSync(cfgPath, 'utf-8') !== priorConfig) writeFileSync(cfgPath, priorConfig, 'utf-8');
    } catch (e) {
      manual.push(`restore .docguard.json (${e.message})`);
    }
  }

  if (!pushed && onStart) {
    const del = git(['branch', '-D', branch]);
    if (del.status !== 0) manual.push(`git branch -D ${branch}`);
  }

  const kept = !pushed && manual.includes(`git branch -D ${branch}`);
  let message = onStart
    ? `${error}\n  Rolled back: back on ${start}, .docguard.json restored`
    : `${error}\n  Could not return to ${start}; you are still on ${branch}`;
  if (pushed) message += `. The branch ${branch} was pushed; open the pull request yourself with: gh pr create --head ${branch}`;
  else if (onStart) message += `, branch ${branch} ${kept ? 'not deleted' : 'deleted'}.`;
  if (manual.length) message += `\n  Finish by hand: ${manual.join('; ')}`;
  return { ok: false, error: message };
}

/**
 * Read-only: what the strict enforcement mode would change for this project
 * (specs/097-strict-by-default FR-018). Runs guard in memory with the mode
 * forced to strict and reports the unexamined validators with cause and fix,
 * the findings that would fail the build by code, and the commands that
 * record or waive them. It writes nothing; the only file it can touch is
 * DocGuard's own self-ignoring `.docguard/` state directory, as `guard` does.
 *
 * @param {string} projectDir
 * @param {object} config loaded configuration
 * @returns {Promise<string[]>} plain lines, no color
 * @implements docguard.strict-by-default#FR-018
 */
export async function strictUpgradeLines(projectDir, config) {
  // Dynamic: guard.mjs imports this module for its schema nudge.
  const { runGuardInternal } = await import('./guard.mjs');
  const current = resolveEnforcement(config);
  const data = runGuardInternal(projectDir, { ...config, enforcement: 'strict' });
  const strict = data.strict;
  const lines = [modeLine(current)];
  const gating = strict.gating.reduce((n, g) => n + g.count, 0);
  const noKey = current.source === 'default';
  if (noKey) lines.push('This version makes strict the default, and this project has no "enforcement" key, so it now runs under strict: guard exits 4 when a validator that applies to it examined nothing.');
  if (noKey) {
    // `validators.<key>: false` in the project's own file switches nothing off under strict (FR-003): say which checks now run.
    let offEntries = [];
    try { offEntries = Object.entries(JSON.parse(readFileSync(resolve(projectDir, '.docguard.json'), 'utf-8')).validators || {}).filter(([, v]) => v === false).map(([k]) => k); } catch { /* unreadable: nothing to say */ }
    if (offEntries.length) lines.push(`Your .docguard.json sets ${offEntries.length} validator(s) to false: ${offEntries.join(', ')}. Strict does not honor that, so they now run. To switch one off on purpose, use a reasoned waiver or "enforcement": "standard".`);
  }
  if (strict.blocking.length === 0 && gating === 0) {
    lines.push('Strict would change nothing for this project: every validator that applies is examined or waived, and no finding is newly blocking.');
    lines.push(...couldNotReadLines(strict).map((l, i) => (i === 0 ? 'Reported, and not failing the build: DocGuard could not read some items.' : l)));
    return lines;
  }
  lines.push(`${noKey ? 'What now fails' : 'Under strict this project would report'}: ${strict.blocking.length} validator(s) that apply and examined nothing and ${gating} finding(s) that fail the build${gating ? `: ${strict.gating.map(g => `${g.code} x${g.count}`).join(', ')}` : ''}.`);
  for (const u of strict.unexamined.filter(x => x.blocking)) lines.push(...strictRowLines(u));
  const unread = couldNotReadLines(strict);
  if (unread.length) lines.push('Reported, and not failing the build:', ...unread.slice(1));
  lines.push('Ways forward, in this order:');
  lines.push('  1. Fix or declare: apply the fix under each item above' + (gating ? '; record the findings that already exist with `docguard guard --update-baseline` (new ones of the same code still fail).' : '.'));
  lines.push('  2. Waive a validator that does not apply, with a reason, an owner and an expiry:');
  lines.push(`       ${WAIVER_FORM}`);
  lines.push('  3. Stay on the lower mode on purpose: add `"enforcement": "standard"` to .docguard.json.');
  lines.push('Nothing was written.');
  return lines;
}

export async function runUpgrade(projectDir, _config, flags) {
  if (flags.consolidateState) {
    if (flags.write) {
      const res = applyStateConsolidation(projectDir);
      if (!res.ok) {
        console.error(`${c.red}✗ State consolidation failed:${c.reset} ${res.error}`);
        process.exitCode = 1;
        return;
      }
      console.log(`${c.bold}📦 DocGuard State Consolidation (--write)${c.reset}\n`);
      for (const m of res.moved) console.log(`  ${c.green}✅${c.reset} Moved ${c.dim}${m.from}${c.reset} → ${c.cyan}${m.to}${c.reset}`);
      for (const s of res.skipped) console.log(`  ${c.yellow}⏭️${c.reset}  Skipped ${s.path} (${s.reason})`);
      if (res.moved.length === 0) console.log(`  ${c.dim}No legacy root state files to move.${c.reset}`);
      if (res.gitignoreUpdated) console.log(`  ${c.green}✅${c.reset} Updated ${c.cyan}.docguard/.gitignore${c.reset} so consolidated state files stay trackable.`);
      if (res.gitattributesUpdated) console.log(`  ${c.green}✅${c.reset} Updated ${c.cyan}.gitattributes${c.reset} to declare \`.docguard/anchor-lock.jsonl merge=union\`.`);
      for (const dup of res.duplicates || []) {
        console.log(`  ${c.yellow}⚠${c.reset}  Duplicate state files exist for ${dup.key}: ${dup.canonical} and ${dup.legacy} both exist; remove the legacy root file after reconciling.`);
      }
      return;
    }
    const plan = planStateConsolidation(projectDir);
    const duplicates = findDuplicateStateFiles(projectDir);
    console.log(`${c.bold}📦 DocGuard State Consolidation (dry run)${c.reset}\n`);
    for (const item of plan.candidates) console.log(`  ${c.cyan}→${c.reset} ${item.fromRel} → ${c.cyan}${item.toRel}${c.reset}`);
    for (const s of plan.skipped) console.log(`  ${c.yellow}⏭️${c.reset}  Skip ${s.path} (${s.reason})`);
    for (const dup of duplicates) {
      console.log(`  ${c.yellow}⚠${c.reset}  Both ${dup.canonical} and ${dup.legacy} exist; DocGuard prefers ${dup.canonical} — reconcile and delete ${dup.legacy}.`);
    }
    if (plan.candidates.length === 0) console.log(`  ${c.dim}No legacy root state files found.${c.reset}`);
    else console.log(`\n  ${c.dim}Run \`docguard upgrade --consolidate-state --write\` to move them into \`.docguard/\`.${c.reset}`);
    return;
  }

  const checkOnly = flags.checkOnly || flags['check-only'];
  const apply = flags.apply;

  const schemaOnly = !!flags.schemaOnly;

  console.log(`${c.bold}🔧 DocGuard Upgrade${c.reset}`);
  console.log(`${c.dim}   ${schemaOnly ? 'Checking the .docguard.json schema (--schema-only: npm is not contacted)...' : 'Checking the CLI release on npm and the .docguard.json schema...'}${c.reset}\n`);

  // CLI version check — skipped entirely under --schema-only (offline).
  const latest = schemaOnly ? null : await fetchLatestNpmVersion();
  const cliCmp = latest ? compareVersions(INSTALLED_VERSION, latest) : 0;
  const cliBehind = cliCmp < 0;

  // Schema version check
  const projectSchema = readProjectSchemaVersion(projectDir);
  const schemaCmp = projectSchema ? compareVersions(projectSchema, CURRENT_SCHEMA_VERSION) : 0;
  const schemaBehind = projectSchema !== null && schemaCmp < 0;

  // ── Report ──────────────────────────────────────────────────────────────
  console.log(`  ${c.cyan}CLI${c.reset}    installed: ${c.bold}v${INSTALLED_VERSION}${c.reset}`);
  if (schemaOnly) {
    console.log(`         ${c.dim}npm not checked (--schema-only)${c.reset}`);
  } else if (latest) {
    if (cliBehind) {
      console.log(`         latest:    ${c.yellow}v${latest}${c.reset} ${c.yellow}(behind)${c.reset}`);
    } else if (cliCmp > 0) {
      console.log(`         latest:    v${latest} ${c.dim}(you're ahead — dev build)${c.reset}`);
    } else {
      console.log(`         latest:    ${c.green}v${latest}${c.reset} ${c.green}(current)${c.reset}`);
    }
  } else {
    console.log(`         latest:    ${c.dim}could not check (offline?)${c.reset}`);
  }

  console.log();
  // Two distinct null cases vs. '0.0' (pre-0.4):
  //   null    → no .docguard.json at all → run init
  //   '0.0'   → file exists but missing the `version` field → migration eligible
  //   other   → real version string
  const labelForProject = projectSchema === null
    ? `${c.dim}(no .docguard.json found)${c.reset}`
    : projectSchema === '0.0'
      ? `${c.yellow}pre-0.4 (no version field)${c.reset}`
      : `${c.bold}v${projectSchema}${c.reset}`;
  console.log(`  ${c.cyan}Schema${c.reset} project:   ${labelForProject}`);
  if (projectSchema) {
    if (schemaBehind) {
      console.log(`         current:   ${c.yellow}v${CURRENT_SCHEMA_VERSION}${c.reset} ${c.yellow}(behind)${c.reset}`);
    } else if (schemaCmp > 0) {
      console.log(`         current:   v${CURRENT_SCHEMA_VERSION} ${c.dim}(project is ahead — newer CLI needed)${c.reset}`);
    } else {
      console.log(`         current:   ${c.green}v${CURRENT_SCHEMA_VERSION}${c.reset} ${c.green}(current)${c.reset}`);
    }
  } else {
    console.log(`         current:   v${CURRENT_SCHEMA_VERSION} ${c.dim}— run ${c.cyan}docguard init${c.dim} to create one${c.reset}`);
  }

  const agentFiles = agentFilesStatus(projectDir);
  const extensionNote = agentFiles.extensionStale
    ? `; Spec Kit extension v${agentFiles.registered}, this CLI ships v${agentFiles.packaged}`
    : '';
  if (agentFiles.behind) {
    console.log(`  ${c.cyan}Agent${c.reset}  files:     ${c.yellow}${agentFiles.stale.length} out of date${extensionNote}${c.reset}`);
  } else {
    console.log(`  ${c.cyan}Agent${c.reset}  files:     ${c.green}current${c.reset}`);
  }

  // specs/097 FR-018: what the strict mode would change here. Read-only; skipped for
  // a project that has not adopted DocGuard (no .docguard.json), which strict does not touch.
  if (projectSchema !== null && _config) {
    console.log(`\n  ${c.cyan}Strict${c.reset}  mode:      ${c.dim}what strict enforcement would change for this project (read-only)${c.reset}`);
    try {
      for (const line of await strictUpgradeLines(projectDir, _config)) console.log(`         ${c.dim}${line}${c.reset}`);
    } catch (e) {
      console.log(`         ${c.yellow}could not evaluate strict: ${e.message}${c.reset}`);
    }
  }

  console.log();

  // ── Decide what to do ───────────────────────────────────────────────────
  const anythingBehind = cliBehind || schemaBehind || agentFiles.behind;
  if (!anythingBehind) {
    console.log(`  ${c.green}✅ Everything is up to date.${c.reset}`);
    return;
  }

  // What needs doing
  console.log(`${c.bold}  Recommended actions:${c.reset}`);
  if (cliBehind) {
    console.log(`    ${c.yellow}•${c.reset} Upgrade CLI:    ${c.cyan}npm install -g docguard-cli@latest${c.reset}`);
  }
  if (schemaBehind) {
    console.log(`    ${c.yellow}•${c.reset} Migrate schema: ${c.cyan}docguard upgrade --apply --schema-only${c.reset} ${c.dim}(or hand-edit .docguard.json)${c.reset}`);
  }
  if (agentFiles.behind) {
    console.log(`    ${c.yellow}•${c.reset} Refresh agent files: ${c.cyan}docguard upgrade --apply${c.reset} ${c.dim}(or docguard init)${c.reset}`);
  }
  console.log();

  // ── --check-only: exit 1 to fail CI ─────────────────────────────────────
  if (checkOnly) {
    console.log(`${c.red}Exit 1 — versions behind (--check-only mode).${c.reset}`);
    process.exit(1);
  }

  // ── --apply: actually run the migration ─────────────────────────────────
  if (apply) {
    console.log(`${c.bold}  Applying upgrades...${c.reset}\n`);
    let cliUpgradeFailed = false;

    if (cliBehind) {
      console.log(`  ${c.dim}Running:${c.reset} npm install -g docguard-cli@latest`);
      const r = applyCliUpgrade();
      if (r.status !== 0) {
        // Do NOT exit here. The schema migration below is local, offline, and
        // independent of which CLI is installed -- gating it behind a global npm
        // install left every npx / pnpm / devDependency / Docker user with a
        // "Schema vX is behind vY" nudge that no command could ever clear.
        console.error(`  ${c.red}✗ CLI upgrade failed.${c.reset} Try with sudo, or check npm permissions.`);
        cliUpgradeFailed = true;
      } else {
        console.log(`  ${c.green}✓ CLI upgraded.${c.reset}`);
        // Validator-count drift: a CLI upgrade often adds or removes validators,
        // which changes the "N validators" / "N checks" totals that Metrics-
        // Consistency scans for in markdown. Without a clear nudge here, a
        // previously-green project goes red on the very next `docguard guard`
        // for a reason the user did not cause. The fix is mechanical (replace
        // hardcoded counts via fix --write) but the user has to know to run it.
        // We don't auto-run fix --write from this process — the just-installed
        // binary has the new validator list, but THIS process is still the OLD
        // binary, so running fix here would use stale counts.
        console.log(`  ${c.yellow}ℹ  Validator/check totals may have shifted with this upgrade.${c.reset}`);
        console.log(`     Run ${c.cyan}docguard fix --write${c.reset} ${c.dim}to refresh hardcoded counts in your docs${c.reset}`);
        console.log(`     ${c.dim}(picks up the new totals from the just-installed CLI).${c.reset}`);
      }
    }

    if (schemaBehind && projectSchema) {
      const cfgPath = resolve(projectDir, '.docguard.json');
      const cfg = JSON.parse(readFileSync(cfgPath, 'utf-8'));
      const { changed, newConfig, notes } = migrateSchema(cfg, projectSchema);
      // Surface requiredFiles findings (a normalization that happened, or a
      // broken shape we refuse to guess at) before reporting the version bump.
      for (const n of notes || []) {
        const warn = n.startsWith('⚠');
        console.log(`  ${warn ? c.yellow : c.dim}${warn ? '' : '• '}${n}${c.reset}`);
      }
      if (changed) {
        // v0.14-P4: --pr opens a PR for review instead of in-place editing.
        // Useful when the team wants a reviewable diff or has branch-protected
        // .docguard.json. Falls back to in-place if pre-flight fails.
        if (flags.pr) {
          console.log(`  ${c.dim}Opening PR with migrated config...${c.reset}`);
          const pr = openUpgradePR(projectDir, newConfig, projectSchema, newConfig.version);
          if (pr.ok) {
            console.log(`  ${c.green}✓ Schema migration PR opened:${c.reset} ${c.cyan}${pr.prUrl}${c.reset}`);
          } else {
            console.error(`  ${c.red}✗ PR creation failed:${c.reset} ${pr.error}`);
            console.log(`  ${c.dim}Tip: run without --pr to apply in place, or fix the underlying issue.${c.reset}`);
            process.exit(1);
          }
        } else {
          writeFileSync(cfgPath, JSON.stringify(newConfig, null, 2) + '\n', 'utf-8');
          console.log(`  ${c.green}✓ Schema migrated ${projectSchema} → ${newConfig.version}.${c.reset}`);
        }
      } else {
        console.log(`  ${c.dim}Schema migration was a no-op (no recipe registered yet for ${projectSchema} → ${CURRENT_SCHEMA_VERSION}).${c.reset}`);
      }
    }

    // Agent files come from THIS process's package. After a successful global
    // CLI upgrade those are the old version's files, so refreshing now would
    // install stale copies under a "refreshed" message.
    let agentRefreshFailed = false;
    if (agentFiles.behind) {
      if (cliBehind && !cliUpgradeFailed) {
        console.log(`  ${c.yellow}ℹ  Agent files were not refreshed: this process still carries v${INSTALLED_VERSION}'s copies.${c.reset}`);
        console.log(`     Run ${c.cyan}docguard upgrade --apply${c.reset} again (or ${c.cyan}docguard init${c.reset}) with the new CLI.`);
      } else {
        agentRefreshFailed = !refreshAgentFiles(projectDir);
      }
    }

    // The schema migration still ran and still counts; the exit code reports the
    // CLI install that did not, so CI cannot read a partial upgrade as a full one.
    if (agentRefreshFailed && !cliUpgradeFailed) {
      console.error(`\n  ${c.yellow}⚠ The other upgrades completed; the Spec Kit extension refresh did not.${c.reset}`);
      process.exit(1);
    }
    if (cliUpgradeFailed) {
      console.error(`\n  ${c.yellow}⚠ Schema work above completed; the CLI upgrade did not.${c.reset}`);
      process.exit(1);
    }
    console.log(`\n  ${c.green}✅ Upgrade complete.${c.reset} Run ${c.cyan}docguard guard${c.reset} to verify.`);
  }
}

/**
 * Read-only: DocGuard files installed for the project's agent that differ from
 * this CLI's, and a registered Spec Kit extension at another version. Spec 042
 * made `init` the only installer, so nothing else refreshes these after a CLI
 * upgrade.
 *
 * @implements docguard.spec-kit-integration-honesty#FR-004
 */
export function agentFilesStatus(projectDir) {
  const stale = staleAgentAssets(projectDir, readAgentSurface(projectDir));
  const entry = readRegistryEntry(projectDir);
  const packaged = packagedExtensionVersion();
  const registered = typeof entry?.version === 'string' ? entry.version : null;
  const extensionStale = Boolean(registered && packaged && registered !== packaged && entry.enabled !== false);
  return { stale, registered, packaged, extensionStale, behind: stale.length > 0 || extensionStale };
}

/** `upgrade --apply`: the installer and extension refresh `init` uses. */
function refreshAgentFiles(projectDir) {
  const assets = installAgentAssets(projectDir, readAgentSurface(projectDir));
  console.log(`  ${c.green}✓ Agent files refreshed:${c.reset} ${assets.written.length} file(s) updated${assets.written.length ? ` ${c.dim}(${[assets.skillsDir, assets.commandsDir].filter(Boolean).join(', ')})${c.reset}` : ''}.`);
  if (!readRegistryEntry(projectDir)) return true;
  const { extension, hooks } = refreshSpecKitExtension(projectDir);
  if (extension.status === 'refreshed') {
    console.log(`  ${c.green}✓ DocGuard extension updated in Spec Kit${c.reset} ${c.dim}(${extension.from} → ${extension.to})${c.reset}`);
  } else if (extension.status === 'failed' || extension.status === 'unsupported-version') {
    console.error(`  ${c.red}✗ DocGuard extension not updated:${c.reset} ${extension.reason}`);
    if (extension.manualCommand) console.log(`     ${c.dim}To retry by hand:${c.reset} ${c.cyan}${extension.manualCommand}${c.reset}`);
    return false;
  } else if (extension.status === 'not-attempted') {
    console.log(`  ${c.yellow}⚠ DocGuard extension not updated: the specify CLI is not on PATH.${c.reset}`);
    return false;
  }
  if (hooks && hooks.status !== 'active') {
    const why = hooks.unresolved.length ? hooks.unresolved.map(h => `${h.command} (expected ${h.path})`).join(', ') : hooks.reason;
    console.log(`  ${c.yellow}⚠ Workflow hooks are not active: ${why}${c.reset}`);
  }
  return true;
}

/**
 * Lightweight check for the post-guard nudge — returns a string when the
 * project is behind, null when it's current. Cheap to call; never throws.
 */
export function checkUpgradeStatus(projectDir) {
  const schema = readProjectSchemaVersion(projectDir);
  if (!schema) return null;
  if (compareVersions(schema, CURRENT_SCHEMA_VERSION) < 0) {
    // '0.0' is the internal sentinel for pre-0.4 schemas (no `version` field).
    // Surface that as a friendlier label so users don't see "Schema 0.0".
    const label = schema === '0.0' ? 'pre-0.4 (no version field)' : `v${schema}`;
    return `Schema ${label} is behind current v${CURRENT_SCHEMA_VERSION}. Run \`docguard upgrade --apply --schema-only\` to migrate it (no npm check, no install).`;
  }
  return null;
}
