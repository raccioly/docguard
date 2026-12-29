/**
 * Code-Comment Integrity Scanner (specs/127-code-comment-integrity).
 *
 * Deterministic AST + diff-based checks for code comments:
 *   - CMT001: JSDoc/Python docstring @param drift against real function parameters
 *   - CMT002: AST-verified multi-line commented-out executable code blocks
 *   - CMT003: Untouched leading prose comment above a substantially modified function
 *   - CMT004: Opt-in `pointers-only` mode flagging narrative prose blocks in code
 *
 * @implements docguard.code-comment-integrity#FR-002
 * @implements docguard.code-comment-integrity#FR-003
 * @implements docguard.code-comment-integrity#FR-004
 * @implements docguard.code-comment-integrity#FR-005
 */

import { spawnSync } from 'node:child_process';
import { parseJsTs, parseJsTsStrict, walk } from './js-ast.mjs';
import { pythonCommand } from './py-ast.mjs';
import { realComments } from './anchor-tags.mjs';

const STRUCTURED_OR_PRAGMA_RE = /(?:@implements\b|@req\b|docguard:|\/\/\s*DRIFT:|#\s*DRIFT:|\bDRIFT:\s|\b(?:TODO|FIXME|HACK|XXX|WORKAROUND)\b(?:\([^)]*\))?\s*[:\-]|\bTEMP(?![A-Za-z])(?:\([^)]*\))?\s*[:\-]|eslint-(?:disable|enable|env)|prettier-ignore|@ts-(?:ignore|expect-error|nocheck|check)|\bnoqa\b|type:\s*ignore|pylint:|mypy:|nolint\b|#\[allow\(|SuppressWarnings|istanbul\s+ignore|c8\s+ignore|v8\s+ignore|biome-ignore|SPDX-License-Identifier|\bCopyright\b|\bLicensed\s+under\b)/i;

const SEPARATOR_LINE_RE = /^[\s\-_=*~─═#/*]+$/;

const EXECUTABLE_JS_STMT_TYPES = new Set([
  'VariableDeclaration',
  'FunctionDeclaration',
  'ClassDeclaration',
  'ImportDeclaration',
  'ExportNamedDeclaration',
  'ExportDefaultDeclaration',
  'IfStatement',
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'WhileStatement',
  'DoWhileStatement',
  'SwitchStatement',
  'TryStatement',
  'ReturnStatement',
  'ThrowStatement',
]);

function isExecutableJsStmt(stmt) {
  if (!stmt) return false;
  if (EXECUTABLE_JS_STMT_TYPES.has(stmt.type)) return true;
  if (stmt.type === 'ExpressionStatement') {
    const e = stmt.expression;
    if (!e) return false;
    return (
      e.type === 'AssignmentExpression'
      || e.type === 'CallExpression'
      || e.type === 'AwaitExpression'
      || e.type === 'NewExpression'
      || e.type === 'UpdateExpression'
    );
  }
  return false;
}

function stripJsDocFencesAndExamples(rawComment) {
  const lines = String(rawComment || '').split('\n');
  const out = [];
  let inFence = false;
  let inExample = false;
  for (const raw of lines) {
    const cleaned = raw.replace(/^\s*\*?\s?/, '');
    if (/^\s*(?:```|~~~)/.test(cleaned)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (/^\s*@example\b/.test(cleaned)) {
      inExample = true;
      continue;
    }
    if (inExample && /^\s*@[a-zA-Z]/.test(cleaned)) {
      inExample = false;
    }
    if (!inExample) out.push(cleaned);
  }
  return out.join('\n');
}

function parseJsDocParams(rawComment) {
  const body = stripJsDocFencesAndExamples(rawComment);
  const lines = body.split('\n');
  const tags = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Match @param {type} [name=default] or @param name or @param {type} opts.flag
    const m = line.match(/^\s*@param\s+(?:\{[^}]*\}\s+)?(\[)?([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)(?:\s*=[^\]]*)?\]?/);
    if (!m) continue;
    tags.push({ rawName: m[2], lineOffset: i });
  }
  return tags;
}

function collectObjectPatternKeys(pat) {
  const keys = new Set();
  let hasRest = false;
  for (const prop of pat.properties || []) {
    if (prop.type === 'RestElement') {
      hasRest = true;
      continue;
    }
    if (prop.type === 'ObjectProperty') {
      if (prop.key?.type === 'Identifier') keys.add(prop.key.name);
      else if (prop.key?.type === 'StringLiteral') keys.add(prop.key.value);
    }
  }
  return { keys, hasRest };
}

function extractJsParams(params) {
  const namedParams = new Set();
  const positional = [];
  for (let idx = 0; idx < (params || []).length; idx++) {
    let p = params[idx];
    if (p.type === 'AssignmentPattern') p = p.left;
    if (p.type === 'TSParameterProperty') {
      p = p.parameter;
      if (p.type === 'AssignmentPattern') p = p.left;
    }
    if (p.type === 'Identifier') {
      namedParams.add(p.name);
      positional.push({ kind: 'id', name: p.name });
    } else if (p.type === 'RestElement' && p.argument?.type === 'Identifier') {
      namedParams.add(p.argument.name);
      positional.push({ kind: 'rest', name: p.argument.name });
    } else if (p.type === 'ObjectPattern') {
      const obj = collectObjectPatternKeys(p);
      positional.push({ kind: 'object', ...obj });
    } else if (p.type === 'ArrayPattern') {
      positional.push({ kind: 'array' });
    } else {
      positional.push({ kind: 'other' });
    }
  }
  return { namedParams, positional };
}

function leadingCommentSpan(leadingComments) {
  if (!leadingComments || leadingComments.length === 0) return null;
  const last = leadingComments[leadingComments.length - 1];
  if (last.type === 'CommentBlock') {
    const raw = last.value || '';
    const lines = raw.split('\n').map(l => l.replace(/^\s*\*?\s?/, '').trim()).filter(l => l && !SEPARATOR_LINE_RE.test(l));
    return {
      startLine: last.loc.start.line,
      endLine: last.loc.end.line,
      text: raw,
      proseLineCount: lines.length,
      isJsDoc: raw.startsWith('*'),
      hasStructuredTag: STRUCTURED_OR_PRAGMA_RE.test(raw),
    };
  }
  // Group contiguous trailing CommentLine comments right before the declaration.
  const group = [last];
  for (let i = leadingComments.length - 2; i >= 0; i--) {
    const cur = leadingComments[i];
    if (cur.type !== 'CommentLine') break;
    if (group[0].loc.start.line - cur.loc.end.line <= 1) group.unshift(cur);
    else break;
  }
  const text = group.map(c => c.value).join('\n');
  const lines = group.map(c => c.value.trim()).filter(l => l && !SEPARATOR_LINE_RE.test(l));
  return {
    startLine: group[0].loc.start.line,
    endLine: group[group.length - 1].loc.end.line,
    text,
    proseLineCount: lines.length,
    isJsDoc: false,
    hasStructuredTag: STRUCTURED_OR_PRAGMA_RE.test(text),
  };
}

function collectJsFunctions(ast) {
  const functions = [];
  const seenNodes = new Set();

  function record(fnNode, name, exported, leadingComments) {
    if (!fnNode || !fnNode.loc || seenNodes.has(fnNode)) return;
    seenNodes.add(fnNode);
    const bodyLoc = fnNode.body?.loc || fnNode.loc;
    functions.push({
      name: name || '<anonymous>',
      startLine: fnNode.loc.start.line,
      endLine: fnNode.loc.end.line,
      bodyStartLine: bodyLoc.start.line,
      bodyEndLine: bodyLoc.end.line,
      exported: Boolean(exported),
      params: fnNode.params || [],
      leadingComments: leadingComments || [],
      leadingComment: leadingCommentSpan(leadingComments),
    });
  }

  for (const stmt of ast.program?.body || []) {
    const isExport = stmt.type === 'ExportNamedDeclaration' || stmt.type === 'ExportDefaultDeclaration';
    const decl = isExport ? stmt.declaration : stmt;
    const outerComments = stmt.leadingComments || [];

    if (!decl) continue;
    if (decl.type === 'FunctionDeclaration') {
      const comments = decl.leadingComments?.length ? decl.leadingComments : outerComments;
      record(decl, decl.id?.name, isExport, comments);
    } else if (decl.type === 'VariableDeclaration') {
      for (let i = 0; i < (decl.declarations || []).length; i++) {
        const d = decl.declarations[i];
        if (d.init && (d.init.type === 'ArrowFunctionExpression' || d.init.type === 'FunctionExpression')) {
          const comments = i === 0 ? (d.leadingComments?.length ? d.leadingComments : (decl.leadingComments?.length ? decl.leadingComments : outerComments)) : (d.leadingComments || []);
          record(d.init, d.id?.name, isExport, comments);
        }
      }
    } else if (decl.type === 'ClassDeclaration') {
      for (const m of decl.body?.body || []) {
        if ((m.type === 'ClassMethod' || m.type === 'ClassPrivateMethod') && m.kind !== 'constructor') {
          record(m, m.key?.name || m.key?.id?.name, isExport, m.leadingComments || []);
        }
      }
    }
  }

  // Also capture nested/unexported FunctionDeclaration or ClassMethod for CMT001/CMT003 coverage.
  walk(ast, (node) => {
    if (seenNodes.has(node)) return;
    if (node.type === 'FunctionDeclaration' && node.id?.name) {
      record(node, node.id.name, false, node.leadingComments || []);
    } else if ((node.type === 'ClassMethod' || node.type === 'ObjectMethod') && node.kind !== 'constructor') {
      record(node, node.key?.name, false, node.leadingComments || []);
    }
  });

  return functions;
}

function checkJsParamDrift(fn, relPath) {
  const findings = [];
  const last = fn.leadingComments?.[fn.leadingComments.length - 1];
  if (!last || last.type !== 'CommentBlock' || !last.value.startsWith('*')) return findings;

  const tags = parseJsDocParams(last.value);
  if (tags.length === 0) return findings;

  const { namedParams, positional } = extractJsParams(fn.params);
  // Dotted prefixes (e.g., `opts` from `@param opts.foo`) are allowed as parent aliases when an ObjectPattern exists.
  const dottedParents = new Set(
    tags.filter(t => t.rawName.includes('.')).map(t => t.rawName.split('.')[0])
  );
  const objectPatterns = positional.filter(p => p.kind === 'object');
  const hasAnyDestructured = positional.some(p => p.kind === 'object' || p.kind === 'array');

  let topLevelIndex = 0;
  for (const tag of tags) {
    if (tag.rawName.includes('.')) {
      const [parent, prop] = tag.rawName.split('.');
      if (namedParams.has(parent)) continue; // opaque parameter object; keys can't be refuted statically
      if (objectPatterns.length === 0) {
        findings.push({
          code: 'CMT001',
          file: relPath,
          line: last.loc.start.line + tag.lineOffset,
          functionName: fn.name,
          param: tag.rawName,
          message: `JSDoc @param '${tag.rawName}' on \`${fn.name}()\` does not match any parameter in the function signature.`,
        });
        continue;
      }
      const matchedAny = objectPatterns.some(pat => pat.hasRest || pat.keys.has(prop));
      if (!matchedAny) {
        findings.push({
          code: 'CMT001',
          file: relPath,
          line: last.loc.start.line + tag.lineOffset,
          functionName: fn.name,
          param: tag.rawName,
          message: `JSDoc @param '${tag.rawName}' on \`${fn.name}()\` references property '${prop}' not present in destructured parameter.`,
        });
      }
      continue;
    }

    const idx = topLevelIndex++;
    if (namedParams.has(tag.rawName)) continue;
    if (dottedParents.has(tag.rawName) && hasAnyDestructured) continue;
    // @implements docguard.destructured-param-names#FR-001
    // @implements docguard.destructured-param-names#FR-002
    // A destructured property documented by its bare name is in the signature; a rest element can hold any name.
    if (objectPatterns.some(pat => pat.hasRest || pat.keys.has(tag.rawName))) continue;
    if (positional[idx] && (positional[idx].kind === 'object' || positional[idx].kind === 'array')) continue;

    findings.push({
      code: 'CMT001',
      file: relPath,
      line: last.loc.start.line + tag.lineOffset,
      functionName: fn.name,
      param: tag.rawName,
      message: `JSDoc @param '${tag.rawName}' on \`${fn.name}()\` does not exist in function signature (${[...namedParams].join(', ') || 'no named params'}).`,
    });
  }
  return findings;
}

