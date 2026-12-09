/**
 * Shared constants for DocGuard CLI — colors, profiles, version.
 * Extracted from docguard.mjs to break circular dependencies.
 * All commands import from here instead of docguard.mjs.
 * @implements docguard.adoption-workflow-integrity#FR-007
 * @implements docguard.adoption-workflow-integrity#FR-008
 */

import { PRODUCT_SECRET_CODE } from './enforcement.mjs';
import { readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIgnoreFilter, loadDocguardIgnore } from './shared-ignore.mjs';
import { codeDefaultLevel } from './findings.mjs';
import { aliasesFor, foldHeading, idForEnglishLabel, mentionsHeadingMarker, scanHeadingMarkers } from './shared-labels.mjs';

/**
 * Current .docguard.json schema version that this CLI version writes via
 * `docguard init`. Bump this when adding fields that need migration (e.g.
 * v0.12 adds `severity` overrides per validator).
 *
 * The post-guard nudge fires when an existing project's stored
 * `.docguard.json.version` is BEHIND this constant — pointing users at
 * `docguard upgrade` to migrate.
 */
export const CURRENT_SCHEMA_VERSION = '0.6';

/**
 * The version of the DocGuard TOOL, read from the package manifest — the single
 * source of truth, so a release bump cannot leave a stale literal behind.
 *
 * NOT to be confused with CURRENT_SCHEMA_VERSION above, or with a project's
 * `.docguard.json.version`: those describe the CONFIG FILE FORMAT and move on
 * their own, much slower, schedule. Anything user-facing that says "DocGuard
 * vX" means this constant. (llms.txt quoted the config schema version for
 * several releases and told every adopter the tool was "v0.6".)
 */
export const TOOL_VERSION = JSON.parse(
  readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf-8')
).version;

/**
 * Allowed severity values for per-validator `severity` overrides in
 * `.docguard.json`. Affects EXIT-CODE behavior of `docguard guard`:
 *   - 'high':   warnings from this validator fail CI (exit 1)
 *   - 'medium': default — warnings exit 2 (informational)
 *   - 'low':    warnings ignored for exit code (exit 0)
 *
 * Display (the per-validator status lines and the summary) is unchanged
 * regardless of severity — severity is a CI/operational knob, not a UI one.
 */
export const SEVERITY_LEVELS = new Set(['high', 'medium', 'low']);

/**
 * Resolve a validator's effective severity from config.
 * Returns 'medium' (default) if no override is set or the override is bogus.
 */
export function resolveSeverity(config, validatorKey) {
  const s = config && config.severity && config.severity[validatorKey];
  if (typeof s === 'string' && SEVERITY_LEVELS.has(s.toLowerCase())) {
    return s.toLowerCase();
  }
  return 'medium';
}

/**
 * Resolve the enforcement level for one structured finding. Exact finding-code
 * policy wins over validator policy. Without an exact override, intrinsic
 * errors remain blocking, a code registered as informational stays
 * informational (it is more specific than its validator's policy), and
 * validator severity reweights the remaining warnings. Under strict (the
 * optional context from `strictFindingContext`) the order of FR-008 applies.
 */
