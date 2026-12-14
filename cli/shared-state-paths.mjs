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

export function findDuplicateStateFiles(projectDir) {
  const duplicates = [];
  for (const [key, spec] of Object.entries(STATE_FILES)) {
    const legacyExists = lstatOrNull(resolve(projectDir, spec.legacy)) !== null;
    const canonicalExists = lstatOrNull(resolve(projectDir, spec.canonical)) !== null;
    if (legacyExists && canonicalExists) {
      duplicates.push({ key, legacy: spec.legacy, canonical: spec.canonical });
    }
  }
  return duplicates;
}

/**
 * Move legacy root state files into `.docguard/` and un-ignore them inside
 * `.docguard/.gitignore` (including `.gitignore` itself) while keeping `*` for
 * local ephemeral caches. Also updates `.gitattributes` if the legacy anchor
 * lock `merge=union` rule was declared.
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

  // Ensure .docguard/.gitignore tracks itself (!.gitignore) and committed
  // state files (!<basename>) while ignoring ephemeral caches (*).
  const gitignorePath = join(projectDir, STATE_DIR, '.gitignore');
  const existingLines = existsSync(gitignorePath)
    ? readFileSync(gitignorePath, 'utf-8').split(/\r?\n/)
    : ['*'];
  const lines = existingLines.filter((l, i) => !(i === existingLines.length - 1 && l === ''));
  let gitignoreUpdated = false;
  if (!lines.includes('*')) {
    lines.unshift('*');
    gitignoreUpdated = true;
  }
  if (!lines.includes('!.gitignore')) {
    const starIdx = lines.indexOf('*');
    lines.splice(starIdx + 1, 0, '!.gitignore');
    gitignoreUpdated = true;
  }
  for (const spec of Object.values(STATE_FILES)) {
    const allow = `!${basename(spec.canonical)}`;
    if (!lines.includes(allow)) {
      lines.push(allow);
      gitignoreUpdated = true;
    }
  }
  if (gitignoreUpdated || !existsSync(gitignorePath)) {
    writeFileSync(gitignorePath, `${lines.join('\n')}\n`, 'utf-8');
    gitignoreUpdated = true;
  }

  // If anchorLock was moved (or lives in .docguard/) and .gitattributes
  // declared the legacy root lock, update it to `.docguard/anchor-lock.jsonl merge=union`.
  let gitattributesUpdated = false;
  const gitattributesPath = resolve(projectDir, '.gitattributes');
  if (existsSync(resolve(projectDir, STATE_FILES.anchorLock.canonical)) && existsSync(gitattributesPath)) {
    const attrRaw = readFileSync(gitattributesPath, 'utf-8');
    const attrLines = attrRaw.split(/\r?\n/);
    const canonicalLine = `${STATE_FILES.anchorLock.canonical} merge=union`;
    const hasCanonical = attrLines.some(line => {
      const parts = line.trim().split(/\s+/);
      return parts[0] === STATE_FILES.anchorLock.canonical && parts.includes('merge=union');
    });
    if (!hasCanonical) {
      let replaced = false;
      const nextLines = attrLines.map(line => {
        const parts = line.trim().split(/\s+/);
        if (parts[0] === STATE_FILES.anchorLock.legacy && parts.includes('merge=union')) {
          replaced = true;
          return canonicalLine;
        }
        return line;
      });
      if (replaced) {
        writeFileSync(gitattributesPath, `${nextLines.join('\n').replace(/\n*$/, '\n')}`, 'utf-8');
        gitattributesUpdated = true;
      }
    }
  }

  return { ok: true, moved, skipped, gitignoreUpdated, gitattributesUpdated, duplicates: findDuplicateStateFiles(projectDir) };
}
