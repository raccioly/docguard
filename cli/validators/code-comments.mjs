/**
 * Code-Comments Validator (specs/127-code-comment-integrity).
 *
 * Default-on (`mode: "verified"`):
 *   - CMT001: JSDoc / Python docstring parameter drift against AST signature
 *   - CMT002: AST-verified commented-out code blocks (>= 3 lines)
 *   - CMT003: Diff-scoped untouched leading prose comment above heavily modified function
 *
 * Opt-in (`codeComments.mode: "pointers-only"`):
 *   - CMT004: Free-form narrative prose blocks in source files
 *
 * @implements docguard.code-comment-integrity#FR-001
 * @implements docguard.code-comment-integrity#FR-002
 * @implements docguard.code-comment-integrity#FR-003
 * @implements docguard.code-comment-integrity#FR-004
 * @implements docguard.code-comment-integrity#FR-005
 */

import { readFileSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { DEFAULT_IGNORE_DIRS, relPosix, walkFiles } from '../shared-ignore.mjs';
import { fileKind } from '../shared-file-kind.mjs';
import { codeExtensions } from '../shared-languages.mjs';
import { mkFinding, resultFromFindings } from '../findings.mjs';
import { contractFields } from '../shared-result-contract.mjs';
import { getDiffText, getWorkingTreeDiffText, gitMetadataStatus } from '../shared-git.mjs';
import { parseUnifiedDiff } from '../shared-diff.mjs';
import {
  detectStaleChangedComments,
  scanJsTsCodeComments,
  scanPointersOnlyComments,
  scanPythonCodeCommentsBatch,
} from '../scanners/code-comments.mjs';

const MAX_FINDINGS = 30;
const JS_TS_EXTS = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.mts', '.cts']);
const PY_EXTS = new Set(['.py']);
const CODE_EXTS = codeExtensions(['.vue', '.svelte', '.astro']);
const IGNORE_DIRS = new Set([...DEFAULT_IGNORE_DIRS, '.docguard']);
const NOT_OWN_WORK_KINDS = ['template', 'fixture', 'backup'];

function collectSourceFiles(projectDir, config = {}) {
  const changed = Array.isArray(config.changedFiles) && config.changedFiles.length > 0
    ? new Set(config.changedFiles.map(f => String(f).replace(/^\.\//, '')))
    : null;
  const files = [];
  walkFiles(projectDir, (full) => {
    const rel = relPosix(projectDir, full);
    if (changed && !changed.has(rel)) return;
    const ext = extname(rel).toLowerCase();
    if (!CODE_EXTS.has(ext)) return;
    const kind = fileKind(rel);
    if (kind === 'test' || kind === 'generated') return;
    files.push({ relPath: rel, fullPath: full, ext });
  }, {
    ignoreDirs: IGNORE_DIRS,
    root: resolve(projectDir),
    config,
    skipKinds: NOT_OWN_WORK_KINDS,
  });
  return files;
}

function changedLinesByFile(diffText) {
  const map = new Map();
  if (!diffText) return map;
  for (const file of parseUnifiedDiff(diffText)) {
    if (!file.newPath || file.status === 'deleted') continue;
    let set = map.get(file.newPath);
    if (!set) { set = new Set(); map.set(file.newPath, set); }
    for (const hunk of file.hunks) {
      let newLine = hunk.newStart;
      for (const line of hunk.lines) {
        if (line.op === ' ') {
          newLine++;
        } else if (line.op === '+') {
          set.add(newLine);
          newLine++;
        } else if (line.op === '-') {
          set.add(newLine);
        }
      }
    }
  }
  return map;
}

function suggestionFor(item) {
  switch (item.code) {
    case 'CMT001':
      return { kind: 'fix', text: 'Update or remove the stale @param / docstring parameter so it matches the actual function signature.' };
    case 'CMT002':
      return { kind: 'fix', text: 'Delete the commented-out code block; rely on git history instead of leaving dead code inline.' };
    case 'CMT003':
      return { kind: 'review', text: 'Update or remove the stale leading comment, or move the behavioral explanation to canonical docs and leave an `@implements <spec>#<REQ>` pointer.' };
    case 'CMT004':
      return { kind: 'fix', text: 'Move narrative prose to `docs-canonical/` or `specs/` and replace with a concise `@implements <spec>#<REQ>` pointer.' };
    default:
      return null;
  }
}

export function applies(projectDir, config = {}) {
  const files = collectSourceFiles(projectDir, { ...config, changedFiles: null });
  if (files.length === 0) {
    return { applies: false, evidence: 'no product source files found to scan for code-comment integrity' };
  }
  return { applies: true, evidence: `${files.length} product source file(s) present` };
}

function mayNeedJsAstInVerifiedMode(content) {
  if (content.includes('@param')) return true;
  let consecLine = 0;
  let pos = 0;
  const len = content.length;
  while (pos < len) {
    let nl = content.indexOf('\n', pos);
    if (nl === -1) nl = len;
    const slashIdx = content.indexOf('//', pos);
    if (slashIdx !== -1 && slashIdx < nl) {
      consecLine++;
      if (consecLine >= 3) return true;
    } else {
      consecLine = 0;
    }
    let blockIdx = content.indexOf('/*', pos);
    while (blockIdx !== -1 && blockIdx < nl) {
      if (content.charCodeAt(blockIdx + 2) !== 42 /* '*' */) {
        const close = content.indexOf('*/', blockIdx + 2);
        if (close === -1 || close > nl) return true;
      }
      blockIdx = content.indexOf('/*', blockIdx + 2);
    }
    pos = nl + 1;
  }
  return false;
}

export function validateCodeComments(projectDir, config = {}) {
  const cfg = config.codeComments && typeof config.codeComments === 'object' ? config.codeComments : {};
  const mode = cfg.mode === 'pointers-only' ? 'pointers-only' : 'verified';
  const files = collectSourceFiles(projectDir, config);

  if (files.length === 0) {
    return {
      ...resultFromFindings([], { passed: 0, total: 0, applicable: false }),
      ...contractFields({
        performed: 0,
        decide: () => applies(projectDir, config),
        empty: (d) => d.applies
          ? { emptyCause: 'needs-content', note: 'Code-Comments scanned only changed files and none were product source files.', howToConfigure: 'Run `docguard guard` without `--changed-only` to check all product source files.' }
          : { emptyCause: 'nothing-of-this-kind', note: 'Code-Comments found no product source files in this repository.', howToConfigure: 'Nothing to configure unless the project adds source code.' },
      }),
    };
  }

  // Gather diff lines for CMT003 when git metadata is readable; gracefully skip CMT003 otherwise.
  let diffMap = new Map();
  const gitStatus = gitMetadataStatus(projectDir);
  if (gitStatus.status === 'ok') {
    const wtDiff = getWorkingTreeDiffText(projectDir);
    const ref = cfg.diffRef || config.changedSinceRef || null;
    const refDiff = ref ? getDiffText(projectDir, ref) : '';
    diffMap = changedLinesByFile(`${wtDiff}\n${refDiff}`);
  }

  const pyEntries = [];
  const fileContents = new Map();
  const findings = [];
  let passed = 0;
  let total = 0;

  for (const f of files) {
    if (mode === 'verified' && !JS_TS_EXTS.has(f.ext) && !PY_EXTS.has(f.ext)) {
      total++;
      passed++;
      continue;
    }
    let content;
    try { content = readFileSync(f.fullPath, 'utf8'); } catch { continue; }
    if (mode === 'verified' && JS_TS_EXTS.has(f.ext)) {
      const changedLines = diffMap.get(f.relPath);
      if ((!changedLines || changedLines.size === 0) && !mayNeedJsAstInVerifiedMode(content)) {
        total++;
        passed++;
        continue;
      }
    }
    fileContents.set(f.relPath, { ...f, content });
    if (PY_EXTS.has(f.ext)) pyEntries.push({ relPath: f.relPath, content });
  }

  const pyScan = pyEntries.length > 0 ? scanPythonCodeCommentsBatch(pyEntries) : { available: false, results: new Map() };

  for (const entry of fileContents.values()) {
    const { relPath, ext, content } = entry;
    const fileFindings = [];
    let functions = [];
    let parserTier = 'fallback-language';

    if (JS_TS_EXTS.has(ext)) {
      const scan = scanJsTsCodeComments(content, relPath);
      parserTier = scan.tier;
      functions = scan.functions;
      fileFindings.push(...scan.cmt001, ...scan.cmt002);
    } else if (PY_EXTS.has(ext)) {
      const pyRes = pyScan.results.get(relPath);
      if (pyRes && pyRes.parsed) {
        parserTier = 'py-ast';
        functions = pyRes.functions || [];
        fileFindings.push(...(pyRes.cmt001 || []), ...(pyRes.cmt002 || []));
      }
    }

    const changedLines = diffMap.get(relPath);
    if (changedLines && changedLines.size > 0 && functions.length > 0) {
      fileFindings.push(...detectStaleChangedComments(functions, changedLines, relPath, {
        minProseLines: Number.isInteger(cfg.minProseLines) ? cfg.minProseLines : 4,
        minBodyChangeRatio: typeof cfg.minBodyChangeRatio === 'number' ? cfg.minBodyChangeRatio : 0.3,
      }));
    }

    if (mode === 'pointers-only') {
      fileFindings.push(...scanPointersOnlyComments(content, relPath, {
        minProseLines: Number.isInteger(cfg.minProseLines) ? cfg.minProseLines : 3,
        allowExportedDocstrings: cfg.allowExportedDocstrings !== false,
        functions,
      }));
    }

    total++;
    if (fileFindings.length === 0) {
      passed++;
    } else {
      for (const item of fileFindings) {
        if (findings.length >= MAX_FINDINGS) break;
        findings.push(mkFinding({
          code: item.code,
          validator: 'codeComments',
          severity: 'warn',
          confidence: 'high',
          disposition: item.code === 'CMT003' ? 'escalate' : 'act',
          parserTier,
          message: item.message,
          location: item.line ? `${item.file}:${item.line}` : item.file,
          suggestion: suggestionFor(item),
        }));
      }
    }
  }

  return {
    ...resultFromFindings(findings, { passed, total }),
    ...contractFields({
      performed: total,
      ran: `checked ${total} source file(s) for code-comment integrity (mode: ${mode})`,
      decide: () => applies(projectDir, config),
    }),
  };
}
