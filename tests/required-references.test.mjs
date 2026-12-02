/**
 * Required references and the trace row (specs/114-required-references, issue 730).
 * Every fixture is a real repository and every command is the real CLI.
 *
 * @req docguard.required-references#FR-001
 * @req docguard.required-references#FR-002
 * @req docguard.required-references#FR-003
 * @req docguard.required-references#FR-004
 * @req docguard.required-references#FR-005
 * @req docguard.required-references#FR-006
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureGit } from './helpers/git.mjs';
import { makeTempDir } from './helpers/temp-dir.mjs';
import { unsafePatternReason } from '../cli/scanners/spec-references.mjs';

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
const WORK_ITEM = { kind: 'work-item', pattern: '\\bABC-\\d+\\b', exemptWith: 'Work-Item-Exempt' };

/** A repository with one spec and its test, then a code change committed with `message`. */
function change(t, references, message) {
  const dir = makeTempDir('dg-114-', t);
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['config', 'user.email', 't@example.com']);
  git(dir, ['config', 'user.name', 'Test']);
  put(dir, '.docguard.json', JSON.stringify({ projectName: 'synth', profile: 'starter', ...(references ? { specFirst: { references } } : {}) }));
  put(dir, 'specs/001-export/spec.md', '# export\n\n**Spec ID**: `acme.export`\n\n- **FR-001**: export MUST work.\n');
  put(dir, 'tests/export.test.js', '/** @req acme.export#FR-001 */\ntest("export", () => {});\n');
  put(dir, 'src/app.js', 'export const app = 1;\n');
  git(dir, ['add', '-A']);
  run(dir, ['specs', '--write']);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-qm', 'base']);
  put(dir, 'src/app.js', 'export const app = 2;\n');
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-qm', message]);
  return dir;
}
const require_ = (dir, ...extra) => run(dir, ['specs', 'require', '--since', 'HEAD~1', '--format', 'json', ...extra]);

describe('a work item is required too', () => {
  it('spec and work item: covered; spec only: uncovered and named missing; an exemption with a reason covers it', (t) => {
    const both = json(require_(change(t, [WORK_ITEM], 'change\n\nSpec: acme.export\nImplements ABC-123')));
    assert.equal(both.status, 'covered');
    assert.deepEqual(both.trace.workItems, { 'work-item': ['ABC-123'] });

    const specOnlyDir = change(t, [WORK_ITEM], 'change\n\nSpec: acme.export');
    const specOnly = require_(specOnlyDir);
    assert.equal(specOnly.status, 1);
    assert.deepEqual(json(specOnly).missingReferences, ['work-item']);
    assert.match(run(specOnlyDir, ['specs', 'require', '--since', 'HEAD~1']).out, /Reference work-item: MISSING/);

    const exempt = json(require_(change(t, [WORK_ITEM], 'change\n\nSpec: acme.export\nWork-Item-Exempt: hotfix — production outage rollback')));
    assert.equal(exempt.status, 'covered');
    assert.equal(exempt.referenceChecks[0].exemption.reason, 'hotfix — production outage rollback');

    const short = json(require_(change(t, [WORK_ITEM], 'change\n\nSpec: acme.export\nWork-Item-Exempt: oops')));
    assert.equal(short.status, 'uncovered');
  });
});

