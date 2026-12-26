/**
 * Shared Git Utilities — single source of truth for `git log` plumbing
 * across DocGuard. All file-scoped queries use `--follow` so renames are
 * preserved in commit history (L-3 / S-4).
 *
 * Why this matters: before --follow, renaming a service file would reset
 * its "last commit date", which then reset the Freshness validator's
 * "X commits since last doc update" counter — silently hiding drift.
 *
 * Zero NPM dependencies. Pure Node.js built-ins.
 * @implements docguard.adoption-workflow-integrity#FR-004
 */

import { CODE_EXTENSIONS } from './shared-languages.mjs';
import { cachedInRun, currentRunContext } from './run-context.mjs';
import { execFileSync, execSync, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { recordGap } from './observations.mjs';

// Resource exhaustion on a loaded machine; one retry absorbs it
// (docguard.verdict-contract#FR-009). Every other failure is not retried.
const TRANSIENT_SPAWN = new Set(['EAGAIN', 'EMFILE', 'ENFILE', 'ETIMEDOUT']);

function failureCause(r) {
  if (r.error) return r.error.code || r.error.message || 'spawn failed';
  if (r.signal) return `killed by ${r.signal}`;
  const first = String(r.stderr || '').split('\n').find(l => l.trim());
  return `exit ${r.status}${first ? `: ${first.trim()}` : ''}`;
}

/**
 * Record that a git call failed while git is otherwise readable. A missing or
 * unreadable git is reported once per validator as missing-prerequisite
 * (docguard.unreadable-git-metadata#FR-001), so it is not a gap per call.
 * @implements docguard.verdict-contract#FR-004
 */
function noteGitFailure(dir, operation, r, scope) {
  if (gitMetadataStatus(dir).status !== 'ok') return;
  recordGap({ operation, cause: failureCause(r), scope: scope || { count: 1 } });
}

/**
 * spawnSync for git with the verdict contract's failure handling: one retry
 * on a transient spawn error, then a recorded gap on a spawn error, a signal,
 * or an exit status outside `answers` (the codes git documents as answers for
 * this subcommand; `null` means only spawn-level failures count).
 * @implements docguard.verdict-contract#FR-004
 * @implements docguard.verdict-contract#FR-009
 */
export function runGit(dir, args, options = {}) {
  const { spawn = spawnSync, operation = `git ${args[0]}`, answers = null, scope, ...spawnOptions } = options;
  const opts = { cwd: dir, encoding: 'utf-8', ...spawnOptions };
  let r = spawn('git', args, opts);
  if (r.error && TRANSIENT_SPAWN.has(r.error.code)) r = spawn('git', args, opts);
  if (r.error || r.signal || (answers && !answers.includes(r.status))) noteGitFailure(dir, operation, r, scope);
  return r;
}

/** execFileSync for git with one retry on a transient spawn error. */
function execGit(dir, args, options) {
  try {
    return execFileSync('git', args, { cwd: dir, ...options });
  } catch (err) {
    if (!TRANSIENT_SPAWN.has(err?.code)) throw err;
    return execFileSync('git', args, { cwd: dir, ...options });
  }
}

/**
 * In a helper's catch: a spawn error or signal is a gap; an exit status is a
 * gap only when the helper's subcommand documents its answers (`answers`).
 */
function noteExecFailure(dir, operation, err, { answers = null, scope } = {}) {
  const spawnLevel = typeof err?.code === 'string' || Boolean(err?.signal);
  if (spawnLevel || (answers && !answers.includes(err?.status))) {
    noteGitFailure(dir, operation, { error: typeof err?.code === 'string' ? err : null, signal: err?.signal, status: err?.status, stderr: err?.stderr }, scope);
  }
}

/**
 * Three git states (docguard.unreadable-git-metadata#FR-001):
 *   ok         — git commands work here.
 *   absent     — no `.git` in this directory or any ancestor: a project
 *                without version control, where history checks do not apply.
 *   unreadable — a `.git` exists (or git is missing) but git fails. Agent
 *                sandboxes produce this: they mount the worktree and hide the
 *                gitdir its `.git` file points at. History checks could not
 *                run, which must never read as "nothing to check".
 *
 * @implements docguard.unreadable-git-metadata#FR-001
 * @implements docguard.unreadable-git-metadata#FR-004
 * @returns {{ status: 'ok'|'absent'|'unreadable', reason: string|null }}
 */
export function gitMetadataStatus(dir) {
  return cachedInRun('git', `gitMetadataStatus:${resolve(dir)}`, () => {
    try {
      execFileSync('git', ['rev-parse', '--is-inside-work-tree'], {
        cwd: dir, encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'],
      });
      return { status: 'ok', reason: null };
    } catch (err) {
      if (err?.code === 'ENOENT') return { status: 'unreadable', reason: 'git is not installed' };
      let cur = resolve(dir);
      for (;;) {
        if (existsSync(resolve(cur, '.git'))) {
          const first = String(err?.stderr || err?.message || '').split('\n').find(l => l.trim()) || 'git failed';
          return { status: 'unreadable', reason: first.trim() };
        }
        const parent = dirname(cur);
        if (parent === cur) return { status: 'absent', reason: null };
        cur = parent;
      }
    }
  }, dir);
}

/** The applicability a history-based validator reports when git is unreadable. */
export function unreadableGitApplicability(state) {
  return {
    status: 'missing-prerequisite',
    reason: `Git metadata is present but unreadable (${state.reason}); history-based checks did not run. `
      + 'In an agent sandbox, expose the repository\'s git directory (ai-jail: --worktree; other sandboxes: mount the gitdir named in .git).',
  };
}

/**
 * Whether `dir` is a shallow clone, such as the one `actions/checkout` makes by default (one commit). A
 * shallow checkout cannot show the history the history checks read. When git is unavailable or the command
 * fails the answer is false: today's behavior, and the failure is recorded as a gap by runGit.
 * @implements docguard.strict-by-default#FR-007
 */
export function isShallowRepository(dir) {
  return cachedInRun('git', `isShallowRepository:${resolve(dir)}`, () => {
    const r = runGit(dir, ['rev-parse', '--is-shallow-repository'], { operation: 'git rev-parse --is-shallow-repository', stdio: ['ignore', 'pipe', 'ignore'] });
    return r.status === 0 && !r.error && String(r.stdout).trim() === 'true';
  }, dir);
}

/**
 * True if the directory is inside a git work tree. Cached per-run.
 */
export function isGitRepo(dir) {
  return cachedInRun('git', `isGitRepo:${resolve(dir)}`, () => {
    try {
      execSync('git rev-parse --is-inside-work-tree', {
        cwd: dir, encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'],
      });
      return true;
    } catch {
      return false;
    }
  }, dir);
}

/**
 * Get the ISO date string of the most recent commit that touched the file,
 * following renames. Returns null if the file isn't tracked, the dir isn't
 * a git repo, or git is unavailable.
 *
 * `--follow` requires a single path arg (not a glob), which is the case for
 * every caller — we pass a literal file path.
 */
export function getLastCommitDate(dir, filePath) {
  try {
    const result = execGit(dir,
      ['log', '--follow', '-1', '--format=%aI', '--', filePath],
      { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] }
    ).trim();
    return result ? new Date(result) : null;
  } catch (err) {
    noteExecFailure(dir, 'git log (last commit date)', err);
    return null;
  }
}

