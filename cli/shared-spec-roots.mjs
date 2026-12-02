/**
 * Where a project keeps its spec folders (specs/112-spec-roots).
 *
 * `specKit.specRoots` lists patterns relative to the project root; a segment
 * may be `*` (one folder name). Without the key, each consumer keeps the rule
 * it had in 0.51.0, named here so no consumer names a folder itself:
 *
 * - `discovery`: `.specify/specs` when it holds a feature, otherwise `specs`
 *   (Spec Kit detection, and the registry and `trace` through it).
 * - `all`: `.specify/specs` and `specs` (requirement documents).
 * - `legacy`: `specs` (the spec-first gate, as-built numbering, decision
 *   records, SPK012, and the spec-artifact path tests).
 *
 * With the key set, every rule returns the same expanded roots.
 */

import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isIgnoredDirEntry } from './shared-ignore.mjs';

export const DEFAULT_SPEC_ROOTS = ['specs', '.specify/specs'];
export const MAX_ROOTS = 200;
// The most folders one `*` level may hold while a pattern is walked.
const MAX_WALK = 2000;

const isDir = path => { try { return statSync(path).isDirectory(); } catch { return false; } };
const hasFeature = dir => {
  try {
    return readdirSync(dir, { withFileTypes: true }).some(entry => entry.isDirectory()
      && ['spec.md', 'plan.md', 'tasks.md'].some(name => existsSync(join(dir, entry.name, name))));
  } catch { return false; }
};

/**
 * The configured roots, validated. `patterns` is null when the key is absent
 * or invalid; `problems` explains an invalid key (SPK017).
 * @implements docguard.spec-roots#FR-002
 */
