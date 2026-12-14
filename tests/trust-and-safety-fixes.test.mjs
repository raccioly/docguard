/**
 * Regression suite for Phase 1 Trust & Safety Fixes (specs/119-trust-and-safety-fixes).
 *
 * @req docguard.trust-and-safety-fixes#SC-001
 * @req docguard.trust-and-safety-fixes#SC-002
 * @req docguard.trust-and-safety-fixes#SC-003
 * @req docguard.trust-and-safety-fixes#SC-004
 */

import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdirSync, writeFileSync, readFileSync, symlinkSync, rmSync, truncateSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import { makeTempDir } from './helpers/temp-dir.mjs';
import { fixtureGit } from './helpers/git.mjs';

import { applyMechanicalFixes } from '../cli/writers/mechanical.mjs';
import { validateChangelog } from '../cli/validators/changelog.mjs';
import { inspectSections } from '../cli/writers/sections.mjs';
import { hasGeneratedMarker, removeEndpoints } from '../cli/writers/api-reference.mjs';
import { commitFileTransaction } from '../cli/writers/file-transaction.mjs';
import { loadConfig, ConfigError } from '../cli/config.mjs';
import { readSection } from '../cli/scanners/doc-references.mjs';
import { globMatch, walkFiles } from '../cli/shared-ignore.mjs';
import { treeKey } from '../cli/sensor-cache.mjs';
import { selectMarkdownStatement } from '../cli/evidence/markdown.mjs';
import { validateSecurity } from '../cli/validators/security.mjs';
import { parseInlinePragma } from '../cli/findings.mjs';
import { buildTaskContextPacket } from '../cli/scanners/task-context.mjs';
import { changedFilesSince } from '../cli/shared-git.mjs';
import { buildImportGraph } from '../cli/scanners/import-graph.mjs';
import { extractJsSchemaBodies } from '../cli/scanners/js-ast.mjs';
import { scanSchemasDeep } from '../cli/scanners/schemas.mjs';
import { outlineFromSource } from '../cli/scanners/py-outline.mjs';
import { lex } from '../cli/scanners/pattern-lexer.mjs';
import { lexCLike } from '../cli/scanners/route-lexing.mjs';
import { scanRoutesDeep } from '../cli/scanners/routes.mjs';
import { parseSpecId } from '../cli/scanners/spec-ids.mjs';
import { validateDocsSync } from '../cli/validators/docs-sync.mjs';
import { validateDocQuality } from '../cli/validators/doc-quality.mjs';
import { validateSpecRegistry } from '../cli/validators/spec-registry.mjs';
import { detectUntouchedClaims } from '../cli/scanners/speckit.mjs';
import { validateReferenceExistence } from '../cli/validators/reference-existence.mjs';
import { extractDocumentedTests } from '../cli/validators/docs-diff.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI_ENTRY = join(REPO_ROOT, 'cli', 'docguard.mjs');