/**
 * Get all commits that touched the file (following renames), in reverse-
 * chronological order. Each entry is { hash, isoDate, subject }.
 *
 * `limit` caps the number returned (default 100) so we don't blow up on
 * long-lived files in deep histories.
 */
export function getFileHistory(dir, filePath, limit = 100) {
  try {
    const raw = execGit(dir,
      ['log', '--follow', `-${limit}`, '--format=%H%x00%aI%x00%s', '--', filePath],
      { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] }
    ).trim();
    if (!raw) return [];
    // Fields are NUL-delimited (the %x00 in the format above) precisely so
    // commit subjects — which contain spaces — survive intact. The delimiter
    // is written as the \x00 escape, NOT a literal NUL byte in the source
    // (that was an invisible footgun: editors and tooling silently strip it).
    return raw.split('\n').map(line => {
      const [hash, isoDate, subject] = line.split('\x00');
      return { hash, isoDate, subject: subject || '' };
    });
  } catch (err) {
    noteExecFailure(dir, 'git log (file history)', err);
    return [];
  }
}

/**
 * Get all file paths the given file has had over its history (most recent
 * name first). Useful for diff scanners that need to match the file against
 * historical commits — without this, a rename completely hides earlier work.
 *
 * Returns [currentPath] when there's no rename history (or git unavailable).
 */
