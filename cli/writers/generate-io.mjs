/**
 * Generate IO — write-path helpers behind `docguard generate`: backup-then-
 * write file IO, canonical-doc registration in .docguard.json, standards
 * citation footers, and the surface-confidence heuristic.
 *
 * v0.29 split: extracted verbatim from cli/commands/generate.mjs — pure code
 * motion, zero behavior change.
 */

import { existsSync, lstatSync, realpathSync, readFileSync, readdirSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { resolve, dirname, basename, join, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectSections } from './sections.mjs';
import { committedBytes } from '../shared-git.mjs';
import { labelContext } from '../shared-labels.mjs';
import { languageReadyScaffold } from '../shared-scaffold.mjs';

const TEMPLATES_DIR = fileURLToPath(new URL('../../templates/', import.meta.url));
const GENERATED_MARKER_RE = /^[ \t]*<!--\s*docguard:generated\s+true\s*-->[ \t]*$/m;

/**
 * True for a document DocGuard wrote and nobody has edited: one marked
 * `docguard:generated true`, or an init template still byte-identical to what
 * `init` writes from it, apart from the dates init stamps: the template, with
 * its `docguard:heading` markers and, for `pt` and `es`, its headings in that
 * language (spec 104 FR-023). A hand-translated copy is a person's document,
 * and a person's document is never DocGuard's, so its overwrite keeps a backup.
 * @implements docguard.document-languages#FR-023
 */
export function isDocguardAuthored(docPath, content) {
  if (GENERATED_MARKER_RE.test(content)) return true;
  const template = join(TEMPLATES_DIR, `${basename(docPath)}.template`);
  if (!existsSync(template)) return false;
  const norm = (text) => String(text).replace(/\r\n/g, '\n').replace(/\b\d{4}-\d{2}-\d{2}\b|YYYY-MM-DD/g, '<date>');
  try {
    const raw = readFileSync(template, 'utf-8');
    // What `init` can have written: the template, with its markers in English (also
    // the output for a language with no built-in set), and in each built-in language.
    // An exact match with one of these, nothing a person could have changed.
    const written = new Set([raw, ...[null, 'pt', 'es'].map(language => languageReadyScaffold(basename(docPath), raw, language && labelContext({ docs: { language } })))].map(norm));
    return written.has(norm(content));
  } catch { return false; }
}

const BACKUP_STAMP_RE = /^\.\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.bak$/;

/**
 * Can `filePath`'s content be recovered without one more timestamped backup?
 * Only when that is certain: an earlier timestamped backup holds the same
 * bytes, HEAD holds them for this path, or the write keeps every line of a
 * Markdown document outside the section bodies DocGuard regenerates. A copy
 * per run otherwise filled a documentation directory (issue 769). Backups are
 * skipped, never deleted: one can be the only copy of an uncommitted edit.
 * @implements docguard.pending-change-and-backup-fixes#FR-001
 */
function alreadyRecoverable(filePath, content, nextContent) {
  if (nextContent !== null && /\.md$/i.test(filePath) && preservesUnownedContent(content, nextContent)) return true;
  const bytes = readFileSync(filePath);
  const dir = dirname(filePath);
  const name = basename(filePath);
  for (const sibling of readdirSync(dir)) {
    if (!sibling.startsWith(name) || !BACKUP_STAMP_RE.test(sibling.slice(name.length))) continue;
    const path = join(dir, sibling);
    const stat = lstatSync(path);
    if (stat.isFile() && stat.size === bytes.length && readFileSync(path).equals(bytes)) return true;
  }
  return Boolean(committedBytes(filePath)?.equals(bytes));
}

/**
 * Create a .bak backup of an existing file before --force overwrites it.
 * Only backs up if the file exists and has content.
 */
export function backupFile(filePath, nextContent = null) {
  if (!existsSync(filePath)) return;
  try {
    const content = readFileSync(filePath, 'utf-8');
    if (content.trim().length === 0) return;

    // Nothing to preserve when the file is already what we are about to write.
    // Backing it up anyway produced a redundant .bak and, worse, consumed the
    // single backup slot that may still hold the user's own original.
    if (nextContent !== null && content === nextContent) return;

    // The backup slot is single and unversioned. Overwriting it destroys the
    // previous backup, which on a second forced install is the user's ORIGINAL
    // file — unrecoverable, because a .git/hooks file is not in version control.
    // Only ever replace a .bak we wrote ourselves; otherwise keep it and write
    // a timestamped sibling.
    const bak = filePath + '.bak';
    if (existsSync(bak)) {
      const prior = readFileSync(bak, 'utf-8');
      if (prior !== content) {
        if (alreadyRecoverable(filePath, content, nextContent)) return;
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        copyFileSync(filePath, `${filePath}.${stamp}.bak`);
        return;
      }
    }
    copyFileSync(filePath, bak);
  } catch { /* backup failure is non-fatal */ }
}

export class WritePathError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.name = 'WritePathError';
    this.code = 'EWRITE_PATH';
    this.exitCode = exitCode;
  }
}

