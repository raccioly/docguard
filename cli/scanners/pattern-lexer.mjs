/**
 * Pattern-tier lexer, outline and floor fingerprint for requirement anchors
 * (specs/070-requirement-anchors).
 *
 * Why this exists: DocGuard reads JS/TS with Babel and Python with its own
 * `ast`, but has no parser for Go, Rust, Java, Kotlin, C#, PHP, Ruby, Swift,
 * C or C++, and it does not ship tree-sitter by default (research §3: ~305 MB
 * of native grammars with no provenance). A requirement tag still has to be
 * read only from real comments, never from inside a string, template, regex,
 * heredoc or character literal (FR-005), and has to be tied to the declaration
 * below it. A line regex cannot tell `"http://x // …"` from a comment, so each
 * language gets a small lexer that knows its literal forms, and a symbol
 * finder that works on the resulting tokens instead of on lines.
 *
 * The lexer checks itself (FR-008). When `() [] {}` do not balance, or a
 * literal or comment never closes, `error` is set and `outline` returns no
 * symbols, so callers fall back to file scope instead of trusting a span that
 * could run to the end of the file. Every failure probed in research §3
 * (interpolation, PHP inline HTML, C preprocessor branches, C++ raw strings)
 * surfaces this way.
 *
 * The floor fingerprint (`pattern@1`, contracts/fingerprint.md) is the token
 * stream over a span with comments and whitespace removed and directive
 * comments kept. Where a newline ends a statement, the lexer emits a virtual
 * `;` (FR-013: exactly per the Go specification; best effort for Kotlin,
 * Swift and Ruby; exactly for Python, which also gets indent/dedent markers),
 * so `return\nfoo()` and `return foo()` differ while re-indentation does not.
 *
 * Known limits: C and C++ are low confidence (a brace duplicated across
 * `#if`/`#else` makes the file fall back); JSX text is not modelled, so an
 * apostrophe in it reports an error; declarations produced by macros (Rust
 * `macro_rules!`, Ruby `define_method`) are invisible; Kotlin, Swift and Ruby
 * statement ends are heuristics; a Python or Kotlin span ends at its last
 * token, so a comment trailing that line lies outside it.
 *
 * @implements docguard.requirement-anchors#FR-005
 * @implements docguard.requirement-anchors#FR-007
 * @implements docguard.requirement-anchors#FR-008
 * @implements docguard.requirement-anchors#FR-013
 */

export {
  PATTERN_ALGO,
  PATTERN_TIER,
  DIRECTIVE_RE,
  languageOf,
  lex,
} from './lexer/core.mjs';
export { floorFingerprint } from './lexer/floor.mjs';
export { statementSpan, outline } from './lexer/outline.mjs';

import { floorTokens as _floorTokens, volatileOnly as _volatileOnly } from './lexer/floor.mjs';
import { NO_VOLATILE } from './fingerprint.mjs';

/**
 * The floor token stream over `[s, e)` with volatile-line masking.
 * @implements docguard.volatile-anchor-lines#FR-002
 * @returns {string[]}
 */
export function floorTokens(lexed, s, e, volatile = NO_VOLATILE) {
  return _floorTokens(lexed, s, e, volatile);
}

/**
 * Whether everything fingerprinted over `[s, e)` lies on marked lines (ANC011).
 * @implements docguard.volatile-anchor-lines#FR-005
 */
export function volatileOnly(lexed, s, e, volatile = NO_VOLATILE) {
  return _volatileOnly(lexed, s, e, volatile);
}
