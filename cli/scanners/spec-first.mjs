/**
 * Spec-first change gate — does this change name the spec that governs it?
 *
 * Spec: specs/015-spec-first-gate (docguard.spec-first-gate).
 *
 * Validators evaluate a tree, so none of them can notice the spec that was
 * never written. This evaluates a change: the paths it touched since the merge
 * base, the commit messages in that range, and an optional description (a PR
 * body, passed as a file so an untrusted body never reaches a shell). A
 * governed change passes only with a reference that resolves to a real spec,
 * or a declared exemption with a reason. Every Git failure is inconclusive —
 * never a pass.
 *
 * @implements docguard.spec-first-gate#FR-001
 * @implements docguard.spec-first-gate#FR-002
 * @implements docguard.spec-first-gate#FR-003
 * @implements docguard.spec-first-gate#FR-004
 * @implements docguard.spec-first-gate#FR-005
 * @implements docguard.first-spec-preflight#FR-008
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getDiffSnapshot } from '../shared-git.mjs';
import { globMatch } from '../shared-ignore.mjs';
import { readSpecRegistry } from './spec-registry.mjs';
import { recordedPathIds, resolveSpecId } from './spec-ids.mjs';
import { checkReferences, referenceRules } from './spec-references.mjs';
import { specRootConfig, specRootOf, specRoots } from '../shared-spec-roots.mjs';

export const DEFAULT_EXEMPT_KINDS = ['release', 'deps', 'typo', 'test-only'];
const MIN_REASON = 10;
const SPEC_PATH_RE = /\bspecs\/([0-9]{3,}[a-z0-9._-]*)/gi;
const SPEC_ID_RE = /\b([a-z0-9][a-z0-9_-]*(?:\.[a-z0-9][a-z0-9_-]*)+)\b/gi;
// `Spec: acme.x`, `**Spec ID**: \`acme.x\``: a word written as a reference.
// Only these are reported when unresolved; any dotted word (a file name, a
// version) has the Spec ID shape, so unlabelled ones would be noise.
const LABELLED_ID_RE = /\bSpec(?:[ \t]+ID)?\b[*_]*[ \t]*:[*_]*[ \t]*`?([a-z0-9][a-z0-9_-]*(?:\.[a-z0-9][a-z0-9_-]*)+)`?/gi;
const EXEMPT_RE = /^\s*Spec-Exempt:\s*([A-Za-z-]+)\s*[—–-]+\s*(.*)$/gim;
const DEFAULT_TEST_RE = /(^|\/)(tests?|__tests__)\/|\.(test|spec)\.[^/]+$|_test\.[^/]+$|(^|\/)test_[^/]*\.py$/;

function git(projectDir, args) {
  return execFileSync('git', args, {
    cwd: projectDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000, maxBuffer: 8 * 1024 * 1024,
  }).trim();
}

/**
 * Read the change between the merge base of `since` and HEAD.
 * @returns {{ status: 'ok'|'inconclusive', reason: string|null, base: string|null, paths: string[], messages: string }}
 */
export function collectChange(projectDir, since) {
  const empty = { base: null, paths: [], messages: '' };
  if (!since) return { status: 'inconclusive', reason: 'A base revision is required (--since <ref>).', ...empty };
  let base;
  try {
    base = git(projectDir, ['merge-base', since, 'HEAD']);
  } catch {
    return { status: 'inconclusive', reason: `No merge base between ${since} and HEAD (unknown ref or shallow history).`, ...empty };
  }
  const snapshot = getDiffSnapshot(projectDir, base);
  // Only the path inventory matters here. getDiffSnapshot sets commitCount
  // after the inventory completes within budget, so a numeric count with a
  // failed status means the *patch* overflowed — the inventory is still whole.
  const inventoryComplete = snapshot.status === 'ok' || Number.isSafeInteger(snapshot.commitCount);
  if (!inventoryComplete) {
    return { status: 'inconclusive', reason: snapshot.reason || `Changed-path inventory ${snapshot.status}.`, ...empty, base };
  }
  const paths = [...new Set(snapshot.changedFiles.flatMap(f => [f.newPath, f.oldPath]).filter(Boolean))];
  let messages;
  try {
    messages = git(projectDir, ['log', '--format=%B%x00', `${base}..HEAD`]);
  } catch {
    return { status: 'inconclusive', reason: 'Commit messages in the range could not be read.', base, paths, messages: '' };
  }
  return { status: 'ok', reason: null, base, paths, messages };
}

/**
 * Existing spec directories (full project-relative paths) and the spec IDs they
 * (or the registry) declare, under every spec root (docguard.spec-roots#FR-004).
 */
