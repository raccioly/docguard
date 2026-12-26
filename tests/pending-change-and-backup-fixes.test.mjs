/**
 * Issue 769: backup growth, the range `--changed-only` compares, and comment words in DSP001.
 *
 * @req docguard.pending-change-and-backup-fixes#FR-001
 * @req docguard.pending-change-and-backup-fixes#FR-002
 * @req docguard.pending-change-and-backup-fixes#FR-003
 * @req docguard.pending-change-and-backup-fixes#FR-004
 * @req docguard.pending-change-and-backup-fixes#FR-005
 */
import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureGit } from './helpers/git.mjs';
import { makeTempDir } from './helpers/temp-dir.mjs';
import { safeWrite } from '../cli/writers/generate-io.mjs';
import { liteValidatorsConfig } from '../cli/commands/guard.mjs';
import { validateDiffSuspicion } from '../cli/validators/diff-suspicion.mjs';
import { generateFromSpecKit } from '../cli/scanners/speckit.mjs';

const CLI = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'cli', 'docguard.mjs');
const HAS_PYTHON = ['python3', 'python'].some(cmd => spawnSync(cmd, ['--version']).status === 0);

function write(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), content);
  }
}

function commit(dir, message) {
  fixtureGit(dir, ['add', '-A']);
  fixtureGit(dir, ['commit', '-qm', message]);
}

function repo(t, files) {
  const dir = makeTempDir('dg-769-', t);
  fixtureGit(dir, ['init', '-q', '-b', 'main']);
  fixtureGit(dir, ['config', 'user.email', 't@example.com']);
  fixtureGit(dir, ['config', 'user.name', 'T']);
  write(dir, files);
  commit(dir, 'first');
  return dir;
}

// ── User Story 1: backups ────────────────────────────────────────────────────

const DOC = 'docs-canonical/TEST-SPEC.md';
const version = n => `# Test Spec\n\nRevision ${n}, written by a person.\n`;
const backups = dir => readdirSync(join(dir, 'docs-canonical')).filter(n => n.endsWith('.bak')).sort();
const backupBodies = dir => backups(dir).map(n => readFileSync(join(dir, 'docs-canonical', n), 'utf8'));

describe('FR-001: a backup is written only when content could be lost', () => {
  it('keeps one .bak when every replaced version is committed', t => {
    const dir = repo(t, { '.gitignore': '*.bak\n', [DOC]: version(1) });
    for (let n = 2; n <= 5; n++) {
      safeWrite(join(dir, DOC), version(n));
      commit(dir, `revision ${n}`);
    }
    assert.deepEqual(backups(dir), ['TEST-SPEC.md.bak']);
    assert.deepEqual(backupBodies(dir), [version(1)], 'the first backup is never replaced');
  });

  it('keeps no copy of a write that only refreshes DocGuard-owned section bodies', t => {
    const owned = n => `# Test Spec\n\nA person wrote this.\n\n<!-- docguard:section id=map source=code -->\nrow ${n}\n<!-- /docguard:section -->\n`;
    const dir = repo(t, { '.gitignore': '*.bak\n', [DOC]: owned(1) });
    for (let n = 2; n <= 5; n++) safeWrite(join(dir, DOC), owned(n));
    assert.deepEqual(backups(dir), ['TEST-SPEC.md.bak']);
  });

  it('keeps one copy, not two, of the same uncommitted content', t => {
    const dir = repo(t, { '.gitignore': '*.bak\n', [DOC]: version(1) });
    safeWrite(join(dir, DOC), version(2));
    for (const next of [3, 4]) {
      writeFileSync(join(dir, DOC), version('edited'));
      spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 15)']); // a new timestamp
      safeWrite(join(dir, DOC), version(next));
    }
    assert.equal(backupBodies(dir).filter(b => b === version('edited')).length, 1);
  });

  it('control: an uncommitted edit stays recoverable', t => {
    const dir = repo(t, { '.gitignore': '*.bak\n', [DOC]: version(1) });
    safeWrite(join(dir, DOC), version(2));
    commit(dir, 'revision 2');
    writeFileSync(join(dir, DOC), version('uncommitted'));
    safeWrite(join(dir, DOC), version(3));
    assert.ok(backupBodies(dir).includes(version('uncommitted')));
  });

  it('control: content that Git holds only under another path is not taken as safe', t => {
    const dir = repo(t, { '.gitignore': '*.bak\n', [DOC]: version(1), 'other.md': version('elsewhere') });
    safeWrite(join(dir, DOC), version(2));
    writeFileSync(join(dir, DOC), version('elsewhere'));
    safeWrite(join(dir, DOC), version(3));
    assert.ok(backupBodies(dir).includes(version('elsewhere')));
  });

  it('control: outside Git every distinct version is kept', t => {
    const dir = makeTempDir('dg-769-nogit-', t);
    write(dir, { [DOC]: version(1) });
    safeWrite(join(dir, DOC), version(2));
    safeWrite(join(dir, DOC), version(3));
    assert.deepEqual(backupBodies(dir).sort(), [version(1), version(2)]);
  });
});

