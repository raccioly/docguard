/**
 * Enforcement mode (specs/097-strict-by-default, `docguard.strict-by-default`).
 *
 * `strict` makes every validator that applies examine something, or the run
 * exits 4; `standard` is the pre-0.48 behavior. This module is a leaf: it
 * reads validator RESULTS after the run and never imports a validator
 * (Constitution IV), the same way `required-checks.mjs` composes them.
 *
 * An absent `enforcement` key resolves to `strict` (Stage B, FR-001); a project
 * that wants the lower mode writes `"enforcement": "standard"`.
 *
 * @implements docguard.strict-by-default#FR-001
 * @implements docguard.strict-by-default#FR-007
 * @implements docguard.strict-by-default#FR-003
 * @implements docguard.strict-by-default#FR-008
 * @implements docguard.strict-by-default#FR-011
 * @implements docguard.strict-by-default#FR-012
 * @implements docguard.strict-by-default#FR-013
 * @implements docguard.strict-by-default#FR-014
 * @implements docguard.strict-by-default#FR-015
 * @implements docguard.strict-by-default#FR-016
 * @implements docguard.strict-by-default#FR-021
 */
import { EMPTY_CAUSES, performedChecks } from './validator-coverage.mjs';

/**
 * The cause of a document or validator DocGuard cannot judge because of its language
 * (spec 104 FR-019). Written here, not imported from `shared-labels.mjs`, because this
 * module is a leaf that reads results only; a test pins the two spellings together.
 */
const LANGUAGE_NOT_SUPPORTED = 'language-not-supported';
import { STRICT_ADDITIONS, codeAddedIn, compareLines, isNewIn, validatorAddedIn } from './strict-additions.mjs';

export const ENFORCEMENT_MODES = Object.freeze(['strict', 'standard']);

/** What a project that has not chosen gets (FR-001). */
export const DEFAULT_MODE = 'strict';

/** `asOf` names a release line, `<major>.<minor>`. */
const AS_OF_RE = /^\d+\.\d+$/;

/**
 * The mode a run uses and where it came from. Pure; throws on a malformed
 * value so the config loader reports it the way it reports `findingSeverity`.
 * `profile` never selects the mode (FR-001): the stored value
 * `profile: "standard"` is a project shape, not a choice of strictness.
 *
 * @param {object} config merged configuration (or the raw one)
 * @returns {{ mode: 'strict'|'standard', asOf: string|null, source: 'default'|'config' }}
 */
export function resolveEnforcement(config) {
  const raw = config?.enforcement;
  if (raw === undefined) return { mode: DEFAULT_MODE, asOf: null, source: 'default' };
  if (typeof raw === 'string') {
    if (!ENFORCEMENT_MODES.includes(raw)) throw new Error(`enforcement must be "strict" or "standard", got ${JSON.stringify(raw)}`);
    return { mode: raw, asOf: null, source: 'config' };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    if (!ENFORCEMENT_MODES.includes(raw.mode)) throw new Error(`enforcement.mode must be "strict" or "standard", got ${JSON.stringify(raw.mode)}`);
    if (raw.asOf !== undefined && (typeof raw.asOf !== 'string' || !AS_OF_RE.test(raw.asOf))) {
      throw new Error(`enforcement.asOf must be "<major>.<minor>" (for example "0.49"), got ${JSON.stringify(raw.asOf)}`);
    }
    if (raw.productSecrets !== undefined && !PRODUCT_SECRET_LEVELS.includes(raw.productSecrets)) {
      throw new Error(`enforcement.productSecrets must be "fail" or "warn", got ${JSON.stringify(raw.productSecrets)}`);
    }
    if (raw.warningsExitZero !== undefined && typeof raw.warningsExitZero !== 'boolean') {
      throw new Error(`enforcement.warningsExitZero must be a boolean, got ${JSON.stringify(raw.warningsExitZero)}`);
    }
    return {
      mode: raw.mode,
      asOf: raw.asOf ?? null,
      source: 'config',
      ...(raw.productSecrets ? { productSecrets: raw.productSecrets } : {}),
      ...(raw.warningsExitZero !== undefined ? { warningsExitZero: raw.warningsExitZero } : {}),
    };
  }
  throw new Error('enforcement must be "strict", "standard", or { "mode": ..., "asOf": ..., "productSecrets": ..., "warningsExitZero": ... }');
}

