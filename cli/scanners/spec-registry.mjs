/**
 * Deterministic Spec Kit lifecycle registry projection.
 *
 * Specs own requirement prose. The registry owns reviewed lifecycle metadata
 * and regenerates only observable facts, so a refresh cannot silently rewrite
 * intent or declare work complete.
 * @implements docguard.document-lifecycle#FR-013
 * @implements docguard.document-lifecycle#FR-016
 * @implements docguard.as-built-specs#FR-004
 * @implements docguard.first-spec-preflight#FR-001
 * @implements docguard.first-spec-preflight#FR-002
 * @implements docguard.first-spec-preflight#FR-003
 * @implements docguard.first-spec-preflight#FR-004
 */

import { cachedInRun } from '../run-context.mjs';
import { resolveStatePath } from '../shared-state-paths.mjs';
import { contentMatchesEntry, parseSpecId, resolveSpecId } from './spec-ids.mjs';
export { parseSpecId };
import { runGit } from '../shared-git.mjs';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, relative, resolve, sep } from 'node:path';
import { detectSpecKit } from './speckit.mjs';
import { readRetirementManifest } from './retirement-manifest.mjs';
import { collectRequirementIdsFromContent, requirementPatterns } from '../shared-requirements.mjs';
import { walkFiles } from '../shared-ignore.mjs';
import { isTestSource, scanImplementationFilesForReferences, scanTestFilesForReferences } from './requirement-evidence.mjs';

export const SPEC_REGISTRY_PATH = '.docguard-specs.json';
export const SPEC_REGISTRY_SCHEMA_VERSION = 2;
export const SPEC_REGISTRY_SCHEMA_URL = 'https://raccioly.github.io/docguard/schemas/docguard-specs.schema.json';

const SPEC_ID_RE = /^[a-z0-9][a-z0-9._-]{2,127}$/;
const APPROVAL = new Set(['draft', 'approved', 'rejected']);
const DELIVERY = new Set(['planned', 'in_progress', 'implemented', 'verified', 'released']);
const CONTEXT = new Set(['current', 'retired']);
const RETIREMENT = new Set([null, 'completed', 'superseded', 'abandoned']);
const STORAGE = new Set(['working_tree', 'git_history']);
const PERSISTENCE = new Set([null, 'flow_back', 'flow_forward', 'living']);
/** The values a person may record (docguard.completion-one-commit#FR-003). */
export const PERSISTENCE_VALUES = Object.freeze(['living', 'flow_forward', 'flow_back']);
const STOP_TERMS = new Set(['must', 'should', 'with', 'from', 'that', 'this', 'have', 'into']);

