/**
 * Agent approvals (specs/111-agent-approvals, issue 636 request 4).
 * Every fixture is a real repository and every command is the real CLI.
 *
 * @req docguard.agent-approvals#FR-001
 * @req docguard.agent-approvals#FR-002
 * @req docguard.agent-approvals#FR-003
 * @req docguard.agent-approvals#FR-004
 * @req docguard.agent-approvals#FR-005
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureGit } from './helpers/git.mjs';
import { makeTempDir } from './helpers/temp-dir.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'cli', 'docguard.mjs');
const { CI: _ci, ...AMBIENT } = process.env;
const ENV = { ...AMBIENT, NO_COLOR: '1', DOCGUARD_NO_UPDATE_HINT: '1' };

const git = (dir, args) => fixtureGit(dir, args).trim();
const put = (dir, path, content) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), content); };
const run = (dir, args) => {
  const r = spawnSync(process.execPath, [CLI, ...args, '--dir', dir], { encoding: 'utf8', env: ENV, maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, out: r.stdout, err: r.stderr };
};
const json = r => JSON.parse(r.out);
const registry = dir => JSON.parse(readFileSync(join(dir, '.docguard-specs.json'), 'utf8'));
const entry = (dir, id) => registry(dir).specs.find(s => s.specId === id);
const COMPLETE = ['--canonical-doc', 'docs-canonical/ARCHITECTURE.md', '--persistence', 'living', '--reason', 'Reviewed the outcome', '--write'];

/** alpha: every task checked, ready to approve and complete. `approvers` sets specs.approvers. */
function project(t, approvers) {
  const dir = makeTempDir('dg-111-', t);
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['config', 'user.email', 't@example.com']);
  git(dir, ['config', 'user.name', 'Test']);
  const cfg = { projectName: 'fixture', profile: 'starter', ...(approvers ? { specs: { approvers } } : {}) };
  put(dir, '.docguard.json', JSON.stringify(cfg));
  put(dir, 'README.md', '# Fixture\n');
  put(dir, 'AGENTS.md', '# Agents\n');
  put(dir, 'CHANGELOG.md', '# Changelog\n\n## [Unreleased]\n');
  put(dir, 'DRIFT-LOG.md', '# Drift\n');
  put(dir, 'docs-canonical/ARCHITECTURE.md', '# Architecture\n');
  put(dir, 'reviews/alpha.md', '# Review of alpha\n\nChecked FR-001 against src/alpha.js.\n');
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-qm', 'base']);
  put(dir, 'specs/001-alpha/spec.md', '# alpha\n\n**Status**: Draft\n\n**Spec ID**: `acme.alpha`\n\n- **FR-001**: alpha MUST work.\n');
  put(dir, 'specs/001-alpha/tasks.md', '# Tasks\n\n- [x] T1 Build.\n- [x] T2 Verify.\n');
  put(dir, 'src/alpha.js', '/** @implements acme.alpha#FR-001 */\nexport const alpha = 1;\n');
  put(dir, 'tests/alpha.test.js', '/** @req acme.alpha#FR-001 */\ntest("alpha", () => {});\n');
  git(dir, ['add', '-A']);
  assert.equal(run(dir, ['specs', '--write']).status, 0);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-qm', 'alpha']);
  return dir;
}
const approve = (dir, ...extra) => run(dir, ['specs', 'approve', '--id', 'acme.alpha', '--delivery', 'implemented', ...extra]);
const complete = (dir, ...extra) => run(dir, ['specs', 'complete', '--id', 'acme.alpha', '--since', 'HEAD~1', ...COMPLETE, ...extra]);
const commitAll = (dir, message) => { git(dir, ['add', '-A']); git(dir, ['commit', '-qm', message]); };

describe('nothing changes unless the project asks', () => {
  it('a plain approve and complete record no approvedBy, and the registry stays current', (t) => {
    const dir = project(t);
    assert.equal(approve(dir, '--write').status, 0);
    assert.equal(entry(dir, 'acme.alpha').reviewed.lifecycle.approvedBy, undefined);
    commitAll(dir, 'approve');
    const done = complete(dir);
    assert.equal(done.status, 0, done.out + done.err);
    const outcomes = entry(dir, 'acme.alpha').reviewed.reconciliation.outcomes;
    assert.equal(outcomes.at(-1).approvedBy, undefined);
    commitAll(dir, 'complete');
    assert.equal(run(dir, ['specs', '--check']).status, 0);
  });
});

