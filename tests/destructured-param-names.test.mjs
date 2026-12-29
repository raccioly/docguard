/**
 * Spec 129: a JSDoc may name a destructured property without a dotted prefix.
 * @req docguard.destructured-param-names#FR-001
 * @req docguard.destructured-param-names#FR-002
 */

import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';

import { scanJsTsCodeComments } from '../cli/scanners/code-comments.mjs';

function reported(source) {
  return scanJsTsCodeComments(source, 'a.mjs').cmt001
    .map(f => f.param);
}

describe('CMT001 and destructured parameters', () => {
  it('accepts every documented property of one pattern', () => {
    assert.deepEqual(reported(`
/**
 * @param profile row
 * @param history rows
 * @param clientNames names
 */
export function facts({ profile = {}, history = [], clientNames = [] } = {}) {}
`), []);
  });

  it('accepts a property documented after positional parameters', () => {
    assert.deepEqual(reported(`
/**
 * @param leads rows
 * @param profilesByEmail map
 * @param aliasToKeeper map
 */
export function plan(leads, { profilesByEmail = new Map(), aliasToKeeper = new Map() } = {}) {}
/** @param [understandFn] injectable */
export async function decide(phone, text, { understandFn = String } = {}) {}
`), []);
  });

  it('cannot refute a bare name when the pattern has a rest element', () => {
    assert.deepEqual(reported(`
/**
 * @param a one
 * @param extra collected by the rest element
 */
export function f({ a, ...rest }) {}
`), []);
  });

  it('control: still reports a name that no pattern holds', () => {
    assert.deepEqual(reported(`
/**
 * @param a one
 * @param b two
 * @param ghost removed
 */
export function f({ a, b }) {}
`), ['ghost']);
  });

  it('control: still reports a stale name without a destructured parameter', () => {
    assert.deepEqual(reported(`
/**
 * @param scope s
 * @param infrequentAccessDisabled removed
 */
export function create(scope) {}
`), ['infrequentAccessDisabled']);
  });
});
