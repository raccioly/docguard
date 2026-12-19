import { hasWorkerConfig } from './shared-source.mjs';
import { applyDocRoles } from './shared-doc-roles.mjs';
/**
 * @implements docguard.evidence-scoped-verification#FR-010 {scope=file}
 * DocGuard — configuration loading.
 *
 * Extracted from docguard.mjs (v0.23.0) to break the demo.mjs → docguard.mjs
 * import cycle. demo.mjs runs guard/score against a temp fixture and needs
 * loadConfig, but docguard.mjs statically imports every command (including
 * demo). Importing loadConfig from here — which only pulls shared.mjs and
 * shared-ignore.mjs, never a command module — keeps the import graph acyclic.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { c, PROFILES, SEVERITY_LEVELS } from './shared.mjs';
import { CODES } from './findings.mjs';
import { mergeIgnoreFile, normalizeIgnoreConfig } from './shared-ignore.mjs';
import { detectProjectName, detectProjectProfile } from './scanners/project-type.mjs';
import { resolveEnforcement } from './enforcement.mjs';
import { readLabelConfig } from './shared-labels.mjs';
import { ignoreMacrosProblem } from './shared-ignore-macros.mjs';
import { ALL_VALIDATOR_KEYS, defaultValidatorConfig } from './validator-registry.mjs';

// The mode resolves in one place (specs/097-strict-by-default FR-001); it lives
// beside profile resolution for callers, and in enforcement.mjs so a module that
// only reads results never pulls the loader.
export { resolveEnforcement };

/** Document roles a role-scoped `findingSeverity` value may name (spec 095 FR-010). */
export const FINDING_SEVERITY_ROLES = Object.freeze(['agent-instruction', 'canonical']);

const reportedLabelProblems = new Set();

/**
 * `docs.language` and `docs.labelAliases` (spec 104 FR-007). A malformed value is
 * reported on stderr once per process and dropped, so the run continues as
 * English only (or without that alias), as `severity` values do; it never throws.
 * The cleaned values are written back so every later reader sees only valid ones.
 */
/** @implements docguard.document-languages#FR-007 */
function applyLabelConfig(merged) {
  const docs = merged.docs;
  if (!docs || typeof docs !== 'object' || Array.isArray(docs)) return;
  if (docs.language === undefined && docs.labelAliases === undefined) return;
  const read = readLabelConfig(docs);
  for (const problem of read.problems) {
    if (reportedLabelProblems.has(problem)) continue;
    reportedLabelProblems.add(problem);
    console.error(`${c.yellow}⚠ .docguard.json: ${problem}${c.reset}`);
  }
  if (docs.language !== undefined && !read.language) delete docs.language;
  if (docs.labelAliases !== undefined) {
    if (docs.labelAliases && typeof docs.labelAliases === 'object' && !Array.isArray(docs.labelAliases)) docs.labelAliases = read.aliases;
    else delete docs.labelAliases;
  }
}

/**
 * `docs.glossary` (spec 105 FR-001): a project-relative `.md` path inside the
 * project. A malformed value is reported on stderr once per process and dropped,
 * so the lookup falls back to docs/GLOSSARY.md, as a bad `docs.language` does.
 * @implements docguard.glossary-and-plain-writing#FR-001
 */
function applyGlossaryConfig(merged) {
  const docs = merged.docs;
  if (!docs || typeof docs !== 'object' || Array.isArray(docs) || docs.glossary === undefined) return;
  const value = docs.glossary;
  const parts = typeof value === 'string' ? value.replace(/\\/g, '/').split('/') : [];
  const ok = typeof value === 'string' && /\.md$/i.test(value) && !/^([A-Za-z]:|\/)/.test(value)
    && !parts.some(p => p === '..' || p.toLowerCase() === '.git');
  if (ok) return;
  const problem = `docs.glossary must be a project-relative path to a .md file inside the project, got ${JSON.stringify(value)}; using the default lookup (docs/GLOSSARY.md)`;
  if (!reportedLabelProblems.has(problem)) {
    reportedLabelProblems.add(problem);
    console.error(`${c.yellow}⚠ .docguard.json: ${problem}${c.reset}`);
  }
  delete docs.glossary;
}

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

