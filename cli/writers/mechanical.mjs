/**
 * @implements docguard.language-repository-coverage#FR-009
 * @implements docguard.language-repository-coverage#FR-010
 * @implements docguard.language-repository-coverage#FR-011
 * @implements docguard.document-languages#FR-012
 *
 * Mechanical Fix Registry — applies deterministic, no-LLM fixes in place.
 *
 * Validators surface structured `fixes[]` actions; this module knows how to
 * apply each TYPE safely and idempotently. These are surgical token/structure
 * edits the validator already located precisely — never prose rewrites.
 *
 * Fix types:
 *   - replace-count   : stale "N validators/checks" → actual count (Metrics-Consistency)
 *   - replace-version : stale version ref → current version (Metadata-Sync)
 *   - insert-changelog-unreleased : add the unreleased header in the project's language (Changelog)
 *   - remove-endpoint : delete a documented-but-absent endpoint (API-Surface; delegated)
 *
 * Pure file edits, no LLM. Zero NPM dependencies.
 */

// v0.14-P3: section read/write API — loaded once at module init for the
// regenerate-section applier. Same defensive pattern as the suppressor.
let _sectionsModule = null;
try {
  _sectionsModule = await import('./sections.mjs');
} catch {
  _sectionsModule = null;
}

import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { removeEndpoints, hasGeneratedMarker } from './api-reference.mjs';
import { safeWrite } from './generate-io.mjs';
import { appendFixes, shouldSuppressFix } from './fix-memory.mjs';
import { assertMappedFullDocumentWrites, isMappedDocPath, mappedRolesForPath } from '../shared-doc-roles.mjs';
import { loadConfig } from '../config.mjs';
import { firstAlias, labelContext, unreleasedState } from '../shared-labels.mjs';

function authorizeMappedWholeDocument(projectDir, config, path) {
  if (!isMappedDocPath(config, path)) return null;
  try {
    assertMappedFullDocumentWrites(projectDir, config, mappedRolesForPath(config, path));
    return null;
  } catch (error) {
    return error.message;
  }
}

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** replace-count: "<found> <label>" → "<actual> <label>" in the file. */
function applyReplaceCount(projectDir, fix, opts = {}) {
  const full = resolve(projectDir, fix.file);
  if (!existsSync(full)) return { applied: false };
  const blocked = authorizeMappedWholeDocument(projectDir, opts.config, fix.file);
  if (blocked) return { applied: false, skipped: blocked };
  // Bug #2 (fail-closed): NEVER overwrite a number without provenance proving
  // the "actual" describes the SAME subject. The Metrics-Consistency validator
  // stamps `actualSource` (e.g. "docguard.guard.checks") only for claims it
  // verified are bound to DocGuard. A fix lacking it is refused rather than risk
  // corrupting a correct, unrelated number.
  if (!fix.actualSource) {
    return { applied: false, skipped: `${fix.file}: skipped "${fix.found} ${fix.label}" → "${fix.actual}" — no provenance (actualSource) to prove same subject` };
  }
  const content = readFileSync(full, 'utf-8');
  // v0.15.2 hotfix: case-insensitive label match. Mirrors the validator's
  // detection regex (which is `gi`). Without `i` here, the applier would
  // skip "21 Validators" (capitalized) even though Metrics-Consistency
  // detected it — leaving the user with a warning they couldn't auto-fix.
  // The validator reads "1,183" as one number and never reads a ratio or an
  // identifier ("8/1,100", "FR1100") as a count; the applier matches the same
  // way, takes either spelling of the number and keeps the one the doc used
  // (docguard.consumer-report-precision#FR-001).
  const forms = [...new Set([String(fix.found), Number(fix.found).toLocaleString('en-US')])];
  const stem = String(fix.label).replace(/s$/i, '');
  const re = new RegExp(`(?<![\\w,.#/-])(${forms.map(esc).join('|')})(\\s+(?:automated\\s+)?${esc(stem)}s?\\b)`, 'gi');
  // Only enforce the DocGuard-bound line filter for built-in DocGuard claims.
  // User-declared `config.collections` (MET002, actualSource: docguard.collections.<key>)
  // have requireBind: false and appear on arbitrary project lines without "docguard".
  const needsDocguardBind = !String(fix.actualSource).startsWith('docguard.collections.') && fix.requireBind !== false;
  let changed = false;
  const next = content.replace(re, (m, number, tail, offset, str) => {
    if (needsDocguardBind) {
      const lineStart = str.lastIndexOf('\n', offset) + 1;
      let lineEnd = str.indexOf('\n', offset);
      if (lineEnd === -1) lineEnd = str.length;
      if (!/docguard/i.test(str.slice(lineStart, lineEnd))) return m; // not bound → leave untouched
    }
    changed = true;
    return `${number.includes(',') ? Number(fix.actual).toLocaleString('en-US') : fix.actual}${tail}`;
  });
  if (!changed || next === content) return { applied: false };
  safeWrite(full, next, { projectDir });
  return { applied: true, detail: `${fix.file}: "${fix.found} ${fix.label}" → "${fix.actual} ${fix.label}"` };
}