describe('the pipeline says whether the item exists', () => {
  it('runs existsCommand per id without a shell; exit 0 counts, another exit does not, a failure is inconclusive', (t) => {
    const dir = change(t, null, 'x');
    const log = join(dir, 'calls.txt');
    // The id arrives as the last argument (process.argv[1] of `node -e`); the command logs what it received.
    const rule = { ...WORK_ITEM, pattern: '\\bABC-[0-9;$`a-z]+', existsCommand: [process.execPath, '-e', `require("fs").appendFileSync(${JSON.stringify(log)}, process.argv[1] + "\\n"); process.exit(process.argv[1] === "ABC-1" ? 0 : 3)`] };
    const ok = json(require_(change(t, [rule], 'change\n\nSpec: acme.export\nABC-1 and ABC-2')));
    assert.equal(ok.status, 'covered');
    assert.deepEqual(ok.referenceChecks[0].counted, ['ABC-1']);
    assert.deepEqual(ok.unresolvedReferences, [{ kind: 'work-item', id: 'ABC-2' }]);
    const hostile = json(require_(change(t, [rule], 'change\n\nSpec: acme.export\nABC-1;touch$pwned`x`')));
    assert.equal(hostile.status, 'uncovered', 'the whole token is one argument, which does not exist');
    assert.equal(existsSync(join(process.cwd(), 'pwned')), false);
    assert.equal(existsSync(join(dir, 'pwned')), false);
    assert.match(readFileSync(log, 'utf8'), /ABC-1;touch\$pwned`x`/);
    const broken = require_(change(t, [{ ...WORK_ITEM, existsCommand: ['/nonexistent/command-that-does-not-exist'] }], 'change\n\nSpec: acme.export\nABC-1'));
    assert.equal(broken.status, 2);
    assert.equal(json(broken).status, 'inconclusive');
  });
});

describe('an unsafe pattern is refused', () => {
  it('refuses nested quantifiers, back-references, overlong and broken patterns, and never runs them', (t) => {
    assert.equal(unsafePatternReason('\\bABC-\\d+\\b'), null);
    assert.equal(unsafePatternReason('(?:ABC|DEF)-\\d+'), null);
    assert.match(unsafePatternReason('(a+)+$'), /nests a quantifier/);
    assert.match(unsafePatternReason('((ab)*)*'), /nests a quantifier/);
    assert.match(unsafePatternReason('(a)\\1'), /back-reference/);
    assert.match(unsafePatternReason('x'.repeat(201)), /longer than 200/);
    assert.match(unsafePatternReason('(unclosed'), /does not compile/);
    const dir = change(t, [{ kind: 'work-item', pattern: '(a+)+$' }], `change\n\nSpec: acme.export\n${'a'.repeat(40)}!`);
    const started = Date.now();
    const r = require_(dir);
    assert.equal(r.status, 2);
    assert.match(json(r).reason, /refused: it nests a quantifier/);
    assert.ok(Date.now() - started < 20000);
    const found = json(run(dir, ['guard', '--format', 'json'])).findings.filter(f => f.code === 'SPR015');
    assert.equal(found.length, 1);
    assert.equal(found[0].location, '.docguard.json');
  });
});

describe('one trace row per change', () => {
  it('names the specs, the requirements, the work items and the tests that carry @req for them', (t) => {
    const r = json(require_(change(t, [WORK_ITEM], 'change\n\nImplements acme.export#FR-001 for ABC-7')));
    assert.deepEqual(r.trace.specIds, ['acme.export']);
    assert.deepEqual(r.trace.requirementIds, ['acme.export#FR-001']);
    assert.deepEqual(r.trace.workItems, { 'work-item': ['ABC-7'] });
    assert.deepEqual(r.trace.tests, [{ requirementId: 'acme.export#FR-001', file: 'tests/export.test.js', line: 1 }]);
    const schema = JSON.parse(readFileSync(join(ROOT, 'schemas/docguard-spec-first-result.schema.json'), 'utf8'));
    for (const key of schema.required) assert.ok(key in r, `the result carries ${key}`);
  });
});

describe('nothing changes without the key', () => {
  it('decides as in 0.51.0, and the JSON only gains the trace row', (t) => {
    const r = json(require_(change(t, null, 'change\n\nSpec: acme.export')));
    assert.equal(r.status, 'covered');
    assert.deepEqual(r.referenceChecks, []);
    assert.deepEqual(r.missingReferences, []);
    assert.ok(r.trace);
  });
});
