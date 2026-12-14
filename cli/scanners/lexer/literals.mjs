/**
 * Per-language literal, comment, heredoc, and preprocessor step scanners
 * for the pattern-tier lexer.
 *
 * Extracted from cli/scanners/pattern-lexer.mjs (specs/120-fast-core-and-architecture).
 * @implements docguard.fast-core-and-architecture#FR-006 {scope=file}
 */

export const NL = 10;
const UNI_START = /[\p{L}\p{Nl}]/u;
const UNI_PART = /[\p{L}\p{Nl}\p{Mn}\p{Mc}\p{Nd}\p{Pc}]/u;
export const isDigit = c => c >= 48 && c <= 57;
export const isHex = c => isDigit(c) || (c >= 97 && c <= 102) || (c >= 65 && c <= 70);
export function isIdStart(c) {
  return (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || c === 95 || c === 36
    || (c > 127 && UNI_START.test(String.fromCharCode(c)));
}
export function isIdPart(c) {
  return isIdStart(c) || isDigit(c) || (c > 127 && UNI_PART.test(String.fromCharCode(c)));
}
export function isSpace(c) {
  return c === 32 || c === 9 || c === NL || c === 13 || c === 11 || c === 12
    || c === 0xA0 || c === 0xFEFF || c === 0x2028 || c === 0x2029;
}

function lineEnd(S, i) {
  const j = S.src.indexOf('\n', i);
  return j < 0 ? S.n : j;
}

function atLineStart(S, i) {
  let j = i - 1;
  while (j >= 0 && (S.src[j] === ' ' || S.src[j] === '\t')) j--;
  return j < 0 || S.src[j] === '\n';
}

function lineComment(S, i, open, kind = 'line') {
  const e = lineEnd(S, i);
  return S.comment(kind, i, e, S.src.slice(i + open, e).replace(/\r$/, ''));
}

/** End of a `/* … *\/` comment opened at `i`; nested when the language nests them. */
function blockEnd(S, i, nested) {
  const { src, n } = S;
  let depth = 1;
  let j = i + 2;
  while (j < n) {
    const c = src.charCodeAt(j);
    if (c === 42 && src.charCodeAt(j + 1) === 47) {
      j += 2;
      if (--depth === 0) return j;
      continue;
    }
    if (nested && c === 47 && src.charCodeAt(j + 1) === 42) { depth++; j += 2; continue; }
    j++;
  }
  S.fail('unterminated block comment', i);
  return n;
}

/** Body of a block comment: delimiters removed, and the ` * ` that leads each later line. */
function stripBlock(body) {
  return body.split('\n')
    .map((l, k) => (k === 0 ? l : l.replace(/^\s*\*(?!\/)\s?/, '')).replace(/\s+$/, ''))
    .join('\n');
}

function blockComment(S, i, nested) {
  const e = blockEnd(S, i, nested);
  const raw = S.src.slice(i, e);
  const doc = /^\/\*[*!](?![*/])/.test(raw);
  const closed = raw.length >= 4 && raw.endsWith('*/');
  return S.comment(doc ? 'doc' : 'block', i, e, stripBlock(raw.slice(doc ? 3 : 2, closed ? -2 : undefined)));
}

/** A C-family comment at `i`, recorded; -1 when none starts there. */
function cComment(S, i, { nested = false, docLines = false } = {}) {
  const { src } = S;
  if (src.charCodeAt(i) !== 47) return -1;
  const d = src.charCodeAt(i + 1);
  if (d === 47) {
    if (docLines && (src[i + 2] === '!' || (src[i + 2] === '/' && src[i + 3] !== '/'))) return lineComment(S, i, 3, 'doc');
    return lineComment(S, i, 2);
  }
  if (d === 42) return blockComment(S, i, nested);
  return -1;
}

/** End of a C-family comment at `j` without recording it (inside interpolation holes). */
function skipComment(S, j, nested) {
  const { src } = S;
  if (src[j] !== '/') return -1;
  if (src[j + 1] === '/') return lineEnd(S, j);
  if (src[j + 1] === '*') return blockEnd(S, j, nested);
  return -1;
}

/**
 * End of a quoted literal whose opening delimiter `open` starts at `i`.
 * `esc`: backslash escapes the next character. `multi`: may span lines.
 * `hole(j)`: index after an interpolation hole starting at `j`, or -1.
 */
function quoted(S, i, open, { close = open, esc = true, multi = false, hole = null } = {}) {
  const { src, n } = S;
  const c0 = close.charCodeAt(0);
  let j = i + open.length;
  while (j < n) {
    const c = src.charCodeAt(j);
    if (esc && c === 92) { j += 2; continue; }
    if (c === c0 && src.startsWith(close, j)) return j + close.length;
    if (c === NL && !multi) { S.fail('unterminated string', i); return j; }
    if (hole) {
      const k = hole(j);
      if (k > j) { j = k; continue; }
    }
    j++;
  }
  S.fail('unterminated string', i);
  return n;
}

/** Index after the `close` that balances the `open` at `i`; `inner(j)` skips nested literals and comments. */
function balanced(S, i, open, close, inner) {
  const { src, n } = S;
  let depth = 0;
  let j = i;
  while (j < n) {
    if (j > i) {
      const k = inner(j);
      if (k > j) { j = k; continue; }
    }
    const ch = src[j];
    if (ch === open) depth++;
    else if (ch === close && --depth === 0) return j + 1;
    j++;
  }
  S.fail('unterminated interpolation', i);
  return n;
}

/** `\` + newline: the line continues (Python, Ruby). */
function continuation(S, i) {
  const { src } = S;
  if (src[i] !== '\\') return -1;
  if (src[i + 1] === '\n') { S.cont.add(S.line(i)); return i + 2; }
  if (src[i + 1] === '\r' && src[i + 2] === '\n') { S.cont.add(S.line(i)); return i + 3; }
  return -1;
}

/** A `` `name` `` identifier (Kotlin, Swift). */
function backtickId(S, i) {
  const e = S.src.indexOf('`', i + 1);
  if (e < 0 || e > lineEnd(S, i)) {
    S.fail('unterminated backtick identifier', i);
    S.token('punct', i, i + 1);
    return i + 1;
  }
  S.token('id', i, e + 1);
  return e + 1;
}

/**
 * A preprocessor directive (C, C++, C#) as one token, including its
 * backslash-continued lines, so a `{` in `#define X {` cannot unbalance the
 * file. A block comment inside it is recorded and left out of the token's
 * text; a `//` comment ends it.
 */
function directiveLine(S, i) {
  const { src, n } = S;
  let j = i + 1;
  let text = '';
  let from = i;
  while (j < n) {
    const c = src[j];
    if (c === '\\' && (src[j + 1] === '\n' || (src[j + 1] === '\r' && src[j + 2] === '\n'))) { j += src[j + 1] === '\r' ? 3 : 2; continue; }
    if (c === '\n') break;
    if (c === '/' && src[j + 1] === '/') break;
    if (c === '/' && src[j + 1] === '*') {
      text += `${src.slice(from, j)} `;
      j = blockComment(S, j, false);
      from = j;
      continue;
    }
    if (c === '"' || c === "'") {
      // a string or character literal; `#error don't` has no closing quote and is plain text
      let k = j + 1;
      while (k < n && src[k] !== c && src[k] !== '\n') k += src[k] === '\\' ? 2 : 1;
      j = src[k] === c ? k + 1 : j + 1;
      continue;
    }
    j++;
  }
  let e = j;
  while (e > from && isSpace(src.charCodeAt(e - 1))) e--;
  text += src.slice(from, e);
  const tok = S.token('punct', i, Math.max(e, i + 1), { pp: true });
  tok.v = text.replace(/\\\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  return Math.max(j, i + 1);
}

// ── Literal forms per language ───────────────────────────────────────────────
//
// Each `step(S, i)` consumes a comment or literal starting at `i` and returns
// the index after it, or -1 so the generic reader takes over. A `*Literal`
// function only measures (it is reused inside interpolation holes).

const JS_REGEX_AFTER = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);

const JS_CONTROL_PAREN = new Set(['if', 'while', 'for', 'with']);

function isControlParenClose(tokens) {
  if (!Array.isArray(tokens) || tokens.length < 2) return false;
  let depth = 0;
  for (let i = tokens.length - 1; i >= 0; i--) {
    const tok = tokens[i];
    if (tok.t !== 'punct') continue;
    if (tok.v === ')') depth++;
    else if (tok.v === '(') {
      depth--;
      if (depth === 0) {
        const before = tokens[i - 1];
        return !!before && before.t === 'id' && JS_CONTROL_PAREN.has(before.v);
      }
    }
  }
  return false;
}

function regexAllowed(prev, tokens) {
  if (!prev) return true;
  if (prev.t === 'num' || prev.t === 'str') return false;
  if (prev.t === 'id') return JS_REGEX_AFTER.has(prev.v);
  if (prev.v === ')') return isControlParenClose(tokens);
  return prev.v !== ']';  // after `}` a block ended more often than an object literal
}

function jsRegex(S, i) {
  const { src, n } = S;
  if (src[i + 1] === '/' || src[i + 1] === '*') return -1;
  let j = i + 1;
  let inClass = false;
  while (j < n) {
    const c = src[j];
    if (c === '\n' || c === '\r') return -1;  // not a regex: `/` is division
    if (c === '\\') { j += 2; continue; }
    if (c === '[') inClass = true;
    else if (c === ']') inClass = false;
    else if (c === '/' && !inClass) {
      j++;
      while (j < n && isIdPart(src.charCodeAt(j))) j++;
      return j;
    }
    j++;
  }
  return -1;
}

function jsLiteral(S, i, nested) {
  const c = S.src[i];
  if (c === '"' || c === "'") return quoted(S, i, c);
  if (c === '`') {
    return quoted(S, i, '`', {
      multi: true,
      hole: j => (S.src[j] === '$' && S.src[j + 1] === '{' ? balanced(S, j + 1, '{', '}', jsInner(S)) : -1),
    });
  }
  if (c === '/' && !nested) return jsRegex(S, i);
  return -1;
}

/** Inside `${…}` there are no tokens yet, so a regex is told from division by the character before it. */
function regexAllowedAt(S, j) {
  const { src } = S;
  let q = j - 1;
  while (q >= 0 && isSpace(src.charCodeAt(q))) q--;
  if (q < 0 || '(,=:[!&|?{};+-*%<>~^'.includes(src[q])) return true;
  let w = q;
  while (w >= 0 && isIdPart(src.charCodeAt(w))) w--;
  return w < q && JS_REGEX_AFTER.has(src.slice(w + 1, q + 1));
}
const jsInner = S => j => {
  const k = skipComment(S, j, false);
  if (k >= 0) return k;
  if (S.src[j] === '/' && regexAllowedAt(S, j)) {
    const r = jsRegex(S, j);
    if (r > j) return r;
  }
  return jsLiteral(S, j, true);
};

function jsStep(S, i) {
  if (i === 0 && S.src.startsWith('#!')) return lineComment(S, 0, 2);
  const k = cComment(S, i);
  if (k >= 0) return k;
  if (S.src[i] === '/' && !regexAllowed(S.last(), S.tokens)) return -1;
  const e = jsLiteral(S, i, false);
  if (e < 0) return -1;
  S.token('str', i, e);
  return e;
}

const PY_QUOTE = /([rRbBuUfFtT]{0,2})('''|"""|'|")/y;
const PY_PREFIX = /^(?:|r|u|b|f|t|br|rb|fr|rf|tr|rt)$/;

function pyLiteral(S, i) {
  const { src } = S;
  const c = src.charCodeAt(i);
  if (c !== 34 && c !== 39 && !/[rRbBuUfFtT]/.test(src[i])) return -1;
  PY_QUOTE.lastIndex = i;
  const m = PY_QUOTE.exec(src);
  if (!m || !PY_PREFIX.test(m[1].toLowerCase())) return -1;
  const fmt = /[fFtT]/.test(m[1]);
  const hole = fmt ? j => {
    if (src[j] !== '{') return -1;
    if (src[j + 1] === '{') return j + 2;
    return balanced(S, j, '{', '}', k => pyLiteral(S, k));
  } : null;
  return quoted(S, i + m[1].length, m[2], { multi: m[2].length === 3, hole });
}

function pyStep(S, i) {
  if (S.src[i] === '#') return lineComment(S, i, 1);
  const k = continuation(S, i);
  if (k >= 0) return k;
  const e = pyLiteral(S, i);
  if (e < 0) return -1;
  S.token('str', i, e);
  return e;
}

function goStep(S, i) {
  const k = cComment(S, i);
  if (k >= 0) return k;
  const c = S.src[i];
  let e = -1;
  if (c === '"' || c === "'") e = quoted(S, i, c);
  else if (c === '`') e = quoted(S, i, '`', { esc: false, multi: true });
  if (e < 0) return -1;
  S.token('str', i, e);
  return e;
}

const RUST_RAW = /[bc]?r(#*)"/y;
const RUST_CHAR = /'(?:\\(?:x[0-9a-fA-F]{2}|u\{[0-9a-fA-F_]{1,6}\}|[nrt0\\'"])|[^'\\\n\r])'/uy;

function rustChar(S, i) {
  RUST_CHAR.lastIndex = i;
  const m = RUST_CHAR.exec(S.src);
  return m ? i + m[0].length : -1;
}

function rustLiteral(S, i) {
  const { src } = S;
  const c = src[i];
  if (c === 'r' || c === 'b' || c === 'c') {
    RUST_RAW.lastIndex = i;
    const m = RUST_RAW.exec(src);
    if (m) return quoted(S, i + m[0].length - 1, '"', { close: `"${m[1]}`, esc: false, multi: true });
    if ((c === 'b' || c === 'c') && src[i + 1] === '"') return quoted(S, i + 1, '"', { multi: true });
    if (c === 'b' && src[i + 1] === "'") return rustChar(S, i + 1);
    return -1;
  }
  if (c === '"') return quoted(S, i, '"', { multi: true });
  if (c === "'") return rustChar(S, i);
  return -1;
}

function rustStep(S, i) {
  const k = cComment(S, i, { nested: true, docLines: true });
  if (k >= 0) return k;
  const { src, n } = S;
  const e = rustLiteral(S, i);
  if (e >= 0) { S.token('str', i, e); return e; }
  // a lifetime or loop label (`'a`, `'static`): what is left of a `'` that is not a char literal
  if (src[i] === "'" && isIdStart(src.charCodeAt(i + 1))) {
    let j = i + 2;
    while (j < n && isIdPart(src.charCodeAt(j))) j++;
    S.token('id', i, j);
    return j;
  }
  // a raw identifier: r#type
  if (src[i] === 'r' && src[i + 1] === '#' && isIdStart(src.charCodeAt(i + 2))) {
    let j = i + 3;
    while (j < n && isIdPart(src.charCodeAt(j))) j++;
    S.token('id', i, j);
    return j;
  }
  return -1;
}

function javaStep(S, i) {
  const k = cComment(S, i);
  if (k >= 0) return k;
  const { src } = S;
  let e = -1;
  if (src.startsWith('"""', i)) e = quoted(S, i, '"""', { multi: true });
  else if (src[i] === '"' || src[i] === "'") e = quoted(S, i, src[i]);
  if (e < 0) return -1;
  S.token('str', i, e);
  return e;
}

function ktLiteral(S, i) {
  const { src } = S;
  const hole = j => (src[j] === '$' && src[j + 1] === '{' ? balanced(S, j + 1, '{', '}', ktInner(S)) : -1);
  if (src.startsWith('"""', i)) {
    let e = quoted(S, i, '"""', { esc: false, multi: true, hole });
    while (src[e] === '"') e++;  // `""""` closes on the last quote of the run
    return e;
  }
  if (src[i] === '"') return quoted(S, i, '"', { hole });
  if (src[i] === "'") return quoted(S, i, "'");
  return -1;
}
const ktInner = S => j => { const k = skipComment(S, j, true); return k >= 0 ? k : ktLiteral(S, j); };

function ktStep(S, i) {
  const k = cComment(S, i, { nested: true });
  if (k >= 0) return k;
  if (S.src[i] === '`') return backtickId(S, i);
  const e = ktLiteral(S, i);
  if (e < 0) return -1;
  S.token('str', i, e);
  return e;
}

/** C# strings: regular, verbatim `@"…"`, interpolated `$"…{x}…"` (and `$@`/`@$`), raw `"""…"""`. */
function csLiteral(S, i) {
  const { src, n } = S;
  const c = src[i];
  if (c === "'") return quoted(S, i, "'");
  if (c !== '"' && c !== '$' && c !== '@') return -1;
  let j = i;
  let dollars = 0;
  let verbatim = false;
  while (src[j] === '$') { dollars++; j++; }
  if (src[j] === '@') {
    verbatim = true;
    j++;
    while (src[j] === '$') { dollars++; j++; }
  }
  if (src[j] !== '"') return -1;
  if (src.startsWith('"""', j)) {
    let q = 3;
    while (src[j + q] === '"') q++;
    const close = src.indexOf('"'.repeat(q), j + q);
    if (close < 0) { S.fail('unterminated raw string', i); return n; }
    return close + q;
  }
  const hole = dollars ? k => {
    if (src[k] !== '{') return -1;
    if (src[k + 1] === '{') return k + 2;
    return balanced(S, k, '{', '}', csInner(S));
  } : null;
  if (!verbatim) return quoted(S, j, '"', { hole });
  let k = j + 1;
  while (k < n) {
    if (src[k] === '"') {
      if (src[k + 1] === '"') { k += 2; continue; }
      return k + 1;
    }
    if (hole) {
      const h = hole(k);
      if (h > k) { k = h; continue; }
    }
    k++;
  }
  S.fail('unterminated string', i);
  return n;
}
const csInner = S => j => { const k = skipComment(S, j, false); return k >= 0 ? k : csLiteral(S, j); };

function csStep(S, i) {
  if (S.src[i] === '#' && atLineStart(S, i)) return directiveLine(S, i);
  const k = cComment(S, i, { docLines: true });
  if (k >= 0) return k;
  const e = csLiteral(S, i);
  if (e < 0) return -1;
  S.token('str', i, e);
  return e;
}

/** Swift strings: `"…\(x)…"`, `"""…"""`, raw `#"…\#(x)…"#`, and `#/regex/#`. */
function swiftLiteral(S, i) {
  const { src, n } = S;
  let j = i;
  let hashes = 0;
  while (src[j] === '#') { hashes++; j++; }
  if (hashes > 0 && src[j] === '/') {
    const close = `/${'#'.repeat(hashes)}`;
    const k = src.indexOf(close, j + 1);
    if (k < 0) { S.fail('unterminated regex', i); return n; }
    return k + close.length;
  }
  if (src[j] !== '"') return -1;
  const multi = src.startsWith('"""', j);
  const quote = multi ? '"""' : '"';
  const close = quote + '#'.repeat(hashes);
  const esc = `\\${'#'.repeat(hashes)}`;
  let k = j + quote.length;
  while (k < n) {
    if (src.startsWith(esc, k)) {
      const after = k + esc.length;
      if (src[after] === '(') { k = balanced(S, after, '(', ')', swiftInner(S)); continue; }
      k = after + 1;
      continue;
    }
    if (src.startsWith(close, k)) return k + close.length;
    if (src[k] === '\n' && !multi) { S.fail('unterminated string', i); return k; }
    k++;
  }
  S.fail('unterminated string', i);
  return n;
}
const swiftInner = S => j => { const k = skipComment(S, j, true); return k >= 0 ? k : swiftLiteral(S, j); };

function swiftStep(S, i) {
  const k = cComment(S, i, { nested: true, docLines: true });
  if (k >= 0) return k;
  const c = S.src[i];
  if (c === '`') return backtickId(S, i);
  if (c !== '"' && c !== '#') return -1;
  const e = swiftLiteral(S, i);
  if (e < 0) return -1;
  S.token('str', i, e);
  return e;
}

const PHP_OPEN = /<\?(?:php\b|=)?/gi;
const PHP_HEREDOC = /<<<[ \t]*(["']?)([A-Za-z_]\w*)\1\r?\n/y;

/** Text before the first `<?php` is inline HTML: one literal, so its braces do not count. */
function phpStart(S) {
  PHP_OPEN.lastIndex = 0;
  const m = PHP_OPEN.exec(S.src);
  if (!m) {
    if (S.n) S.token('str', 0, S.n, { html: true });
    return S.n;
  }
  const after = m.index + m[0].length;
  if (m.index > 0) S.token('str', 0, after, { html: true });
  return after;
}

/** `?> … <?php`: inline HTML between PHP blocks, as one literal. */
function phpHtml(S, i) {
  PHP_OPEN.lastIndex = i + 2;
  const m = PHP_OPEN.exec(S.src);
  const e = m ? m.index + m[0].length : S.n;
  S.token('str', i, e, { html: true });
  return e;
}

function phpLiteral(S, i) {
  const { src, n } = S;
  const c = src[i];
  if (c === "'") return quoted(S, i, "'", { multi: true });
  if (c === '"' || c === '`') {
    return quoted(S, i, c, {
      multi: true,
      hole: j => {
        if (src[j] === '{' && src[j + 1] === '$') return balanced(S, j, '{', '}', phpInner(S));
        if (src[j] === '$' && src[j + 1] === '{') return balanced(S, j + 1, '{', '}', phpInner(S));
        return -1;
      },
    });
  }
  if (c === '<' && src.startsWith('<<<', i)) {
    PHP_HEREDOC.lastIndex = i;
    const m = PHP_HEREDOC.exec(src);
    if (!m) return -1;
    const closer = new RegExp(`\\n[ \\t]*${m[2]}(?![A-Za-z0-9_\\x80-\\xff])`, 'g');
    closer.lastIndex = i + m[0].length - 1;
    const r = closer.exec(src);
    if (!r) { S.fail('unterminated heredoc', i); return n; }
    return r.index + r[0].length;
  }
  return -1;
}
const phpInner = S => j => { const k = skipComment(S, j, false); return k >= 0 ? k : phpLiteral(S, j); };

function phpStep(S, i) {
  const { src } = S;
  const c = src[i];
  const d = src[i + 1];
  if (c === '?' && d === '>') return phpHtml(S, i);
  if ((c === '/' && d === '/') || (c === '#' && d !== '[')) {
    let e = lineEnd(S, i);
    const tag = src.indexOf('?>', i);
    if (tag >= 0 && tag < e) e = tag;  // `?>` ends a line comment
    return S.comment('line', i, e, src.slice(i + (c === '#' ? 1 : 2), e).replace(/\r$/, ''));
  }
  if (c === '/' && d === '*') return blockComment(S, i, false);
  const e = phpLiteral(S, i);
  if (e < 0) return -1;
  S.token('str', i, e);
  return e;
}

const RB_CLOSERS = { '(': ')', '[': ']', '{': '}', '<': '>' };
const RB_PERCENT = /%([qQwWiIrsx]?)([^\w\s])/y;
const RB_OP_SYMBOL = /\[\]=?|<=>|===?|=~|!=|!~|\*\*|<<|>>|<=|>=|[+-]@|[`+\-*/%<>!~^&|]/y;
const RB_HEREDOC = /<<([~-]?)(["'`]?)([A-Za-z_]\w*)\2/y;
const RB_VALUE_AFTER = new Set(['if', 'unless', 'while', 'until', 'and', 'or', 'not', 'return', 'when', 'then', 'else', 'elsif', 'case', 'in', 'do', 'begin', 'yield', 'puts', 'print', 'p', 'raise']);

/** A value (not an operator) is expected at `i`: decides `/regex/`, `%w[…]`, heredocs and `?c`. */
function rubyValueCtx(S, i, prev) {
  if (!prev) return true;
  if (S.src.lastIndexOf('\n', i - 1) >= prev.e) return true;  // first token on its line
  if (prev.t === 'num' || prev.t === 'str') return false;
  if (prev.t === 'punct') return !(prev.v === ')' || prev.v === ']' || prev.v === '}');
  if (prev.t === 'id') {
    if (RB_VALUE_AFTER.has(prev.v)) return true;
    // `get /x/` vs `a / b`: an argument follows when spaced before and not after
    return isSpace(S.src.charCodeAt(i - 1)) && !isSpace(S.src.charCodeAt(i + 1));
  }
  return false;
}

const rubyHole = S => j => (S.src[j] === '#' && S.src[j + 1] === '{' ? balanced(S, j + 1, '{', '}', rubyInner(S)) : -1);
const rubyInner = S => j => rubyLiteral(S, j, null, true);

function rubyDelimited(S, i, j, open, close, interpolates) {
  const { src, n } = S;
  let depth = 1;
  while (j < n) {
    const ch = src[j];
    if (ch === '\\') { j += 2; continue; }
    if (interpolates && ch === '#' && src[j + 1] === '{') { j = balanced(S, j + 1, '{', '}', rubyInner(S)); continue; }
    if (open !== close && ch === open) depth++;
    else if (ch === close && --depth === 0) return j + 1;
    j++;
  }
  S.fail('unterminated literal', i);
  return n;
}

function rubyLiteral(S, i, prev, nested) {
  const { src, n } = S;
  const c = src[i];
  if (c === "'") return quoted(S, i, "'", { multi: true });
  if (c === '"' || c === '`') return quoted(S, i, c, { multi: true, hole: rubyHole(S) });
  if (c === ':') {
    const d = src[i + 1];
    if (src[i - 1] === ':' || d === ':') return -1;
    if (d === '"' || d === "'") return quoted(S, i + 1, d, { multi: true, hole: d === '"' ? rubyHole(S) : null });
    RB_OP_SYMBOL.lastIndex = i + 1;
    const op = RB_OP_SYMBOL.exec(src);
    if (op) {  // an operator symbol such as :/, :`, :<=>, :[]=
      const e = i + 1 + op[0].length;
      if (e >= n || /[\s,)\]};.]/.test(src[e])) return e;
    }
    if (isIdStart(src.charCodeAt(i + 1))) {
      let j = i + 2;
      while (j < n && isIdPart(src.charCodeAt(j))) j++;
      if ((src[j] === '?' || src[j] === '!' || src[j] === '=') && src[j + 1] !== '=' && src[j + 1] !== '>' && src[j + 1] !== '~') j++;
      return j;
    }
    return -1;
  }
  if (nested) return -1;
  if (c !== '%' && c !== '/') return -1;
  if (src[i + 1] === '=' && prev && prev.t === 'id') return -1;  // `dir /= x`, `n %= 3`
  if (!rubyValueCtx(S, i, prev)) return -1;
  const flags = e => { while (e < n && /[a-z]/.test(src[e])) e++; return e; };
  if (c === '/') return flags(quoted(S, i, '/', { multi: true, hole: rubyHole(S) }));
  RB_PERCENT.lastIndex = i;
  const m = RB_PERCENT.exec(src);
  if (!m) return -1;
  const open = m[2];
  const e = rubyDelimited(S, i, i + m[0].length, open, RB_CLOSERS[open] || open, m[1] === '' || /[QWIrx]/.test(m[1]));
  return m[1] === 'r' ? flags(e) : e;
}

function rubyHeredoc(S, i, prev) {
  RB_HEREDOC.lastIndex = i;
  const m = RB_HEREDOC.exec(S.src);
  if (!m || (!m[1] && !m[2] && !rubyValueCtx(S, i, prev))) return -1;
  const e = i + m[0].length;
  const tok = S.token('str', i, e);
  S.heredocs.push({ tok, id: m[3], indented: m[1] !== '' });
  return e;
}

/** At the newline that ends a heredoc opener's line: consume each pending body into its token. */
export function rubyHeredocBodies(S, i) {
  const { src, n } = S;
  let j = i + 1;
  for (const h of S.heredocs) {
    const body = j;
    let found = false;
    while (j < n) {
      const le = lineEnd(S, j);
      const line = src.slice(j, le).replace(/\r$/, '');
      j = le < n ? le + 1 : n;
      if ((h.indented ? line.trim() : line) === h.id) { found = true; break; }
    }
    if (!found) S.fail('unterminated heredoc', h.tok.s);
    h.tok.v += `\n${src.slice(body, j)}`;
    h.tok.bodyS = body;
    h.tok.bodyE = j;
  }
  S.heredocs = [];
  return j;
}

function rubyIdTail(S, i, j) {
  const { src } = S;
  if ((src[j] === '?' || src[j] === '!') && src[j + 1] !== '=') return j + 1;  // empty?, save!
  if (src[j] === ':' && src[j + 1] !== ':') return j + 1;  // label: `key: value`
  return j;
}

function rubyStep(S, i) {
  const { src, n } = S;
  const c = src[i];
  if (c === '#') return lineComment(S, i, 1);
  const k = continuation(S, i);
  if (k >= 0) return k;
  const lineStart = i === 0 || src[i - 1] === '\n';
  if (lineStart && c === '=' && src.startsWith('=begin', i) && (i + 6 >= n || isSpace(src.charCodeAt(i + 6)))) {
    const re = /\n=end(?=\s|$)[^\n]*/g;
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) S.fail('unterminated =begin comment', i);
    const e = m ? m.index + m[0].length : n;
    const bodyStart = Math.min(lineEnd(S, i) + 1, e);
    return S.comment('block', i, e, src.slice(bodyStart, m ? m.index + 1 : n));
  }
  if (lineStart && c === '_' && /^__END__(?:\r?\n|$)/.test(src.slice(i, i + 9))) return n;  // data, not code
  if (c === '@') {
    let j = i;
    while (src[j] === '@' && j - i < 2) j++;
    if (!isIdStart(src.charCodeAt(j))) return -1;
    j++;
    while (j < n && isIdPart(src.charCodeAt(j))) j++;
    S.token('id', i, j);
    return j;
  }
  const prev = S.last();
  if (prev && prev.t === 'id' && prev.v === 'def' && !isIdStart(src.charCodeAt(i))) return -1;  // `def /(o)`, `def `(cmd)`: an operator method name
  if (c === '<' && src[i + 1] === '<') {
    const e = rubyHeredoc(S, i, prev);
    if (e >= 0) return e;
  }
  if (c === '?' && i + 1 < n && !isSpace(src.charCodeAt(i + 1)) && rubyValueCtx(S, i, prev)) {
    const e = src[i + 1] === '\\' ? i + 3 : i + 2;  // ?a, ?\n
    if (e <= n && !isIdPart(src.charCodeAt(e))) { S.token('str', i, e); return e; }
  }
  const e = rubyLiteral(S, i, prev, false);
  if (e < 0) return -1;
  S.token('str', i, e);
  return e;
}

const C_RAW = /(?:u8|[LuU])?R"([^()\\\s"]{0,16})\(/y;
const C_QUOTE = /(?:u8|[LuU])?(["'])/y;

function cLiteral(S, i) {
  const { src } = S;
  const c = src[i];
  if (c === 'R' || c === 'u' || c === 'U' || c === 'L') {
    C_RAW.lastIndex = i;
    const m = C_RAW.exec(src);
    if (m) {
      const close = `)${m[1]}"`;
      const k = src.indexOf(close, i + m[0].length);
      if (k < 0) { S.fail('unterminated raw string', i); return S.n; }
      return k + close.length;
    }
  }
  if (c === '"' || c === "'" || c === 'u' || c === 'U' || c === 'L') {
    C_QUOTE.lastIndex = i;
    const m = C_QUOTE.exec(src);
    if (m) return quoted(S, i + m[0].length - 1, m[1]);
  }
  return -1;
}

function cStep(S, i) {
  if (S.src[i] === '#' && atLineStart(S, i)) return directiveLine(S, i);
  const k = cComment(S, i, { docLines: true });
  if (k >= 0) return k;
  const e = cLiteral(S, i);
  if (e < 0) return -1;
  S.token('str', i, e);
  return e;
}

export const PROFILES = {
  js: { step: jsStep },
  ts: { step: jsStep },
  python: { step: pyStep, layout: 'python' },
  go: { step: goStep, layout: 'go' },
  rust: { step: rustStep },
  java: { step: javaStep },
  kotlin: { step: ktStep, layout: 'soft' },
  csharp: { step: csStep },
  php: { step: phpStep, start: phpStart },
  ruby: { step: rubyStep, idTail: rubyIdTail, layout: 'soft' },
  swift: { step: swiftStep, layout: 'soft' },
  c: { step: cStep, digitQuote: true },
  cpp: { step: cStep, digitQuote: true },
};