/** One line for the first line of the summary (FR-016). */
export function modeLine(enforcement) {
  const { mode, asOf, source } = enforcement;
  const origin = source === 'config'
    ? 'set by "enforcement" in .docguard.json'
    : 'the default: no "enforcement" key ("enforcement": "standard" selects the lower mode)';
  return `Enforcement: ${mode}${asOf ? ` (as of ${asOf})` : ''} — ${origin}`;
}

/**
 * Codes that could exit 1 under the 0.47.0 default configuration (FR-008, the plan's
 * closed list; `tests/strict-by-default.test.mjs` derives it from the v0.47.0 tag).
 * Under strict an intrinsic error of one of these stays an error, so strict is never
 * weaker than the old default. ANC001 and ANC003 fail only for a link accepted as
 * `reviewed-exact`; the source decides that per link.
 */
export const V047_ERROR_CODES = Object.freeze(['ANC001', 'ANC003', 'ANC005', 'API004', 'DLK005', 'DRF001', 'DRF002', 'EVD001', 'EVD002', 'OWN007', 'REQ001', 'STR001', 'STR002']);

/**
 * Possible secrets (SEC001 to SEC006). Under strict, one in product code fails by default
 * (specs/116-product-secrets-fail, the maintainer's rule of 2026-11-12: strict is the default,
 * opt-out, not opt-in); `"enforcement": { "mode": "strict", "productSecrets": "warn" }` opts out.
 * One in a test path stays a warning (spec 097).
 */
export const PRODUCT_SECRET_CODE = /^SEC00[1-6]$/;
export const PRODUCT_SECRET_LEVELS = Object.freeze(['fail', 'warn']);

/** Validators the 0.47.0 defaults left off: strict turns them on, and their intrinsic errors start as warnings. */
export const OFF_BY_DEFAULT_VALIDATORS = Object.freeze(['security', 'architecture']);

/**
 * The off-by-default validators whose intrinsic errors strict demotes for this project:
 * those the merged configuration (defaults, then the profile, then `.docguard.json`) does
 * not turn on. A project that set `"security": true`, or chose a profile that does, made
 * that choice, and strict must never be weaker than standard for it.
 * @implements docguard.field-report-fixes#FR-001
 * @param {object|null} config the merged configuration
 * @returns {Set<string>}
 */
export function demotedValidators(config) {
  const switches = config?.validators || {};
  return new Set(OFF_BY_DEFAULT_VALIDATORS.filter(key => switches[key] !== true));
}

/**
 * What `resolveFindingEnforcement` needs under strict (FR-008): the closed list, the
 * validators whose errors are demoted (only those the project did not turn on,
 * docguard.field-report-fixes#FR-001), and the gating codes. With `enforcement.asOf`
 * set, a gating code the table lists under a later release is not gating yet; it is
 * returned in `pendingCodes` so the report can say so (FR-013).
 *
 * @param {{ gating?: Iterable<string>, additions?: object, enforcement?: object, runningVersion?: string }} [input]
 * @implements docguard.product-secrets-fail#FR-002
 */
export function strictFindingContext({ gating = [], additions = STRICT_ADDITIONS, enforcement = null, runningVersion = null, config = null } = {}) {
  const asOf = enforcement?.asOf ?? null;
  const active = new Set();
  const pendingCodes = [];
  for (const code of gating) {
    const line = codeAddedIn(code, additions);
    if (asOf && line && compareLines(line, asOf) > 0) pendingCodes.push(code);
    else active.add(code);
  }
  return { closed: new Set(V047_ERROR_CODES), offByDefault: demotedValidators(config), testPathOnly: new Set(OFF_BY_DEFAULT_VALIDATORS), gating: active, pendingCodes: pendingCodes.sort(), runningVersion,
    // docguard.product-secrets-fail#FR-001: a product-code secret fails unless the project opted out.
    productSecrets: enforcement?.productSecrets || 'fail' };
}