export function loadConfig(projectDir, opts = {}) {
  const configPath = resolve(projectDir, '.docguard.json');
  const defaults = {
    // v0.26 (Bug #4): read the declared name from the root manifest
    // (pyproject/package.json/Cargo/composer/go.mod) before falling back to the
    // dir basename — otherwise a git-worktree slug becomes the project name.
    // An explicit `projectName` in .docguard.json still wins via deepMerge.
    projectName: detectProjectName(projectDir),
    // Legacy/unversioned fallback ONLY — the value a config is ASSUMED to be
    // when its file has no `version` field. NOT the current schema version
    // (that's CURRENT_SCHEMA_VERSION in shared.mjs, written by `init`). Kept low
    // on purpose so a versionless (pre-0.4) config still trips the upgrade nudge.
    version: '0.2',
    profile: 'standard',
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
    // All CDD document types — required vs optional
    documentTypes: {
      // Canonical (design intent) — required by default
      'docs-canonical/ARCHITECTURE.md':  { required: true,  category: 'canonical',      description: 'System design, components, layer boundaries' },
      'docs-canonical/DATA-MODEL.md':    { required: true,  category: 'canonical',      description: 'Database schemas, entities, relationships' },
      'docs-canonical/SECURITY.md':      { required: true,  category: 'canonical',      description: 'Authentication, authorization, secrets management' },
      'docs-canonical/TEST-SPEC.md':     { required: true,  category: 'canonical',      description: 'Test categories, coverage rules, service-to-test map' },
      'docs-canonical/ENVIRONMENT.md':   { required: true,  category: 'canonical',      description: 'Environment variables, setup steps, prerequisites' },
      'docs-canonical/DEPLOYMENT.md':    { required: false, category: 'canonical',      description: 'Infrastructure, CI/CD pipeline, DNS, monitoring' },
      'docs-canonical/ADR.md':           { required: false, category: 'canonical',      description: 'Architecture Decision Records with rationale' },
      // Implementation (current state) — optional by default
      'docs-implementation/KNOWN-GOTCHAS.md':    { required: false, category: 'implementation', description: 'Lessons learned — symptom/gotcha/fix format' },
      'docs-implementation/TROUBLESHOOTING.md':   { required: false, category: 'implementation', description: 'Error diagnosis guides by category' },
      'docs-implementation/RUNBOOKS.md':          { required: false, category: 'implementation', description: 'Operational procedures (deploy, rollback, backup)' },
      'docs-implementation/CURRENT-STATE.md':     { required: false, category: 'implementation', description: 'Deployment status, feature completion, tech debt' },
      'docs-implementation/VENDOR-BUGS.md':       { required: false, category: 'implementation', description: 'Third-party bug tracker with workarounds' },
      // Root files
      'AGENTS.md':     { required: true,  category: 'agent',    description: 'AI agent behavior rules and project context' },
      'CHANGELOG.md':  { required: true,  category: 'tracking', description: 'All notable changes per Keep a Changelog format' },
      'DRIFT-LOG.md':  { required: true,  category: 'tracking', description: 'Documented deviations from canonical docs' },
      'ROADMAP.md':    { required: false, category: 'tracking', description: 'Project phases, feature tracking, vision' },
    },
    sourcePatterns: {
      services: 'src/services/**/*.{ts,js,py,java}',
      routes: 'src/routes/**/*.{ts,js,py,java}',
      tests: 'tests/**/*.test.{ts,js,py,java}',
    },
    validators: defaultValidatorConfig(),
    codeComments: {
      mode: 'verified',
      minProseLines: null,
      allowExportedDocstrings: true,
      minBodyChangeRatio: 0.3,
    },
    findingSeverity: {},
  };

  if (existsSync(configPath)) {
    try {
      const userConfig = JSON.parse(readFileSync(configPath, 'utf-8'));
      if (!userConfig || typeof userConfig !== 'object' || Array.isArray(userConfig)) {
        throw new Error('.docguard.json must be a JSON object');
      }

      // Apply profile presets BEFORE merging user config
      // Profile sets the baseline, user config can override anything
      const profileName = userConfig.profile || defaults.profile;
      const profilePreset = PROFILES[profileName];
      const withProfile = profilePreset
        ? deepMerge(defaults, profilePreset)
        : defaults;

      // v0.17-P4: normalize validator/severity keys before merging so the
      // user can write either kebab-case (`test-spec`) or camelCase (`testSpec`)
      // and the internal lookups (always camelCase) still hit.
      const merged = deepMerge(withProfile, normalizeConfig(userConfig));
      // The schema allows one agent file as a string; every reader expects a
      // list (docguard.dogfood-findings#FR-001).
      if (typeof merged.requiredFiles?.agentFile === 'string') merged.requiredFiles.agentFile = [merged.requiredFiles.agentFile];
      merged.profile = profileName;
      // The `validators: false` entries the project wrote, itself or through its profile. A key
      // the registry defaults to off is not one: strict runs it without saying it ignored a setting.
      const writtenOff = Object.entries({ ...(profilePreset?.validators || {}), ...(normalizeConfig(userConfig).validators || {}) })
        .filter(([, value]) => value === false).map(([key]) => key);
      Object.defineProperty(merged, 'validatorsWrittenOff', { value: writtenOff, enumerable: false });

      // v0.24: severity accepts only high|medium|low and changes EXIT-CODE
      // weight — it never mutes a warning from display. A value like "off"
      // silently fell back to "medium", so users who wrote severity:{k:"off"}
      // expecting silence still saw the warning and got no feedback (field
      // report). Surface the misconfig and point at the real disable switch.
      if (merged.severity && typeof merged.severity === 'object') {
        for (const [key, val] of Object.entries(merged.severity)) {
          if (typeof val === 'string' && !SEVERITY_LEVELS.has(val.toLowerCase())) {
            console.error(`${c.yellow}⚠ .docguard.json: severity.${key} = "${val}" is not a valid level${c.reset} ${c.dim}(use high | medium | low). To silence a validator entirely, set ${c.reset}${c.cyan}validators.${key}: false${c.dim}.${c.reset}`);
          }
        }
      }
      if (merged.findingSeverity && typeof merged.findingSeverity === 'object') {
        for (const [code, val] of Object.entries(merged.findingSeverity)) {
          if (!Object.hasOwn(CODES, code)) {
            throw new Error(`findingSeverity.${code} is not a known finding code`);
          }
          // docguard.recorded-document-reviews#FR-010: { "<role>": level } scopes a level to a document role.
          if (val && typeof val === 'object' && !Array.isArray(val)) {
            for (const [role, level] of Object.entries(val)) {
              if (!FINDING_SEVERITY_ROLES.includes(role)) throw new Error(`findingSeverity.${code}.${role} is not a document role (use ${FINDING_SEVERITY_ROLES.join(' or ')})`);
              if (typeof level !== 'string' || !SEVERITY_LEVELS.has(level.toLowerCase())) throw new Error(`findingSeverity.${code}.${role} must be high, medium, or low`);
            }
            continue;
          }
          if (typeof val !== 'string' || !SEVERITY_LEVELS.has(val.toLowerCase())) {
            throw new Error(`findingSeverity.${code} must be high, medium, or low, or an object of document role to level`);
          }
        }
      }

      applyLabelConfig(merged);
      applyGlossaryConfig(merged);

      if (merged.codeComments !== undefined) {
        if (!merged.codeComments || typeof merged.codeComments !== 'object' || Array.isArray(merged.codeComments)) {
          throw new Error('codeComments must be a JSON object');
        }
        if (merged.codeComments.mode !== undefined && merged.codeComments.mode !== 'verified' && merged.codeComments.mode !== 'pointers-only') {
          throw new Error(`codeComments.mode must be "verified" or "pointers-only", got ${JSON.stringify(merged.codeComments.mode)}`);
        }
      }

      // docguard.ignore-macros#FR-001: a bad macro list stops every command like any other configuration error, tier on or off.
      const ignoreMacros = merged.anchors?.treeSitter?.ignoreMacros;
      const macroProblem = ignoreMacros === undefined ? null : ignoreMacrosProblem(ignoreMacros);
      if (macroProblem) throw new Error(macroProblem);

      // FR-001: a malformed `enforcement` is a configuration error, reported like
      // a bad findingSeverity. The key is never defaulted here, so a run can tell
      // a chosen mode (source "config") from the default (source "default").
      resolveEnforcement(merged);

      // Auto-detect project type if not set
      if (!merged.projectType) {
        merged.projectType = autoDetectProjectType(projectDir);
      }
      // Ensure projectTypeConfig has sensible defaults based on type
      merged.projectTypeConfig = {
        ...getProjectTypeDefaults(merged.projectType),
        ...(merged.projectTypeConfig || {}),
      };
      // Normalize testPattern (string) → testPatterns (array) for backward compat
      if (merged.testPattern && !merged.testPatterns) {
        merged.testPatterns = [merged.testPattern];
      } else if (merged.testPattern && merged.testPatterns) {
        // Both set — merge, deduplicate
        if (!merged.testPatterns.includes(merged.testPattern)) {
          merged.testPatterns.push(merged.testPattern);
        }
      }
      // Merge .docguardignore patterns into config.ignore so every validator
      // honors them without having to know about the file.
      normalizeIgnoreConfig(merged);
      mergeIgnoreFile(projectDir, merged);
      return applyDocRoles(projectDir, merged);
    } catch (e) {
      if (opts.throwOnError) throw new ConfigError(e.message);
      console.error(`${c.red}Error parsing .docguard.json: ${e.message}${c.reset}`);
      process.exit(1);
    }
  }

  // No config file — auto-detect everything
  defaults.projectType = autoDetectProjectType(projectDir);
  defaults.projectTypeConfig = getProjectTypeDefaults(defaults.projectType);
  // .docguardignore is read even when no .docguard.json exists — keeps
  // ignore-only projects (no config but want to skip paths) working.
  normalizeIgnoreConfig(defaults);
  mergeIgnoreFile(projectDir, defaults);
  return applyDocRoles(projectDir, defaults);
}

