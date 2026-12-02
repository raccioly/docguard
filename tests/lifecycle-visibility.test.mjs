/**
 * Lifecycle visibility and the warning gate (specs/110-lifecycle-visibility, issue 636).
 * Every fixture is a real repository and every command is the real CLI.
 *
 * @req docguard.lifecycle-visibility#FR-001
 * @req docguard.lifecycle-visibility#FR-002
 * @req docguard.lifecycle-visibility#FR-003
 * @req docguard.lifecycle-visibility#FR-004
 * @req docguard.lifecycle-visibility#FR-005
 * @req docguard.lifecycle-visibility#FR-006
 * @req docguard.lifecycle-visibility#FR-007
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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

/**
 * alpha: every task checked; gamma: `**Status**: Complete` with an open task; beta: open work.
 * All three are draft/planned in the registry.
 */
function project(t) {
  const dir = makeTempDir('dg-110-', t);
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['config', 'user.email', 't@example.com']);
  git(dir, ['config', 'user.name', 'Test']);
  put(dir, '.docguard.json', JSON.stringify({ projectName: 'fixture', profile: 'starter', enforcement: 'strict' }));
  put(dir, 'README.md', '# Fixture\n');
  put(dir, 'AGENTS.md', '# Agents\n');
  put(dir, 'CHANGELOG.md', '# Changelog\n\n## [Unreleased]\n');
  put(dir, 'DRIFT-LOG.md', '# Drift\n');
  put(dir, 'docs-canonical/ARCHITECTURE.md', '# Architecture\n');
  const spec = (n, name, status, tasks) => {
    put(dir, `specs/00${n}-${name}/spec.md`, `# ${name}\n\n**Status**: ${status}\n\n**Spec ID**: \`acme.${name}\`\n\n- **FR-001**: ${name} MUST work.\n`);
    put(dir, `specs/00${n}-${name}/tasks.md`, `# Tasks\n\n${tasks}\n`);
    put(dir, `src/${name}.js`, `/** @implements acme.${name}#FR-001 */\nexport const ${name} = 1;\n`);
    put(dir, `tests/${name}.test.js`, `/** @req acme.${name}#FR-001 */\ntest("${name}", () => {});\n`);
  };
  spec(1, 'alpha', 'Draft', '- [x] T1 Build.\n- [x] T2 Verify.');
  spec(2, 'beta', 'Draft', '- [x] T1 Build.\n- [ ] T2 Verify.');
  spec(3, 'gamma', 'Complete', '- [x] T1 Build.\n- [ ] T2 Verify.');
  git(dir, ['add', '-A']);
  assert.equal(run(dir, ['specs', '--write']).status, 0);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-qm', 'specs']);
  return dir;
}

describe('SPR012: the spec says done, the registry says draft or planned', () => {
  it('fires for a fully checked task list and for a completion status, never for open work', (t) => {
    const dir = project(t);
    const found = json(run(dir, ['guard', '--format', 'json'])).findings.filter(f => f.code === 'SPR012');
    assert.deepEqual(found.map(f => f.location).sort(), ['specs/001-alpha/spec.md', 'specs/003-gamma/spec.md']);
    for (const f of found) {
      assert.equal(f.effectiveSeverity, 'warn');
      assert.equal(f.disposition, 'act');
      assert.match(f.suggestion.text, /docguard specs approve --id acme\.\w+ --delivery implemented --write/);
      assert.match(f.suggestion.text, /docguard specs complete --id acme\.\w+ --since <ref>/);
    }
  });

  it('is resolved by recording the approval and the delivery', (t) => {
    const dir = project(t);
    assert.equal(run(dir, ['specs', 'approve', '--id', 'acme.alpha', '--delivery', 'implemented', '--write']).status, 0);
    const found = json(run(dir, ['guard', '--format', 'json'])).findings.filter(f => f.code === 'SPR012');
    assert.deepEqual(found.map(f => f.location), ['specs/003-gamma/spec.md']);
  });
});

describe('specs --check: the lifecycle summary', () => {
  it('counts the specs, the approved and the delivered, and keeps the exit code', (t) => {
    const dir = project(t);
    run(dir, ['specs', 'approve', '--id', 'acme.alpha', '--delivery', 'implemented', '--write']);
    const text = run(dir, ['specs', '--check']);
    assert.equal(text.status, 0);
    assert.match(text.out, /3 specs: 1 approved, 1 delivered/);
    const data = json(run(dir, ['specs', '--check', '--format', 'json']));
    assert.deepEqual(data.lifecycle, { specs: 3, approved: 1, delivered: 1 });
  });
});