/**
 * What strict mode reports for one run, from the validator results after
 * verdicts, the baseline and finding severities are final.
 *
 * A validator that applies and did not examine everything is sorted by what the
 * project can do about it (FR-007 as amended):
 *   - `unexamined`, which makes the run exit 4: it performed zero checks and its
 *     cause is `needs-declaration` or `needs-content` (a declaration or a document
 *     the project can write), or it could not observe at all (`blocked`, or
 *     `inconclusive` with zero checks).
 *   - `couldNotRead`, which never changes the exit code: it performed at least one
 *     check and could not observe the rest (a partial `inconclusive`: unreadable
 *     routes, an optional parser that is absent), or its cause is
 *     `layout-not-recognized`, a limit of DocGuard and not a gap in the project, or
 *     `history-unavailable`, a shallow checkout that does not carry the git history
 *     the check reads (added 2026-11-13), or `language-not-supported`, a document or
 *     validator in a language DocGuard has no rules for (spec 104): reported with the
 *     language and the fix, never blocking and never dropped.
 *     `--fail-on-inconclusive` and `requiredChecks` keep their own rules.
 *
 * `gating` is the findings that fail the build, by code (Stage A: exactly the
 * findings that resolve to error today; FR-008/FR-009 narrow it in Stage B).
 * `pending` stays empty until `asOf` is honored (FR-013, Stage B), and `newIn`
 * stays null until the strict-additions table exists (FR-012, Stage B).
 *
 * @param {object[]} results validator results carrying `verdict`
 * @param {{ baselineSuppressed?: number, lite?: boolean }} [extra]
 */
export function buildStrictReport(results, {
  baselineSuppressed = 0, lite = false, markers = [], enforcement = null, additions = STRICT_ADDITIONS,
  runningVersion = null, pendingCodes = [], ignoredDisabled = [],
} = {}) {
  const asOf = enforcement?.asOf ?? null;
  const pending = [];
  // The N/A marker reader already parses owner and expires (spec 084); an expired or
  // unreadable marker declares nothing, so it never made a result `declared N/A`.
  const markerFor = key => markers.find(m => m.key === key && m.known && !m.metadataProblem && !(m.expires && m.expires < new Date().toISOString().slice(0, 10)));
  const unexamined = [];
  const couldNotRead = [];
  const waived = [];
  const gatingByCode = new Map();
  for (const r of results) {
    if (typeof r.note === 'string' && r.note.startsWith('declared N/A')) {
      // The result carries only the note string; owner and expires come from the marker reader.
      const m = markerFor(r.key);
      waived.push({ validator: r.key, reason: r.note.replace(/^declared N\/A:?\s*/, '') || null, owner: m?.owner ?? null, expires: m?.expires ?? null });
    }
    for (const f of r.findings || []) {
      if (f.effectiveSeverity === 'error') gatingByCode.set(f.code, (gatingByCode.get(f.code) || 0) + 1);
    }
    if (r.key === 'requiredChecks') continue;
    if (r.verdict !== 'empty' && r.verdict !== 'inconclusive' && r.verdict !== 'blocked') continue;
    const cause = EMPTY_CAUSES.includes(r.emptyCause) ? r.emptyCause : null;
    const reason = r.applicability?.reason || null;
    // What a project can resolve blocks; what only DocGuard can resolve (a layout it does not read) and what
    // was partly examined (at least one check ran) is reported and leaves the exit code alone.
    const partial = r.verdict === 'inconclusive' && performedChecks(r) >= 1;
    const unreadLayout = r.verdict === 'empty' && cause === 'layout-not-recognized';
    // A shallow checkout hides the history the check reads: a property of the checkout, not of the project's documents.
    const noHistory = r.verdict === 'empty' && cause === 'history-unavailable';
    // A validator that read documents and judged none for their language (spec 104 FR-019): a limit of DocGuard, not a gap in the project.
    const unreadLanguage = r.verdict === 'empty' && cause === LANGUAGE_NOT_SUPPORTED;
    const unclassified = r.verdict === 'empty' && cause !== 'needs-declaration' && cause !== 'needs-content';
    if (partial || unreadLayout || noHistory || unreadLanguage || unclassified) {
      couldNotRead.push({
        validator: r.key, name: r.name || r.key, verdict: r.verdict, cause, reason,
        ...((noHistory || unreadLanguage) && typeof r.howToConfigure === 'string' && r.howToConfigure ? { howToConfigure: r.howToConfigure } : {}),
        ...(Array.isArray(r.layouts) && r.layouts.length ? { layouts: r.layouts } : {}),
      });
      continue;
    }
    // FR-012/FR-013: when the table lists this validator, say when it joined; with `asOf` set, one that
    // joined after it is reported as pending and does not count.
    const line = validatorAddedIn(r.key, additions);
    if (asOf && line && compareLines(line, asOf) > 0) {
      pending.push({ kind: 'validator', validator: r.key, name: r.name || r.key, since: line, verdict: r.verdict, cause, reason });
      continue;
    }
    unexamined.push({
      validator: r.key,
      name: r.name || r.key,
      verdict: r.verdict,
      cause,
      reason,
      howToConfigure: typeof r.howToConfigure === 'string' && r.howToConfigure ? r.howToConfigure : null,
      newIn: line && isNewIn(line, runningVersion) ? line : null,
      blocking: !lite,
    });
  }
  for (const r of results) addUnexaminedDocuments({ unexamined, couldNotRead, pending }, r, { lite, asOf, additions, runningVersion });
  for (const code of pendingCodes) {
    const count = results.reduce((n, r) => n + (r.findings || []).filter(f => f.code === code).length, 0);
    if (count > 0) pending.push({ kind: 'code', code, since: codeAddedIn(code, additions), count });
  }
  return {
    evaluated: !lite,
    unexamined,
    couldNotRead,
    blocking: [...new Set(unexamined.filter(u => u.blocking).map(u => u.validator))],
    gating: [...gatingByCode].map(([code, count]) => {
      const line = codeAddedIn(code, additions);
      return { code, count, ...(line && isNewIn(line, runningVersion) ? { newIn: line } : {}) };
    }).sort((a, b) => a.code.localeCompare(b.code)),
    pending,
    ignoredDisabled,
    waived,
    baselined: baselineSuppressed,
  };
}