// PROFILES is exported from shared.mjs (re-exported at line 43)

/**
 * Auto-detect project type: 'cli' | 'library' | 'webapp' | 'api' | 'unknown'.
 *
 * One detector: the ecosystem profile (scanners/project-type.mjs), which
 * reads every manifest DocGuard supports. A root ecosystem that names a
 * framework or a kind wins over a root `library` (a Python service with a
 * package.json for tooling), and a `service` with a web framework is an
 * `api`. A Worker config is checked first, as before.
 * @implements docguard.python-extraction#FR-010
 * @implements docguard.output-ux#FR-015
 */
const KIND_TO_PROJECT_TYPE = { __proto__: null, cli: 'cli', library: 'library', webapp: 'webapp', api: 'api', service: 'api' };

export function autoDetectProjectType(dir) {
  if (hasWorkerConfig(dir)) return 'api';
  let profile;
  try { profile = detectProjectProfile(dir); } catch { return 'unknown'; }
  const roots = profile.ecosystems.filter(e => e.dir === '.');
  const pick = roots.find(e => e.kind !== 'library') || profile.primary;
  if (!pick) return 'unknown';
  // A package.json with no entry point, no bin and no framework is not
  // evidence of a library; keep the historical 'unknown' for it.
  if (pick.kind === 'library' && pick.manifest === 'package.json' && !hasLibraryEntry(dir)) return 'unknown';
  // A `service` is an API only when a web framework says so; a bare Go
  // main package stays 'unknown', as before.
  if (pick.kind === 'service' && !pick.framework) return 'unknown';
  return KIND_TO_PROJECT_TYPE[pick.kind] || 'unknown';
}

