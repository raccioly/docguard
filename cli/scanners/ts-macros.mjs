/**
 * Macros the C and C++ reader ignores (specs/124-ignore-macros).
 *
 * The tree-sitter tier parses source as written, without a preprocessor, so an
 * SDK macro between a type and a name (`static Gain* AAX_CALLBACK Create();`)
 * is a syntax error. `anchors.treeSitter.ignoreMacros` lists such names, and
 * `blankMacros` replaces each one with spaces before the parse.
 *
 * Only identifier tokens of the C and C++ pattern lexer are replaced: comments,
 * string and character literals, raw strings and preprocessor lines are single
 * tokens there, so `#define AAX_CALLBACK __stdcall` keeps its name. Names are
 * ASCII identifiers, so every other character keeps its line, column and byte
 * offset, and every location a reader reports stays exact.
 *
 * @implements docguard.ignore-macros#FR-002
 */

import { lex } from './pattern-lexer.mjs';

// LANGUAGE EXEMPTION (tests/language-registry.test.mjs): macros are a C and C++ preprocessor feature.
const MACRO_LANGUAGES = new Set(['c', 'cpp']);

export { IGNORE_MACROS_KEY, ignoreMacrosOf, ignoreMacrosProblem } from '../shared-ignore-macros.mjs';

/**
 * Replace each identifier token whose text is in `names` with spaces of the
 * same length. Any language other than C and C++, an empty set, or a file the
 * lexer cannot read: the content unchanged.
 * @param {string} content
 * @param {string} lang
 * @param {Set<string>} names
 * @returns {string}
 */
export function blankMacros(content, lang, names) {
  if (!MACRO_LANGUAGES.has(lang) || !names?.size || typeof content !== 'string') return content;
  const lexed = lex(content, lang);
  if (lexed.opaque) return content;
  let out = '';
  let at = 0;
  for (const token of lexed.tokens) {
    if (token.t !== 'id' || !names.has(token.v)) continue;
    out += content.slice(at, token.s) + ' '.repeat(token.e - token.s);
    at = token.e;
  }
  return at === 0 ? content : out + content.slice(at);
}