describe('the policy decides who may record each step', () => {
  it('blocks an agent approval by default and writes nothing', (t) => {
    const dir = project(t);
    const before = readFileSync(join(dir, '.docguard-specs.json'), 'utf8');
    const r = approve(dir, '--as', 'agent', '--role', 'reviewer', '--write', '--format', 'json');
    assert.notEqual(r.status, 0);
    assert.ok(json(r).blockers.some(b => b.code === 'SPC009'), r.out);
    assert.equal(readFileSync(join(dir, '.docguard-specs.json'), 'utf8'), before);
  });

  it('agents may complete but not approve when the policy says so; the outcome records the agent', (t) => {
    const dir = project(t, { approve: ['person'], complete: ['person', 'agent'] });
    assert.ok(json(approve(dir, '--as', 'agent', '--role', 'reviewer', '--format', 'json')).blockers.some(b => b.code === 'SPC009'));
    assert.equal(approve(dir, '--role', 'maintainer', '--write').status, 0);
    assert.deepEqual(entry(dir, 'acme.alpha').reviewed.lifecycle.approvedBy, { kind: 'person', role: 'maintainer' });
    commitAll(dir, 'approve');
    const done = complete(dir, '--as', 'agent', '--role', 'reviewer', '--model', 'claude-opus-5-5', '--evidence', 'reviews/alpha.md');
    assert.equal(done.status, 0, done.out + done.err);
    assert.deepEqual(entry(dir, 'acme.alpha').reviewed.reconciliation.outcomes.at(-1).approvedBy,
      { kind: 'agent', role: 'reviewer', model: 'claude-opus-5-5', evidence: 'reviews/alpha.md' });
    const renderedSpec = readFileSync(join(dir, 'specs/001-alpha/spec.md'), 'utf8');
    assert.ok(renderedSpec.includes('Recorded by: agent (reviewer, claude-opus-5-5), review `reviews/alpha.md`.'), renderedSpec);
    commitAll(dir, 'complete');
    assert.equal(run(dir, ['specs', '--check']).status, 0, 'the recorded approver survives re-projection');
  });

  it('refuses an agent without a role, and an evidence path that is not a tracked project file', (t) => {
    const dir = project(t, { approve: ['person', 'agent'], complete: ['person', 'agent'] });
    for (const extra of [
      ['--as', 'agent'],
      ['--as', 'agent', '--role', 'reviewer', '--evidence', '/etc/hosts'],
      ['--as', 'agent', '--role', 'reviewer', '--evidence', '../outside.md'],
      ['--as', 'agent', '--role', 'reviewer', '--evidence', 'reviews/missing.md'],
      ['--as', 'robot', '--role', 'reviewer'],
    ]) {
      const r = approve(dir, ...extra, '--format', 'json');
      assert.ok(json(r).blockers.some(b => b.code === 'SPC009'), `${extra.join(' ')}: ${r.out}`);
    }
    put(dir, 'reviews/untracked.md', '# not added\n');
    assert.ok(json(approve(dir, '--as', 'agent', '--role', 'reviewer', '--evidence', 'reviews/untracked.md', '--format', 'json')).blockers.some(b => b.code === 'SPC009'));
  });

  it('a malformed policy blocks every recorded approver and names the key', (t) => {
    const dir = project(t, { approve: [], complete: ['robot'] });
    const r = approve(dir, '--format', 'json');
    const blocker = json(r).blockers.find(b => b.code === 'SPC009');
    assert.ok(blocker, r.out);
    assert.match(blocker.message, /specs\.approvers/);
  });
});

describe('complete --stale honors the policy', () => {
  it('records the agent on every outcome it writes, and is blocked without the policy', (t) => {
    const strictDir = project(t);
    const openDir = project(t, { complete: ['person', 'agent'] });
    for (const dir of [strictDir, openDir]) {
      approve(dir, '--write');
      commitAll(dir, 'approve');
      assert.equal(complete(dir).status, 0);
      commitAll(dir, 'complete');
      put(dir, 'src/alpha.js', '/** @implements acme.alpha#FR-001 */\nexport const alpha = 2;\n');
      commitAll(dir, 'drift');
    }
    const stale = dir => run(dir, ['specs', 'complete', '--stale', '--as', 'agent', '--role', 'reviewer', '--reason', 'Reviewed the edit', '--write', '--format', 'json']);
    const blocked = stale(strictDir);
    assert.notEqual(blocked.status, 0);
    assert.ok(json(blocked).blockers.some(b => b.code === 'SPC009'), blocked.out);
    const done = stale(openDir);
    assert.equal(done.status, 0, done.out + done.err);
    assert.equal(entry(openDir, 'acme.alpha').reviewed.reconciliation.outcomes.at(-1).approvedBy.kind, 'agent');
  });
});

describe('the plans say which approver each step accepts', () => {
  it('carries approvers on every entry and prints the --as agent form when agents are accepted', (t) => {
    const dir = project(t, { approve: ['person', 'agent'] });
    const plan = json(run(dir, ['specs', 'approve', '--all', '--plan', '--format', 'json']));
    assert.deepEqual(plan.specs[0].approvers, ['person', 'agent']);
    const text = run(dir, ['specs', 'approve', '--all', '--plan']).out;
    assert.match(text, /accepts: person, agent/);
    assert.match(text, /--as agent --role <role>/);
    approve(dir, '--write');
    commitAll(dir, 'approve');
    const cplan = json(run(dir, ['specs', 'complete', '--all', '--plan', '--format', 'json']));
    assert.deepEqual(cplan.specs[0].approvers, ['person']);
    assert.match(run(dir, ['specs', 'complete', '--all', '--plan']).out, /accepts: person/);
  });
});