function looksLikeProse(lines) {
  let proseLines = 0;
  for (const raw of lines) {
    const t = raw.trim();
    if (!t) continue;
    if (/^[-*]\s+[A-Za-z]/.test(t)) proseLines++;
    else if (/[A-Za-z]{3,}\s+[A-Za-z]{2,}\s+[A-Za-z]{2,}.*\.$/.test(t) && !/[=();{}[\]]/.test(t)) proseLines++;
  }
  return proseLines >= Math.ceil(lines.filter(l => l.trim()).length / 2);
}

function detectJsCommentedOutCode(ast, relPath) {
  const findings = [];
  const comments = ast.comments || [];
  const candidates = [];

  for (let i = 0; i < comments.length; i++) {
    const c = comments[i];
    if (c.type === 'CommentBlock') {
      if (c.value.startsWith('*')) continue; // skip JSDoc
      const rawLines = c.value.split('\n').map(l => l.replace(/^\s*\*\s?/, ''));
      const nonEmpty = rawLines.filter(l => l.trim() && !SEPARATOR_LINE_RE.test(l));
      if (nonEmpty.length >= 3) {
        candidates.push({ startLine: c.loc.start.line, endLine: c.loc.end.line, lines: rawLines, raw: c.value });
      }
      continue;
    }
    // Group consecutive CommentLine entries with at most 0 blank lines between them.
    const group = [c];
    while (i + 1 < comments.length && comments[i + 1].type === 'CommentLine' && comments[i + 1].loc.start.line - group[group.length - 1].loc.end.line <= 1) {
      group.push(comments[++i]);
    }
    const rawLines = group.map(g => g.value);
    const nonEmpty = rawLines.filter(l => l.trim() && !SEPARATOR_LINE_RE.test(l));
    if (nonEmpty.length >= 3) {
      candidates.push({
        startLine: group[0].loc.start.line,
        endLine: group[group.length - 1].loc.end.line,
        lines: rawLines,
        raw: rawLines.join('\n'),
      });
    }
  }

  for (const cand of candidates) {
    if (STRUCTURED_OR_PRAGMA_RE.test(cand.raw)) continue;
    if (/@example\b|```|~~~/.test(cand.raw)) continue;
    if (looksLikeProse(cand.lines)) continue;
    let attemptLines = cand.lines;
    let reportLine = cand.startLine;
    let parsed = parseJsTsStrict(attemptLines.join('\n'), relPath);
    if ((!parsed.ok || !parsed.ast?.program?.body) && cand.lines.filter(l => l.trim()).length >= 4) {
      attemptLines = cand.lines.slice(1);
      reportLine = cand.startLine + 1;
      parsed = parseJsTsStrict(attemptLines.join('\n'), relPath);
    }
    if (!parsed.ok || !parsed.ast?.program?.body) continue;
    const execStmts = parsed.ast.program.body.filter(isExecutableJsStmt);
    if (execStmts.length >= 2) {
      findings.push({
        code: 'CMT002',
        file: relPath,
        line: reportLine,
        endLine: cand.endLine,
        message: `Commented-out code block (${attemptLines.filter(l => l.trim()).length} lines, ${execStmts.length} statements) at lines ${reportLine}–${cand.endLine}; remove dead code or rely on git history.`,
      });
    }
  }
  return findings;
}

/**
 * Scan a JS/TS file for CMT001, CMT002, and function metadata (used by CMT003/CMT004).
 */
export function scanJsTsCodeComments(content, relPath) {
  const parsed = parseJsTs(content, relPath);
  if (!parsed.ok || !parsed.ast || (parsed.ast.errors && parsed.ast.errors.length > 0)) {
    return { parsed: false, tier: 'regex-fallback', cmt001: [], cmt002: [], functions: [] };
  }
  const functions = collectJsFunctions(parsed.ast);
  const cmt001 = [];
  for (const fn of functions) {
    cmt001.push(...checkJsParamDrift(fn, relPath));
  }
  const cmt002 = detectJsCommentedOutCode(parsed.ast, relPath);
  return { parsed: true, tier: 'js-ast', cmt001, cmt002, functions };
}

// ── Python batched AST scanner (CMT001, CMT002, functions for CMT003/CMT004) ──

const PY_COMMENT_SCANNER = `
import ast, json, re, sys, textwrap

PAYLOAD = json.loads(sys.stdin.read() or "[]")
STRUCTURED_RE = re.compile(r"(?:@implements\\b|@req\\b|docguard:|DRIFT:|\\b(?:TODO|FIXME|HACK|XXX|WORKAROUND)\\b\\s*[:\\-]|\\bnoqa\\b|type:\\s*ignore|pylint:|mypy:|SPDX-License-Identifier|Copyright)", re.I)
SPHINX_PARAM_RE = re.compile(r"^\\s*:param(?:\\s+[^:]+)?\\s+([A-Za-z_][\\w]*)\\s*:", re.M)
GOOGLE_HEADER_RE = re.compile(r"^\\s*(?:Args|Parameters)\\s*:\\s*$")
GOOGLE_ENTRY_RE = re.compile(r"^(\\s+)([A-Za-z_][\\w]*)(?:\\s*\\([^)]*\\))?\\s*:")

EXEC_TYPES = (
    ast.Assign, ast.AnnAssign, ast.AugAssign,
    ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef,
    ast.Import, ast.ImportFrom, ast.If, ast.For, ast.AsyncFor,
    ast.While, ast.With, ast.AsyncWith, ast.Try, ast.Return, ast.Raise,
)

def is_exec(stmt):
    if isinstance(stmt, EXEC_TYPES):
        return True
    if isinstance(stmt, ast.Expr) and isinstance(stmt.value, ast.Call):
        return True
    return False

def parse_doc_params(doc):
    found = []
    if not doc:
        return found
    for m in SPHINX_PARAM_RE.finditer(doc):
        found.append(m.group(1))
    lines = doc.splitlines()
    in_args = False
    base_indent = None
    for line in lines:
        if GOOGLE_HEADER_RE.match(line):
            in_args = True
            base_indent = None
            continue
        if in_args:
            if not line.strip():
                continue
            indent = len(line) - len(line.lstrip())
            if base_indent is None:
                m = GOOGLE_ENTRY_RE.match(line)
                if not m:
                    in_args = False
                    continue
                base_indent = indent
                found.append(m.group(2))
                continue
            if indent < base_indent:
                in_args = False
                continue
            if indent == base_indent:
                m = GOOGLE_ENTRY_RE.match(line)
                if m:
                    found.append(m.group(2))
                else:
                    in_args = False
    return found

def comment_blocks(src):
    lines = src.splitlines()
    blocks = []
    i = 0
    while i < len(lines):
        s = lines[i].lstrip()
        if s.startswith("#"):
            start = i + 1
            group = []
            while i < len(lines) and lines[i].lstrip().startswith("#"):
                group.append(lines[i].lstrip()[1:])
                i += 1
            blocks.append((start, i, group))
        else:
            i += 1
    return blocks

out = {}
for item in PAYLOAD:
    path = item["path"]
    src = item["content"]
    try:
        tree = ast.parse(src)
    except Exception:
        out[path] = {"parsed": False, "cmt001": [], "cmt002": [], "functions": []}
        continue

    blocks = comment_blocks(src)
    block_by_end = {end: (start, end, grp) for start, end, grp in blocks}

    cmt001 = []
    functions = []
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            args = node.args
            params = set()
            for a in list(getattr(args, "posonlyargs", [])) + list(args.args) + list(args.kwonlyargs):
                params.add(a.arg)
            if args.vararg:
                params.add(args.vararg.arg)
            has_kwarg = args.kwarg is not None
            if args.kwarg:
                params.add(args.kwarg.arg)
            doc = ast.get_docstring(node, clean=True)
            if doc and not has_kwarg:
                for p in parse_doc_params(doc):
                    if p in ("self", "cls"):
                        continue
                    if p not in params:
                        cmt001.append({
                            "code": "CMT001",
                            "file": path,
                            "line": node.lineno,
                            "functionName": node.name,
                            "param": p,
                            "message": f"Python docstring parameter '{p}' on \`{node.name}()\` does not exist in signature.",
                        })
            leading = block_by_end.get(node.lineno - 1)
            leading_info = None
            if leading:
                text = "\\n".join(leading[2])
                non_empty = [l.strip() for l in leading[2] if l.strip()]
                leading_info = {
                    "startLine": leading[0],
                    "endLine": leading[1],
                    "proseLineCount": len(non_empty),
                    "hasStructuredTag": bool(STRUCTURED_RE.search(text)),
                }
            elif doc and isinstance(node.body[0], ast.Expr):
                dnode = node.body[0]
                dlines = [l.strip() for l in doc.splitlines() if l.strip()]
                leading_info = {
                    "startLine": dnode.lineno,
                    "endLine": getattr(dnode, "end_lineno", dnode.lineno),
                    "proseLineCount": len(dlines),
                    "hasStructuredTag": bool(STRUCTURED_RE.search(doc)),
                }
            body_start = node.body[0].lineno if node.body else node.lineno
            body_end = getattr(node, "end_lineno", node.lineno)
            functions.append({
                "name": node.name,
                "startLine": node.lineno,
                "endLine": body_end,
                "bodyStartLine": body_start,
                "bodyEndLine": body_end,
                "exported": not node.name.startswith("_") and node.col_offset == 0,
                "leadingComment": leading_info,
            })

    cmt002 = []
    for start, end, grp in blocks:
        non_empty = [l for l in grp if l.strip()]
        if len(non_empty) < 3:
            continue
        raw = "\\n".join(grp)
        if STRUCTURED_RE.search(raw) or "\`\`\`" in raw:
            continue
        dedented = textwrap.dedent("\\n".join(l[1:] if l.startswith(" ") else l for l in grp))
        btree = None
        report_start = start
        try:
            btree = ast.parse(dedented)
        except Exception:
            if len(non_empty) >= 4:
                try:
                    sub = grp[1:]
                    btree = ast.parse(textwrap.dedent("\\n".join(l[1:] if l.startswith(" ") else l for l in sub)))
                    report_start = start + 1
                except Exception:
                    btree = None
        if btree is None:
            continue
        execs = [s for s in btree.body if is_exec(s)]
        if len(execs) >= 2:
            cmt002.append({
                "code": "CMT002",
                "file": path,
                "line": report_start,
                "endLine": end,
                "message": f"Commented-out Python code block ({len(non_empty)} lines, {len(execs)} statements) at lines {report_start}-{end}; remove dead code or rely on git history.",
            })

    out[path] = {"parsed": True, "cmt001": cmt001, "cmt002": cmt002, "functions": functions}

print(json.dumps(out))
`;

/**
 * Batch-scan Python files via the interpreter's `ast` module.
 */
export function scanPythonCodeCommentsBatch(fileEntries) {
  const cmd = pythonCommand();
  const results = new Map();
  if (!cmd || !fileEntries || fileEntries.length === 0) {
    return { available: Boolean(cmd), results };
  }
  const r = spawnSync(cmd, ['-c', PY_COMMENT_SCANNER], {
    input: JSON.stringify(fileEntries.map(({ relPath, content }) => ({ path: relPath, content }))),
    encoding: 'utf8',
    timeout: 15000,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (r.status !== 0 || !r.stdout) {
    return { available: false, results };
  }
  try {
    const parsed = JSON.parse(r.stdout);
    for (const [k, v] of Object.entries(parsed)) results.set(k, v);
    return { available: true, results };
  } catch {
    return { available: false, results };
  }
}

/**
 * CMT003: Detect functions whose signature or >= minBodyChangeRatio of body lines
 * changed in the diff while their leading prose comment remained untouched.
 */
export function detectStaleChangedComments(functions, changedLinesSet, relPath, options = {}) {
  const minProseLines = Number.isInteger(options.minProseLines) ? options.minProseLines : 4;
  const minBodyChangeRatio = typeof options.minBodyChangeRatio === 'number' ? options.minBodyChangeRatio : 0.3;
  const findings = [];
  if (!functions || !changedLinesSet || changedLinesSet.size === 0) return findings;

  for (const fn of functions) {
    const lc = fn.leadingComment;
    if (!lc || lc.hasStructuredTag || lc.proseLineCount < minProseLines) continue;

    let commentTouched = false;
    for (let l = lc.startLine; l <= lc.endLine; l++) {
      if (changedLinesSet.has(l)) { commentTouched = true; break; }
    }
    if (commentTouched) continue;

    const signatureChanged = changedLinesSet.has(fn.startLine);
    let bodyChanged = 0;
    const bodyTotal = Math.max(1, fn.bodyEndLine - fn.bodyStartLine + 1);
    for (let l = fn.bodyStartLine; l <= fn.bodyEndLine; l++) {
      if (changedLinesSet.has(l)) bodyChanged++;
    }
    const ratio = bodyChanged / bodyTotal;
    if (signatureChanged || (bodyChanged >= 3 && ratio >= minBodyChangeRatio)) {
      findings.push({
        code: 'CMT003',
        file: relPath,
        line: lc.startLine,
        functionName: fn.name,
        message: `Function \`${fn.name}()\` changed (${signatureChanged ? 'signature updated' : `${bodyChanged}/${bodyTotal} body lines modified`}) while its ${lc.proseLineCount}-line leading comment (lines ${lc.startLine}–${lc.endLine}) stayed untouched.`,
      });
    }
  }
  return findings;
}

