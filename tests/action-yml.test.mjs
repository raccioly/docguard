/**
 * Structural YAML duplicate-key validation for `action.yml`.
 */

import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Find duplicate keys inside any YAML mapping block.
 * Tracks mapping scopes by indentation, resets sequence item mappings on `- `,
 * and skips literal/folded block scalars (`|` / `>`).
 */
export function findDuplicateYamlKeys(yamlText) {
  const lines = String(yamlText).split(/\r?\n/);
  const duplicates = [];
  // Stack entries: { indent, isSeqItemMap, keys: Map<string, number> }
  const stack = [{ indent: -1, isSeqItemMap: false, keys: new Map() }];
  let blockScalarIndent = null;

  for (let idx = 0; idx < lines.length; idx++) {
    const raw = lines[idx];
    const lineNo = idx + 1;
    const trimmed = raw.trim();

    if (blockScalarIndent !== null) {
      if (!trimmed) continue;
      const lead = raw.match(/^[ ]*/)[0].length;
      if (lead > blockScalarIndent) continue;
      blockScalarIndent = null;
    }

    if (!trimmed || trimmed.startsWith('#')) continue;

    const indent = raw.match(/^[ ]*/)[0].length;

    // Pop any scope strictly deeper than current indent.
    while (stack.length > 1 && stack[stack.length - 1].indent > indent) {
      stack.pop();
    }

    // Sequence item: `- ...` starts a fresh mapping scope at `indent + 2` when it holds `key: val`.
    if (/^-(\s|$)/.test(trimmed)) {
      while (stack.length > 1 && stack[stack.length - 1].indent >= indent) {
        stack.pop();
      }
      const afterDash = raw.slice(indent + 1);
      const afterMatch = afterDash.match(/^(\s+)([A-Za-z0-9_.-]+)\s*:(?:\s*(.*))?$/);
      if (afterMatch) {
        const itemIndent = indent + 1 + afterMatch[1].length;
        const key = afterMatch[2];
        const scope = { indent: itemIndent, isSeqItemMap: true, keys: new Map([[key, lineNo]]) };
        stack.push(scope);
        const val = (afterMatch[3] || '').trim();
        if (/^[|>][+-]?\d*$/.test(val)) blockScalarIndent = itemIndent;
      }
      continue;
    }

    const kv = raw.slice(indent).match(/^([A-Za-z0-9_.-]+|"[^"]+"|'[^']+')\s*:(?:\s*(.*))?$/);
    if (!kv) continue;

    const key = kv[1].replace(/^['"]|['"]$/g, '');
    const rest = (kv[2] || '').trim();

    let top = stack[stack.length - 1];
    if (indent > top.indent) {
      top = { indent, isSeqItemMap: false, keys: new Map() };
      stack.push(top);
    }

    if (top.keys.has(key)) {
      duplicates.push({ key, firstLine: top.keys.get(key), duplicateLine: lineNo });
    } else {
      top.keys.set(key, lineNo);
    }

    const scalarPart = rest.replace(/\s+#.*$/, '').trim();
    if (/^[|>][+-]?\d*$/.test(scalarPart)) {
      blockScalarIndent = indent;
    }
  }

  return duplicates;
}

// @req docguard.audit-code-fixes#FR-007
describe('action.yml YAML validity', () => {
  it('rejects duplicate mapping keys and confirms action.yml has none', () => {
    const synthetic = [
      'jobs:',
      '  steps:',
      '    - name: step1',
      '      env:',
      '        FOO: 1',
      '        FOO: 2',
    ].join('\n');
    const syntheticDups = findDuplicateYamlKeys(synthetic);
    assert.equal(syntheticDups.length, 1);
    assert.equal(syntheticDups[0].key, 'FOO');

    const action = readFileSync(join(REPO_ROOT, 'action.yml'), 'utf8');
    const dups = findDuplicateYamlKeys(action);
    assert.deepEqual(dups, [], `Duplicate YAML keys found in action.yml: ${JSON.stringify(dups)}`);

    // Explicitly verify CHANGED_FILES appears once in the commit step and once in the comment step
    const changedFilesOccurrences = [...action.matchAll(/^\s*CHANGED_FILES:\s*\$\{\{\s*steps\.fix\.outputs\.changed-files\s*\}\}/gm)];
    assert.equal(changedFilesOccurrences.length, 2, 'CHANGED_FILES env should be defined once in Commit step and once in PR Comment step');
  });
});