function canonicalPath(targetPath) {
  let cur = resolve(targetPath);
  const trailing = [];
  while (true) {
    try {
      lstatSync(cur);
    } catch (err) {
      if (err?.code === 'ENOENT') {
        const parent = dirname(cur);
        if (parent === cur) return resolve(targetPath);
        trailing.unshift(basename(cur));
        cur = parent;
        continue;
      }
      throw err;
    }
    let baseReal;
    try {
      baseReal = realpathSync(cur);
    } catch (err) {
      if (err?.code === 'ENOENT') {
        throw new WritePathError(`Refusing to write through dangling symlink: ${targetPath}`);
      }
      throw err;
    }
    return trailing.length ? join(baseReal, ...trailing) : baseReal;
  }
}

function inferProjectRoot(startDir) {
  let cur = resolve(startDir);
  while (true) {
    if (existsSync(join(cur, '.docguard.json')) || existsSync(join(cur, '.git'))) return cur;
    const parent = dirname(cur);
    if (parent === cur) return null;
    cur = parent;
  }
}

export function isInsideProject(projectDir, file) {
  const rootAbs = resolve(projectDir);
  const targetAbs = resolve(rootAbs, String(file));
  const rel = relative(rootAbs, targetAbs);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return false;
  try {
    const rootReal = canonicalPath(rootAbs);
    const parentReal = canonicalPath(dirname(targetAbs));
    const parentRel = relative(rootReal, parentReal);
    if (parentRel.startsWith('..') || isAbsolute(parentRel)) return false;
    let stat = null;
    try { stat = lstatSync(targetAbs); } catch (err) {
      if (err?.code !== 'ENOENT') return false;
    }
    if (stat && stat.isSymbolicLink()) {
      let targetReal;
      try { targetReal = realpathSync(targetAbs); } catch { return false; }
      const targetRel = relative(rootReal, targetReal);
      if (!targetRel || targetRel.startsWith('..') || isAbsolute(targetRel)) return false;
    }
  } catch { return false; }
  return true;
}

export function resolveWriteTarget(filePath, projectDir = null) {
  const absPath = resolve(filePath);
  const rootAbs = projectDir ? resolve(projectDir) : inferProjectRoot(dirname(absPath));
  const rootReal = rootAbs ? canonicalPath(rootAbs) : null;
  const parentReal = canonicalPath(dirname(absPath));
  if (rootReal !== null) {
    const parentRel = relative(rootReal, parentReal);
    if (parentRel.startsWith('..') || isAbsolute(parentRel)) {
      throw new WritePathError(`Refusing to write outside project root: ${filePath}`);
    }
  }

  let st = null;
  try { st = lstatSync(absPath); } catch (err) {
    if (err?.code !== 'ENOENT') throw err;
  }
  if (st && st.isSymbolicLink()) {
    let targetReal;
    try { targetReal = realpathSync(absPath); } catch {
      throw new WritePathError(`Refusing to write through dangling symlink: ${filePath}`);
    }
    const boundary = rootReal || parentReal;
    const targetRel = relative(boundary, targetReal);
    if (!targetRel || targetRel.startsWith('..') || isAbsolute(targetRel)) {
      throw new WritePathError(`Refusing to write through symlink outside project: ${filePath}`);
    }
    return targetReal;
  }
  return absPath;
}