/**
 * A validator that examines many documents can report the ones it did not
 * examine (`unexaminedDocuments`: `{ path, cause, blocking, reason,
 * howToConfigure }`, Freshness under FR-021) while it performed real checks on
 * the rest. FR-007's zero-check rule is per validator; this is the same rule per
 * document.
 *   - A `blocking` document is one the project can resolve (cause
 *     `needs-declaration` or `needs-content`): it blocks like an unexamined
 *     validator, and `performed` keeps the true count. One entry per validator
 *     key in `unexamined`: when the validator is itself unexamined, the documents
 *     join its entry. A waived validator and a `--changed-only` run do not block.
 *   - A non-blocking document (the project may not own it) goes to
 *     `couldNotRead`, one entry per validator key, and never changes the exit code.
 *   - A `history-unavailable` document (a shallow checkout hides the history its review
 *     point needs) goes to `couldNotRead` too, with the fetch-the-history fix; it joins the
 *     validator's own `history-unavailable` entry when there is one.
 * Each entry's cause is its first document's (the validator orders them); its
 * reason names up to three documents, then a count, and the first reason of
 * each cause; its fix is the first document's step of each cause.
 */
function addUnexaminedDocuments({ unexamined, couldNotRead, pending }, r, { lite, asOf, additions, runningVersion }) {
  const docs = Array.isArray(r.unexaminedDocuments)
    ? r.unexaminedDocuments.filter(d => d && typeof d.path === 'string' && (d.cause === 'needs-declaration' || d.cause === 'needs-content' || d.cause === 'history-unavailable' || d.cause === LANGUAGE_NOT_SUPPORTED))
    : [];
  if (docs.length === 0) return;
  if (typeof r.note === 'string' && r.note.startsWith('declared N/A')) return;
  const summary = list => {
    const names = list.slice(0, 3).map(d => d.path).join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '');
    const firstOfEach = list.filter((d, i) => list.findIndex(x => x.cause === d.cause) === i);
    return {
      names,
      reasons: firstOfEach.map(d => d.reason).filter(Boolean).join('. '),
      fix: firstOfEach.map(d => d.howToConfigure).filter(Boolean).join(' ') + (list.length > firstOfEach.length ? ' (one review per document)' : ''),
    };
  };
  const noHistory = docs.filter(d => d.cause === 'history-unavailable');
  // A document in a language DocGuard has no rules for never blocks, whatever its `blocking` says (spec 104 FR-019).
  const unsupportedLanguage = docs.filter(d => d.cause === LANGUAGE_NOT_SUPPORTED);
  const ordinary = docs.filter(d => d.cause !== 'history-unavailable' && d.cause !== LANGUAGE_NOT_SUPPORTED);
  const blocking = ordinary.filter(d => d.blocking !== false);
  const listed = ordinary.filter(d => d.blocking === false);
  if (blocking.length) {
    const { names, reasons, fix } = summary(blocking);
    const reason = `${blocking.length} document(s) not examined: ${names}. ${reasons}`;
    // FR-012/FR-013, as for a validator's own entry: the table says when the validator joined strict;
    // with `asOf` set before that, its documents are held back as pending and do not count.
    const line = validatorAddedIn(r.key, additions);
    const held = pending.find(p => p.kind === 'validator' && p.validator === r.key);
    if (held || (asOf && line && compareLines(line, asOf) > 0)) {
      if (held) held.documents = blocking.map(d => d.path);
      else pending.push({ kind: 'validator', validator: r.key, name: r.name || r.key, since: line, verdict: r.verdict, cause: blocking[0].cause, reason, documents: blocking.map(d => d.path) });
    } else if (unexamined.find(u => u.validator === r.key)) {
      const existing = unexamined.find(u => u.validator === r.key);
      existing.documents = blocking.map(d => d.path);
      existing.reason = [existing.reason, reason].filter(Boolean).join(' ');
      existing.howToConfigure = [existing.howToConfigure, fix].filter(Boolean).join(' ');
    } else {
      unexamined.push({
        validator: r.key, name: r.name || r.key, verdict: r.verdict, cause: blocking[0].cause, reason, howToConfigure: fix,
        documents: blocking.map(d => d.path), newIn: line && isNewIn(line, runningVersion) ? line : null, blocking: !lite,
      });
    }
  }
  if (noHistory.length) {
    const { names, reasons, fix } = summary(noHistory);
    const existing = couldNotRead.find(c => c.validator === r.key && c.cause === 'history-unavailable');
    if (existing) {
      existing.documents = noHistory.map(d => d.path);
      existing.reason = [existing.reason?.replace(/\.?$/, '.'), `Not examined: ${names}.`].filter(Boolean).join(' ');
    } else {
      couldNotRead.push({
        validator: r.key, name: r.name || r.key, verdict: r.verdict, cause: 'history-unavailable',
        reason: `${noHistory.length} document(s) not examined because this checkout is a shallow clone: ${names}. ${reasons}`,
        howToConfigure: fix, documents: noHistory.map(d => d.path),
      });
    }
  }
  if (unsupportedLanguage.length) {
    const { names, reasons, fix } = summary(unsupportedLanguage);
    const tags = [...new Set(unsupportedLanguage.map(d => d.tag || d.language).filter(Boolean))];
    const row = {
      validator: r.key, name: r.name || r.key, verdict: r.verdict, cause: LANGUAGE_NOT_SUPPORTED,
      reason: `${unsupportedLanguage.length} document(s) not judged because of their language${tags.length ? ` ("${tags.join('", "')}")` : ''}: ${names}. ${reasons}`,
      howToConfigure: fix, documents: unsupportedLanguage.map(d => d.path),
      ...(tags.length ? { language: tags.join(', ') } : {}),
    };
    // One row per validator: a validator that is empty for the cause already has its row, and the documents join it.
    const existing = couldNotRead.find(c => c.validator === r.key && c.cause === LANGUAGE_NOT_SUPPORTED);
    if (existing) {
      existing.documents = row.documents;
      if (!existing.reason?.includes(unsupportedLanguage[0].path)) existing.reason = [existing.reason?.replace(/\.?$/, '.'), `Not judged: ${names}.`].filter(Boolean).join(' ');
      if (row.language) existing.language = row.language;
      if (!existing.howToConfigure) existing.howToConfigure = row.howToConfigure;
    } else couldNotRead.push(row);
  }
  if (listed.length) {
    const { names, reasons, fix } = summary(listed);
    couldNotRead.push({
      validator: r.key, name: r.name || r.key, verdict: r.verdict, cause: listed[0].cause,
      reason: `${listed.length} document(s) whose ownership is not established: ${names}. ${reasons}`,
      howToConfigure: fix, documents: listed.map(d => d.path),
    });
  }
}

