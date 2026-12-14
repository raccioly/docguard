/**
 * Per-run cache context (`RunContext`).
 *
 * `guard` invokes ~35 validators sequentially in one synchronous pass, and
 * multiple validators ask the same questions (`readdirSync`, `git status`,
 * `git ls-files`, `.docguardignore`, `projectSpecRegistry`, `parseJsTs`).
 * Pushing one `RunContext` around `runGuardInternal()` makes every shared
 * read run at most once per tree/file and drops all references cleanly when
 * the run ends — zero cross-run stale state.
 *
 * @implements docguard.fast-core-and-architecture#FR-001
 */

import { isAbsolute, relative, resolve } from 'node:path';

const stack = [];

function isWithin(root, targetPath) {
  if (!targetPath) return true;
  const abs = resolve(targetPath);
  const rel = relative(root, abs);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/**
 * Push a new synchronous cache context for `projectDir`.
 * @param {string} [projectDir]
 */
export function openRunContext(projectDir = process.cwd()) {
  stack.push({
    root: resolve(projectDir),
    dirs: new Map(),
    git: new Map(),
    ast: new Map(),
    specs: new Map(),
    ignore: new Map(),
    data: new Map(),
  });
}

/**
 * Return the active `RunContext` if one is open and covers `targetPath`, else `null`.
 * @param {string} [targetPath]
 */
export function currentRunContext(targetPath = null) {
  const ctx = stack[stack.length - 1] || null;
  if (!ctx) return null;
  return isWithin(ctx.root, targetPath) ? ctx : null;
}

/**
 * Look up `key` inside `ctx[bucket]` when a matching `RunContext` is active,
 * otherwise call `compute()` directly without caching.
 * @template T
 * @param {'dirs'|'git'|'ast'|'specs'|'ignore'|'data'} bucket
 * @param {string} key
 * @param {() => T} compute
 * @param {string} [targetPath]
 * @returns {T}
 */
export function cachedInRun(bucket, key, compute, targetPath = null) {
  const ctx = currentRunContext(targetPath);
  if (!ctx) return compute();
  const map = ctx[bucket];
  if (map.has(key)) return map.get(key);
  const value = compute();
  map.set(key, value);
  return value;
}

/** Pop the innermost `RunContext`. */
export function closeRunContext() {
  return stack.pop() || null;
}