function hasLibraryEntry(dir) {
  try {
    const pkg = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf-8'));
    return !!(pkg.main || pkg.exports || pkg.module);
  } catch { return false; }
}

/**
 * Get default projectTypeConfig for a given project type.
 */
export function getProjectTypeDefaults(type) {
  const defaults = {
    cli:     { needsEnvVars: false, needsEnvExample: false, needsE2E: false, needsDatabase: false, testFramework: 'node:test', runCommand: null },
    library: { needsEnvVars: false, needsEnvExample: false, needsE2E: false, needsDatabase: false, testFramework: 'vitest',    runCommand: null },
    webapp:  { needsEnvVars: true,  needsEnvExample: true,  needsE2E: true,  needsDatabase: true,  testFramework: 'vitest',    runCommand: 'npm run dev' },
    api:     { needsEnvVars: true,  needsEnvExample: true,  needsE2E: false, needsDatabase: true,  testFramework: 'vitest',    runCommand: 'npm run dev' },
    unknown: { needsEnvVars: true,  needsEnvExample: true,  needsE2E: false, needsDatabase: true,  testFramework: null,        runCommand: null },
  };
  return defaults[type] || defaults.unknown;
}

/**
 * v0.17-P4: normalize validator-key naming so users can write either
 * `validators: { "test-spec": true }` (kebab-case, matches CLI display)
 * or `validators: { testSpec: true }` (camelCase, matches JSON internals)
 * in `.docguard.json`. We normalize the WHOLE config tree's known validator
 * keys to camelCase before merging. Same treatment applied to `severity`.
 *
 * Non-validator keys are left alone. Unknown keys (forward-compat) are
 * normalized blindly: kebab-case→camelCase always.
 */