const posix = path => path.split(sep).join('/').replace(/^\.\//, '');
const digest = content => `sha256:${createHash('sha256').update(content).digest('hex')}`;

// A review stamp is not a content change. `docguard:last-reviewed` is written by
// reviewing a document — the very thing Freshness (FRS002) asks for — so letting
// it reach the digest made every review a registry change: review the doc, then
// `specs --write` to settle the registry the review just invalidated. Strip only
// that marker; `docguard:version` and `docguard:status` are substantive lifecycle
// edits and must keep re-digesting.
const REVIEW_STAMP_RE = /^[ \t]*<!--[ \t]*docguard:last-reviewed[^>]*-->[ \t]*\r?\n?/gim;
export const digestSource = content => content.replace(REVIEW_STAMP_RE, '');
const contentDigest = content => digest(digestSource(content));

// Registries written before the review stamp was excluded carry a digest over the
// raw bytes. Accept either so upgrading does not silently drop trust in an
// otherwise untouched spec; the next `specs --write` migrates the entry.
const digestMatches = (recorded, content) =>
  recorded === contentDigest(content) || recorded === digest(content);

/**
 * Registry schema versions older releases wrote that this projection still
 * accepts. Derived into ACCEPTED_SCHEMA_VERSIONS so the set a registry may be
 * READ at and the set the currency check TOLERATES are one declaration: a
 * version cannot be quietly accepted by the reader while the projection keeps
 * reporting it stale forever.
 */
export const LEGACY_SCHEMA_VERSIONS = Object.freeze([1]);
export const ACCEPTED_SCHEMA_VERSIONS = Object.freeze(
  [...LEGACY_SCHEMA_VERSIONS, SPEC_REGISTRY_SCHEMA_VERSION].sort((a, b) => a - b),
);

// A re-anchored outcome records where it came from and how equivalence was
// established (docguard.completion-revision-anchoring#FR-003). Serialized only
// when set, so registries without re-anchoring are byte-identical.
function validReanchor(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  if (keys.some(key => !['revision', 'method', 'reason', 'differing'].includes(key))) return false;
  if (value.differing !== undefined && (value.method !== 'attested' || !Array.isArray(value.differing)
    || value.differing.length === 0 || value.differing.length > 100 || value.differing.some(path => typeof path !== 'string' || !path.trim()))) return false;
  if (!/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(value.revision || '')) return false;
  if (!['blob-equal', 'attested'].includes(value.method)) return false;
  if (value.method === 'attested' && (typeof value.reason !== 'string' || value.reason.trim().length < 8 || value.reason.length > 500)) return false;
  return value.reason === undefined || typeof value.reason === 'string';
}

/**
 * Upgrade legacy-but-equivalent encodings in a committed registry to the form
 * this build projects, and report which forms were found.
 *
 * Currency was decided by byte-equality of the serialized projection, which
 * cannot tell "your registry is stale" from "my output format changed". So a
 * version bump alone flipped an untouched tree from PASS to WARN (SPR001) --
 * the failure mode that forces teams to pin, and pinning is what keeps them on
 * stale detectors. Two encodings had already done it: schemaVersion 1, and the
 * pre-0.42 artifact digest taken over raw bytes before the `docguard:last-
 * reviewed` stamp was excluded.
 *
 * This is not a weakening. A legacy digest is accepted only when it equals the
 * legacy digest OF THE CURRENT CONTENT, so edited content matches neither form
 * and still reports stale. The next `specs --write` rewrites the entry in the
 * current form.
 *
 * Adding a new encoding to the projection REQUIRES a new clause here; see the
 * "declares an equivalence for every accepted schema version" test.
 *
 * @param {object} recorded parsed committed registry (never mutated)
 * @param {object} projected the deterministic projection for this tree
 * @param {Map<string, {legacy: string, current: string}>} artifactDigests
 *   per-artifact digests captured while projecting, so reconciliation re-reads
 *   no files
 */
function reconcileLegacyForms(recorded, projected, artifactDigests) {
  if (!recorded || typeof recorded !== 'object') return { value: recorded, forms: [] };
  const value = structuredClone(recorded);
  const forms = new Set();

  if (LEGACY_SCHEMA_VERSIONS.includes(value.schemaVersion)
    && projected.schemaVersion === SPEC_REGISTRY_SCHEMA_VERSION) {
    forms.add(`schemaVersion ${value.schemaVersion}`);
    value.schemaVersion = projected.schemaVersion;
  }

  for (const entry of Array.isArray(value.specs) ? value.specs : []) {
    for (const artifact of entry?.observed?.artifacts || []) {
      const known = artifactDigests.get(artifact?.path);
      // Only substitutes when the two forms genuinely differ, so a spec without
      // a review stamp never reports a legacy form it does not have.
      if (!known || known.legacy === known.current) continue;
      if (artifact.digest !== known.legacy) continue;
      forms.add('pre-0.42 artifact digest');
      artifact.digest = known.current;
    }
  }
  return { value, forms: [...forms].sort() };
}
/**
 * Current specs whose delivery is `verified` or `released` and whose entry has
 * no recorded outcome. `approve` cannot set those states and `complete` always
 * records an outcome with them, so such an entry was edited by hand (or
 * predates outcomes).
 * @implements docguard.completion-one-commit#FR-011
 */
export function unrecordedCompletions(registry) {
  return (registry?.specs || [])
    .filter(spec => spec.reviewed?.lifecycle?.context === 'current'
      && ['verified', 'released'].includes(spec.reviewed?.lifecycle?.delivery)
      && !(spec.reviewed?.reconciliation?.outcomes || []).length)
    .map(spec => spec.specId)
    .sort((a, b) => a.localeCompare(b));
}

/** The registry's one order for unordered string lists. */
export const sortedUnique = values => [...new Set(values)].sort((a, b) => a.localeCompare(b));

/**
 * The canonical form of a reconciliation outcome. The projection reads every
 * recorded outcome through it, and `specs complete` builds the outcome it
 * writes with it, so a completion's registry write equals its re-projection
 * whatever order its evidence and deviations arrived in.
 * @implements docguard.completion-revision-anchoring#FR-007
 */
export function canonicalOutcome(outcome) {
  return {
    revision: outcome.revision,
    reason: outcome.reason,
    evidence: sortedUnique(outcome.evidence || []),
    deviations: sortedUnique(outcome.deviations || []),
    successor: outcome.successor ?? null,
    ...(outcome.reanchoredFrom ? { reanchoredFrom: outcome.reanchoredFrom } : {}),
    ...(outcome.narrowedFrom ? { narrowedFrom: outcome.narrowedFrom } : {}),
    ...(outcome.approvedBy ? { approvedBy: canonicalApprover(outcome.approvedBy) } : {}),
  };
}

const APPROVER_KINDS = new Set(['person', 'agent']);
const APPROVER_TEXT = /^[^\r\n]{1,100}$/;

/**
 * Who recorded an approval or a completion (docguard.agent-approvals#FR-001):
 * a person or an agent, its role, and optionally its model and a tracked
 * evidence file. Absent means a person; nothing writes that default.
 * @implements docguard.agent-approvals#FR-001
 */
export function validApprover(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (Object.keys(value).some(key => !['kind', 'role', 'model', 'evidence'].includes(key))) return false;
  if (!APPROVER_KINDS.has(value.kind)) return false;
  if (value.role !== undefined && !(typeof value.role === 'string' && APPROVER_TEXT.test(value.role) && value.role.trim())) return false;
  if (value.kind === 'agent' && value.role === undefined) return false;
  if (value.model !== undefined && !(typeof value.model === 'string' && APPROVER_TEXT.test(value.model) && value.model.trim())) return false;
  if (value.evidence !== undefined && !(typeof value.evidence === 'string' && value.evidence.length <= 500
    && !value.evidence.startsWith('/') && !value.evidence.split('/').includes('..') && !/[\\\r\n]/.test(value.evidence) && value.evidence.trim())) return false;
  return true;
}

/** The one key order an approver is written in, so a write equals its re-projection. */
export function canonicalApprover(value) {
  return {
    kind: value.kind,
    ...(value.role !== undefined ? { role: value.role } : {}),
    ...(value.model !== undefined ? { model: value.model } : {}),
    ...(value.evidence !== undefined ? { evidence: value.evidence } : {}),
  };
}

/**
 * A recorded narrowed review range: the recorded revision, the newer `--since`
 * completion reconciled from, how many commits between them were not
 * reconciled, and the budget that forced it.
 * @implements docguard.completion-revision-anchoring#FR-009
 */
function validNarrowing(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (Object.keys(value).some(key => !['revision', 'since', 'skippedCommits', 'reason'].includes(key))) return false;
  return /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(value.revision || '')
    && /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(value.since || '')
    && value.revision !== value.since
    && Number.isSafeInteger(value.skippedCommits) && value.skippedCommits > 0
    && typeof value.reason === 'string' && value.reason.trim().length > 0 && value.reason.length <= 500;
}

function registryDifferences(left, right) {
  const differences = [];
  let omitted = false;
  const add = difference => {
    if (differences.length < 25) differences.push(difference);
    else omitted = true;
  };
  const memberKeys = values => values.map(value => JSON.stringify(value)).sort();
  const visit = (actual, projected, path) => {
    if (omitted) return;
    if (Object.is(actual, projected)) return;
    if (Array.isArray(actual) && Array.isArray(projected)) {
      if (JSON.stringify(actual) === JSON.stringify(projected)) return;
      const actualMembers = memberKeys(actual);
      const projectedMembers = memberKeys(projected);
      if (actualMembers.length === projectedMembers.length
        && actualMembers.every((value, index) => value === projectedMembers[index])) {
        add({ path, kind: 'order', message: 'Unordered values are not in canonical sort order.' });
        return;
      }
      const length = Math.max(actual.length, projected.length);
      for (let index = 0; index < length; index++) visit(actual[index], projected[index], `${path}[${index}]`);
      return;
    }
    const actualObject = actual !== null && typeof actual === 'object' && !Array.isArray(actual);
    const projectedObject = projected !== null && typeof projected === 'object' && !Array.isArray(projected);
    if (actualObject && projectedObject) {
      for (const key of [...new Set([...Object.keys(actual), ...Object.keys(projected)])].sort()) {
        visit(actual[key], projected[key], `${path}.${key}`);
      }
      return;
    }
    const kind = actual === undefined ? 'missing'
      : projected === undefined ? 'unexpected'
        : 'value';
    const message = kind === 'missing' ? 'Field is missing from the registry.'
      : kind === 'unexpected' ? 'Field is not part of the deterministic projection.'
        : 'Field value differs from the deterministic projection.';
    add({ path, kind, message });
  };
  visit(left, right, '$');
  if (omitted) differences.push({ path: '$', kind: 'truncated', message: 'Additional differences were omitted.' });
  return differences;
}

function isSafeFile(projectDir, path) {
  try {
    const root = realpathSync(projectDir);
    const real = realpathSync(path);
    return lstatSync(path).isFile() && !lstatSync(path).isSymbolicLink()
      && (real === root || real.startsWith(`${root}${sep}`));
  } catch { return false; }
}

// parseSpecId lives in ./spec-ids.mjs and is re-exported above to avoid a circular ESM import.

function readJson(path, label) {
  if (!existsSync(path)) return { exists: false, value: null, error: null };
  try {
    return { exists: true, value: JSON.parse(readFileSync(path, 'utf8')), error: null };
  } catch (error) {
    return { exists: true, value: null, error: `${label} is not valid JSON: ${error.message}` };
  }
}

function defaultControl() {
  return {
    reviewed: {
      lifecycle: {
        approval: 'draft',
        delivery: 'planned',
        context: 'current',
        retirementReason: null,
        storage: 'working_tree',
        persistenceModel: null,
      },
      relations: {
        extends: [],
        duplicates: [],
        conflictsWith: [],
        supersedes: [],
        supersededBy: [],
      },
      scope: { canonicalDocs: [] },
      reconciliation: { lastReviewedRevision: null, outcomes: [] },
    },
  };
}

function validateStringArray(value, label, issues) {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string' || !item.trim())) {
    issues.push({ code: 'SPR003', path: SPEC_REGISTRY_PATH, message: `${label} must be an array of non-empty strings.` });
    return [];
  }
  return sortedUnique(value);
}