export function resolveFindingEnforcement(config, finding, validatorKey, strictContext = null) {
  const code = typeof finding?.code === 'string' ? finding.code.toUpperCase() : null;
  let exact = code && config?.findingSeverity?.[code];
  // docguard.recorded-document-reviews#FR-010: a role-scoped level applies only
  // to findings about a document in that role; others keep the default.
  if (exact && typeof exact === 'object' && !Array.isArray(exact)) exact = finding?.documentRole ? exact[finding.documentRole] : undefined;
  const normalizedExact = typeof exact === 'string' ? exact.toLowerCase() : null;
  if (normalizedExact && SEVERITY_LEVELS.has(normalizedExact)) {
    return {
      level: normalizedExact === 'high' ? 'error' : normalizedExact === 'medium' ? 'warn' : 'info',
      source: 'finding',
      key: code,
    };
  }
  if (strictContext) {
    // specs/097 FR-008, after the exact override above: a gating code is an error (a finding in a
    // test path is never gating); an intrinsic error stays one only for a code on the closed list;
    // an intrinsic error of a validator the 0.47.0 defaults left off is a warning until its code gates.
    const gating = code && strictContext.gating.has(code) && finding?.context !== 'test-path';
    if (gating) return { level: 'error', source: 'gating', key: code };
    if (finding?.severity === 'error') {
      if (code && strictContext.closed.has(code)) return { level: 'error', source: 'intrinsic', key: code };
      // @implements docguard.product-secrets-fail#FR-001
      // docguard.product-secrets-fail#FR-001: a possible secret in product code fails under strict by default;
      // "enforcement": { "productSecrets": "warn" } opts out (it is then counted as demoted, and said). A project
      // that turned "security" on keeps the intrinsic error below, whatever productSecrets says.
      if (code && PRODUCT_SECRET_CODE.test(code) && finding?.context !== 'test-path' && strictContext.offByDefault.has(validatorKey)) {
        return strictContext.productSecrets === 'warn'
          ? { level: 'warn', source: 'strict-demoted', key: code }
          : { level: 'error', source: 'strict-product-secret', key: code };
      }
      if (strictContext.offByDefault.has(validatorKey)) return { level: 'warn', source: 'strict-demoted', key: code };
      // docguard.field-report-fixes#FR-001: a project that turned the validator on keeps its errors, except in a
      // test path, which never fails a strict build (spec 097).
      if (finding?.context === 'test-path' && strictContext.testPathOnly?.has(validatorKey)) return { level: 'warn', source: 'strict-test-path', key: code };
    }
  }
  if (finding?.severity === 'error') {
    return { level: 'error', source: 'intrinsic', key: code };
  }
  const codeLevel = codeDefaultLevel(code);
  if (codeLevel) return { level: codeLevel, source: 'code', key: code };
  const validatorSeverity = resolveSeverity(config, validatorKey);
  return {
    level: validatorSeverity === 'high' ? 'error' : validatorSeverity === 'low' ? 'info' : 'warn',
    source: 'validator',
    key: validatorKey,
  };
}

// ── Canonical section heading matching ─────────────────────────────────────
/**
 * Required canonical sections used to be matched by literal substring, so an
 * arc42/C4 doc with "## 5.4 Layer boundaries" or "## Building Block View"
 * scored as if the section were absent — the validator made well-structured
 * docs look WORSE than the skeleton (field report). These synonyms + section-
 * number tolerance let equivalent headings count. Synonyms only ever ADD
 * matches; the literal canonical heading always still passes.
 *
 * Keyed by the normalized canonical heading (lowercase, alphanumerics + spaces).
 */
export const SECTION_SYNONYMS = {
  'system overview':       ['system context', 'system summary', 'introduction and goals', 'context and scope', 'overview and goals'],
  'component map':         ['components', 'component overview', 'building block view', 'building blocks', 'containers', 'module overview'],
  'tech stack':            ['technology stack', 'technologies', 'technical stack'],
  'entities':              ['entity definitions', 'data model', 'domain model', 'data entities'],
  'authentication':        ['auth', 'authn', 'authentication and authorization', 'identity'],
  'secrets management':    ['secrets', 'secret management', 'secrets handling', 'credentials', 'credential management'],
  'test categories':       ['test types', 'categories of tests', 'test strategy', 'testing strategy', 'test approach'],
  'coverage rules':        ['coverage', 'coverage targets', 'coverage goals', 'coverage requirements', 'coverage policy'],
  'environment variables': ['env vars', 'environment variable', 'environment', 'configuration', 'config variables', 'environment configuration', 'runtime configuration'],
  'setup steps':           ['setup', 'getting started', 'installation', 'setup instructions', 'local setup', 'quick start'],
  'layer boundaries':      ['layers', 'layering', 'module boundaries', 'layer boundary', 'boundaries'],
  'external dependencies': ['dependencies', 'external systems', 'third party dependencies', 'integrations', 'external interfaces'],
  'revision history':      ['changelog', 'change history', 'history', 'revisions', 'document history', 'change log'],
};

/**
 * Normalize a markdown heading: drop #, leading arc42-style numbers, punctuation.
 * The legacy form keeps only `[a-z0-9]`, and an English project meets nothing
 * else. With `unicode` (a non-English `docs.language`, spec 104 FR-006) case and
 * diacritics are folded and Unicode letters and digits are kept. Both start
 * from NFC (spec 104 FR-020).
 * @implements docguard.document-languages#FR-020
 */