describe('FR-002: the Spec Kit scanner never replaces its first backup', () => {
  it('a second REQUIREMENTS.md write keeps the original recoverable', t => {
    const dir = makeTempDir('dg-769-speckit-', t);
    const original = '# Requirements\n\nWritten by a person.\n';
    write(dir, {
      '.specify/memory/constitution.md': '# Constitution\n',
      'specs/001-a/spec.md': '# Feature A\n\n- **FR-001**: one\n',
      'REQUIREMENTS.md': original,
    });
    generateFromSpecKit(dir, {}, { force: true });
    write(dir, { 'specs/001-a/spec.md': '# Feature A\n\n- **FR-001**: two\n' });
    generateFromSpecKit(dir, {}, { force: true });
    const kept = readdirSync(dir).filter(n => n.startsWith('REQUIREMENTS.md.') && n.endsWith('.bak'));
    assert.ok(kept.some(n => readFileSync(join(dir, n), 'utf8') === original), `backups: ${kept}`);
  });
});

// ── User Story 2: the range --changed-only compares ──────────────────────────

const BILLING = 'export function invoiceWindow() { return 30; }\nexport function settlementGrace() { return 5; }\n';
const ARCHITECTURE = '# Architecture\n`src/billing.js` enforces `invoiceWindow` and `settlementGrace` rules.\n';
// DSP001 raised to high runs under --changed-only on main too, so the controls hold on both sides of the change.
const HIGH = { '.docguard.json': '{"projectName":"x","findingSeverity":{"DSP001":"high"}}\n' };
const REMOVED = 'export function ping() { return true; }\n';

function billingRepo(t, extra = {}) {
  const dir = repo(t, { 'src/billing.js': BILLING, 'docs-canonical/ARCHITECTURE.md': ARCHITECTURE, ...extra });
  write(dir, { 'src/other.js': 'export const other = 1;\n' });
  commit(dir, 'second');
  return dir;
}

function lite(dir, args = [], env = {}) {
  const r = spawnSync(process.execPath, [CLI, 'guard', '--changed-only', '--format', 'json', ...args], {
    cwd: dir, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', ...env },
  });
  const out = JSON.parse(r.stdout);
  return { status: r.status, stderr: r.stderr, dsp: out.findings.filter(f => f.code === 'DSP001') };
}

describe('FR-003, FR-004: --changed-only reads the commit being made', () => {
  it('reports a staged removal of documented symbols before the commit', t => {
    const dir = billingRepo(t);
    write(dir, { 'src/billing.js': REMOVED });
    fixtureGit(dir, ['add', '-A']);
    const r = lite(dir, ['--fail-on-warning']);
    assert.equal(r.dsp.length, 1);
    assert.match(r.dsp[0].message, /HEAD\.\.working tree/);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /1 file\(s\) changed since HEAD \(staged, unstaged and untracked\)/);
  });

  it('reports an unstaged removal, and works under diff.mnemonicPrefix and diff.noprefix', t => {
    const dir = billingRepo(t);
    write(dir, { 'src/billing.js': REMOVED });
    for (const key of ['diff.mnemonicPrefix', 'diff.noprefix']) {
      fixtureGit(dir, ['config', key, 'true']);
      assert.equal(lite(dir).dsp.length, 1, key);
      fixtureGit(dir, ['config', '--unset', key]);
    }
  });

  it('does not report the previous commit on the next, unrelated commit', t => {
    const dir = billingRepo(t, HIGH);
    write(dir, { 'src/billing.js': REMOVED });
    commit(dir, 'remove both');
    write(dir, { 'src/other.js': 'export const other = 2;\n' });
    fixtureGit(dir, ['add', '-A']);
    const r = lite(dir);
    assert.deepEqual(r.dsp, []);
    assert.match(r.stderr, /\(1 file\(s\) changed since HEAD /);
  });

  it('resolves changed files from the repository root when the project is a subdirectory', t => {
    // Only a comment changes, so the new side must be read from disk to see that no code did.
    const pkg = 'packages/app';
    const dir = repo(t, {
      [`${pkg}/src/billing.js`]: `// invoiceWindow and settlementGrace\n${BILLING}`,
      [`${pkg}/docs-canonical/ARCHITECTURE.md`]: ARCHITECTURE.replace('src/billing.js', `${pkg}/src/billing.js`),
    });
    write(dir, { [`${pkg}/src/billing.js`]: BILLING });
    const run = validateDiffSuspicion(join(dir, pkg), { changedSinceRef: null, changedInWorkingTree: true });
    assert.deepEqual(run.findings, []);
    assert.match(run.applies.evidence, /1 code file\(s\) changed, none with a semantic removal/);
  });

  it('control: --since HEAD~1 and a clean tree still compare HEAD~1..HEAD', t => {
    const dir = billingRepo(t, HIGH);
    write(dir, { 'src/billing.js': REMOVED });
    commit(dir, 'remove both');
    for (const args of [[], ['--since', 'HEAD~1']]) {
      const r = lite(dir, args);
      assert.equal(r.dsp.length, 1);
      assert.match(r.dsp[0].message, /\(HEAD~1\.\.HEAD\)/);
      assert.match(r.stderr, /changed since HEAD~1\)/);
    }
    write(dir, { 'src/other.js': 'export const other = 2;\n' });
    assert.match(lite(dir, ['--since', 'HEAD~1']).dsp[0].message, /\(HEAD~1\.\.HEAD\)/, 'an explicit range ignores the working tree');
  });

  it('control: an untracked file alone does not turn off the HEAD~1..HEAD check', t => {
    const dir = billingRepo(t, HIGH);
    write(dir, { 'src/billing.js': REMOVED });
    commit(dir, 'remove both');
    write(dir, { 'artifact.txt': 'built\n' });
    assert.equal(lite(dir).dsp.length, 1);
  });

  it('a pending deletion alone is pending work, not the previous commit', t => {
    const dir = billingRepo(t);
    write(dir, { 'src/billing.js': REMOVED });
    commit(dir, 'remove both');
    rmSync(join(dir, 'src/other.js'));
    const r = lite(dir);
    assert.deepEqual(r.dsp, []);
    assert.match(r.stderr, /only deletions since HEAD/);
  });

  it('an explicit validators.<key>: false wins, except under strict', () => {
    const off = { validators: { diffSuspicion: false } };
    assert.equal(liteValidatorsConfig({ enforcement: 'standard', ...off }).diffSuspicion, false);
    assert.equal(liteValidatorsConfig({ enforcement: 'strict', ...off }).diffSuspicion, true);
    assert.equal(liteValidatorsConfig({}).diffSuspicion, true);
  });
});

