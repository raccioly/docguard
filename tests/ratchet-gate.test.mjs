/**
 * The ratchet gate (specs/115-ratchet-gate, issue 731).
 *
 * @req docguard.ratchet-gate#FR-001
 * @req docguard.ratchet-gate#FR-002
 * @req docguard.ratchet-gate#FR-003
 * @req docguard.ratchet-gate#FR-004
 * @req docguard.ratchet-gate#FR-005
 * @req docguard.ratchet-gate#FR-006
 * @req docguard.ratchet-gate#FR-007
 * @req docguard.ratchet-gate#FR-008
 * @req docguard.ratchet-gate#FR-009
 * @req docguard.ratchet-gate#FR-010
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureGit } from './helpers/git.mjs';
import { makeTempDir } from './helpers/temp-dir.mjs';
import { compareRatchet, ratchetSnapshot } from '../cli/commands/ratchet.mjs';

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
const commitAll = (dir, message) => { git(dir, ['add', '-A']); git(dir, ['commit', '-qm', message]); };

const snap = (over = {}) => ({ schemaVersion: 1, docguardVersion: '1.0.0', score: 80, blockingFindings: 2, validators: { docsSync: { failures: 3 }, freshness: { failures: 1, volatile: 'clock' } }, ...over });

describe('the totals and the rules', () => {
  it('counts failures, not passes, and skips skipped validators', () => {
    const s = ratchetSnapshot({ score: 70, blockingFindings: 1, validators: [
      { key: 'docsSync', total: 10, passed: 7 },
      { key: 'freshness', total: 4, passed: 4, volatile: 'clock' },
      { key: 'security', status: 'skipped', total: 0, passed: 0 },
    ] });
    assert.deepEqual(s.validators, { docsSync: { failures: 3 }, freshness: { failures: 0, volatile: 'clock' } });
  });

  it('rules 1-3: a lower score, more blocking findings, or more failures in one validator is worse; fewer passes is not', () => {
    assert.equal(compareRatchet(snap(), snap()).status, 'ok');
    assert.deepEqual(compareRatchet(snap(), snap({ score: 79 })).regressions.map(r => r.target), ['score']);
    assert.deepEqual(compareRatchet(snap(), snap({ blockingFindings: 3 })).regressions.map(r => r.target), ['blockingFindings']);
    assert.deepEqual(compareRatchet(snap(), snap({ validators: { docsSync: { failures: 4 } } })).regressions.map(r => r.target), ['docsSync']);
    assert.equal(compareRatchet(snap(), snap({ score: 90, blockingFindings: 0, validators: { docsSync: { failures: 0 } } })).status, 'ok');
  });

  it('rule 5: a clock- or commit-dependent validator is reported, not gated, unless ratchet.gate lists it', () => {
    const worse = snap({ validators: { docsSync: { failures: 3 }, freshness: { failures: 5, volatile: 'clock' } } });
    const r = compareRatchet(snap(), worse);
    assert.equal(r.status, 'ok');
    assert.deepEqual(r.volatile.map(v => v.target), ['freshness']);
    assert.equal(compareRatchet(snap(), worse, { gate: ['freshness'] }).status, 'worse');
  });

  it('rule 6: an exception accepts a value down to its limit, and is listed when used', () => {
    const exceptions = [{ target: 'score', accept: 75, reason: 'migrating the docs folder this sprint' }];
    const r = compareRatchet(snap(), snap({ score: 76 }), { exceptions });
    assert.equal(r.status, 'ok');
    assert.equal(r.exceptions[0].reason, 'migrating the docs folder this sprint');
    assert.equal(compareRatchet(snap(), snap({ score: 74 }), { exceptions }).status, 'worse');
  });

  it('a validator the base records and this run lacks is worse, unless an exception names it', () => {
    const off = snap({ validators: { freshness: { failures: 1, volatile: 'clock' } } });
    const r = compareRatchet(snap(), off);
    assert.equal(r.status, 'worse');
    assert.equal(r.regressions[0].message, 'validator docsSync no longer runs');
    const ok = compareRatchet(snap(), off, { exceptions: [{ target: 'docsSync', accept: 0, reason: 'replaced by docsCoverage this release' }] });
    assert.equal(ok.status, 'ok');
    assert.equal(ok.exceptions.length, 1);
  });

  it('rule 7: a ratchet from another version is not compared', () => {
    const r = compareRatchet(snap(), snap({ docguardVersion: '1.1.0' }));
    assert.equal(r.status, 'unreadable');
    assert.match(r.reason, /run `docguard ratchet --update` first/);
  });
});

describe('the marker on the validator', () => {
  it('freshness, generated-staleness and suppressions depend on the clock; diff-suspicion on the commit', (t) => {
    const dir = makeTempDir('dg-115-meta-', t);
    git(dir, ['init', '-q', '-b', 'main']);
    git(dir, ['config', 'user.email', 't@example.com']);
    git(dir, ['config', 'user.name', 'Test']);
    put(dir, '.docguard.json', JSON.stringify({ projectName: 'r', profile: 'starter' }));
    put(dir, 'README.md', '# r\n');
    commitAll(dir, 'base');
    const data = JSON.parse(run(dir, ['ci', '--format', 'json', '--no-history']).out);
    const marked = Object.fromEntries(data.guard.validators.filter(v => v.volatile).map(v => [v.key, v.volatile]));
    assert.deepEqual(marked, { diffSuspicion: 'commit', freshness: 'clock', generatedStaleness: 'clock', suppressions: 'clock' });
  });
});

describe('ci --ratchet and docguard ratchet', () => {
  function repo(t) {
    const dir = makeTempDir('dg-115-', t);
    git(dir, ['init', '-q', '-b', 'main']);
    git(dir, ['config', 'user.email', 't@example.com']);
    git(dir, ['config', 'user.name', 'Test']);
    put(dir, '.docguard.json', JSON.stringify({ projectName: 'r', profile: 'starter' }));
    put(dir, 'README.md', '# r\n');
    commitAll(dir, 'base');
    assert.equal(run(dir, ['ratchet', '--update']).status, 0);
    commitAll(dir, 'ratchet');
    return dir;
  }

  it('exits 0 when nothing got worse, 1 when a total got worse, 2 when there is nothing to compare', (t) => {
    const dir = repo(t);
    assert.equal(run(dir, ['ci', '--ratchet', '--no-history']).status, 0, 'writing the ratchet file does not change its own totals');
    const ratchet = JSON.parse(readFileSync(join(dir, '.docguard-ratchet.json'), 'utf8'));
    ratchet.score += 5;
    // Under .docguard/, DocGuard's own state folder: a new JSON file at the root would itself be a finding.
    const higher = '.docguard/higher.json';
    mkdirSync(join(dir, '.docguard'), { recursive: true });
    writeFileSync(join(dir, higher), JSON.stringify(ratchet));
    const worse = run(dir, ['ci', '--ratchet', '--base-baseline', higher, '--no-history', '--format', 'json']);
    assert.equal(worse.status, 1);
    assert.equal(JSON.parse(worse.out).ratchet.regressions[0].target, 'score');
    assert.equal(run(dir, ['ci', '--ratchet', 'missing.json', '--no-history']).status, 2);
  });

  it('rule 4: --base compares with the committed file at a ref, and a lowered ratchet file fails', (t) => {
    const dir = repo(t);
    assert.equal(run(dir, ['ci', '--ratchet', '--base', 'HEAD', '--no-history']).status, 0);
    const ratchet = JSON.parse(readFileSync(join(dir, '.docguard-ratchet.json'), 'utf8'));
    ratchet.score -= 10;
    writeFileSync(join(dir, '.docguard-ratchet.json'), `${JSON.stringify(ratchet, null, 2)}\n`);
    commitAll(dir, 'lower the bar');
    const lowered = run(dir, ['ci', '--ratchet', '--base', 'HEAD~1', '--no-history']);
    assert.equal(lowered.status, 1);
    assert.match(lowered.out, /the committed ratchet file was lowered/);
    assert.equal(run(dir, ['ci', '--ratchet', '--base', 'no-such-ref', '--no-history']).status, 2);
  });

  it('prints every active exception and the validators that are not gated', (t) => {
    const dir = repo(t);
    const ratchet = JSON.parse(readFileSync(join(dir, '.docguard-ratchet.json'), 'utf8'));
    ratchet.score += 1;
    const higher = '.docguard/higher.json';
    put(dir, higher, JSON.stringify(ratchet));
    put(dir, '.docguard-ratchet-exceptions.json', JSON.stringify({ exceptions: [{ target: 'score', accept: ratchet.score - 1, reason: 'README rewrite lands next week' }] }));
    const r = run(dir, ['ci', '--ratchet', '--base-baseline', higher, '--no-history']);
    assert.equal(r.status, 0);
    assert.match(r.out, /exception: score accepted at \d+ — README rewrite lands next week/);
    assert.match(r.out, /freshness \(clock\)/);
  });

  it('turning a validator off fails the gate; a ratchet file with a validator removed is lowered', (t) => {
    const dir = repo(t);
    const cfg = JSON.parse(readFileSync(join(dir, '.docguard.json'), 'utf8'));
    put(dir, '.docguard.json', JSON.stringify({ ...cfg, enforcement: 'standard', validators: { docsCoverage: false } }));
    const off = run(dir, ['ci', '--ratchet', '--no-history']);
    assert.equal(off.status, 1, off.out);
    assert.match(off.out, /validator docsCoverage no longer runs/);
    put(dir, '.docguard.json', JSON.stringify(cfg));
    const ratchet = JSON.parse(readFileSync(join(dir, '.docguard-ratchet.json'), 'utf8'));
    delete ratchet.validators.docsCoverage;
    writeFileSync(join(dir, '.docguard-ratchet.json'), `${JSON.stringify(ratchet, null, 2)}\n`);
    commitAll(dir, 'drop a validator from the file');
    const lowered = run(dir, ['ci', '--ratchet', '--base', 'HEAD~1', '--no-history']);
    assert.equal(lowered.status, 1, lowered.out);
    assert.match(lowered.out, /docsCoverage \(in \.docguard-ratchet\.json\): validator docsCoverage no longer runs/);
  });

  it('a pull request that lowers the file fails with --base <target>; without a base, CI prints that the file is not protected', (t) => {
    const dir = repo(t);
    git(dir, ['checkout', '-q', '-b', 'feature']);
    const ratchet = JSON.parse(readFileSync(join(dir, '.docguard-ratchet.json'), 'utf8'));
    ratchet.score -= 20;
    writeFileSync(join(dir, '.docguard-ratchet.json'), `${JSON.stringify(ratchet, null, 2)}\n`);
    commitAll(dir, 'lower the bar in the pull request');
    assert.equal(run(dir, ['ci', '--ratchet', '--base', 'main', '--no-history']).status, 1);
    const r = spawnSync(process.execPath, [CLI, 'ci', '--ratchet', '--no-history', '--dir', dir], { encoding: 'utf8', env: { ...ENV, CI: 'true' } });
    assert.equal(r.status, 0, 'the bare form compares with the lowered file and passes');
    assert.match(r.stdout, /note: no --base was given/);
  });

  it('refuses --ratchet with another gate flag, a base that starts with -, and files outside the project', (t) => {
    const dir = repo(t);
    for (const extra of [['--threshold', '80'], ['--fail-on-warning'], ['--fail-on-inconclusive']]) {
      const r = run(dir, ['ci', '--ratchet', ...extra, '--no-history']);
      assert.equal(r.status, 2, extra.join(' '));
      assert.match(r.err, /--ratchet cannot be combined with/);
    }
    const dash = run(dir, ['ci', '--ratchet', '--base', '--output=/tmp/x', '--no-history', '--format', 'json']);
    assert.equal(dash.status, 2);
    const outside = makeTempDir('dg-115-out-', t);
    assert.equal(run(dir, ['ci', '--ratchet', join(outside, 'r.json'), '--no-history']).status, 2);
    assert.equal(run(dir, ['ci', '--ratchet', '--base-baseline', '../elsewhere.json', '--no-history']).status, 2);
    const update = run(dir, ['ratchet', '--update', '--ratchet', join(outside, 'r.json')]);
    assert.equal(update.status, 2);
    assert.equal(existsSync(join(outside, 'r.json')), false, 'nothing is written outside the project');
  });

  it('rejects dangling symlinks, outside symlinks, and handles inside vs escaping symlink writes cleanly', async (t) => {
    const { insideProject } = await import('../cli/commands/ratchet.mjs');
    const { safeWrite, WritePathError } = await import('../cli/writers/generate-io.mjs');
    const { lstatSync, rmSync } = await import('node:fs');
    const dir = repo(t);
    const outside = makeTempDir('dg-115-symout-', t);

    // 1. Dangling symlink pointing outside project must return false and must NOT write outside
    const danglingTarget = join(outside, 'missing-ratchet.json');
    symlinkSync(danglingTarget, join(dir, 'dangling-ratchet.json'));
    assert.equal(insideProject(dir, 'dangling-ratchet.json'), false, 'dangling symlink must not be inside project');
    const danglingUpdate = run(dir, ['ratchet', '--update', '--ratchet', 'dangling-ratchet.json']);
    assert.equal(danglingUpdate.status, 2);
    assert.doesNotMatch(danglingUpdate.err, /\n\s+at\s+/, 'must exit cleanly without stack trace');
    assert.equal(existsSync(danglingTarget), false, 'ratchet --update must not create dangling symlink target outside project');

    // 2. Existing outside target symlink must return false and must NOT overwrite
    const outsideExisting = join(outside, 'existing.json');
    writeFileSync(outsideExisting, '{"untouched":true}');
    symlinkSync(outsideExisting, join(dir, 'outside-ratchet.json'));
    assert.equal(insideProject(dir, 'outside-ratchet.json'), false, 'symlink pointing outside must return false');
    const outsideUpdate = run(dir, ['ratchet', '--update', '--ratchet', 'outside-ratchet.json']);
    assert.equal(outsideUpdate.status, 2);
    assert.doesNotMatch(outsideUpdate.err, /\n\s+at\s+/);
    assert.equal(readFileSync(outsideExisting, 'utf8'), '{"untouched":true}');

    // 3. Default .docguard-ratchet.json symlinked outside (no --ratchet flag) must exit 2 cleanly without stack trace
    const defaultDir = repo(t);
    rmSync(join(defaultDir, '.docguard-ratchet.json'));
    const defaultOutside = join(outside, 'default-outside.json');
    writeFileSync(defaultOutside, '{"untouched":"default"}');
    symlinkSync(defaultOutside, join(defaultDir, '.docguard-ratchet.json'));
    const defaultRes = run(defaultDir, ['ratchet', '--update']);
    assert.equal(defaultRes.status, 2, `default symlinked ratchet --update must exit 2: ${defaultRes.out}\n${defaultRes.err}`);
    assert.match(defaultRes.err, /outside the project/i);
    assert.doesNotMatch(defaultRes.err, /\n\s+at\s+/, 'default symlink refusal must not print a stack trace');
    assert.equal(readFileSync(defaultOutside, 'utf8'), '{"untouched":"default"}');

    // 4. Inside-project symlink writes through to the real target (preserving the symlink), while outside/dangling throw WritePathError
    writeFileSync(join(dir, 'inside-target.txt'), 'keep');
    symlinkSync(join(dir, 'inside-target.txt'), join(dir, 'inside-link.txt'));
    assert.equal(insideProject(dir, 'inside-link.txt'), true, 'symlink resolved inside root is insideProject');
    safeWrite(join(dir, 'inside-link.txt'), 'updated-through-link', { projectDir: dir });
    assert.equal(lstatSync(join(dir, 'inside-link.txt')).isSymbolicLink(), true, 'inside-link.txt must stay a symlink');
    assert.equal(readFileSync(join(dir, 'inside-target.txt'), 'utf8'), 'updated-through-link');
    assert.throws(() => safeWrite(join(dir, 'dangling-ratchet.json'), 'overwrite', { projectDir: dir }), WritePathError);
    assert.throws(() => safeWrite(join(dir, 'outside-ratchet.json'), 'overwrite', { projectDir: dir }), WritePathError);
  });
});