/**
 * replace-version: stale version → current, ONLY in actionable contexts.
 * @implements docguard.trust-and-safety-fixes#FR-001
 */
function applyReplaceVersion(projectDir, fix, opts = {}) {
  const full = resolve(projectDir, fix.file);
  if (!existsSync(full)) return { applied: false };
  const blocked = authorizeMappedWholeDocument(projectDir, opts.config, fix.file);
  if (blocked) return { applied: false, skipped: blocked };
  const content = readFileSync(full, 'utf-8');
  const f = esc(fix.found);
  const pkgName = typeof fix.packageName === 'string' && fix.packageName.trim() ? fix.packageName.trim() : null;
  const lowerPkg = pkgName ? pkgName.toLowerCase() : null;
  const tokenAround = (text, index) => {
    let start = index;
    while (start > 0 && !/[\s"'`(<>]/.test(text[start - 1])) start--;
    let end = index;
    while (end < text.length && !/[\s"'`)<>]/.test(text[end])) end++;
    return text.slice(start, end).toLowerCase();
  };

  let next = content;
  // 1. Release / archive URLs — when packageName is known, only rewrite URLs referencing it.
  next = next.replace(new RegExp(`((?:archive|tags|releases|download)\\/v?)${f}(?![.\\d-])`, 'g'), (m, prefix, offset, str) => {
    if (lowerPkg && !tokenAround(str, offset).includes(lowerPkg)) return m;
    return `${prefix}${fix.actual}`;
  });
  // 2. Package@version specifiers (`pkg@1.0.0` or `pkg@v1.0.0`).
  if (pkgName) {
    next = next.replace(new RegExp(`(${esc(pkgName)}@v?)${f}(?![.\\d-])`, 'g'), `$1${fix.actual}`);
  } else {
    next = next.replace(new RegExp(`(@v?)${f}(?![.\\d-])`, 'g'), `$1${fix.actual}`);
  }
  // 3. YAML / config `version:` declarations. When packageName is known, require a
  //    leading `version:` key on a doc that names the package (matching metadata-sync).
  if (pkgName) {
    const docMentionsPkg = content.toLowerCase().includes(lowerPkg);
    next = next.replace(new RegExp(`(^\\s*(?:[-*]\\s+)?version:\\s*["']?)${f}(["']?(?![.\\d-]))`, 'gm'), (m, prefix, suffix) => {
      if (!docMentionsPkg) return m;
      return `${prefix}${fix.actual}${suffix}`;
    });
  } else {
    next = next.replace(new RegExp(`(version:\\s*["']?)${f}(?![.\\d-])`, 'g'), `$1${fix.actual}`);
  }
  if (next === content) return { applied: false };
  safeWrite(full, next, { projectDir });
  return { applied: true, detail: `${fix.file}: v${fix.found} → v${fix.actual}` };
}

/**
 * insert-changelog-unreleased: add the unreleased section after the title/intro.
 *
 * The heading is written in the project's language (spec 104 FR-012, D7):
 * `## [<first alias>]` plus `<!-- docguard:heading unreleased -->` for a language
 * with a built-in set, `## [Unreleased]` when `docs.language` is absent or
 * English. A language with no set is not written at all, because the only
 * heading DocGuard could write is English. The project's configuration is the
 * authority, so a caller that passes none still gets it.
 */
function applyInsertChangelogUnreleased(projectDir, fix, opts = {}) {
  const full = resolve(projectDir, fix.file);
  if (!existsSync(full)) return { applied: false };
  const content = readFileSync(full, 'utf-8');
  const labels = labelContext(opts.config ?? loadConfig(projectDir));
  if (/\[unreleased\]/i.test(content) || unreleasedState(content, labels) === 'present') return { applied: false }; // idempotent
  if (labels?.unsupported) {
    return { applied: false, skipped: `${fix.file}: docs.language "${labels.tag}" has no built-in set, so no heading is written; add the unreleased heading yourself with <!-- docguard:heading unreleased --> under it, or list it in docs.labelAliases.unreleased` };
  }
  const alias = firstAlias('unreleased', labels);
  const heading = alias ? `## [${alias}]` : '## [Unreleased]';
  const lead = alias ? [heading, '<!-- docguard:heading unreleased -->'] : [heading];
  const lines = content.split('\n');
  // Insert before the first version heading `## [x.y.z]`, else after the H1, else top.
  let idx = lines.findIndex(l => /^##\s*\[\d/.test(l));
  if (idx < 0) {
    const h1 = lines.findIndex(l => /^#\s/.test(l));
    idx = h1 >= 0 ? h1 + 1 : 0;
  }
  const block = idx > 0 && lines[idx - 1].trim() !== '' ? ['', ...lead, ''] : [...lead, ''];
  lines.splice(idx, 0, ...block);
  safeWrite(full, lines.join('\n'), { projectDir });
  return { applied: true, detail: `${fix.file}: added ${heading}` };
}

/** remove-endpoint: delegate to the API-REFERENCE writer (marker-gated). */
function applyRemoveEndpoint(projectDir, fix, { force = false, config = {} } = {}) {
  const full = resolve(projectDir, fix.doc || 'docs-canonical/API-REFERENCE.md');
  if (!existsSync(full)) return { applied: false };
  const blocked = authorizeMappedWholeDocument(projectDir, config, fix.doc || 'docs-canonical/API-REFERENCE.md');
  if (blocked) return { applied: false, skipped: blocked };
  const content = readFileSync(full, 'utf-8');
  if (!hasGeneratedMarker(content) && !force) {
    return { applied: false, skipped: `${fix.doc} not docguard:generated (use --force)` };
  }
  const { content: next, removed } = removeEndpoints(content, [{ method: fix.method, path: fix.path }]);
  if (removed.length === 0 || next === content) return { applied: false };
  safeWrite(full, next, { projectDir });
  return { applied: true, detail: `${fix.doc}: removed ${fix.method} ${fix.path}` };
}

/**
 * v0.14-P3 — regenerate-section: rewrite a `source=code` section's body
 * with the scanner's expected output. Emitted by the Generated-Staleness
 * validator (M-1) when on-disk content drifts from what the memory plan
 * would produce.
 *
 * Idempotent: if the section already matches `fix.body`, do nothing.
 * Bounded: only writes inside `<!-- docguard:section id=X source=code -->`
 * markers — never touches surrounding prose.
 *
 * fix shape: { type: 'regenerate-section', doc, sectionId, body }
 */
function applyRegenerateSection(projectDir, fix, opts = {}) {
  if (!fix.doc || !fix.sectionId || fix.body == null) {
    return { applied: false, skipped: 'regenerate-section needs doc, sectionId, body' };
  }
  const full = resolve(projectDir, fix.doc);
  if (!existsSync(full)) return { applied: false, skipped: `doc not found: ${fix.doc}` };
  const content = readFileSync(full, 'utf-8');
  // Lazy-import the section writer to avoid a top-level circular risk.
  // section APIs are synchronous and well-isolated; this works because
  // mechanical.mjs already uses top-level await for fix-memory.
  const { assertOwnedCodeSection, getSection, replaceSection } = _sectionsModule || {};
  if (typeof getSection !== 'function' || typeof replaceSection !== 'function' || typeof assertOwnedCodeSection !== 'function') {
    return { applied: false, skipped: 'sections module unavailable' };
  }
  const existing = getSection(content, fix.sectionId);
  if (!existing) return { applied: false, skipped: `section ${fix.sectionId} not present in ${fix.doc}` };
  if (isMappedDocPath(opts.config, fix.doc)) {
    try { assertOwnedCodeSection(content, fix.sectionId, fix.doc); }
    catch (error) { return { applied: false, skipped: error.message }; }
  } else if (existing.source !== 'code') {
    return { applied: false, skipped: `${fix.doc}: section ${fix.sectionId} is not source=code` };
  }
  if (existing.body.trim() === String(fix.body).trim()) {
    return { applied: false, skipped: `${fix.doc} § ${fix.sectionId} already current` };
  }
  const next = replaceSection(content, fix.sectionId, fix.body).content;
  safeWrite(full, next, { projectDir });
  return { applied: true, detail: `${fix.doc}: regenerated § ${fix.sectionId}` };
}

/**
 * v0.14.1-S12+ — replace-anchor: rewrite a broken markdown anchor with a
 * high-confidence suggested slug. Emitted by Cross-Reference when its
 * fuzzy match is unambiguous (edit distance <= 2, no other close candidates).
 *
 * fix shape: { type: 'replace-anchor', doc, from, to, line?, summary? }
 *
 * Bounded: only rewrites occurrences of `](#${from})` and `](#X${from})`-like
 * forms — won't touch the broken slug if it happens to appear as plain text.
 * Idempotent: if no occurrence is found (already fixed), no-op.
 */
function applyReplaceAnchor(projectDir, fix, opts = {}) {
  if (!fix.doc || !fix.from || !fix.to) {
    return { applied: false, skipped: 'replace-anchor needs doc, from, to' };
  }
  const full = resolve(projectDir, fix.doc);
  if (!existsSync(full)) return { applied: false, skipped: `doc not found: ${fix.doc}` };
  const blocked = authorizeMappedWholeDocument(projectDir, opts.config, fix.doc);
  if (blocked) return { applied: false, skipped: blocked };
  const content = readFileSync(full, 'utf-8');

  // Match an anchor inside a markdown link to the same doc (or an explicit targetFile):
  // `](#from)`, `](./SELF.md#from)`, or `](${targetFile}#from)` — never external URLs
  // (`https://...#from`) or unrelated documents.
  const fromEsc = esc(fix.from);
  const selfName = esc(basename(fix.doc));
  const targetEsc = fix.targetFile ? esc(String(fix.targetFile).replace(/^\.\//, '')) : null;
  const pathPart = targetEsc
    ? `(?:\\.\\/)?${targetEsc}`
    : `(?:(?:\\.\\/)?${selfName})?`;
  const re = new RegExp(`(\\]\\(${pathPart}#)${fromEsc}([)\\s])`, 'g');
  let next;
  if (Number.isInteger(fix.line) && fix.line >= 1) {
    const lines = content.split('\n');
    const idx = fix.line - 1;
    if (idx < lines.length) {
      lines[idx] = lines[idx].replace(re, `$1${fix.to}$2`);
    }
    next = lines.join('\n');
  } else {
    next = content.replace(re, `$1${fix.to}$2`);
  }
  if (next === content) {
    return { applied: false, skipped: `${fix.doc}: anchor #${fix.from} not found (already fixed?)` };
  }
  safeWrite(full, next, { projectDir });
  return { applied: true, detail: `${fix.doc}: #${fix.from} → #${fix.to}` };
}

const APPLIERS = {
  'replace-count': applyReplaceCount,
  'replace-version': applyReplaceVersion,
  'insert-changelog-unreleased': applyInsertChangelogUnreleased,
  'remove-endpoint': applyRemoveEndpoint,
  'regenerate-section': applyRegenerateSection,
  'replace-anchor': applyReplaceAnchor,
};

export const MECHANICAL_FIX_TYPES = Object.keys(APPLIERS);

/** Apply a single structured fix. Returns { applied, detail?, skipped? }. */
export function applyMechanicalFix(projectDir, fix, opts = {}) {
  const fn = APPLIERS[fix.type];
  if (!fn) return { applied: false, skipped: `unknown fix type: ${fix.type}` };
  return fn(projectDir, fix, opts);
}

function fixMemoryRecord(fix, detail = null) {
  const file = fix.file || fix.path || fix.doc || '';
  const summary = fix.summary || (
    fix.type === 'replace-count' && fix.found != null && fix.actual != null
      ? `${fix.found} → ${fix.actual} ${fix.label || ''}`.trim()
      : fix.type === 'replace-version' && fix.found && fix.actual
        ? `v${fix.found} → v${fix.actual}`
        : fix.type === 'remove-endpoint' && fix.method && fix.path
          ? `remove ${fix.method} ${fix.path}`
          : fix.type === 'regenerate-section' && fix.sectionId
            ? `regenerate § ${fix.sectionId}`
            : fix.type === 'insert-changelog-unreleased'
              ? 'insert [Unreleased] section'
              : detail || `${fix.type} applied`
  );
  return { type: fix.type, file, summary };
}

/**
 * Apply a batch of fixes; returns a summary.
 *
 * M-2: When `opts.recordHistory` is true (default true when not in dry-run),
 * each successfully applied fix is appended to `.docguard/fixed.json` so
 * the project has a persistent audit trail. Pass `recordHistory: false` to
 * disable (used by dry-run tests).
 *
 * @returns {{ applied: object[], skipped: object[] }}
 */
export function applyMechanicalFixes(projectDir, fixes, opts = {}) {
  const applied = [];
  const skipped = [];

  for (const fix of fixes) {
    const candidate = fixMemoryRecord(fix);
    // v0.14-P1: ping-pong suppression. If this same fingerprint has been
    // applied >= N times before (default 2) and --force-redo isn't set,
    // skip with a clear reason. Suppression is OFF when:
    //   - recordHistory === false (e.g. dry-run tests don't want this state)
    //   - forceRedo === true (user explicitly asked to re-apply)
    if (opts.recordHistory !== false && !opts.forceRedo) {
      const decision = shouldSuppressFix(projectDir, candidate, {
        pingPongThreshold: opts.pingPongThreshold,
      });
      if (decision.suppressed) {
        skipped.push({ ...fix, reason: `suppressed: ${decision.reason}` });
        continue;
      }
    }
    const r = applyMechanicalFix(projectDir, fix, opts);
    if (r.applied) applied.push({ ...fix, detail: r.detail, _memoryRecord: fixMemoryRecord(fix, r.detail) });
    else if (r.skipped) skipped.push({ ...fix, reason: r.skipped });
  }

  if (applied.length > 0 && opts.recordHistory !== false) {
    try {
      const entries = applied.map(f => f._memoryRecord || fixMemoryRecord(f, f.detail));
      appendFixes(projectDir, entries, opts.appliedBy || 'fix --write');
    } catch {
      // Never let history-write break the fix flow — it's auxiliary.
    }
    for (const item of applied) delete item._memoryRecord;
  } else {
    for (const item of applied) delete item._memoryRecord;
  }

  return { applied, skipped };
}
