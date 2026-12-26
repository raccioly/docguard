/**
 * Diff-Overlap Suspicion validator (DSP) — v0.31.0.
 *
 * Research basis: the outdated-comment work (arXiv 2010.01625) found that a
 * purely deterministic rule — "flag the prose as suspect if its tokens overlap
 * a Delete/ReplaceOld span of the code change" — hits F1 74.7, beating every
 * post-hoc neural model. We apply it to DOCS instead of comments.
 *
 * Precision-first pairing (two independent signals must BOTH hold):
 *   1. the doc REFERENCES the changed code file (path / basename / `module`),
 *   2. the doc's wording OVERLAPS tokens that were REMOVED from that file.
 * Requiring both is what keeps this from firing on every doc that happens to
 * share a common word with a diff. All findings are confidence:'low' (soft /
 * reportable) — this is a "review this" signal, never a hard failure.
 *
 * Change-driven: reads the working-tree diff before a commit
 * (`config.changedInWorkingTree`) or `config.changedSinceRef` (both set by
 * `guard --changed-only`), or falls back to HEAD~1. Returns applicable:false when there's no git history
 * or no code change carries removed tokens, so it stays silent off-CI.
 */

import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve, basename } from 'node:path';
import { getDiffText, getWorkingTreeDiffText, fileContentAtRev, gitMetadataStatus, unreadableGitApplicability, workingTreeContent } from '../shared-git.mjs';
import { parseUnifiedDiff, removedTokens, tokenize, tokenOverlap } from '../shared-diff.mjs';
import { parseJsTs } from '../scanners/js-ast.mjs';
import { mkFinding, resultFromFindings } from '../findings.mjs';
import { listCanonicalDocs } from '../shared-ignore.mjs';
import { namesToken } from '../scanners/doc-references.mjs';
import { rootAgentDocs } from '../shared-agent-instructions.mjs';
import { contractFields } from '../shared-result-contract.mjs';
import { codePathPattern, codeExtensionAlternation } from '../shared-languages.mjs';

// One language list for every scanner (specs/107-language-registry): every programming language.
const CODE_EXTENSIONS = codePathPattern([], { flags: '' });

// Generic framework / language noise that overlaps between ANY React/TS doc and
// ANY diff — empirically the residual false-positive source (v0.31.0 corpus:
// "SECURITY.md ↔ page.tsx: page,set,use,state,active"). We require the shared
// tokens to contain DOMAIN identifiers, so these are stripped before counting.
const GENERIC_TOKENS = new Set([
  'page', 'components', 'component', 'shared', 'nav', 'state', 'use', 'set',
  'active', 'tab', 'react', 'props', 'prop', 'string', 'type', 'types', 'value',
  'values', 'data', 'status', 'config', 'client', 'none', 'all', 'com', 'https',
  'http', 'url', 'text', 'download', 'request', 'response', 'error', 'index',
  'item', 'items', 'list', 'name', 'key', 'map', 'log', 'update', 'updated',
  'version', 'content', 'document', 'description', 'service', 'services',
  'object', 'array', 'number', 'boolean', 'async', 'await', 'promise', 'void',
  'render', 'component', 'element', 'style', 'styles', 'class', 'div', 'span',
  'button', 'input', 'form', 'label', 'title', 'header', 'footer', 'main',
  // presentational / CSS — styling churn is not API-contract drift
  'font', 'color', 'colors', 'tracking', 'surface', 'auto', 'full', 'next',
  'body', 'sans', 'blue', 'accent', 'size', 'spacing', 'margin', 'padding',
  'width', 'height', 'flex', 'grid', 'bold', 'bg', 'rounded',
  // HTTP / REST / handler plumbing — generic across any API route (a downstream project
  // corpus: a route-inventory doc + heavy rewrites flooded findings with these)
  'code', 'json', 'err', 'error', 'message', 'auth', 'get', 'put', 'post',
  'patch', 'delete', 'req', 'res', 'route', 'routes', 'handler', 'endpoint',
  'method', 'headers', 'query', 'params', 'param', 'cron', 'process', 'api',
  'path', 'lib', 'util', 'utils', 'helper', 'helpers', 'admin', 'roles', 'role',
  'user', 'users', 'email', 'price', 'json', 'fetch', 'axios', 'send', 'call',
]);