const _KNOWN_VALIDATORS = ALL_VALIDATOR_KEYS;

function _kebabToCamel(k) {
  return k.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
}

function _normalizeValidatorKeys(map) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return map;
  const out = {};
  for (const [k, v] of Object.entries(map)) {
    const normalized = k.includes('-') ? _kebabToCamel(k) : k;
    out[normalized] = v;
  }
  return out;
}

function normalizeConfig(cfg) {
  if (!cfg || typeof cfg !== 'object') return cfg;
  const out = { ...cfg };
  if (out.validators) out.validators = _normalizeValidatorKeys(out.validators);
  if (out.severity)   out.severity   = _normalizeValidatorKeys(out.severity);
  if (out.findingSeverity && typeof out.findingSeverity === 'object' && !Array.isArray(out.findingSeverity)) {
    const normalized = {};
    for (const [rawCode, value] of Object.entries(out.findingSeverity)) {
      const code = rawCode.toUpperCase();
      if (Object.hasOwn(normalized, code)) {
        throw new Error(`findingSeverity contains duplicate code ${code}`);
      }
      normalized[code] = typeof value === 'string' ? value.toLowerCase()
        : value && typeof value === 'object' && !Array.isArray(value)
          ? Object.fromEntries(Object.entries(value).map(([r, l]) => [r, typeof l === 'string' ? l.toLowerCase() : l]))
          : value;
    }
    out.findingSeverity = normalized;
  }
  return out;
}

const UNSAFE_MERGE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

function deepMerge(target, source) {
  const result = isPlainObject(target) ? { ...target } : {};
  if (!isPlainObject(source)) return result;
  for (const key of Object.keys(source)) {
    if (UNSAFE_MERGE_KEYS.has(key)) continue;
    if (isPlainObject(source[key])) {
      result[key] = deepMerge(isPlainObject(result[key]) ? result[key] : {}, source[key]);
    } else {
      result[key] = source[key];
    }
  }
  return result;
}