export function getRenameHistory(dir, filePath) {
  try {
    const raw = execGit(dir,
      ['log', '--follow', '-z', '--name-only', '--format=', '--', filePath],
      { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] }
    );
    if (!raw) return [filePath];
    const seen = new Set();
    const paths = [];
    for (const token of raw.split('\0')) {
      const p = token.trim();
      if (p && !seen.has(p)) {
        seen.add(p);
        paths.push(p);
      }
    }
    return paths.length > 0 ? paths : [filePath];
  } catch (err) {
    noteExecFailure(dir, 'git log (rename history)', err);
    return [filePath];
  }
}

/**
 * Count commits that touched any of the given path patterns since `date`.
 * Used by Freshness's "X commits since last doc update".
 *
 * `pathPatterns` can be globs (`*.ts`) — these are passed through to git
 * unchanged. `--follow` is NOT applied here because git doesn't support it
 * with multiple/glob path args.
 */
export function countCommitsSince(dir, date, pathPatterns = ['*.js', '*.mjs', '*.ts', '*.tsx', '*.py', '*.java', '*.go', '*.rs', '*.kt', '*.rb']) {
  try {
    const args = ['log', `--since=${date.toISOString()}`, '--oneline', '--diff-filter=M', '--'].concat(pathPatterns);
    const result = execGit(dir, args, {
      encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'],
    });
    return (result.match(/\n/g) || []).length;
  } catch (err) {
    noteExecFailure(dir, 'git log (commit count)', err);
    return 0;
  }
}

/**
 * Return the list of files changed since the given ref (default HEAD~1).
 * Used by `--changed-only` mode and `sync --since`.
 *
 * Returns an array of paths relative to `dir`. Empty array on error or
 * when the ref doesn't exist.
 */
export function changedFilesSince(dir, ref = 'HEAD~1') {
  try {
    const raw = execGit(dir,
      ['diff', '-z', '--name-only', '--diff-filter=ACMR', ref, 'HEAD'],
      { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] }
    );
    if (!raw) return [];
    return raw.split('\0').filter(Boolean);
  } catch (err) {
    noteExecFailure(dir, 'git diff --name-only', err);
    return [];
  }
}

/**
 * Staged and unstaged working-tree changes (added, copied, modified, renamed, untracked)
 * as POSIX paths relative to `dir`. Used by `--changed-only` when no explicit `--since`
 * ref is passed so pre-commit hooks inspect the changes about to be committed.
 */
export function workingTreeChangedFiles(dir) {
  try {
    const raw = execGit(dir,
      ['status', '--porcelain', '-z', '--untracked-files=all'],
      { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] }
    );
    if (!raw) return [];
    const tokens = raw.split('\0');
    const paths = [];
    for (let i = 0; i < tokens.length; i++) {
      const entry = tokens[i];
      if (!entry) continue;
      const xy = entry.slice(0, 2);
      const p = entry.slice(3);
      if (xy.includes('R') || xy.includes('C')) i++; // skip old path token
      if (xy.includes('D') && !xy.includes('A') && !xy.includes('M') && !xy.includes('?')) continue;
      if (p) paths.push(p);
    }
    return paths;
  } catch (err) {
    noteExecFailure(dir, 'git status --porcelain', err);
    return [];
  }
}

/**
 * Does any tracked file differ from HEAD, staged or not? This is the state of
 * a repository inside a pre-commit hook. An untracked file alone does not
 * count: a build artifact in CI is not a commit in progress. False without a
 * HEAD to compare with.
 * @implements docguard.pending-change-and-backup-fixes#FR-004
 */
