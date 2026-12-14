/**
 * A spec's identity (specs/113-spec-ids-from-path).
 *
 * A declared ID (a `**Spec ID**` line or a `docguard:spec-id` comment) always
 * wins. With `specRegistry.idFrom: "path"`, a spec without one gets an ID from
 * its folder: `<idPrefix><wildcard segments>.<folder>`. Once the registry
 * records a derived ID (`idSource: "path"`), that ID is kept while the spec's
 * path is unchanged, whatever the prefix or roots say later.
 */

import { relative, resolve } from 'node:path';
import { specRootConfig, specRootOf, specRootWildcards, specRoots } from '../shared-spec-roots.mjs';

/**
 * Extract an explicit Spec ID from the top of a spec markdown file.
 * @param {string} content
 * @returns {string | null}
 */
export function parseSpecId(content) {
  const header = content.split('\n').slice(0, 80).join('\n');
  const comment = header.match(/<!--\s*docguard:spec-id\s+([^\s>]+)\s*-->/i);
  const field = header.match(/(?:^|\n)\s*(?:#{1,6}\s*)?(?:\*\*)?Spec ID(?:\*\*)?\s*:\s*(?:`([^`]+)`|([^\s\n]+))/i);
  return (comment?.[1] || field?.[1] || field?.[2] || '').trim() || null;
}

/**
 * The project's ID rule and any problem with it.
 * @implements docguard.spec-ids-from-path#FR-001
 */
export function specIdRule(config = {}) {
  const raw = config?.specRegistry || {};
  const idFrom = raw.idFrom === undefined ? 'declared' : raw.idFrom;
  const problems = [];
  if (!['declared', 'path'].includes(idFrom)) problems.push(`specRegistry.idFrom must be "declared" or "path"; got ${JSON.stringify(raw.idFrom)}`);
  const prefix = raw.idPrefix === undefined ? '' : raw.idPrefix;
  if (typeof prefix !== 'string' || !/^[a-z0-9._-]{0,64}$/.test(prefix)) problems.push('specRegistry.idPrefix must be up to 64 lowercase letters, digits, dots, underscores or hyphens');
  return { fromPath: idFrom === 'path' && !problems.length, prefix: typeof prefix === 'string' ? prefix : '', problems };
}

const clean = value => String(value).toLowerCase().replace(/[^a-z0-9._-]+/g, '-');

/**
 * The ID a spec's folder gives it, or null when the rule is not `path` or the
 * spec is not in a feature folder of a spec root.
 * @implements docguard.spec-ids-from-path#FR-002
 */
export function deriveSpecId(projectDir, config, relPath, roots = null) {
  const rule = specIdRule(config);
  if (!rule.fromPath) return null;
  const rel = String(relPath).replace(/\\/g, '/');
  const found = specRootOf(rel, roots || specRoots(projectDir, config, specRootConfig(config).configured ? 'legacy' : 'all'));
  if (!found) return null;
  const segments = specRootWildcards(found.root, config).map(clean);
  return `${rule.prefix}${[...segments, clean(found.feature)].join('.')}`;
}

/**
 * The ID a spec has: `{ id, source }` with source `declared`, `path` or null.
 * `recorded` is the registry entry already at this path, if any.
 * @implements docguard.spec-ids-from-path#FR-003
 * @implements docguard.spec-ids-from-path#FR-004
 * @implements docguard.spec-ids-from-path#FR-007
 */
export function resolveSpecId({ projectDir, config = {}, relPath, content, recorded = null, roots = null }) {
  const declared = parseSpecId(content);
  if (declared) return { id: declared, source: 'declared' };
  if (!specIdRule(config).fromPath) return { id: null, source: null };
  if (recorded?.idSource === 'path' && recorded.path === relPath && recorded.specId) return { id: recorded.specId, source: 'path' };
  const derived = deriveSpecId(projectDir, config, relPath, roots);
  return derived ? { id: derived, source: 'path' } : { id: null, source: null };
}

/** Whether a spec's text still carries the ID its registry entry records (declared, or recorded from the path). */
export function contentMatchesEntry(content, entry) {
  const declared = parseSpecId(content);
  return declared ? declared === entry.specId : entry?.idSource === 'path';
}

/** Registry entries whose ID was recorded from the path, by path. */
export function recordedPathIds(loaded) {
  return new Map((loaded?.value?.specs || []).filter(entry => entry?.idSource === 'path' && entry.path).map(entry => [entry.path, entry]));
}

/** Project-relative path helper for callers holding an absolute path. */
export const relSpecPath = (projectDir, abs) => relative(resolve(projectDir), abs).replace(/\\/g, '/');
