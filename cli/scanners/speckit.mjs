/**
 * Spec Kit Scanner — Detect, validate, and integrate with GitHub Spec Kit
 *
 * Auto-detects Spec Kit artifacts and validates their quality against
 * spec-kit standards (github.com/github/spec-kit).
 *
 * v0.9.5 — Aligned with spec-kit's actual file structure:
 *   .specify/                          → Project uses Spec Kit
 *   .specify/specs/NNN-feature/spec.md → Requirements (FR-IDs, User Scenarios)
 *   .specify/specs/NNN-feature/plan.md → Implementation plan (Technical Context)
 *   .specify/specs/NNN-feature/tasks.md → Task breakdown (Phased)
 *   .specify/memory/constitution.md    → Project governing principles
 *
 * Also supports legacy paths (pre-v3 spec-kit):
 *   specs/[name]/spec.md              → Legacy spec location
 *   constitution.md                   → Legacy constitution at root
 *   memory/                           → Legacy memory at root
 *
 * Credit: Integration with GitHub's Spec Kit framework
 *         (github.com/github/spec-kit)
 *
 * Zero NPM runtime dependencies — pure Node.js built-ins only.
 */

import { MAX_ROOTS, newSpecRoot, specRootConfig, specRoots, truncatedSpecRootPatterns, unmatchedSpecRootPatterns } from '../shared-spec-roots.mjs';
import { existsSync, readFileSync, readdirSync, statSync, copyFileSync, writeFileSync } from 'node:fs';
import { resolve, join, relative, dirname, basename, extname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { mkFinding, resultFromFindings, lineSuppresses } from '../findings.mjs';
import { isGitRepo, gitMetadataStatus, unreadableGitApplicability, gitIgnoredPaths, runGit } from '../shared-git.mjs';
import { chainCoverage } from './chain-coverage.mjs';
import { isTerminalStatus, parseLifecycleStatus } from './lifecycle-status.mjs';
import { acceptedFormsHint, hasPhaseWord, headingLabelVia, idForEnglishLabel, labelContext, unsupportedEntry } from '../shared-labels.mjs';
import { walkFiles, relPosix } from '../shared-ignore.mjs';
import { readScannable } from '../shared-source.mjs';
import { SCRIPT_EXTENSIONS, codeExtensions, isSalesforceMetadata, metadataApiName } from '../shared-languages.mjs';
import { contractFields } from '../shared-result-contract.mjs';

// ──── Spec Kit Mandatory Sections ────
// Based on spec-kit's spec-template.md, plan-template.md, tasks-template.md

const SPEC_MANDATORY_SECTIONS = [
  'User Scenarios',        // or "User Stories"
  'Requirements',          // must have FR-xxx IDs
  'Success Criteria',      // must have SC-xxx IDs
];

const PLAN_MANDATORY_SECTIONS = [
  'Summary',
  'Technical Context',
  'Project Structure',
];

const TASKS_MANDATORY_PATTERNS = [
  /Phase\s+\d/i,           // Must have phased breakdown
];

// ──── Safety Helper ────

/**
 * Create a .bak backup before overwriting existing files.
 */
function backupFile(filePath) {
  if (existsSync(filePath)) {
    try {
      const content = readFileSync(filePath, 'utf-8');
      if (content.trim().length > 0) {
        copyFileSync(filePath, filePath + '.bak');
      }
    } catch { /* non-fatal */ }
  }
}

function safeWrite(filePath, content) {
  backupFile(filePath);
  writeFileSync(filePath, content, 'utf-8');
}

// ──── Detection ────

/**
 * Scan a specs directory for feature spec folders.
 * Returns array of { name, hasSpec, hasPlan, hasTasks, specPath, planPath, tasksPath }.
 */
function scanSpecsDir(specsDir, rootRel = 'specs', configured = false) {
  const specs = [];
  if (!existsSync(specsDir)) return specs;

  try {
    const features = readdirSync(specsDir);
    for (const feature of features) {
      const featureDir = join(specsDir, feature);
      try {
        if (!statSync(featureDir).isDirectory()) continue;
      } catch { continue; }

      const specFile = join(featureDir, 'spec.md');
      const planFile = join(featureDir, 'plan.md');
      const tasksFile = join(featureDir, 'tasks.md');

      if (existsSync(specFile) || existsSync(planFile) || existsSync(tasksFile)) {
        specs.push({
          name: feature,
          // docguard.spec-roots#FR-004: the feature folder's full path; `display` is what messages name
          // (0.51.0 named every feature `specs/<name>`, so without the key that text is unchanged).
          root: rootRel,
          dir: `${rootRel}/${feature}`,
          display: configured ? `${rootRel}/${feature}` : `specs/${feature}`,
          hasSpec: existsSync(specFile),
          hasPlan: existsSync(planFile),
          hasTasks: existsSync(tasksFile),
          specPath: existsSync(specFile) ? specFile : null,
          planPath: existsSync(planFile) ? planFile : null,
          tasksPath: existsSync(tasksFile) ? tasksFile : null,
        });
      }
    }
  } catch { /* ignore */ }

  return specs;
}

/**
 * Locate the project's Spec Kit constitution, wherever detectSpecKit finds it
 * (`.specify/memory/constitution.md`, then the legacy root file). Callers that
 * walk documents skip dot directories, so without this the constitution is
 * invisible to every claim check.
 *
 * @implements docguard.spec-kit-artifact-coverage#FR-002
 * @returns {{ abs: string, rel: string } | null}
 */
export function findConstitution(projectDir) {
  const found = detectSpecKit(projectDir);
  if (!found.constitution || !found.constitutionPath) return null;
  const rel = relative(resolve(projectDir), found.constitutionPath).replace(/\\/g, '/');
  return { abs: found.constitutionPath, rel };
}

/**
 * Detect if a project uses Spec Kit.
 * Checks both spec-kit v3+ paths (.specify/) and legacy paths.
 *
 * @returns {{ detected, specifyDir, specs[], constitution, constitutionPath, memory, source }}
 */
export function detectSpecKit(projectDir, config = {}) {
  const result = {
    detected: false,
    specifyDir: false,
    specs: [],
    constitution: false,
    constitutionPath: null,
    memory: false,
    source: null,  // 'specify' (v3+) or 'legacy'
  };

  // ── 1. Check for .specify/ directory (v3+ standard) ──
  const specifyDir = resolve(projectDir, '.specify');
  if (existsSync(specifyDir)) {
    result.detected = true;
    result.specifyDir = true;
    result.source = 'specify';


    // Constitution at .specify/memory/constitution.md (v3 standard)
    const v3Constitution = resolve(specifyDir, 'memory', 'constitution.md');
    if (existsSync(v3Constitution)) {
      result.constitution = true;
      result.constitutionPath = v3Constitution;
    }

    // Memory directory at .specify/memory/ (v3 standard)
    const v3Memory = resolve(specifyDir, 'memory');
    if (existsSync(v3Memory)) {
      result.memory = true;
    }
  }

  // ── 2. Spec folders (docguard.spec-roots#FR-004) ──
  // Without specKit.specRoots: `.specify/specs` when it holds a feature, otherwise
  // `specs` (the 0.51.0 rule); with it, every configured root.
  const rootConfig = specRootConfig(config);
  for (const root of specRoots(projectDir, config, 'discovery')) {
    const found = scanSpecsDir(root.abs, root.rel, rootConfig.configured);
    if (found.length > 0) {
      result.detected = true;
      result.source = result.source || 'legacy';
      result.specs.push(...found);
    }
  }

  // Constitution at project root (legacy)
  if (!result.constitution) {
    const rootConstitution = resolve(projectDir, 'constitution.md');
    if (existsSync(rootConstitution)) {
      result.detected = true;
      result.constitution = true;
      result.constitutionPath = rootConstitution;
      result.source = result.source || 'legacy';
    }
  }

  // Memory at project root (legacy)
  if (!result.memory) {
    const rootMemory = resolve(projectDir, 'memory');
    if (existsSync(rootMemory)) {
      result.detected = true;
      result.memory = true;
      result.source = result.source || 'legacy';
    }
  }

  return result;
}

// ──── Quality Validation ────

/**
 * Check if a markdown file contains specific section headings.
 *
 * @param {string} content - File content
 * @param {string[]} sections - Required section heading texts
 * @param {object|null} [labels] `labelContext(config)` (spec 104): a section is also found by a marker or an alias
 * @returns {{ found: string[], missing: string[], unsupported: string[] }} `unsupported`: absent under every form, in a language with no built-in set
 */
function checkSections(content, sections, labels = null) {
  const found = [];
  const missing = [];
  const unsupported = [];

  for (const section of sections) {
    // Match both "## Requirements" and "### Functional Requirements"
    const pattern = new RegExp(`^#{1,4}\\s+.*${section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'im');
    if (pattern.test(content)) {
      found.push(section);
      continue;
    }
    // spec 104 FR-015: the same section written with the marker, an alias of
    // `docs.language` or a `docs.labelAliases` entry (a whole heading, levels 1 to 4).
    const id = idForEnglishLabel(section);
    if (id && headingLabelVia(content, id, labels, { minLevel: 1, maxLevel: 4 })) found.push(section);
    else if (id && labels?.unsupported) unsupported.push(section);
    else missing.push(section);
  }

  return { found, missing, unsupported };
}

/** The message tail of a missing section: the accepted forms under a configured language, nothing for English. */
const formsFor = (section, labels) => acceptedFormsHint(idForEnglishLabel(section), labels);

/**
 * Validate the quality of a spec.md file against spec-kit standards.
 *
 * Checks:
 *   - Has mandatory sections (User Scenarios, Requirements, Success Criteria)
 *   - Has FR-xxx requirement IDs
 *   - Has acceptance scenarios (Given/When/Then)
 *
 * @returns {{ issues: string[], unjudged: string[] }} `unjudged` are section ids a language with no built-in set could not be judged for
 */
function validateSpecQuality(specPath, labels = null) {
  const issues = [];
  const unjudged = [];
  const content = readFileSync(specPath, 'utf-8');

  // Bugfix / lightweight specs document a defect (symptom → root cause → fix),
  // not a feature (User Scenarios / Requirements / Success Criteria with FR/SC
  // IDs). The full feature template doesn't fit them — forcing it produces
  // ceremony, not clarity. Opt in with `<!-- docguard:spec-type bugfix -->`
  // and we validate the bugfix-appropriate shape instead: the spec must still
  // state a Root Cause and a Fix, so it's a narrower check, not a free pass.
  if (/<!--\s*docguard:spec-type\s+(?:bugfix|lightweight|patch)\b/i.test(content)) {
    const { missing, unsupported } = checkSections(content, ['Root Cause', 'Fix'], labels);
    for (const section of missing) {
      issues.push(`Bugfix spec missing "${section}" — a defect spec must state its root cause and fix${formsFor(section, labels)}`);
    }
    unjudged.push(...unsupported.map(idForEnglishLabel));
    return { issues, unjudged };
  }

  // Check mandatory sections
  const { missing, unsupported } = checkSections(content, SPEC_MANDATORY_SECTIONS, labels);
  for (const section of missing) {
    issues.push(`Missing mandatory section: "${section}" (spec-kit spec-template.md)${formsFor(section, labels)}`);
  }
  unjudged.push(...unsupported.map(idForEnglishLabel));

  // Check for FR-xxx or FR-NNN requirement IDs
  const hasFRIds = /\b(FR|REQ|NFR)-\d{2,4}\b/.test(content);
  if (!hasFRIds) {
    issues.push('No requirement IDs found (expected FR-001, REQ-001, etc.)');
  }

  // Check for SC-xxx success criteria IDs
  const hasSCIds = /\bSC-\d{2,4}\b/.test(content);
  if (!hasSCIds) {
    issues.push('No success criteria IDs found (expected SC-001, SC-002, etc.)');
  }

  return { issues, unjudged };
}

/**
 * Validate the quality of a plan.md file.
 * @returns {{ issues: string[], unjudged: string[] }}
 */
function validatePlanQuality(planPath, labels = null) {
  const issues = [];
  const content = readFileSync(planPath, 'utf-8');

  const { missing, unsupported } = checkSections(content, PLAN_MANDATORY_SECTIONS, labels);
  for (const section of missing) {
    issues.push(`Missing mandatory section: "${section}" (spec-kit plan-template.md)${formsFor(section, labels)}`);
  }

  return { issues, unjudged: unsupported.map(idForEnglishLabel) };
}

/**
 * Validate the quality of a tasks.md file.
 * @returns {{ issues: string[], unjudged: string[] }}
 */
function validateTasksQuality(tasksPath, labels = null) {
  const issues = [];
  const unjudged = [];
  const content = readFileSync(tasksPath, 'utf-8');

  // Must have phased breakdown. `Phase 1` is the legacy rule; `Fase 1` (or a
  // `docs.labelAliases.phase` word) joins it under a configured language.
  const hasPhases = TASKS_MANDATORY_PATTERNS.some(p => p.test(content)) || hasPhaseWord(content, labels);
  if (!hasPhases) {
    if (labels?.unsupported) unjudged.push('phase');
    else issues.push(`No phased task breakdown found (expected "Phase 1:", "Phase 2:", etc.)${acceptedFormsHint('phase', labels)}`);
  }

  // Must have task IDs
  const hasTaskIds = /\bT\d{3}\b/.test(content);
  if (!hasTaskIds) {
    issues.push('No task IDs found (expected T001, T002, etc.)');
  }

  return { issues, unjudged };
}

// ──── Phantom-Completion Detection (SPK008/SPK009, v0.30) ────
//
// A `- [x]` in tasks.md is a CLAIM that work landed. An agent (or human) that
// checks a task without landing the artifact corrupts the project's memory:
// every later session trusts the checkbox and skips the work. This check
// verifies the claim deterministically — "lie detection" for tasks.md.
//
// PRECISION-FIRST DESIGN — a false accusation of lying is worse than a miss:
//   • Only tasks that make a FALSIFIABLE artifact claim can be flagged: the
//     task line must name at least one repo-relative path (slashed, or with an
//     explicit trailing `/` for directories). Prose-only tasks ("Review the
//     approach"), bare filenames ("buildspec.yml" may describe the DOMAIN, not
//     a deliverable), and tasks whose only reference is a task ID are counted
//     as unverifiable and never flagged — flagging them is FP soup.
//   • A task is phantom only when EVERY evidence tier comes up empty:
//       a. any named path exists (project root or the feature dir);
//       b. a named basename exists anywhere in the repo (file was moved);
//       c. a backticked code symbol from the task line appears in source;
//       d. sibling plan.md/spec.md name an existing deliverable that the task
//          text also mentions;
//       e. the task ID (T001…) appears in a source/test file annotation;
//       f. the task ID appears in a git commit message (skipped silently when
//          the project is not a git repo or git is unavailable).
//     Evidence false-positives are SAFE (they suppress an accusation), so the
//     tiers are deliberately generous.

const CHECKED_TASK_RE = /^\s*-\s*\[[xX]\]\s*(T\d{3,4})?\s*(.+)$/;
const MAX_PHANTOM_FINDINGS = 10;

/** Code-ish extensions whose content can carry task-ID / symbol evidence. */
// Every programming language and script (specs/107-language-registry), plus the data formats a task delivers.
// Salesforce metadata XML is the deliverable too (docguard.field-report-fixes#FR-008, `isEvidenceFile`).
const EVIDENCE_CODE_EXTS = codeExtensions([...SCRIPT_EXTENSIONS, '.sql', '.yml', '.yaml', '.json', '.toml']);

/** Is this file read for symbol and task-ID evidence? Metadata XML counts; other XML does not. */
function isEvidenceFile(absPath) {
  return EVIDENCE_CODE_EXTS.has(extname(absPath).toLowerCase()) || isSalesforceMetadata(absPath);
}

/**
 * Parse checked tasks (`- [x] T001 …`) out of a tasks.md.
 * Returns [{ id, text, line }] with 1-based line numbers. The task ID is also
 * recovered from a leading bold/decorated form (`**T001**`) when the plain
 * position doesn't match.
 */
export function parseCheckedTasks(content) {
  const tasks = [];
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(CHECKED_TASK_RE);
    if (!m) continue;
    const text = m[2].trim();
    let id = m[1] || null;
    if (!id) {
      const decorated = text.match(/^[*_~[(]*\s*(T\d{3,4})\b/);
      if (decorated) id = decorated[1];
    }
    tasks.push({ id, text, line: i + 1 });
  }
  return tasks;
}

/**
 * Extract path-like tokens from a task line.
 *
 * `claims` — slashed paths (or explicit `dir/` syntax): falsifiable
 *   deliverable claims. Only these can convict.
 * `soft` — bare filenames (`CHANGELOG.md`) and extension-less slashed tokens
 *   (`cli/commands`): positive evidence ONLY, never grounds for flagging —
 *   prose mentions of foreign/domain filenames (and "and/or"-style prose
 *   slashes, which the charset+extension rules reject as claims) must not
 *   convict.
 *
 * Rejected outright (unverifiable or unsafe to resolve): tokens with spaces,
 * globs/placeholders, absolute paths (URL routes like `/api/users` are not
 * repo files), and `..` segments (never resolve outside the project).
 */
export function extractPathTokens(text) {
  const claims = new Set();
  const soft = new Set();
  const consider = (tokRaw) => {
    let tok = tokRaw.trim().replace(/^\.\//, '').replace(/:\d+(?::\d+)?$/, '');
    if (!tok || tok.length > 200 || /\s/.test(tok)) return;
    if (/[*?{}<>|]/.test(tok)) return;
    if (tok.startsWith('/')) return;
    if (/(^|\/)\.\.(\/|$)/.test(tok)) return;
    const isDirSyntax = tok.endsWith('/');
    tok = tok.replace(/\/+$/, '');
    if (!tok || !/^\.?[\w@][\w@./-]*$/.test(tok)) return;
    if (tok.includes('/')) {
      const last = tok.slice(tok.lastIndexOf('/') + 1);
      if (/\.[A-Za-z]\w{0,9}$/.test(last) || isDirSyntax) claims.add(tok);
      else soft.add(tok);
    } else if (/\.[A-Za-z]\w{0,9}$/.test(tok)) {
      soft.add(tok); // bare filename — rejects version numbers like `18.0`
    }
  };
  for (const m of text.matchAll(/`([^`]+)`/g)) consider(m[1]);
  for (const m of text.matchAll(/(?:^|[\s("'[])((?:[\w@.-]+\/)+[\w@.-]+\/?)/g)) consider(m[1]);
  return { claims, soft };
}

/**
 * Backticked identifier-like tokens (`globMatch(relPath, patterns)` → globMatch,
 * `IGNORE_DIRS` → IGNORE_DIRS). Used as an evidence tier: a task that names a
 * function/constant that exists in source was plainly not skipped. Min length 4
 * keeps trivially-common words from being extracted at all (an over-match here
 * only suppresses an accusation, so the filter is intentionally loose).
 */
export function extractSymbolTokens(text) {
  const out = new Set();
  for (const m of text.matchAll(/`([^`]+)`/g)) {
    const tok = m[1].trim();
    const call = tok.match(/^([A-Za-z_$][\w$]*)\s*\(/);
    if (call && call[1].length >= 4) { out.add(call[1]); continue; }
    if (/^[A-Za-z_$][\w$]*$/.test(tok) && tok.length >= 4) out.add(tok);
  }
  return out;
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Does any of the named tokens exist relative to root or the feature dir? */
function anyPathExists(projectDir, featureDir, tokens) {
  for (const tok of tokens) {
    if (existsSync(resolve(projectDir, tok))) return true;
    if (featureDir && existsSync(resolve(featureDir, tok))) return true;
  }
  return false;
}

/**
 * Existing deliverable paths named by the feature's sibling plan.md/spec.md.
 * Returns { paths: Set<string>, basenames: Set<string> } — only tokens that
 * exist on disk count (a plan mentioning a path is design, not evidence;
 * a plan mentioning an EXISTING path ties the deliverable to reality).
 */
function collectSiblingArtifacts(projectDir, spec) {
  const paths = new Set();
  const basenames = new Set();
  const featureDir = spec.tasksPath ? dirname(spec.tasksPath) : null;
  for (const p of [spec.planPath, spec.specPath]) {
    if (!p) continue;
    let content;
    try { content = readFileSync(p, 'utf-8'); } catch { continue; }
    const { claims, soft } = extractPathTokens(content);
    for (const tok of [...claims, ...soft]) {
      if (existsSync(resolve(projectDir, tok)) || (featureDir && existsSync(resolve(featureDir, tok)))) {
        paths.add(tok);
        const base = basename(tok);
        if (base.length >= 5) basenames.add(base); // ≥5 avoids `a.ts`-scale collisions
      }
    }
  }
  return { paths, basenames };
}

/**
 * ONE repo walk that resolves every deferred needle at once: basenames of
 * needed files (any extension, so a moved deliverable still evidences), and
 * task-IDs / code symbols inside code-ish files. Dot-entries are skipped
 * (so specs' own markdown never self-evidences) except .github, whose
 * workflows are legitimate deliverables.
 */
function scanRepoForEvidence(projectDir, needles) {
  const found = { basenames: new Set(), symbols: new Set(), ids: new Set() };
  const symbolRes = new Map();
  for (const sym of needles.symbols) symbolRes.set(sym, new RegExp(`\\b${escapeRe(sym)}\\b`));
  const wantContent = needles.ids.size > 0 || symbolRes.size > 0;
  // docguard.field-report-fixes#FR-008: a file that quotes a checked task (a saved guard report, a script that
  // echoes the task) is not implementation evidence. Plain and JSON-escaped forms are both checked.
  const quotes = [...(needles.texts || [])].filter(t => t.length >= 12).flatMap(t => [t, JSON.stringify(t).slice(1, -1)]);
  const root = resolve(projectDir);
  const noteName = (name) => {
    if (needles.basenames.has(name)) found.basenames.add(name);
    // A metadata file names its deliverable by API name (`Widget__c.object-meta.xml` → `Widget__c`).
    const api = metadataApiName(name);
    if (api && needles.basenames.has(api)) found.basenames.add(api);
  };
  const seenDirs = new Set();
  walkFiles(projectDir, (absPath) => {
    // A directory is a deliverable too (a custom object is `objects/Widget__c/`): note every ancestor once.
    for (let d = dirname(absPath); d.length > root.length && !seenDirs.has(d); d = dirname(d)) {
      seenDirs.add(d);
      const name = basename(d);
      if (name.length >= 5) noteName(name);
    }
    noteName(basename(absPath));
    if (!wantContent) return;
    if (!isEvidenceFile(absPath)) return;
    if (found.ids.size === needles.ids.size && found.symbols.size === symbolRes.size) return;
    const content = readScannable(absPath);
    if (!content) return;
    if (quotes.some(q => content.includes(q))) return;
    if (needles.ids.size > found.ids.size) {
      for (const m of content.matchAll(/\bT\d{3,4}\b/g)) {
        if (needles.ids.has(m[0])) found.ids.add(m[0]);
      }
    }
    for (const [sym, re] of symbolRes) {
      if (!found.symbols.has(sym) && re.test(content)) found.symbols.add(sym);
    }
  }, { keepDot: (entry) => entry === '.github' });
  return found;
}

/**
 * Is the task ID referenced in a commit message? `--grep` narrows in git;
 * the JS word-boundary re-check drops substring hits (T001 vs T0010).
 * `--format=%B` (not --oneline) so a body-only mention still counts.
 * Fails closed to `false` — a missing git binary or empty history just
 * means this tier contributes no evidence.
 */
function taskIdInGitLog(projectDir, id) {
  // docguard.verdict-contract#FR-004: a failed log is a recorded gap, and
  // guard withholds SPK008 (an absence claim) while any gap stands.
  const r = runGit(projectDir, ['log', `--grep=${id}`, '--format=%B'], {
    operation: 'git log --grep (task evidence)', answers: [0], maxBuffer: 8 * 1024 * 1024,
  });
  if (r.status !== 0 || r.error) return false;
  return new RegExp(`\\b${id}(?!\\d)`).test(r.stdout);
}

/**
 * Run phantom-completion detection across all detected features.
 *
 * Two passes: cheap per-task tiers first (named paths on disk, sibling
 * artifacts); tasks still unevidenced go into ONE batched repo scan
 * (basenames + symbols + task-ID annotations), then a per-ID git-log lookup
 * (cached; skipped silently when not a git repo).
 *
 * @returns {Array<{spec, relPath, checkedCount, unverifiableCount,
 *                  phantoms: Array<{id, text, line, tiers: string[]}>}>}
 */
export function detectPhantomCompletions(projectDir, specs) {
  const results = [];
  const pending = [];
  const siblingCache = new Map();

  for (const spec of specs) {
    if (!spec.hasTasks || !spec.tasksPath) continue;
    let content;
    try { content = readFileSync(spec.tasksPath, 'utf-8'); } catch { continue; } // SPK006 covers unreadable
    const tasks = parseCheckedTasks(content);
    const entry = {
      spec,
      relPath: relative(projectDir, spec.tasksPath),
      checkedCount: tasks.length,
      unverifiableCount: 0,
      phantoms: [],
    };
    results.push(entry);
    if (tasks.length === 0) continue;

    const featureDir = dirname(spec.tasksPath);
    for (const task of tasks) {
      const { claims, soft } = extractPathTokens(task.text);
      if (claims.size === 0) { entry.unverifiableCount++; continue; } // no falsifiable claim
      // Tier a: any named path exists (claims convict; soft tokens only evidence)
      if (anyPathExists(projectDir, featureDir, claims) || anyPathExists(projectDir, featureDir, soft)) continue;
      // Tier d: sibling plan/spec name an existing deliverable this task mentions
      if (!siblingCache.has(featureDir)) siblingCache.set(featureDir, collectSiblingArtifacts(projectDir, spec));
      const sibling = siblingCache.get(featureDir);
      const hasSiblingDocs = Boolean(spec.planPath || spec.specPath);
      let rescued = false;
      for (const p of sibling.paths) { if (task.text.includes(p)) { rescued = true; break; } }
      if (!rescued) for (const b of sibling.basenames) { if (task.text.includes(b)) { rescued = true; break; } }
      if (rescued) continue;
      // Defer tiers b/c/e/f to the batched repo scan + git lookup
      pending.push({
        entry, task, hasSiblingDocs,
        basenames: new Set([...claims].map((t) => basename(t)).concat([...soft].filter((t) => !t.includes('/')))),
        symbols: extractSymbolTokens(task.text),
      });
    }
  }

  if (pending.length > 0) {
    const needles = { basenames: new Set(), symbols: new Set(), ids: new Set(), texts: new Set() };
    for (const p of pending) {
      needles.texts.add(p.task.text);
      for (const b of p.basenames) needles.basenames.add(b);
      for (const s of p.symbols) needles.symbols.add(s);
      if (p.task.id) needles.ids.add(p.task.id);
    }
    const found = scanRepoForEvidence(projectDir, needles);
    let repo = null; // lazy: only shell out when an ID actually needs the git tier
    const gitCache = new Map();
    for (const p of pending) {
      if ([...p.basenames].some((b) => found.basenames.has(b))) continue; // tier b: moved file
      if ([...p.symbols].some((s) => found.symbols.has(s))) continue;     // tier c: symbol landed
      if (p.task.id && found.ids.has(p.task.id)) continue;                // tier e: source annotation
      let gitTierRan = false;
      if (p.task.id) {
        if (repo === null) repo = isGitRepo(projectDir);
        if (repo) {
          gitTierRan = true;
          if (!gitCache.has(p.task.id)) gitCache.set(p.task.id, taskIdInGitLog(projectDir, p.task.id));
          if (gitCache.get(p.task.id)) continue;                          // tier f: commit trail
        }
      }
      const tiers = ['named paths', 'repo file names'];
      if (p.hasSiblingDocs) tiers.push('plan/spec artifacts');
      if (p.symbols.size > 0) tiers.push('code symbols');
      if (p.task.id) tiers.push('task-ID in source');
      if (gitTierRan) tiers.push('git log');
      p.entry.phantoms.push({ id: p.task.id, text: p.task.text, line: p.task.line, tiers });
    }
  }

  return results;
}

// ──── CDD Mapping ────

const SPECKIT_CDD_MAP = {
  'spec.md': { cddDoc: 'REQUIREMENTS.md', section: 'Requirements', type: 'requirement' },
  'plan.md': { cddDoc: 'ARCHITECTURE.md', section: 'Design Decisions', type: 'design' },
  'tasks.md': { cddDoc: 'ROADMAP.md', section: 'Task Backlog', type: 'roadmap' },
};

// ──── Generate from Spec Kit ────

/**
 * Generate CDD canonical docs from Spec Kit artifacts.
 * Used by `docguard generate --from-speckit`.
 */
export function generateFromSpecKit(projectDir, config, flags) {
  const results = { generated: [], skipped: [], errors: [] };

  const speckit = detectSpecKit(projectDir, config);
  if (!speckit.detected) {
    results.errors.push('No Spec Kit artifacts detected. Run `specify init` to initialize, or install via: uv tool install specify-cli --from git+https://github.com/github/spec-kit.git');
    return results;
  }

  // ── Generate REQUIREMENTS.md from spec.md files ──
  if (speckit.specs.some(s => s.hasSpec)) {
    const reqPath = resolve(projectDir, 'REQUIREMENTS.md');
    if (existsSync(reqPath) && !flags.force) {
      results.skipped.push('REQUIREMENTS.md already exists (use --force to overwrite)');
    } else {
      const lines = [
        '# Requirements',
        '',
        '> Auto-generated from Spec Kit spec.md files by DocGuard',
        '',
      ];

      for (const spec of speckit.specs) {
        if (!spec.hasSpec) continue;
        const content = readFileSync(spec.specPath, 'utf-8');

        lines.push(`## ${spec.name}`);
        lines.push('');
        lines.push(content.trim());
        lines.push('');
        lines.push('---');
        lines.push('');
      }

      lines.push(`<!-- Generated by DocGuard from Spec Kit artifacts on ${new Date().toISOString().split('T')[0]} -->`);

      safeWrite(reqPath, lines.join('\n'));
      results.generated.push('REQUIREMENTS.md');
    }
  }

  // ── Map constitution.md to AGENTS.md context ──
  if (speckit.constitution) {
    const agentsPath = resolve(projectDir, 'AGENTS.md');

    if (existsSync(agentsPath)) {
      const agentsContent = readFileSync(agentsPath, 'utf-8');
      if (!agentsContent.includes('constitution.md') && !agentsContent.includes('Constitution')) {
        results.skipped.push('AGENTS.md exists but does not reference constitution.md — consider adding a reference');
      } else {
        results.skipped.push('AGENTS.md already references constitution.md');
      }
    }
  }

  // ── Map memory/ to DRIFT-LOG.md ──
  if (speckit.memory) {
    results.skipped.push('memory/ directory detected — maps conceptually to DRIFT-LOG.md');
  }

  return results;
}

// ──── Guard Validator ────

/**
 * Validate Spec Kit integration quality.
 *
 * When spec-kit is NOT detected:
 *   - Shows 1 informational warning suggesting spec-kit
 *
 * When spec-kit IS detected:
 *   - Validates spec.md quality (mandatory sections, FR-IDs, SC-IDs)
 *   - Validates plan.md quality (mandatory sections)
 *   - Validates tasks.md quality (phased breakdown, T-IDs)
 *   - Checks constitution → AGENTS.md mapping
 *
 * @returns {{ errors: string[], warnings: string[], passed: number, total: number }}
 *
 * v0.29: migrated to structured findings (SPK001–SPK007). Messages are
 * byte-identical to the legacy strings — resultFromFindings derives the
 * errors/warnings arrays from the same findings, so counts, exit codes, and
 * existing tests are unaffected; guard just renders richer output.
 *
 * v0.30: adds phantom-completion detection (SPK008, elision SPK009) — tasks
 * marked [x] whose named deliverables don't exist and have no other
 * implementation evidence (see the Phantom-Completion Detection section
 * above for the tier design). Opt out per-project with
 * `"specKit": { "phantomCheck": false }` in .docguard.json.
 */
/**
 * Whether Spec-Kit's kind of check belongs to the project. It always does: the
 * validator answers, for every project, whether it carries Spec Kit artifacts
 * (SPK001 when it does not), and checks their structure and quality when it
 * does, so it examines something in every run.
 * @implements docguard.strict-by-default#FR-006
 */
export function specKitApplies() {
  return { applies: true, evidence: 'every project is checked for Spec Kit artifacts, and its specs, plans and tasks are checked when it has them' };
}

function specKitContract(performed, found) {
  return contractFields({
    performed, found, ran: `checked ${performed} Spec Kit artifact(s)`,
    decide: specKitApplies,
    empty: () => ({ emptyCause: 'needs-content', note: 'Spec-Kit checked no artifact, although it reports an absent Spec Kit as a finding.', howToConfigure: 'Run `specify init` to create the .specify/ directory and the specs/ layout that Spec-Kit checks.' }),
  });
}

export function validateSpecKitIntegration(projectDir, config) {
  const findings = [];
  let passed = 0;
  let total = 0;
  let untouchedUnavailable = null;
  // spec 104: the label context of `docs.language`; a section a language with no
  // built-in set cannot be judged for is listed, not reported (FR-011).
  const labels = labelContext(config);
  const notSupported = [];

  const speckit = detectSpecKit(projectDir, config);

  // SPK017 and SPK018 (docguard.spec-roots#FR-007): an invalid specKit.specRoots or newSpecRoot falls back to the
  // default rule, so it is reported rather than ignored; a pattern that matches no folder is a likely typo.
  const rootConfig = specRootConfig(config);
  if (config?.specKit?.specRoots !== undefined || config?.specKit?.newSpecRoot !== undefined) {
    total++;
    const before = findings.length;
    for (const problem of rootConfig.problems) {
      findings.push(mkFinding({
        code: 'SPK017', validator: 'specKit', severity: 'warn', confidence: 'high', disposition: 'act',
        message: `${problem}; Spec-Kit, the registry, traceability and the spec-first gate use the default spec roots until it is fixed`,
        location: '.docguard.json',
        suggestion: { kind: 'fix', text: 'Fix the key in .docguard.json, or remove it to use the default roots (specs and .specify/specs).' },
      }));
    }
    for (const pattern of unmatchedSpecRootPatterns(projectDir, config)) {
      findings.push(mkFinding({
        code: 'SPK018', validator: 'specKit', severity: 'warn', confidence: 'high', disposition: 'act',
        message: `specKit.specRoots pattern ${JSON.stringify(pattern)} matches no folder`,
        location: '.docguard.json',
        suggestion: { kind: 'fix', text: 'Correct the pattern (paths are relative to the project root; * stands for one folder name) or remove it.' },
      }));
    }
    for (const pattern of truncatedSpecRootPatterns(projectDir, config)) {
      findings.push(mkFinding({
        code: 'SPK017', validator: 'specKit', severity: 'warn', confidence: 'high', disposition: 'act',
        message: `specKit.specRoots pattern ${JSON.stringify(pattern)} matched more than ${MAX_ROOTS} folders; only the first ${MAX_ROOTS} in sorted order are read, so specs in the rest are not checked`,
        location: '.docguard.json',
        suggestion: { kind: 'fix', text: 'Narrow the pattern (name more of the path instead of *), or split the repository into fewer spec roots.' },
      }));
    }
    const newRoot = newSpecRoot(projectDir, config);
    if (newRoot.problem && !rootConfig.problems.length) {
      findings.push(mkFinding({
        code: 'SPK017', validator: 'specKit', severity: 'warn', confidence: 'high', disposition: 'act',
        message: `${newRoot.problem}; \`generate --spec\` refuses to write until it is`,
        location: '.docguard.json',
        suggestion: { kind: 'fix', text: 'Set specKit.newSpecRoot to one of the folders specKit.specRoots matches.' },
      }));
    }
    if (findings.length === before) passed++;
  }

  // If no Spec Kit detected, suggest it
  if (!speckit.detected) {
    total++;
    findings.push(mkFinding({
      code: 'SPK001',
      validator: 'specKit',
      severity: 'warn',
      message: 'No Spec Kit artifacts detected. Consider `specify init` for spec-driven development (github.com/github/spec-kit)',
      location: null,
      suggestion: { kind: 'review', text: 'Adopt spec-driven development by initializing Spec Kit', command: 'specify init' },
    }));
    return { ...resultFromFindings(findings, { passed, total }), ...specKitContract(total, true) };
  }

  // ── Check 1: .specify/ directory exists ──
  total++;
  if (speckit.specifyDir) {
    passed++;
  } else {
    findings.push(mkFinding({
      code: 'SPK002',
      validator: 'specKit',
      severity: 'warn',
      message: 'Spec Kit artifacts found but .specify/ directory missing. Run `specify init` to create standard structure',
      location: '.specify',
      suggestion: { kind: 'fix', text: 'Create the standard Spec Kit structure', command: 'specify init' },
    }));
  }

  // ── Check 2: Validate each spec's quality ──
  for (const spec of speckit.specs) {
    // 2a: spec.md quality
    if (spec.hasSpec && spec.specPath) {
      total++;
      const loc = relative(projectDir, spec.specPath);
      try {
        const { issues, unjudged } = validateSpecQuality(spec.specPath, labels);
        if (unjudged.length) notSupported.push(unsupportedEntry(relative(projectDir, spec.specPath).replace(/\\/g, '/'), unjudged, labels));
        if (issues.length === 0) {
          passed++;
        } else {
          for (const issue of issues) {
            findings.push(mkFinding({
              code: 'SPK003',
              validator: 'specKit',
              severity: 'warn',
              message: `${spec.display}/spec.md: ${issue}`,
              location: loc,
              suggestion: { kind: 'fix', text: 'Bring the spec up to the spec-kit spec-template.md shape (sections, FR-/SC- IDs)' },
            }));
          }
        }
      } catch {
        findings.push(mkFinding({
          code: 'SPK006',
          validator: 'specKit',
          severity: 'warn',
          message: `${spec.display}/spec.md: Could not read file`,
          location: loc,
          suggestion: { kind: 'review', text: 'Check the file exists and is readable (permissions/encoding)' },
        }));
      }
    }

    // 2b: plan.md quality
    if (spec.hasPlan && spec.planPath) {
      total++;
      const loc = relative(projectDir, spec.planPath);
      try {
        const { issues, unjudged } = validatePlanQuality(spec.planPath, labels);
        if (unjudged.length) notSupported.push(unsupportedEntry(relative(projectDir, spec.planPath).replace(/\\/g, '/'), unjudged, labels));
        if (issues.length === 0) {
          passed++;
        } else {
          for (const issue of issues) {
            findings.push(mkFinding({
              code: 'SPK004',
              validator: 'specKit',
              severity: 'warn',
              message: `${spec.display}/plan.md: ${issue}`,
              location: loc,
              suggestion: { kind: 'fix', text: 'Add the missing section per spec-kit plan-template.md' },
            }));
          }
        }
      } catch {
        findings.push(mkFinding({
          code: 'SPK006',
          validator: 'specKit',
          severity: 'warn',
          message: `${spec.display}/plan.md: Could not read file`,
          location: loc,
          suggestion: { kind: 'review', text: 'Check the file exists and is readable (permissions/encoding)' },
        }));
      }
    }

    // 2c: tasks.md quality
    if (spec.hasTasks && spec.tasksPath) {
      total++;
      const loc = relative(projectDir, spec.tasksPath);
      try {
        const { issues, unjudged } = validateTasksQuality(spec.tasksPath, labels);
        if (unjudged.length) notSupported.push(unsupportedEntry(relative(projectDir, spec.tasksPath).replace(/\\/g, '/'), unjudged, labels));
        if (issues.length === 0) {
          passed++;
        } else {
          for (const issue of issues) {
            findings.push(mkFinding({
              code: 'SPK005',
              validator: 'specKit',
              severity: 'warn',
              message: `${spec.display}/tasks.md: ${issue}`,
              location: loc,
              suggestion: { kind: 'fix', text: 'Add a phased breakdown with T-IDs per spec-kit tasks-template.md' },
            }));
          }
        }
      } catch {
        findings.push(mkFinding({
          code: 'SPK006',
          validator: 'specKit',
          severity: 'warn',
          message: `${spec.display}/tasks.md: Could not read file`,
          location: loc,
          suggestion: { kind: 'review', text: 'Check the file exists and is readable (permissions/encoding)' },
        }));
      }
    }
  }

  // ── Check 2d: Phantom completions — tasks checked [x] with no implementation evidence ──
  // Opt out with `"specKit": { "phantomCheck": false }` in .docguard.json.
  // Each tasks.md with at least one checked task counts as one check.
  if (config?.specKit?.phantomCheck !== false) {
    const phantomResults = detectPhantomCompletions(projectDir, speckit.specs);
    const flagged = [];
    for (const r of phantomResults) {
      if (r.checkedCount === 0) continue;
      total++;
      if (r.phantoms.length === 0) { passed++; continue; }
      for (const ph of r.phantoms) flagged.push({ r, ph });
    }
    for (const { r, ph } of flagged.slice(0, MAX_PHANTOM_FINDINGS)) {
      const text = ph.text.length > 80 ? ph.text.slice(0, 77) + '...' : ph.text;
      const label = ph.id ? `${ph.id} marked [x]` : 'task marked [x]';
      findings.push(mkFinding({
        code: 'SPK008',
        validator: 'specKit',
        severity: 'warn',
        confidence: 'low',
        message: `${r.spec.display}/tasks.md: ${label} with no implementation evidence — "${text}" (checked: ${ph.tiers.join(', ')})`,
        location: `${r.relPath}:${ph.line}`,
        suggestion: { kind: 'review', text: 'Uncheck the task or land the implementation it claims — a checked task with no artifact is memory corruption for agents' },
      }));
    }
    // ── Check 2e: Untouched claims — checked tasks naming existing files the
    // feature never changed. Complements 2d: that one asks whether the artifact
    // exists, this one asks whether the work happened.
    // docguard.unreadable-git-metadata#FR-003: the untouched-task check reads
    // git history; with unreadable metadata it is silent, so the validator
    // must say it only partly ran.
    const gitState = config?.specKit?.untouchedClaimCheck !== false ? gitMetadataStatus(projectDir) : null;
    if (gitState?.status === 'unreadable') {
      untouchedUnavailable = unreadableGitApplicability(gitState).reason.replace('history-based checks did not run', 'the untouched-task check (SPK010) did not run');
    }
    if (config?.specKit?.untouchedClaimCheck !== false) {
      const untouchedResults = detectUntouchedClaims(projectDir, speckit.specs);
      const claims = [];
      for (const r of untouchedResults) {
        if (r.checkedCount === 0) continue;
        total++;
        if (r.untouched.length === 0) { passed++; continue; }
        for (const u of r.untouched) claims.push({ r, u });
      }
      for (const { r, u } of claims.slice(0, MAX_UNTOUCHED_FINDINGS)) {
        const text = u.text.length > 70 ? u.text.slice(0, 67) + '...' : u.text;
        const label = u.id ? `${u.id} marked [x]` : 'task marked [x]';
        const paths = u.paths.length > 3 ? `${u.paths.slice(0, 3).join(', ')} (+${u.paths.length - 3} more)` : u.paths.join(', ');
        findings.push(mkFinding({
          code: 'SPK010',
          validator: 'specKit',
          severity: 'warn',
          // The git history is exact; what it means for the task is the
          // reader's call. (calibrated-finding-channels#FR-021)
          confidence: 'high',
          disposition: 'escalate',
          message: `${r.spec.display}/tasks.md: ${label} names ${u.paths.length === 1 ? 'a file' : 'files'} this feature never changed — ${paths} — "${text}"`,
          location: `${r.relPath}:${u.line}`,
          suggestion: { kind: 'review', text: 'Do the work, correct the task text if it landed elsewhere, or uncheck the task — an existing file is not evidence that this task touched it' },
        }));
      }
      if (claims.length > MAX_UNTOUCHED_FINDINGS) {
        findings.push(mkFinding({
          code: 'SPK011',
          validator: 'specKit',
          severity: 'warn',
          confidence: 'high',
          disposition: 'escalate',
          message: `...and ${claims.length - MAX_UNTOUCHED_FINDINGS} more checked tasks naming files this feature never changed`,
          location: null,
          suggestion: { kind: 'review', text: 'Resolve the tasks above and re-run guard to surface the rest — or set specKit.untouchedClaimCheck=false in .docguard.json to disable' },
        }));
      }
    }

    if (flagged.length > MAX_PHANTOM_FINDINGS) {
      findings.push(mkFinding({
        code: 'SPK009',
        validator: 'specKit',
        severity: 'warn',
        message: `...and ${flagged.length - MAX_PHANTOM_FINDINGS} more checked tasks with no implementation evidence`,
        location: null,
        suggestion: { kind: 'review', text: 'Fix or uncheck the tasks above and re-run guard to surface the rest — or set specKit.phantomCheck=false in .docguard.json to disable' },
      }));
    }
  }

  // ── Check 3: Constitution → AGENTS.md mapping ──
  if (speckit.constitution) {
    total++;
    const agentsPath = resolve(projectDir, 'AGENTS.md');
    if (existsSync(agentsPath)) {
      passed++;
    } else {
      findings.push(mkFinding({
        code: 'SPK007',
        validator: 'specKit',
        severity: 'warn',
        message: 'constitution.md exists but no AGENTS.md found. Create one for AI agent rules',
        location: 'AGENTS.md',
        suggestion: { kind: 'fix', text: 'Create an AGENTS.md that references the constitution', command: 'docguard init' },
      }));
    }
  }

  // ── Check: the spec → plan → tasks chain is connected (docguard.upstream-coverage) ──
  // Advisory by default (defaultLevel 'info', spec 083): no exit code changes
  // until a project promotes these codes.
  const CHAIN_CAP = 10;
  const caps = { SPK013: 0, SPK014: 0 };
  const elided = { SPK013: 0, SPK014: 0 };
  for (const spec of speckit.specs) {
    if (!spec.hasSpec || !spec.hasTasks || !spec.specPath || !spec.tasksPath) continue;
    let specText, tasksText, planText = null;
    try {
      specText = readFileSync(spec.specPath, 'utf-8');
      tasksText = readFileSync(spec.tasksPath, 'utf-8');
      if (spec.hasPlan && spec.planPath) planText = readFileSync(spec.planPath, 'utf-8');
    } catch { continue; }
    if (isTerminalStatus(parseLifecycleStatus(specText, labels), labels)) continue;
    const chain = chainCoverage({ spec: specText, plan: planText, tasks: tasksText });
    const specRel = relative(projectDir, spec.specPath).replace(/\\/g, '/');
    const dirRel = specRel.replace(/\/spec\.md$/, '');
    total++;
    const before = findings.length;
    const capped = (code, make) => { if (caps[code] >= CHAIN_CAP) { elided[code]++; return; } caps[code]++; findings.push(mkFinding(make())); };
    for (const { id, line } of chain.uncovered) {
      capped('SPK013', () => ({
        code: 'SPK013', validator: 'specKit', severity: 'warn', confidence: 'high', disposition: 'escalate',
        message: `${specRel}:${line} — ${id} is defined but neither tasks.md nor plan.md cites it`,
        location: `${specRel}:${line}`,
        suggestion: { kind: 'review', text: `Add a task (or a plan decision) that names ${id}, or remove the requirement if it is no longer intended` },
      }));
    }
    for (const { id, line, file } of chain.dangling) {
      capped('SPK014', () => ({
        code: 'SPK014', validator: 'specKit', severity: 'warn', confidence: 'high', disposition: 'act',
        message: `${dirRel}/${file}:${line} — cites ${id}, which spec.md does not define`,
        location: `${dirRel}/${file}:${line}`,
        suggestion: { kind: 'fix', text: `Point the reference at the requirement it means (renumbered?), or qualify it with the other spec's ID if it belongs there` },
      }));
    }
    for (const file of chain.floating) {
      findings.push(mkFinding({
        code: 'SPK015', validator: 'specKit', severity: 'warn', confidence: 'high', disposition: 'escalate',
        message: `${dirRel}/${file} names neither its upstream (${file === 'plan.md' ? 'spec.md' : 'plan.md or spec.md'}) nor any requirement ID the spec defines`,
        location: `${dirRel}/${file}`,
        suggestion: { kind: 'review', text: `Link the artifact it was made from, or cite the requirement IDs it addresses` },
      }));
    }
    for (const n of chain.storiesUncovered) {
      findings.push(mkFinding({
        code: 'SPK016', validator: 'specKit', severity: 'warn', confidence: 'high', disposition: 'escalate',
        message: `${specRel} — User Story ${n} has no task labeled [US${n}] in tasks.md`,
        location: specRel,
        suggestion: { kind: 'review', text: `Plan tasks for User Story ${n} and label them [US${n}], or drop the story from the spec` },
      }));
    }
    if (findings.length === before) passed++;
  }
  for (const code of ['SPK013', 'SPK014']) {
    if (elided[code] > 0) findings.push(mkFinding({
      code, validator: 'specKit', severity: 'warn', confidence: 'high', disposition: 'escalate',
      message: `${elided[code]} more ${code} finding(s) elided after the first ${CHAIN_CAP}`,
      location: 'specs',
      suggestion: { kind: 'review', text: 'Run `docguard guard --format json` and filter by code to list them all' },
    }));
  }

  // ── Check: spec numbers are unique (docguard.agent-instruction-budget#FR-005) ──
  // Parallel agents each pick "the next number" from their own checkout.
  const collisions = detectSpecNumberCollisions(projectDir, config);
  if (speckit.specs.length > 0) {
    total++;
    if (collisions.length === 0) passed++;
  }
  for (const { number, dirs, paths } of collisions) {
    findings.push(mkFinding({
      code: 'SPK012',
      validator: 'specKit',
      severity: 'warn',
      confidence: 'high',
      disposition: 'act',
      message: `Spec number ${number} is used by ${dirs.length} feature directories: ${paths.join(', ')} — "spec ${number}" is now ambiguous`,
      location: paths[1],
      suggestion: { kind: 'fix', text: `Renumber the later feature to the next free number (git mv ${paths[1]} …) and update references to it` },
    }));
  }

  const result = { ...resultFromFindings(findings, { passed, total }), ...specKitContract(total, findings.length > 0) };
  // spec 104: a spec, plan or tasks file whose sections the language cannot be judged for is listed with the
  // cause `language-not-supported`; the partial applicability stays for the untouched-history gap only.
  return {
    ...result,
    ...(notSupported.length ? { unexaminedDocuments: notSupported } : {}),
    ...(untouchedUnavailable ? { applicability: { status: 'partial', reason: untouchedUnavailable } } : {}),
  };
}

/**
 * Top-level feature directories that share a sequential numeric prefix.
 * Timestamp-prefixed directories (YYYYMMDD-HHMMSS-…) never collide by number.
 *
 * @implements docguard.agent-instruction-budget#FR-005
 * @returns {{ number: string, dirs: string[] }[]}
 */
export function detectSpecNumberCollisions(projectDir, config = {}) {
  // docguard.spec-roots#FR-005: numbering restarts in every root, so numbers are compared within one root.
  const collisions = [];
  for (const root of specRoots(projectDir, config, 'legacy')) {
    if (!existsSync(root.abs)) continue;
    const byNumber = new Map();
    let entries = [];
    try { entries = readdirSync(root.abs, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const m = entry.name.match(/^(\d{1,4})-(?!\d{6}-)/);
      if (!m || /^\d{8}-\d{6}-/.test(entry.name)) continue;
      const key = String(Number(m[1]));
      if (!byNumber.has(key)) byNumber.set(key, []);
      byNumber.get(key).push(entry.name);
    }
    for (const [, dirs] of byNumber) {
      if (dirs.length < 2) continue;
      dirs.sort();
      collisions.push({ number: dirs[0].split('-')[0], dirs, paths: dirs.map(d => `${root.rel}/${d}`) });
    }
  }
  return collisions.sort((a, b) => Number(a.number) - Number(b.number) || a.paths[0].localeCompare(b.paths[0]));
}

// ──── Untouched-Claim Detection (SPK010/SPK011) ────
//
// The phantom check (SPK008) asks whether a checked task's named deliverable
// EXISTS. That leaves a hole big enough to walk a whole feature through: a task
// that names files which already existed passes tier (a) immediately, whether
// or not the work touched them.
//
// This is not hypothetical. In this repository, T007 of the calibrated-finding-
// channels feature listed six contract documents including a SKILL.md, was
// marked [x], and the branch changed five of them. Every named path existed, so
// SPK008 was satisfied, and the untouched file shipped a skill that told agents
// to auto-fix findings a human was supposed to judge. The checkbox was the only
// record, and it was wrong.
//
// So: for a checked task naming a path that EXISTS, ask a different question —
// did this feature's own history ever touch it? The feature's history is the
// set of commits that touched its spec directory, plus the working tree.
//
// PRECISION-FIRST, same discipline as SPK008:
//   • Only `claims` paths (slashed, with an extension or explicit `dir/`)
//     convict; bare filenames and prose slashes never do.
//   • A path that does NOT exist is SPK008's business, never this check's.
//   • Silent when git is unavailable, when the spec directory has no commits
//     yet (nothing to compare against), or when the task names no claim.
//   • The git fact is exact, so these are reported `confidence: 'high'` — and
//     `disposition: 'escalate'`, because "this file was never touched" does
//     NOT establish that the task is falsely checked. A task may legitimately
//     name a file as context, or the work may have landed under a different
//     path. The reader decides; DocGuard only reports what git knows.

const MAX_UNTOUCHED_FINDINGS = 10;

/**
 * Every repo-relative path changed since this feature began, plus everything
 * currently modified in the working tree.
 *
 * "Since this feature began" is the commit that first ADDED the spec
 * directory, through HEAD. An earlier draft scoped this to commits that
 * touched the spec directory itself, which was wrong in the ordinary case: a
 * feature commits its spec once and then lands five phases of code without
 * editing tasks.md again, so nearly every real deliverable looked untouched.
 * The window has to be the feature's whole life, not the moments it happened
 * to edit its own task list.
 *
 * A wide window costs recall and buys precision, which is the correct trade
 * for a check that accuses a task of lying: unrelated work inside the window
 * can only ever SUPPRESS a finding.
 *
 * Returns null when the answer is unknowable (no git, spec never committed)
 * so the caller can stay silent rather than guess.
 */
export function featureTouchedPaths(projectDir, specDirRel, history = createFeatureHistory(projectDir, { specDirs: [specDirRel] })) {
  return history.touchedPaths(specDirRel);
}

/**
 * The repository's history, read once, answering `featureTouchedPaths` for
 * every feature of one scan.
 *
 * The per-feature questions were three git processes each (the commit that
 * added the spec directory, the files changed since, the working tree) and the
 * second walked history from HEAD to that commit, so a scan cost
 * features x history: 94 features on 585 commits spent ~13 s of one 22 s guard
 * run, and the budget job (14 guard runs) hit its 6-minute bound. The answers
 * do not depend on the feature except through the introducing commit, so the
 * additions are read once for all the spec directories (a pathspec, as the
 * per-feature question had), the changed files once from the OLDEST
 * introducing commit's window, and each feature's window is computed in memory:
 * the commits reachable from HEAD that are not ancestors-or-self of
 * `<introducing commit>^` (git's `first^..HEAD`, first parent only). A
 * commit with no parent (a root, or a shallow-clone boundary) has no `^`, so
 * its window is all of HEAD, as before.
 *
 * The read is bounded by what the specs need, not by the repository: history
 * older than every introducing commit is never listed, so a large repository
 * whose specs are recent costs what the specs' own lifetime costs. The shared
 * window is `HEAD` minus the common ancestors of the introducing commits'
 * parents (their merge bases), which contains every feature's window.
 *
 * Scope one history to one scan: it reads the repository when first asked and
 * never again, so a caller that changes the repository builds a new one.
 * `commitsRead()` is the number of commits listed, for tests.
 */
export function createFeatureHistory(projectDir, { specDirs = null } = {}) {
  let loaded = null;
  const MAX_LOG = 64 * 1024 * 1024;
  const run = (args) => {
    try {
      return execFileSync('git', args, { cwd: projectDir, encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: MAX_LOG });
    } catch { return null; }
  };
  const literal = dir => `:(literal)${dir.replace(/\/+$/, '')}`;
  // `git log --format=%x00<fields> --name-only` → [{ id, parents, files }], newest first.
  const parseLog = (text, withParents) => {
    const commits = [];
    for (const block of text.split('\0').slice(1)) {
      const lines = block.split('\n');
      const [id, ...parents] = lines[0].trim().split(' ');
      commits.push({ id, parents: withParents ? parents.filter(Boolean) : [], files: lines.slice(1).map(l => l.trim()).filter(Boolean) });
    }
    return commits;
  };
  const addedUnder = (added, dir) => {
    const prefix = `${dir.replace(/\/+$/, '')}/`;
    let first = null;
    for (const commit of added) if (commit.files.some(f => f.startsWith(prefix))) first = commit; // last = oldest
    return first;
  };
  const load = () => {
    if (loaded) return loaded;
    loaded = { repo: isGitRepo(projectDir), added: [], commits: [], byId: new Map(), working: new Set(), readable: false, read: 0 };
    if (!loaded.repo) return loaded;
    // --relative: paths as the project directory names them (it may sit below the repository root);
    // --no-renames: a directory moved in is an addition, as under a pathspec.
    const pathspec = specDirs && specDirs.length ? ['--', ...specDirs.map(literal)] : [];
    const adds = run(['log', '--format=%x00%H', '--diff-filter=A', '--name-only', '--no-renames', '--relative', ...pathspec]);
    if (adds === null) return loaded;
    loaded.added = parseLog(adds, false);

    // The window every feature's own window lies inside.
    const firsts = (specDirs || []).map(dir => addedUnder(loaded.added, dir)).filter(Boolean);
    let range = ['HEAD'];
    if (specDirs && firsts.length) {
      const ids = [...new Set(firsts.map(c => c.id))];
      // One process for every introducing commit's parent (it was one per commit: 76 of the ~210 git processes of
      // a `specs complete` run on this repository). A commit with no parent, or any failure, fails the whole call,
      // which is the same fallback as one missing parent: the window is all of HEAD.
      const resolved = run(['rev-parse', '--quiet', ...ids.map(id => `${id}^`)]);
      const parents = resolved === null ? [null] : resolved.split('\n').map(line => line.trim()).filter(Boolean);
      if (resolved !== null && parents.length === ids.length && parents.every(p => /^[0-9a-f]{40,64}$/.test(p))) {
        const heads = [...new Set(parents)];
        const common = heads.length === 1 ? heads : (run(['merge-base', '--octopus', '--all', ...heads]) || '').split('\n').map(l => l.trim()).filter(Boolean);
        if (common.length) range = ['HEAD', ...common.map(c => `^${c}`)];
      }
    } else if (specDirs) {
      range = []; // no spec was ever committed: no window is asked for
    }
    const all = range.length ? run(['log', '--format=%x00%H %P', '--name-only', ...range]) : '';
    // Without the history the window is unknowable: stay silent, never read an empty window as "untouched".
    if (all === null) return loaded;
    loaded.readable = true;
    loaded.commits = parseLog(all, true);
    loaded.read = loaded.commits.length;
    loaded.byId = new Map(loaded.commits.map(c => [c.id, c]));
    // Uncommitted work counts as touched: a task can be genuinely complete in
    // the working tree before its commit lands.
    for (const args of [['diff', '--name-only', 'HEAD'], ['ls-files', '--others', '--exclude-standard']]) {
      for (const line of (run(args) || '').split('\n')) {
        const p = line.trim();
        if (p) loaded.working.add(p);
      }
    }
    return loaded;
  };
  const ancestorsOrSelf = (byId, start) => {
    const seen = new Set();
    const stack = [start];
    while (stack.length) {
      const id = stack.pop();
      if (seen.has(id)) continue;
      seen.add(id);
      for (const parent of byId.get(id)?.parents || []) stack.push(parent);
    }
    return seen;
  };
  return {
    commitsRead() { return load().read; },
    touchedPaths(specDirRel) {
      // A directory outside the set this history was built for gets its own bounded read.
      if (specDirs && !specDirs.includes(specDirRel)) return createFeatureHistory(projectDir, { specDirs: [specDirRel] }).touchedPaths(specDirRel);
      const h = load();
      if (!h.repo || !h.readable) return null;
      const first = addedUnder(h.added, specDirRel);
      if (!first) return null; // spec never committed — nothing to compare against

      // The window log starts at the oldest parent, so `first`'s parent may lie outside it (it is then an
      // ancestor of the common base, and so is everything it reaches: nothing in the log is excluded).
      const parent = (h.byId.get(first.id) || {}).parents?.[0];
      const info = h.byId.get(first.id);
      const excluded = parent && info ? ancestorsOrSelf(h.byId, parent) : new Set();
      const touched = new Set(h.working);
      for (const commit of h.commits) {
        if (excluded.has(commit.id)) continue;
        for (const f of commit.files) touched.add(f);
      }
      return touched;
    },
  };
}

function isDirectory(abs) {
  try { return statSync(abs).isDirectory(); } catch { return false; }
}

/** True when any touched path lies strictly under `dirRel`. */
export function touchedWithin(touched, dirRel) {
  const prefix = `${dirRel.replace(/\/+$/, '')}/`;
  for (const p of touched) if (p.startsWith(prefix)) return true;
  return false;
}

/**
 * Claim paths git cannot observe: ignored and untracked, or of unknown ignore
 * status. Such a file can be created or rewritten without leaving a trace in
 * history or in `git status`, so its absence from the feature's changes proves
 * nothing (#597). A tracked file stays observable even under an ignore rule.
 * Returns null when git cannot answer, so the caller stays silent.
 *
 * @implements docguard.consumer-report-precision#FR-004
 */
export function unobservablePaths(projectDir, paths) {
  const out = new Set();
  if (paths.length === 0) return out;
  const ignore = gitIgnoredPaths(projectDir, paths);
  if (ignore === null) return null;
  const candidates = paths.filter(p => ignore.ignored.has(p) || ignore.unknown.has(p));
  if (candidates.length === 0) return out;
  let listed;
  try {
    listed = execFileSync('git', ['ls-files', '-z', '--', ...candidates.map(p => `:(literal)${p}`)], {
      cwd: projectDir, encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024,
    }).split('\0').filter(Boolean);
  } catch { return null; }
  for (const p of candidates) {
    const dir = `${p.replace(/\/+$/, '')}/`;
    if (!listed.some(t => t === p || t.startsWith(dir))) out.add(p);
  }
  return out;
}

/**
 * Checked tasks whose named, existing deliverables this feature never changed.
 *
 * @returns {Array<{spec, relPath, checkedCount, untouched: Array<{id, text, line, paths: string[]}>}>}
 * @implements docguard.calibrated-finding-channels#FR-021
 * @implements docguard.spk010-directory-claims#FR-001
 * @implements docguard.document-languages#FR-015
 * @implements docguard.spk010-directory-claims#FR-002
 * @implements docguard.consumer-report-precision#FR-004
 */
export function detectUntouchedClaims(projectDir, specs) {
  const results = [];
  const history = createFeatureHistory(projectDir, { specDirs: specs.filter(sp => sp.hasTasks && sp.tasksPath).map(sp => relPosix(projectDir, resolve(sp.tasksPath, '..'))) });
  for (const spec of specs) {
    if (!spec.hasTasks || !spec.tasksPath) continue;
    let content;
    try { content = readFileSync(spec.tasksPath, 'utf-8'); } catch { continue; }
    const tasks = parseCheckedTasks(content);
    if (tasks.length === 0) continue;

    const specDirRel = relPosix(projectDir, resolve(spec.tasksPath, '..'));
    const touched = featureTouchedPaths(projectDir, specDirRel, history);
    if (touched === null) continue; // unknowable — stay silent

    const untouched = [];
    for (const task of tasks) {
      const { claims } = extractPathTokens(task.text);
      const missed = [];
      // A task that documents WHY a named file went untouched — work landed
      // elsewhere, or the task invokes the file rather than changing it — uses
      // DocGuard's ordinary inline-suppression form, reason required.
      if (lineSuppresses('SPK010', task.text)) continue;
      for (const claim of claims) {
        // Git internal files (e.g. .git/objects/*.lock) are never product deliverables.
        if (claim === '.git' || claim.startsWith('.git/')) continue;
        // Paths inside the spec's own directory are the task list itself, not
        // a deliverable the task promised to change.
        if (claim === specDirRel || claim.startsWith(`${specDirRel}/`)) continue;
        // A path that does not exist is SPK008's finding, never this one.
        const abs = resolve(projectDir, claim);
        if (!existsSync(abs)) continue;
        if (touched.has(claim)) continue;
        // A named directory is touched when the feature changed anything
        // inside it. Git lists files, never directories, so an exact lookup
        // would flag every directory a task names as context (#458).
        if (isDirectory(abs) && touchedWithin(touched, claim)) continue;
        missed.push(claim);
      }
      if (missed.length > 0) untouched.push({ id: task.id, text: task.text, line: task.line, paths: missed.sort() });
    }
    const unobservable = unobservablePaths(projectDir, [...new Set(untouched.flatMap(u => u.paths))]);
    if (unobservable === null) continue; // unknowable — stay silent
    if (unobservable.size > 0) {
      for (const u of untouched) u.paths = u.paths.filter(p => !unobservable.has(p));
      untouched.splice(0, untouched.length, ...untouched.filter(u => u.paths.length > 0));
    }
    results.push({ spec, relPath: relPosix(projectDir, spec.tasksPath), checkedCount: tasks.length, untouched });
  }
  return results;
}

export { MAX_UNTOUCHED_FINDINGS };