/** The waiver form every strict failure points at (spec 084). */
export const WAIVER_FORM = '<!-- docguard:validator <key> n/a — <reason> owner:<@handle> expires:<YYYY-MM-DD> -->';

/**
 * The first line of a strict row. A row for documents a validator left
 * unexamined (FR-021) names the documents, never the validator's verdict: the
 * validator may have passed on everything else, and "Freshness is pass" on a
 * row that blocks the run reads as a contradiction (T028a).
 */
export function strictRowHeadline(u) {
  const cause = u.cause ? ` (${u.cause})` : '';
  const newIn = u.newIn ? ` — new in v${u.newIn}` : '';
  return u.documents?.length
    ? `${u.name} did not examine ${u.documents.length} document(s)${cause}${newIn}`
    : `${u.name} is ${u.verdict}${cause}${newIn}`;
}

/** One blocking row as the Adopt block and `docguard upgrade` print it: the headline, then why and the fix. */
export function strictRowLines(u) {
  const lines = [`  • ${strictRowHeadline(u)}`];
  if (u.documents?.length) {
    if (u.reason) lines.push(`      ${u.reason}`);
    if (u.howToConfigure) lines.push(`      ${u.howToConfigure}`);
    return lines;
  }
  const fix = u.howToConfigure || u.reason;
  if (fix) lines.push(`      ${fix}`);
  return lines;
}