describe('specs approve|complete --all --plan', () => {
  it('approve --all --plan proposes the delivery each spec\'s evidence supports, and writes nothing', (t) => {
    const dir = project(t);
    const before = readFileSync(join(dir, '.docguard-specs.json'), 'utf8');
    const data = json(run(dir, ['specs', 'approve', '--all', '--plan', '--format', 'json']));
    const by = Object.fromEntries(data.specs.map(s => [s.specId, s]));
    assert.equal(by['acme.alpha'].delivery, 'implemented');
    assert.equal(by['acme.gamma'].delivery, 'implemented');
    assert.equal(by['acme.beta'].delivery, 'in_progress');
    assert.equal(by['acme.alpha'].command, 'docguard specs approve --id acme.alpha --delivery implemented --write');
    assert.equal(readFileSync(join(dir, '.docguard-specs.json'), 'utf8'), before);
    assert.notEqual(run(dir, ['specs', 'approve', '--all', '--plan', '--write']).status, 0);
  });

  it('complete --all --plan lists every approved, open spec with its blockers', (t) => {
    const dir = project(t);
    run(dir, ['specs', 'approve', '--id', 'acme.alpha', '--delivery', 'implemented', '--write']);
    git(dir, ['commit', '-qam', 'approve']);
    const data = json(run(dir, ['specs', 'complete', '--all', '--plan', '--format', 'json']));
    assert.deepEqual(data.specs.map(s => s.specId), ['acme.alpha']);
    assert.ok(data.specs[0].blockers.some(b => b.code === 'SPC006'), 'no --since yet: SPC006 names it');
    assert.equal(data.stats.guardRuns, 1);
    assert.notEqual(run(dir, ['specs', 'complete', '--all', '--plan', '--write']).status, 0);
  });
});

describe('the warning gate', () => {
  it('ci names both ratchet steps when warnings pass ungated, and not when a baseline or --fail-on-warning is in use', (t) => {
    const dir = project(t);
    const ungated = run(dir, ['ci', '--no-history']);
    assert.match(ungated.out, /docguard guard --update-baseline/);
    assert.match(ungated.out, /--fail-on-warning/);
    assert.doesNotMatch(run(dir, ['ci', '--no-history', '--fail-on-warning']).out, /update-baseline.*then/i);
    run(dir, ['guard', '--update-baseline']);
    assert.ok(existsSync(join(dir, '.docguard.baseline.json')));
    assert.doesNotMatch(run(dir, ['ci', '--no-history']).out, /To make warnings gate/);
  });

  it('blockedBy tells an unexamined validator from an error, in guard and ci JSON', (t) => {
    const dir = project(t);
    const g = json(run(dir, ['guard', '--format', 'json']));
    const c = json(run(dir, ['ci', '--format', 'json', '--no-history']));
    assert.equal(g.outcome, 'unexamined');
    assert.deepEqual(g.blockedBy, ['unexamined']);
    assert.equal(c.outcome, 'blocked');
    assert.deepEqual(c.blockedBy, ['unexamined']);
    put(dir, 'docs-canonical/ARCHITECTURE.md', '# Architecture\n\nSee [missing](./NOPE.md#gone).\n');
    put(dir, 'src/cfg.js', 'export const password = "Hx7#kQ2!vLp9zR";\n');
    const cfg = JSON.parse(readFileSync(join(dir, '.docguard.json'), 'utf8'));
    cfg.validators = { security: true };
    put(dir, '.docguard.json', JSON.stringify(cfg));
    const g2 = json(run(dir, ['guard', '--format', 'json']));
    assert.equal(g2.exitCode, 1);
    assert.deepEqual(g2.blockedBy, ['errors', 'unexamined']);
  });

  it('init --with ci writes a ratcheted gate and a baseline for a new workflow only', (t) => {
    const dir = project(t);
    assert.equal(run(dir, ['init', '--skip-prompts', '--no-spec-kit', '--with', 'ci']).status, 0);
    const workflow = readFileSync(join(dir, '.github/workflows/docguard.yml'), 'utf8');
    assert.match(workflow, /docguard ci [^\n]*--fail-on-warning/);
    assert.ok(existsSync(join(dir, '.docguard.baseline.json')));
    const old = 'name: mine\n';
    const other = project(t);
    put(other, '.github/workflows/docguard.yml', old);
    run(other, ['init', '--skip-prompts', '--no-spec-kit', '--with', 'ci']);
    assert.equal(readFileSync(join(other, '.github/workflows/docguard.yml'), 'utf8'), old);
    assert.equal(existsSync(join(other, '.docguard.baseline.json')), false);
  });
});