export function hasPendingTrackedChanges(dir) {
  const r = runGit(dir, ['diff', '--no-ext-diff', '--name-only', '-z', 'HEAD'], { maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 && r.stdout.length > 0;
}

/**
 * A changed file's content on disk, or null when it is not a readable regular
 * file. `path` is relative to the repository root, as `git diff` prints it, so
 * it resolves from there and not from a project in a subdirectory.
 */
export function workingTreeContent(dir, path) {
  try {
    const top = runGit(dir, ['rev-parse', '--show-toplevel']);
    if (top.status !== 0) return null;
    const full = resolve(top.stdout.trim(), path);
    return lstatSync(full).isFile() ? readFileSync(full, 'utf-8') : null;
  } catch {
    return null;
  }
}

/**
 * The bytes HEAD holds for the file at `filePath`, or null when HEAD has no
 * such path or the file is outside a usable repository.
 */
export function committedBytes(filePath) {
  try {
    return execGit(dirname(filePath), ['show', `HEAD:./${basename(filePath)}`],
      { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  } catch {
    return null;
  }
}

/**
 * The project's tracked files, minus those deleted from the working tree, as
 * POSIX paths relative to `dir`. Tracked only, so guard gives the same answer
 * on a laptop with untracked files as in CI. Without usable git, returns null;
 * the caller walks the tree and reports its check as partial
 * (docguard.path-scoped-rules edge cases).
 *
 * @returns {string[]|null}
 */
export function listTrackedFiles(dir) {
  const ctx = currentRunContext(dir);
  const cacheKey = `listTrackedFiles:${resolve(dir)}`;
  if (ctx && ctx.git.has(cacheKey)) return ctx.git.get(cacheKey);
  const run = args => execGit(dir, args, {
    encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024,
  }).split('\0').filter(Boolean);
  try {
    const deleted = new Set(run(['ls-files', '-z', '--deleted']));
    const files = run(['ls-files', '-z', '--cached']);
    const result = Object.freeze([...new Set(files)].filter(f => !deleted.has(f)).sort());
    if (ctx) ctx.git.set(cacheKey, result);
    return result;
  } catch (err) {
    // ls-files answers only with 0; anything else is a failure to observe.
    noteExecFailure(dir, 'git ls-files', err, { answers: [0] });
    return null;
  }
}

/**
 * Which of `paths` the repository's ignore rules exclude, whether or not the
 * file exists here: a pointer to a machine-local file (a gitignored note)
 * must read the same on a laptop that has it and in CI that does not.
 * A path git refuses to evaluate (one that runs through a symlink) is
 * `unknown`. Returns null when git is unusable.
 *
 * @param {string[]} paths project-relative POSIX paths
 * @returns {{ ignored: Set<string>, unknown: Set<string> }|null}
 */
export function gitIgnoredPaths(dir, paths) {
  // Exit statuses other than 0 and 1 fall back to one path at a time below,
  // so only a spawn-level failure (the null answer) is a gap here.
  const check = list => runGit(dir, ['check-ignore', '--no-index', '-z', '--stdin'], {
    operation: 'git check-ignore', scope: { count: list.length },
    input: `${list.join('\0')}\0`, maxBuffer: 16 * 1024 * 1024,
  });
  const out = { ignored: new Set(), unknown: new Set() };
  if (paths.length === 0) return out;
  try {
    const r = check(paths);
    if (r.error) return null;
    // 0: some ignored, 1: none ignored. Anything else fails the whole batch.
    if (r.status === 0 || r.status === 1) {
      for (const p of r.stdout.split('\0').filter(Boolean)) out.ignored.add(p);
      return out;
    }
    for (const path of paths) {
      const one = check([path]);
      if (one.status === 0) out.ignored.add(path);
      else if (one.status !== 1) out.unknown.add(path);
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Return the raw unified-diff TEXT between `ref` and HEAD, restricted to code
 * files (docs are excluded — a doc changing is not a code change that could
 * make OTHER docs stale). Consumed by shared-diff.parseUnifiedDiff.
 *
 * `-U0`? No — we want a few lines of context so the parser can group activities
 * and callers can see surrounding tokens; default 3 is fine. Returns '' on
 * error / no diff. Caps output at ~5MB so a giant refactor can't OOM the CLI.
 */
export function getDiffText(dir, ref = 'HEAD~1', pathspec = null) {
  try {
    const args = ['diff', '--no-color', '--no-ext-diff', ref, 'HEAD'];
    if (pathspec && pathspec.length) args.push('--', ...pathspec);
    const raw = execGit(dir, args, {
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'ignore'],
      maxBuffer: 1024 * 1024 * 5,
    });
    return raw || '';
  } catch (err) {
    noteExecFailure(dir, 'git diff', err);
    return '';
  }
}

/**
 * Working-tree diff (staged + unstaged against HEAD). Returns '' if HEAD does
 * not exist yet or git diff fails.
 */
export function getWorkingTreeDiffText(dir, pathspec = null) {
  try {
    // Fixed prefixes: diff.noprefix and diff.mnemonicPrefix would change the paths the diff parser reads.
    const args = ['diff', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/', 'HEAD'];
    if (pathspec && pathspec.length) args.push('--', ...pathspec);
    const raw = execGit(dir, args, {
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'ignore'],
      maxBuffer: 1024 * 1024 * 5,
    });
    return raw || '';
  } catch (err) {
    noteExecFailure(dir, 'git diff HEAD', err);
    return '';
  }
}

const DEFAULT_DIFF_LIMITS = Object.freeze({
  maxPatchBytes: 5 * 1024 * 1024,
  maxInventoryBytes: 5 * 1024 * 1024,
  maxChangedFiles: 5_000,
  timeoutMs: 30_000,
  // Batched reading (readPatchBatches): paths per Git call, and the bounds on
  // the whole range so a long one cannot run unbounded.
  maxBatchPaths: 200,
  maxRangePatchBytes: 64 * 1024 * 1024,
  rangeTimeoutMs: 120_000,
});

function diffFailure(error) {
  if (error?.code === 'ENOBUFS' || /maxBuffer/i.test(error?.message || '')) return 'too-large';
  if (error?.code === 'ETIMEDOUT' || error?.signal === 'SIGTERM') return 'timeout';
  return 'error';
}

function parseNameStatus(raw) {
  const tokens = raw.toString('utf8').split('\0');
  if (tokens.at(-1) === '') tokens.pop();
  const files = [];
  for (let i = 0; i < tokens.length;) {
    const status = tokens[i++];
    if (!status) continue;
    if (/^[RC]/.test(status)) {
      const oldPath = tokens[i++];
      const newPath = tokens[i++];
      if (oldPath && newPath) files.push({ status, oldPath, newPath });
    } else {
      const path = tokens[i++];
      if (path) files.push({ status, oldPath: status.startsWith('D') ? path : null, newPath: status.startsWith('D') ? null : path });
    }
  }
  return files;
}

/**
 * Read a reconciliation diff without converting overflow, timeout, or Git
 * failure into an empty successful range. The path inventory is independent
 * from patch text so binary files, deletes, and renames remain visible.
 */
export function getDiffSnapshot(dir, ref = 'HEAD~1', options = {}) {
  const limits = { ...DEFAULT_DIFF_LIMITS, ...options };
  const base = {
    status: 'error', ref, commitCount: null, changedFiles: [], patch: '',
    patchBytes: 0, limits, reason: null,
  };
  let inventory;
  try {
    inventory = execFileSync('git', [
      'diff', '--name-status', '-z', '--no-color', '--no-ext-diff', '--no-textconv', ref, 'HEAD',
    ], {
      cwd: dir, encoding: 'buffer', stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: limits.maxInventoryBytes, timeout: limits.timeoutMs,
    });
  } catch (error) {
    const status = diffFailure(error);
    return { ...base, status, reason: status === 'too-large'
      ? 'Changed-file inventory exceeded its byte budget.'
      : status === 'timeout' ? 'Changed-file inventory timed out.' : 'Changed-file inventory could not be read.' };
  }
  const changedFiles = parseNameStatus(inventory);
  if (changedFiles.length > limits.maxChangedFiles) {
    return { ...base, status: 'too-large', changedFiles: changedFiles.slice(0, limits.maxChangedFiles),
      reason: `Changed-file inventory exceeded the ${limits.maxChangedFiles}-path budget.` };
  }
  let commitCount;
  try {
    commitCount = Number(execFileSync('git', ['rev-list', '--count', `${ref}..HEAD`], {
      cwd: dir, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], timeout: limits.timeoutMs,
    }).trim());
    if (!Number.isSafeInteger(commitCount) || commitCount < 0) throw new Error('invalid commit count');
  } catch (error) {
    const status = diffFailure(error);
    return { ...base, status, changedFiles, reason: status === 'timeout'
      ? 'Commit-range inspection timed out.' : 'Commit range could not be inspected.' };
  }
  let patch;
  try {
    patch = execFileSync('git', [
      'diff', '--no-color', '--no-ext-diff', '--no-textconv', ref, 'HEAD',
    ], {
      cwd: dir, encoding: 'buffer', stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: limits.maxPatchBytes, timeout: limits.timeoutMs,
    });
  } catch (error) {
    const status = diffFailure(error);
    return { ...base, status, commitCount, changedFiles, reason: status === 'too-large'
      ? 'Patch exceeded its byte budget; use a newer --since revision.'
      : status === 'timeout' ? 'Patch generation timed out; use a newer --since revision.' : 'Patch could not be read.' };
  }
  return {
    ...base,
    status: 'ok',
    commitCount,
    changedFiles,
    patch: patch.toString('utf8'),
    patchBytes: patch.length,
  };
}

/**
 * Read a range's patch in batches of changed paths, for a range whose single
 * read exceeded the per-call budget or timed out. Every Git call keeps the
 * per-call byte budget and timeout; `visit` receives each batch's patch and
 * the caller keeps only what it derives, so memory stays bounded by one batch.
 * A rename's two paths share a batch so Git still pairs them, and
 * `--literal-pathspecs` keeps every path a path. A batch that overflows is
 * halved; a single path that overflows on its own, the range total, the range
 * time or a Git failure ends the read with a status other than `ok`.
 * @implements docguard.completion-revision-anchoring#FR-008
 */
export function readPatchBatches(dir, ref, files, visit, options = {}) {
  const limits = { ...DEFAULT_DIFF_LIMITS, ...options };
  const units = files.map(file => [...new Set([file.oldPath, file.newPath].filter(Boolean))]).filter(unit => unit.length);
  const queue = [];
  for (let i = 0; i < units.length; i += limits.maxBatchPaths) queue.push(units.slice(i, i + limits.maxBatchPaths));
  const started = Date.now();
  let batches = 0;
  let patchBytes = 0;
  const stop = (status, reason) => ({ status, batches, patchBytes, reason });
  while (queue.length) {
    if (Date.now() - started > limits.rangeTimeoutMs) {
      return stop('timeout', `Range patch exceeded its ${limits.rangeTimeoutMs} ms total budget; use a newer --since revision.`);
    }
    const batch = queue.shift();
    let patch;
    try {
      patch = execFileSync('git', [
        '--literal-pathspecs', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', ref, 'HEAD', '--', ...batch.flat(),
      ], {
        cwd: dir, encoding: 'buffer', stdio: ['pipe', 'pipe', 'pipe'],
        maxBuffer: limits.maxPatchBytes, timeout: limits.timeoutMs,
      });
    } catch (error) {
      const status = diffFailure(error);
      if (status === 'error') return stop(status, 'Patch could not be read.');
      if (batch.length > 1) {
        const half = Math.ceil(batch.length / 2);
        queue.unshift(batch.slice(0, half), batch.slice(half));
        continue;
      }
      const path = batch[0].at(-1);
      return stop(status, status === 'too-large'
        ? `Patch for ${path} exceeds the ${limits.maxPatchBytes}-byte per-call budget; use a newer --since revision.`
        : `Patch for ${path} timed out; use a newer --since revision.`);
    }
    batches += 1;
    patchBytes += patch.length;
    if (patchBytes > limits.maxRangePatchBytes) {
      return stop('too-large', `Range patch exceeds its ${limits.maxRangePatchBytes}-byte total budget; use a newer --since revision.`);
    }
    visit(patch.toString('utf8'));
  }
  return stop('ok', null);
}

/**
 * Read a file's contents AS OF a given revision (e.g. the commit where a doc
 * was last touched), following the `<rev>:<path>` git addressing. Returns null
 * when the path didn't exist at that rev, the rev is unknown, or git is
 * unavailable — callers treat null as "no prior snapshot to compare".
 *
 * This is the backbone of the two-revision reference-existence check: read the
 * source at the doc's last-updated commit vs HEAD and diff symbol presence.
 */
export function fileContentAtRev(dir, rev, filePath) {
  try {
    const raw = execGit(dir,
      ['show', `${rev}:${filePath}`],
      { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'ignore'], maxBuffer: 1024 * 1024 * 10 }
    );
    return raw;
  } catch (err) {
    // A path absent at that revision exits 128: an answer, not a gap.
    noteExecFailure(dir, 'git show', err);
    return null;
  }
}

// Default source globs for symbol-existence grep (any-language): every code extension the one language registry
// lists, so a symbol defined in a `.hpp`, `.mm` or `.kts` file is found.
// @implements docguard.field-report-740-741#FR-008
export const CODE_GLOBS = Object.freeze([...CODE_EXTENSIONS].sort().map(ext => `*${ext}`));

/**
 * True if `symbol` appears as a whole word in the source tree AS OF `rev`.
 * Uses `git grep -w -F` (fixed string, word boundary) at the given revision —
 * exactly the "whole-word, case-sensitive, exact string match" the two-revision
 * outdated-reference method specifies (arXiv 2212.01479). Restricted to code
 * globs so a symbol still named in prose/docs doesn't count as "present".
 *
 * Tri-state (docguard.verdict-contract#FR-006): true on exit 0 (a match),
 * false on exit 1 (no match) or 128 (a revision this clone does not have, as
 * in a shallow checkout: nothing to compare, as before), and null when git
 * failed to answer, which is recorded as a gap. The caller pairs two calls
 * (doc's last-update rev vs HEAD) to detect present→gone, and must not read
 * null as absent.
 * `accept` (optional, `(path) => boolean`) narrows a match to the files the caller counts.
 * @returns {boolean|null}
 */
export function symbolExistsAtRev(dir, symbol, rev, pathspecs = CODE_GLOBS, accept = null) {
  // Without a path filter only the answer matters (`-q`). With one, the files that match are listed and the
  // symbol counts as present when at least one of them is accepted: a copy of the project (a fixture, a
  // template) must not stand in for the code the document names (specs/100-file-kinds D2).
  const r = runGit(dir, ['grep', accept ? '-lz' : '-q', '-w', '-F', '-e', symbol, rev, '--', ...pathspecs], {
    operation: 'git grep', answers: [0, 1, 128], stdio: ['pipe', accept ? 'pipe' : 'ignore', 'pipe'],
  });
  if (r.error || r.signal) return null;
  if (r.status === 1 || r.status === 128) return false;
  if (r.status !== 0) return null;
  if (!accept) return true;
  const prefix = `${rev}:`;
  return String(r.stdout || '').split('\0').filter(Boolean)
    .some(line => accept((line.startsWith(prefix) ? line.slice(prefix.length) : line).replace(/\\/g, '/')));
}

/**
 * Resolve the commit hash that last touched `filePath` (following renames), or
 * null. Used to anchor "the revision when this doc was last updated" for the
 * two-revision check without re-parsing getFileHistory at every call site.
 */
export function lastCommitHash(dir, filePath) {
  try {
    const raw = execGit(dir,
      ['log', '--follow', '-1', '--format=%H', '--', filePath],
      { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'ignore'] }
    ).trim();
    return raw || null;
  } catch (err) {
    noteExecFailure(dir, 'git log (last commit)', err);
    return null;
  }
}

/**
 * `git status` pathspec that keeps the whole repository in scope but leaves out
 * this project's own `.docguard/` state (plan cache, history, context pack…).
 * Relative to the git working directory, so callers run git in the project
 * directory. It also covers state an earlier version let a project commit,
 * which an ignore file cannot untrack.
 * @implements docguard.read-only-commands#FR-006
 */
export const OWN_STATE_PATHSPEC = Object.freeze(['--', ':/', ':(exclude).docguard']);

/**
 * Resolve HEAD identity for evidence reports: { commit, branch, dirty }.
 * `branch` is null on a detached HEAD (common in CI checkouts); `dirty` is
 * true when tracked files outside `.docguard/` have uncommitted changes — evidence consumers need
 * to know the report may not describe a reproducible tree. Returns null when
 * the dir isn't a git repo or git is unavailable.
 */
export function getHeadInfo(dir) {
  try {
    const run = (args) => execFileSync('git', args, {
      cwd: dir, encoding: 'utf-8', stdio: ['pipe', 'pipe', 'ignore'],
    }).trim();
    const commit = run(['rev-parse', 'HEAD']);
    if (!commit) return null;
    const branchRaw = run(['rev-parse', '--abbrev-ref', 'HEAD']);
    const branch = branchRaw === 'HEAD' ? null : branchRaw;
    const dirty = run(['status', '--porcelain', '--untracked-files=no', ...OWN_STATE_PATHSPEC]) !== '';
    return { commit, branch, dirty };
  } catch {
    return null;
  }
}

/**
 * Resolve the absolute path to this repo's git hooks directory.
 *
 * Critically, this does NOT assume `<projectDir>/.git/hooks`: in a linked
 * worktree `.git` is a *file* (a `gitdir:` pointer), so that path doesn't
 * exist and `mkdir` of it fails with ENOTDIR. `git rev-parse --git-path hooks`
 * returns the correct location for the current worktree, and also honors a
 * custom `core.hooksPath`. Returns null when git is unavailable or the dir
 * isn't a repo — callers should treat that as "not a git repo".
 */
export function getHooksDir(dir) {
  try {
    const out = execFileSync(
      'git',
      ['rev-parse', '--git-path', 'hooks'],
      { cwd: dir, encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] }
    ).trim();
    // --git-path returns a path relative to `dir` (cwd) or an absolute path;
    // resolve() handles both.
    //
    // Guard `/dev/null`: when `core.hooksPath` is set to /dev/null (a common
    // "disable all hooks" convention — and what Jules's sandbox VM does),
    // git returns the literal `/dev/null`. resolve()-ing it and then writing
    // `<hooksDir>/pre-commit` gives `ENOTDIR: /dev/null/pre-commit`. Treat it
    // as "no usable hooks dir" and fall through to the `.git/hooks` check so
    // hook install/list still works in that environment. (bug-200)
    if (out && out !== '/dev/null') return resolve(dir, out);
  } catch {
    // git unavailable or not a repo — fall through to the literal-path check.
  }
  // Fallback: a real `.git/` DIRECTORY (normal clone) → `.git/hooks`. We
  // require it to be a directory so we don't recreate the worktree bug, where
  // `.git` is a file pointer and `.git/hooks` is invalid. Returns null when
  // there's no `.git` at all, which callers treat as "not a git repo".
  const dotGit = resolve(dir, '.git');
  try {
    if (existsSync(dotGit) && statSync(dotGit).isDirectory()) {
      return resolve(dotGit, 'hooks');
    }
  } catch { /* ignore */ }
  return null;
}

// Scopes whose core.hooksPath this repository set for itself.
const REPO_SCOPES = new Set(['local', 'worktree']);

// realpath of the nearest existing ancestor, so a hooks folder that does not
// exist yet still compares correctly against symlinked roots (macOS /tmp).
function canonicalPath(p) {
  try { return realpathSync(p); } catch { /* not there yet */ }
  const parent = dirname(p);
  return parent === p ? p : join(canonicalPath(parent), basename(p));
}

function isInside(root, target) {
  const rel = relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/**
 * Where DocGuard may write Git hooks for `dir`, and whether that folder belongs
 * to the repository. A `core.hooksPath` from the global, system or command-line
 * configuration — or one resolving outside the working tree and the Git
 * directory — is shared with other repositories, so `owned` is false and
 * callers must not write, overwrite or remove hooks there.
 *
 * @implements docguard.hooks-repo-scope#FR-001
 * @implements docguard.hooks-repo-scope#FR-003
 * @returns {{ dir: string|null, owned: boolean, scope: string|null, configured: string|null, reason: 'not-a-repo'|'scope'|'outside'|null }}
 */
export function resolveHooksTarget(dir) {
  const hooksDir = getHooksDir(dir);
  if (!hooksDir) return { dir: null, owned: false, scope: null, configured: null, reason: 'not-a-repo' };
  const git = args => spawnSync('git', args, { cwd: dir, encoding: 'utf-8' });

  let scope = null;
  let configured = null;
  const scoped = git(['config', '--show-scope', '--get', 'core.hooksPath']);
  if (scoped.status === 0) {
    const [s, ...value] = scoped.stdout.replace(/\r?\n$/, '').split('\t');
    scope = s;
    configured = value.join('\t');
  } else if (scoped.status !== 1) {
    // Git before 2.26 has no --show-scope: a value the repository's own
    // configuration does not hold came from somewhere else.
    const effective = git(['config', '--get', 'core.hooksPath']);
    if (effective.status === 0) {
      configured = effective.stdout.trim();
      const holds = args => { const r = git(args); return r.status === 0 && r.stdout.trim() === configured; };
      scope = holds(['config', '--worktree', '--get', 'core.hooksPath']) ? 'worktree'
        : holds(['config', '--local', '--get', 'core.hooksPath']) ? 'local' : 'unknown';
    }
  }

  // Unset, or /dev/null (getHooksDir then falls back to .git/hooks, bug-200):
  // the folder is the repository's own.
  if (configured === null || configured === '/dev/null') {
    return { dir: hooksDir, owned: true, scope, configured, reason: null };
  }
  if (!REPO_SCOPES.has(scope)) return { dir: hooksDir, owned: false, scope, configured, reason: 'scope' };

  const roots = [git(['rev-parse', '--show-toplevel']), git(['rev-parse', '--git-common-dir'])]
    .filter(r => r.status === 0 && r.stdout.trim())
    .map(r => canonicalPath(resolve(dir, r.stdout.trim())));
  const target = canonicalPath(hooksDir);
  const inside = roots.some(root => isInside(root, target));
  return { dir: hooksDir, owned: inside, scope, configured, reason: inside ? null : 'outside' };
}