export function specInventory(projectDir, config = {}) {
  const dirs = new Set();
  const ids = new Map();
  const roots = specRoots(projectDir, config, 'legacy');
  const registry = readSpecRegistry(projectDir);
  const recorded = recordedPathIds(registry);
  for (const root of roots) {
    if (!existsSync(root.abs)) continue;
    let entries = [];
    try { entries = readdirSync(root.abs, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const specFile = resolve(root.abs, entry.name, 'spec.md');
      if (!existsSync(specFile)) continue;
      const dir = `${root.rel}/${entry.name}`;
      dirs.add(dir);
      try {
        const id = resolveSpecId({ projectDir, config, relPath: `${dir}/spec.md`, content: readFileSync(specFile, 'utf8'), recorded: recorded.get(`${dir}/spec.md`) }).id;
        if (id) ids.set(id.toLowerCase(), dir);
      } catch { /* unreadable spec: its directory still counts */ }
    }
  }
  for (const spec of registry.value?.specs || []) {
    if (spec?.specId && !ids.has(spec.specId.toLowerCase())) ids.set(spec.specId.toLowerCase(), spec.path || spec.specId);
  }
  return { dirs, ids, roots: roots.map(root => root.rel), configured: specRootConfig(config).configured };
}

const escapeRe = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function isGoverned(path, config, roots = ['specs']) {
  const patterns = config?.specFirst?.paths;
  if (Array.isArray(patterns) && patterns.length > 0) return globMatch(path, patterns);
  if (/\.md$/i.test(path) || roots.some(root => path.startsWith(`${root}/`))) return false;
  if (DEFAULT_TEST_RE.test(path)) return false;
  if (Array.isArray(config?.testPatterns) && globMatch(path, config.testPatterns)) return false;
  return true;
}

/**
 * Classify a change. Pure given its inputs.
 * @returns {{ status: 'covered'|'exempt'|'not-governed'|'uncovered', governed: string[],
 *   references: {kind: string, value: string, spec: string}[], unresolved: string[],
 *   exemption: {kind: string, reason: string}|null, invalidExemptions: {kind: string, reason: string, problem: string}[],
 *   allowedKinds: string[] }}
 */
export function classifySpecFirst({ paths, text, config, inventory }) {
  const allowedKinds = (Array.isArray(config?.specFirst?.exemptKinds) && config.specFirst.exemptKinds.length
    ? config.specFirst.exemptKinds : DEFAULT_EXEMPT_KINDS).map(k => String(k).toLowerCase());
  // An inventory built before spec roots names bare folder names under `specs/`.
  const roots = inventory.roots || ['specs'];
  const dirs = inventory.roots ? inventory.dirs : new Set([...inventory.dirs].map(d => (d.includes('/') ? d : `specs/${d}`)));
  const governed = paths.filter(p => isGoverned(p, config, roots)).sort();

  const references = [];
  const unresolved = [];
  const seen = new Set();
  const add = (kind, value, spec) => {
    const key = `${kind}:${value}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (spec) references.push({ kind, value, spec });
    else unresolved.push(value);
  };

  for (const p of paths) {
    const found = specRootOf(p, roots.map(rel => ({ rel })));
    if (found && p.length > found.dir.length && dirs.has(found.dir)) add('edited', found.dir, found.dir);
  }
  if (!inventory.configured) {
    for (const m of text.matchAll(SPEC_PATH_RE)) {
      const dir = m[1].replace(/[.]+$/, '');
      add('path', `specs/${dir}`, dirs.has(`specs/${dir}`) ? `specs/${dir}` : null);
    }
  } else {
    // docguard.spec-roots#FR-004: a reference names the folder under one of the configured roots.
    for (const root of roots) {
      const re = new RegExp(`(?<![\\w./-])${escapeRe(root)}\\/([0-9]{3,}[a-z0-9._-]*)`, 'gi');
      for (const m of text.matchAll(re)) {
        const dir = `${root}/${m[1].replace(/[.]+$/, '')}`;
        add('path', dir, dirs.has(dir) ? dir : null);
      }
    }
  }
  for (const m of text.matchAll(SPEC_ID_RE)) {
    const spec = inventory.ids.get(m[1].toLowerCase());
    if (spec) add('id', m[1], spec);
  }
  for (const m of text.matchAll(LABELLED_ID_RE)) {
    if (!inventory.ids.has(m[1].toLowerCase())) add('id', m[1], null);
  }

  let exemption = null;
  const invalidExemptions = [];
  for (const m of text.matchAll(EXEMPT_RE)) {
    const kind = m[1].toLowerCase();
    const reason = m[2].trim();
    if (!allowedKinds.includes(kind)) invalidExemptions.push({ kind, reason, problem: 'unknown kind' });
    else if (reason.length < MIN_REASON) invalidExemptions.push({ kind, reason, problem: `reason shorter than ${MIN_REASON} characters` });
    else if (!exemption) exemption = { kind, reason };
  }

  let status;
  if (governed.length === 0) status = 'not-governed';
  else if (references.length > 0) status = 'covered';
  else if (exemption) status = 'exempt';
  else status = 'uncovered';
  return { status, governed, references, unresolved, exemption, invalidExemptions, allowedKinds };
}

/** Collect the change and classify it. */
export function checkSpecFirst(projectDir, config, { since, messageText = '' } = {}) {
  const change = collectChange(projectDir, since);
  if (change.status !== 'ok') {
    // docguard.required-references#FR-006: every exit path carries the same fields.
    return { command: 'specs require', status: 'inconclusive', reason: change.reason, since, base: change.base, changed: 0,
      governed: [], references: [], unresolved: [], exemption: null, invalidExemptions: [], allowedKinds: [],
      referenceChecks: [], missingReferences: [], unresolvedReferences: [], trace: { specIds: [], requirementIds: [], workItems: {}, tests: [] } };
  }
  const text = `${messageText}\n${change.messages}`;
  const inventory = specInventory(projectDir, config);
  const result = classifySpecFirst({ paths: change.paths, text, config, inventory });
  const trace = traceRow(projectDir, text, result, inventory);
  // docguard.required-references#FR-002: each configured kind is required as well as the spec.
  const { rules, problems } = referenceRules(config);
  if (problems.length) {
    return { command: 'specs require', since, base: change.base, changed: change.paths.length, ...result,
      status: 'inconclusive', reason: `specFirst.references is not usable: ${problems.join('; ')}.`, referenceChecks: [], missingReferences: [], unresolvedReferences: [], trace };
  }
  const referenceChecks = result.governed.length ? checkReferences(projectDir, rules, text) : [];
  for (const check of referenceChecks) trace.workItems[check.kind] = check.ids;
  const failure = referenceChecks.find(check => check.failure);
  const missingReferences = referenceChecks.filter(check => !check.satisfied).map(check => check.kind);
  const unresolvedReferences = referenceChecks.flatMap(check => check.unresolved.map(id => {
    const refused = check.refused.find(r => r.id === id);
    return { kind: check.kind, id, ...(refused ? { reason: refused.reason } : {}) };
  }));
  let { status } = result;
  let reason = null;
  if (failure) { status = 'inconclusive'; reason = failure.failure; } else if (missingReferences.length && ['covered', 'exempt'].includes(status)) status = 'uncovered';
  return { command: 'specs require', since, base: change.base, reason, changed: change.paths.length, ...result, status, referenceChecks, missingReferences, unresolvedReferences, trace };
}

/**
 * One trace row for the range: the Spec IDs and requirement IDs the text
 * cites, the work items (filled per kind by the reference checks), and the
 * tests that carry `@req` for each cited requirement.
 * @implements docguard.required-references#FR-005
 */
function traceRow(projectDir, text, result, inventory) {
  const registry = readSpecRegistry(projectDir).value?.specs || [];
  const byDir = new Map(registry.map(entry => [entry.path.replace(/\/spec\.md$/, ''), entry.specId]));
  const specIds = new Set();
  for (const ref of result.references) {
    if (ref.kind === 'id') specIds.add(ref.value.toLowerCase());
    else if (byDir.has(ref.spec)) specIds.add(byDir.get(ref.spec));
  }
  const known = new Set(registry.map(entry => entry.specId).concat([...inventory.ids.keys()]));
  const requirementIds = new Set();
  for (const m of text.matchAll(/\b([a-z0-9][a-z0-9_-]*(?:\.[a-z0-9][a-z0-9_-]*)+)#([A-Z][A-Z0-9]*-\d+)\b/g)) {
    if (!known.has(m[1])) continue;
    specIds.add(m[1]);
    requirementIds.add(`${m[1]}#${m[2]}`);
  }
  const tests = [];
  for (const entry of registry) {
    for (const evidence of entry.observed?.testEvidence || []) {
      const id = `${entry.specId}#${evidence.requirementId}`;
      if (requirementIds.has(id)) tests.push({ requirementId: id, file: evidence.file, line: evidence.line });
    }
  }
  tests.sort((a, b) => a.requirementId.localeCompare(b.requirementId) || a.file.localeCompare(b.file) || a.line - b.line);
  return { specIds: [...specIds].sort(), requirementIds: [...requirementIds].sort(), workItems: {}, tests };
}