function validateSpecIdArray(value, label, owner, issues) {
  const values = validateStringArray(value, label, issues);
  if (values.some(item => !SPEC_ID_RE.test(item))) {
    issues.push({ code: 'SPR003', path: SPEC_REGISTRY_PATH, message: `${label} contains an invalid spec ID.` });
  }
  if (values.includes(owner)) {
    issues.push({ code: 'SPR004', path: SPEC_REGISTRY_PATH, message: `${owner} cannot relate to itself through ${label}.` });
  }
  return values;
}

function validateCanonicalPaths(value, label, issues) {
  const values = validateStringArray(value, label, issues);
  if (values.some(path => path.startsWith('/') || path.split(/[\\/]/).some(part => part === '..' || part === '.local'))) {
    issues.push({ code: 'SPR003', path: SPEC_REGISTRY_PATH, message: `${label} must contain safe repository-relative paths outside .local.` });
  }
  return values;
}

/**
 * Reviewed asset paths (docguard.asset-path-attribution#FR-001): files a spec
 * owns that cannot name it, such as digest-pinned fixtures. `dir/` covers
 * every file under it; any other entry covers exactly one file. No wildcards:
 * a reviewer must be able to read what the list claims.
 *
 * @implements docguard.asset-path-attribution#FR-001
 */
function validateAssetPaths(value, label, issues) {
  const values = sortedUnique(validateCanonicalPaths(value, label, issues));
  if (values.some(path => /[*?[\]{}]/.test(path) || path === '/' || path === '')) {
    issues.push({ code: 'SPR003', path: SPEC_REGISTRY_PATH, message: `${label} must list exact files or directories ending in "/", without wildcards.` });
  }
  return values;
}

/** True when a reviewed asset path covers a repository-relative file. */
export function assetPathCovers(assetPath, file) {
  if (typeof assetPath !== 'string' || typeof file !== 'string' || !assetPath) return false;
  return assetPath.endsWith('/') ? file.startsWith(assetPath) : file === assetPath;
}

function rejectUnknownKeys(value, allowed, label, issues) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    issues.push({ code: 'SPR003', path: SPEC_REGISTRY_PATH, message: `${label} must be an object.` });
    return;
  }
  const unknown = Object.keys(value).filter(key => !allowed.has(key));
  if (unknown.length) issues.push({ code: 'SPR003', path: SPEC_REGISTRY_PATH, message: `${label} has unknown field(s): ${unknown.join(', ')}.` });
}