function normalizeHeadingText(line, unicode = false) {
  if (unicode) return foldHeading(line);
  // NFC first (FR-020): a decomposed accent (`a` + U+0303) and a composed one (`ã`)
  // are the same heading, and both read as the same separator below.
  return line
    .normalize('NFC')
    .replace(/^#{1,6}\s*/, '')             // strip leading #s
    .replace(/^\d+(?:\.\d+)*\.?\s+/, '')   // strip leading "5.4 " / "3. " section numbers
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')           // non-alphanumeric → single space
    .trim();
}

/**
 * Synonyms too generic to name a section inside a longer heading: they count
 * only as the whole heading, or followed by a word that names the variables
 * ("reference", "variables", "env", …). "## Configuration" and
 * "## Configuration Reference" name the Environment Variables section;
 * "## Configuration Files", "## Production environment" and "## Test
 * environment" do not. Every other phrase matches as before, inside a longer
 * heading too ("## Data Models", "## 2. Architecture Layers").
 * @implements docguard.doc-validator-fidelity#FR-001
 */
const WHOLE_HEADING_SYNONYMS = new Set(['environment', 'configuration']);
// What may follow them and still name the variables: "Configuration Variables",
// "Configuration (.env)", "Configuration Reference".
const GENERIC_SUFFIXES = ['reference', 'variables', 'vars', 'env', 'settings', 'options', 'keys'];

/** Whether a normalized heading names `phrase`. */
function headingNames(norm, phrase) {
  if (WHOLE_HEADING_SYNONYMS.has(phrase)) return norm === phrase || GENERIC_SUFFIXES.some(suffix => norm === `${phrase} ${suffix}`);
  return norm.includes(phrase);
}

/** The synonyms of a canonical heading key (own keys only). */
function synonymsOf(key) {
  return Object.hasOwn(SECTION_SYNONYMS, key) ? SECTION_SYNONYMS[key] : [];
}

/**
 * The headings of a document that a `docguard:heading` marker has claimed: a
 * heading with a valid marker satisfies that id and no other, so its text is
 * not matched against the labels of other ids (spec 104 edge case "the marker
 * wins"). Null when the document has no valid marker, which is every document
 * of an English project that has not adopted the marker.
 */
function markerClaims(content) {
  if (!mentionsHeadingMarker(content)) return null;
  const valid = scanHeadingMarkers(content).placed.filter(marker => marker.valid);
  return valid.length ? valid : null;
}

/** The whole heading equals an alias of `id` (built-in set first, then the project's). */
function aliasMatcher(id, labels) {
  const keys = new Set(aliasesFor(id, labels).map(alias => normalizeHeadingText(alias, labels.unicode)).filter(Boolean));
  return norm => keys.has(norm);
}

/**
 * How a document answers a required section: `present`, `missing`, or
 * `unsupported`, which means the section is absent under every form, the
 * project's `docs.language` has no built-in alias set and is not English, so
 * DocGuard cannot tell a missing section from one written in that language. A
 * caller reports `unsupported` (never as a missing-section finding) and a marker
 * or a `docs.labelAliases` entry resolves it (spec 104 FR-011).
 *
 * Resolution order (FR-005): a `docguard:heading` marker for the id on a
 * heading; the English label or an English synonym, as today; an alias of the
 * configured language; an alias of `docs.labelAliases`. With no `labels` (no
 * `docs.language`) and no marker in the document this is the legacy matcher,
 * line for line.
 *
 * @param {string} content markdown file contents
 * @param {string} canonicalHeading e.g. '## Component Map' or 'Component Map'
 * @param {object|null} [labels] the project's `labelContext(config)`
 * @returns {'present'|'missing'|'unsupported'}
 * @implements docguard.document-languages#FR-005
 * @implements docguard.document-languages#FR-006
 */
export function sectionState(content, canonicalHeading, labels = null) {
  const unicode = !!labels?.unicode;
  const key = normalizeHeadingText(canonicalHeading, unicode);
  if (!key) return 'missing';
  const claims = markerClaims(content);
  const id = labels || claims ? idForEnglishLabel(canonicalHeading) : null;
  if (id && claims?.some(marker => marker.id === id)) return 'present';
  const synonyms = synonymsOf(key);
  const taken = claims ? new Set(claims.map(marker => marker.headingLine)) : null;
  let headings;
  if (taken) {
    headings = [];
    String(content).split('\n').forEach((line, i) => { if (!taken.has(i) && /^#{2,6}\s+.+$/.test(line)) headings.push(line); });
  } else headings = content.match(/^#{2,6}\s+.+$/gm) || [];
  const isAlias = labels && id ? aliasMatcher(id, labels) : null;
  for (const line of headings) {
    const norm = normalizeHeadingText(line, unicode);
    if (headingNames(norm, key)) return 'present';
    for (const phrase of synonyms) if (headingNames(norm, phrase)) return 'present';
  }
  if (isAlias) for (const line of headings) if (isAlias(normalizeHeadingText(line, unicode))) return 'present';
  return labels?.unsupported && id ? 'unsupported' : 'missing';
}

/**
 * True if `content` has an H2–H6 heading equivalent to `canonicalHeading` —
 * the exact text, a known synonym, or the same text behind an arc42-style
 * section number (e.g. "## 5.4 Layer boundaries" satisfies "## Layer Boundaries"),
 * a marker (`<!-- docguard:heading <id> -->`), or an alias of `docs.language`.
 *
 * @param {string} content - markdown file contents
 * @param {string} canonicalHeading - e.g. '## Component Map' or 'Component Map'
 * @param {object|null} [labels] - `labelContext(config)`; omit for English only
 */
export function docHasSection(content, canonicalHeading, labels = null) {
  return sectionState(content, canonicalHeading, labels) === 'present';
}

/**
 * Index of the line holding the H2–H6 heading that satisfies `canonicalHeading`
 * (the same equivalence docHasSection uses), or -1. Fenced blocks are skipped.
 * A marker wins; then an exact match wins over a containing one, which wins over
 * a synonym, which wins over an alias, so `## Environment Variables` is chosen
 * over an earlier `## Environment Setup`.
 * @implements docguard.generated-docs-consistency#FR-003
 * @implements docguard.document-languages#FR-008
 */
export function findSectionHeading(content, canonicalHeading, labels = null) {
  const unicode = !!labels?.unicode;
  const key = normalizeHeadingText(canonicalHeading, unicode);
  if (!key) return -1;
  const claims = markerClaims(content);
  const id = labels || claims ? idForEnglishLabel(canonicalHeading) : null;
  if (id && claims) {
    const hit = claims.find(marker => marker.id === id);
    if (hit) return hit.headingLine;
  }
  const taken = claims ? new Set(claims.map(marker => marker.headingLine)) : null;
  const lines = String(content).split('\n');
  const headings = [];
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const marker = lines[i].match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) { if (marker && marker[1][0] === fence[0]) fence = null; continue; }
    if (marker) { fence = marker[1]; continue; }
    if (taken?.has(i)) continue;
    if (/^#{2,6}\s+\S/.test(lines[i])) headings.push({ i, norm: normalizeHeadingText(lines[i], unicode) });
  }
  const isAlias = labels && id ? aliasMatcher(id, labels) : null;
  const tiers = [
    h => h.norm === key,
    h => h.norm.includes(key),
    h => synonymsOf(key).some(phrase => headingNames(h.norm, phrase)),
    h => isAlias?.(h.norm),
  ];
  for (const test of tiers) {
    const hit = headings.find(test);
    if (hit) return hit.i;
  }
  return -1;
}

/**
 * The lines (0-based) of the headings, outside code fences, that satisfy `id`
 * by a marker or an alias of the configured language. English labels are not
 * matched: a caller with its own English matcher (Test-Spec, `sync --tests`)
 * adds this as an extra way to say the same thing, and an English project
 * (`labels` null, no marker) gets none.
 * @implements docguard.document-languages#FR-008
 */
export function headingsForId(content, id, labels = null) {
  const claims = markerClaims(content);
  if (!labels && !claims) return [];
  const out = new Set();
  for (const marker of claims || []) if (marker.id === id) out.add(marker.headingLine);
  if (labels) {
    const isAlias = aliasMatcher(id, labels);
    const taken = claims ? new Set(claims.map(marker => marker.headingLine)) : null;
    const lines = String(content).split('\n');
    let fence = null;
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^\s{0,3}(`{3,}|~{3,})/);
      if (fence) { if (m && m[1][0] === fence[0]) fence = null; continue; }
      if (m) { fence = m[1]; continue; }
      if (taken?.has(i) || !/^#{1,6}\s+\S/.test(lines[i])) continue;
      if (isAlias(normalizeHeadingText(lines[i], labels.unicode))) out.add(i);
    }
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * Parse a dotted-decimal version string into a tuple of integers for
 * comparison. Tolerates extra suffixes (e.g. `0.4-beta` → [0, 4]).
 * Returns null when the string is unparseable.
 */
export function parseVersion(v) {
  if (!v || typeof v !== 'string') return null;
  const m = v.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  if (!m) return null;
  return [Number(m[1] || 0), Number(m[2] || 0), Number(m[3] || 0)];
}

/**
 * Compare two version strings. Returns -1 if a<b, 0 if equal, 1 if a>b.
 * Unparseable inputs sort as equal (no nag).
 */
export function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i] < pb[i]) return -1;
    if (pa[i] > pb[i]) return 1;
  }
  return 0;
}

// ── Colors (ANSI escape codes, zero deps) ──────────────────────────────────
/**
 * Whether to print ANSI colour (docguard.output-ux#FR-002). `FORCE_COLOR`
 * wins, as in Node itself: any value but `0` forces colour on, `0` turns it
 * off. Otherwise a non-empty `NO_COLOR` (no-color.org) turns it off, and so
 * does a stdout that is not a terminal: the artifacts colour corrupts (piped
 * output, redirected files) are on stdout.
 * @implements docguard.output-ux#FR-002
 */
export function colorEnabled(env = process.env, stream = process.stdout) {
  if (env.FORCE_COLOR !== undefined) return env.FORCE_COLOR !== '0';
  if (env.NO_COLOR) return false;
  return Boolean(stream && stream.isTTY);
}

const ANSI_CODES = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  bgRed: '\x1b[41m',
  bgGreen: '\x1b[42m',
  bgYellow: '\x1b[43m',
};

/** The palette every command prints through: empty strings when colour is off. */
export const c = colorEnabled()
  ? { ...ANSI_CODES }
  : Object.fromEntries(Object.keys(ANSI_CODES).map(key => [key, '']));

// ── Compliance Profiles ───────────────────────────────────────────────────
export const PROFILES = {
  __proto__: null,
  starter: {
    description: 'Minimal CDD — architecture + changelog, no Spec Kit framework scaffold (pass --spec-kit to add it). For side projects and prototypes.',
    requiredFiles: {
      canonical: [
        'docs-canonical/ARCHITECTURE.md',
      ],
      agentFile: ['AGENTS.md', 'CLAUDE.md'],
      changelog: 'CHANGELOG.md',
      driftLog: 'DRIFT-LOG.md',
    },
    validators: {
      structure: true,
      docsSync: true,
      drift: false,
      changelog: true,
      architecture: false,
      testSpec: false,
      security: false,
      environment: false,
      freshness: false,
    },
  },
  standard: {
    description: 'Full CDD — all 5 canonical docs. For team projects.',
    // Uses the defaults — no overrides needed
  },
  enterprise: {
    description: 'Strict CDD — all docs, all validators, freshness enforced. For regulated/enterprise projects.',
    validators: {
      structure: true,
      docsSync: true,
      drift: true,
      changelog: true,
      architecture: true,
      testSpec: true,
      security: true,
      environment: true,
      freshness: true,
    },
  },
  // F3 (field report): non-web-centric profiles. The default doc set assumes an
  // HTTP API + database; for a CLI or library that structure fights the project.
  // These drop the HTTP/DB-shaped requirements. (A bespoke CLI-REFERENCE doc type
  // is a separate, larger follow-up; until then API-REFERENCE doubles as the
  // library's module-API reference.)
  cli: {
    description: 'CLI / command-line tool — no HTTP API or database assumed.',
    requiredFiles: {
      canonical: [
        'docs-canonical/ARCHITECTURE.md',
        'docs-canonical/TEST-SPEC.md',
        'docs-canonical/SECURITY.md',
        'docs-canonical/ENVIRONMENT.md',
      ],
      agentFile: ['AGENTS.md', 'CLAUDE.md'],
      changelog: 'CHANGELOG.md',
      driftLog: 'DRIFT-LOG.md',
    },
  },
  library: {
    description: 'Library / package — public API matters; no HTTP server or DB assumed.',
    requiredFiles: {
      canonical: [
        'docs-canonical/ARCHITECTURE.md',
        'docs-canonical/API-REFERENCE.md',
        'docs-canonical/TEST-SPEC.md',
      ],
      agentFile: ['AGENTS.md', 'CLAUDE.md'],
      changelog: 'CHANGELOG.md',
      driftLog: 'DRIFT-LOG.md',
    },
  },
  'enterprise-ai': {
    description: 'EU AI Act compliance — Annex IV documentation requirements, ALCOA+ alignment, strict freshness. For AI/ML projects under regulatory scrutiny.',
    requiredFiles: {
      canonical: [
        'docs-canonical/ARCHITECTURE.md',
        'docs-canonical/DATA-MODEL.md',
        'docs-canonical/SECURITY.md',
        'docs-canonical/TEST-SPEC.md',
        'docs-canonical/ENVIRONMENT.md',
      ],
      agentFile: ['AGENTS.md', 'CLAUDE.md'],
      changelog: 'CHANGELOG.md',
      driftLog: 'DRIFT-LOG.md',
    },
    validators: {
      structure: true,
      docsSync: true,
      drift: true,
      changelog: true,
      architecture: true,
      testSpec: true,
      security: true,
      environment: true,
      freshness: true,
      docQuality: true,
      todoTracking: true,
      schemaSync: true,
    },
    // Stricter freshness threshold — 14 days instead of 30
    freshness: { maxDaysStale: 14 },
    // SECURITY.md must have Risk Assessment section
    requiredSections: {
      'SECURITY.md': ['Risk Assessment', 'Threat Model'],
    },
  },
};

// ── .docguardignore Support ───────────────────────────────────────────────

/**
 * Conventional documentation-home directory names. A folder named one of these
 * is unambiguously "docs DocGuard governs" — distinct from arbitrary markdown
 * buried in a non-doc subdir (security/wolf-archive/, vendored toolkits), which
 * the downstream-project scoping fix deliberately excludes. We auto-track the
 * former and never blanket-walk the latter.
 */
export const DEFAULT_DOC_DIRS = [
  'docs', 'doc', 'documentation', 'docs-canonical', 'docs-implementation',
  'guides', 'guide', 'handbook', 'manual', 'wiki', 'extensions',
];

/**
 * Resolve the documentation-home directories for a project (relative dir paths,
 * no trailing slash). Single source of truth so the claim scanner and the
 * coverage map agree — "tracked" must mean "actually scanned," never a label
 * the scanner ignores.
 *
 * Auto-detects the conventional doc-home names that actually exist at the root,
 * plus the Docusaurus-style `website/docs`. `config.docs.dirs` EXTENDS that set
 * (adds non-standard homes like a project's `wiki/`) rather than replacing it —
 * the least-surprising model, since the whole point is to track MORE clearly-doc
 * folders automatically. To EXCLUDE a conventional dir, use `.docguardignore`.
 * NAMED dirs only — this never walks arbitrary subdirectories (that was the
 * false-positive flood the scoping fix removed).
 *
 * @param {string} projectDir
 * @param {object} [config]
 * @returns {string[]} relative directory paths (e.g. ['docs', 'documentation'])
 */
export function resolveDocDirs(projectDir, config = {}) {
  const isDir = (rel) => {
    try { return statSync(resolve(projectDir, rel)).isDirectory(); } catch { return false; }
  };
  const out = new Set(DEFAULT_DOC_DIRS.filter(isDir));
  if (isDir('website/docs')) out.add('website/docs');
  const declared = config && config.docs && Array.isArray(config.docs.dirs) ? config.docs.dirs : [];
  for (const d of declared) {
    const norm = String(d).replace(/\\/g, '/').replace(/\/+$/, '');
    if (norm) out.add(norm);
  }
  return [...out];
}

/**
 * Load ignore patterns from .docguardignore (like .gitignore).
 * Returns a function that checks if a relative path should be ignored.
 *
 * Format: one pattern per line, # comments, blank lines skipped.
 * Supports simple glob: * (any chars), ** (any path segments).
 *
 * @param {string} projectDir - Project root
 * @returns {(relPath: string) => boolean} - Returns true if file should be ignored
 */
export function loadIgnorePatterns(projectDir) {
  // One parser for .docguardignore (docguard.ignore-and-todo-parsing#FR-001).
  // This used to be a private copy of shared-ignore's glob compiler that never
  // received its gitignore-style `dir/` fix, so `fixtures/` was honoured by
  // some checks and silently ignored by others.
  return buildIgnoreFilter(loadDocguardIgnore(projectDir));
}
