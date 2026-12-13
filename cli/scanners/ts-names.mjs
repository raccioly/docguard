/**
 * Names and initializers from a parsed C or C++ tree (specs/118-native-declarations).
 *
 * Separate from ts-decls.mjs on purpose: that module decides anchor spans and
 * fingerprints, and the CI oracle measures it, so a declaration added here
 * (a constant, an enum member, a macro) must never move an anchor.
 *
 * Pure: it never loads tree-sitter, only walks node objects the caller's parser
 * produced (the tier's child process).
 *
 * @implements docguard.native-declarations#FR-001
 * @implements docguard.native-declarations#FR-004
 */

const IDENTIFIER_LEAVES = new Set([
  'identifier', 'field_identifier', 'type_identifier', 'namespace_identifier', 'statement_identifier',
  'destructor_name', 'operator_name',
]);
/** Declarations whose name a qualified reference (`Type::name`) may start with. */
const SCOPE_DECLS = new Set(['namespace_definition', 'class_specifier', 'struct_specifier', 'union_specifier', 'enum_specifier']);
const WORD = /[A-Za-z_][A-Za-z0-9_]*/g;

/**
 * Every name a file uses or declares, without comments: identifiers, the
 * contents of string literals (a name registered as a string exists), and the
 * words of macro bodies, which the grammar keeps as unparsed text. `scopes` is
 * the namespaces, classes, structs, unions and enums the file declares.
 * @returns {{ used: string[], scopes: string[] }}
 */
export function namesOf(tree) {
  const used = new Set();
  const scopes = new Set();
  const visit = node => {
    if (node.type === 'comment') return;
    if (SCOPE_DECLS.has(node.type)) {
      const name = node.childForFieldName('name');
      if (name?.text) scopes.add(name.text.replace(/<.*$/s, ''));
    }
    if (node.type === 'string_content' || node.type === 'raw_string_content' || node.type === 'preproc_arg') {
      for (const w of node.text.match(WORD) || []) used.add(w);
      return;
    }
    if (node.childCount === 0) {
      if (IDENTIFIER_LEAVES.has(node.type)) used.add(node.text.replace(/^~/, ''));
      return;
    }
    for (let i = 0; i < node.childCount; i++) visit(node.child(i));
  };
  visit(tree.rootNode);
  return { used: [...used], scopes: [...scopes] };
}

const LOCAL_SCOPES = new Set(['function_definition', 'lambda_expression', 'compound_statement']);

/** The identifier an `init_declarator` or field declarator names, through pointers and references. */
function declaredName(node) {
  let d = node;
  while (d && d.type !== 'identifier' && d.type !== 'field_identifier') {
    d = d.childForFieldName('declarator') || d.namedChildren.find(c => /declarator$/.test(c.type) || c.type === 'identifier' || c.type === 'field_identifier');
  }
  return d?.text || null;
}

/** Normalize a C or C++ literal to a JSON value, or undefined when it is not a plain literal. */
export function literalValue(node) {
  if (!node) return undefined;
  if (node.type === 'parenthesized_expression' && node.namedChildCount === 1) return literalValue(node.namedChild(0));
  if (node.type === 'number_literal') return numberValue(node.text);
  if (node.type === 'unary_expression') {
    const op = node.childForFieldName('operator')?.text;
    const value = literalValue(node.childForFieldName('argument'));
    if (typeof value !== 'number' || (op !== '-' && op !== '+')) return undefined;
    return op === '-' ? -value : value;
  }
  if (node.type === 'true') return true;
  if (node.type === 'false') return false;
  if (node.type === 'string_literal') {
    if (node.namedChildren.some(c => c.type === 'escape_sequence')) return undefined;
    return node.namedChildren.filter(c => c.type === 'string_content').map(c => c.text).join('');
  }
  if (node.type === 'concatenated_string') {
    const parts = node.namedChildren.map(literalValue);
    return parts.every(p => typeof p === 'string') ? parts.join('') : undefined;
  }
  return undefined;
}

/** `-24.0f`, `24.f`, `0x10`, `1'000`, `48000u`, `1e-3`: the number, or undefined. */
export function numberValue(text) {
  const raw = String(text).replace(/'/g, '');
  const sign = raw.startsWith('-') ? -1 : 1;
  const body = raw.replace(/^[-+]/, '');
  let value;
  if (/^0[xX][0-9a-fA-F]+[uUlL]*$/.test(body)) value = Number.parseInt(body.replace(/[uUlL]+$/, '').slice(2), 16);
  else if (/^0[bB][01]+[uUlL]*$/.test(body)) value = Number.parseInt(body.replace(/[uUlL]+$/, '').slice(2), 2);
  else if (/^0[0-7]+[uUlL]*$/.test(body)) value = Number.parseInt(body.replace(/[uUlL]+$/, ''), 8);
  else {
    const m = /^((?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)(?:[uUlLfF]+)?$/.exec(body);
    if (!m) return undefined;
    value = Number(m[1]);
  }
  return Number.isFinite(value) ? sign * value : undefined;
}

/**
 * The initializer of the constant or variable `symbol`, outside any function
 * body, and with `field` the element at that position of a braced list or a
 * constructor's arguments. Answers `{ value }` or `{ reason }`.
 */
export function initializerOf(tree, symbol, field = null) {
  const hits = [];
  const visit = (node, local) => {
    if (node.type === 'comment') return;
    if (!local && (node.type === 'init_declarator' || node.type === 'field_declaration') && declaredName(node) === symbol) {
      const value = node.childForFieldName('value') || node.childForFieldName('default_value');
      if (value) hits.push(value);
    }
    const inner = local || LOCAL_SCOPES.has(node.type);
    for (const child of node.namedChildren) visit(child, inner);
  };
  visit(tree.rootNode, false);
  if (hits.length === 0) return { reason: 'symbol-not-found' };
  if (hits.length > 1) return { reason: 'symbol-ambiguous' };
  let value = hits[0];
  if (field !== null && field !== undefined) {
    if (value.type !== 'initializer_list' && value.type !== 'argument_list') return { reason: 'field-on-scalar' };
    const items = value.namedChildren.filter(c => c.type !== 'comment');
    if (field >= items.length) return { reason: 'field-out-of-range' };
    value = items[field];
    if (value.type === 'initializer_pair') value = value.childForFieldName('value');
  } else if (value.type === 'initializer_list' || value.type === 'argument_list') {
    return { reason: 'field-required' };
  }
  const literal = literalValue(value);
  return literal === undefined ? { reason: 'non-literal-initializer' } : { value: literal };
}
