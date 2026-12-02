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
  // Through a file: Linux caps one argument at 128 KiB (MAX_ARG_STRLEN), and some messages here are longer.
  const messageFile = join(makeTempDir('dg-114-msg-', t), 'message.txt');
  writeFileSync(messageFile, message);
  git(dir, ['commit', '-q', '-F', messageFile]);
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
    // Overlapping alternatives in a repeated group: exponential on a failing match.
    for (const pattern of ['(a|a)+$', '(\\w|\\d)+$', '(?:x|xy){2,}$', '((a|b)c)*$']) {
      const started = Date.now();
      assert.match(unsafePatternReason(pattern) || '', /repeats a group that has alternatives/, pattern);
      assert.ok(Date.now() - started < 50, 'the check itself is instant');
    }
    assert.equal(unsafePatternReason('(?:ABC|DEF)-\\d+'), null, 'alternatives in a group that is not repeated are fine');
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

describe('the second guard and the option-like id', () => {
  it('a pattern the check lets through cannot hold the gate: matching stops after 5 seconds', (t) => {
    // Adjacent unbounded quantifiers are allowed (polynomial), and this one is slow on a long line.
    const rule = { kind: 'work-item', pattern: '\\w+\\w+\\w+\\w+!' };
    const dir = change(t, [rule], `change\n\nSpec: acme.export\n${'a'.repeat(200000)}`);
    const started = Date.now();
    const r = require_(dir);
    assert.ok(Date.now() - started < 30000, 'returns soon after the 5-second bound');
    assert.equal(r.status, 2);
    assert.match(json(r).reason, /ran past 5 seconds and was stopped/);
  });

  it('an id that starts with - is never passed to existsCommand', (t) => {
    const dir = change(t, null, 'x');
    const log = join(dir, 'calls.txt');
    const rule = { ...WORK_ITEM, pattern: '-?-?ABC-\\d+', existsCommand: [process.execPath, '-e', `require("fs").appendFileSync(${JSON.stringify(log)}, process.argv[1] + "\\n"); process.exit(0)`] };
    const r = json(require_(change(t, [rule], 'change\n\nSpec: acme.export\nsee --ABC-9')));
    assert.equal(r.status, 'uncovered');
    assert.deepEqual(r.unresolvedReferences, [{ kind: 'work-item', id: '--ABC-9', reason: 'starts with "-", so it is not passed to existsCommand' }]);
    assert.equal(existsSync(log), false, 'the program never ran');
  });
});

describe('every status has the schema\'s shape', () => {
  const schema = JSON.parse(readFileSync(join(ROOT, 'schemas/docguard-spec-first-result.schema.json'), 'utf8'));
  // A small validator for the keywords this schema uses.
  const check = (value, node, at = '$') => {
    if (node.const !== undefined) assert.equal(value, node.const, at);
    if (node.enum) assert.ok(node.enum.includes(value), `${at}: ${JSON.stringify(value)} not in ${node.enum}`);
    if (node.type) {
      const types = [].concat(node.type);
      const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value;
      assert.ok(types.includes(kind) || (kind === 'integer' && types.includes('number')), `${at}: ${kind} is not ${types}`);
    }
    if (node.required) for (const key of node.required) assert.ok(value && key in value, `${at} lacks ${key}`);
    if (node.properties && value && typeof value === 'object') for (const [key, sub] of Object.entries(node.properties)) if (key in value) check(value[key], sub, `${at}.${key}`);
    if (node.items && Array.isArray(value)) value.forEach((item, i) => check(item, node.items, `${at}[${i}]`));
    if (node.additionalProperties && typeof node.additionalProperties === 'object' && value && typeof value === 'object') for (const [key, sub] of Object.entries(value)) if (!node.properties?.[key]) check(sub, node.additionalProperties, `${at}.${key}`);
  };
  it('covered, exempt, not-governed, uncovered, and inconclusive from each cause', (t) => {
    const cases = [
      ['covered', require_(change(t, [WORK_ITEM], 'change\n\nSpec: acme.export\nABC-1'))],
      ['exempt', require_(change(t, null, 'change\n\nSpec-Exempt: deps — bump the lockfile only'))],
      ['uncovered', require_(change(t, [WORK_ITEM], 'change\n\nSpec: acme.export'))],
      ['inconclusive', require_(change(t, null, 'x'), '--since', 'no-such-ref')],
      ['inconclusive', require_(change(t, [{ kind: 'work-item', pattern: '(a|a)+$' }], 'change\n\nSpec: acme.export'))],
      ['inconclusive', require_(change(t, [{ ...WORK_ITEM, existsCommand: ['/nonexistent/command-that-does-not-exist'] }], 'change\n\nSpec: acme.export\nABC-1'))],
      ['inconclusive', require_(change(t, [{ kind: 'work-item', pattern: '\\w+\\w+\\w+\\w+!' }], `change\n\nSpec: acme.export\n${'a'.repeat(5000)}`))],
    ];
    const docOnly = change(t, null, 'x');
    put(docOnly, 'README.md', '# docs only\n');
    git(docOnly, ['add', '-A']);
    git(docOnly, ['commit', '-qm', 'docs']);
    cases.push(['not-governed', require_(docOnly)]);
    for (const [status, r] of cases) {
      const data = json(r);
      assert.equal(data.status, status, r.out);
      check(data, schema);
    }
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
