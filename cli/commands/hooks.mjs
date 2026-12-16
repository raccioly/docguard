/**
 * Hooks Command — Generate pre-commit/pre-push hooks for DocGuard
 * Creates git hooks that run guard/score before commits.
 * @implements docguard.adoption-workflow-integrity#FR-003
 */

import { existsSync, mkdirSync, chmodSync, readFileSync, unlinkSync } from 'node:fs';
import { ROOT_AGENT_FILES } from '../shared-agent-instructions.mjs';

// v0.16-P3: managed-block markers. Letting users extend the hook with their
// own commands (data-file guards, lint checks, etc.) without us clobbering
// them on re-install. Format:
//
//   #!/bin/sh
//   # ... user's prelude ...
//
//   # BEGIN DOCGUARD MANAGED — do not edit between these markers
//   ... DocGuard's content ...
//   # END DOCGUARD MANAGED
//
//   # ... user's postlude ...
//
// On re-install, we splice ONLY the content between the markers, preserving
// everything else verbatim. Without markers (legacy hooks or third-party
// pre-existing hooks), behavior falls back to the existing --force flow.
// Hook managers own the hooks directory: husky v9 points core.hooksPath at
// .husky/_ (generated dispatchers), lefthook and simple-git-hooks write their
// own dispatchers into .git/hooks. Replacing a dispatcher disables EVERY hook
// that manager runs (#454), so DocGuard never overwrites one — it says where
// the line belongs instead. (docguard.field-report-followups#FR-004)
const MANAGER_COMMANDS = {
  __proto__: null,
  'pre-commit': 'npx docguard-cli guard --changed-only --warnings-exit-zero',
  'pre-push': 'npx docguard-cli ci --warnings-exit-zero',
};

/**
 * @implements docguard.field-report-followups#FR-004
 * @returns {{ name: string, target: string } | null}
 */
export function detectHookManager(projectDir, hooksDir, hookName, existing = '') {
  const rel = hooksDir.replace(/\\/g, '/');
  if (/(^|\/)\.husky\/_\/?$/.test(rel) || existsSync(resolve(hooksDir, 'h')) && existsSync(resolve(projectDir, '.husky'))
    || /\bhusky\b/.test(existing)) {
    return { name: 'husky', target: `.husky/${hookName}` };
  }
  if (/\blefthook\b/.test(existing)
    || ['lefthook.yml', 'lefthook.yaml', '.lefthook.yml', '.lefthook.yaml'].some(f => existsSync(resolve(projectDir, f)))) {
    return { name: 'lefthook', target: `lefthook.yml → ${hookName}: commands:` };
  }
  let pkg = null;
  try { pkg = JSON.parse(readFileSync(resolve(projectDir, 'package.json'), 'utf-8')); } catch { /* no package.json */ }
  if (/simple-git-hooks/.test(existing) || (pkg && pkg['simple-git-hooks'])) {
    return { name: 'simple-git-hooks', target: `package.json → "simple-git-hooks"."${hookName}" (then run npx simple-git-hooks)` };
  }
  return null;
}

const BEGIN_MARKER = '# BEGIN DOCGUARD MANAGED — do not edit between these markers';
const END_MARKER   = '# END DOCGUARD MANAGED';
const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function managedBounds(content) {
  const starts = [...content.matchAll(new RegExp(`^${escapeRegExp(BEGIN_MARKER)}\\r?$`, 'gm'))]
    .map(match => match.index);
  const ends = [...content.matchAll(new RegExp(`^${escapeRegExp(END_MARKER)}\\r?$`, 'gm'))]
    .map(match => match.index);
  const start = starts[0];
  const end = ends.at(-1);
  return Number.isInteger(start) && Number.isInteger(end) && end > start
    ? { start, end }
    : null;
}

/**
 * Wrap a hook body in BEGIN/END markers so future re-installs can splice
 * just the managed portion. The shebang stays at the top, outside the block.
 */
