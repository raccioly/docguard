/**
 * Spec IDs from the folder (specs/113-spec-ids-from-path, issue 729).
 * Every fixture is a real repository and every command is the real CLI.
 *
 * @req docguard.spec-ids-from-path#FR-001
 * @req docguard.spec-ids-from-path#FR-002
 * @req docguard.spec-ids-from-path#FR-003
 * @req docguard.spec-ids-from-path#FR-004
 * @req docguard.spec-ids-from-path#FR-005
 * @req docguard.spec-ids-from-path#FR-006
 * @req docguard.spec-ids-from-path#FR-007
 * @req docguard.spec-ids-from-path#FR-009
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
const commitAll = (dir, message) => { git(dir, ['add', '-A']); git(dir, ['commit', '-qm', message]); };
const registry = dir => JSON.parse(readFileSync(join(dir, '.docguard-specs.json'), 'utf8'));
const setConfig = (dir, cfg) => put(dir, '.docguard.json', JSON.stringify({ projectName: 'synth', profile: 'starter', ...cfg }));

/** A spec with no **Spec ID** line unless `id` is given. */
const feature = (dir, base, name, id = null) => {
  put(dir, `${base}/${name}/spec.md`, `# ${name}\n\n**Status**: Draft\n${id ? `\n**Spec ID**: \`${id}\`\n` : ''}\n- **FR-001**: ${name} MUST work.\n`);
  put(dir, `${base}/${name}/tasks.md`, '# Tasks\n\n- [ ] T001 Implement FR-001\n');
};

function repo(t, cfg) {
  const dir = makeTempDir('dg-113-', t);
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['config', 'user.email', 't@example.com']);
  git(dir, ['config', 'user.name', 'Test']);
  setConfig(dir, cfg);
  put(dir, 'README.md', '# Synth\n');
  return dir;
}
const write = dir => { const r = run(dir, ['specs', '--write', '--format', 'json']); return { ...r, data: (() => { try { return json(r); } catch { return null; } })() }; };

describe('an ID from the folder', () => {
  it('records <prefix><folder> with idSource "path", and code can link to it', (t) => {
    const dir = repo(t, { specRegistry: { idFrom: 'path', idPrefix: 'billing.' } });
    feature(dir, 'specs', '001-export');
    put(dir, 'src/export.js', '/** @implements billing.001-export#FR-001 */\nexport const x = 1;\n');
    commitAll(dir, 'base');
    assert.equal(write(dir).status, 0);
    const entry = registry(dir).specs[0];
    assert.equal(entry.specId, 'billing.001-export');
    assert.equal(entry.idSource, 'path');
    assert.deepEqual(entry.observed.implementationEvidence.map(e => e.requirementId), ['FR-001'], 'the @implements billing.001-export#FR-001 tag links to the derived ID');
    commitAll(dir, 'registry');
    const findings = json(run(dir, ['guard', '--format', 'json'])).findings;
    assert.equal(findings.filter(f => f.code === 'SPR002').length, 0);
    const check = run(dir, ['specs', '--check']);
    assert.match(check.out, /billing\.001-export ← specs\/001-export\/spec\.md/);
    assert.deepEqual(json(run(dir, ['specs', '--check', '--format', 'json'])).derivedIds, [{ specId: 'billing.001-export', path: 'specs/001-export/spec.md' }]);
  });

  it('with several roots, the folder each * matched is a segment, so numbering per area never collides', (t) => {
    const dir = repo(t, { specKit: { specRoots: ['docs/features/*/specs'] }, specRegistry: { idFrom: 'path', idPrefix: 'synth.' } });
    feature(dir, 'docs/features/billing/specs', '001-export');
    feature(dir, 'docs/features/search/specs', '001-index');
    commitAll(dir, 'base');
    assert.equal(write(dir).status, 0);
    assert.deepEqual(registry(dir).specs.map(s => s.specId).sort(), ['synth.billing.001-export', 'synth.search.001-index']);
  });
});

describe('declared IDs win, recorded IDs stay', () => {
  it('a declared ID is kept and carries no idSource; a recorded derived ID survives a prefix change', (t) => {
    const dir = repo(t, { specRegistry: { idFrom: 'path', idPrefix: 'a.' } });
    feature(dir, 'specs', '001-export');
    feature(dir, 'specs', '002-import', 'acme.import');
    commitAll(dir, 'base');
    assert.equal(write(dir).status, 0);
    const byPath = Object.fromEntries(registry(dir).specs.map(s => [s.path, s]));
    assert.equal(byPath['specs/002-import/spec.md'].specId, 'acme.import');
    assert.equal(byPath['specs/002-import/spec.md'].idSource, undefined);
    commitAll(dir, 'registry');
    setConfig(dir, { specRegistry: { idFrom: 'path', idPrefix: 'b.' } });
    commitAll(dir, 'prefix');
    assert.equal(run(dir, ['specs', '--check']).status, 0, 'the recorded ID is current');
    assert.ok(registry(dir).specs.some(s => s.specId === 'a.001-export'));
  });
});

describe('a collision blocks', () => {
  it('two folders deriving the same ID are SPR002, and nothing is written', (t) => {
    const dir = repo(t, { specRegistry: { idFrom: 'path' } });
    feature(dir, 'specs', '001+export');
    feature(dir, 'specs', '001-export');
    commitAll(dir, 'base');
    const r = write(dir);
    assert.notEqual(r.status, 0);
    assert.match(r.data?.error || '', /Spec ID 001-export \(derived from the folder\) is already declared by specs\/001(?:\+|-)export\/spec\.md/, r.out + r.err);
  });
});

describe('nothing changes without the key', () => {
  it('a spec without a **Spec ID** line is SPR002, as in 0.51.0', (t) => {
    const dir = repo(t, {});
    feature(dir, 'specs', '001-export');
    commitAll(dir, 'base');
    const r = write(dir);
    assert.match(r.data?.error || '', /Spec needs an immutable lowercase `Spec ID`/, r.out);
  });

  it('an invalid rule is SPR014 and falls back to declared IDs', (t) => {
    const dir = repo(t, { specRegistry: { idFrom: 'folder', idPrefix: 'Bad Prefix' } });
    feature(dir, 'specs', '001-export', 'acme.export');
    commitAll(dir, 'base');
    const found = json(run(dir, ['guard', '--format', 'json'])).findings.filter(f => f.code === 'SPR014');
    assert.equal(found.length, 2);
    assert.ok(found.every(f => f.effectiveSeverity === 'warn' && f.location === '.docguard.json'));
  });
});
