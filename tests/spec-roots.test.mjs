/**
 * Configurable spec roots (specs/112-spec-roots, issue 728).
 * Every fixture is a real repository and every command is the real CLI, run at the repository root.
 *
 * @req docguard.spec-roots#FR-001
 * @req docguard.spec-roots#FR-002
 * @req docguard.spec-roots#FR-003
 * @req docguard.spec-roots#FR-004
 * @req docguard.spec-roots#FR-005
 * @req docguard.spec-roots#FR-006
 * @req docguard.spec-roots#FR-007
 * @req docguard.spec-roots#SC-003
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureGit } from './helpers/git.mjs';
import { makeTempDir } from './helpers/temp-dir.mjs';
import { specRoots } from '../cli/shared-spec-roots.mjs';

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

const feature = (dir, base, name, id) => {
  put(dir, `${base}/${name}/spec.md`, `# ${name}\n\n**Status**: Draft\n\n**Spec ID**: \`${id}\`\n\n## User Scenarios & Testing\n\nA story.\n\n## Requirements\n\n- **FR-001**: ${name} MUST work.\n\n## Success Criteria\n\n- **SC-001**: it works.\n`);
  put(dir, `${base}/${name}/plan.md`, `# Plan\n\n## Summary\n\nBuild it.\n`);
  put(dir, `${base}/${name}/tasks.md`, '# Tasks\n\n## Phase 1: Setup\n\n- [ ] T001 Implement FR-001\n');
};

/** The two-area layout from issue 728; `extra` is merged into .docguard.json. */
function areas(t, extra = {}) {
  const dir = makeTempDir('dg-112-', t);
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['config', 'user.email', 't@example.com']);
  git(dir, ['config', 'user.name', 'Test']);
  put(dir, '.docguard.json', JSON.stringify({ projectName: 'synth', version: '0.6', profile: 'standard', requiredFiles: { canonical: [] }, ...extra }));
  put(dir, 'README.md', '# Synth\n');
  feature(dir, 'docs/features/billing/specs', '001-export', 'synth.billing-export');
  feature(dir, 'docs/features/search/specs', '001-index', 'synth.search-index');
  put(dir, 'src/app.js', 'export const app = 1;\n');
  commitAll(dir, 'base');
  return dir;
}
const ROOTS = { specKit: { specRoots: ['docs/features/*/specs'] } };
const validator = (data, name) => data.validators.find(v => [v.key, v.name, v.id, v.validator].includes(name))
  || data.validators.find(v => (v.findings || []).some(f => f.validator === name));

describe('specs in feature areas are read from the root', () => {
  it('without the key the root run sees no spec (the 0.51.0 behavior the issue reports)', (t) => {
    const dir = areas(t);
    const data = json(run(dir, ['guard', '--format', 'json']));
    assert.notEqual(validator(data, 'specRegistry')?.status, 'pass');
    assert.equal(data.findings.filter(f => /docs\/features/.test(f.location || '')).filter(f => f.validator === 'specKit').length, 0);
  });

  it('with specRoots, Spec-Kit, the registry and traceability read both areas', (t) => {
    const dir = areas(t, ROOTS);
    const data = json(run(dir, ['guard', '--format', 'json']));
    const trc = data.findings.filter(f => f.validator === 'traceability' && /FR-001/.test(f.message));
    assert.ok(trc.some(f => /billing/.test(f.location)) && trc.some(f => /search/.test(f.location)), JSON.stringify(data.findings.map(f => `${f.validator}:${f.code}:${f.location}`)));
    const checked = Number(JSON.stringify(validator(data, 'specKit')).match(/checked (\d+) Spec Kit artifact/)?.[1]);
    assert.ok(checked >= 5, `Spec-Kit checked ${checked} artifact(s); the root run without the key checks 1`);
    assert.equal(data.findings.filter(f => f.code === 'SPK012').length, 0, 'numbering restarts per area');
    assert.equal(run(dir, ['specs', '--write']).status, 0);
    const registry = JSON.parse(readFileSync(join(dir, '.docguard-specs.json'), 'utf8'));
    assert.deepEqual(registry.specs.map(s => s.path).sort(),
      ['docs/features/billing/specs/001-export/spec.md', 'docs/features/search/specs/001-index/spec.md']);
    const trace = run(dir, ['trace', '--features', '--format', 'json']);
    assert.match(trace.out, /001-export/);
    assert.match(trace.out, /001-index/);
  });
});

describe('the default keeps each 0.51.0 rule', () => {
  it('discovery prefers .specify/specs; the gate and SPK012 read specs', (t) => {
    const dir = makeTempDir('dg-112-default-', t);
    mkdirSync(join(dir, '.specify/specs/001-a'), { recursive: true });
    writeFileSync(join(dir, '.specify/specs/001-a/spec.md'), '# a\n');
    mkdirSync(join(dir, 'specs/001-b'), { recursive: true });
    assert.deepEqual(specRoots(dir, {}, 'discovery').map(r => r.rel), ['.specify/specs']);
    assert.deepEqual(specRoots(dir, {}, 'all').map(r => r.rel), ['.specify/specs', 'specs']);
    assert.deepEqual(specRoots(dir, {}, 'legacy').map(r => r.rel), ['specs']);
    assert.deepEqual(specRoots(dir, { specKit: { specRoots: ['specs', '.specify/specs'] } }, 'discovery').map(r => r.rel), ['.specify/specs', 'specs']);
  });
});