/**
 * The "Adopt" block of FR-014, as lines of text without color: the fix per
 * unexamined validator, the command that records existing findings, the
 * waiver form, and the key that selects the lower mode, in that order.
 */
export function adoptLines(strict) {
  const lines = ['Adopt — what strict found and how to resolve each item:'];
  for (const u of strict.unexamined.filter(u => u.blocking)) lines.push(...strictRowLines(u));
  const gatingTotal = strict.gating.reduce((n, g) => n + g.count, 0);
  if (gatingTotal > 0) {
    lines.push(`  Record the ${gatingTotal} existing finding(s) that fail the build (new ones of the same code still fail):`);
    lines.push('      docguard guard --update-baseline');
  }
  lines.push('  Waive a validator that does not apply, with a reason, an owner and an expiry:');
  lines.push(`      ${WAIVER_FORM}`);
  lines.push('  Choose the lower mode on purpose:');
  lines.push('      "enforcement": "standard"   (in .docguard.json)');
  return lines;
}

/**
 * The "could not read" block that follows the Adopt block: each validator that
 * applies and could not look at everything, with what it missed and, for an
 * unread layout, the layouts it does read. Empty when there is nothing to say.
 */
export function couldNotReadLines(strict) {
  const items = strict?.couldNotRead || [];
  if (items.length === 0) return [];
  const lines = ['DocGuard could not read: (reported only; this does not change the exit code)'];
  for (const u of items) {
    if (u.cause === LANGUAGE_NOT_SUPPORTED) {
      // One line per validator: the count, the language, the documents and the fix, never one per document.
      const docs = u.documents?.length ? `${u.documents.length} document(s) not judged` : 'nothing judged';
      const names = u.documents?.length ? `: ${u.documents.slice(0, 3).join(', ')}${u.documents.length > 3 ? ` and ${u.documents.length - 3} more` : ''}` : '';
      lines.push(`  • ${u.name}: ${docs} (${LANGUAGE_NOT_SUPPORTED}${u.language ? `, docs.language "${u.language}"` : ''})${names}.${u.howToConfigure ? ` ${u.howToConfigure}` : ''}`);
      continue;
    }
    lines.push(`  • ${strictRowHeadline({ ...u, newIn: null })}`);
    if (u.reason) lines.push(`      ${u.reason}`);
    if (u.layouts?.length) lines.push(`      It reads: ${u.layouts.join('; ')}`);
    if ((u.documents?.length || u.cause === 'history-unavailable') && u.howToConfigure) lines.push(`      ${u.howToConfigure}`);
  }
  return lines;
}

/**
 * The summary lines strict adds after the verdict counts: `validators: false` entries it
 * did not honor (FR-003, on every run) and items held back by `asOf` (FR-013).
 */
