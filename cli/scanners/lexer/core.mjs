/**
 * Core pattern-tier lexer, language classifier, layout virtual-semicolon
 * injector, and bracket pairer.
 *
 * Extracted from cli/scanners/pattern-lexer.mjs (specs/120-fast-core-and-architecture).
 * @implements docguard.fast-core-and-architecture#FR-006 {scope=file}
 */

import { LEXER_BY_EXTENSION } from '../../shared-languages.mjs';
import { NL, isDigit, isHex, isIdStart, isIdPart, isSpace, PROFILES, rubyHeredocBodies } from './literals.mjs';

export { PROFILES };

export const PATTERN_ALGO = 1;
export const PATTERN_TIER = `pattern@${PATTERN_ALGO}`;

/**
 * Comment bodies that change how a tool treats the code, so they stay in the
 * fingerprint (contracts/fingerprint.md, spec Edge Cases). Matched against a
 * comment's `text`, which has its delimiters removed.
 */
export const DIRECTIVE_RE = /^\s*(?:@ts-(?:ignore|expect-error|nocheck)\b|eslint-disable|go:build\b|\+build\b|go:generate\b|[#@]__PURE__|type:\s*ignore\b|noqa\b|pragma:\s*no\s+cover\b)/;

/** Python layout markers: `semi` tokens whose value is not `;`. */
export const INDENT = '\u0002indent';
export const DEDENT = '\u0002dedent';

// ── Languages ────────────────────────────────────────────────────────────────

// Which lexer reads which extension comes from the language registry (specs/107-language-registry).
const EXTENSIONS = new Map(Object.entries(LEXER_BY_EXTENSION));
const RUBY_FILES = new Set(['Rakefile', 'Gemfile', 'Guardfile', 'Capfile', 'Vagrantfile', 'Podfile', 'Fastfile', 'Brewfile', 'Dangerfile', 'Berksfile']);

/**
 * The pattern-tier language of a path, or null when DocGuard has no lexer for
 * it (YAML, shell, Markdown, JSON, unknown): those files use the file tier.
 * @param {string} relPath
 * @returns {'js'|'ts'|'python'|'go'|'rust'|'java'|'kotlin'|'csharp'|'php'|'ruby'|'swift'|'c'|'cpp'|null}
 */
export function languageOf(relPath) {
  if (typeof relPath !== 'string' || !relPath) return null;
  const base = relPath.replace(/\\/g, '/').split('/').pop();
  if (RUBY_FILES.has(base)) return 'ruby';
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return null;
  return EXTENSIONS.get(base.slice(dot + 1).toLowerCase()) ?? null;
}

function lineStartsOf(src) {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src.charCodeAt(i) === NL) starts.push(i + 1);
  return starts;
}

/** 1-based line of an offset. */
export function lineOf(starts, pos) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= pos) lo = mid; else hi = mid - 1;
  }
  return lo + 1;
}

/** First index whose item starts at or after `pos` (items sorted by `.s`). */
export function lowerBound(items, pos) {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid].s < pos) lo = mid + 1; else hi = mid;
  }
  return lo;
}

// ── Scanner ──────────────────────────────────────────────────────────────────

/** Mutable state of one lexing pass. Never throws on its own; errors are recorded. */
class Scanner {
  constructor(src, lang) {
    this.src = src;
    this.n = src.length;
    this.lang = lang;
    this.starts = lineStartsOf(src);
    this.tokens = [];
    this.comments = [];
    this.error = null;
    this.cont = new Set();  // lines ended by a backslash continuation (Python, Ruby)
    this.heredocs = [];     // Ruby heredocs whose bodies start on the next line
  }

  line(pos) { return lineOf(this.starts, pos); }

  fail(message, pos) { if (!this.error) this.error = `${message} at line ${this.line(pos)}`; }

  token(t, s, e, extra) {
    const tok = { t, v: this.src.slice(s, e), s, e, line: this.line(s) };
    if (extra) Object.assign(tok, extra);
    this.tokens.push(tok);
    return tok;
  }

