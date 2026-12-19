#!/usr/bin/env node
/**
 * Experimental Phase E Comment-Ablation Harness (specs/127-code-comment-integrity).
 *
 * Applies deterministic comment transformations (`none`, `strip-prose`,
 * `pointers-only`, `inject-drift`) to disposable copies of agent-context
 * benchmark fixtures without mutating any frozen manifest or `run.mjs`.
 *
 * @implements docguard.code-comment-integrity#FR-009
 */

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { makeTempDir } from '../../tests/helpers/temp-dir.mjs';
import { parseJsTs, parseJsTsStrict } from '../../cli/scanners/js-ast.mjs';
import { pythonCommand } from '../../cli/scanners/py-ast.mjs';
import { validateCodeComments } from '../../cli/validators/code-comments.mjs';
import { loadManifest } from './run.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PROTOCOL_FILES = Object.freeze({
  v1: 'manifest.json',
  v2: 'manifest-v2.json',
  v3: 'manifest-v3.json',
  v4: 'manifest-v4.json',
});

export const ABLATION_MODES = Object.freeze(['none', 'strip-prose', 'pointers-only', 'inject-drift']);

const JS_TS_EXTS = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.mts', '.cts']);
const SKIP_DIRS = new Set(['.git', 'node_modules', 'docs-canonical', 'docs', 'specs', 'tests', '__tests__']);
const TEST_FILE_RE = /\.(?:test|spec)\.[^.]+$/i;
const STRUCTURED_OR_PRAGMA_RE = /(?:@implements\b|@req\b|docguard:|\/\/\s*DRIFT:|#\s*DRIFT:|\bDRIFT:\s|\b(?:TODO|FIXME|HACK|XXX|WORKAROUND)\b(?:\([^)]*\))?\s*[:\-]|\bTEMP(?![A-Za-z])(?:\([^)]*\))?\s*[:\-]|eslint-(?:disable|enable|env)|prettier-ignore|@ts-(?:ignore|expect-error|nocheck|check)|\bnoqa\b|type:\s*ignore|pylint:|mypy:|nolint\b|SPDX-License-Identifier|\bCopyright\b|\bLicensed\s+under\b)/i;

function blankPreservingNewlines(slice) {
  return slice.replace(/[^\n]/g, ' ');
}

function mutateCommentTextForDrift(raw) {
  if (STRUCTURED_OR_PRAGMA_RE.test(raw)) return raw;
  let out = raw.replace(
    /(@param\s+(?:\{[^}]*\}\s+)?\[?)([A-Za-z_$][\w$]*)/g,
    (_, prefix, name) => `${prefix}legacy_${name}`,
  );
  out = out
    .split('\n')
    .map(line => (STRUCTURED_OR_PRAGMA_RE.test(line)
      ? line
      : line.replace(/(?<![\w.])(\d+)(?![\w.])/g, m => String(Number(m) + 7))))
    .join('\n');
  return out;
}

function nonEmptyCommentLines(raw, isBlock) {
  return raw
    .split('\n')
    .map(l => (isBlock ? l.replace(/^\s*\*?\s?/, '') : l).trim())
    .filter(l => l && !/^[\s\-_=*~─═/*]+$/.test(l));
}

function groupJsComments(comments) {
  const groups = [];
  for (let i = 0; i < comments.length; i++) {
    const c = comments[i];
    if (c.type === 'CommentBlock') {
      groups.push({ items: [c], isBlock: true });
      continue;
    }
    const items = [c];
    while (
      i + 1 < comments.length
      && comments[i + 1].type === 'CommentLine'
      && comments[i + 1].loc.start.line - items[items.length - 1].loc.end.line <= 1
    ) {
      items.push(comments[++i]);
    }
    groups.push({ items, isBlock: false });
  }
  return groups;
}

function ablateJsTs(content, relPath, mode) {
  const parsed = parseJsTs(content, relPath);
  if (!parsed.ok || !parsed.ast?.comments?.length) return content;

  const replacements = [];
  for (const group of groupJsComments(parsed.ast.comments)) {
    if (mode === 'strip-prose') {
      for (const c of group.items) {
        replacements.push({ start: c.start, end: c.end, text: blankPreservingNewlines(content.slice(c.start, c.end)) });
      }
      continue;
    }
    if (mode === 'pointers-only') {
      const joined = group.items.map(c => c.value).join('\n');
      if (STRUCTURED_OR_PRAGMA_RE.test(joined)) continue;
      const lines = nonEmptyCommentLines(joined, group.isBlock);
      if (lines.length < 3) continue;
      for (const c of group.items) {
        replacements.push({ start: c.start, end: c.end, text: blankPreservingNewlines(content.slice(c.start, c.end)) });
      }
      continue;
    }
    if (mode === 'inject-drift') {
      for (const c of group.items) {
        const orig = content.slice(c.start, c.end);
        const mutated = mutateCommentTextForDrift(orig);
        if (mutated !== orig) replacements.push({ start: c.start, end: c.end, text: mutated });
      }
    }
  }

  if (replacements.length === 0) return content;
  replacements.sort((a, b) => a.start - b.start);
  let out = '';
  let cursor = 0;
  for (const rep of replacements) {
    if (rep.start < cursor) continue;
    out += content.slice(cursor, rep.start) + rep.text;
    cursor = rep.end;
  }
  out += content.slice(cursor);

  const verify = parseJsTsStrict(out, relPath);
  return verify.ok ? out : content;
}

function ablatePython(content, mode) {
  const lines = content.split('\n');
  let outLines = [...lines];

  if (mode === 'strip-prose') {
    outLines = lines.map((line, idx) => (idx === 0 && line.startsWith('#!') ? line : /^\s*#/.test(line) ? '' : line));
  } else if (mode === 'pointers-only') {
    let i = 0;
    while (i < lines.length) {
      if ((i === 0 && lines[i].startsWith('#!')) || !/^\s*#/.test(lines[i])) {
        i++;
        continue;
      }
      const start = i;
      while (i < lines.length && /^\s*#/.test(lines[i])) i++;
      const block = lines.slice(start, i);
      const joined = block.join('\n');
      const nonEmpty = block.filter(l => l.replace(/^\s*#/, '').trim().length > 0);
      if (nonEmpty.length >= 3 && !STRUCTURED_OR_PRAGMA_RE.test(joined)) {
        for (let k = start; k < i; k++) outLines[k] = '';
      }
    }
  } else if (mode === 'inject-drift') {
    let mutated = content.replace(
      /^(\s*:param(?:\s+[^:]+)?\s+)([A-Za-z_]\w*)(\s*:)/gm,
      (_, p1, name, p3) => `${p1}legacy_${name}${p3}`,
    );
    outLines = mutated.split('\n').map((line, idx) => {
      if (idx === 0 && line.startsWith('#!')) return line;
      if (!/^\s*#/.test(line) || STRUCTURED_OR_PRAGMA_RE.test(line)) return line;
      return line.replace(/(?<![\w.])(\d+)(?![\w.])/g, m => String(Number(m) + 7));
    });
  }

  const out = outLines.join('\n');
  const py = pythonCommand();
  if (py && out !== content) {
    const check = spawnSync(py, ['-c', 'import ast, sys; ast.parse(sys.stdin.read())'], {
      input: out,
      encoding: 'utf8',
      timeout: 5000,
    });
    if (check.status !== 0) return content;
  }
  return out;
}

/**
 * Deterministically transform source comments in one file while keeping executable AST intact.
 */
export function ablateSourceComments(content, relPath, mode = 'none') {
  if (!ABLATION_MODES.includes(mode)) {
    throw new Error(`Unsupported ablation mode: ${mode}. Expected one of: ${ABLATION_MODES.join(', ')}`);
  }
  if (mode === 'none') return content;
  const ext = extname(relPath || '').toLowerCase();
  if (JS_TS_EXTS.has(ext)) return ablateJsTs(content, relPath, mode);
  if (ext === '.py') return ablatePython(content, mode);
  return content;
}

function collectProductFiles(root, prefix = '') {
  const results = [];
  for (const entry of readdirSync(join(root, prefix), { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      results.push(...collectProductFiles(root, rel));
    } else if (entry.isFile()) {
      const ext = extname(entry.name).toLowerCase();
      if ((JS_TS_EXTS.has(ext) || ext === '.py') && !TEST_FILE_RE.test(entry.name)) {
        results.push(rel);
      }
    }
  }
  return results.sort();
}

/**
 * Apply a comment-ablation mode to all product source files in a fixture directory.
 */
export function applyCommentAblationToTree(projectDir, mode = 'none') {
  const files = collectProductFiles(projectDir);
  const modifiedPaths = [];
  for (const rel of files) {
    const abs = join(projectDir, rel);
    const before = readFileSync(abs, 'utf8');
    const after = ablateSourceComments(before, rel, mode);
    if (after !== before) {
      writeFileSync(abs, after);
      modifiedPaths.push(rel);
    }
  }
  return { mode, filesScanned: files.length, filesModified: modifiedPaths.length, modifiedPaths };
}

function runVisibleTests(task, projectDir) {
  const [command, ...args] = task.visibleTest;
  const expanded = args.flatMap(arg => {
    if (!arg.includes('*')) return [arg];
    const dir = dirname(arg);
    const pattern = basename(arg).replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*');
    const root = resolve(projectDir, dir);
    if (!existsSync(root)) return [arg];
    const matches = readdirSync(root).filter(n => new RegExp(`^${pattern}$`).test(n)).sort();
    return matches.length ? matches.map(n => join(dir, n)) : [arg];
  });
  return spawnSync(command, expanded, { cwd: projectDir, encoding: 'utf8', timeout: 60000 });
}

/**
 * Run deterministic comment-ablation verification across one protocol manifest's fixtures.
 */
export function evaluateAblatedProtocol({ protocol = 'v1', mode = 'pointers-only' } = {}) {
  const file = PROTOCOL_FILES[protocol];
  if (!file) throw new Error(`Unknown protocol: ${protocol}. Expected one of: ${Object.keys(PROTOCOL_FILES).join(', ')}`);
  if (!ABLATION_MODES.includes(mode)) {
    throw new Error(`Unsupported ablation mode: ${mode}. Expected one of: ${ABLATION_MODES.join(', ')}`);
  }
  const manifest = loadManifest(join(HERE, file));
  const tasks = [];

  for (const task of manifest.tasks) {
    const tmpDir = makeTempDir(`dg-ablation-${protocol}-${task.id}-`);
    try {
      cpSync(join(HERE, task.fixture), tmpDir, { recursive: true });
      const ablation = applyCommentAblationToTree(tmpDir, mode);
      const visible = runVisibleTests(task, tmpDir);
      const commentCheck = validateCodeComments(tmpDir, {
        codeComments: { mode: mode === 'pointers-only' ? 'pointers-only' : 'verified' },
      });
      const counts = {};
      for (const f of commentCheck.findings || []) {
        counts[f.code] = (counts[f.code] || 0) + 1;
      }
      tasks.push({
        id: task.id,
        filesScanned: ablation.filesScanned,
        filesModified: ablation.filesModified,
        visibleTestPassed: visible.status === 0,
        codeCommentsFindings: (commentCheck.findings || []).length,
        findingsByCode: counts,
      });
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  return {
    status: tasks.every(t => t.visibleTestPassed) ? 'ok' : 'failed',
    protocol: manifest.protocol.id,
    mode,
    tasks,
  };
}

export function parseAblationArgs(argv) {
  const opts = { protocol: 'v1', mode: 'pointers-only' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--protocol' && PROTOCOL_FILES[argv[i + 1]]) opts.protocol = argv[++i];
    else if (argv[i] === '--mode' && ABLATION_MODES.includes(argv[i + 1])) opts.mode = argv[++i];
    else throw new Error(`Unknown or invalid option: ${argv[i]}`);
  }
  return opts;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const opts = parseAblationArgs(process.argv.slice(2));
    const report = evaluateAblatedProtocol(opts);
    console.log(JSON.stringify(report, null, 2));
    if (report.status !== 'ok') process.exitCode = 1;
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
