/**
 * Validation of `anchors.treeSitter.ignoreMacros` (specs/124-ignore-macros).
 * No imports, so `loadConfig` can check the key without loading a lexer;
 * cli/scanners/ts-macros.mjs does the replacement.
 *
 * @implements docguard.ignore-macros#FR-001
 */

export const IGNORE_MACROS_KEY = 'anchors.treeSitter.ignoreMacros';
export const MAX_IGNORE_MACROS = 1_000;
export const MAX_MACRO_NAME = 128;
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * What is wrong with a value of `anchors.treeSitter.ignoreMacros`, or null when
 * it is valid. The message names the key, so it can be shown as it is.
 * @param {unknown} value
 * @returns {string|null}
 */
export function ignoreMacrosProblem(value) {
  if (!Array.isArray(value)) return `${IGNORE_MACROS_KEY} must be a list of macro names, got ${value === null ? 'null' : typeof value}`;
  if (value.length > MAX_IGNORE_MACROS) return `${IGNORE_MACROS_KEY} has ${value.length} names; at most ${MAX_IGNORE_MACROS} are allowed`;
  for (const [i, name] of value.entries()) {
    if (typeof name !== 'string') return `${IGNORE_MACROS_KEY}[${i}] must be a string, got ${name === null ? 'null' : typeof name}`;
    if (!name) return `${IGNORE_MACROS_KEY}[${i}] is empty`;
    if (name.length > MAX_MACRO_NAME) return `${IGNORE_MACROS_KEY}[${i}] is longer than ${MAX_MACRO_NAME} characters`;
    if (!IDENTIFIER.test(name)) return `${IGNORE_MACROS_KEY}[${i}] (${JSON.stringify(name)}) is not a C identifier: use letters, digits and underscores, not starting with a digit`;
  }
  return null;
}

/**
 * The configured names as a sorted list without duplicates, or [] when the key
 * is absent or invalid (loadConfig has already rejected an invalid value).
 * @param {object} config
 * @returns {string[]}
 */
export function ignoreMacrosOf(config = {}) {
  const value = config.anchors?.treeSitter?.ignoreMacros;
  if (value === undefined || ignoreMacrosProblem(value)) return [];
  return [...new Set(value)].sort();
}