/**
 * Safe write — creates a .bak backup before overwriting existing files.
 * Call this instead of raw writeFileSync when generating docs.
 */
export function safeWrite(filePath, content, opts = null) {
  const projectDir = opts && typeof opts === 'object' ? opts.projectDir : null;
  const target = resolveWriteTarget(filePath, projectDir);
  mkdirSync(dirname(target), { recursive: true });
  backupFile(target, content);
  writeFileSync(target, content, 'utf-8');
}

/**
 * The lines of `content` a person owns: everything except the bodies of
 * unpinned `source=code` sections, which DocGuard regenerates from code.
 * Null when the markers are malformed (ownership cannot be decided).
 */
function unownedLines(content) {
  const { sections, issues } = inspectSections(content);
  if (issues.length) return null;
  const lines = String(content).split('\n');
  const owned = new Set();
  for (const sec of sections) {
    if (sec.source !== 'code' || sec.attrs?.pinned !== undefined) continue;
    for (let i = sec.openLine + 1; i < sec.closeLine; i++) owned.add(i);
  }
  return lines.filter((_, i) => !owned.has(i));
}

/**
 * True when turning `before` into `after` only rewrites DocGuard-owned bytes:
 * every line outside unpinned code-section bodies survives, in order (the
 * write may only insert new lines around them).
 */
export function preservesUnownedContent(before, after) {
  const was = unownedLines(before);
  const now = unownedLines(after);
  if (!was || !now) return false;
  let j = 0;
  for (const line of was) {
    while (j < now.length && now[j] !== line) j++;
    if (j === now.length) return false;
    j++;
  }
  return true;
}

/**
 * Write a document `generate --plan --write` updated. A document DocGuard
 * authored (see isDocguardAuthored) whose every line outside unpinned
 * code-section bodies survives gets no `.bak`: nothing a person wrote is
 * overwritten. A person's document, or any lossy change, goes through
 * safeWrite and keeps its backup (Constitution VI).
 * @implements docguard.generated-docs-consistency#FR-009
 */
export function writeOwnedSections(filePath, before, after, opts = null) {
  const projectDir = opts && typeof opts === 'object' ? opts.projectDir : null;
  const target = resolveWriteTarget(filePath, projectDir);
  if (before === null || before === undefined || !existsSync(target)) return safeWrite(target, after, { projectDir });
  if (before === after) return;
  if (isDocguardAuthored(target, before) && preservesUnownedContent(before, after)) {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, after, 'utf-8');
    return;
  }
  safeWrite(target, after, { projectDir });
}

/**
 * B7 (field report): after generate emits canonical docs, register them in
 * `.docguard.json` requiredFiles.canonical so `guard` doesn't immediately flag
 * the generator's OWN output as an "orphaned" doc ("exists but not in your
 * requiredFiles"). Only ADDS (never removes/deletes), only docs-canonical/*.md
 * that actually exist on disk, and only when a config file already exists (init
 * owns config creation). Idempotent — a second run with nothing new is a no-op.
 * @returns {number} count of paths newly registered.
 */