describe('Phase 1 Trust & Safety Fixes (specs/119-trust-and-safety-fixes)', () => {
  // @req docguard.trust-and-safety-fixes#FR-001
  it('FR-001: scopes replace-version, replace-count, and replace-anchor without corrupting external links or collections', (t) => {
    const dir = makeTempDir('dg-phase1-', t);
    mkdirSync(join(dir, 'docs-canonical'), { recursive: true });
    writeFileSync(join(dir, 'README.md'), [
      '# App',
      'Install `my-app@v1.0.0` (Node.js v1.0.0, prerelease 1.0.0-alpha.1).',
      'We have 2 tools ([ref](https://example.com/guide#old-anchor) and [local](docs-canonical/ARCH.md#old-anchor)).',
    ].join('\n'));
    writeFileSync(join(dir, 'docs-canonical', 'ARCH.md'), '# Architecture\n\n## New Anchor\n');

    const res = applyMechanicalFixes(dir, [
      {
        type: 'replace-version',
        file: 'README.md',
        packageName: 'my-app',
        found: '1.0.0',
        actual: '2.0.0',
      },
      {
        type: 'replace-count',
        file: 'README.md',
        found: 2,
        actual: 4,
        label: 'tools',
        actualSource: 'docguard.collections.tools',
      },
      {
        type: 'replace-count',
        file: 'README.md',
        found: 2,
        actual: 4,
        label: 'tools',
        actualSource: null,
      },
      {
        type: 'replace-anchor',
        doc: 'README.md',
        line: 3,
        from: 'old-anchor',
        to: 'new-anchor',
        targetFile: 'docs-canonical/ARCH.md',
      },
    ]);

    assert.equal(res.applied.length, 3);
    assert.equal(res.skipped.length, 1);
    const updated = readFileSync(join(dir, 'README.md'), 'utf8');
    assert.match(updated, /my-app@v2\.0\.0/);
    assert.match(updated, /Node\.js v1\.0\.0/);
    assert.match(updated, /1\.0\.0-alpha\.1/);
    assert.match(updated, /We have 4 tools/);
    assert.match(updated, /https:\/\/example\.com\/guide#old-anchor/);
    assert.match(updated, /docs-canonical\/ARCH\.md#new-anchor/);
  });

  // @req docguard.trust-and-safety-fixes#FR-002
  it('FR-002: fence-aware sections/api-reference and symlink-safe file transaction', (t) => {
    const doc = [
      '# API',
      '<!-- docguard:generated true -->',
      '```markdown',
      '<!-- docguard:section id="fake" -->',
      '### DELETE /fake',
      '```',
      '~~~md',
      '<!-- docguard:section id="fake2" -->',
      '~~~',
      '## Endpoints',
      '### GET /real',
      'Ok',
    ].join('\n');

    const sections = inspectSections(doc);
    assert.equal(sections.sections.length, 0);
    assert.equal(hasGeneratedMarker(doc), true);
    const stripped = removeEndpoints(doc, [{ method: 'DELETE', path: '/fake' }]);
    assert.match(stripped.content, /### DELETE \/fake/);
    const strippedReal = removeEndpoints(doc, [{ method: 'GET', path: '/real' }]);
    assert.doesNotMatch(strippedReal.content, /### GET \/real/);

    const dir = makeTempDir('dg-phase1-', t);
    const realFile = join(dir, 'target.txt');
    const symFile = join(dir, 'link.txt');
    writeFileSync(realFile, 'orig');
    symlinkSync(realFile, symFile);
    assert.throws(() => {
      commitFileTransaction([{ path: symFile, content: 'evil' }]);
    }, /symlink/i);
    assert.throws(() => {
      commitFileTransaction([
        { path: join(dir, 'a.txt'), content: '1' },
        { path: join(dir, '.', 'a.txt'), content: '2' },
      ]);
    }, /repeats target/i);
  });

  // @req docguard.trust-and-safety-fixes#FR-003
  // @req docguard.trust-and-safety-fixes#FR-004
  it('FR-003 & FR-004: distribution and CI hardening contracts', () => {
    const action = readFileSync(join(REPO_ROOT, 'action.yml'), 'utf8');
    assert.doesNotMatch(action, /\bnpx docguard-cli (?:guard|init|fix|specs|ci|diff|score) --dir\b/);
    assert.doesNotMatch(action, /^\s*git add -A/m);
    assert.match(action, /RUNNER_TEMP/);
    assert.match(action, /docguard-fix-output\.txt/);
    assert.match(action, /github\.paginate/);

    const dockerignore = readFileSync(join(REPO_ROOT, '.dockerignore'), 'utf8');
    assert.match(dockerignore, /^\.git$/m);
    assert.match(dockerignore, /^tests$/m);

    const dockerfile = readFileSync(join(REPO_ROOT, 'Dockerfile'), 'utf8');
    assert.match(dockerfile, /apk add --no-cache git/);
    assert.match(dockerfile, /safe\.directory\s+\/workspace/);
    assert.ok(dockerfile.indexOf('safe.directory') < dockerfile.indexOf('USER node'), 'safe.directory must be configured before switching to USER node');
    assert.match(dockerfile, /^USER node$/m);

    const wrapper = readFileSync(join(REPO_ROOT, 'docguard_cli', 'wrapper.py'), 'utf8');
    assert.doesNotMatch(wrapper, /docguard-cli@latest/);
    assert.match(wrapper, /from importlib\.metadata import/);
    assert.match(wrapper, /pkg_version\("docguard-cli"\)/);
  });

  // @req docguard.trust-and-safety-fixes#FR-005
  it('FR-005: strict ConfigError, prototype-safe deepMerge, and multi-byte readSection advancement', (t) => {
    const dir = makeTempDir('dg-phase1-', t);
    writeFileSync(join(dir, '.docguard.json'), '["bad"]');
    assert.throws(() => loadConfig(dir, { throwOnError: true }), ConfigError);

    writeFileSync(join(dir, '.docguard.json'), '{"projectName":"t","version":"0.1","__proto__":{"polluted":true}}');
    const merged = loadConfig(dir);
    assert.equal({}.polluted, undefined);
    assert.equal(merged.projectName, 't');

    mkdirSync(join(dir, 'docs-canonical'), { recursive: true });
    writeFileSync(join(dir, 'docs-canonical', 'GUIDE.md'), '# Guide\n\nOlá mundo 🚀 texto\n');
    writeFileSync(join(dir, '.docguard.json'), '{"projectName":"t","version":"0.1"}');
    const s = readSection(dir, loadConfig(dir), { doc: 'docs-canonical/GUIDE.md', heading: 'Guide', maxBytes: 2 });
    assert.ok(s.nextOffset > 0);
  });

  // @req docguard.trust-and-safety-fixes#FR-006
  it('FR-006: ReDoS-safe glob matching, symlink-safe walkFiles, and rename-safe treeKey', (t) => {
    const start = Date.now();
    const evil = 'a/'.repeat(60) + 'b';
    assert.equal(globMatch(evil, ['a/**/b/**/c/**/d/**/e']), false);
    assert.ok(Date.now() - start < 200);

    const dir = makeTempDir('dg-phase1-', t);
    const out = makeTempDir('dg-phase1-', t);
    writeFileSync(join(out, 'secret.txt'), 'secret');
    mkdirSync(join(dir, 'src'), { recursive: true });
    mkdirSync(join(dir, 'docs-real'), { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Agents\n');
    writeFileSync(join(dir, 'docs-real', 'guide.md'), '# Guide\n');
    writeFileSync(join(dir, 'src', 'a.js'), 'export const a = 1;');
    symlinkSync(join(dir, 'AGENTS.md'), join(dir, 'CLAUDE.md'));
    symlinkSync(join(dir, 'docs-real'), join(dir, 'docs-link'));
    symlinkSync(out, join(dir, 'src', 'escape'));
    symlinkSync(dir, join(dir, 'src', 'loop'));
    const seen = [];
    const errors = [];
    const complete = walkFiles(dir, f => seen.push(f), { onError: (err, p) => errors.push({ err, p }) });
    assert.ok(seen.some(f => f.endsWith('a.js')));
    assert.ok(seen.some(f => f.endsWith('CLAUDE.md')), 'inside-repo file symlink must be walked');
    assert.ok(seen.some(f => f.endsWith('guide.md')), 'inside-repo dir symlink must be walked');
    assert.ok(!seen.some(f => f.endsWith('secret.txt')));
    assert.equal(complete, false, 'escaping symlink must mark walk incomplete');
    assert.ok(errors.some(e => e.p.endsWith('escape')), 'escaping symlink must be reported through onError');

    fixtureGit(dir, ['init']);
    fixtureGit(dir, ['config', 'user.email', 'test@example.com']);
    fixtureGit(dir, ['config', 'user.name', 'Tester']);
    fixtureGit(dir, ['add', '.']);
    fixtureGit(dir, ['commit', '-m', 'init']);
    fixtureGit(dir, ['mv', 'src/a.js', 'src/b.js']);
    const k1 = treeKey(dir);
    assert.equal(typeof k1, 'string');
    assert.ok(k1.length > 10);
  });

  // @req docguard.trust-and-safety-fixes#FR-007
  it('FR-007: multi-word trailing {{value}} capture and .env.production / .gitignore security checks', (t) => {
    const doc = '# Config\n\nDefault model: GPT 4 Turbo\nTotal: 3 retries\n';
    const m1 = selectMarkdownStatement(doc, { heading: 'Config', statement: 'Default model: {{value}}' }, 'equals');
    assert.equal(m1.status, 'ok');
    assert.equal(m1.value, 'GPT 4 Turbo');
    const m2 = selectMarkdownStatement(doc, { heading: 'Config', statement: '{{value}} retries' }, 'count-equals');
    assert.equal(m2.status, 'ok');
    assert.equal(m2.value, '3');

    const dir = makeTempDir('dg-phase1-', t);
    writeFileSync(join(dir, '.gitignore'), '# .env.production\n!.env.production\n');
    writeFileSync(join(dir, '.env.production'), 'API_KEY=sk-live1234567890abcdef123456\n');
    const res = validateSecurity(dir, {});
    assert.ok([...res.errors, ...res.warnings].some(msg => msg.includes('.env.production')));

    for (const validPattern of ['.env', '/.env', '.env*', '**/.env', '*.env', 'backend/.env']) {
      const okDir = makeTempDir('dg-sec010-ok-', t);
      writeFileSync(join(okDir, '.gitignore'), `${validPattern}\n`);
      const okRes = validateSecurity(okDir, {});
      assert.equal(okRes.findings.some(f => f.code === 'SEC010'), false, `SEC010 false positive for ${validPattern}`);
    }
    for (const invalidContent of ['# .env\n', '!.env\n', '.env\n!.env\n', '.env.example\n']) {
      const badDir = makeTempDir('dg-sec010-bad-', t);
      writeFileSync(join(badDir, '.gitignore'), invalidContent);
      const badRes = validateSecurity(badDir, {});
      assert.equal(badRes.findings.some(f => f.code === 'SEC010'), true, `SEC010 must fire for ${JSON.stringify(invalidContent)}`);
    }
    // Real git repo with git check-ignore semantics (including nested override)
    const gitOkDir = makeTempDir('dg-sec010-git-', t);
    fixtureGit(gitOkDir, ['init']);
    writeFileSync(join(gitOkDir, '.gitignore'), '.env\n**/.env\n');
    assert.equal(validateSecurity(gitOkDir, {}).findings.some(f => f.code === 'SEC010'), false);
    writeFileSync(join(gitOkDir, '.gitignore'), '.env\n!.env\n');
    assert.equal(validateSecurity(gitOkDir, {}).findings.some(f => f.code === 'SEC010'), true);
  });

  // @req docguard.trust-and-safety-fixes#FR-008
  it('FR-008: subcommand --help routing, ci --threshold validation, and clean pragma parsing', () => {
    const rHelp = spawnSync(process.execPath, [CLI_ENTRY, 'ci', '--help'], { encoding: 'utf8', cwd: REPO_ROOT });
    assert.equal(rHelp.status, 0);
    assert.match(rHelp.stdout, /docguard ci/);

    const rThresh = spawnSync(process.execPath, [CLI_ENTRY, 'ci', '--threshold', 'notanumber', '--format', 'json'], { encoding: 'utf8', cwd: REPO_ROOT });
    assert.equal(rThresh.status, 2);

    const parsed = parseInlinePragma('// docguard:ignore SEC001 -- owner: alice expires: 2099-01-01 false positive');
    assert.ok(parsed);
    assert.deepEqual(parsed.codes, ['SEC001']);
  });

  // @req docguard.trust-and-safety-fixes#FR-009
  it('FR-009: task-context prioritizes matching docs beyond 32 files and handles spaced git renames', (t) => {
    const dir = makeTempDir('dg-phase1-', t);
    mkdirSync(join(dir, 'docs-canonical'), { recursive: true });
    for (let i = 0; i < 40; i++) {
      writeFileSync(join(dir, 'docs-canonical', `doc-${String(i).padStart(2, '0')}.md`), `# Doc ${i}\n\nUnrelated prose here.\n`);
    }
    writeFileSync(join(dir, 'docs-canonical', 'zz-target.md'), '# CLI Guide\n\nRun cli/docguard.mjs with `--task` to resolve `cli/docguard.mjs` and `FR-009`.\n');
    writeFileSync(join(dir, '.docguard.json'), '{"projectName":"tc","version":"0.1"}');
    const packet = buildTaskContextPacket(dir, loadConfig(dir), 'Fix cli/docguard.mjs in docs-canonical/zz-target.md');
    assert.ok(packet.excerpts.some(e => e.path === 'docs-canonical/zz-target.md'));

    fixtureGit(dir, ['init']);
    fixtureGit(dir, ['config', 'user.email', 'test@example.com']);
    fixtureGit(dir, ['config', 'user.name', 'Tester']);
    writeFileSync(join(dir, 'spaced file.txt'), 'a');
    fixtureGit(dir, ['add', '.']);
    fixtureGit(dir, ['commit', '-m', 'c1']);
    writeFileSync(join(dir, 'spaced file.txt'), 'b');
    fixtureGit(dir, ['add', '.']);
    fixtureGit(dir, ['commit', '-m', 'c2']);
    const changed = changedFilesSince(dir, 'HEAD~1');
    assert.ok(changed.includes('spaced file.txt'));
  });

  // @req docguard.trust-and-safety-fixes#FR-010
  it('FR-010: import-graph directory index/TS-ESM/typeOnly cycle skip and chained Zod/multi-lang schemas', (t) => {
    const dir = makeTempDir('dg-phase1-', t);
    mkdirSync(join(dir, 'src', 'sub'), { recursive: true });
    writeFileSync(join(dir, 'src', 'a.ts'), `import type { B } from './b.js';\nimport { x } from './sub';\nexport const v = x;\n`);
    writeFileSync(join(dir, 'src', 'b.ts'), `import { v } from './a.js';\nexport type B = { n: number };\nexport const k = v;\n`);
    writeFileSync(join(dir, 'src', 'sub', 'index.ts'), `export const x = 42;\n`);
    writeFileSync(join(dir, 'tsconfig.json'), '{}');

    const g = buildImportGraph(dir, {});
    const aDeps = g.fileMap.get('src/a.ts') || [];
    assert.ok(aDeps.includes('src/sub/index.ts'));
    assert.ok(!aDeps.includes('src/b.ts'), 'type-only import must not join cycle adjacency');

    const bodies = extractJsSchemaBodies(`const S = z.object({ a: z.string(), meta: z.object({ inner: z.string() }) }).strict();\n`, 's.ts');
    assert.equal(bodies.length, 1);
    assert.equal(bodies[0].kind, 'zod');

    writeFileSync(join(dir, 'src', 'schema.ts'), `import { z } from 'zod';\nexport const UserSchema = z.object({\n  age: z.coerce.number().optional(),\n  nested: z.object({ inner: z.string() }),\n}).strict();\n`);
    writeFileSync(join(dir, 'src', 'model.go'), `package m\ntype Account struct {\n  Meta struct { X int }\n  Email string \`json:"email"\`\n}\n`);
    mkdirSync(join(dir, 'db'), { recursive: true });
    writeFileSync(join(dir, 'db', 'schema.rb'), `create_table "accounts", id: :uuid do |t|\n  t.string "backend_url", limit: 50, null: false\nend\n`);
    const scanned = scanSchemasDeep(dir, ['typescript', 'go', 'rails'], {}, {});
    const user = scanned.entities.find(s => s.name === 'User');
    assert.ok(user);
    assert.ok(user.fields.some(f => f.name === 'age' && f.type === 'number' && !f.required));
    assert.ok(!user.fields.some(f => f.name === 'inner'));
    const acctGo = scanned.entities.find(s => s.name === 'Account');
    assert.ok(acctGo && acctGo.fields.some(f => f.name === 'Email'));
    const acctRb = scanned.entities.find(s => s.name === 'accounts');
    assert.ok(acctRb && acctRb.fields.some(f => f.name === 'backend_url' && f.required));
  });

  // @req docguard.trust-and-safety-fixes#FR-011
  it('FR-011: Python outline guards, lexer control-paren regex & heredoc, Rust raw strings, Express/Next scanTier', (t) => {
    const out = outlineFromSource('x = "\\Uffffffff"\ny = f"{d[\'{\']}"\n');
    assert.ok(out);

    const lxJs = lex('if (ok) /"/.test(s);', 'js');
    assert.equal(lxJs.error, null);

    const lxPhp = lex('<?php\n$s = <<<EOF\nEOF - 1\nEOF;\n', 'php');
    assert.equal(lxPhp.error, null);
    const lxPhpFlex = lex('<?php\n$a = <<<EOT\nEOT_NOT_CLOSER\nhello\nEOT . "x";\n$b = <<<EOT\nworld\nEOT + 1;\n', 'php');
    assert.equal(lxPhpFlex.error, null, 'PHP 7.3+ heredoc closer followed by non-identifier operator must terminate cleanly');
    assert.ok(lxPhpFlex.tokens.some(tk => tk.t === 'id' && tk.v === '$b'), 'statement after PHP heredoc closer must be tokenized');
    assert.ok(lxPhpFlex.tokens.filter(tk => tk.t === 'str').length >= 3, 'both heredocs and "x" must be tokenized as str');

    const rs = lexCLike('const X = r#"hello "world""#;\nlet s = "multi\nline";', { nestedComments: true, rustRaw: true, multilineStrings: true });
    assert.ok(rs.lits.size >= 2);

    const dir = makeTempDir('dg-phase1-', t);
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), '{"dependencies":{"express":"^4.18.0"}}');
    writeFileSync(join(dir, 'src', 'app.js'), 'const app = express();\napp.get("/hi", (req, res) => res.send("ok"));\n');
    const routes = scanRoutesDeep(dir, ['express'], {}, { config: {} });
    assert.ok(routes.some(r => r.method === 'GET' && r.path === '/hi'));
  });

  // @req docguard.trust-and-safety-fixes#FR-012
  it('FR-012: parseSpecId export, App Router DSY003, Doc-Quality fences/negated steps, REF https://, SPR013, SPK010 .git', (t) => {
    assert.equal(parseSpecId('**Spec ID**: `docguard.demo`\n'), 'docguard.demo');

    const dir = makeTempDir('dg-phase1-', t);
    mkdirSync(join(dir, 'docs-canonical'), { recursive: true });
    mkdirSync(join(dir, 'app', 'api', 'users', '[id]'), { recursive: true });
    writeFileSync(join(dir, 'docs-canonical', 'ARCHITECTURE.md'), [
      '---',
      'title: Architecture',
      '---',
      '# Architecture',
      '',
      '1. Do not skip validation when checking requests.',
      'The config value is present in memory and is current.',
      '~~~ts',
      'const ignored = `fakeSymbolNotInCode()`;',
      '~~~',
      '<!-- hidden `alsoIgnoredInComment()` -->',
      'Visit https://example.com/path // local note',
      '',
      'Service handles `/api/users/:id` route.',
    ].join('\n'));
    writeFileSync(join(dir, 'app', 'api', 'users', '[id]', 'route.ts'), 'export async function GET() { return new Response("ok"); }\n');
    writeFileSync(join(dir, 'openapi.yaml'), 'openapi: 3.0.0\npaths:\n  /api/users/{id}:\n    get:\n      responses:\n        "200": { description: ok }\n');
    writeFileSync(join(dir, '.docguard.json'), '{"projectName":"v","version":"0.1","specs":{"approvers":{"approve":["person"],"complete":["person","agent"]}}}');

    const dsy = validateDocsSync(dir, loadConfig(dir));
    assert.ok(!dsy.warnings.some(w => w.includes('route.ts')), `Unexpected DSY003: ${JSON.stringify(dsy.warnings)}`);

    const dq = validateDocQuality(dir, loadConfig(dir));
    assert.ok(!dq.warnings.some(w => /numbered step/i.test(w)));

    const ref = validateReferenceExistence(dir, loadConfig(dir));
    assert.ok(!ref.warnings.some(w => /fakeSymbolNotInCode|alsoIgnoredInComment/.test(w)));

    const spr = validateSpecRegistry(dir, loadConfig(dir));
    assert.ok(!spr.warnings.some(w => /recorded as (?:a person|an agent)/i.test(w)));

    mkdirSync(join(dir, '.git', 'objects'), { recursive: true });
    writeFileSync(join(dir, '.git', 'objects', 'maintenance.lock'), '');
    fixtureGit(dir, ['init']);
    fixtureGit(dir, ['config', 'user.email', 'test@example.com']);
    fixtureGit(dir, ['config', 'user.name', 'Tester']);
    mkdirSync(join(dir, 'specs', '001-x'), { recursive: true });
    writeFileSync(join(dir, 'specs', '001-x', 'tasks.md'), '- [x] T001 Inspect .git/objects/maintenance.lock\n');
    fixtureGit(dir, ['add', 'specs']);
    fixtureGit(dir, ['commit', '-m', 'add spec']);
    const spk = detectUntouchedClaims(dir, [{ tasksPath: join(dir, 'specs', '001-x', 'tasks.md') }]);
    for (const entry of spk) {
      assert.ok(!entry.untouched.some(u => u.paths.some(p => p.startsWith('.git'))));
    }

    const ddfTests = extractDocumentedTests('~~~bash\nnpx playwright test fake.spec.ts\n~~~\n<!-- `commented.test.mjs` -->\nRuns `real.test.mjs`.\n');
    assert.equal(ddfTests.has('fake.spec.ts'), false);
    assert.equal(ddfTests.has('commented.test.mjs'), false);
    assert.equal(ddfTests.has('real.test.mjs'), true);
  });

  it('suppresses repeated insert-changelog-unreleased fixes via ping-pong memory and invalidates treeKey on symlink edits', (t) => {
    const chgDir = makeTempDir('dg-nit-chg-', t);
    writeFileSync(join(chgDir, 'CHANGELOG.md'), '# Changelog\n\n## [1.0.0] - 2026-01-01\n- Init\n');
    const c1 = validateChangelog(chgDir, { requiredFiles: { changelog: 'CHANGELOG.md' } });
    assert.equal(c1.fixes.length, 1);
    assert.ok(c1.fixes[0].summary, 'insert-changelog-unreleased fix must include summary');
    const r1 = applyMechanicalFixes(chgDir, c1.fixes, { pingPongThreshold: 2 });
    assert.equal(r1.applied.length, 1);
    writeFileSync(join(chgDir, 'CHANGELOG.md'), '# Changelog\n\n## [1.0.0] - 2026-01-01\n- Init\n');
    const r2 = applyMechanicalFixes(chgDir, validateChangelog(chgDir, { requiredFiles: { changelog: 'CHANGELOG.md' } }).fixes, { pingPongThreshold: 2 });
    assert.equal(r2.applied.length, 1);
    writeFileSync(join(chgDir, 'CHANGELOG.md'), '# Changelog\n\n## [1.0.0] - 2026-01-01\n- Init\n');
    const r3 = applyMechanicalFixes(chgDir, validateChangelog(chgDir, { requiredFiles: { changelog: 'CHANGELOG.md' } }).fixes, { pingPongThreshold: 2 });
    assert.equal(r3.applied.length, 0, '3rd application must be suppressed by ping-pong detection');
    assert.match(r3.skipped[0].reason, /suppressed:/);

    const symDir = makeTempDir('dg-nit-symcache-', t);
    fixtureGit(symDir, ['init', '-q']);
    fixtureGit(symDir, ['config', 'user.email', 'test@example.com']);
    fixtureGit(symDir, ['config', 'user.name', 'Tester']);
    writeFileSync(join(symDir, 'real.md'), 'v1\n');
    fixtureGit(symDir, ['add', 'real.md']);
    fixtureGit(symDir, ['commit', '-qm', 'init']);
    writeFileSync(join(symDir, 'other.md'), 'other\n');
    symlinkSync(join(symDir, 'real.md'), join(symDir, 'alias.md'));
    const tk1 = treeKey(symDir);
    symlinkSync(join(symDir, 'other.md'), join(symDir, 'alias2.md'));
    const tk2 = treeKey(symDir);
    assert.notEqual(tk2, tk1);
    rmSync(join(symDir, 'alias.md'));
    symlinkSync(join(symDir, 'other.md'), join(symDir, 'alias.md'));
    const tk3 = treeKey(symDir);
    assert.notEqual(tk3, tk2, 'changing symlink target must invalidate treeKey');

    // Files > 10 MiB invalidate via size/mtime metadata without reading full buffer
    writeFileSync(join(symDir, 'big.bin'), 'x');
    truncateSync(join(symDir, 'big.bin'), 10 * 1024 * 1024 + 64);
    const tkBig1 = treeKey(symDir);
    truncateSync(join(symDir, 'big.bin'), 10 * 1024 * 1024 + 128);
    const tkBig2 = treeKey(symDir);
    assert.notEqual(tkBig2, tkBig1, 'resizing >10MB file must invalidate treeKey');
  });
});