export function specRootConfig(config = {}) {
  const raw = config?.specKit?.specRoots;
  const target = config?.specKit?.newSpecRoot;
  const problems = [];
  let patterns = null;
  if (raw !== undefined) {
    if (!Array.isArray(raw) || raw.length === 0) problems.push('specKit.specRoots must be a non-empty list of folder patterns');
    else {
      const bad = raw.filter(p => typeof p !== 'string' || !p.trim() || p.startsWith('/') || /^[A-Za-z]:/.test(p) || p.includes('\\')
        || p.split('/').some(seg => seg === '..' || seg === '**' || (seg.includes('*') && seg !== '*')));
      if (bad.length) problems.push(`specKit.specRoots has invalid pattern(s) ${bad.map(p => JSON.stringify(p)).join(', ')}: use folders relative to the project root, with * for one folder name, no "..", no "**" and no absolute path`);
      else patterns = [...new Set(raw.map(p => p.replace(/\/+$/, '').replace(/^\.\//, '')))];
    }
  }
  let newSpecRoot = null;
  if (target !== undefined) {
    if (typeof target !== 'string' || !target.trim() || target.startsWith('/') || target.split('/').includes('..') || target.includes('*')) {
      problems.push('specKit.newSpecRoot must be one folder path relative to the project root, without * or ".."');
    } else newSpecRoot = target.replace(/\/+$/, '').replace(/^\.\//, '');
  }
  return { configured: patterns !== null, patterns, newSpecRoot, problems };
}

/**
 * The folders one pattern matches: `{ roots, truncated }`. Every segment is
 * always consumed, so a partial path is never returned; when a `*` level would
 * exceed the cap, the first folders in sorted order are kept and `truncated`
 * says so (SPK017 reports it).
 */
function expandPattern(projectDir, pattern) {
  let current = [''];
  let truncated = false;
  for (const segment of pattern.split('/').filter(Boolean)) {
    let next = [];
    for (const base of current) {
      if (segment === '*') {
        let entries = [];
        try { entries = readdirSync(resolve(projectDir, base || '.'), { withFileTypes: true }); } catch { continue; }
        // A `*` never enters a folder the shared ignore list skips (node_modules, .git, …).
        for (const entry of entries) {
          if (entry.isDirectory() && !isIgnoredDirEntry(entry.name, entries)) next.push(base ? `${base}/${entry.name}` : entry.name);
        }
      } else {
        const rel = base ? `${base}/${segment}` : segment;
        if (isDir(resolve(projectDir, rel))) next.push(rel);
      }
    }
    next.sort((a, b) => a.localeCompare(b));
    if (next.length > MAX_WALK) { next = next.slice(0, MAX_WALK); truncated = true; }
    current = next;
  }
  const roots = current.filter(Boolean);
  if (roots.length > MAX_ROOTS) truncated = true;
  return { roots: roots.slice(0, MAX_ROOTS), truncated };
}
const expand = (projectDir, pattern) => expandPattern(projectDir, pattern).roots;

/**
 * Patterns that matched more folders than the cap, so only the first ones are
 * read (SPK017). Without the key, none.
 * @implements docguard.spec-roots#FR-007
 */
export function truncatedSpecRootPatterns(projectDir, config = {}) {
  const { patterns } = specRootConfig(config);
  const each = (patterns || []).filter(pattern => expandPattern(projectDir, pattern).truncated);
  const all = [...new Set((patterns || []).flatMap(pattern => expand(projectDir, pattern)))];
  return all.length > MAX_ROOTS && !each.length ? [...patterns] : each;
}

/**
 * The spec roots for a consumer: `[{ rel, abs }]`, sorted and deduplicated.
 * @param {'discovery'|'all'|'legacy'} rule - the consumer's 0.51.0 default
 * @implements docguard.spec-roots#FR-001
 * @implements docguard.spec-roots#FR-003
 */
export function specRoots(projectDir, config = {}, rule = 'legacy') {
  const { patterns } = specRootConfig(config);
  let rels;
  if (patterns) {
    rels = [...new Set(patterns.flatMap(pattern => expand(projectDir, pattern)))].sort((a, b) => a.localeCompare(b)).slice(0, MAX_ROOTS);
  } else if (rule === 'discovery') {
    rels = hasFeature(resolve(projectDir, '.specify', 'specs')) ? ['.specify/specs'] : ['specs'];
  } else if (rule === 'all') {
    rels = ['.specify/specs', 'specs'];
  } else {
    rels = ['specs'];
  }
  return rels.map(rel => ({ rel, abs: resolve(projectDir, rel) }));
}

/**
 * The folder names the `*` segments of the matching pattern took for a root,
 * for example `["billing"]` for `docs/features/billing/specs` under
 * `docs/features/*\/specs`. Empty without the key or for a pattern with no `*`.
 * @implements docguard.spec-ids-from-path#FR-002
 */
export function specRootWildcards(rootRel, config = {}) {
  const { patterns } = specRootConfig(config);
  const parts = String(rootRel).split('/').filter(Boolean);
  for (const pattern of patterns || []) {
    const segs = pattern.split('/').filter(Boolean);
    if (segs.length !== parts.length) continue;
    if (segs.every((seg, i) => seg === '*' || seg === parts[i])) return parts.filter((_, i) => segs[i] === '*');
  }
  return [];
}

/** Patterns that match no folder, for SPK018 (info). */
export function unmatchedSpecRootPatterns(projectDir, config = {}) {
  const { patterns } = specRootConfig(config);
  return (patterns || []).filter(pattern => expand(projectDir, pattern).length === 0);
}

/**
 * The root a project-relative path sits in, and its feature folder:
 * `{ root, feature, dir }` or null.
 * @implements docguard.spec-roots#FR-004
 */
export function specRootOf(rel, roots) {
  const path = String(rel).replace(/\\/g, '/');
  let best = null;
  for (const { rel: root } of roots) {
    if (!path.startsWith(`${root}/`)) continue;
    const feature = path.slice(root.length + 1).split('/')[0];
    if (feature && (!best || root.length > best.root.length)) best = { root, feature, dir: `${root}/${feature}` };
  }
  return best;
}

/**
 * Whether a path is a file inside a spec feature folder. Without the key this
 * is the 0.51.0 test, a top-level `specs/<feature>/…` path.
 */
export function isSpecArtifact(rel, projectDir, config = {}, roots = null) {
  const path = String(rel).replace(/\\/g, '/');
  if (!specRootConfig(config).configured) return /^specs\/[^/]+\//.test(path);
  const found = specRootOf(path, roots || specRoots(projectDir, config));
  return Boolean(found && path.length > found.dir.length);
}

/**
 * Whether a path is anywhere under a spec root. Without the key this is the
 * 0.51.0 test, a path under the top-level `specs/`.
 */
export function underSpecRoot(rel, projectDir, config = {}, roots = null) {
  const path = String(rel).replace(/\\/g, '/');
  if (!specRootConfig(config).configured) return path.startsWith('specs/');
  return (roots || specRoots(projectDir, config)).some(root => path.startsWith(`${root.rel}/`));
}

/** Where `generate --spec` writes a new spec folder. */
export function newSpecRoot(projectDir, config = {}) {
  const { newSpecRoot: target, problems: early } = specRootConfig(config);
  if (!target) return early.length ? { rel: null, problem: early.join('; ') } : { rel: 'specs', problem: null };
  const { configured, problems } = specRootConfig(config);
  if (problems.length) return { rel: null, problem: problems.join('; ') };
  const allowed = configured ? specRoots(projectDir, config).map(root => root.rel) : DEFAULT_SPEC_ROOTS;
  if (!allowed.includes(target)) {
    return { rel: null, problem: `specKit.newSpecRoot ${target} is not one of the spec roots (${allowed.join(', ')})` };
  }
  return { rel: target, problem: null };
}