export function registerGeneratedCanonicalDocs(projectDir, candidatePaths) {
  const cfgPath = resolve(projectDir, '.docguard.json');
  if (!existsSync(cfgPath)) return 0;
  let cfg;
  try { cfg = JSON.parse(readFileSync(cfgPath, 'utf-8')); } catch { return 0; }
  const canon = [...new Set(candidatePaths)].filter(p =>
    p.startsWith('docs-canonical/') && p.endsWith('.md') && existsSync(resolve(projectDir, p))
  );
  if (canon.length === 0) return 0;
  if (!cfg.requiredFiles || typeof cfg.requiredFiles !== 'object') cfg.requiredFiles = {};
  const existing = Array.isArray(cfg.requiredFiles.canonical) ? cfg.requiredFiles.canonical : [];
  const seen = new Set(existing);
  let added = 0;
  for (const p of canon) if (!seen.has(p)) { existing.push(p); seen.add(p); added++; }
  if (added === 0) return 0;
  cfg.requiredFiles.canonical = existing;
  try { writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n', 'utf-8'); } catch { return 0; }
  return added;
}

/**
 * Standards citation map — each doc type maps to its governing industry standard.
 * Inspired by RAG-grounded standards alignment (Lopez et al., AITPG, IEEE TSE 2026).
 */
const STANDARDS_CITATIONS = {
  'ARCHITECTURE.md': {
    standard: 'arc42 Template + C4 Model',
    reference: 'Starke, G. & Brown, S. "arc42 — Architecture communication template." https://arc42.org | Brown, S. "The C4 Model for visualising software architecture." https://c4model.com',
    sections: '§1 Introduction, §2 Constraints, §3 Context, §4 Solution Strategy, §5 Building Blocks, §6 Runtime, §7 Deployment, §8 Crosscutting, §9 ADRs, §10 Quality, §11 Risks, §12 Glossary',
  },
  'DATA-MODEL.md': {
    standard: 'C4 Component Diagram + Entity-Relationship (Chen notation)',
    reference: 'Brown, S. "C4 Model — Component diagrams." https://c4model.com | Chen, P. "The Entity-Relationship Model." ACM TODS 1(1), 1976',
    sections: 'Entities, Relationships, ER Diagrams (Mermaid), Field-level definitions',
  },
  'TEST-SPEC.md': {
    standard: 'ISO/IEC/IEEE 29119-3:2022 — Test Documentation',
    reference: 'ISO/IEC/IEEE, "Software and systems engineering — Software testing — Part 3: Test documentation." International Standard, 2022',
    sections: 'Test Categories, Coverage Rules, Test Matrix, Tool Configuration',
  },
  'SECURITY.md': {
    standard: 'OWASP ASVS v4.0 + CWE Top 25',
    reference: 'OWASP Foundation, "Application Security Verification Standard v4.0." https://owasp.org/asvs | MITRE, "CWE Top 25." https://cwe.mitre.org/top25',
    sections: 'Authentication, Secrets Management, Access Control, Input Validation',
  },
  'ENVIRONMENT.md': {
    standard: '12-Factor App Methodology',
    reference: 'Wiggins, A. "The Twelve-Factor App." https://12factor.net',
    sections: 'Environment Variables, Config Separation, Setup Steps, Provider Configuration',
  },
  'API-REFERENCE.md': {
    standard: 'OpenAPI Specification 3.1',
    reference: 'OpenAPI Initiative, "OpenAPI Specification v3.1.0." https://spec.openapis.org/oas/v3.1.0',
    sections: 'Endpoints, Request/Response schemas, Authentication, Error codes',
  },
};

/**
 * Append a standards citation footer to generated doc content.
 * @param {string} content - The generated markdown content
 * @param {string} docName - The filename (e.g., 'ARCHITECTURE.md')
 * @returns {string} Content with citation footer appended
 */
export function appendStandardsCitation(content, docName) {
  const citation = STANDARDS_CITATIONS[docName];
  if (!citation) return content;

  const footer = `
---

## Standards Reference

> **Aligned with**: ${citation.standard}
>
> **Sections covered**: ${citation.sections}
>
> **Reference**: ${citation.reference}
>
> *Standards alignment inspired by RAG-grounded generation (Lopez et al., AITPG, IEEE TSE 2026).*
`;

  return content.trimEnd() + '\n' + footer;
}

/**
 * F1 (field report): web-shaped surface (HTTP endpoints, SDK deps, routes)
 * auto-extracted from a cli/library/unknown-kind project is often pattern-
 * matches in the project's OWN source (e.g. a scanner/linter whose code mentions
 * express, boto3, jwt as detection strings), not real usage. We do NOT suppress
 * it — that could hide a real surface (a false-green) — we flag it 'low'
 * confidence so the surface is verified before being documented. Web kinds
 * (webapp/api/service) stay 'normal'.
 */
export function surfaceConfidence(kind) {
  return ['webapp', 'api', 'service'].includes(kind) ? 'normal' : 'low';
}