  comment(kind, s, e, text) {
    this.comments.push({ s, e, line: this.line(s), endLine: this.line(Math.max(s, e - 1)), text, raw: this.src.slice(s, e), kind });
    return e;
  }

  last() { return this.tokens.length ? this.tokens[this.tokens.length - 1] : null; }
}

function readNumber(S, i, digitQuote) {
  const { src, n } = S;
  let j = i;
  const run = test => {
    while (j < n) {
      const c = src.charCodeAt(j);
      if (test(c) || c === 95 || (digitQuote && c === 39 && j > i && isHex(src.charCodeAt(j + 1)))) j++;
      else break;
    }
  };
  if (src[j] === '0' && /[xXbBoO]/.test(src[j + 1] || '')) {
    j += 2;
    run(isHex);
    if (src[j] === '.' && isHex(src.charCodeAt(j + 1))) { j++; run(isHex); }
    if (/[pP]/.test(src[j] || '') && /[-+\d]/.test(src[j + 1] || '')) { j += 2; run(isDigit); }
  } else {
    run(isDigit);
    if (src[j] === '.' && isDigit(src.charCodeAt(j + 1))) { j++; run(isDigit); }
    if (/[eE]/.test(src[j] || '') && (isDigit(src.charCodeAt(j + 1)) || (/[-+]/.test(src[j + 1] || '') && isDigit(src.charCodeAt(j + 2))))) {
      j += 2;
      run(isDigit);
    }
  }
  while (j < n && isIdPart(src.charCodeAt(j))) j++;  // suffixes: u32, L, f, n, i, ULL
  return j;
}

/** Identifier, number or one punctuation character: what every language shares. */
function generic(S, i, P) {
  const { src, n } = S;
  const c = src.charCodeAt(i);
  if (isIdStart(c)) {
    let j = i + 1;
    while (j < n && isIdPart(src.charCodeAt(j))) j++;
    if (P.idTail) j = P.idTail(S, i, j);
    S.token('id', i, j);
    return j;
  }
  if (isDigit(c)) {
    const j = readNumber(S, i, P.digitQuote);
    S.token('num', i, j);
    return j;
  }
  const j = c >= 0xD800 && c <= 0xDBFF && i + 1 < n ? i + 2 : i + 1;
  S.token('punct', i, j);
  return j;
}

function scan(src, lang, P) {
  const S = new Scanner(src, lang);
  let i = P.start ? P.start(S) : 0;
  while (i < S.n) {
    const c = src.charCodeAt(i);
    if (isSpace(c)) {
      i = c === NL && S.heredocs.length ? rubyHeredocBodies(S, i) : i + 1;
      continue;
    }
    const k = P.step(S, i);
    i = k > i ? k : generic(S, i, P);
  }
  if (S.heredocs.length) {
    S.fail('unterminated heredoc', S.heredocs[0].tok.s);
    S.heredocs = [];
  }
  return S;
}

// ── Layout: where a newline ends a statement ─────────────────────────────────