describe('SPK012 compares numbers within one root', () => {
  it('two 001 folders under one root collide; the message names both full paths', (t) => {
    const dir = areas(t, ROOTS);
    feature(dir, 'docs/features/billing/specs', '001-refund', 'synth.billing-refund');
    commitAll(dir, 'dup');
    const found = json(run(dir, ['guard', '--format', 'json'])).findings.filter(f => f.code === 'SPK012');
    assert.equal(found.length, 1);
    assert.match(found[0].message, /docs\/features\/billing\/specs\/001-export/);
    assert.match(found[0].message, /docs\/features\/billing\/specs\/001-refund/);
  });
});

describe('the spec-first gate sees every root', () => {
  it('a path reference into an area covers a code change; a spec edit covers itself', (t) => {
    const dir = areas(t, ROOTS);
    put(dir, 'src/app.js', 'export const app = 2;\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-qm', 'change app\n\nImplements docs/features/billing/specs/001-export']);
    const covered = json(run(dir, ['specs', 'require', '--since', 'HEAD~1', '--format', 'json']));
    assert.equal(covered.status, 'covered', JSON.stringify(covered));
    assert.equal(covered.references[0].spec, 'docs/features/billing/specs/001-export');
    put(dir, 'src/app.js', 'export const app = 3;\n');
    put(dir, 'docs/features/search/specs/001-index/tasks.md', '# Tasks\n\n## Phase 1: Setup\n\n- [x] T001 Implement FR-001\n');
    commitAll(dir, 'edit');
    const edited = json(run(dir, ['specs', 'require', '--since', 'HEAD~1', '--format', 'json']));
    assert.equal(edited.status, 'covered');
    assert.deepEqual(edited.governed, ['src/app.js'], 'files under a root are not governed');
  });
});

describe('generate --spec writes to the target root', () => {
  it('writes under specs/ by default, and under newSpecRoot when it is one of the roots', (t) => {
    const dir = areas(t, { specKit: { specRoots: ['docs/features/*/specs'], newSpecRoot: 'docs/features/billing/specs' } });
    const r = run(dir, ['generate', '--spec', 'src', '--write']);
    assert.equal(r.status, 0, r.out + r.err);
    assert.ok(existsSync(join(dir, 'docs/features/billing/specs/002-as-built-src/spec.md')), r.out);
    const bad = areas(t, { specKit: { specRoots: ['docs/features/*/specs'], newSpecRoot: 'elsewhere/specs' } });
    assert.notEqual(run(bad, ['generate', '--spec', 'src', '--write']).status, 0);
  });
});

describe('SPK017 and SPK018: a bad key is reported, never ignored', () => {
  it('reports an invalid pattern and a pattern that matches no folder', (t) => {
    const dir = areas(t, { specKit: { specRoots: ['../outside', 'docs/nope/*/specs'] } });
    const found = json(run(dir, ['guard', '--format', 'json'])).findings.filter(f => f.code === 'SPK017');
    assert.ok(found.some(f => /\.\.\/outside/.test(f.message) && f.effectiveSeverity === 'warn'), JSON.stringify(found));
    const typo = areas(t, { specKit: { specRoots: ['docs/nope/*/specs'] } });
    const info = json(run(typo, ['guard', '--format', 'json'])).findings.filter(f => f.code === 'SPK018');
    assert.ok(info.some(f => /docs\/nope/.test(f.message) && f.effectiveSeverity === 'info'), JSON.stringify(info));
  });
});

describe('SPK018 is info and never changes the exit', () => {
  it('an unmatched pattern is info, and a strict run exits as it does without it', (t) => {
    const base = areas(t, { specKit: { specRoots: ['docs/features/*/specs'] } });
    const typo = areas(t, { specKit: { specRoots: ['docs/features/*/specs', 'docs/nope/*/specs'] } });
    const without = json(run(base, ['guard', '--format', 'json']));
    const withTypo = json(run(typo, ['guard', '--format', 'json']));
    const found = withTypo.findings.filter(f => f.code === 'SPK018');
    assert.equal(found.length, 1);
    assert.equal(found[0].effectiveSeverity, 'info');
    assert.equal(withTypo.exitCode, without.exitCode);
  });
});

describe('the root cap never returns a partial path and is never silent', () => {
  it('a * level over the walk cap still consumes every segment', (t) => {
    const dir = makeTempDir('dg-112-cap-', t);
    for (let a = 0; a < 46; a++) for (let b = 0; b < 46; b++) mkdirSync(join(dir, `packages/a${a}/b${b}`), { recursive: true });
    for (const p of ['packages/a0/b0/specs', 'packages/a1/b3/specs']) mkdirSync(join(dir, p), { recursive: true });
    const roots = specRoots(dir, { specKit: { specRoots: ['packages/*/*/specs'] } }).map(r => r.rel);
    assert.ok(roots.length > 0 && roots.every(r => r.endsWith('/specs')), JSON.stringify(roots.slice(0, 5)));
  });

  it('more than 200 roots: the first 200 are read and SPK017 says so', (t) => {
    const dir = areas(t, { specKit: { specRoots: ['many/*/specs'] } });
    for (let i = 0; i < 205; i++) mkdirSync(join(dir, `many/area${String(i).padStart(3, '0')}/specs`), { recursive: true });
    assert.equal(specRoots(dir, { specKit: { specRoots: ['many/*/specs'] } }).length, 200);
    const found = json(run(dir, ['guard', '--format', 'json'])).findings.filter(f => f.code === 'SPK017');
    assert.ok(found.some(f => /matched more than 200 folders/.test(f.message) && f.effectiveSeverity === 'warn'), JSON.stringify(found));
  });
});