function validatedControl(entry, issues) {
  const fallback = defaultControl();
  if (!entry) return fallback;
  const reviewed = entry.reviewed;
  rejectUnknownKeys(reviewed, new Set(['lifecycle', 'relations', 'scope', 'reconciliation']), `${entry.specId}.reviewed`, issues);
  if (!reviewed || typeof reviewed !== 'object' || Array.isArray(reviewed)) return fallback;
  const lifecycle = reviewed.lifecycle || {};
  rejectUnknownKeys(lifecycle, new Set(['approval', 'delivery', 'context', 'retirementReason', 'storage', 'persistenceModel', 'origin', 'approvedBy']), `${entry.specId}.reviewed.lifecycle`, issues);
  // docguard.as-built-specs#FR-004: optional, and serialized only when set, so
  // every registry written before this field existed stays byte-identical.
  if (lifecycle.origin !== undefined && lifecycle.origin !== 'as_built') {
    issues.push({ code: 'SPR003', path: SPEC_REGISTRY_PATH, message: `Invalid lifecycle.origin for ${entry.specId || '<unknown spec>'}.` });
  }
  if (lifecycle.approvedBy !== undefined && !validApprover(lifecycle.approvedBy)) {
    issues.push({ code: 'SPR003', path: SPEC_REGISTRY_PATH, message: `Invalid lifecycle.approvedBy for ${entry.specId || '<unknown spec>'}.` });
  }
  const checks = [
    ['approval', APPROVAL], ['delivery', DELIVERY], ['context', CONTEXT],
    ['retirementReason', RETIREMENT], ['storage', STORAGE], ['persistenceModel', PERSISTENCE],
  ];
  for (const [key, allowed] of checks) {
    if (!allowed.has(lifecycle[key])) {
      issues.push({ code: 'SPR003', path: SPEC_REGISTRY_PATH, message: `Invalid lifecycle.${key} for ${entry.specId || '<unknown spec>'}.` });
    }
  }
  const relations = reviewed.relations || {};
  const scope = reviewed.scope || {};
  const reconciliation = reviewed.reconciliation || {};
  rejectUnknownKeys(relations, new Set(['extends', 'duplicates', 'conflictsWith', 'supersedes', 'supersededBy']), `${entry.specId}.reviewed.relations`, issues);
  rejectUnknownKeys(scope, new Set(['canonicalDocs', 'sourcePaths', 'assetPaths']), `${entry.specId}.reviewed.scope`, issues);
  rejectUnknownKeys(reconciliation, new Set(['lastReviewedRevision', 'outcomes']), `${entry.specId}.reviewed.reconciliation`, issues);
  const revision = reconciliation.lastReviewedRevision ?? null;
  if (revision !== null && (typeof revision !== 'string' || !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(revision))) {
    issues.push({ code: 'SPR003', path: SPEC_REGISTRY_PATH, message: `Invalid reconciliation revision for ${entry.specId}.` });
  }
  const outcomes = reconciliation.outcomes ?? [];
  if (!Array.isArray(outcomes) || outcomes.length > 20 || outcomes.some(outcome => {
    if (!outcome || typeof outcome !== 'object' || Array.isArray(outcome)) return true;
    const allowed = new Set(['revision', 'reason', 'evidence', 'deviations', 'successor', 'reanchoredFrom', 'narrowedFrom', 'approvedBy']);
    return Object.keys(outcome).some(key => !allowed.has(key))
      || (outcome.reanchoredFrom !== undefined && !validReanchor(outcome.reanchoredFrom))
      || (outcome.narrowedFrom !== undefined && !validNarrowing(outcome.narrowedFrom))
      || (outcome.approvedBy !== undefined && !validApprover(outcome.approvedBy))
      || !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(outcome.revision || '')
      || typeof outcome.reason !== 'string' || !outcome.reason.trim() || outcome.reason.length > 500
      || !Array.isArray(outcome.evidence) || outcome.evidence.length > 100
      || outcome.evidence.some(path => typeof path !== 'string' || !path.trim())
      || !Array.isArray(outcome.deviations) || outcome.deviations.length > 20
      || outcome.deviations.some(item => typeof item !== 'string' || !item.trim() || item.length > 500)
      || (outcome.successor !== null && outcome.successor !== undefined && !SPEC_ID_RE.test(outcome.successor));
  })) {
    issues.push({ code: 'SPR003', path: SPEC_REGISTRY_PATH, message: `Invalid or unbounded reconciliation outcomes for ${entry.specId}.` });
  }
  return {
    reviewed: {
      lifecycle: {
        approval: APPROVAL.has(lifecycle.approval) ? lifecycle.approval : fallback.reviewed.lifecycle.approval,
        delivery: DELIVERY.has(lifecycle.delivery) ? lifecycle.delivery : fallback.reviewed.lifecycle.delivery,
        context: CONTEXT.has(lifecycle.context) ? lifecycle.context : fallback.reviewed.lifecycle.context,
        retirementReason: RETIREMENT.has(lifecycle.retirementReason) ? lifecycle.retirementReason : null,
        storage: STORAGE.has(lifecycle.storage) ? lifecycle.storage : fallback.reviewed.lifecycle.storage,
        persistenceModel: PERSISTENCE.has(lifecycle.persistenceModel) ? lifecycle.persistenceModel : null,
        ...(lifecycle.origin === 'as_built' ? { origin: 'as_built' } : {}),
        // docguard.agent-approvals#FR-001: serialized only when recorded.
        ...(lifecycle.approvedBy !== undefined && validApprover(lifecycle.approvedBy) ? { approvedBy: canonicalApprover(lifecycle.approvedBy) } : {}),
      },
      relations: {
        extends: validateSpecIdArray(relations.extends ?? [], `${entry.specId}.relations.extends`, entry.specId, issues),
        duplicates: validateSpecIdArray(relations.duplicates ?? [], `${entry.specId}.relations.duplicates`, entry.specId, issues),
        conflictsWith: validateSpecIdArray(relations.conflictsWith ?? [], `${entry.specId}.relations.conflictsWith`, entry.specId, issues),
        supersedes: validateSpecIdArray(relations.supersedes ?? [], `${entry.specId}.relations.supersedes`, entry.specId, issues),
        supersededBy: validateSpecIdArray(relations.supersededBy ?? [], `${entry.specId}.relations.supersededBy`, entry.specId, issues),
      },
      scope: {
        canonicalDocs: validateCanonicalPaths(scope.canonicalDocs ?? [], `${entry.specId}.scope.canonicalDocs`, issues),
        ...(scope.sourcePaths !== undefined
          ? { sourcePaths: validateCanonicalPaths(scope.sourcePaths, `${entry.specId}.scope.sourcePaths`, issues) }
          : {}),
        // Serialized only when set, so a registry without it is unchanged (FR-004).
        ...(scope.assetPaths !== undefined
          ? { assetPaths: validateAssetPaths(scope.assetPaths, `${entry.specId}.scope.assetPaths`, issues) }
          : {}),
      },
      reconciliation: {
        lastReviewedRevision: revision,
        outcomes: Array.isArray(outcomes) ? outcomes.slice(-20).map(canonicalOutcome) : [],
      },
    },
  };
}

export function readSpecRegistry(projectDir) {
  const state = resolveStatePath(projectDir, 'specs');
  const loaded = readJson(state.abs, state.rel);
  if (!loaded.exists || loaded.error) return loaded;
  const value = loaded.value;
  if (value?.$schema !== SPEC_REGISTRY_SCHEMA_URL || !ACCEPTED_SCHEMA_VERSIONS.includes(value?.schemaVersion)
    || !Array.isArray(value?.specs) || !Array.isArray(value?.tombstones)) {
    return { exists: true, value: null, error: `${state.rel} does not use a supported schema version.` };
  }
  const topKeys = new Set(['$schema', 'schemaVersion', 'specs', 'tombstones']);
  const unknownTop = Object.keys(value).filter(key => !topKeys.has(key));
  if (unknownTop.length) return { exists: true, value: null, error: `${state.rel} has unknown field(s): ${unknownTop.join(', ')}.` };
  const shapeIssues = registryShapeIssues(value);
  if (shapeIssues.length > 0) {
    return { exists: true, value: null, error: shapeIssues.map(issue => issue.message).join(' ') };
  }
  return loaded;
}

