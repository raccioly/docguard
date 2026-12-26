import { compactGuardResult } from '../shared-guard-json.mjs';
import { openRunContext, closeRunContext } from '../run-context.mjs';
import { NATIVE_LANGUAGES, NATIVE_READER_SETTING, nativeLanguageFor, nativeReaderLanguages } from '../scanners/native-names.mjs';
import { isSpecArtifact, specRootConfig, specRoots } from '../shared-spec-roots.mjs';
import { agentInstructionDocs } from '../shared-agent-instructions.mjs';
import { fileKind, FILE_KINDS } from '../shared-file-kind.mjs';
import { readSpecRegistry } from '../scanners/spec-registry.mjs';
import { evidenceHubs, HUB_THRESHOLD } from '../scanners/stale-completions.mjs';
import { describeCheckCoverage, summarizeCheckCoverage, deriveVerdict, summarizeVerdicts } from '../validator-coverage.mjs';
import { VALIDATOR_REGISTRY, ALL_VALIDATOR_KEYS, CHANGED_ONLY_VALIDATORS } from '../validator-registry.mjs';
import { openObservations, closeObservations } from '../observations.mjs';
import { requiredCheckStatus } from '../required-checks.mjs';
import { listValidatorMarkers } from '../validator-markers.mjs';
import { resolveEnforcement, buildStrictReport, adoptLines, couldNotReadLines, strictSummaryLines, strictFindingContext, modeLine, guardExitDecision, guardBlockedBy } from '../enforcement.mjs';
import { applyDocRoles } from '../shared-doc-roles.mjs';
/**
 * @implements docguard.evidence-scoped-verification#FR-010 {scope=file}
 * @implements docguard.output-ux#FR-001 {scope=file}
 * @implements docguard.output-ux#FR-008 {scope=file}
 * @implements docguard.file-kinds#FR-014 {scope=file}
 * Guard Command — Validate project against its canonical documentation
 * Runs all enabled validators and reports results.
 *
 * Two modes:
 *   runGuard()         → prints to console, exits with code
 *   runGuardInternal() → returns data, no side effects (for diagnose, ci)
 */

import { c, resolveSeverity, resolveFindingEnforcement, loadIgnorePatterns, resolveDocDirs } from '../shared.mjs';
import { walkFiles, buildIgnoreFilter, normalizeIgnoreConfig, relPosix, shouldIgnore } from '../shared-ignore.mjs';
import { ABSENCE_CLAIM_CODES, CODES, mkFinding, resultFromFindings } from '../findings.mjs';
import { loadValidatorSuppressions } from '../validator-markers.mjs';
import { detectAgentMode, isSpecKitInitialized } from '../ensure-skills.mjs';
import { readAgentSurface, agentCommand, commandHint } from '../agent-surface.mjs';
import { findConstitution } from '../scanners/speckit.mjs';
import { checkUpgradeStatus } from './upgrade.mjs';
import { changedFilesSince, hasPendingTrackedChanges, isGitRepo, listTrackedFiles, workingTreeChangedFiles } from '../shared-git.mjs';
import { claimDocumentsNotSupported, extractSemanticClaims } from '../scanners/semantic-claims.mjs';
import { toSarif } from '../writers/sarif.mjs';
import { toJUnit } from '../writers/junit.mjs';
import { loadBaseline, saveBaseline, fingerprintFinding, legacyFingerprint, baselineAgeDays } from '../writers/baseline.mjs';
import { findDuplicateStateFiles, resolveStatePath } from '../shared-state-paths.mjs';
import { backupDocuments } from '../shared-backup-documents.mjs';
import { collapseMirrorFindings, identicalClusters, MIRROR_DRIFT_CODES, mirrorDrift } from '../shared-mirrors.mjs';
import { precisionEvidenceBlock, deriveGatingSet } from '../precision-evidence.mjs';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve as resolvePath, relative as relativePath } from 'node:path';
import { fileURLToPath as fp } from 'node:url';
import { dirname as dn } from 'node:path';

// v0.17-P1: CLI version for version-pin checks (F8). Reproducibility for CDD —
// users can pin the docguard version their config was last validated against.
const _PKG = JSON.parse(readFileSync(resolvePath(dn(fp(import.meta.url)), '..', '..', 'package.json'), 'utf-8'));
const CLI_VERSION = _PKG.version;

/**
 * v0.17-P1: parse a semver-ish version string into a comparable tuple.
 * Tolerates trailing pre-release tags (`0.16.0-rc.1`). Returns null on garbage.
 */