const GO_KEYWORDS = new Set(['break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else', 'fallthrough', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface', 'map', 'package', 'range', 'return', 'select', 'struct', 'switch', 'type', 'var']);
const GO_ENDERS = new Set(['break', 'continue', 'fallthrough', 'return']);
const SOFT_NONENDERS = {
  kotlin: new Set(['as', 'is', 'in', 'fun', 'class', 'interface', 'object', 'val', 'var', 'typealias', 'constructor', 'if', 'else', 'when', 'try', 'catch', 'finally', 'for', 'while', 'do', 'throw', 'package', 'import', 'where', 'by', 'out', 'vararg', 'override', 'open', 'private', 'public', 'protected', 'internal', 'data', 'sealed', 'abstract', 'final', 'enum', 'inner', 'annotation', 'companion', 'suspend', 'inline', 'operator', 'infix', 'tailrec', 'lateinit', 'const', 'external']),
  // Swift parses `return` + newline + expression as one statement, so `return` does not end a line.
  // `async`, `throws` and `rethrows` close a signature (`func f() async throws` in a protocol), so they do.
  swift: new Set(['as', 'is', 'in', 'func', 'class', 'struct', 'enum', 'protocol', 'extension', 'let', 'var', 'if', 'else', 'guard', 'switch', 'case', 'for', 'while', 'repeat', 'do', 'catch', 'throw', 'import', 'where', 'return', 'try', 'await', 'some', 'any', 'static', 'private', 'public', 'internal', 'fileprivate', 'open', 'final', 'override', 'mutating', 'lazy', 'weak', 'typealias', 'init', 'deinit', 'subscript']),
  ruby: new Set(['and', 'or', 'not', 'then', 'do', 'else', 'elsif', 'begin', 'when', 'in', 'if', 'unless', 'while', 'until', 'case', 'def', 'class', 'module', 'ensure', 'rescue']),
};

function endLine(S, t) {
  return t.t === 'str' && t.e - t.s > 1 ? S.line(t.e - 1) : t.line;
}

function virtualSemi(at, line, v = ';') {
  return { t: 'semi', v, s: at, e: at, line, virtual: true };
}

/** Go: after an identifier, literal, break/continue/fallthrough/return, `++`, `--`, `)`, `]` or `}` at line end. */
function goEnds(T, k) {
  const t = T[k];
  if (t.t === 'num' || t.t === 'str') return true;
  if (t.t === 'id') return !GO_KEYWORDS.has(t.v) || GO_ENDERS.has(t.v);
  if (t.t !== 'punct') return false;
  if (t.v === ')' || t.v === ']' || t.v === '}') return true;
  const p = T[k - 1];
  return (t.v === '+' || t.v === '-') && !!p && p.v === t.v && p.e === t.s;
}

function softEnds(T, k, lang, generics) {
  const t = T[k];
  if (t.t === 'num' || t.t === 'str') return true;
  if (t.t === 'id') return !SOFT_NONENDERS[lang].has(t.v);
  if (t.t !== 'punct' || t.pp) return false;
  if (t.v === ')' || t.v === ']' || t.v === '}') return true;
  if (t.v === '>' && generics && generics.has(k)) return true;  // fun f(): List<String>
  const p = T[k - 1];
  const adj = !!p && p.e === t.s;
  if ((t.v === '+' || t.v === '-') && adj && p.v === t.v) return true;  // x++ / x--
  return (t.v === '!' || t.v === '?') && adj && (p.t === 'id' || p.v === ')' || p.v === ']' || p.v === '!');  // x!!, x?
}

/** The next line continues this statement: a leading `.`, `?.`, `?:`, `&&`, `||`, `&.`, or (Kotlin/Swift) `{` / else / catch / finally. */
function softContinues(T, k, lang) {
  const t = T[k];
  const nx = T[k + 1];
  const adj = !!nx && nx.s === t.e;
  if (t.t === 'punct') {
    if (t.v === '.') return true;
    if (t.v === '&' && adj && (nx.v === '&' || (lang === 'ruby' && nx.v === '.'))) return true;
    if (t.v === '|' && adj && nx.v === '|') return true;
    if (t.v === '?' && adj && (nx.v === '.' || nx.v === ':')) return true;
    return lang !== 'ruby' && t.v === '{';
  }
  return lang !== 'ruby' && t.t === 'id' && (t.v === 'else' || t.v === 'catch' || t.v === 'finally');
}

/** Kotlin/Swift: an annotation alone on its line does not end a statement (`@Test` + newline + `fun`). */
function annotationEnds(T, lang) {
  const ends = new Set();
  if (lang !== 'kotlin' && lang !== 'swift') return ends;
  for (let k = 0; k < T.length; k++) {
    const t = T[k];
    if (t.t !== 'punct' || t.v !== '@') continue;
    const p = T[k - 1];
    if (p && p.t === 'id' && p.e === t.s) continue;  // a label reference: return@forEach
    let j = k + 1;
    if (!T[j] || T[j].t !== 'id' || T[j].s !== t.e) continue;
    while (T[j + 2] && (T[j + 1].v === '.' || T[j + 1].v === ':') && T[j + 2].t === 'id') j += 2;
    if (T[j + 1] && T[j + 1].v === '(' && T[j + 1].s === T[j].e) {
      let depth = 0;
      let q = j + 1;
      for (; q < T.length; q++) {
        if (T[q].v === '(') depth++;
        else if (T[q].v === ')' && --depth === 0) break;
      }
      if (q >= T.length) continue;
      j = q;
    }
    ends.add(j);
  }
  return ends;
}

/**
 * Kotlin/Swift: the `>` tokens that close a generic argument list (`List<T>`,
 * `Map<K, V>`, `Array<Array<Int>>`), told from comparisons by the `<` that
 * opens them touching a type name. A `>` like that ends a line; `a >` does not.
 */
function genericCloses(T, lang) {
  const closes = new Set();
  if (lang !== 'kotlin' && lang !== 'swift') return closes;
  const open = [];
  for (let k = 0; k < T.length; k++) {
    const t = T[k];
    if (t.t !== 'punct' || t.pp) continue;
    const p = T[k - 1];
    if (t.v === '<' && p && p.t === 'id' && p.e === t.s) open.push(k);
    else if (t.v === '>' && open.length && !(p && p.e === t.s && (p.v === '-' || p.v === '='))) { open.pop(); closes.add(k); }
    else if (t.v === '{' || t.v === '}' || t.v === ';' || t.v === '=') open.length = 0;
  }
  return closes;
}

/** Python columns: tabs advance to the next multiple of 8, as the tokenizer does. */
function indentOf(S, tok) {
  let col = 0;
  for (let q = S.starts[tok.line - 1]; q < tok.s; q++) {
    const ch = S.src[q];
    if (ch === '\t') col = (Math.floor(col / 8) + 1) * 8;
    else if (ch === '\f') col = 0;
    else col++;
  }
  return col;
}

function pythonLayout(S, T) {
  const out = [];
  const indents = [0];
  let depth = 0;
  for (let k = 0; k < T.length; k++) {
    const t = T[k];
    out.push(t);
    if (t.t === 'punct') {
      if (t.v === '(' || t.v === '[' || t.v === '{') depth++;
      else if ((t.v === ')' || t.v === ']' || t.v === '}') && depth > 0) depth--;
    }
    const nx = T[k + 1];
    const end = endLine(S, t);
    if (nx && (nx.line <= end || depth > 0 || S.cont.has(end))) continue;
    out.push(virtualSemi(t.e, end));
    const col = nx ? indentOf(S, nx) : 0;
    let top = indents[indents.length - 1];
    if (col > top) {
      indents.push(col);
      out.push(virtualSemi(t.e, end, INDENT));
      continue;
    }
    while (col < top) {
      indents.pop();
      out.push(virtualSemi(t.e, end, DEDENT));
      top = indents[indents.length - 1];
    }
    if (col !== top) S.fail('inconsistent dedent', nx.s);
  }
  return out;
}

function layout(S, P) {
  const T = S.tokens;
  if (!P.layout || !T.length) return T;
  if (P.layout === 'python') return pythonLayout(S, T);
  const go = P.layout === 'go';
  const annos = go ? null : annotationEnds(T, S.lang);
  const generics = go ? null : genericCloses(T, S.lang);
  const out = [];
  const stack = [];
  for (let k = 0; k < T.length; k++) {
    const t = T[k];
    out.push(t);
    if (t.t === 'punct' && !t.pp) {
      if (t.v === '(' || t.v === '[' || t.v === '{') stack.push(t.v);
      else if ((t.v === ')' || t.v === ']' || t.v === '}') && stack.length) stack.pop();
    }
    const nx = T[k + 1];
    const end = endLine(S, t);
    if (nx && nx.line <= end) continue;
    if (go) {
      if (goEnds(T, k)) out.push(virtualSemi(t.e, end));
      continue;
    }
    if (!softEnds(T, k, S.lang, generics)) continue;
    // Kotlin and Swift ignore newlines inside ( ) and [ ]; Ruby does not
    // (`T.let(begin` + newline + statements), and a trailing `,` already continues its line.
    const bracketed = S.lang !== 'ruby' && stack.length && stack[stack.length - 1] !== '{';
    if (nx && (S.cont.has(end) || bracketed || annos.has(k) || softContinues(T, k + 1, S.lang))) continue;
    out.push(virtualSemi(t.e, end));
  }
  return out;
}

/** Pair `() [] {}` by token index; the first mismatch or leftover opener becomes the error. */
function pairUp(S, T) {
  const pairs = new Int32Array(T.length).fill(-1);
  const stack = [];
  for (let k = 0; k < T.length; k++) {
    const t = T[k];
    if (t.t !== 'punct' || t.pp) continue;
    const v = t.v;
    if (v === '(' || v === '[' || v === '{') { stack.push(k); continue; }
    if (v !== ')' && v !== ']' && v !== '}') continue;
    const want = v === ')' ? '(' : v === ']' ? '[' : '{';
    if (stack.length && T[stack[stack.length - 1]].v === want) {
      const o = stack.pop();
      pairs[o] = k;
      pairs[k] = o;
      continue;
    }
    S.fail(`unbalanced '${v}'`, t.s);
    for (let q = stack.length - 1; q >= 0; q--) {
      if (T[stack[q]].v !== want) continue;
      const o = stack[q];
      stack.length = q;
      pairs[o] = k;
      pairs[k] = o;
      break;
    }
  }
  if (stack.length) S.fail(`unclosed '${T[stack[0]].v}'`, T[stack[0]].s);
  return pairs;
}

/**
 * Lex `content` as `lang`.
 *
 * Tokens are `{ t, v, s, e, line }`: `t` is 'id' | 'num' | 'str' | 'punct' |
 * 'semi'. Every literal kind is one 'str' token (a Ruby heredoc token sits at
 * its opener and its `v` carries the body). A preprocessor line is one 'punct'
 * token with `pp: true`. 'semi' tokens are virtual and zero-width: `v` is ';'
 * where a newline ends a statement, or (Python) an indent/dedent marker.
 * Comments are `{ s, e, line, endLine, text, raw, kind }`, kind 'line' |
 * 'block' | 'doc'. `error` is non-null when delimiters do not balance or a
 * literal or comment never closes. `pairs[k]` is the token index of the
 * bracket that matches token `k`, or -1. Never throws.
 *
 * @param {string} content
 * @param {string} lang one of the languages `languageOf` returns
 * @returns {{ lang: string, tokens: object[], comments: object[], error: string|null, pairs: Int32Array, lineStarts: number[] }}
 */
export function lex(content, lang) {
  const src = typeof content === 'string' ? content : String(content ?? '');
  // Without a token stream the whole text is one literal, so a floor over it still changes when the file does.
  const opaque = error => ({
    lang, comments: [], error, opaque: true, lineStarts: lineStartsOf(src),
    tokens: src ? [{ t: 'str', v: src, s: 0, e: src.length, line: 1 }] : [],
    pairs: new Int32Array(src ? 1 : 0).fill(-1),
  });
  const P = PROFILES[lang];
  if (!P) return opaque(`no pattern lexer for ${lang}`);
  try {
    const S = scan(src, lang, P);
    const tokens = layout(S, P);
    const pairs = pairUp(S, tokens);
    return { lang, tokens, comments: S.comments, error: S.error, pairs, lineStarts: S.starts };
  } catch (err) {
    return opaque(`lexer failure: ${err && err.message}`);
  }
}