export function trackedAndCleanOne(projectDir, path) {
  const tracked = spawnSync('git', ['ls-files', '--error-unmatch', '--', path], {
    cwd: projectDir, stdio: 'ignore',
  });
  if (tracked.status !== 0) return false;
  const working = spawnSync('git', ['diff', '--quiet', '--', path], { cwd: projectDir, stdio: 'ignore' });
  const staged = spawnSync('git', ['diff', '--cached', '--quiet', '--', path], { cwd: projectDir, stdio: 'ignore' });
  return working.status === 0 && staged.status === 0;
}

/**
 * `trackedAndClean(path)` for many paths of one scan. The per-path answer is
 * three git processes; a registry of ~100 specs asked it ~100 times, ~3 s of a
 * guard run that is itself bounded in CI. The index and the changed paths are
 * read once (`ls-files`, `diff --name-only`, `diff --cached --name-only`), and a path git would read as
 * a pathspec (a glob, a magic prefix, `.`/`..`, a backslash) or one the index
 * does not list falls back to the per-path answer, so the verdict is the same.
 */
export function trackedAndCleanChecker(projectDir, paths = null) {
  let snapshot;
  const isPlain = path => typeof path === 'string' && path !== '' && !/[*?[\]\\:]|^\.{1,2}(\/|$)|\/\.{1,2}(\/|$)|^\/|\/\/|\/$/.test(path);
  // The paths this scan will ask about bound the reads, so a large repository costs what the registry names.
  const pathspec = paths ? ['--', ...paths.filter(isPlain).map(p => `:(literal)${p}`)] : [];
  const read = () => {
    const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0' };
    // All three answer relative to the project directory, which may be a
    // subdirectory of the repository (`status` would print repository paths).
    const listed = runGit(projectDir, ['ls-files', '-z', ...pathspec], { env, maxBuffer: 32 * 1024 * 1024 });
    const working = runGit(projectDir, ['diff', '--name-only', '-z', '--no-renames', '--relative', ...pathspec], { env, maxBuffer: 32 * 1024 * 1024 });
    const staged = runGit(projectDir, ['diff', '--cached', '--name-only', '-z', '--no-renames', '--relative', ...pathspec], { env, maxBuffer: 32 * 1024 * 1024 });
    if ([listed, working, staged].some(r => r.error || r.status !== 0)) return null;
    return {
      tracked: new Set(listed.stdout.split('\0').filter(Boolean)),
      dirty: new Set([...working.stdout.split('\0'), ...staged.stdout.split('\0')].filter(Boolean)),
    };
  };
  return path => {
    const plain = isPlain(path) && (!paths || paths.includes(path));
    if (!plain) return trackedAndCleanOne(projectDir, path);
    if (snapshot === undefined) snapshot = read();
    if (snapshot === null || !snapshot.tracked.has(path)) return trackedAndCleanOne(projectDir, path);
    return !snapshot.dirty.has(path);
  };
}

/** Reviewed lifecycle that may defer implementation-time traceability. */
export function trustedSpecLifecycleIndex(projectDir) {
  const trusted = new Map();
  const state = resolveStatePath(projectDir, 'specs');
  const loaded = readSpecRegistry(projectDir);
  const trackedAndClean = trackedAndCleanChecker(projectDir, [state.rel, ...(Array.isArray(loaded.value?.specs) ? loaded.value.specs : []).map(entry => entry?.path)]);
  if (loaded.error || loaded.value?.schemaVersion !== SPEC_REGISTRY_SCHEMA_VERSION) return trusted;
  if (!trackedAndClean(state.rel)) return trusted;
  for (const entry of loaded.value.specs) {
    if (!entry?.specId || !entry?.path || !trackedAndClean(entry.path)) continue;
    let content;
    try { content = readFileSync(resolve(projectDir, entry.path), 'utf8'); } catch { continue; }
    if (!contentMatchesEntry(content, entry)) continue;
    const artifact = entry.observed?.artifacts?.find(item => item.path === entry.path);
    if (!artifact || !digestMatches(artifact.digest, content)) continue;
    if (entry.reviewed?.lifecycle?.context !== 'current' || entry.reviewed.lifecycle.storage !== 'working_tree') continue;
    trusted.set(`${entry.specId}\0${entry.path}`, entry.reviewed.lifecycle);
  }
  return trusted;
}

/**
 * Planned lifecycle entries that are structurally current but cannot defer
 * traceability because the registry is not a clean, tracked Git artifact.
 * This includes a new registry, a registry removed from the index, and a
 * modified registry awaiting a commit. It is advisory-only: callers may
 * explain the state, never use it as evidence.
 */
export function uncommittedPlannedSpecLifecycleIndex(projectDir) {
  const candidates = new Map();
  const state = resolveStatePath(projectDir, 'specs');
  const loaded = readSpecRegistry(projectDir);
  const trackedAndClean = trackedAndCleanChecker(projectDir, [state.rel, ...(Array.isArray(loaded.value?.specs) ? loaded.value.specs : []).map(entry => entry?.path)]);
  if (loaded.error || loaded.value?.schemaVersion !== SPEC_REGISTRY_SCHEMA_VERSION) return candidates;
  if (trackedAndClean(state.rel)) return candidates;
  for (const entry of loaded.value.specs) {
    if (entry?.reviewed?.lifecycle?.delivery !== 'planned' || !entry.specId || !entry.path) continue;
    if (!trackedAndClean(entry.path)) continue;
    let content;
    try { content = readFileSync(resolve(projectDir, entry.path), 'utf8'); } catch { continue; }
    if (!contentMatchesEntry(content, entry)) continue;
    const artifact = entry.observed?.artifacts?.find(item => item.path === entry.path);
    if (!artifact || !digestMatches(artifact.digest, content)) continue;
    if (entry.reviewed.lifecycle.context !== 'current' || entry.reviewed.lifecycle.storage !== 'working_tree') continue;
    candidates.set(`${entry.specId}\0${entry.path}`, entry.reviewed.lifecycle);
  }
  return candidates;
}

function taskCompletion(path) {
  if (!path || !existsSync(path)) return { checked: 0, total: 0 };
  const content = readFileSync(path, 'utf8');
  const checked = content.match(/(?:^|\n)\s*- \[[xX]\]/g)?.length || 0;
  const open = content.match(/(?:^|\n)\s*- \[ \]/g)?.length || 0;
  return { checked, total: checked + open };
}