/**
 * CMT004: Opt-in `pointers-only` mode — flag narrative prose blocks (>= minProseLines)
 * while preserving structured pointers, pragmas, license headers, and optional exported docstrings.
 */
export function scanPointersOnlyComments(content, relPath, options = {}) {
  const minProseLines = Number.isInteger(options.minProseLines) ? options.minProseLines : 3;
  const allowExportedDocstrings = options.allowExportedDocstrings !== false;
  const exportedCommentLines = new Set();
  if (allowExportedDocstrings && Array.isArray(options.functions)) {
    for (const fn of options.functions) {
      if (fn.exported && fn.leadingComment) {
        for (let l = fn.leadingComment.startLine; l <= fn.leadingComment.endLine; l++) {
          exportedCommentLines.add(l);
        }
      }
    }
  }

  const rawComments = realComments(content, relPath);
  if (!rawComments || rawComments.length === 0) return [];

  // Normalize single-line comments vs multi-line block comments into contiguous blocks.
  const blocks = [];
  for (const c of rawComments) {
    const rawLines = String(c.text || '').split('\n');
    const endLine = c.line + rawLines.length - 1;
    const isMultiLine = rawLines.length > 1;
    const prev = blocks[blocks.length - 1];
    if (!isMultiLine && prev && !prev.isMultiLine && c.line - prev.endLine <= 1) {
      prev.endLine = endLine;
      prev.lines.push(...rawLines);
      prev.raw += `\n${c.text}`;
    } else {
      blocks.push({ startLine: c.line, endLine, isMultiLine, lines: [...rawLines], raw: c.text });
    }
  }

  const findings = [];
  for (const b of blocks) {
    if (STRUCTURED_OR_PRAGMA_RE.test(b.raw)) continue;
    let inExportedDocstring = false;
    for (let l = b.startLine; l <= b.endLine; l++) {
      if (exportedCommentLines.has(l)) { inExportedDocstring = true; break; }
    }
    if (inExportedDocstring) continue;

    const nonEmpty = b.lines
      .map(l => l.replace(/^\s*\*?\s?/, '').trim())
      .filter(l => l && !SEPARATOR_LINE_RE.test(l));
    if (nonEmpty.length < minProseLines) continue;

    findings.push({
      code: 'CMT004',
      file: relPath,
      line: b.startLine,
      endLine: b.endLine,
      message: `Narrative comment block (${nonEmpty.length} lines) at lines ${b.startLine}–${b.endLine} under \`pointers-only\` mode; move behavioral prose to canonical docs and leave an \`@implements <spec>#<REQ>\` pointer.`,
    });
  }
  return findings;
}