function escapeRegex(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// Index canonical docs + root agent-instruction files → Map<name, {lines, tokens}>.
function indexDocs(projectDir, config = {}) {
  const docs = new Map();
  const add = (name, full) => {
    try {
      const content = readFileSync(full, 'utf-8');
      const lines = content.split('\n');
      docs.set(name, { lines, levels: headingLevels(lines) });
    } catch { /* skip unreadable */ }
  };
  // Preserve paths: nested documents with identical basenames are distinct.
  for (const doc of listCanonicalDocs(projectDir)) add(doc.rel, doc.abs);
  // Agent-instruction files are documentation too — they routinely name code.
  // docguard.agent-instruction-role#FR-002: the role's root-level documents.
  for (const agent of rootAgentDocs(projectDir, config)) add(agent, resolve(projectDir, agent));
  return docs;
}

// Does the doc reference this file? We deliberately accept ONLY `path` (the
// doc wrote the real file path) and `module` (the doc backticked the module
// stem) references. We DROP bare `basename` matches: empirical corpus testing
// (v0.31.0) showed basename refs pair an architecture doc that lists every
// `page.tsx` with framework-noise tokens (page/components/state/use/nav),
// producing false positives. path/module refs are intentional and high-signal.
// The path matches only as a whole file name: `othersrc/a.mjs` does not name
// `src/a.mjs` (docguard.whole-token-doc-references#FR-001).
// @implements docguard.whole-token-sibling-matchers#FR-004
//
// Returns the kind of the first reference and the index of every line that
// makes one, or null when the doc does not reference the file.
function referenceKind(docLines, file) {
  const normalized = file.replace(/^\.\//, '');
  const base = basename(normalized);
  const stem = base.replace(/\.[^.]+$/, '');
  const stemRe = new RegExp(`\`${escapeRegex(stem)}\``);
  let kind = null;
  const lines = [];
  docLines.forEach((line, i) => {
    const k = namesToken(line, normalized) ? 'path' : (stemRe.test(line) ? 'module' : null);
    if (!k) return;
    kind ??= k;
    lines.push(i);
  });
  return kind ? { kind, lines } : null;
}

const HEADING = /^ {0,3}(#{1,6})\s/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const TABLE_ROW = /^\s*\|/;
const FILE_EXT = `(?:${codeExtensionAlternation(['.vue', '.svelte', '.md'])})`;
// A file path, or a backticked file name: what an inventory row is about.
const NAMES_A_FILE = new RegExp(`\`[^\`\\s]+\\.${FILE_EXT}\`|[\\w.@-]+\\/[\\w./@-]*\\.${FILE_EXT}\\b`);

/** Heading level of each line, 0 for a line that is not a heading or sits in a code fence. */
function headingLevels(lines) {
  let fence = null;
  return lines.map((line) => {
    const f = line.match(FENCE);
    if (f) {
      if (!fence) fence = f[1][0];
      else if (f[1][0] === fence) fence = null;
      return 0;
    }
    if (fence) return 0;
    const h = line.match(HEADING);
    return h ? h[1].length : 0;
  });
}

// The words a reference vouches for (#598):
//   - a table row that names the file is a record, so only that row counts:
//     a generated inventory row's neighbors, and the rest of the document,
//     describe other files;
//   - a heading that names the file owns its section and subsections;
//   - any other line reads the smallest section holding it, without the
//     table rows there that are about another file. A field table under the
//     file's own section names no file and stays in.
// @implements docguard.consumer-report-precision#FR-005
function referenceContext(doc, refLines) {
  const { lines, levels } = doc;
  const refs = new Set(refLines);
  const keep = new Set();
  for (const i of refLines) {
    if (levels[i] === 0 && TABLE_ROW.test(lines[i])) { keep.add(i); continue; }
    let start = i;
    let end = lines.length;
    if (levels[i] > 0) {
      for (let j = i + 1; j < lines.length; j++) if (levels[j] > 0 && levels[j] <= levels[i]) { end = j; break; }
    } else {
      while (start > 0 && levels[start] === 0) start--;
      for (let j = i + 1; j < lines.length; j++) if (levels[j] > 0) { end = j; break; }
    }
    for (let j = start; j < end; j++) {
      if (TABLE_ROW.test(lines[j]) && !refs.has(j) && NAMES_A_FILE.test(lines[j])) continue;
      keep.add(j);
    }
  }
  return tokenize([...keep].sort((a, b) => a - b).map(j => lines[j]).join('\n'));
}

/** The two sides DSP001 compares: `ref`..HEAD, or HEAD against the files on disk before a commit. */
function comparedRange(projectDir, cfg, config) {
  if (config.changedInWorkingTree && !cfg.since) {
    return {
      label: 'HEAD..working tree',
      diff: () => getWorkingTreeDiffText(projectDir),
      before: path => fileContentAtRev(projectDir, 'HEAD', path),
      after: path => workingTreeContent(projectDir, path),
    };
  }
  const ref = cfg.since || config.changedSinceRef || 'HEAD~1';
  return {
    label: `${ref}..HEAD`,
    diff: () => getDiffText(projectDir, ref),
    before: path => fileContentAtRev(projectDir, ref, path),
    after: path => fileContentAtRev(projectDir, 'HEAD', path),
  };
}

// Compare full snapshots: indentation cannot be inferred from isolated hunks.
// Isolated Python parses stdin data; project code is never imported/executed.
// Missing interpreters or parse failures retain the token-based evidence.
// `code` maps an old-side line number to that line without its comment.
const PYTHON_COMPARE = `
import ast,io,json,sys,tokenize
a,b=json.load(sys.stdin)
same=ast.dump(ast.parse(a))==ast.dump(ast.parse(b))
code={}
if not same:
    lines=a.split("\\n")
    try:
        for t in tokenize.generate_tokens(io.StringIO(a,newline="\\n").readline):
            if t.type==tokenize.COMMENT: code[t.start[0]]=lines[t.start[0]-1][:t.start[1]]
    except (tokenize.TokenError,SyntaxError): code={}
print(json.dumps({"same":same,"code":code}))
`;

function comparePython(before, after) {
  for (const command of ['python3', 'python']) {
    const result = spawnSync(command, ['-I', '-S', '-c', PYTHON_COMPARE], {
      input: JSON.stringify([before, after]), encoding: 'utf-8',
      timeout: 4000, maxBuffer: 16 * 1024 * 1024,
    });
    if (result.status === 0) {
      try {
        const { same, code } = JSON.parse(result.stdout);
        return { same, code: new Map(Object.entries(code).map(([line, text]) => [Number(line), text])) };
      } catch { return null; }
    }
    if (result.error?.code !== 'ENOENT') return null;
  }
  return null;
}

// Ignore parser bookkeeping only; retain every semantic AST field.
function compareJs(before, after, file) {
  const oldTree = parseJsTs(before, file.oldPath);
  if (!oldTree.ok || oldTree.ast.errors?.length) return null;
  const newTree = parseJsTs(after, file.newPath);
  const metadata = new Set(['start', 'end', 'loc', 'extra', 'comments',
    'leadingComments', 'trailingComments', 'innerComments', 'tokens', 'errors']);
  const normalize = ast => JSON.stringify(ast, (key, value) => metadata.has(key) ? undefined : value);
  const same = newTree.ok && !newTree.ast.errors?.length && normalize(oldTree.ast) === normalize(newTree.ast);
  const code = new Map();
  if (!same) {
    let text = '';
    let at = 0;
    for (const comment of oldTree.ast.comments || []) {
      text += before.slice(at, comment.start) + before.slice(comment.start, comment.end).replace(/[^\r\n]/g, ' ');
      at = comment.end;
    }
    (text + before.slice(at)).split('\n').forEach((line, i) => code.set(i + 1, line));
  }
  return { same, code };
}

/**
 * The changed file with comment text taken out of its removed lines, or null
 * when only comments or formatting changed. A removed comment is not removed
 * code, even beside a real edit (issue 769). String literals and Python
 * docstrings are code. The added side stays as it is, so this can only drop
 * evidence. A file no parser reads keeps its raw lines.
 * @implements docguard.pending-change-and-backup-fixes#FR-005
 */
function semanticChange(range, file) {
  const python = file.newPath.endsWith('.py');
  if (!python && !/\.[cm]?[jt]sx?$/.test(file.newPath)) return file;
  const before = range.before(file.oldPath);
  const after = range.after(file.newPath);
  if (before === null || after === null) return file;
  const compared = python ? comparePython(before, after) : compareJs(before, after, file);
  if (!compared) return file;
  if (compared.same) return null;
  const oldLines = before.split('\n');
  const hunks = file.hunks.map(hunk => {
    let n = hunk.oldStart;
    return {
      ...hunk,
      lines: hunk.lines.map(line => {
        if (line.op === '+') return line;
        const at = n++;
        // A text conversion can make the diff differ from the stored file; then the raw line stands.
        return line.op === '-' && compared.code.has(at) && oldLines[at - 1] === line.text
          ? { ...line, text: compared.code.get(at) } : line;
      }),
    };
  });
  return { ...file, hunks };
}

/**
 * Does this kind of check belong to the project? It does when the project is a
 * git repository whose revision range (`diffSuspicion.since`, `--changed-only`'s
 * ref, else HEAD~1) changes a code file that removes tokens, and a canonical or
 * agent-instruction document names that file. Whether a range changes documented
 * code is the normal state of a commit, not a gap in the project, so a range that
 * does not is "nothing of this kind" and never "applies, examined nothing".
 *
 * @implements docguard.strict-by-default#FR-006
 */
export function applies(projectDir, config = {}) {
  const run = validateDiffSuspicion(projectDir, config);
  return { applies: run.applies.applies, evidence: run.applies.evidence };
}

const NOTHING_HOW = 'Nothing to configure unless a commit changes code that a document names: Diff-Suspicion compares the old side of the diff (HEAD~1..HEAD, or `diffSuspicion.since`, or the `--changed-only` range) with the words of a canonical or agent-instruction document that names the changed file by path or `module` name.';

export function validateDiffSuspicion(projectDir, config = {}) {
  const cfg = config.diffSuspicion || {};
  const minOverlap = Number.isInteger(cfg.minOverlap) ? cfg.minOverlap : 2;
  const range = comparedRange(projectDir, cfg, config);

  // docguard.unreadable-git-metadata#FR-002: unreadable metadata means this
  // check could not run — say so, instead of looking like nothing matched.
  const git = gitMetadataStatus(projectDir);
  if (git.status === 'unreadable') {
    return {
      ...resultFromFindings([], { passed: 0, total: 0 }), applicability: unreadableGitApplicability(git),
      // An observation gap, not an empty result: inconclusive, and its reason is the gap (no emptyCause).
      performed: 0,
      applies: { applies: true, evidence: `git metadata is present but unreadable (${git.reason}), so whether ${range.label} changes documented code could not be observed` },
    };
  }
  const nothing = d => ({ emptyCause: 'nothing-of-this-kind', note: `Diff-Suspicion found no changed, documented code: ${d.evidence}.`, howToConfigure: NOTHING_HOW });
  if (git.status !== 'ok') {
    return { ...resultFromFindings([], { passed: 0, total: 0, applicable: false }), ...contractFields({ performed: 0, decide: () => ({ applies: false, evidence: 'the project is not a git repository, so there is no revision range to compare' }), empty: nothing }) };
  }

  const changedFiles = parseUnifiedDiff(range.diff()).filter(
    f => f.newPath && CODE_EXTENSIONS.test(f.newPath) && f.status !== 'deleted'
  );
  // Precompute removed-token sets; drop files whose change removed nothing.
  const changed = changedFiles
    .filter(f => removedTokens(f).size > 0) // cheap test first: most changes need no parser
    .map(f => semanticChange(range, f))
    .filter(Boolean)
    .map(f => ({ path: f.newPath, removed: removedTokens(f) }))
    .filter(f => f.removed.size > 0);

  if (changed.length === 0) {
    return { ...resultFromFindings([], { passed: 0, total: 0, applicable: false }), ...contractFields({ performed: 0, decide: () => ({ applies: false, evidence: `${range.label} changes no code file that removes tokens (${changedFiles.length} code file(s) changed, none with a semantic removal)` }), empty: nothing }) };
  }

  const docs = indexDocs(projectDir, config);
  if (docs.size === 0) {
    return { ...resultFromFindings([], { passed: 0, total: 0, applicable: false }), ...contractFields({ performed: 0, decide: () => ({ applies: false, evidence: `${range.label} changes ${changed.length} code file(s), but the project has no canonical or agent-instruction document to compare them with` }), empty: nothing }) };
  }

  const maxPerDoc = Number.isInteger(cfg.maxPerDoc) ? cfg.maxPerDoc : 5;
  const findings = [];
  let pairsChecked = 0;
  for (const [docName, doc] of docs) {
    // Collect this doc's suspect pairs, strongest overlap first, so a doc that
    // inventories many changed files (e.g. an API-route reference) is capped
    // with an elision note rather than flooding — the same discipline SPK008 uses.
    const hits = [];
    for (const cf of changed) {
      const ref = referenceKind(doc.lines, cf.path);
      if (!ref) continue; // signal 1: doc must reference the changed file (path|module)
      const { kind } = ref;
      pairsChecked++;
      // signal 2 is read where the doc names the file, not anywhere in it
      const { shared: rawShared } = tokenOverlap(referenceContext(doc, ref.lines), cf.removed);
      // signal 2: doc must share DOMAIN (non-generic) removed tokens
      const shared = rawShared.filter(t => !GENERIC_TOKENS.has(t));
      if (shared.length < minOverlap) continue;
      hits.push({ path: cf.path, kind, shared });
    }
    hits.sort((a, b) => b.shared.length - a.shared.length);
    for (const h of hits.slice(0, maxPerDoc)) {
      findings.push(mkFinding({
        code: 'DSP001',
        validator: 'diff-suspicion',
        severity: 'warn',
        confidence: 'low',
        message: `${docName} describes ${h.path} (${h.kind} ref), and overlaps old-side diff tokens: ${h.shared.slice(0, 5).join(', ')}${h.shared.length > 5 ? '…' : ''} or removed declaration names (${range.label}) — possible drift; review whether the documentation is affected.`,
        location: { file: docName },
        suggestion: {
          kind: 'review',
          text: `Re-read ${docName} against the current ${h.path}; the old-side tokens (${h.shared.slice(0, 8).join(', ')}) do not establish a semantic contradiction.`,
        },
      }));
    }
    if (hits.length > maxPerDoc) {
      findings.push(mkFinding({
        code: 'DSP001',
        validator: 'diff-suspicion',
        severity: 'warn',
        confidence: 'low',
        message: `${docName} references ${hits.length - maxPerDoc} more changed file(s) with old-side token overlap (${range.label}) — a broad change; review ${docName} as a whole.`,
        location: { file: docName },
        suggestion: { kind: 'review', text: `${docName} looks broadly affected by this change set — review it end-to-end rather than line by line.` },
      }));
    }
  }

  return {
    ...resultFromFindings(findings, {
      passed: pairsChecked - findings.length,
      total: pairsChecked,
      applicable: true,
    }),
    ...contractFields({
      performed: pairsChecked,
      found: findings.length > 0,
      ran: `${pairsChecked} (document, changed file) pair(s) compared over ${range.label}`,
      decide: () => ({ applies: false, evidence: `${range.label} changes ${changed.length} code file(s) with removed tokens, but none is named by a canonical or agent-instruction document` }),
      empty: nothing,
    }),
  };
}