/**
 * Untracked, non-ignored test files that carry requirement annotations. The
 * projection reads tracked files only, so these are evidence the registry does
 * not count yet — and a registry written now goes stale the moment they are
 * committed. (docguard.lifecycle-evidence-gaps#FR-002)
 * @implements docguard.lifecycle-evidence-gaps#FR-002
 */
export function untrackedRequirementEvidence(projectDir) {
  const r = runGit(projectDir, ['ls-files', '--others', '--exclude-standard', '-z'], {
    operation: 'git ls-files --others', answers: [0], maxBuffer: 16 * 1024 * 1024,
  });
  if (r.status !== 0 || r.error) return [];
  const out = [];
  for (const rel of r.stdout.split('\0').filter(Boolean).map(posix).sort()) {
    if (!isTestSource(rel)) continue;
    try {
      if (/@(?:req|implements)\s/.test(readFileSync(resolve(projectDir, rel), 'utf8'))) out.push(rel);
    } catch { /* unreadable: not evidence either way */ }
  }
  return out;
}

function projectFiles(projectDir) {
  // docguard.verdict-contract#FR-004: a failure while git is readable is a gap;
  // the working-tree walk below then widens the inputs, which guard accounts for.
  const tracked = runGit(projectDir, ['ls-files', '-z'], {
    operation: 'git ls-files (spec registry)', answers: [0], maxBuffer: 16 * 1024 * 1024,
  });
  // During a conflicted merge `git ls-files` lists an unmerged path once per
  // stage (up to three times), which counted its evidence up to three times.
  if (tracked.status === 0) return [...new Set(tracked.stdout.split('\0').filter(Boolean).map(posix))].sort();
  const files = [];
  const root = realpathSync(projectDir);
  walkFiles(projectDir, path => {
    try {
      if (lstatSync(path).isSymbolicLink()) return;
      const real = realpathSync(path);
      if (real !== root && !real.startsWith(`${root}${sep}`)) return;
      files.push(posix(relative(projectDir, path)));
    } catch { /* unreadable candidates cannot become evidence */ }
  }, {
    keepDot: entry => entry === '.github',
  });
  return files.sort();
}

function evidenceForSpec(specId, path, requirements, refs) {
  const requirementIds = new Set(requirements.map(requirement => requirement.slice(requirement.lastIndexOf('#') + 1)));
  const evidence = [];
  for (const [requirementId, locations] of refs) {
    if (!requirementIds.has(requirementId)) continue;
    for (const location of locations) {
      // Bare numeric IDs are too ambiguous for lifecycle proof once a repo has
      // multiple specs. Require an immutable ID or exact historical path.
      if (location.scope === path || location.scope === specId) {
        evidence.push({ requirementId, file: location.file, line: location.line });
      }
    }
  }
  return evidence.sort((a, b) => a.requirementId.localeCompare(b.requirementId)
    || a.file.localeCompare(b.file) || a.line - b.line);
}