describe('SPR013: a recorded approver the policy does not accept', () => {
  it('warns at the spec when a hand edit records an agent under a person-only policy', (t) => {
    const dir = project(t);
    approve(dir, '--write');
    const reg = registry(dir);
    reg.specs.find(s => s.specId === 'acme.alpha').reviewed.lifecycle.approvedBy = { kind: 'agent', role: 'reviewer' };
    writeFileSync(join(dir, '.docguard-specs.json'), `${JSON.stringify(reg, null, 2)}\n`);
    commitAll(dir, 'hand edit');
    const found = json(run(dir, ['guard', '--format', 'json'])).findings.filter(f => f.code === 'SPR013');
    assert.equal(found.length, 1);
    assert.equal(found[0].effectiveSeverity, 'warn');
    assert.equal(found[0].disposition, 'act');
    assert.match(found[0].message, /specs\.approvers/);
  });
});

describe('the approver follows the record', () => {
  it('a plain re-approve by a person replaces a recorded agent', (t) => {
    const dir = project(t, { approve: ['person', 'agent'] });
    assert.equal(approve(dir, '--as', 'agent', '--role', 'reviewer', '--write').status, 0);
    assert.equal(entry(dir, 'acme.alpha').reviewed.lifecycle.approvedBy.kind, 'agent');
    commitAll(dir, 'agent approve');
    assert.equal(approve(dir, '--write').status, 0);
    assert.equal(entry(dir, 'acme.alpha').reviewed.lifecycle.approvedBy, undefined);
  });

  it('an attested reanchor is the complete step: the policy applies and the outcome records the approver', (t) => {
    const strictDir = project(t);
    const openDir = project(t, { complete: ['person', 'agent'] });
    for (const dir of [strictDir, openDir]) {
      approve(dir, '--write');
      commitAll(dir, 'approve');
      assert.equal(complete(dir).status, 0);
      commitAll(dir, 'complete');
      // A squash that also changed the evidence: the reviewed revision leaves the history.
      git(dir, ['reset', '-q', '--soft', 'HEAD~2']);
      put(dir, 'src/alpha.js', '/** @implements acme.alpha#FR-001 */\nexport const alpha = 3;\n');
      commitAll(dir, 'squashed');
    }
    const reanchor = dir => run(dir, ['specs', 'reanchor', '--id', 'acme.alpha', '--to', 'HEAD', '--reason', 'The squash carried the review', '--as', 'agent', '--role', 'reviewer', '--write', '--format', 'json']);
    const blocked = reanchor(strictDir);
    assert.ok(json(blocked).blockers.some(b => b.code === 'SPC009'), blocked.out);
    const done = reanchor(openDir);
    assert.equal(json(done).status, 'REANCHORED', done.out);
    const outcome = entry(openDir, 'acme.alpha').reviewed.reconciliation.outcomes.at(-1);
    assert.equal(outcome.reanchoredFrom.method, 'attested');
    assert.deepEqual(outcome.approvedBy, { kind: 'agent', role: 'reviewer' });
  });

  // An outcome an agent completed already carries approvedBy; an attested reanchor of it
  // must write the registry the projection expects, or the transaction rolls back.
  it('an attested reanchor of an outcome an agent completed writes a current registry', (t) => {
    const dir = project(t, { complete: ['person', 'agent'] });
    approve(dir, '--write');
    commitAll(dir, 'approve');
    const done = complete(dir, '--as', 'agent', '--role', 'maintainer-agent', '--model', 'test-model');
    assert.equal(done.status, 0, done.out);
    commitAll(dir, 'complete');
    git(dir, ['reset', '-q', '--soft', 'HEAD~2']);
    put(dir, 'src/alpha.js', '/** @implements acme.alpha#FR-001 */\nexport const alpha = 3;\n');
    commitAll(dir, 'squashed');
    const moved = run(dir, ['specs', 'reanchor', '--id', 'acme.alpha', '--to', 'HEAD', '--reason', 'The squash carried the review', '--as', 'agent', '--role', 'reviewer', '--write', '--format', 'json']);
    assert.equal(json(moved).status, 'REANCHORED', moved.out);
    const outcome = entry(dir, 'acme.alpha').reviewed.reconciliation.outcomes.at(-1);
    assert.equal(outcome.reanchoredFrom.method, 'attested');
    assert.deepEqual(outcome.approvedBy, { kind: 'agent', role: 'reviewer' });
    commitAll(dir, 'reanchor');
    assert.equal(run(dir, ['specs', '--check']).status, 0);
  });
});