function wrapManaged(body) {
  // Pull shebang off the front if present so it stays at the top.
  const lines = body.split('\n');
  let shebang = '';
  if (lines[0] && lines[0].startsWith('#!')) {
    shebang = lines.shift() + '\n';
  }
  return `${shebang}${BEGIN_MARKER}\n${lines.join('\n').replace(/\n+$/, '')}\n${END_MARKER}\n`;
}

/**
 * Splice DocGuard's managed content into an existing hook file that has
 * the BEGIN/END markers. Returns the new file content (string) or null
 * when the markers aren't found (caller falls back to legacy behavior).
 */
function spliceManagedBlock(existing, rawBody) {
  const bounds = managedBounds(existing);
  if (!bounds) return null;
  const startIdx = bounds.start;
  // Use the outermost end marker so one reinstall also repairs hooks written
  // by v0.40.5-v0.41.2, which accidentally nested a second managed block.
  const endIdx = bounds.end;
  const before = existing.slice(0, startIdx);
  const after  = existing.slice(endIdx + END_MARKER.length);
  // rawBody has its own shebang — strip it since we're splicing into the
  // middle of an existing file (which already has one).
  const bodyNoShebang = rawBody.replace(/^#!.*\n/, '');
  return `${before}${BEGIN_MARKER}\n${bodyNoShebang.replace(/\n+$/, '')}\n${END_MARKER}${after}`;
}

function hookState(name, hooksDir) {
  const path = resolve(hooksDir, name);
  if (!existsSync(path)) return { kind: 'missing', path, content: '' };
  let content;
  try { content = readFileSync(path, 'utf-8'); }
  catch { return { kind: 'unreadable', path, content: '' }; }
  if (managedBounds(content)) {
    return { kind: 'managed', path, content };
  }
  const legacySignature = new RegExp(`^# DocGuard ${escapeRegExp(name)} hook(?: \\(auto-fix mode\\))?$`, 'm');
  if (legacySignature.test(content)) return { kind: 'legacy', path, content };
  return { kind: 'foreign', path, content };
}

function removeManagedBlock(content) {
  const bounds = managedBounds(content);
  if (!bounds) return null;
  const start = bounds.start;
  // Match spliceManagedBlock's outermost recovery boundary so removal also
  // cleans up already-nested blocks from affected releases.
  const end = bounds.end;
  const remaining = `${content.slice(0, start)}${content.slice(end + END_MARKER.length)}`
    .replace(/\n{3,}/g, '\n\n');
  return remaining;
}
import { resolve, relative, basename } from 'node:path';
import { c } from '../shared.mjs';
import { safeWrite } from '../writers/generate-io.mjs';
import { ensureStateDir } from '../writers/state-dir.mjs';
import { resolveHooksTarget } from '../shared-git.mjs';
import { listCanonicalDocs } from '../shared-ignore.mjs';
import { namesToken } from '../scanners/doc-references.mjs';
import { codePathPattern } from '../shared-languages.mjs';

// Git enforcement is offline and fail-closed; agent nudges stay best-effort.
const ENFORCEMENT_RUNTIME = `
# A Git hook is repo-wide (it lives in the common .git/hooks and is shared by
# every linked worktree), but .docguard.json is a branch-local tracked file.
# During adoption the two cannot be consistent: the hook is already active
# everywhere while the config exists on one branch only. A project that has not
# adopted DocGuard must not be blocked by a hook installed from another branch.
if [ ! -f ".docguard.json" ]; then
  echo "DocGuard: not initialized here (no .docguard.json) — skipping."
  echo "          Adopt it with: docguard init"
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then
  echo "❌ Node.js runtime not found — operation blocked" >&2
  exit 1
fi

# Git runs these hooks from the worktree root. Prefer its installed version.
if [ -x "./node_modules/.bin/docguard" ]; then
  DOCGUARD="./node_modules/.bin/docguard"
elif command -v docguard >/dev/null 2>&1; then
  DOCGUARD="docguard"
else
  echo "❌ DocGuard not found locally or on PATH — operation blocked" >&2
  exit 1
fi
`;

const HOOKS = {
  __proto__: null,
  'pre-commit': {
    description: 'Run docguard guard before every commit',
    content: `#!/bin/sh
# DocGuard pre-commit hook
# Validates CDD compliance before allowing commits
# Install: docguard init --with hooks --type pre-commit
# Remove: rm .git/hooks/pre-commit

echo "🛡️  Running DocGuard guard..."

${ENFORCEMENT_RUNTIME}
"$DOCGUARD" guard
EXIT_CODE=$?

if [ "$EXIT_CODE" -eq 3 ]; then
  echo ""
  echo "DocGuard: project not initialized — commit allowed"
elif [ "$EXIT_CODE" -ne 0 ] && [ "$EXIT_CODE" -ne 2 ]; then
  echo ""
  echo "❌ DocGuard guard FAILED — commit blocked"
  echo "   Fix the errors above, then try again."
  echo "   To skip: git commit --no-verify"
  exit 1
elif [ $EXIT_CODE -eq 2 ]; then
  echo ""
  echo "⚠️  DocGuard guard found warnings — commit allowed"
fi

:
`,
  },

  'pre-push': {
    description: 'Run docguard score check before push (enforce minimum score)',
    content: `#!/bin/sh
# DocGuard pre-push hook
# Enforces minimum CDD score before allowing push
# Install: docguard init --with hooks --type pre-push
# Remove: rm .git/hooks/pre-push

MIN_SCORE=60

echo "📊 Running DocGuard score check (minimum: $MIN_SCORE)..."

${ENFORCEMENT_RUNTIME}

# Score has no warning exit status: any command failure blocks the push.
RESULT=$("$DOCGUARD" score --format json)
EXIT_CODE=$?
if [ "$EXIT_CODE" -ne 0 ]; then
  echo "❌ DocGuard score failed (exit $EXIT_CODE) — push blocked" >&2
  exit 1
fi

# Parse the complete JSON document, never a substring or a nested score.
SCORE=$(printf '%s' "$RESULT" | node -e '
  try {
    const result = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    if (!result || Array.isArray(result) || !Number.isInteger(result.score) ||
        result.score < 0 || result.score > 100) process.exit(1);
    process.stdout.write(String(result.score));
  } catch { process.exit(1); }
')
if [ "$?" -ne 0 ] || [ -z "$SCORE" ]; then
  echo "❌ Could not determine a valid CDD score — push blocked" >&2
  exit 1
fi

echo "   CDD Score: $SCORE/100"

if [ "$SCORE" -lt "$MIN_SCORE" ]; then
  echo ""
  echo "❌ CDD score $SCORE is below minimum $MIN_SCORE — push blocked"
  echo "   Run: docguard score  (for details)"
  echo "   To skip: git push --no-verify"
  exit 1
fi

echo "   ✅ Score meets minimum threshold"
:
`,
  },

  'commit-msg': {
    description: 'Validate commit message format (conventional commits)',
    content: `#!/bin/sh
# DocGuard commit-msg hook
# Validates conventional commit message format
# Install: docguard init --with hooks --type commit-msg
# Remove: rm .git/hooks/commit-msg

COMMIT_MSG_FILE=$1
COMMIT_MSG=$(cat "$COMMIT_MSG_FILE")

# Conventional commit regex
PATTERN="^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert|release)(\\(.+\\))?: .{1,72}"

if ! echo "$COMMIT_MSG" | head -1 | grep -qE "$PATTERN"; then
  echo ""
  echo "❌ Commit message does not follow Conventional Commits format"
  echo ""
  echo "   Expected: type(scope): description"
  echo "   Types: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert, release"
  echo ""
  echo "   Examples:"
  echo "     feat: add user authentication"
  echo "     fix(api): resolve timeout on large requests"
  echo "     docs: update ARCHITECTURE.md layer boundaries"
  echo ""
  echo "   Your message: $(head -1 "$COMMIT_MSG_FILE")"
  echo ""
  echo "   To skip: git commit --no-verify"
  exit 1
fi

:
`,
  },
};

// Auto-fix variant of the pre-commit hook: apply deterministic fixes, re-stage,
// then validate. Installed with: docguard init --with hooks --type pre-commit --auto-fix
const PRE_COMMIT_AUTOFIX = `#!/bin/sh
# DocGuard pre-commit hook (auto-fix mode)
# Applies deterministic (no-LLM) fixes, then validates.
# Install: docguard init --with hooks --type pre-commit --auto-fix
# Remove: rm .git/hooks/pre-commit

${ENFORCEMENT_RUNTIME}

echo "🛡️  DocGuard: applying mechanical fixes…"
# 1. Deterministically remove stale documented endpoints (safe, no AI).
if ! "$DOCGUARD" fix --write; then
  echo "❌ DocGuard fix failed — commit blocked" >&2
  exit 1
fi
# 2. Re-stage anything DocGuard rewrote so the fix is part of THIS commit.
if ! git add docs-canonical/; then
  echo "❌ Could not stage DocGuard fixes — commit blocked" >&2
  exit 1
fi

# 3. Validate.
"$DOCGUARD" guard
EXIT_CODE=$?

if [ "$EXIT_CODE" -eq 3 ]; then
  echo ""
  echo "DocGuard: project not initialized — commit allowed"
elif [ "$EXIT_CODE" -ne 0 ] && [ "$EXIT_CODE" -ne 2 ]; then
  echo ""
  echo "❌ DocGuard guard FAILED — commit blocked."
  echo "   Remaining issues need an AI agent (content rewrites, not mechanical):"
  echo "   Run: $DOCGUARD diagnose   (emits ready-to-paste agent fix prompts)"
  echo "   To skip: git commit --no-verify"
  exit 1
elif [ $EXIT_CODE -eq 2 ]; then
  echo "⚠️  DocGuard guard found warnings — commit allowed"
fi
:
`;

/** Who set a core.hooksPath that is not this repository's own. */
function sharedFolderOrigin(target) {
  if (target.reason === 'outside') return `set in this repository's ${target.scope} config, but outside the repository, where other repositories can use it`;
  if (target.scope === 'global') return 'core.hooksPath from your global Git config, shared by every repository on this machine';
  if (target.scope === 'system') return 'core.hooksPath from the system Git config, shared by every repository on this machine';
  if (target.scope === 'command') return 'core.hooksPath from the command line or GIT_CONFIG_* environment, not from this repository';
  return 'core.hooksPath from a configuration outside this repository';
}

/**
 * @implements docguard.hooks-repo-scope#FR-001
 */
function refuseSharedFolder(target, hookTypes, flags) {
  console.log(`  ${c.red}❌ core.hooksPath points at ${target.dir}${c.reset}`);
  console.log(`     ${sharedFolderOrigin(target)}.`);
  console.log(`     DocGuard writes, replaces and removes hooks only in this repository's own folder, so it changed nothing.\n`);
  if (flags.remove) {
    const present = hookTypes.map(name => hookState(name, target.dir)).filter(s => s.kind === 'managed' || s.kind === 'legacy');
    if (present.length) {
      console.log(`  ${c.dim}To remove DocGuard's hooks from the shared folder (every repository that uses it loses them):${c.reset}`);
      for (const s of present) console.log(`     ${c.cyan}rm ${s.path}${c.reset}`);
    } else {
      console.log(`  ${c.dim}No DocGuard hook is installed there.${c.reset}`);
    }
  } else {
    console.log(`  ${c.dim}Choose one:${c.reset}`);
    console.log(`   ${c.dim}• Add DocGuard to the shared hooks yourself:${c.reset}`);
    for (const name of hookTypes) {
      if (MANAGER_COMMANDS[name]) console.log(`       ${name}: ${c.cyan}${MANAGER_COMMANDS[name]}${c.reset}`);
    }
    console.log(`   ${c.dim}• Or give this repository its own hooks folder (Git then skips the shared hooks here):${c.reset}`);
    console.log(`       ${c.cyan}git config --local core.hooksPath .githooks && docguard init --with hooks${c.reset}`);
  }
  console.log('');
  process.exit(1);
}

export function runHooks(projectDir, config, flags) {
  console.log(`${c.bold}🪝 DocGuard Hooks — ${config.projectName}${c.reset}`);
  console.log(`${c.dim}   Directory: ${projectDir}${c.reset}\n`);

  // ── Claude Code agent nudge: `docguard hooks --claude` ──
  // Separate path from git hooks: it edits .claude/settings.json, needs no
  // git repo, and is explicitly opt-in (writing agent config unasked is a
  // trust break — the same rule that keeps skill installation inside init).
  if (flags.claude) {
    installClaudeNudge(projectDir, { remove: !!flags.remove });
    return;
  }

  // Resolve the real hooks dir via git — NOT `<projectDir>/.git/hooks`, which
  // is wrong inside a linked worktree (where `.git` is a file, not a dir) and
  // ignores a custom core.hooksPath.
  const target = resolveHooksTarget(projectDir);
  const hooksDir = target.dir;
  if (!hooksDir) {
    console.log(`  ${c.red}❌ Not a git repository. Run ${c.cyan}git init${c.red} first.${c.reset}\n`);
    process.exit(1);
  }

  // Only create the dir when we're actually going to write a hook. Read-only
  // modes (--list, --remove) must not have a filesystem side effect.
  const ensureHooksDir = () => {
    if (!existsSync(hooksDir)) mkdirSync(hooksDir, { recursive: true });
  };

  // Determine which hooks to install
  let hookTypes = Object.keys(HOOKS);
  if (flags.type) {
    if (!HOOKS[flags.type]) {
      console.log(`  ${c.red}Unknown hook type: ${flags.type}${c.reset}`);
      console.log(`  Available: ${Object.keys(HOOKS).join(', ')}\n`);
      process.exit(1);
    }
    hookTypes = [flags.type];
  }

  // List mode
  if (flags.list) {
    if (!target.owned) {
      console.log(`  ${c.yellow}⚠ These hooks come from a shared folder: ${hooksDir} (${sharedFolderOrigin(target)}).${c.reset}\n`);
    }
    console.log(`  ${c.bold}Available hooks:${c.reset}\n`);
    for (const [name, hook] of Object.entries(HOOKS)) {
      const state = hookState(name, hooksDir);
      const status = state.kind === 'managed'
        ? `${c.green}✅ DocGuard installed${c.reset}`
        : state.kind === 'legacy'
          ? `${c.yellow}⚠ legacy DocGuard hook — upgrade with --force${c.reset}`
          : state.kind === 'foreign'
            ? `${c.yellow}existing non-DocGuard hook${c.reset}`
            : state.kind === 'unreadable'
              ? `${c.red}unreadable hook${c.reset}`
              : `${c.dim}not installed${c.reset}`;
      console.log(`    ${c.cyan}${name}${c.reset}: ${hook.description} [${status}]`);
    }
    console.log(`\n  ${c.dim}Install: docguard init --with hooks --type <name>${c.reset}`);
    console.log(`  ${c.dim}Install all: docguard init --with hooks${c.reset}\n`);
    return;
  }

  // A shared hooks folder runs in other repositories too: installing, forcing
  // or removing there would change every one of them.
  if (!target.owned) refuseSharedFolder(target, hookTypes, flags);

  // Remove mode
  if (flags.remove) {
    let removed = 0;
    for (const name of hookTypes) {
      const state = hookState(name, hooksDir);
      if (state.kind === 'managed') {
        const remaining = removeManagedBlock(state.content);
        const meaningful = remaining.replace(/^#!.*(?:\n|$)/, '').trim();
        if (meaningful) {
          safeWrite(state.path, remaining);
          chmodSync(state.path, 0o755);
          console.log(`  ${c.yellow}🗑️  Removed DocGuard block from ${name}; preserved other hook commands${c.reset}`);
        } else {
          unlinkSync(state.path);
          console.log(`  ${c.yellow}🗑️  Removed: ${name}${c.reset}`);
        }
        removed++;
      } else if (state.kind === 'legacy') {
        unlinkSync(state.path);
        console.log(`  ${c.yellow}🗑️  Removed legacy DocGuard hook: ${name}${c.reset}`);
        removed++;
      } else if (state.kind !== 'missing') {
        console.log(`  ${c.dim}⏭️  ${name}: not a recognized DocGuard hook (skipped)${c.reset}`);
      }
    }
    console.log(`\n  Removed: ${removed}\n`);
    return;
  }

  // Install mode
  ensureHooksDir();
  let installed = 0;
  let skipped = 0;

  for (const name of hookTypes) {
    const hookPath = resolve(hooksDir, name);
    const useAutofix = name === 'pre-commit' && flags.autoFix;
    const rawContent = useAutofix ? PRE_COMMIT_AUTOFIX : HOOKS[name].content;
    const newContent = wrapManaged(rawContent);
    const desc = useAutofix ? 'Apply mechanical fixes (fix --write) then guard' : HOOKS[name].description;

    // A hook manager owns this hook (its dispatcher, or its generated
    // directory where a written file would be regenerated away): never offer
    // --force, never write. A DocGuard-managed block is still refreshed below.
    const current = existsSync(hookPath) ? readFileSync(hookPath, 'utf-8') : '';
    const manager = current.includes(BEGIN_MARKER) ? null : detectHookManager(projectDir, hooksDir, name, current);
    if (manager) {
      const line = MANAGER_COMMANDS[name];
      console.log(`  ${c.yellow}⚠️  ${name}: ${manager.name} manages this hook — DocGuard will not write to its hooks directory${flags.force ? ' (--force ignored)' : ''}.${c.reset}`);
      if (line) console.log(`     ${c.dim}Add this line to${c.reset} ${c.cyan}${manager.target}${c.reset}${c.dim}:${c.reset} ${c.cyan}${line}${c.reset}`);
      else console.log(`     ${c.dim}Add DocGuard's ${name} check to${c.reset} ${c.cyan}${manager.target}${c.reset}`);
      skipped++;
      continue;
    }

    if (existsSync(hookPath)) {
      const existing = readFileSync(hookPath, 'utf-8');

      // v0.16-P3: managed-block path — splice just the DocGuard portion,
      // preserve everything outside it. The user can extend the hook with
      // their own commands above/below the markers without losing them on
      // re-install.
      const spliced = spliceManagedBlock(existing, rawContent);
      if (spliced !== null) {
        safeWrite(hookPath, spliced);
        chmodSync(hookPath, 0o755);
        console.log(`  ${c.green}↻ ${name}${c.reset}: updated DocGuard managed block (preserved user content around it)`);
        installed++;
        continue;
      }

      // No markers found. Two sub-cases:
      //   (a) Legacy DocGuard hook (pre-v0.16, no markers, contains "DocGuard")
      //       → upgrade in place when --force is set
      //   (b) Third-party hook the user wrote themselves
      //       → refuse without --force; warn about clobber risk
      if (!flags.force) {
        if (existing.includes('DocGuard')) {
          console.log(`  ${c.yellow}⚠️  ${name}: legacy DocGuard hook (pre-v0.16) without managed markers. Re-run with --force to upgrade it to the managed-block format.${c.reset}`);
        } else {
          console.log(`  ${c.yellow}⚠️  ${name}: an existing hook is present and has no DocGuard markers. Re-run with --force to overwrite (your hook will be replaced — back it up first!).${c.reset}`);
        }
        skipped++;
        continue;
      }
      // --force path: write fresh managed-block version
    }

    safeWrite(hookPath, newContent);
    chmodSync(hookPath, 0o755);
    console.log(`  ${c.green}✅ ${name}${c.reset}: ${desc}`);
    installed++;
  }

  console.log(`\n${c.bold}  ─────────────────────────────────────${c.reset}`);
  console.log(`  Installed: ${installed}  Skipped: ${skipped}`);

  if (installed > 0) {
    console.log(`\n  ${c.dim}Hooks run automatically on git operations.${c.reset}`);
    console.log(`  ${c.dim}Skip with: git commit --no-verify${c.reset}`);
    console.log(`  ${c.dim}Remove with: docguard init --with hooks --remove${c.reset}`);
  }

  console.log('');
}

// ── Claude Code agent nudge ─────────────────────────────────────────────────
//
// `docguard hooks --claude` registers a PostToolUse hook in the PROJECT's
// .claude/settings.json. After the agent edits a canonical doc (or a code
// file the docs reference), the hook nudges it toward the right DocGuard
// command — the graphify "query-first hook" distribution pattern, pointed at
// doc integrity instead of graph queries.
//
// Trust rules:
//   - Explicit opt-in only (never installed by ensureSkills/init).
//   - Merge-safe: parses the existing settings.json and adds/removes ONLY the
//     entry whose command contains the NUDGE_HOOK_COMMAND marker. A file that
//     doesn't parse is never touched.
//   - The runtime (`docguard nudge-hook`) is throttled and can never break an
//     agent session: any internal error exits 0 with no output.

const NUDGE_HOOK_COMMAND = 'docguard nudge-hook';
const NUDGE_THROTTLE_MS = 30 * 60 * 1000; // one nudge per file per 30 min
const NUDGE_STATE_PATH = '.docguard/nudge-state.json';
// One language list for every scanner (specs/107-language-registry): every programming language.
const NUDGE_CODE_EXT = codePathPattern([], { flags: '' });
// docguard.agent-instruction-role#FR-002: the role owns the root-level list.
const NUDGE_AGENT_FILES = ROOT_AGENT_FILES;

function isOurNudgeGroup(group) {
  return Array.isArray(group?.hooks) &&
    group.hooks.some(h => typeof h?.command === 'string' && h.command.includes(NUDGE_HOOK_COMMAND));
}

export function installClaudeNudge(projectDir, { remove = false } = {}) {
  const settingsDir = resolve(projectDir, '.claude');
  const settingsPath = resolve(settingsDir, 'settings.json');

  let settings = {};
  if (existsSync(settingsPath)) {
    try {
      settings = JSON.parse(readFileSync(settingsPath, 'utf-8'));
    } catch {
      console.log(`  ${c.red}❌ .claude/settings.json exists but is not valid JSON — refusing to touch it.${c.reset}`);
      console.log(`  ${c.dim}Fix the file, then re-run docguard hooks --claude.${c.reset}\n`);
      process.exitCode = 1;
      return;
    }
  }

  const groups = Array.isArray(settings.hooks?.PostToolUse) ? settings.hooks.PostToolUse : [];
  const present = groups.some(isOurNudgeGroup);

  if (remove) {
    if (!present) {
      console.log(`  ${c.dim}⏭️  No DocGuard nudge hook found in .claude/settings.json — nothing to remove.${c.reset}\n`);
      return;
    }
    settings.hooks.PostToolUse = groups.filter(g => !isOurNudgeGroup(g));
    if (settings.hooks.PostToolUse.length === 0) delete settings.hooks.PostToolUse;
    if (Object.keys(settings.hooks).length === 0) delete settings.hooks;
    safeWrite(settingsPath, JSON.stringify(settings, null, 2) + '\n');
    console.log(`  ${c.yellow}🗑️  Removed the DocGuard nudge hook from .claude/settings.json${c.reset} ${c.dim}(everything else preserved)${c.reset}\n`);
    return;
  }

  if (present) {
    console.log(`  ${c.green}✅ DocGuard nudge hook already installed${c.reset} ${c.dim}(.claude/settings.json — idempotent)${c.reset}\n`);
    return;
  }

  if (!settings.hooks) settings.hooks = {};
  if (!Array.isArray(settings.hooks.PostToolUse)) settings.hooks.PostToolUse = [];
  settings.hooks.PostToolUse.push({
    matcher: 'Edit|Write|MultiEdit',
    hooks: [{ type: 'command', command: NUDGE_HOOK_COMMAND }],
  });

  if (!existsSync(settingsDir)) mkdirSync(settingsDir, { recursive: true });
  safeWrite(settingsPath, JSON.stringify(settings, null, 2) + '\n');
  console.log(`  ${c.green}✅ Installed the DocGuard nudge hook${c.reset} → .claude/settings.json (PostToolUse)`);
  console.log(`  ${c.dim}After an agent edits a canonical doc (or code the docs reference), it is${c.reset}`);
  console.log(`  ${c.dim}nudged toward docguard guard --changed-only / docguard impact.${c.reset}`);
  console.log(`  ${c.dim}Throttled: one nudge per file per 30 minutes. Remove: docguard hooks --claude --remove${c.reset}\n`);
}

/**
 * Runtime for the PostToolUse hook (`docguard nudge-hook`). Reads the Claude
 * Code hook payload from stdin, classifies the edited file, and emits a
 * `{"decision":"block","reason":…}` nudge on stdout when — and only when —
 * DocGuard has something specific to say. stdout is the machine channel:
 * nothing else may be printed. Errors NEVER propagate (exit 0, silent) — a
 * broken nudge must not degrade the agent session.
 */
export function runNudgeHook(projectDir) {
  try {
    const payload = JSON.parse(readFileSync(0, 'utf-8'));
    const toolInput = payload.tool_input || payload.toolInput || {};
    const filePath = toolInput.file_path || toolInput.filePath;
    if (!filePath) return;

    const rel = relative(projectDir, resolve(projectDir, filePath)).replace(/\\/g, '/');
    if (!rel || rel.startsWith('..')) return;

    let reason = null;
    const base = basename(rel);
    const isCanonicalDoc =
      (rel.startsWith('docs-canonical/') && rel.endsWith('.md')) ||
      NUDGE_AGENT_FILES.includes(rel);

    if (isCanonicalDoc) {
      reason = `DocGuard: you edited ${rel} — a canonical/agent doc that gates this repo. ` +
        `Before finishing, run \`docguard guard --changed-only\` to confirm links, anchors, and count claims still hold.`;
    } else if (NUDGE_CODE_EXT.test(rel)) {
      const referencingDocs = docsReferencingFile(projectDir, base);
      if (referencingDocs.length > 0) {
        reason = `DocGuard: ${referencingDocs.slice(0, 3).join(', ')} reference${referencingDocs.length === 1 ? 's' : ''} ` +
          `\`${base}\` — after your edits, run \`docguard impact\` to see which doc sections to re-read or update.`;
      }
    }
    if (!reason) return;

    // Throttle per file — iterative edits must not spam the agent.
    const statePath = resolve(projectDir, NUDGE_STATE_PATH);
    let state = {};
    try { state = JSON.parse(readFileSync(statePath, 'utf-8')); } catch { /* first run */ }
    const now = Date.now();
    if (state[rel] && now - state[rel] < NUDGE_THROTTLE_MS) return;
    state[rel] = now;
    try {
      ensureStateDir(projectDir);
      mkdirSync(resolve(projectDir, '.docguard'), { recursive: true });
      safeWrite(statePath, JSON.stringify(state, null, 2) + '\n');
    } catch { /* state is best-effort; still nudge */ }

    process.stdout.write(JSON.stringify({ decision: 'block', reason }) + '\n');
  } catch {
    // Silent by contract.
  }
}

/**
 * Which canonical/agent docs name this basename as a whole file name? A doc
 * naming `hub.mjs` does not name `b.mjs`.
 * @implements docguard.whole-token-sibling-matchers#FR-001
 */
function docsReferencingFile(projectDir, base) {
  const docs = [];
  const check = (name, full) => {
    try {
      if (namesToken(readFileSync(full, 'utf-8'), base)) docs.push(name);
    } catch { /* unreadable */ }
  };
  // Recursive — a nested doc mentioning the edited file must still trigger
  // the post-commit nudge. `name` stays the bare basename to match this
  // function's pre-existing flat-tree display (the nudge message lists
  // "ARCHITECTURE.md, SECURITY.md", not full nested paths).
  for (const doc of listCanonicalDocs(projectDir)) check(basename(doc.rel), doc.abs);
  for (const a of NUDGE_AGENT_FILES) {
    const p = resolve(projectDir, a);
    if (existsSync(p)) check(a, p);
  }
  return docs;
}