function archiveTombstones(entries, retention = null) {
  return entries
    .filter(entry => Array.isArray(entry.requirementIds) && entry.requirementIds.length > 0)
    .map(entry => ({
      specId: typeof entry.specId === 'string' ? entry.specId : null,
      path: entry.path,
      archivedFrom: entry.archivedFrom,
      blob: entry.blob,
      retentionRef: entry.retentionRef || retention?.ref || null,
      objectFormat: entry.objectFormat || retention?.objectFormat || null,
      recoverability: entry.recoverability || retention?.recoverability || null,
      requirements: sortedUnique(entry.requirementIds.map(id => `${entry.specId || entry.path}#${id}`)),
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

function registryShapeIssues(registry) {
  const issues = [];
  if (!registry) return issues;
  const ids = new Set();
  for (const entry of registry.specs) {
    if (!entry || !SPEC_ID_RE.test(entry.specId || '') || typeof entry.path !== 'string') {
      issues.push({ code: 'SPR003', path: SPEC_REGISTRY_PATH, message: 'Every registry spec needs a valid specId and path.' });
      continue;
    }
    if (ids.has(entry.specId)) issues.push({ code: 'SPR002', path: SPEC_REGISTRY_PATH, message: `Registry reuses immutable spec ID ${entry.specId}.` });
    ids.add(entry.specId);
    rejectUnknownKeys(entry, new Set(['specId', 'idSource', 'path', 'reviewed', 'intent', 'observed']), `${entry.specId}`, issues);
    if (entry.idSource !== undefined && entry.idSource !== 'path') issues.push({ code: 'SPR003', path: SPEC_REGISTRY_PATH, message: `${entry.specId}.idSource must be "path" when present.` });
    validatedControl(entry, issues);
  }
  return issues;
}

function relationGraphIssues(specs) {
  const issues = [];
  const byId = new Map(specs.map(entry => [entry.specId, entry]));
  const reciprocal = new Map([
    ['duplicates', 'duplicates'],
    ['conflictsWith', 'conflictsWith'],
    ['supersedes', 'supersededBy'],
    ['supersededBy', 'supersedes'],
  ]);

  for (const entry of specs) {
    for (const [relation, targets] of Object.entries(entry.reviewed.relations)) {
      for (const targetId of targets) {
        const target = byId.get(targetId);
        if (!target) {
          issues.push({
            code: 'SPR004',
            path: entry.path,
            message: `${entry.specId}.${relation} references unknown spec ${targetId}.`,
          });
          continue;
        }
        const inverse = reciprocal.get(relation);
        if (inverse && !target.reviewed.relations[inverse].includes(entry.specId)) {
          issues.push({
            code: 'SPR004',
            path: entry.path,
            message: `${entry.specId}.${relation} must be mirrored by ${targetId}.${inverse}.`,
          });
        }
      }
    }

    if (entry.reviewed.lifecycle.retirementReason === 'superseded') {
      for (const successorId of entry.reviewed.relations.supersededBy) {
        const successor = byId.get(successorId);
        if (successor && (successor.reviewed.lifecycle.context !== 'current'
          || successor.reviewed.lifecycle.approval !== 'approved')) {
          issues.push({
            code: 'SPR004',
            path: entry.path,
            message: `Successor ${successorId} must be an approved current spec.`,
          });
        }
      }
    }
  }
  return issues;
}

export function projectSpecRegistry(projectDir, config = {}, options = {}) {
  if (options && options.draftPath) return _projectSpecRegistryUncached(projectDir, config, options);
  const key = `registry:${resolve(projectDir)}\0${JSON.stringify(config?.specRegistry || null)}\0${JSON.stringify(config?.specKit?.specRoots || null)}`;
  return cachedInRun('specs', key, () => _projectSpecRegistryUncached(projectDir, config, options), projectDir);
}

function _projectSpecRegistryUncached(projectDir, config = {}, options = {}) {
  const existing = readSpecRegistry(projectDir);
  const issues = [];
  if (existing.error) issues.push({ code: 'SPR003', path: SPEC_REGISTRY_PATH, message: existing.error });
  issues.push(...registryShapeIssues(existing.value));
  const existingById = new Map((existing.value?.specs || []).map(entry => [entry.specId, entry]));
  const existingByPath = new Map((existing.value?.specs || []).filter(entry => entry?.idSource === 'path').map(entry => [entry.path, entry]));
  const detected = detectSpecKit(projectDir, config);
  const files = projectFiles(projectDir);
  const patterns = requirementPatterns(config);
  const testReferences = scanTestFilesForReferences(projectDir, files, patterns);
  const implementationReferences = scanImplementationFilesForReferences(projectDir, files, patterns);
  const ids = new Map();
  const specs = [];
  const artifactDigests = new Map();

  for (const feature of detected.specs.filter(item => item.hasSpec)) {
    const path = posix(relative(projectDir, feature.specPath));
    const artifactsForFeature = [feature.specPath, feature.planPath, feature.tasksPath].filter(Boolean);
    const unsafeArtifact = artifactsForFeature.find(artifact => !isSafeFile(projectDir, artifact));
    if (unsafeArtifact) {
      issues.push({ code: 'SPR003', path: posix(relative(projectDir, unsafeArtifact)), message: 'Spec artifacts must be regular files inside the project; symlinks cannot supply lifecycle evidence.' });
      continue;
    }
    let content;
    try { content = readFileSync(feature.specPath, 'utf8'); } catch (error) {
      issues.push({ code: 'SPR003', path, message: `Cannot read spec: ${error.message}` });
      continue;
    }
    // docguard.spec-ids-from-path#FR-003: a declared ID wins; with specRegistry.idFrom "path" a spec
    // without one takes the ID its registry entry already records, or the one its folder gives it.
    const resolved = resolveSpecId({ projectDir, config, relPath: path, content, recorded: existingByPath.get(path) });
    const specId = resolved.id;
    if (!specId || !SPEC_ID_RE.test(specId)) {
      issues.push({ code: 'SPR002', path, message: resolved.source === 'path'
        ? `The ID derived from this spec's folder, ${specId}, is not a valid Spec ID (3-128 lowercase letters, digits, dots, underscores, or hyphens); add a \`**Spec ID**\` line.`
        : 'Spec needs an immutable lowercase `Spec ID` (3-128 letters, digits, dots, underscores, or hyphens).' });
      continue;
    }
    if (ids.has(specId)) {
      // docguard.spec-ids-from-path#FR-005: a derived ID collides like a declared one, and blocks.
      issues.push({ code: 'SPR002', path, message: `Spec ID ${specId}${resolved.source === 'path' ? ' (derived from the folder)' : ''} is already declared by ${ids.get(specId)}.` });
      continue;
    }
    ids.set(specId, path);
    const control = validatedControl(existingById.get(specId), issues);
    if (control.reviewed.lifecycle.context !== 'current' || control.reviewed.lifecycle.storage !== 'working_tree') {
      issues.push({ code: 'SPR004', path, message: `Active spec ${specId} must have context=current and storage=working_tree.` });
    }
    if (control.reviewed.lifecycle.retirementReason !== null) {
      issues.push({ code: 'SPR004', path, message: `Active spec ${specId} cannot have a retirement reason.` });
    }
    const definitions = collectRequirementIdsFromContent(content, path, patterns);
    const requirements = sortedUnique([...definitions.values()].map(definition => `${specId}#${definition.id}`));
    const artifacts = artifactsForFeature
      .map(artifact => {
        const artifactPath = posix(relative(projectDir, artifact));
        const raw = readFileSync(artifact, 'utf8');
        // Both forms come from the single read the projection already does, so
        // reconciling a legacy registry costs no additional file I/O.
        const current = contentDigest(raw);
        artifactDigests.set(artifactPath, { legacy: digest(raw), current });
        return { path: artifactPath, digest: current };
      });
    specs.push({
      specId,
      // docguard.spec-ids-from-path#FR-004: serialized only for a derived ID.
      ...(resolved.source === 'path' ? { idSource: 'path' } : {}),
      path,
      ...control,
      intent: { requirements },
      observed: {
        artifacts,
        taskCompletion: taskCompletion(feature.tasksPath),
        implementationEvidence: evidenceForSpec(specId, path, requirements, implementationReferences),
        testEvidence: evidenceForSpec(specId, path, requirements, testReferences),
      },
    });
  }

  const archive = readRetirementManifest(projectDir);
  if (!archive.ok) issues.push({ code: 'SPR004', path: '.docguard-archive.json', message: archive.error });
  const tombstones = archive.ok ? archiveTombstones(archive.entries, archive.retention) : [];
  const archivedPaths = new Set(archive.entries.map(entry => entry.path));
  for (const entry of existing.value?.specs || []) {
    if (ids.has(entry.specId)) continue;
    // The draft's own entry under an earlier Spec ID: not a vanished spec.
    if (options.draftPath && entry?.path === options.draftPath) continue;
    const control = validatedControl(entry, issues);
    if (control.reviewed.lifecycle.context !== 'retired' || control.reviewed.lifecycle.storage !== 'git_history'
      || !control.reviewed.lifecycle.retirementReason || !archivedPaths.has(entry.path)) {
      issues.push({ code: 'SPR004', path: entry.path, message: `Registry spec ${entry.specId} is absent from the working tree without a matching retired lifecycle and archive event.` });
      continue;
    }
    specs.push({ ...entry, ...control });
  }

  for (const entry of specs) {
    if (entry.reviewed.lifecycle.retirementReason === 'superseded'
      && entry.reviewed.relations.supersededBy.length === 0) {
      issues.push({ code: 'SPR004', path: entry.path, message: `Superseded spec ${entry.specId} needs a reviewed supersededBy relationship.` });
    }
  }
  issues.push(...relationGraphIssues(specs));

  const projected = {
    $schema: SPEC_REGISTRY_SCHEMA_URL,
    schemaVersion: SPEC_REGISTRY_SCHEMA_VERSION,
    specs: specs.sort((a, b) => a.specId.localeCompare(b.specId)),
    tombstones,
  };
  const serialized = `${JSON.stringify(projected, null, 2)}\n`;
  // Compare against the registry with legacy-but-equivalent encodings upgraded,
  // so a tool-version artifact never reads as project drift. `differences` uses
  // the same reconciled value, so it reports only genuine drift too.
  const reconciled = existing.exists && !existing.error
    ? reconcileLegacyForms(existing.value, projected, artifactDigests)
    : { value: existing.value, forms: [] };
  const current = existing.exists && !existing.error
    ? `${JSON.stringify(reconciled.value, null, 2)}\n` === serialized
    : false;
  const differences = existing.exists && !existing.error
    ? registryDifferences(reconciled.value, projected)
    : [];
  // Preflight asks whether the registry is current for every spec except the
  // draft it gates: the draft's own entry may be absent, or stale while the
  // draft is being written (docguard.first-spec-preflight#FR-001). With no
  // registry that holds only when the draft is the project's first spec and
  // nothing was retired before it (FR-002).
  let currentExceptDraft;
  if (options.draftPath) {
    const withoutDraft = value => `${JSON.stringify({
      ...value,
      specs: (Array.isArray(value?.specs) ? value.specs : []).filter(entry => entry?.path !== options.draftPath),
    }, null, 2)}\n`;
    currentExceptDraft = existing.exists
      ? !existing.error && withoutDraft(reconciled.value) === withoutDraft(projected)
      : projected.tombstones.length === 0 && projected.specs.every(entry => entry.path === options.draftPath);
  }
  return {
    registry: projected,
    serialized,
    current,
    ...(options.draftPath ? { currentExceptDraft } : {}),
    differences,
    // Non-empty when the committed registry still uses an older encoding. Not a
    // finding: the content is provably unchanged, and `specs --write` migrates it.
    legacyForms: reconciled.forms,
    exists: existing.exists,
    issues,
    detected: detected.specs.length,
  };
}

function terms(text) {
  return new Set((text.toLowerCase().match(/[a-z][a-z0-9_-]{3,}/g) || [])
    .filter(term => !STOP_TERMS.has(term)));
}

function similarity(left, right) {
  const a = terms(left);
  const b = terms(right);
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection++;
  return intersection / new Set([...a, ...b]).size;
}

export function preflightSpec(projectDir, config = {}, draftPath = null) {
  let absolute = null;
  let rel = null;
  if (draftPath) {
    absolute = resolve(projectDir, draftPath);
    rel = posix(relative(projectDir, absolute));
  }
  const projection = projectSpecRegistry(projectDir, config, rel ? { draftPath: rel } : {});
  const briefing = projection.registry.specs
    .filter(entry => entry.reviewed.lifecycle.context === 'current')
    .map(entry => ({
      specId: entry.specId,
      path: entry.path,
      approval: entry.reviewed.lifecycle.approval,
      delivery: entry.reviewed.lifecycle.delivery,
      requirements: entry.intent?.requirements?.length || 0,
      taskCompletion: entry.observed?.taskCompletion || { checked: 0, total: 0 },
      testEvidence: entry.observed?.testEvidence?.length || 0,
    }));
  if (!draftPath) {
    const emptyProject = projection.detected === 0 && !projection.exists && projection.issues.length === 0;
    const ready = projection.current || emptyProject;
    return {
      status: ready ? 'BRIEFING' : 'BLOCKED',
      briefing,
      blockers: ready ? [] : projection.issues.length
        ? projection.issues
        : [{ code: 'SPR001', path: SPEC_REGISTRY_PATH, message: 'Spec registry is missing or stale.' }],
      overlaps: [],
    };
  }

  // The draft's identity is checked below, once; the projection's own report
  // of it would be a duplicate.
  const blockers = projection.issues.filter(issue => !(issue.code === 'SPR002' && issue.path === rel));
  let safeDraft = false;
  try {
    const root = realpathSync(projectDir);
    const real = realpathSync(absolute);
    safeDraft = Boolean(rel && rel !== '..' && !rel.startsWith('../')
      && !rel.split('/').includes('.local')
      && existsSync(absolute) && lstatSync(absolute).isFile() && !lstatSync(absolute).isSymbolicLink()
      && (real === root || real.startsWith(`${root}${sep}`)));
  } catch { safeDraft = false; }
  if (!safeDraft) {
    blockers.push({ code: 'SPR003', path: draftPath, message: 'Preflight path must name a readable spec inside the project.' });
    return { status: 'BLOCKED', briefing, blockers, overlaps: [] };
  }
  if (!projection.currentExceptDraft) blockers.push({ code: 'SPR001', path: SPEC_REGISTRY_PATH, message: 'Refresh the committed registry before planning a new spec.' });
  const content = readFileSync(absolute, 'utf8');
  const specId = resolveSpecId({ projectDir, config, relPath: rel, content }).id;
  if (!specId || !SPEC_ID_RE.test(specId)) blockers.push({ code: 'SPR002', path: rel, message: 'Draft needs a valid immutable Spec ID.' });
  const reused = projection.registry.specs.find(entry => entry.specId === specId && entry.path !== rel);
  if (reused) blockers.push({ code: 'SPR002', path: rel, message: `Spec ID ${specId} already belongs to ${reused.path}.` });
  const draftRequirements = [...collectRequirementIdsFromContent(content, rel, requirementPatterns(config)).values()]
    .map(definition => definition.text).join('\n');
  const overlaps = projection.registry.specs
    .filter(entry => entry.path !== rel && existsSync(resolve(projectDir, entry.path)))
    .map(entry => {
      const priorContent = readFileSync(resolve(projectDir, entry.path), 'utf8');
      const priorRequirements = [...collectRequirementIdsFromContent(priorContent, entry.path, requirementPatterns(config)).values()]
        .map(definition => definition.text).join('\n');
      return {
        specId: entry.specId,
        path: entry.path,
        relationship: 'ambiguous',
        intent: entry.reviewed.lifecycle.context,
        implementation: entry.observed.implementationEvidence.length ? 'present' : 'unsupported',
        provenance: entry.observed.testEvidence.length ? 'spec-linked' : 'unknown',
        confidence: 'low',
        similarity: similarity(draftRequirements, priorRequirements),
      };
    })
    .filter(entry => entry.similarity >= 0.25)
    .sort((a, b) => b.similarity - a.similarity);
  return { status: blockers.length ? 'BLOCKED' : 'READY', specId, path: rel, briefing, blockers, overlaps };
}
