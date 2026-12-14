/**
 * Canonical `.docguard/` state path resolver & root dotfile consolidator
 * (specs/121-dx-onboarding-and-ux).
 *
 * Previously DocGuard scattered 9 committed JSON/JSONL files across the
 * repository root (`.docguard-specs.json`, `.docguard.baseline.json`,
 * `.docguard-anchor-lock.jsonl`, ...). This module centralizes resolution so
 * readers/writers prefer `.docguard/<name>` when present and fall back cleanly
 * to root legacy files for backwards compatibility, plus provides `upgrade
 * --consolidate-state` migration.
 *
 * @implements docguard.dx-onboarding-and-ux#FR-003 {scope=file}
 */

import { copyFileSync, existsSync, lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { STATE_DIR, ensureStateDir } from './writers/state-dir.mjs';

export const STATE_FILES = Object.freeze({
  baseline: Object.freeze({ canonical: `${STATE_DIR}/baseline.json`, legacy: '.docguard.baseline.json' }),
  specs: Object.freeze({ canonical: `${STATE_DIR}/specs.json`, legacy: '.docguard-specs.json' }),
  docLock: Object.freeze({ canonical: `${STATE_DIR}/doc-lock.json`, legacy: '.docguard-doc-lock.json' }),
  docReviews: Object.freeze({ canonical: `${STATE_DIR}/doc-reviews.json`, legacy: '.docguard-doc-reviews.json' }),
  anchorLock: Object.freeze({ canonical: `${STATE_DIR}/anchor-lock.jsonl`, legacy: '.docguard-anchor-lock.jsonl' }),
  evidence: Object.freeze({ canonical: `${STATE_DIR}/evidence.json`, legacy: '.docguard-evidence.json' }),
  ratchet: Object.freeze({ canonical: `${STATE_DIR}/ratchet.json`, legacy: '.docguard-ratchet.json' }),
  ratchetExceptions: Object.freeze({ canonical: `${STATE_DIR}/ratchet-exceptions.json`, legacy: '.docguard-ratchet-exceptions.json' }),
  archive: Object.freeze({ canonical: `${STATE_DIR}/archive.json`, legacy: '.docguard-archive.json' }),
});

/**
 * Resolve the active path for a named DocGuard state artifact.
 * Prefers `.docguard/<name>` if it exists, then falls back to the legacy root
 * filename, and uses `preferCanonical` only when neither file exists on disk.
 *
 * @param {string} projectDir
 * @param {keyof typeof STATE_FILES} key
 * @param {{ preferCanonical?: boolean }} [opts]
 * @returns {{ key: string, abs: string, rel: string, exists: boolean, location: 'state-dir' | 'root-legacy' }}
 */
export function resolveStatePath(projectDir, key, { preferCanonical = false } = {}) {
  const spec = STATE_FILES[key];
  if (!spec) throw new Error(`Unknown DocGuard state file key: ${key}`);
  const canonicalAbs = resolve(projectDir, spec.canonical);
  if (existsSync(canonicalAbs)) {
    return { key, abs: canonicalAbs, rel: spec.canonical, exists: true, location: 'state-dir' };
  }
  const legacyAbs = resolve(projectDir, spec.legacy);
  if (existsSync(legacyAbs)) {
    return { key, abs: legacyAbs, rel: spec.legacy, exists: true, location: 'root-legacy' };
  }
  const rel = preferCanonical ? spec.canonical : spec.legacy;
  return {
    key,
    abs: resolve(projectDir, rel),
    rel,
    exists: false,
    location: preferCanonical ? 'state-dir' : 'root-legacy',
  };
}

function lstatOrNull(path) {
  try { return lstatSync(path); } catch { return null; }
}

/**
 * Inspect legacy root state files eligible to move into `.docguard/`.
 * Skips symlinks and keys whose `.docguard/<name>` target already exists.
 */
export function planStateConsolidation(projectDir) {
  const candidates = [];
  const skipped = [];
  for (const [key, spec] of Object.entries(STATE_FILES)) {
    const fromAbs = resolve(projectDir, spec.legacy);
    const fromStat = lstatOrNull(fromAbs);
    if (!fromStat) continue;
    if (fromStat.isSymbolicLink() || !fromStat.isFile()) {
      skipped.push({ key, path: spec.legacy, reason: 'not a regular file' });
      continue;
    }
    const toAbs = resolve(projectDir, spec.canonical);
    if (lstatOrNull(toAbs)) {
      skipped.push({ key, path: spec.legacy, target: spec.canonical, reason: 'canonical target already exists' });
      continue;
    }
    candidates.push({
      key,
      fromRel: spec.legacy,
      fromAbs,
      toRel: spec.canonical,
      toAbs,
      basename: basename(spec.canonical),
    });
  }
  return { candidates, skipped };
}

/**
 * Move legacy root state files into `.docguard/` and un-ignore them inside
 * `.docguard/.gitignore` while keeping `*` for local ephemeral caches.
 */
export function applyStateConsolidation(projectDir) {
  const plan = planStateConsolidation(projectDir);
  if (!ensureStateDir(projectDir)) {
    return { ok: false, error: 'Unsafe or unreadable .docguard directory', moved: [], skipped: plan.skipped };
  }
  const moved = [];
  const skipped = [...plan.skipped];
  for (const item of plan.candidates) {
    try {
      try { renameSync(item.fromAbs, item.toAbs); }
      catch (err) {
        if (err.code !== 'EXDEV') throw err;
        copyFileSync(item.fromAbs, item.toAbs);
        unlinkSync(item.fromAbs);
      }
      moved.push({ key: item.key, from: item.fromRel, to: item.toRel });
    } catch (err) {
      skipped.push({ key: item.key, path: item.fromRel, reason: err.message });
    }
  }

  // Ensure .docguard/.gitignore keeps ephemeral files ignored (*) while allowing
  // committed state files under .docguard/ via negation lines (!<basename>).
  const gitignorePath = join(projectDir, STATE_DIR, '.gitignore');
  const existingLines = existsSync(gitignorePath)
    ? readFileSync(gitignorePath, 'utf-8').split(/\r?\n/)
    : ['*'];
  const lines = existingLines.filter((l, i) => !(i === existingLines.length - 1 && l === ''));
  if (!lines.includes('*')) lines.unshift('*');
  let gitignoreUpdated = false;
  for (const spec of Object.values(STATE_FILES)) {
    if (existsSync(resolve(projectDir, spec.canonical))) {
      const allow = `!${basename(spec.canonical)}`;
      if (!lines.includes(allow)) {
        lines.push(allow);
        gitignoreUpdated = true;
      }
    }
  }
  if (gitignoreUpdated || !existsSync(gitignorePath)) {
    writeFileSync(gitignorePath, `${lines.join('\n')}\n`, 'utf-8');
    gitignoreUpdated = true;
  }

  return { ok: true, moved, skipped, gitignoreUpdated };
}