// ── User Story 3: comment words ──────────────────────────────────────────────

function dspAfter(t, path, before, after) {
  const dir = repo(t, { [path]: before, 'docs-canonical/ARCHITECTURE.md': ARCHITECTURE.replace('src/billing.js', path) });
  write(dir, { [path]: after });
  commit(dir, 'change');
  return validateDiffSuspicion(dir, { changedSinceRef: 'HEAD~1' }).findings.filter(f => f.code === 'DSP001');
}

const COMMENT = 'Enforces invoiceWindow and settlementGrace billing bounds.';
const JS_KEPT = 'export function invoiceWindow() { return 30; }\nexport function settlementGrace() { return 7; }\n';
const PY = grace => `def invoiceWindow():\n    return 30\n\n\ndef settlementGrace():\n    return ${grace}\n`;

describe('FR-005: words of a removed comment are not removed code', () => {
  const cases = {
    'a line comment': [`// ${COMMENT}\n${BILLING}`, JS_KEPT],
    'a block comment over several lines': [`/*\n * ${COMMENT}\n * function invoiceWindow and class settlementGrace\n */\n${BILLING}`, JS_KEPT],
    'a trailing comment on a changed line': [BILLING.replace('return 5; }', `return 5; } // ${COMMENT}`), JS_KEPT],
    'CRLF line endings': [`// ${COMMENT}\n${BILLING}`.replace(/\n/g, '\r\n'), JS_KEPT.replace(/\n/g, '\r\n')],
  };
  for (const [name, [before, after]] of Object.entries(cases)) {
    for (const path of ['src/billing.js', 'src/billing.ts']) {
      it(`${name} (${path})`, t => assert.deepEqual(dspAfter(t, path, before, after), []));
    }
  }

  it('a Python comment', { skip: !HAS_PYTHON }, t => {
    assert.deepEqual(dspAfter(t, 'src/billing.py', `# ${COMMENT}\n${PY(5)}`, PY(7)), []);
  });

  it('removing a documented function with the comment still reports the function, not the comment', t => {
    const found = dspAfter(t, 'src/billing.js', `// ${COMMENT}\n${BILLING}`, 'export function invoiceWindow() { return 30; }\n');
    assert.equal(found.length, 1);
    assert.match(found[0].message, /settlementgrace/);
    assert.doesNotMatch(found[0].message, /invoicewindow/, 'invoiceWindow left only a comment');
  });

  it('control: removing a documented Python function still reports', { skip: !HAS_PYTHON }, t => {
    assert.equal(dspAfter(t, 'src/billing.py', `# ${COMMENT}\n${PY(5)}`, 'def invoiceWindow():\n    return 30\n').length, 1);
  });

  it('control: text that looks like a comment inside a string is code', t => {
    const before = `export const help = "// invoiceWindow and settlementGrace";\n`;
    assert.equal(dspAfter(t, 'src/billing.js', before, 'export const help = "";\n').length, 1);
  });

  it('control: a removed Python docstring still counts', { skip: !HAS_PYTHON }, t => {
    assert.equal(dspAfter(t, 'src/billing.py', `"""${COMMENT}"""\n${PY(5)}`, PY(7)).length, 1);
  });

  it('control: a file that does not parse keeps the word evidence', t => {
    assert.equal(dspAfter(t, 'src/billing.js', `// ${COMMENT}\nexport function (((\n`, 'export function ((((\n').length, 1);
  });
});