export function strictSummaryLines(strict) {
  const lines = [];
  const ignored = strict?.ignoredDisabled || [];
  if (ignored.length > 0) {
    lines.push(`Not honored under strict (these validators run): "validators": false for ${ignored.join(', ')}`);
    lines.push('  Switch one off on purpose with a reasoned waiver (<!-- docguard:validator <key> n/a — <reason> owner:<@handle> expires:<YYYY-MM-DD> -->) or choose "enforcement": "standard".');
  }
  // docguard.field-report-fixes#FR-002: a demoted product secret is said, not only counted.
  const secrets = strict?.demotedProductSecrets || 0;
  if (secrets > 0) {
    lines.push(`${secrets} possible secret${secrets === 1 ? '' : 's'} in product code ${secrets === 1 ? 'is a warning' : 'are warnings'} under strict, because "enforcement" sets "productSecrets": "warn" in .docguard.json.`);
    lines.push('  Remove "productSecrets" to make them fail, which is the default.');
  }
  const pending = strict?.pending || [];
  if (pending.length > 0) {
    lines.push('Pending (strict since a later release; reported only, this does not change the exit code):');
    for (const p of pending) lines.push(`  • ${p.kind === 'code' ? `${p.code} (${p.count} finding(s))` : p.name || p.validator} — strict since v${p.since}`);
  }
  return lines;
}

/** True when this run's exit code is decided by strict (an unexamined blocking validator). */
export function strictBlocks(data) {
  return (data?.strict?.blocking?.length || 0) > 0;
}

/** The words `outcome` takes in guard JSON, one per exit path (docguard.field-report-fixes#FR-011). */
export const GUARD_OUTCOMES = Object.freeze(['pass', 'warnings', 'errors', 'not-initialized', 'unexamined', 'undecided']);

/**
 * The exit decision of one guard run: the code the process exits with and the word for why.
 * Every output format sets the process exit code from this function, and the JSON carries
 * both fields, so a consumer that stores only stdout reaches the same decision.
 *   1 errors · 3 not-initialized (errors, and no .docguard.json) · 4 unexamined (strict) or
 *   undecided (`--fail-on-inconclusive`, `requiredChecks`) · 2 warnings · 0 pass
 * @implements docguard.field-report-fixes#FR-011
 * @param {object} data the guard result (effective counts, `strict`, `validators`, `requiredChecks`)
 * @param {{ uninitialised?: boolean, failOnInconclusive?: boolean }} [opts]
 * @returns {{ exitCode: 0|1|2|3|4, outcome: string }}
 */
export function guardExitDecision(data, { uninitialised = false, failOnInconclusive = false, failOnWarning = false, warningsExitZero = false } = {}) {
  if ((data?.effectiveErrors || 0) > 0) return uninitialised ? { exitCode: 3, outcome: 'not-initialized' } : { exitCode: 1, outcome: 'errors' };
  if (failOnWarning && (data?.effectiveWarnings || 0) > 0) return { exitCode: 1, outcome: 'errors' };
  const undecided = (data?.validators || []).some(v => v.verdict === 'inconclusive' || v.verdict === 'blocked');
  if ((failOnInconclusive && undecided) || (data?.requiredChecks?.undecided || []).length > 0) return { exitCode: 4, outcome: 'undecided' };
  if (strictBlocks(data)) return { exitCode: 4, outcome: 'unexamined' };
  if ((data?.effectiveWarnings || 0) > 0) return { exitCode: warningsExitZero ? 0 : 2, outcome: 'warnings' };
  return { exitCode: 0, outcome: 'pass' };
}

/**
 * Every cause that blocks this guard run, in a fixed order: `errors`, `unexamined` (strict: an applicable
 * validator examined nothing), `undecided` (`--fail-on-inconclusive` or `requiredChecks`). Empty when the run
 * passes or only warns. `outcome` names the first; this lists them all (docguard.lifecycle-visibility#FR-006).
 * @implements docguard.lifecycle-visibility#FR-006
 */
export function guardBlockedBy(data, { failOnInconclusive = false, failOnWarning = false } = {}) {
  const out = [];
  if ((data?.effectiveErrors || 0) > 0 || (failOnWarning && (data?.effectiveWarnings || 0) > 0)) out.push('errors');
  if (strictBlocks(data)) out.push('unexamined');
  const undecided = (data?.validators || []).some(v => v.verdict === 'inconclusive' || v.verdict === 'blocked');
  if ((failOnInconclusive && undecided) || (data?.requiredChecks?.undecided || []).length > 0) out.push('undecided');
  return out;
}