function _parseSemver(v) {
  if (!v || typeof v !== 'string') return null;
  const m = v.match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/**
 * v0.17-P1: returns +1 if a > b, 0 if equal, -1 if a < b. Unparseable
 * input sorts as equal (silent — never blocks a guard run).
 */
function _semverCompare(a, b) {
  const pa = _parseSemver(a);
  const pb = _parseSemver(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

/**
 * v0.17-P1: emit a "you're running a newer CLI than the config was pinned
 * against" nudge. Cheap, file-local check. Returns the nudge text or null.
 */
function _checkVersionPin(config) {
  const pinned = config.docguardVersion;
  if (!pinned) return null;
  const cmp = _semverCompare(CLI_VERSION, pinned);
  if (cmp > 0) {
    return `Running CLI v${CLI_VERSION} but config pins v${pinned}. ` +
      `New validators/rules may have appeared. Run \`docguard guard --pin\` to update the pin once you've reviewed any new findings.`;
  }
  if (cmp < 0) {
    return `Running CLI v${CLI_VERSION} but config pins v${pinned} (newer). ` +
      `Older CLI may be missing checks the config expects. Upgrade with \`npm i -g docguard-cli@latest\`.`;
  }
  return null;
}

/**
 * v0.17.1: small in-code highlight reel surfaced when a project's pinned
 * version is behind the running CLI. The biggest recurring user pattern is
 * "I asked for feature X" → "X shipped two releases ago". This eliminates
 * the need to grep the CHANGELOG. Keep entries short and command-oriented.
 *
 * Add to this table on every release. Format: [introducedIn, oneLineFeature].
 */
const _RELEASE_HIGHLIGHTS = [
  ['0.13.0', '`docguard sync --since <ref>` — surgical refresh of code-truth doc sections'],
  ['0.13.1', '`docguard impact --since <ref>` — changed files → affected canonical docs map'],
  ['0.13.1', '`Cross-Reference` validator + "did you mean #X?" hints for broken anchors'],
  ['0.14.1', '`docguard fix --write` auto-fixes high-confidence anchor matches'],
  ['0.15.0', '`docguard guard --timings` — per-validator wall-time profile'],
  ['0.15.0', '`.docguard.json` JSON Schema for VS Code autocomplete'],
  ['0.16.0', '`docguard explain "<warning>"` — paste any warning, get the validator help'],
  ['0.16.0', '`docguard guard --quiet` — suppress banner in hooks/CI'],
  ['0.16.0', '`docguard init --no-spec-kit` — opt out of Spec Kit scaffolding'],
  ['0.16.0', 'Language-aware test patterns (Python `test_*.py`, Rust `tests/*.rs`, Go `*_test.go`, ...)'],
  ['0.17.0', '`docguard memory --diff` — drill into accuracy mismatches (which claim ≠ code)'],
  ['0.17.0', '`docguard guard --pin` — record running CLI version into .docguard.json'],
];

function _whatsNewSince(pinnedVersion) {
  if (!pinnedVersion) return [];
  const out = [];
  for (const [introducedIn, feature] of _RELEASE_HIGHLIGHTS) {
    if (_semverCompare(introducedIn, pinnedVersion) > 0) {
      out.push(`v${introducedIn}: ${feature}`);
    }
  }
  return out;
}

/**
 * v0.17-P1: update the docguardVersion field in .docguard.json after a
 * successful guard run. Triggered by `docguard guard --pin`. Idempotent.
 */
function _updateVersionPin(projectDir) {
  const cfgPath = resolvePath(projectDir, '.docguard.json');
  if (!existsSync(cfgPath)) return { written: false, reason: '.docguard.json not found — run `docguard init` first' };
  let raw, cfg;
  try { raw = readFileSync(cfgPath, 'utf-8'); cfg = JSON.parse(raw); } catch (e) {
    return { written: false, reason: `could not parse .docguard.json: ${e.message}` };
  }
  if (cfg.docguardVersion === CLI_VERSION) {
    return { written: false, reason: `already pinned at v${CLI_VERSION}` };
  }
  const prev = cfg.docguardVersion || '(unset)';
  cfg.docguardVersion = CLI_VERSION;
  writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n', 'utf-8');
  return { written: true, from: prev, to: CLI_VERSION };
}
import { validateStructure, validateDocSections } from '../validators/structure.mjs';
import { validateDrift } from '../validators/drift.mjs';
import { validateChangelog } from '../validators/changelog.mjs';
import { validateTestSpec } from '../validators/test-spec.mjs';
import { validateEnvironment } from '../validators/environment.mjs';
import { validateSecurity } from '../validators/security.mjs';
import { validateDocsSync } from '../validators/docs-sync.mjs';
import { validateArchitecture } from '../validators/architecture.mjs';
import { validateFreshness, freshnessContract } from '../validators/freshness.mjs';
import { validateTraceability } from '../validators/traceability.mjs';
import { validateDocsDiff } from '../validators/docs-diff.mjs';
import { validateApiSurface } from '../validators/api-surface.mjs';
import { validateMetadataSync } from '../validators/metadata-sync.mjs';
import { validateMetricsConsistency } from '../validators/metrics-consistency.mjs';
import { validateDocsCoverage } from '../validators/docs-coverage.mjs';
import { validateDocQuality } from '../validators/doc-quality.mjs';
import { validateCrossReferences } from '../validators/cross-reference.mjs';
import { validateGeneratedStaleness } from '../validators/generated-staleness.mjs';
import { validateTodoTracking } from '../validators/todo-tracking.mjs';
import { validateSchemaSync } from '../validators/schema-sync.mjs';
import { validateSpecKitIntegration } from '../validators/spec-kit.mjs';
import { validateCanonicalSync } from '../validators/canonical-sync.mjs';
import { validateSurfaceSync } from '../validators/surface-sync.mjs';
// v0.31.0 change-driven + smell detectors
import { validateDiffSuspicion } from '../validators/diff-suspicion.mjs';
import { validateReferenceExistence } from '../validators/reference-existence.mjs';
import { validateApiDocSmells } from '../validators/api-doc-smells.mjs';
import { validateDocumentLifecycle } from '../validators/document-lifecycle.mjs';
import { validateSuppressions } from '../validators/suppressions.mjs';
import { validateDecisionRecords } from '../validators/decision-records.mjs';
import { validateAidlc } from '../validators/aidlc.mjs';
import { validateGlossary } from '../validators/glossary.mjs';
import { validateCodeComments } from '../validators/code-comments.mjs';
import { validateSpecRegistry } from '../validators/spec-registry.mjs';
import { validateDocDependency } from '../validators/doc-dependency.mjs';
import { validateRequirementAnchors } from '../validators/requirement-anchors.mjs';
import { validatePathScopedRules } from '../validators/path-scoped-rules.mjs';
import { validateDocOwnership } from '../validators/doc-ownership.mjs';
import { validateEvidence } from '../validators/evidence.mjs';
import { coverSemanticClaims } from '../evidence/evaluate.mjs';
import { footerHint } from '../release-age.mjs';
import { scansForSecrets } from '../validators/security.mjs';
import { readsRequirementTags } from '../scanners/requirement-evidence.mjs';
import { languageFor } from '../shared-languages.mjs';

/**
 * Files in a language DocGuard recognizes that some check does not read, grouped by language
 * (docguard.analysis-disclosure#FR-002). Each capability is the consumer's own predicate, so the
 * list cannot drift from what the checks do: `secrets` is the secret scan, `traceability` the
 * requirement-tag scan. Visibility only: it never changes a finding or the exit code.
 * @implements docguard.analysis-disclosure#FR-002
 * @implements docguard.field-report-740-741#FR-009
 * @implements docguard.native-declarations#FR-006
 * @returns {{ language: string, name: string, files: number, missing: string[], example: string }[]}
 */
export function computeUnanalyzed(projectDir, config = {}) {
  // docguard.field-report-740-741#FR-009: `declarations` names the code languages whose declarations DocGuard does not
  // read, so documented symbols, entities and values in them are not verified (an empty result is not a clean one).
  // docguard.native-declarations#FR-006: C and C++ declarations are read only when the opt-in tree-sitter tier is
  // configured with their grammar, so this follows the project's config, not the registry.
  const native = nativeReaderLanguages(projectDir, config);
  const CAPS = {
    secrets: scansForSecrets, traceability: readsRequirementTags,
    declarations: rel => languageFor(rel)?.structure === true || Boolean(nativeLanguageFor(rel, native)),
  };
  const RELEVANT = { code: ['secrets', 'traceability', 'declarations'], dsl: ['secrets', 'traceability'], flow: ['secrets', 'traceability'], config: ['secrets'], markup: ['secrets'], metadata: ['secrets'] };
  const byLang = new Map();
  walkFiles(projectDir, (full) => {
    const rel = relPosix(projectDir, full);
    const lang = languageFor(rel);
    const relevant = lang && RELEVANT[lang.kind];
    if (!relevant || shouldIgnore(rel, config)) return;
    const missing = relevant.filter(cap => !CAPS[cap](rel));
    if (missing.length === 0) return;
    const entry = byLang.get(lang.id) || {
      language: lang.id, name: lang.name, files: 0, missing, example: rel,
      ...(NATIVE_LANGUAGES.includes(lang.id) && missing.includes('declarations') ? { enable: `configure the tree-sitter tier (${NATIVE_READER_SETTING}) to read ${lang.name} declarations` } : {}),
    };
    entry.files++;
    byLang.set(lang.id, entry);
  }, { config, root: projectDir, skipKinds: ['fixture', 'vendored', 'generated', 'backup', 'template'] });
  return [...byLang.values()].sort((a, b) => a.language.localeCompare(b.language));
}

/**
 * Internal guard — returns structured data, no console output, no process.exit.
 * Used by diagnose, ci, and guard --format json.
 */
/**
 * Classify a validator result into a status + quality badge.
 *
 * Critically, a check that found NOTHING to validate (no errors, no warnings,
 * total === 0) — or that explicitly reports `applicable === false` — is status
 * 'na' (not applicable), NOT 'pass'. This prevents a validator from rendering a
 * confident green ✅ when it actually checked nothing (the root cause of the
 * "clean bill of health on out-of-sync docs" incident).
 */
export function classifyResult(result) {
  const hasErrors = result.errors.length > 0;
  const hasWarnings = result.warnings.length > 0;

  if (!hasErrors && !hasWarnings && (result.applicable === false || result.total === 0)) {
    return { status: 'na', quality: null };
  }

  const status = hasErrors ? 'fail' : hasWarnings ? 'warn' : 'pass';

  // Quality label: HIGH/MEDIUM/LOW (inspired by CJE quality stratification, Lopez et al. TRACE 2026)
  let quality;
  if (hasErrors) {
    quality = 'LOW';
  } else if (hasWarnings) {
    quality = 'MEDIUM';
  } else {
    const ratio = result.total > 0 ? result.passed / result.total : 1;
    quality = ratio >= 0.9 ? 'HIGH' : 'MEDIUM';
  }
  return { status, quality };
}

/** How many FRS002 lines guard's text output shows per run (T028b); JSON keeps every one. */
export const FRS002_SHOWN = 3;

/**
 * FRS002 findings, most stale first: measured staleness evidence (the largest
 * share of a referenced file added since the review, spec 095) first, then the
 * repository-wide commit count the message states, then the location.
 * @implements docguard.strict-by-default#FR-014
 */
export function rankFrs002(items) {
  const share = i => Math.max(0, ...((i.staleness?.references || []).map(r => Number(r.share) || 0)));
  const commits = i => Number((String(i.message || '').match(/(\d+) code commits since/) || [])[1]) || 0;
  const where = i => String(typeof i.location === 'string' ? i.location : i.location?.file || '');
  return [...items].sort((a, b) => share(b) - share(a) || commits(b) - commits(a) || where(a).localeCompare(where(b)));
}

/**
 * v0.27: the list of issues to render for a validator. Prefers structured
 * findings (code + confidence + suggestion) when present; otherwise maps the
 * legacy error/warning strings into the same shape so the renderer is uniform.
 */
function renderableItems(v) {
  if (Array.isArray(v.findings) && v.findings.length > 0) {
    return v.findings.map((f) => ({
      severity: f.severity,
      effectiveSeverity: f.effectiveSeverity || f.severity,
      message: f.message,
      code: f.code,
      confidence: f.confidence,
      // Carried, not dropped. The renderer below annotates an `escalate`
      // finding with "(review — signal, not a verdict)". Omitting the field
      // here made that annotation unreachable for every structured finding —
      // which is all of them — so the per-finding half of FR-008 printed
      // nothing while the summary counts said escalations existed.
      disposition: f.disposition,
      suggestion: f.suggestion,
      location: f.location,
      staleness: f.staleness,
      mirrors: f.mirrors,
    }));
  }
  return [
    ...(v.errors || []).map((m) => ({ severity: 'error', message: m })),
    ...(v.warnings || []).map((m) => ({ severity: 'warn', message: m })),
  ];
}

// ── Doc coverage map (v0.29) ──────────────────────────────────────────────────
// Field report #6, Gap 1: only allow-listed docs were ever validated, so a new
// .md could drift forever while guard stayed green — the human had to REMEMBER to
// enroll each doc, which is exactly the step that fails silently. We deliberately
// do NOT deep-scan every doc for claims (that floods false positives — see the
// downstream-project scar in metrics-consistency). Instead we cheaply report what's
// under a validation tier and what isn't, turning silent non-coverage into a
// visible nudge. Pure visibility — never gates the build.
//
// DocGuard's OWN installed slash-command docs are tool-managed, not the project's
// docs — counting them as "untracked drift" is noise the user can't act on.
const DOCGUARD_OWN_DOC_RE = /(^|\/)commands\/docguard\.[a-z-]+\.md$/i;

// At or below this many untiered files, print the names instead of a count: a
// nag you cannot act on from the run that printed it is a nag users learn to
// skip. Above it, the count plus `--verbose` stays calmer than a wall of paths.
const INLINE_UNCLASSIFIED = 3;

// A Markdown artifact inside a top-level Spec Kit feature directory: spec,
// plan, tasks, research, data-model, quickstart, contracts/, checklists/.
// Nested `specs/` trees (fixtures under tests/ or benchmarks/) are not the
// project's own Spec Kit artifacts.
const SPEC_KIT_FEATURE_DOC_RE = /^specs\/[^/]+\/.+\.md$/i;

function collectMarkdown(projectDir) {
  const out = [];
  // Shared canonical walker (v0.29 consolidation) — same ignore set and dot-entry
  // skipping as every other validator, instead of a private IGNORE_DIRS copy.
  walkFiles(projectDir, (full) => {
    if (full.toLowerCase().endsWith('.md')) {
      out.push(relativePath(projectDir, full).replace(/\\/g, '/'));
    }
  });
  return out;
}

/**
 * Classify every discoverable Markdown file into a validation tier:
 *   canonical    — in requiredFiles.canonical (structure + review-gated)
 *   specKit      — Spec Kit artifacts: every Markdown file in a top-level
 *                  specs/<feature>/ directory, plus the constitution. The
 *                  Spec-Kit validator and the spec registry own these; before
 *                  this tier existed they were all reported "outside any tier"
 *                  and the constitution (in a dot directory) was never seen.
 *   tracked      — inventoried under a doc home or at root; individual detector scopes differ
 *   ignored      — matched by .docguardignore
 *   unclassified — under NO tier; drift here is invisible (the Gap-1 trap)
 */
/** Agent-instruction documents with FRS006 or FRS007, for the top line and JSON (spec 095 FR-011). */
export function staleInstructionsOf(findings) {
  const byDoc = new Map();
  for (const f of findings || []) {
    if (f.code !== 'FRS006' && f.code !== 'FRS007') continue;
    const doc = String(f.location || '').replace(/:\d+$/, '');
    if (!doc) continue;
    if (!byDoc.has(doc)) byDoc.set(doc, new Set());
    byDoc.get(doc).add(f.code);
  }
  return [...byDoc].map(([doc, codes]) => ({ doc, codes: [...codes].sort() })).sort((a, b) => a.doc.localeCompare(b.doc));
}

function computeDocCoverage(projectDir, config) {
  const fileIgnored = loadIgnorePatterns(projectDir);
  const configIgnored = buildIgnoreFilter(config.ignore || []);
  const isIgnored = path => fileIgnored(path) || configIgnored(path);
  const canonical = new Set(
    ((config.requiredFiles && config.requiredFiles.canonical) || []).map(p => p.replace(/\\/g, '/'))
  );
  // Any path declared in documentTypes is a KNOWN doc (even if optional) — not
  // "untracked." This keeps the warning specific to genuinely-unenrolled files.
  const known = new Set(Object.keys(config.documentTypes || {}).map(p => p.replace(/\\/g, '/')));
  // This is a document inventory, not a claim that every detector checks
  // each tracked file. Keep individual check coverage separate.
  const docHomePrefixes = resolveDocDirs(projectDir, config).map(d => d.replace(/\/?$/, '/'));
  const all = collectMarkdown(projectDir);
  // docguard.spec-roots#FR-004: a Markdown file in a feature folder of a spec root (top-level specs/ by default).
  const featureRoots = specRootConfig(config).configured ? specRoots(projectDir, config) : null;
  const specFeatureDoc = rel => (featureRoots ? isSpecArtifact(rel, projectDir, config, featureRoots) : SPEC_KIT_FEATURE_DOC_RE.test(rel));
  // The walker skips dot directories; the constitution usually lives in one.
  const constitution = findConstitution(projectDir);
  if (constitution && !all.includes(constitution.rel)) all.push(constitution.rel);
  let canonicalCount = 0, tracked = 0, ignored = 0, specKit = 0;
  const unclassified = [];
  for (const rel of all) {
    if (isIgnored(rel) || DOCGUARD_OWN_DOC_RE.test(rel)) { ignored++; continue; }
    if (canonical.has(rel)) { canonicalCount++; continue; }
    if (specFeatureDoc(rel) || rel === constitution?.rel) { specKit++; continue; }
    const inHome = docHomePrefixes.some(h => rel.startsWith(h));
    const atRoot = !rel.includes('/');
    if (inHome || atRoot || known.has(rel)) { tracked++; continue; }
    unclassified.push(rel);
  }
  // docguard.agent-instruction-role#FR-011: an exemption is visible — every
  // instruction file treated as vendored is counted and listed with its reason.
  let vendoredInstructions = [];
  try {
    vendoredInstructions = agentInstructionDocs(projectDir, config).docs.filter(d => d.vendored)
      .map(d => ({ path: d.path, source: d.vendored.source, reason: d.vendored.reason }));
  } catch { vendoredInstructions = []; }
  return { discovered: all.length, canonical: canonicalCount, specKit, tracked, ignored, unclassified, vendoredInstructions };
}

/** Most paths listed per kind in `files.kinds.excluded`. */
export const MAX_EXCLUDED_PER_KIND = 20;

/**
 * Which files are the project's own and which are copies (specs/100-file-kinds
 * FR-010). `counts` is one number per kind over the tracked files that are not
 * ignored (a kind with no files is absent). `excluded` lists, per non-`own`
 * kind, the files left out of a document or instruction role, so a wrongly
 * classified governing file is visible; `excludedMore` says how many past the
 * cap.
 */
export function computeFileKinds(projectDir, config) {
  const fileIgnored = loadIgnorePatterns(projectDir);
  const configIgnored = buildIgnoreFilter(config.ignore || []);
  let files = listTrackedFiles(projectDir);
  if (files === null) {
    files = [];
    walkFiles(projectDir, full => { files.push(relPosix(projectDir, full)); });
  }
  const counts = {};
  for (const path of files) {
    if (fileIgnored(path) || configIgnored(path)) continue;
    const { kind } = fileKind(path, config);
    counts[kind] = (counts[kind] || 0) + 1;
  }
  const ordered = Object.fromEntries(FILE_KINDS.filter(k => counts[k]).map(k => [k, counts[k]]));
  const excluded = {};
  const excludedMore = {};
  for (const item of agentInstructionDocs(projectDir, config).excluded || []) {
    const list = excluded[item.kind] || (excluded[item.kind] = []);
    if (list.length < MAX_EXCLUDED_PER_KIND) list.push(item.path);
    else excludedMore[item.kind] = (excludedMore[item.kind] || 0) + 1;
  }
  // A backup-named document or one under an archive folder of a documentation directory is read as no document
  // (specs/100-file-kinds D6, D9, FR-013): it is listed too, so a wrongly named real document stays visible.
  for (const { path } of backupDocuments(projectDir, config, files)) {
    const list = excluded.backup || (excluded.backup = []);
    if (list.length < MAX_EXCLUDED_PER_KIND) list.push(path);
    else excludedMore.backup = (excludedMore.backup || 0) + 1;
  }
  return { counts: ordered, excluded, ...(Object.keys(excludedMore).length ? { excludedMore } : {}) };
}

/** Most drift entries listed in `files.mirrors.drift`. */
export const MAX_MIRROR_DRIFT_LISTED = 50;

/**
 * Mirrors (specs/100-file-kinds FR-014, FR-015): how many groups of copies the project holds, how many sets are
 * identical, and the pairs that differ. `drift` lists what PSR007 and PSR008 report; `renderings` counts skill
 * pairs that differ by design and are not reported.
 */
export function computeFileMirrors(projectDir, config) {
  const d = mirrorDrift(projectDir, config);
  const drift = [
    ...d.skills.map(x => ({ code: 'PSR007', paths: x.paths, mirrors: x.mirrors, lines: x.lines, newer: x.newer?.path || null })),
    ...d.instructions.map(x => ({ code: 'PSR008', paths: x.paths, mirrors: x.mirrors, lines: x.lines, similarity: Math.round(x.ratio * 100) / 100, newer: x.newer?.path || null })),
  ];
  return {
    groups: d.groups, identical: d.identical, renderings: d.renderings.length,
    drift: drift.slice(0, MAX_MIRROR_DRIFT_LISTED), ...(drift.length > MAX_MIRROR_DRIFT_LISTED ? { driftMore: drift.length - MAX_MIRROR_DRIFT_LISTED } : {}),
  };
}

/** One text line when instruction files or documents were left out as copies, or null. */
export function excludedKindsLine(kinds) {
  const excluded = kinds?.excluded || {};
  const total = Object.entries(excluded).reduce((n, [kind, list]) => n + list.length + (kinds.excludedMore?.[kind] || 0), 0);
  if (!total) return null;
  const parts = Object.entries(excluded).map(([kind, list]) => `${kind}: ${list.slice(0, 3).join(', ')}${list.length + (kinds.excludedMore?.[kind] || 0) > 3 ? ', ...' : ''}`);
  const noun = excluded.backup ? 'file(s)' : 'instruction file(s)';
  return `${total} ${noun} left out of review as copies (${parts.join('; ')}); a file that governs its folder goes in fileKinds.own, the full list is files.kinds.excluded in --format json`;
}

export function runGuardInternal(projectDir, config) {
  openRunContext(projectDir);
  try {
  config = applyDocRoles(projectDir, normalizeIgnoreConfig(config));
  // specs/097-strict-by-default FR-001: the mode of this run and where it came from.
  // A project with no .docguard.json has not adopted DocGuard: strict adds nothing there
  // (US4 scenario 3), so it keeps the standard behavior and says to run `docguard init`.
  const initialized = existsSync(resolvePath(projectDir, '.docguard.json')) || config?.enforcement !== undefined;
  const enforcement = initialized ? resolveEnforcement(config) : { mode: 'standard', asOf: null, source: 'default' };
  const strict = enforcement.mode === 'strict';
  const lite = Array.isArray(config.changedFiles);
  // FR-003 (as amended): under strict every registered validator runs. A `validators.<key>: false` entry,
  // whether a profile or the project's own file wrote it, does not switch one off: `init` wrote most of them
  // from a profile, so honoring them would exempt existing adopters. Each one not honored is reported on every
  // run; a reasoned waiver or `"enforcement": "standard"` switches a validator off on purpose. The pre-commit
  // subset keeps its own validator set.
  let validators = config.validators || {};
  const ignoredDisabled = [];
  if (strict && !lite) {
    validators = {};
    for (const [key, value] of Object.entries(config.validators || {})) {
      if (value !== false) validators[key] = value;
      // Only an entry the project (or its profile) wrote is reported as not honored; a registry
      // default of off is not a setting anyone made.
      else if (!Array.isArray(config.validatorsWrittenOff) || config.validatorsWrittenOff.includes(key)) ignoredDisabled.push(key);
    }
  }
  const gatingContext = strict ? strictFindingContext({ gating: deriveGatingSet(undefined, CLI_VERSION), enforcement, runningVersion: CLI_VERSION, config }) : null;
  const results = [];

  const validatorRunners = {
    structure: () => validateStructure(projectDir, config),
    // docguard.output-ux#FR-008: its own key, so full and compact results can
    // tell it from Structure. Configs written for the shared `structure` key
    // keep working: `parent` supplies the switch, severity and N/A marker
    // whenever the config does not name docSections itself.
    docSections: () => validateDocSections(projectDir, config),
    docsSync: () => validateDocsSync(projectDir, config),
    drift: () => validateDrift(projectDir, config),
    changelog: () => validateChangelog(projectDir, config),
    testSpec: () => validateTestSpec(projectDir, config),
    environment: () => validateEnvironment(projectDir, config),
    security: () => validateSecurity(projectDir, config),
    architecture: () => validateArchitecture(projectDir, config),
    // docguard.ratchet-gate#FR-005: `volatile` marks a validator whose result depends on the clock or on the
    // size of the last commit; a ratchet reports its changes without gating them.
    freshness: () => {
      // v0.29: adapter now emits structured findings (FRS001–FRS005). The
      // validator keeps its array-of-{status, code, doc, message} contract;
      // messages describe review signals rather than asserting semantic drift.
      const freshnessResults = validateFreshness(projectDir, config);
      const findings = [];
      let passed = 0;
      for (const r of freshnessResults) {
        if (r.status === 'pass') { passed++; continue; }
        if (r.status !== 'warn' && r.status !== 'fail') continue; // skip entries
        findings.push(mkFinding({
          code: r.code || null,
          validator: 'freshness',
          severity: r.status === 'fail' ? 'error' : 'warn',
          confidence: r.confidence || 'low',
          disposition: r.disposition || 'escalate',
          message: r.message,
          location: r.doc || null,
          suggestion: r.suggestion || { kind: 'review', text: 'Review the document against its intended scope. A history signal does not establish which side should change.' },
          // docguard.recorded-document-reviews#FR-006–FR-010: the evidence travels with the finding.
          documentRole: r.documentRole, staleness: r.staleness, surface: r.surface,
        }));
      }
      const skipped = freshnessResults.filter(r => r.status === 'skip');
      const prerequisite = skipped.find(r => r.prerequisite)?.prerequisite;
      const contract = freshnessContract(projectDir, config, { performed: passed + findings.length, found: findings.length > 0, skipped, facts: freshnessResults.facts });
      if (prerequisite) return { ...resultFromFindings(findings, { passed, total: passed + findings.length }), applicability: prerequisite, ...contract };
      return { ...resultFromFindings(findings, { passed, total: passed + findings.length }), ...(passed + findings.length === 0 && skipped.length ? { applicability: { status: 'no-matches', reason: skipped.map(r => r.message).join('; ') } } : {}), ...contract };
    },
    traceability: () => validateTraceability(projectDir, config),
    docsDiff: () => validateDocsDiff(projectDir, config),
    apiSurface: () => validateApiSurface(projectDir, config),
    metadataSync: () => validateMetadataSync(projectDir, config),
    docsCoverage: () => validateDocsCoverage(projectDir, config),
    docQuality: () => validateDocQuality(projectDir, config),
    todoTracking: () => validateTodoTracking(projectDir, config),
    schemaSync: () => validateSchemaSync(projectDir, config),
    specKit: () => validateSpecKitIntegration(projectDir, config),
    documentLifecycle: () => validateDocumentLifecycle(projectDir, config),
    specRegistry: () => validateSpecRegistry(projectDir, config),
    docDependency: () => validateDocDependency(projectDir, config),
    requirementAnchors: () => validateRequirementAnchors(projectDir, config),
    pathScopedRules: () => validatePathScopedRules(projectDir, config),
    docOwnership: () => validateDocOwnership(projectDir, config),
    evidence: () => validateEvidence(projectDir, config),
    crossReference: () => validateCrossReferences(projectDir, config),
    generatedStaleness: () => validateGeneratedStaleness(projectDir, config),
    surfaceSync: () => validateSurfaceSync(projectDir, config),
    // docguard.ignore-reasons#FR-005: expired, unreadable and (opt-in) reason-less .docguardignore entries.
    suppressions: () => validateSuppressions(projectDir, config),
    // v0.31.0 — change-driven + smell detectors (all confidence:low / soft).
    diffSuspicion: () => validateDiffSuspicion(projectDir, config),
    referenceExistence: () => validateReferenceExistence(projectDir, config),
    apiDocSmells: () => validateApiDocSmells(projectDir, config),
    // docguard.decision-records: ADR status, supersession and unanswered questions (advisory).
    decisionRecords: () => validateDecisionRecords(projectDir, config),
    // docguard.aidlc-profile: AWS AI-DLC records stay true after the workflow (advisory).
    aidlc: () => validateAidlc(projectDir, config),
    // docguard.glossary-and-plain-writing: one term for one concept, from the project's own glossary.
    glossary: () => validateGlossary(projectDir, config),
    // docguard.code-comment-integrity: AST-verified code-comment drift and optional pointers-only policy.
    codeComments: () => validateCodeComments(projectDir, config),
  };
  const validatorMap = VALIDATOR_REGISTRY
    .filter(entry => !entry.postLoop)
    .map(entry => ({ ...entry, fn: validatorRunners[entry.key] }));

  // Inline `<!-- docguard:validator <key> n/a — reason -->` markers let a
  // project declare a whole validator non-applicable, visibly and in-repo
  // (e.g. a POC marking testSpec/traceability N/A). Distinct from the config
  // `validators:{k:false}` switch: a marked validator renders as ➖ [N/A] with
  // its reason, not a silent skip. Resolve once against the full key set.
  const allValidatorKeys = ALL_VALIDATOR_KEYS;
  const { suppressed: naMarkers, unknown: unknownMarkers } = loadValidatorSuppressions(projectDir, allValidatorKeys);
  const naResult = (name, key) => ({
    name, key, status: 'na', quality: null, errors: [], warnings: [], passed: 0, total: 0, durationMs: 0,
    note: naMarkers.get(key) ? `declared N/A: ${naMarkers.get(key)}` : 'declared N/A',
  });

  // docguard.verdict-contract#FR-005: the run-level list collects gaps a shared
  // cache or helper records between validator brackets; each validator's own
  // list sits on top of it while that validator runs.
  let runGaps = [];
  openObservations();
  try {
    // v0.14-Q2: per-validator timing. Cheap (one `performance.now()` pair per
    // validator) and the data is what we'd need to optimize anything later.
    // Exposed via --profile in the public guard.
    for (const { key, parent, name, fn, volatile } of validatorMap) {
      const naKey = naMarkers.has(key) ? key : parent && naMarkers.has(parent) ? parent : null;
      if (naKey) {
        results.push({ ...naResult(name, naKey), key, ...(parent ? { parent } : {}) });
        continue;
      }
      if (validators[key] === false || (parent && validators[key] === undefined && validators[parent] === false)) {
        results.push({ name, key, ...(parent ? { parent } : {}), status: 'skipped', quality: null, errors: [], warnings: [], passed: 0, total: 0, durationMs: 0 });
        continue;
      }

      const start = performance.now();
      openObservations();
      try {
        const result = fn();
        const durationMs = Math.round((performance.now() - start) * 100) / 100;
        results.push({ ...result, name, key, ...(parent ? { parent } : {}), ...(volatile ? { volatile } : {}), durationMs, ...classifyResult(result) });
      } catch (err) {
        const durationMs = Math.round((performance.now() - start) * 100) / 100;
        const msg = err && typeof err === 'object' && 'message' in err ? err.message : String(err);
        results.push({ name, key, ...(parent ? { parent } : {}), status: 'fail', quality: 'LOW', applicability: { status: 'error', reason: 'Validator could not complete: ' + msg }, errors: [msg], warnings: [], passed: 0, total: 1, durationMs });
      } finally {
        // docguard.verdict-contract#FR-005: every gap belongs to the validator during whose run it happened.
        results[results.length - 1].observations = closeObservations();
      }
    }

    // ── Canonical-Sync runs AFTER main loop, BEFORE metrics-consistency.
    //    Needs the live validator results to count "real" validators that ran.
    //    (Pre-canonical-sync ordering — comes before metrics-consistency so the
    //    metrics validator sees a stable surface count.)
    if (naMarkers.has('canonicalSync')) {
      results.push(naResult('Canonical-Sync', 'canonicalSync'));
    } else if (validators.canonicalSync !== false) {
      const start = performance.now();
      openObservations();
      try {
        const result = validateCanonicalSync(projectDir, config, results);
        const durationMs = Math.round((performance.now() - start) * 100) / 100;
        results.push({ ...result, name: 'Canonical-Sync', key: 'canonicalSync', durationMs, ...classifyResult(result) });
      } catch (err) {
        const durationMs = Math.round((performance.now() - start) * 100) / 100;
        const msg = err && typeof err === 'object' && 'message' in err ? err.message : String(err);
        results.push({ name: 'Canonical-Sync', key: 'canonicalSync', status: 'fail', quality: 'LOW', applicability: { status: 'error', reason: 'Validator could not complete: ' + msg }, errors: [msg], warnings: [], passed: 0, total: 1, durationMs });
      } finally {
        results[results.length - 1].observations = closeObservations();
      }
    }

    // ── Metrics-Consistency runs AFTER all other validators (needs their results) ──
    if (naMarkers.has('metricsConsistency')) {
      results.push(naResult('Metrics-Consistency', 'metricsConsistency'));
    } else if (validators.metricsConsistency !== false) {
      const start = performance.now();
      openObservations();
      try {
        const result = validateMetricsConsistency(projectDir, config, results);
        const durationMs = Math.round((performance.now() - start) * 100) / 100;
        results.push({ ...result, name: 'Metrics-Consistency', key: 'metricsConsistency', durationMs, ...classifyResult(result) });
      } catch (err) {
        const durationMs = Math.round((performance.now() - start) * 100) / 100;
        const msg = err && typeof err === 'object' && 'message' in err ? err.message : String(err);
        results.push({ name: 'Metrics-Consistency', key: 'metricsConsistency', status: 'fail', quality: 'LOW', applicability: { status: 'error', reason: 'Validator could not complete: ' + msg }, errors: [msg], warnings: [], passed: 0, total: 1, durationMs });
      } finally {
        results[results.length - 1].observations = closeObservations();
      }
    }
  } finally {
    runGaps = closeObservations();
  }

  // ── Mirrors (specs/100-file-kinds FR-014) ──
  // A finding a validator raised on each of several identical copies (AGENTS.md, CLAUDE.md and the Copilot file; a
  // skill under two agent roots) is one finding on the first path, listing every path. It runs before the baseline,
  // so a baseline that froze the copies shows the extra ones as no longer occurring, and on the pre-commit subset too.
  // The kept finding's message and location are the ones the validator wrote, so its baseline fingerprint is unchanged.
  let mirrorClusters = null;
  for (const r of results) {
    if (!Array.isArray(r.findings) || r.findings.length < 2 || r.errors.length + r.warnings.length !== r.findings.length) continue;
    try { mirrorClusters ??= identicalClusters(projectDir, config); } catch { mirrorClusters = []; }
    const { findings: kept, removed } = collapseMirrorFindings(r.findings, mirrorClusters);
    if (removed === 0 && kept.every((f, i) => f === r.findings[i])) continue;
    r.findings = kept;
    r.errors = kept.filter(f => f.severity === 'error').map(f => f.message);
    r.warnings = kept.filter(f => f.severity !== 'error').map(f => f.message);
    r.total = r.passed + kept.length;
    Object.assign(r, classifyResult(r));
  }

  // ── Adoption baseline (v0.33) ──
  // If the repo committed `.docguard.baseline.json`, findings frozen at
  // adoption time are suppressed BEFORE any tally — so exit codes, severity
  // rollups, json/sarif/junit, ci, and report all gate only NEW drift.
  // Suppression is visible (baselineSuppressed in the payload + a display
  // note), applies only to findings-backed results (legacy string-only
  // errors/warnings can't be fingerprinted), and `--no-baseline`
  // (config.baseline === false) turns it off.
  let baselineSuppressed = 0;
  // What the baseline hides, not only how much (#437; field-report-followups#FR-002).
  const baselineBySeverity = { error: 0, warn: 0, info: 0 };
  let baselineStillFiring = 0;
  let baselineStale = 0;
  let baselineAge = null;
  const baselineMap = config.baseline === false ? null : loadBaseline(projectDir);
  if (baselineMap) {
    // Occurrence budget: each fingerprint suppresses at most its frozen
    // count (H2). Validators run in a fixed order, so consumption is
    // deterministic — the same tree always suppresses the same instances.
    const remaining = new Map(baselineMap);
    for (const r of results) {
      if (!Array.isArray(r.findings) || r.findings.length === 0) continue;
      if (r.errors.length + r.warnings.length !== r.findings.length) continue;
      const kept = r.findings.filter(f => {
        // The exact (legacy) fingerprint first, then the stable one; one finding
        // consumes one unit from one entry (docguard.baseline-stable-fingerprint
        // #FR-002). Exact first because findings that differ only in digits and
        // in their advisory tail share a stable fingerprint: tried first, it let
        // a hinted finding spend the unit a legacy baseline holds for an
        // unhinted one (FR-006). For a finding without a tail both are equal.
        const stable = fingerprintFinding(f);
        const legacy = legacyFingerprint(f);
        const fp = (remaining.get(legacy) || 0) > 0 ? legacy : stable;
        const budget = remaining.get(fp) || 0;
        if (budget <= 0) return true;
        remaining.set(fp, budget - 1);
        const sev = f.severity === 'error' ? 'error' : f.severity === 'info' ? 'info' : 'warn';
        baselineBySeverity[sev]++;
        return false;
      });
      const removed = r.findings.length - kept.length;
      if (removed === 0) continue;
      baselineSuppressed += removed;
      r.findings = kept;
      r.errors = kept.filter(f => f.severity === 'error').map(f => f.message);
      r.warnings = kept.filter(f => f.severity !== 'error').map(f => f.message);
      r.total = r.passed + kept.length;
      if (r.total === 0) {
        r.performed = Math.max(r.performed || 0, removed);
        r.status = 'pass';
        r.quality = 'HIGH';
        r.applicability = { status: 'checked', reason: `Checked (${removed} pre-existing finding(s) suppressed by baseline)` };
      } else {
        Object.assign(r, classifyResult(r));
      }
    }
    // Both numbers fall out of the loop above at no extra cost. A fingerprint
    // whose budget was consumed still fires today (frozen, never resolved); one
    // whose budget is untouched no longer matches anything, so the baseline can
    // shrink. Reporting only the suppression total let a baseline quietly become
    // permanent amnesty and never get smaller.
    for (const [fp, frozen] of baselineMap) {
      if ((remaining.get(fp) || 0) < frozen) baselineStillFiring++;
      else baselineStale++;
    }
    baselineAge = baselineAgeDays(baselineMap.generatedAt);
  }

  for (const key of ['canonicalSync', 'metricsConsistency']) {
    if (validators[key] === false && !results.some(r => r.key === key)) results.push({ key, name: key === 'canonicalSync' ? 'Canonical-Sync' : 'Metrics-Consistency', status: 'skipped', quality: null, errors: [], warnings: [], passed: 0, total: 0, durationMs: 0 });
  }
  // A gap anywhere means shared inputs (tracked-file lists, registry
  // projections, caches) may be incomplete for every validator that read them,
  // so absence claims are withheld run-wide, not only where the gap was seen.
  const runHasGaps = runGaps.length > 0 || results.some(r => (r.observations || []).length > 0);
  for (const result of results) {
    result.observations ||= [];
    // docguard.verdict-contract#FR-006: an absence claim is unprovable on an
    // incomplete view. Withhold it while any gap stands.
    if (runHasGaps && Array.isArray(result.findings) && result.findings.some(f => ABSENCE_CLAIM_CODES.has(f.code))) {
      if (result.observations.length === 0) {
        result.observations = [{ operation: 'run-level observation gap', cause: 'another check could not observe shared inputs (see verdicts.gaps)', scope: { count: 0 }, propagated: true }];
      }
      const kept = result.findings.filter(f => !ABSENCE_CLAIM_CODES.has(f.code));
      const withheld = result.findings.length - kept.length;
      result.findings = kept;
      result.errors = kept.filter(f => f.severity === 'error').map(f => f.message);
      result.warnings = kept.filter(f => f.severity !== 'error').map(f => f.message);
      result.total = result.passed + kept.length;
      result.withheld = withheld;
      Object.assign(result, classifyResult(result));
      result.observations = result.observations.map((g, i) => (i === 0 ? { ...g, withheld } : g));
    }
    result.applicability = describeCheckCoverage(projectDir, config, result);
    result.verdict = deriveVerdict(result, { strict });
    // specs/097 FR-006: a validator that decided it does not apply is skipped. Spec 081 FR-003
    // lets only a `not-applicable` result be skipped, so the applicability becomes
    // not-applicable with the validator's evidence as its reason; what it was is kept in
    // `before`, so nothing is lost.
    if (strict && result.verdict === 'skipped' && result.applies?.applies === false && result.applicability.class !== 'not-applicable') {
      const { status, reason } = result.applicability;
      result.applicability = { status: 'not-applicable', reason: result.applies.evidence, class: 'not-applicable', before: { status, reason } };
    }
  }
  // docguard.enforcement-ladder#FR-001–FR-003: composed from the verdicts above,
  // present only when the project names required checks.
  const required = requiredCheckStatus(config, results);
  if (required) {
    const reqResult = {
      ...resultFromFindings(required.findings, { passed: required.required.length - required.findings.length, total: required.required.length }),
      name: 'Required-Checks', key: 'requiredChecks', durationMs: 0, observations: [],
    };
    Object.assign(reqResult, classifyResult(reqResult));
    reqResult.applicability = describeCheckCoverage(projectDir, config, reqResult);
    reqResult.verdict = deriveVerdict(reqResult, { strict });
    results.push(reqResult);
  }
  const checkCoverage = summarizeCheckCoverage(results);
  const verdicts = summarizeVerdicts(results);
  for (const g of runGaps) verdicts.gaps.push({ validator: null, ...g });
  const activeResults = results.filter(r => r.status !== 'skipped');
  const totalErrors = activeResults.reduce((sum, r) => sum + r.errors.length, 0);
  const totalWarnings = activeResults.reduce((sum, r) => sum + r.warnings.length, 0);
  const totalPassed = activeResults.reduce((sum, r) => sum + r.passed, 0);
  const totalChecks = activeResults.reduce((sum, r) => sum + r.total, 0);

  // Compute enforcement after baseline suppression. Structured findings can
  // be reweighted by exact stable code; legacy validators retain the existing
  // per-validator behavior. Preserve intrinsic severity for auditability.
  // A child validator (docSections) inherits its parent's severity policy
  // unless the config names the child (docguard.output-ux#FR-008).
  const parentOf = Object.fromEntries(validatorMap.filter(v => v.parent).map(v => [v.key, v.parent]));
  const policyKey = key => (parentOf[key] && config.severity?.[key] === undefined ? parentOf[key] : key);
  for (const v of activeResults) {
    v.severity = resolveSeverity(config, policyKey(v.key));
    let errors = 0, warnings = 0, infos = 0;
    if (Array.isArray(v.findings) && v.findings.length > 0) {
      for (const finding of v.findings) {
        const level = resolveFindingEnforcement(config, finding, policyKey(v.key), gatingContext);
        finding.effectiveSeverity = level.level;
        finding.enforcement = level;
        if (level.level === 'error') errors++;
        else if (level.level === 'warn') warnings++;
        else infos++;
      }
    } else {
      // FR-008: a validator the 0.47.0 defaults left off reports its intrinsic errors as warnings under strict,
      // unless the project turned it on (docguard.field-report-fixes#FR-001): the same set as the structured branch.
      const demoted = strict && gatingContext.offByDefault.has(v.key) ? v.errors.length : 0;
      errors = v.errors.length - demoted;
      warnings = demoted;
      if (v.severity === 'high') errors += v.warnings.length;
      else if (v.severity === 'medium') warnings += v.warnings.length;
      else infos = v.warnings.length;
    }
    v.effectiveErrors = errors;
    v.effectiveWarnings = warnings;
    v.effectiveInfos = infos;
    v.effectiveStatus = errors > 0 ? 'fail' : warnings > 0 ? 'warn' : v.status === 'na' ? 'na' : 'pass';
  }
  const effectiveErrors = activeResults.reduce((sum, v) => sum + v.effectiveErrors, 0);
  const effectiveWarnings = activeResults.reduce((sum, v) => sum + v.effectiveWarnings, 0);
  const effectiveInfos = activeResults.reduce((sum, v) => sum + v.effectiveInfos, 0);
  // specs/097 FR-007/FR-015: what strict reports. The pre-commit subset does not run
  // the full validator set, so it never evaluates the unexamined rule (the report
  // says so with `evaluated: false`).
  // spec 104 FR-022: documents the semantic-claim extractor does not read because of their language. It is not a
  // validator, so strict reads them as the result of a pseudo validator that carries `unexaminedDocuments`: the
  // same cause and the same route as every other validator. Empty (and free) without `docs.language`.
  let claimLanguageGaps = [];
  if (!lite && config?.docs?.language) {
    try { claimLanguageGaps = claimDocumentsNotSupported(projectDir, config); } catch { claimLanguageGaps = []; }
  }
  const strictInput = claimLanguageGaps.length
    ? [...results, { key: 'semanticClaims', name: 'Semantic claims', verdict: 'pass', findings: [], performed: 1, unexaminedDocuments: claimLanguageGaps }]
    : results;
  const strictReport = strict ? buildStrictReport(strictInput, { baselineSuppressed, lite, markers: listValidatorMarkers(projectDir, allValidatorKeys), enforcement, runningVersion: CLI_VERSION, pendingCodes: gatingContext.pendingCodes, ignoredDisabled }) : null;
  // docguard.field-report-fixes#FR-002: possible secrets in product code that strict demoted, so a default run says so.
  if (strictReport) {
    strictReport.demotedProductSecrets = activeResults.flatMap(v => v.findings || [])
      .filter(f => /^SEC00[1-6]$/.test(f.code || '') && f.context !== 'test-path' && f.enforcement?.source === 'strict-demoted').length;
  }

  // The headline status word MUST agree with the exit code, which is
  // severity-aware (effectiveErrors/effectiveWarnings, computed above).
  // Deriving it from RAW counts was a bug: a validator marked severity=high
  // with only warnings printed "WARN" yet exited 1 (FAIL), and one marked
  // severity=low printed "WARN" yet exited 0 (PASS). Use effective counts so
  // what the user reads is what CI does.
  const overallStatus = effectiveErrors > 0 ? 'FAIL' : effectiveWarnings > 0 ? 'WARN' : 'PASS';

  // v0.27: stable, LLM-addressable contract. `findings` is the flattened,
  // structured view (those validators that emit it); `reportable` are the
  // low-confidence ones the feedback loop offers to report; `nextStep` is the
  // single machine hint so an agent in a hook never has to parse prose.
  const allFindings = activeResults.flatMap((r) => (Array.isArray(r.findings) ? r.findings : []));
  const reportable = allFindings.filter((f) => f.reportable);
  const nextStep =
    overallStatus === 'PASS' ? null : 'docguard diagnose';

  // v0.29: coverage map + semantic-claim surfacing. Both are pure visibility —
  // they never change errors/warnings/exit code. Skipped on the --changed-only
  // lite path, which trades coverage for sub-2s speed and shouldn't pay for a
  // repo-wide Markdown walk.
  let coverage = null;
  let files = null;
  let unanalyzed = null;
  let semanticClaims = null;
  const evidence = results.find(result => result.key === 'evidence')?.evidence || null;
  if (!lite) {
    try { coverage = computeDocCoverage(projectDir, config); } catch { coverage = null; }
    try { unanalyzed = computeUnanalyzed(projectDir, config); } catch { unanalyzed = null; }
    try { files = { kinds: computeFileKinds(projectDir, config), mirrors: computeFileMirrors(projectDir, config) }; } catch { files = null; }
    // docguard.completion-upkeep#FR-018: the evidence files SPR011 does not byte-compare, because this many closed specs share them.
    try {
      const loaded = readSpecRegistry(projectDir);
      if (loaded.value) files = { ...(files || {}), completionHubs: { threshold: HUB_THRESHOLD, files: evidenceHubs(loaded.value) } };
    } catch { /* visibility only: a registry that cannot be read is reported elsewhere */ }
    try {
      const claims = extractSemanticClaims(projectDir, config);
      const scoped = coverSemanticClaims(claims, evidence);
      semanticClaims = { count: scoped.unverified, discovered: scoped.total, verifiedWithinScope: scoped.verifiedWithinScope, coveredClaimIds: scoped.covered,
        ...(claimLanguageGaps.length ? { languageNotSupported: claimLanguageGaps.map(({ path, language, tag, reason }) => ({ path, language, tag, reason })) } : {}) };
    }
    catch { semanticClaims = null; }
  }
  const duplicateStateFiles = findDuplicateStateFiles(projectDir);

  return {
    project: config.projectName,
    profile: config.profile || 'standard',
    status: overallStatus,
    passed: totalPassed,
    total: totalChecks,
    errors: totalErrors,
    warnings: totalWarnings,
    findings: allFindings,
    reportable,
    nextStep,
    // v0.5: severity-aware counts for exit-code logic. The display still uses
    // the raw counts above so users see every warning, but CI only fails on
    // things they've marked as high-severity.
    effectiveErrors,
    effectiveWarnings,
    effectiveInfos,
    baselineSuppressed,
    baselineBySeverity,
    baselineStillFiring,
    baselineStale,
    // A gap withholds findings, so an unseen fingerprint may still be live.
    ...(baselineMap && verdicts.gaps.length > 0 ? { baselineStaleUncertain: true } : {}),
    baselineAgeDays: baselineAge,
    coverage,
    // docguard.file-kinds#FR-010: copies left out of a role stay visible.
    ...(files ? { files } : {}),
    checkCoverage,
    verdicts,
    enforcement,
    ...(strictReport ? { strict: strictReport } : {}),
    ...(required ? { requiredChecks: { required: required.required, undecided: required.undecided } } : {}),
    semanticClaims,
    evidence,
    // docguard.recorded-document-reviews#FR-011: agents read these files every
    // session, so their staleness is said first, whatever its severity.
    staleInstructions: staleInstructionsOf(allFindings),
    // docguard.analysis-disclosure#FR-002: what DocGuard recognized and no check read (visibility only).
    ...(unanalyzed ? { unanalyzed } : {}),
    // Benchmark evidence for the codes this run actually emitted. Codes the
    // corpus never exercised say so; none inherits another code's measurement.
    precisionEvidence: precisionEvidenceBlock(allFindings.map(f => f.code), CLI_VERSION),
    validators: results,
    // Unknown keys in `docguard:validator … n/a` markers — typo protection so
    // a mistyped key doesn't silently fail to suppress. Surfaced by runGuard.
    validatorMarkerWarnings: unknownMarkers.map(
      u => `Unknown validator key "${u.raw}" in a docguard:validator marker — ignored. Valid keys: ${allValidatorKeys.join(', ')}`
    ),
    ...(duplicateStateFiles.length ? { duplicateStateFiles } : {}),
    timestamp: new Date().toISOString(),
  };
  } finally {
    closeRunContext();
  }
}

/**
 * Validator states that mean DocGuard could NOT check what it was asked to.
 *
 * `no-matches` is deliberately absent: a validator that ran and found nothing
 * applicable did its job completely. `disabled` and `not-applicable` are
 * choices the project made, not gaps.
 * @implements docguard.calibrated-finding-channels#FR-020
 */
export const INCOMPLETE_COVERAGE_STATES = Object.freeze(['partial', 'missing-prerequisite', 'unsupported', 'error']);

/** How many active validators could not complete their checks. */
export function incompleteCoverage(checkCoverage) {
  if (!checkCoverage || !checkCoverage.counts) return 0;
  return INCOMPLETE_COVERAGE_STATES.reduce((sum, key) => sum + (checkCoverage.counts[key] || 0), 0);
}

/**
 * Badge color for a run.
 *
 * `passed/total` counts CHECKS, and its denominator excludes every validator
 * that could not run — so a run can print 100% while part of the project went
 * unexamined. The summary says so in prose, but the badge is the artifact that
 * travels into a README without the prose.
 *
 * The cap is `green`, not `yellow`, and the distinction matters: a partial run
 * is not a failing run, since everything that ran passed. `yellow` would be
 * wrong, and would train readers to ignore the badge on any project that
 * legitimately has no API reference. `brightgreen` claims everything is fine,
 * which a run that could not read its Python imports cannot support.
 * `green` says: passed, with a caveat.
 *
 * @param {number} pct passed/total as a percentage
 * @param {number} incomplete active validators that could not complete
 * @implements docguard.calibrated-finding-channels#FR-020
 */
export function badgeColor(pct, incomplete = 0) {
  if (pct >= 90) return incomplete > 0 ? 'green' : 'brightgreen';
  if (pct >= 70) return 'green';
  return pct >= 50 ? 'yellow' : 'red';
}

/**
 * The "pre-commit lite" validator set — fast checks suitable for running
 * on every commit/save. Tuned for <2s wall-clock on average repos.
 *
 * The list is intentionally short: validators that catch >80% of the
 * common doc drift that developers introduce mid-feature (route added but
 * not documented, env var renamed but not updated in ENVIRONMENT.md,
 * endpoint deleted but still in API-REFERENCE.md). Heavy validators —
 * Freshness (git log), Traceability (REQ scan), Doc-Quality (prose lint) —
 * stay off for speed.
 */
export { CHANGED_ONLY_VALIDATORS };

/**
 * Build a validators map that enables the pre-commit-lite set — PLUS any
 * validator the team explicitly escalated to `severity: high`.
 * Used by `docguard guard --changed-only`.
 *
 * Why the union: `--changed-only` trades coverage for speed, but a
 * `severity: high` override is an explicit "this must always block CI" signal.
 * Silently dropping such a validator here meant a changed-only gate could pass
 * (exit 0) on exactly the drift the team most wanted blocked — e.g. a committed
 * secret when `security` is marked high. So high-severity validators are forced
 * on regardless of the lite set, unless the user also explicitly disabled them.
 */
export function liteValidatorsConfig(config = {}) {
  const all = ALL_VALIDATOR_KEYS;
  const userValidators = (config && config.validators) || {};
  const exactHighValidators = new Set(
    Object.entries(config.findingSeverity || {})
      .filter(([, level]) => {
        if (typeof level === 'string') return level.toLowerCase() === 'high';
        if (level && typeof level === 'object' && !Array.isArray(level)) {
          return Object.values(level).some(v => typeof v === 'string' && v.toLowerCase() === 'high');
        }
        return false;
      })
      .map(([code]) => CODES[code.toUpperCase()]?.validator)
      .filter(Boolean)
      .map(v => v.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase()))
  );
  const out = {};
  for (const k of all) {
    let enabled = CHANGED_ONLY_VALIDATORS.includes(k);
    // docSections follows structure's policy unless named (docguard.output-ux#FR-008).
    const policy = k === 'docSections' && config.severity?.docSections === undefined ? 'structure' : k;
    const userSwitch = k === 'docSections' && userValidators.docSections === undefined ? userValidators.structure : userValidators[k];
    if (!enabled && (resolveSeverity(config, policy) === 'high' || exactHighValidators.has(k)) && userSwitch !== false) {
      enabled = true;
    }
    // As in a full guard: an explicit `false` turns a validator off, and strict does not honor it.
    // @implements docguard.pending-change-and-backup-fixes#FR-003
    if (enabled && userSwitch === false && resolveEnforcement(config).mode !== 'strict') enabled = false;
    out[k] = enabled;
  }
  return out;
}

/**
 * Public guard — prints results and exits.
 */
export function runGuard(projectDir, config, flags) {
  // --changed-only: pre-commit lite mode. Overrides the validator set to a
  // fast subset (Docs-Sync, Environment, API-Surface). Designed for husky/
  // lefthook hooks; expects to finish in under 2 seconds.
  if (flags.changedOnly) {
    // Compute the set of changed files. Validators that opt into
    // `config.changedFiles` can scope to this list; others run normally over
    // the whole tree. In a pre-commit hook the commit being made is still in
    // the index and the working tree, so pending tracked changes are compared
    // with HEAD. Otherwise the range is `--since`, or the last commit.
    // @implements docguard.pending-change-and-backup-fixes#FR-004
    const pending = !flags.since && isGitRepo(projectDir) && hasPendingTrackedChanges(projectDir);
    const ref = flags.since || (pending ? 'HEAD' : 'HEAD~1');
    let changed = [];
    if (pending) {
      changed = workingTreeChangedFiles(projectDir);
    } else if (isGitRepo(projectDir)) {
      const wt = !flags.since ? workingTreeChangedFiles(projectDir) : [];
      const sinceFiles = changedFilesSince(projectDir, ref);
      changed = wt.length > 0 ? [...new Set([...wt, ...sinceFiles])] : sinceFiles;
    }
    const liteVals = liteValidatorsConfig(config);
    // Validators that ran beyond the lite set because they're severity=high.
    const escalated = Object.keys(liteVals).filter(
      k => liteVals[k] && !CHANGED_ONLY_VALIDATORS.includes(k)
    );
    config = {
      ...config,
      validators: liteVals,
      changedFiles: changed,
      // Null in a pending run: there is no committed range, only the working-tree diff.
      changedSinceRef: pending ? null : ref,
      changedInWorkingTree: pending,
    };
    const label = changed.length > 0
      ? `${changed.length} file(s) changed since ${ref}${pending ? ' (staged, unstaged and untracked)' : ''}`
      : `${pending ? 'only deletions' : 'no changes'} since ${ref} — running all ${CHANGED_ONLY_VALIDATORS.length} lite validators on full tree`;
    const escalatedNote = escalated.length > 0
      ? ` ${c.yellow}+ ${escalated.length} high-severity validator(s): ${escalated.join(', ')}${c.reset}`
      : '';
    // docguard.output-ux#FR-001: in a machine format stdout is the artifact,
    // so the note explaining the reduced validator set goes to stderr.
    // specs/097: the lite set is not the full validator set, so strict's
    // unexamined-validator rule is not evaluated here; say so in one line.
    const strictNote = resolveEnforcement(config).mode === 'strict'
      ? `\n${c.dim}   enforcement strict: the unexamined-validator rule needs the full validator set and is not evaluated under --changed-only${c.reset}` : '';
    const note = `${c.cyan}⚡ docguard guard --changed-only${c.reset} ${c.dim}(${label})${c.reset}${escalatedNote}${strictNote}\n`;
    if (['json', 'sarif', 'junit'].includes(flags.format)) process.stderr.write(`${note}\n`);
    else console.log(note);
  }

  // ── `--update-baseline`: freeze the CURRENT full finding set ──
  // Runs with the baseline disabled so the file captures everything visible
  // today (updating through an active baseline would only ever shrink it).
  if (flags.updateBaseline) {
    // --changed-only rewrites config.validators to the 5-validator lite set;
    // freezing THAT would silently shrink the committed team baseline to a
    // subset (L1). Refuse the combination rather than corrupt the file.
    if (flags.changedOnly) {
      console.error(`${c.red}✗ --update-baseline cannot be combined with --changed-only — the baseline must freeze the FULL validator set, not the pre-commit lite subset.${c.reset}`);
      process.exitCode = 1;
      return;
    }
    const fullData = runGuardInternal(projectDir, { ...config, baseline: false });
    // docguard.verdict-contract (Edge Cases, baseline): findings withheld by a
    // failed observation would silently drop out of the frozen set and come
    // back as "new" on the next healthy run. Refuse until git answers.
    const gaps = fullData.verdicts?.gaps || [];
    if (gaps.length > 0) {
      console.error(`${c.red}✗ --update-baseline refused: ${gaps.length} observation(s) failed this run (${[...new Set(gaps.map(g => g.operation))].join(', ')}), so some findings were withheld. Rerun when git answers.${c.reset}`);
      process.exitCode = 1;
      return;
    }
    const n = saveBaseline(projectDir, fullData.findings || []);
    const baselineRel = resolveStatePath(projectDir, 'baseline').rel;
    if (flags.format === 'json') {
      process.stdout.write(JSON.stringify({ written: true, file: baselineRel, fingerprints: n, findings: (fullData.findings || []).length }, null, 2) + '\n');
    } else {
      console.log(`${c.green}✅ Baseline written:${c.reset} ${baselineRel} (${n} fingerprint(s))`);
      console.log(`${c.dim}   Commit it. guard/ci now gate only NEW findings; --no-baseline shows everything.${c.reset}`);
    }
    process.exitCode = 0;
    return;
  }

  const data = runGuardInternal(projectDir, config);

  // A project with no .docguard.json has not adopted DocGuard. Its "failures"
  // are missing canonical docs, which is not the same fact as "this project
  // failed its checks" — and consumers need to tell them apart. Exit 3 says
  // "not initialized": still non-zero, so a CI gate that fails on any non-zero
  // status is unchanged, but the generated Git hook can let the commit through
  // instead of blocking a project that never adopted the tool.
  const uninitialised = !existsSync(resolvePath(projectDir, '.docguard.json'));
  // docguard.verdict-contract#FR-011: exit 4 when the project asked that every
  // check decide and one could not. Distinct from 2 so a pipeline that
  // tolerates warnings still stops; an error still outranks it.
  const undecided = d => (d.validators || []).filter(v => v.verdict === 'inconclusive' || v.verdict === 'blocked');
  // docguard.enforcement-ladder#FR-001: a required check that did not decide also exits 4.
  const requiredUndecided = d => d.requiredChecks?.undecided || [];
  // docguard.field-report-fixes#FR-011: one function decides, and the JSON carries what it decided.
  const failOnWarning = Boolean(flags.failOnWarning);
  const warningsExitZero = Boolean(flags.warningsExitZero || data.enforcement?.warningsExitZero);
  const decision = guardExitDecision(data, { uninitialised, failOnInconclusive: Boolean(flags.failOnInconclusive), failOnWarning, warningsExitZero });
  data.exitCode = decision.exitCode;
  data.outcome = decision.outcome;
  // docguard.lifecycle-visibility#FR-006: `outcome` keeps its values; this says every cause that blocks.
  data.blockedBy = guardBlockedBy(data, { failOnInconclusive: Boolean(flags.failOnInconclusive), failOnWarning });
  const exitFor = () => decision.exitCode;

  // ── SARIF output (2.1.0) ──
  // Same flush discipline as the JSON branch below (bug-105): set exitCode and
  // write+return so a piped consumer never gets a truncated payload.
  if (flags.format === 'sarif') {
    const sarif = toSarif(data, { projectDir });
    process.exitCode = exitFor(data);
    process.stdout.write(JSON.stringify(sarif, null, 2) + '\n');
    return;
  }

  // ── JUnit XML output ──
  // SARIF is GitHub's language; JUnit is everyone else's (GitLab
  // artifacts:reports:junit, Jenkins junit step, Azure DevOps, CircleCI).
  // Exit-code semantics identical to sarif/json.
  if (flags.format === 'junit') {
    const xml = toJUnit(data);
    process.exitCode = exitFor(data);
    process.stdout.write(xml + '\n');
    return;
  }

  // ── JSON output ──
  if (flags.format === 'json') {
    // Use severity-aware effective counts for exit code; raw counts stay in the JSON
    // for display tools that want to show the full picture.
    const code = exitFor(data);
    // v0.28: set exitCode + return instead of process.exit(). A large JSON
    // payload (>~8 KB) written to a PIPE flushes asynchronously; an immediate
    // process.exit() truncates it mid-string, so a CI consumer parsing stdout
    // gets "Unterminated string in JSON" on exactly the big reports that matter.
    // Returning lets Node drain stdout and exit naturally with process.exitCode.
    process.exitCode = code;
    // docguard.compact-guard-response#FR-004: --compact selects the projection;
    // the default JSON contract is unchanged.
    process.stdout.write(JSON.stringify(flags.compact ? compactGuardResult(data) : data, null, 2) + '\n');
    return;
  }

  // ── Text output ──
  console.log(`${c.bold}🛡️  DocGuard Guard — ${config.projectName}${c.reset}`);
  console.log(`${c.dim}   Directory: ${projectDir}${c.reset}\n`);
  if (data.staleInstructions?.length) {
    console.log(`  ${c.yellow}⚠ Agents are being served stale instructions: ${data.staleInstructions.map(s => `${s.doc} (${s.codes.join(', ')})`).join('; ')}${c.reset}\n`);
  }

  for (const v of data.validators) {
    if (v.status === 'skipped') {
      if (flags.verbose) {
        console.log(`  ${c.dim}⏭️  ${v.name} (disabled)${c.reset}`);
      }
      continue;
    }

    // Not applicable — nothing to validate. Render neutrally (NOT a green pass)
    // so the reader can tell "checked and clean" apart from "nothing checked".
    if (v.status === 'na') {
      const showReason = flags.verbose || v.verdict === 'inconclusive' || ['unsupported', 'partial', 'missing-prerequisite', 'error'].includes(v.applicability.status)
        || (data.enforcement?.mode === 'strict' && v.applies?.applies === false) // FR-006: say what was looked for
        || (data.strict?.unexamined || []).some(u => u.validator === v.key && u.blocking);
      const reason = showReason ? ` ${c.dim}(${v.applicability.reason})${c.reset}` : '';
      console.log(`  ${c.dim}➖ ${v.name}${c.reset} ${c.dim}[${v.applicability.status}]${c.reset}${reason}`);
      continue;
    }

    // Quality label badge
    const qColor = v.quality === 'HIGH' ? c.green : v.quality === 'MEDIUM' ? c.yellow : c.red;
    const qBadge = `${qColor}[${v.quality}]${c.reset}`;

    // docguard.enforcement-ladder#FR-012: a validator whose every finding is
    // informational (an advisory code, or one findingSeverity demoted) gates
    // nothing, so its row is informational, not a warning.
    const advisoryOnly = v.status === 'warn' && v.effectiveStatus === 'pass';
    if (v.status === 'pass') {
      console.log(`  ${c.green}✅ ${v.name}${c.reset} ${qBadge}${c.dim}  ${v.passed}/${v.total} checks passed${c.reset}`);
    } else if (advisoryOnly) {
      console.log(`  ${c.cyan}ℹ️  ${v.name}${c.reset} ${qBadge}${c.dim}  ${v.passed}/${v.total} checks passed · advisory findings only${c.reset}`);
    } else if (v.status === 'fail') {
      console.log(`  ${c.red}❌ ${v.name}${c.reset} ${qBadge}${c.dim}  ${v.passed}/${v.total} checks passed${c.reset}`);
    } else {
      console.log(`  ${c.yellow}⚠️  ${v.name}${c.reset} ${qBadge}${c.dim}  ${v.passed}/${v.total} checks passed${c.reset}`);
    }
    if (v.requirementCoverage?.deferred > 0) {
      console.log(`     ${c.dim}${v.requirementCoverage.deferred} planned requirement(s) deferred by reviewed lifecycle${c.reset}`);
    }
    // spec 104 FR-017: a metric skipped for a document's language is said, never counted. One line per validator.
    if (v.skippedMetrics?.length) {
      const docs = [...new Set(v.skippedMetrics.map(m => m.document))];
      const codes = [...new Set(v.skippedMetrics.map(m => m.code))].join(', ');
      console.log(`     ${c.dim}skipped (language-not-supported): ${codes} for ${docs.length} document(s), language ${[...new Set(v.skippedMetrics.map(m => m.language))].map(l => `"${l}"`).join(', ')}${c.reset}`);
    }
    // docguard.verdict-contract#FR-015: a check that could not decide says why, without --verbose.
    if (v.verdict === 'inconclusive' && v.applicability?.reason) {
      console.log(`     ${c.yellow}? inconclusive:${c.reset} ${c.dim}${v.applicability.reason}${c.reset}`);
    }

    // --show-failing forces enumeration of every error/warning regardless of
    // overall validator status — useful when a validator passes overall
    // (passed < total) without surfacing the specific failing checks.
    const show = flags.verbose || flags.showFailing;
    const showErr = show || v.status === 'fail';
    const showWarn = show || v.status === 'warn';
    // v0.27: render from structured findings when the validator emits them
    // (each issue carries a code, confidence, and a `→ suggestion`); otherwise
    // fall back to the legacy error/warning strings. Identical gating.
    // T028b: identical repository-wide FRS002 lines train a reader to skip them. Text shows the
    // FRS002_SHOWN most stale and one line for the rest; --verbose and JSON keep every one, so the exit
    // code, the totals and the baseline do not move.
    let items = renderableItems(v);
    let hiddenFrs002 = 0;
    if (v.key === 'freshness' && !flags.verbose) {
      const frs002 = rankFrs002(items.filter(i => i.code === 'FRS002'));
      hiddenFrs002 = Math.max(0, frs002.length - FRS002_SHOWN);
      items = [...items.filter(i => i.code !== 'FRS002'), ...frs002.slice(0, FRS002_SHOWN)];
    }
    for (const item of items) {
      const effective = item.effectiveSeverity || item.severity;
      if (effective !== 'error') {
        if (item.severity === 'error' && !showErr) continue;
        if (item.severity === 'warn' && !showWarn) continue;
      }
      const mark = effective === 'error' ? `${c.red}✗` : effective === 'info' ? `${c.cyan}•` : `${c.yellow}⚠`;
      const codeTag = item.code ? `${c.dim}[${item.code}]${c.reset} ` : '';
      // Two distinct annotations, because they answer different questions.
      // `low confidence` = the detector may have misread its input.
      // `review` = the detector read its input correctly and the judgment is
      // yours. A finding can be neither, either, or both.
      const conf = item.confidence === 'low'
        ? ` ${c.dim}(low confidence — possible false positive)${c.reset}` : '';
      const disp = item.disposition === 'escalate' && item.confidence !== 'low'
        ? ` ${c.dim}(review — signal, not a verdict)${c.reset}` : '';
      console.log(`     ${mark} ${codeTag}${item.message}${c.reset}${conf}${disp}`);
      // docguard.file-kinds#FR-014: identical mirrors carry one finding; say where else it applies.
      if (Array.isArray(item.mirrors) && item.mirrors.length > 1 && !MIRROR_DRIFT_CODES.has(item.code)) {
        console.log(`       ${c.dim}also in: ${item.mirrors.slice(1).join(', ')}${c.reset}`);
      }
      if (item.suggestion?.text) {
        console.log(`       ${c.cyan}→${c.reset} ${c.dim}${item.suggestion.text}${c.reset}`);
        if (item.suggestion.command) {
          console.log(`         ${c.cyan}${item.suggestion.command}${c.reset}`);
        } else if (item.suggestion.pragma) {
          console.log(`         ${c.dim}${item.suggestion.pragma}${c.reset}`);
        }
      }
    }
    if (hiddenFrs002 > 0 && showWarn) {
      console.log(`     ${c.yellow}⚠${c.reset} ${c.dim}[FRS002] and ${hiddenFrs002} more document(s) due for review by the repository-wide count — \`docguard guard --verbose\` lists them all${c.reset}`);
    }
    // If a validator reports passed < total but has no errors/warnings, surface
    // the gap honestly so users aren't left wondering where the deficit went.
    if (v.status === 'pass' && v.total > v.passed && v.errors.length === 0 && v.warnings.length === 0) {
      const gap = v.total - v.passed;
      console.log(`     ${c.yellow}⚠ ${gap} check(s) did not pass but emitted no message — likely a validator bug. Please file an issue.${c.reset}`);
    }
  }

  // Summary
  console.log(`\n${c.bold}  ─────────────────────────────────────${c.reset}`);
  // specs/097 FR-016: the first line of the summary states the mode and where it came from.
  if (data.enforcement) {
    console.log(`  ${c.dim}${uninitialised
      ? 'Enforcement: standard — this project has no .docguard.json; run `docguard init` to adopt DocGuard (strict applies once it is initialized)'
      : modeLine(data.enforcement)}${c.reset}`);
  }
  if (data.verdicts) {
    const n = data.verdicts.counts;
    console.log(`  ${c.dim}Verdicts: ${n.pass} pass · ${n.fail} fail · ${n.empty} empty · ${n.inconclusive} inconclusive · ${n.blocked} blocked · ${n.skipped} skipped${c.reset}`);
    const named = new Set();
    for (const u of requiredUndecided(data)) {
      named.add(u.key);
      console.log(`  ${c.red}✗ ${u.name} is ${u.verdict} (required check): ${u.reason || 'no reason recorded'}${c.reset}`);
    }
    if (flags.failOnInconclusive) {
      for (const v of undecided(data)) {
        if (named.has(v.key)) continue;
        console.log(`  ${c.red}✗ ${v.name} is ${v.verdict} (--fail-on-inconclusive): ${v.applicability?.reason || 'no reason recorded'}${c.reset}`);
      }
    }
  }
  for (const line of data.strict ? strictSummaryLines(data.strict) : []) console.log(`  ${c.dim}${line}${c.reset}`);
  if (data.unanalyzed?.length) {
    console.log(`  ${c.dim}Not analyzed by DocGuard: ${data.unanalyzed.map(u => `${u.name} (${u.files} file${u.files === 1 ? '' : 's'}: ${u.missing.join(', ')})`).join('; ')}${c.reset}`);
    const undeclared = data.unanalyzed.filter(u => u.missing.includes('declarations')).map(u => u.name);
    if (undeclared.length) console.log(`  ${c.dim}Documented symbols and values in ${undeclared.join(', ')} code are not verified: DocGuard does not read their declarations.${c.reset}`);
    const enable = data.unanalyzed.filter(u => u.enable).map(u => u.name);
    if (enable.length) console.log(`  ${c.dim}${enable.join(' and ')} declarations are read when the tree-sitter tier is configured (${NATIVE_READER_SETTING}).${c.reset}`);
  }

  // An exit 4 outranks the severity verdict in what the run says: a check that
  // examined nothing (or did not decide) blocks, so the line never says PASS or WARN.
  const blockedBy4 = decision.exitCode === 4;
  if (blockedBy4) {
    const empty = (data.strict?.unexamined || []).filter(u => u.blocking).length;
    const why = decision.outcome === 'unexamined'
      ? `${empty} check(s) that apply examined nothing`
      : 'a check did not decide';
    console.log(`  ${c.red}${c.bold}⛔ BLOCKED${c.reset} ${c.red}— ${data.passed}/${data.total} passed, but ${why} (exit 4)${c.reset}`);
  } else if (data.status === 'PASS') {
    // PASS can still carry raw warnings if a validator was demoted to
    // severity=low — surface that honestly rather than claiming a clean sweep.
    if (data.warnings > 0) {
      console.log(`  ${c.green}${c.bold}✅ PASS${c.reset} ${c.green}— ${data.passed}/${data.total} passed (${data.warnings} non-blocking warning(s))${c.reset}`);
    } else {
      console.log(`  ${c.green}${c.bold}✅ PASS${c.reset} ${c.green}— All ${data.total} checks passed${c.reset}`);
    }
  } else if (data.status === 'WARN') {
    // effective* counts are what drove the verdict; raw warnings are still
    // enumerated per-validator above, so nothing is hidden.
    console.log(`  ${c.yellow}${c.bold}⚠️  WARN${c.reset} ${c.yellow}— ${data.passed}/${data.total} passed, ${data.effectiveWarnings} warning(s)${c.reset}`);
  } else {
    // effectiveErrors may include warnings escalated by severity=high, so call
    // them "blocking issue(s)" rather than "error(s)". The severity-override
    // note below spells out any escalation/demotion.
    const warnSuffix = data.effectiveWarnings > 0 ? `, ${data.effectiveWarnings} warning(s)` : '';
    console.log(`  ${c.red}${c.bold}❌ FAIL${c.reset} ${c.red}— ${data.passed}/${data.total} passed, ${data.effectiveErrors} blocking issue(s)${warnSuffix}${c.reset}`);
  }

  // specs/097 FR-014: under strict, a run that exits 1 or 4 says what to do next,
  // as one block: the fix per unexamined validator, the command that records the
  // existing findings, the waiver form, and the key that selects the lower mode.
  // It is printed with --quiet too: that flag removes banners, not instructions.
  if (data.strict && [1, 4].includes(exitFor(data))) {
    console.log('');
    for (const line of adoptLines(data.strict)) console.log(`  ${line.startsWith('Adopt') ? c.bold + line : c.dim + line}${c.reset}`);
    console.log('');
  }

  // specs/097 FR-007: what DocGuard could not read does not change the exit code; it is said after the
  // Adopt block, on every strict run that has something to say, so a limit of the tool is never mistaken
  // for a gap in the project.
  const unread = data.strict ? couldNotReadLines(data.strict) : [];
  if (unread.length > 0) {
    for (const line of unread) console.log(`  ${line.startsWith('DocGuard') ? c.bold + line : c.dim + line}${c.reset}`);
    console.log('');
  }

  // Baseline suppression is always visible — a gate that hides findings
  // silently is the false-green failure mode this tool exists to prevent.
  const baselineLabel = resolveStatePath(projectDir, 'baseline').rel;
  if (data.baselineSuppressed > 0) {
    const sev = data.baselineBySeverity;
    const split = sev
      ? ` — ${[['error', 'error'], ['warn', 'warning'], ['info', 'info']].filter(([k]) => sev[k] > 0).map(([k, label]) => `${sev[k]} ${label}`).join(' · ')}`
      : '';
    console.log(`  ${c.dim}📋 ${data.baselineSuppressed} pre-existing finding(s) suppressed by ${baselineLabel}${split} (--no-baseline to show)${c.reset}`);
    // Age the amnesty. Wording stays inside what the file can prove: entries
    // carry occurrence counts, not per-entry timestamps, so "still suppressed"
    // is demonstrable while "never triaged" would be a guess -- someone may have
    // fixed and re-frozen. The stale count is the one that lets it shrink.
    const parts = [];
    if (data.baselineAgeDays !== null && data.baselineAgeDays !== undefined) {
      parts.push(`baseline is ${data.baselineAgeDays} day(s) old`);
    }
    if (data.baselineStillFiring > 0) parts.push(`${data.baselineStillFiring} still suppressed`);
    const staleUncertain = (data.verdicts?.gaps?.length || 0) > 0;
    if (data.baselineStale > 0) parts.push(staleUncertain
      ? `${data.baselineStale} not seen this run, which withheld findings after a failed git call — not safe to drop yet`
      : `${data.baselineStale} no longer occur — safe to drop`);
    if (parts.length) {
      // Bare flags, not skill(): that helper is declared further down this
      // function, and the suppression line above already uses the same style.
      const action = data.baselineStale > 0 && !staleUncertain ? ' Re-freeze to drop them: --update-baseline' : '';
      console.log(`  ${c.dim}   ${parts.join('; ')}.${action}${c.reset}`);
    }
  } else if (data.strict) {
    // specs/097 FR-011: under strict every run says how many findings the baseline holds, zero included.
    console.log(`  ${c.dim}📋 0 findings baselined (${baselineLabel}; \`docguard guard --update-baseline\` records the existing ones)${c.reset}`);
  }
  for (const dup of data.duplicateStateFiles || []) {
    console.log(`  ${c.yellow}⚠️  Duplicate state files:${c.reset} ${c.dim}both ${dup.canonical} and ${dup.legacy} exist (preferring ${dup.canonical}); reconcile and delete ${dup.legacy}.${c.reset}`);
  }

  // Act vs escalate, immediately under the verdict: the verdict says whether
  // CI blocks, this says what the work actually is. Severity alone cannot
  // express it — a blocking error can still be an escalation.
  if (Array.isArray(data.findings) && data.findings.length > 0) {
    const act = data.findings.filter(f => f.disposition === 'act').length;
    const escalate = data.findings.length - act;
    const parts = [];
    if (act > 0) parts.push(`${c.cyan}${act} to fix${c.reset}${c.dim}`);
    if (escalate > 0) parts.push(`${c.yellow}${escalate} to review${c.reset}${c.dim}`);
    console.log(`  ${c.dim}${parts.join(' · ')} ${c.reset}${c.dim}(fix = DocGuard names the correction; review = the judgment is yours)${c.reset}`);
  }
  if (decision.exitCode === 2) {
    console.log(`  ${c.dim}Exit 2 = advisory warnings only (use --warnings-exit-zero for exit 0, or --fail-on-warning to fail with exit 1).${c.reset}`);
  }

  // ── Next steps — every run ends with a suggested action (v0.27) ──
  // The field-report principle: whenever DocGuard calls out an issue it must
  // suggest what to do next; on a clean run it points at the next workflow step
  // rather than nagging. JSON consumers read this off the `nextStep`/`reportable`
  // contract fields instead of this prose.
  // A slash command only when its file exists for this project's agent,
  // otherwise the CLI command (docguard.spec-kit-integration-honesty#FR-006).
  const agentMode = detectAgentMode(projectDir);
  const surface = readAgentSurface(projectDir);
  const skill = (name) => commandHint(projectDir, surface, name);

  if (blockedBy4) {
    console.log(`  ${c.dim}Next: run ${c.cyan}${skill('diagnose')}${c.dim} for fix prompts, resolve each item listed above, then run ${c.cyan}docguard guard${c.dim} again; the run stays blocked until then.${c.reset}`);
  } else if (data.status !== 'PASS') {
    console.log(`  ${c.dim}Next: run ${c.cyan}${skill('diagnose')}${c.dim} to get AI fix prompts that resolve the issues above.${c.reset}`);
  } else {
    console.log(`  ${c.dim}Next: ${c.cyan}${skill('score')}${c.dim} for your CDD maturity score, or commit with confidence.${c.reset}`);
  }

  // Analyzer tiers, whenever any evidence came from the pattern fallback.
  // Silent on a fully-parsed run so a clean report stays clean.
  if (Array.isArray(data.findings) && data.findings.length > 0) {
    const degraded = data.findings.filter(f => f.parserTier === 'regex-fallback' || f.parserTier === 'mixed');
    if (degraded.length > 0) {
      console.log(`  ${c.dim}↪ ${degraded.length} finding(s) came from the pattern fallback rather than a syntax tree — absence of a finding in those files is weak evidence.${c.reset}`);
    }
  }

  // Low-confidence findings → the feedback path. Scoped to CODES, not
  // findings: `reportable` now includes every unmeasured code, which on a real
  // repository runs to hundreds of entries (666 of 671 findings across
  // fourteen projects), and a contribution is filed against a code once, not
  // against each occurrence.
  //
  // "Never measured" belongs to the benchmark-evidence block below, which
  // already reports it per code with the version skew and the per-code
  // command. Saying it twice in one summary just teaches the reader to skip
  // both. This line stays about the distinct claim: DocGuard suspects it
  // misread THIS input.
  if (Array.isArray(data.findings) && data.findings.length > 0) {
    const uncertain = new Set(data.findings.filter(f => f.confidence === 'low').map(f => f.code));
    if (uncertain.size > 0) {
      console.log(`  ${c.dim}↪ ${uncertain.size} code(s) flagged uncertain here (possible false positives). Review or report: ${c.cyan}${skill('feedback')}${c.reset}`);
    }
  }

  // Read-only nudge (never writes — that's `init`'s job). If the agent has no
  // DocGuard command installed yet, say how to get one.
  if (agentMode === 'llm' && !agentCommand(projectDir, surface, 'guard')) {
    console.log(`  ${c.dim}💡 Install DocGuard's commands for your agent: ${c.cyan}docguard init${c.reset}`);
  }

  // ── Coverage + claim visibility (v0.29, field report #6) ──
  // "Green" must mean "I checked these and they're clean," not "I checked the few
  // files I was told about." Show what's under no tier (Gap 1) and that documented
  // factual claims remain unverified vs code (Gap 2). Neither gates the build — but
  // both must SHOW, or a green run misleads.
  if (data.coverage) {
    const cov = data.coverage;
    const unclassN = cov.unclassified.length;
    const tierLine = `${cov.canonical} canonical · ${cov.specKit ? `${cov.specKit} spec-kit · ` : ''}${cov.tracked} tracked · ${cov.ignored} ignored`
      + (unclassN ? ` · ${c.yellow}${unclassN} outside any tier${c.reset}${c.dim}` : '')
      + (cov.vendoredInstructions?.length ? ` · ${cov.vendoredInstructions.length} vendored instruction file(s), not reviewed for staleness` : '');
    console.log(`\n  ${c.dim}📑 Docs: ${tierLine} ${c.reset}${c.dim}(${cov.discovered} Markdown files)${c.reset}`);
    if (unclassN > 0) {
      // Calm by default — surface the COUNT every run (so non-coverage is never
      // silent), but don't enumerate or cry "invisible drift": much of this is
      // legitimately untracked (fixtures, templates, specs). Loud-by-default
      // here would just train users to ignore it.
      //
      // The exception is a handful of files: hiding three strings behind
      // `--verbose` makes a permanent nag that cannot be acted on from the run
      // that printed it. At or below INLINE_UNCLASSIFIED the list IS the message,
      // so print it; above that the count plus a `--verbose` pointer still wins.
      const inline = flags.verbose || unclassN <= INLINE_UNCLASSIFIED;
      console.log(`  ${c.dim}↪ ${unclassN} file(s) in no validation tier — add to requiredFiles.canonical, a docs/ home, or .docguardignore${inline ? ':' : ` (${skill('guard')} --verbose to list)`}${c.reset}`);
      if (inline) {
        for (const f of cov.unclassified.slice(0, 10)) console.log(`     ${c.dim}• ${f}${c.reset}`);
        if (unclassN > 10) console.log(`     ${c.dim}... and ${unclassN - 10} more${c.reset}`);
      }
    }
  }
  const leftOut = excludedKindsLine(data.files?.kinds);
  if (leftOut) console.log(`  ${c.dim}↪ ${leftOut}${c.reset}`);
  if (data.checkCoverage) {
    const counts = data.checkCoverage.counts;
    // Lead with how many validators actually checked. The passed/total figure
    // counts CHECKS, and its denominator excludes every validator that could
    // not run — so "628/628 passed" and "seven validators found nothing to
    // check" were both true of the same run, with only the first travelling
    // into a badge. (calibrated-finding-channels#FR-020)
    const active = Object.entries(counts).filter(([status]) => status !== 'disabled')
      .reduce((sum, [, n]) => sum + n, 0);
    const rest = Object.entries(counts)
      .filter(([status, count]) => count > 0 && status !== 'checked')
      .map(([status, count]) => count + ' ' + status.replaceAll('-', ' '));
    console.log(`  Check coverage: ${counts.checked} of ${active} validator(s) checked`
      + (rest.length ? ' · ' + rest.join(' · ') : ''));
    console.log('  Document inventory and passing checks do not establish factual accuracy.');
  }
  if (data.semanticClaims && data.semanticClaims.count > 0) {
    console.log(`\n  ${c.cyan}🔍 ${data.semanticClaims.count} documented claim(s) (counts/limits/enums) are unverified against code.${c.reset}`);
    console.log(`     ${c.dim}A passing guard means configured gates passed; these values remain unverified.${c.reset}`);
    console.log(`     ${c.dim}Confirm them: ${c.cyan}${skill('verify')} --semantic${c.reset}`);
  }

  // How much of what this run reported has ever been benchmarked. Silent when
  // there is nothing to report, so a clean run stays clean.
  const pe = data.precisionEvidence;
  if (pe && pe.coverage.codesInRun > 0) {
    const { measured, codesInRun, notMeasured } = pe.coverage;
    console.log(`\n  ${c.cyan}🔬 Benchmark evidence: ${measured} of ${codesInRun} finding code(s) in this run ${measured === 1 ? 'has' : 'have'} measured precision.${c.reset}`);
    if (notMeasured > 0) {
      console.log(`     ${c.dim}${notMeasured} ${notMeasured === 1 ? 'has' : 'have'} never been benchmarked; a finding from those may still be correct.${c.reset}`);
      console.log(`     ${c.dim}Disagree with one? ${c.cyan}docguard feedback --code <CODE> --preview${c.reset}`);
    }
    if (!pe.source.matchesRunningVersion) {
      console.log(`     ${c.dim}Measured on DocGuard ${pe.source.toolVersion}; you are running ${pe.source.runningVersion}.${c.reset}`);
    }
    console.log(`     ${c.dim}Per code: ${c.cyan}${skill('explain')} <CODE>${c.reset}`);
  }

  // Badge snippet.
  const pct = data.total > 0 ? Math.round((data.passed / data.total) * 100) : 0;
  const bColor = badgeColor(pct, incompleteCoverage(data.checkCoverage));
  const badgeUrl = `https://img.shields.io/badge/CDD_Guard-${data.passed}%2F${data.total}_passed-${bColor}`;
  // This badge is the one a reader actually sees pasted into a README, printed
  // here a few lines under "N documented claim(s) are unverified". A green
  // "628/628 passed" standing alone next to that count is the last misleading
  // surface, so the claims badge travels WITH it. The pass badge keeps its own
  // color: it reports gates that passed, which is true, and folding factual
  // verification into it would overload one number with two meanings.
  // An unknown count (--changed-only skips extraction; extraction can fail)
  // renders as `unknown`, never as nothing: an absent claims badge leaves the
  // pass badge standing alone, which is the surface #438 asked to close
  // (field-report-followups#FR-001). Same three states as `docguard badge`.
  const claims = data.semanticClaims?.count;
  const claimsBadge = claims === undefined || claims === null
    ? ' ![Claims unverified](https://img.shields.io/badge/claims_unverified-unknown-lightgrey)'
    : ` ![Claims unverified](https://img.shields.io/badge/claims_unverified-${claims}-${claims > 0 ? 'orange' : 'brightgreen'})`;
  console.log(`\n  ${c.dim}📎 Badge: ![CDD Guard](${badgeUrl})${claimsBadge}${c.reset}`);

  // v0.14-Q2: --timings prints per-validator timing, sorted slowest-first.
  // Designed for self-diagnosis on slow repos: shows exactly which validator
  // to optimize first. Cheap to opt into; off by default to keep output clean.
  // (Originally proposed as `--profile` but that flag is taken by `init`.)
  if (flags.timings) {
    console.log(`\n  ${c.bold}⏱  Profile${c.reset} ${c.dim}(per-validator wall time, slowest first)${c.reset}`);
    const timed = data.validators
      .filter(v => typeof v.durationMs === 'number' && v.status !== 'skipped')
      .sort((a, b) => b.durationMs - a.durationMs);
    const total = timed.reduce((sum, v) => sum + v.durationMs, 0);
    for (const v of timed.slice(0, 10)) {
      const pct = total > 0 ? Math.round((v.durationMs / total) * 100) : 0;
      const bar = '▇'.repeat(Math.max(1, Math.round(pct / 5)));
      console.log(`     ${v.durationMs.toFixed(1).padStart(7)}ms  ${pct.toString().padStart(2)}%  ${bar.padEnd(20)} ${v.name}`);
    }
    if (timed.length > 10) console.log(`     ${c.dim}... ${timed.length - 10} faster validators omitted${c.reset}`);
    console.log(`     ${c.dim}─────────${c.reset}`);
    console.log(`     ${c.bold}${total.toFixed(1).padStart(7)}ms${c.reset}  ${c.dim}total validator time${c.reset}`);
  }

  // Schema upgrade nudge — fires when the project's .docguard.json schema is
  // behind the CLI's CURRENT_SCHEMA_VERSION. Cheap, file-local check; no
  // network access. Suppressed in JSON output to keep machine consumers clean.
  if (!flags || flags.format !== 'json') {
    const upgradeHint = checkUpgradeStatus(projectDir);
    if (upgradeHint) {
      console.log(`\n  ${c.yellow}↑ ${upgradeHint}${c.reset}`);
    }

    // v0.17-P1: version-pin nudge. When .docguard.json carries a
    // docguardVersion field and the running CLI doesn't match, emit a
    // one-line note. Keeps CDD reproducibility honest — "same project,
    // same docs, different score across versions" no longer silent.
    const pinHint = _checkVersionPin(config);
    if (pinHint) {
      console.log(`\n  ${c.yellow}📌 ${pinHint}${c.reset}`);
      // v0.17.1: surface features added since the pinned version so users
      // who pinned at v0.12 and just upgraded actually KNOW about sync,
      // impact, explain, memory --diff, etc. The biggest user complaint
      // pattern is "I asked for X but X already shipped two releases ago."
      const whatsNew = _whatsNewSince(config.docguardVersion);
      if (whatsNew.length > 0) {
        console.log(`  ${c.dim}New since v${config.docguardVersion}:${c.reset}`);
        for (const item of whatsNew.slice(0, 5)) {
          console.log(`    ${c.dim}• ${item}${c.reset}`);
        }
        if (whatsNew.length > 5) console.log(`    ${c.dim}... ${whatsNew.length - 5} more in CHANGELOG.md${c.reset}`);
      }
    }

    // K-6 / S-2: sweep-needed nudge. Aggregates freshness warnings — if 2+
    // canonical docs are stale (matching the "X code commits since last doc
    // update" pattern), suggest a single `docguard sync --write` pass that
    // refreshes every code-truth section in one shot. Individual freshness
    // warnings already named the docs; this nudge just turns "5 warnings"
    // into one actionable recommendation.
    const freshness = data.validators.find(v => v.key === 'freshness');
    if (freshness && freshness.warnings) {
      const staleDocs = freshness.warnings.filter(w => /\d+ code commits since/.test(w));
      if (staleDocs.length >= 2) {
        console.log(`\n  ${c.yellow}↻ ${staleDocs.length} documents have repository-history review signals. Review their scope and intended behavior before changing documentation or code.${c.reset}`);
      }
    }
  }

  // Spec-kit reminder — persistent nudge if not initialized
  if (!isSpecKitInitialized(projectDir)) {
    console.log(`\n  ${c.yellow}💡${c.reset} ${c.dim}Enhance DocGuard with Spec Kit: ${c.cyan}uv tool install specify-cli --from git+https://github.com/github/spec-kit.git${c.reset}`);
  }

  // Typo protection for docguard:validator markers — a mistyped key would
  // otherwise silently fail to suppress the validator.
  if (Array.isArray(data.validatorMarkerWarnings) && data.validatorMarkerWarnings.length > 0) {
    for (const w of data.validatorMarkerWarnings) {
      console.log(`\n  ${c.yellow}⚠ ${w}${c.reset}`);
    }
  }

  // When severity overrides demoted warnings to "low" (or promoted them to
  // "high"), show a one-line note so the user knows the exit code may not
  // match what they expected from reading the warning count.
  const severityShifted =
    data.effectiveErrors !== data.errors || data.effectiveWarnings !== data.warnings || data.effectiveInfos > 0;
  if (severityShifted) {
    const upgraded = data.findings.filter(f => f.severity === 'warn' && f.effectiveSeverity === 'error').length
      + data.validators.filter(v => !Array.isArray(v.findings) || v.findings.length === 0)
        .reduce((sum, v) => sum + (v.severity === 'high' ? v.warnings.length : 0), 0);
    const demotedErrors = data.findings.filter(f => f.severity === 'error' && f.effectiveSeverity !== 'error').length;
    // A code registered as informational (CODES.<code>.defaultLevel) is not
    // an override: name it apart so the note never blames the user's config.
    const byDefault = data.findings.filter(f => f.enforcement?.source === 'code' && f.effectiveSeverity === 'info');
    const informational = data.effectiveInfos - byDefault.length;
    const parts = [];
    if (upgraded > 0) parts.push(`${upgraded} warning(s) escalated to fail (severity=high)`);
    if (demotedErrors > 0) parts.push(`${demotedErrors} intrinsic error(s) explicitly demoted by finding code`);
    if (informational > 0) parts.push(`${informational} finding(s) informational for exit code (severity=low)`);
    if (parts.length > 0) {
      console.log(`\n  ${c.dim}Severity override: ${parts.join('; ')}.${c.reset}`);
    }
    if (byDefault.length > 0) {
      const codes = [...new Set(byDefault.map(f => f.code))].sort().join(', ');
      console.log(`  ${c.dim}${byDefault.length} finding(s) informational by default (${codes}); set findingSeverity.<CODE> to change that.${c.reset}`);
    }
  }

  console.log('');

  // v0.17-P1: --pin updates docguardVersion in .docguard.json to the running
  // CLI version. Only meaningful AFTER a clean (or near-clean) guard run —
  // pinning to a version that just failed defeats the reproducibility goal.
  // We allow pinning when status is PASS or WARN; refuse on FAIL.
  if (flags.pin) {
    if (data.status === 'FAIL') {
      console.log(`  ${c.red}✗ Cannot --pin after a FAIL run.${c.reset} Fix the errors first, then retry.`);
    } else {
      const r = _updateVersionPin(projectDir);
      if (r.written) {
        console.log(`  ${c.green}📌 docguardVersion pinned: ${r.from} → ${r.to}${c.reset}`);
      } else {
        console.log(`  ${c.dim}📌 ${r.reason}${c.reset}`);
      }
    }
    console.log('');
  }

  // docguard.update-awareness#FR-004: text output only; JSON, SARIF and JUnit
  // returned above and never reach this line.
  const hint = footerHint();
  if (hint) console.log(`  ${c.dim}ⓘ ${hint}${c.reset}\n`);

  // v0.5: severity-aware exit codes (see runGuardInternal for the rollup).
  // v0.28: exitCode + return (not process.exit) so the buffered text output
  // flushes to a pipe before the process exits — same truncation fix as the
  // JSON path above.
  process.exitCode = exitFor(data);
}
