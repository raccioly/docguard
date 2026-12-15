/**
 * Regression suite for Phase 1 Trust & Safety Fixes (specs/119-trust-and-safety-fixes).
 */

import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdirSync, writeFileSync, readFileSync, symlinkSync, rmSync, truncateSync, lstatSync } from 'node:fs';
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
import { safeWrite, WritePathError } from '../cli/writers/generate-io.mjs';
import { loadConfig, ConfigError } from '../cli/config.mjs';
import { readSection } from '../cli/scanners/doc-references.mjs';
import { buildIgnoreFilter, globMatch, walkFiles } from '../cli/shared-ignore.mjs';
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

    // fix --write and generate --plan --write through inside-repo CLAUDE.md -> AGENTS.md symlink, plus clean refusal when escaping
    const symProj = makeTempDir('dg-p1-safewrite-', t);
    mkdirSync(join(symProj, 'docs-canonical'), { recursive: true });
    writeFileSync(join(symProj, 'package.json'), JSON.stringify({ name: 'sym-app', version: '1.2.0' }));
    writeFileSync(join(symProj, '.docguard.json'), JSON.stringify({ projectName: 'sym-app', profile: 'starter', version: '0.5' }));
    writeFileSync(join(symProj, 'AGENTS.md'), '# Agents\n\nUses `sym-app@v1.0.0`.\n');
    symlinkSync(join(symProj, 'AGENTS.md'), join(symProj, 'CLAUDE.md'));
    writeFileSync(join(symProj, 'docs-canonical/ARCHITECTURE.md'), '# Architecture\n\n## System Overview\nDemo.\n');
    const fixRes = spawnSync(process.execPath, [CLI_ENTRY, 'fix', '--write', '--dir', symProj], { encoding: 'utf8', env: { ...process.env, DOCGUARD_NO_UPDATE_HINT: '1' } });
    assert.equal(fixRes.status, 0, fixRes.stdout + fixRes.stderr);
    assert.equal(lstatSync(join(symProj, 'CLAUDE.md')).isSymbolicLink(), true, 'CLAUDE.md symlink must remain a symlink');
    assert.match(readFileSync(join(symProj, 'AGENTS.md'), 'utf8'), /sym-app@v1\.2\.0/);

    const outsideProj = makeTempDir('dg-p1-symout-', t);
    const outsideTarget = join(outsideProj, 'outside-arch.md');
    writeFileSync(outsideTarget, 'OUTSIDE_UNTOUCHED');
    const genEscDir = makeTempDir('dg-p1-genescd-', t);
    mkdirSync(join(genEscDir, 'docs-canonical'), { recursive: true });
    mkdirSync(join(genEscDir, 'src'), { recursive: true });
    writeFileSync(join(genEscDir, 'src/a.js'), 'export const x = 1;\n');
    writeFileSync(join(genEscDir, 'package.json'), JSON.stringify({ name: 'esc-app', version: '1.0.0' }));
    writeFileSync(join(genEscDir, '.docguard.json'), JSON.stringify({ projectName: 'esc-app', profile: 'starter', version: '0.5' }));
    symlinkSync(outsideTarget, join(genEscDir, 'docs-canonical/ARCHITECTURE.md'));
    const genEsc = spawnSync(process.execPath, [CLI_ENTRY, 'generate', '--plan', '--write', '--dir', genEscDir], { encoding: 'utf8', env: { ...process.env, DOCGUARD_NO_UPDATE_HINT: '1' } });
    assert.notEqual(genEsc.status, 0, 'generate --plan --write must refuse outside symlink target');
    assert.match(genEsc.stderr, /Refusing to write through symlink outside project/);
    assert.doesNotMatch(genEsc.stderr, /\n\s+at\s+/, 'generate outside symlink refusal must exit cleanly without stack trace');
    assert.equal(readFileSync(outsideTarget, 'utf8'), 'OUTSIDE_UNTOUCHED');

    // Inside-project symlink target in generate --plan --write updates target cleanly and keeps symlink
    const genInDir = makeTempDir('dg-p1-genin-', t);
    mkdirSync(join(genInDir, 'docs-canonical'), { recursive: true });
    mkdirSync(join(genInDir, 'src'), { recursive: true });
    writeFileSync(join(genInDir, 'src/a.js'), 'export const x = 1;\n');
    writeFileSync(join(genInDir, 'package.json'), JSON.stringify({ name: 'in-app', version: '1.0.0' }));
    writeFileSync(join(genInDir, '.docguard.json'), JSON.stringify({ projectName: 'in-app', profile: 'starter', version: '0.5' }));
    writeFileSync(join(genInDir, 'AGENTS-real.md'), '# Agents\n');
    symlinkSync(join(genInDir, 'AGENTS-real.md'), join(genInDir, 'AGENTS.md'));
    const genIn = spawnSync(process.execPath, [CLI_ENTRY, 'generate', '--plan', '--write', '--dir', genInDir], { encoding: 'utf8', env: { ...process.env, DOCGUARD_NO_UPDATE_HINT: '1' } });
    assert.equal(genIn.status, 0, genIn.stdout + genIn.stderr);
    assert.equal(lstatSync(join(genInDir, 'AGENTS.md')).isSymbolicLink(), true, 'AGENTS.md must stay a symlink');

    // safeWrite works without { projectDir } for non-existent subdirs in markerless and marked temp roots,
    // while still refusing dangling directory symlinks.
    const markerlessDir = makeTempDir('dg-p1-markerless-', t);
    safeWrite(join(markerlessDir, 'nested', 'sub', 'note.txt'), 'ok');
    assert.equal(readFileSync(join(markerlessDir, 'nested', 'sub', 'note.txt'), 'utf8'), 'ok');

    const markedDir = makeTempDir('dg-p1-marked-', t);
    writeFileSync(join(markedDir, '.docguard.json'), JSON.stringify({ projectName: 'marked', profile: 'starter', version: '0.5' }));
    safeWrite(join(markedDir, 'docs-canonical', 'nested', 'ARCH.md'), '# Arch\n');
    assert.equal(readFileSync(join(markedDir, 'docs-canonical', 'nested', 'ARCH.md'), 'utf8'), '# Arch\n');

    const danglingParentDir = makeTempDir('dg-p1-dangling-dir-', t);
    symlinkSync(join(outsideProj, 'does-not-exist-dir'), join(danglingParentDir, 'bad-link'));
    assert.throws(
      () => safeWrite(join(danglingParentDir, 'bad-link', 'file.txt'), 'nope'),
      err => (err instanceof WritePathError || err?.code === 'EWRITE_PATH') && /dangling symlink/i.test(err.message),
    );
  });

  // @req docguard.trust-and-safety-fixes#FR-003
  // @req docguard.trust-and-safety-fixes#FR-004
  it('FR-003 & FR-004: distribution and CI hardening contracts', () => {
    const action = readFileSync(join(REPO_ROOT, 'action.yml'), 'utf8');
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
  it('FR-006: ReDoS-safe glob matching (buildIgnoreFilter/globToRegex), symlink-safe walkFiles, and rename-safe treeKey', (t) => {
    const start = Date.now();
    const evil = 'a/'.repeat(60) + 'b';
    const starFilter = buildIgnoreFilter(['a/**/b/**/c/**/d/**/e', 'a*b*c*d*e*f*g*h*x']);
    assert.equal(starFilter(evil), false);
    assert.equal(starFilter('a'.repeat(500) + 'b'.repeat(500) + 'y'), false);
    assert.equal(globMatch(evil, ['a/**/b/**/c/**/d/**/e']), false);
    assert.ok(Date.now() - start < 200, 'pathological glob matching must finish linearly in < 200ms');

    const dir = makeTempDir('dg-phase1-', t);
    const out = makeTempDir('dg-phase1-', t);
    writeFileSync(join(out, 'secret.txt'), 'secret');
    mkdirSync(join(dir, 'src'), { recursive: true });
    mkdirSync(join(dir, 'docs-real'), { recursive: true });
    mkdirSync(join(dir, 'z-dir', 'real'), { recursive: true });
    mkdirSync(join(dir, 'a-dir'), { recursive: true });
    writeFileSync(join(dir, 'AGENTS.md'), '# Agents\n');
    writeFileSync(join(dir, 'docs-real', 'guide.md'), '# Guide\n');
    writeFileSync(join(dir, 'z-dir', 'real', 'nested.md'), '# Nested\n');
    writeFileSync(join(dir, 'src', 'a.js'), 'export const a = 1;');
    symlinkSync(join(dir, 'AGENTS.md'), join(dir, 'CLAUDE.md'));
    symlinkSync(join(dir, 'docs-real'), join(dir, 'docs-link'));   // sorts after docs-real
    symlinkSync(join(dir, 'docs-real'), join(dir, 'a-docs-link')); // sorts before docs-real
    symlinkSync(join(dir, 'z-dir', 'real'), join(dir, 'a-dir', 'link'));
    symlinkSync(out, join(dir, 'src', 'escape'));
    symlinkSync(dir, join(dir, 'src', 'loop'));
    const seen = [];
    const errors = [];
    const complete = walkFiles(dir, f => seen.push(f), { onError: (err, p) => errors.push({ err, p }) });
    const relSeen = seen.map(f => f.slice(dir.length + 1).replace(/\\/g, '/'));
    assert.ok(relSeen.includes('src/a.js'));
    assert.ok(relSeen.includes('AGENTS.md'), 'real file AGENTS.md must be walked');
    assert.ok(relSeen.includes('CLAUDE.md'), 'inside-repo file symlink must be walked');
    assert.ok(relSeen.includes('docs-real/guide.md'), 'real directory path must always be walked instead of symlink alias');
    assert.equal(relSeen.filter(p => p === 'docs-real/guide.md').length, 1, 'real file must be visited exactly once');
    assert.equal(relSeen.includes('docs-link/guide.md'), false, 'redundant dir symlink must not shadow real directory');
    assert.equal(relSeen.includes('a-docs-link/guide.md'), false, 'earlier-sorting dir symlink must not shadow real directory');
    assert.ok(relSeen.includes('z-dir/real/nested.md'), 'later real subtree must win over earlier cross-subtree symlink');
    assert.equal(relSeen.includes('a-dir/link/nested.md'), false);
    assert.ok(!seen.some(f => f.endsWith('secret.txt')));
    assert.equal(complete, false, 'escaping symlink must mark walk incomplete');
    assert.ok(errors.some(e => e.p.endsWith('escape') && e.err?.code === 'ESYMLINK_ESCAPE'), 'escaping symlink must be reported through onError');

    // Clean repo with redundant dir symlinks must report complete=true; dangling symlink must be a coverage gap
    const cleanWalkDir = makeTempDir('dg-phase1-walkclean-', t);
    mkdirSync(join(cleanWalkDir, 'docs-real'), { recursive: true });
    writeFileSync(join(cleanWalkDir, 'docs-real', 'guide.md'), '# Clean\n');
    symlinkSync(join(cleanWalkDir, 'docs-real'), join(cleanWalkDir, '00-link'));
    const cleanSeen = [];
    assert.equal(walkFiles(cleanWalkDir, f => cleanSeen.push(f)), true);
    assert.deepEqual(cleanSeen.map(f => f.slice(cleanWalkDir.length + 1).replace(/\\/g, '/')), ['docs-real/guide.md']);
    symlinkSync(join(cleanWalkDir, 'docs-real', 'missing.md'), join(cleanWalkDir, 'dangling.md'));
    const dangleErrs = [];
    assert.equal(walkFiles(cleanWalkDir, () => {}, { onError: (err, p) => dangleErrs.push({ err, p }) }), false, 'dangling symlink must record a coverage gap');
    assert.ok(dangleErrs.some(e => e.p.endsWith('dangling.md') && e.err?.code === 'ENOENT'));

    fixtureGit(dir, ['init']);
    fixtureGit(dir, ['config', 'user.email', 'test@example.com']);
    fixtureGit(dir, ['config', 'user.name', 'Tester']);
    fixtureGit(dir, ['add', 'AGENTS.md', 'docs-real', 'src/a.js']);
    fixtureGit(dir, ['commit', '-m', 'init']);
    const k0 = treeKey(dir);
    assert.equal(typeof k0, 'string');
    assert.ok(k0.length > 10);
    fixtureGit(dir, ['mv', 'src/a.js', 'src/b.js']);
    const k1 = treeKey(dir);
    assert.notEqual(k1, k0, 'treeKey must change when a tracked file is renamed');
    writeFileSync(join(dir, 'src', 'b.js'), 'export const a = 2;');
    const k2 = treeKey(dir);
    assert.notEqual(k2, k1, 'treeKey must change when the renamed file is edited');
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

    const validPatterns = ['.env', '/.env', '.env*', '**/.env', '*.env', 'backend/.env'];
    const invalidContents = ['# .env\n', '!.env\n', '.env\n!.env\n', '.env.example\n', '.env.local\n', '.env.*\n'];

    for (const validPattern of validPatterns) {
      const okDir = makeTempDir('dg-sec010-ok-', t);
      writeFileSync(join(okDir, '.gitignore'), `${validPattern}\n`);
      const okRes = validateSecurity(okDir, {});
      assert.equal(okRes.findings.some(f => f.code === 'SEC010'), false, `SEC010 false positive outside git for ${validPattern}`);
    }
    for (const invalidContent of invalidContents) {
      const badDir = makeTempDir('dg-sec010-bad-', t);
      writeFileSync(join(badDir, '.gitignore'), invalidContent);
      const badRes = validateSecurity(badDir, {});
      assert.equal(badRes.findings.some(f => f.code === 'SEC010'), true, `SEC010 must fire outside git for ${JSON.stringify(invalidContent)}`);
    }

    // Real git repo with git check-ignore semantics (same pass/warn matrix)
    const gitOkDir = makeTempDir('dg-sec010-git-', t);
    fixtureGit(gitOkDir, ['init']);
    for (const validPattern of validPatterns) {
      writeFileSync(join(gitOkDir, '.gitignore'), `${validPattern}\n`);
      assert.equal(validateSecurity(gitOkDir, {}).findings.some(f => f.code === 'SEC010'), false, `SEC010 false positive inside git for ${validPattern}`);
    }
    for (const invalidContent of invalidContents) {
      writeFileSync(join(gitOkDir, '.gitignore'), invalidContent);
      assert.equal(validateSecurity(gitOkDir, {}).findings.some(f => f.code === 'SEC010'), true, `SEC010 must fire inside git for ${JSON.stringify(invalidContent)}`);
    }

    // Tracked .env must still trigger SEC010 even if .gitignore later ignores .env
    const trackedEnvDir = makeTempDir('dg-sec010-tracked-', t);
    fixtureGit(trackedEnvDir, ['init', '-q', '-b', 'main']);
    fixtureGit(trackedEnvDir, ['config', 'user.email', 'test@example.com']);
    fixtureGit(trackedEnvDir, ['config', 'user.name', 'Tester']);
    writeFileSync(join(trackedEnvDir, '.gitignore'), '.env\n');
    writeFileSync(join(trackedEnvDir, '.env'), 'SECRET=placeholder\n');
    fixtureGit(trackedEnvDir, ['add', '-f', '.env', '.gitignore']);
    fixtureGit(trackedEnvDir, ['commit', '-qm', 'track env']);
    assert.equal(validateSecurity(trackedEnvDir, {}).findings.some(f => f.code === 'SEC010'), true, 'tracked .env must fire SEC010');

    // When .git exists but git binary is unavailable on PATH, fall back to pattern matching
    const emptyBin = makeTempDir('dg-sec010-nogitbin-', t);
    const prevPath = process.env.PATH;
    process.env.PATH = emptyBin;
    try {
      writeFileSync(join(gitOkDir, '.gitignore'), '.env\n');
      assert.equal(validateSecurity(gitOkDir, {}).findings.some(f => f.code === 'SEC010'), false, 'missing git binary must fall back to pattern matching');
      writeFileSync(join(gitOkDir, '.gitignore'), '.env.local\n');
      assert.equal(validateSecurity(gitOkDir, {}).findings.some(f => f.code === 'SEC010'), true, 'missing git binary fallback must reject .env.local');
    } finally {
      process.env.PATH = prevPath;
    }
  });

  // @req docguard.trust-and-safety-fixes#FR-008
  it('FR-008: subcommand --help/-h routing, ci exit codes & threshold validation, guard escalation display, and clean pragma parsing', (t) => {
    for (const hArgs of [['ci', '--help'], ['ci', '-h'], ['guard', '-h'], ['-h']]) {
      const rHelp = spawnSync(process.execPath, [CLI_ENTRY, ...hArgs], { encoding: 'utf8', cwd: REPO_ROOT });
      assert.equal(rHelp.status, 0, `${hArgs.join(' ')} must exit 0`);
      assert.match(rHelp.stdout, /docguard/i);
    }

    for (const badThresh of ['80%', '85.5', 'notanumber']) {
      const rThresh = spawnSync(process.execPath, [CLI_ENTRY, 'ci', '--threshold', badThresh, '--format', 'json'], { encoding: 'utf8', cwd: REPO_ROOT });
      assert.equal(rThresh.status, 1, `--threshold ${badThresh} must exit 1 (usage error, specs/125-audit-code-fixes FR-003)`);
      assert.match(rThresh.stdout, /non-negative integer/);
    }

    // Exercise real `ci` exit codes (0 pass, 1 blocked/threshold/fail-on-warning, 2 warning) + `guard` escalation label
    const ciDir = makeTempDir('dg-p1-ci-', t);
    mkdirSync(join(ciDir, 'docs-canonical'), { recursive: true });
    mkdirSync(join(ciDir, 'src'), { recursive: true });
    writeFileSync(join(ciDir, 'package.json'), JSON.stringify({ name: 'ci-demo', version: '1.0.0' }));
    writeFileSync(join(ciDir, 'AGENTS.md'), '# Agents\n\nMinimal.\n');
    writeFileSync(join(ciDir, 'CHANGELOG.md'), '# Changelog\n\n## [Unreleased]\n');
    writeFileSync(join(ciDir, 'DRIFT-LOG.md'), '# Drift Log\n');
    writeFileSync(join(ciDir, 'docs-canonical/ARCHITECTURE.md'), [
      '<!-- docguard:last-reviewed 2026-12-14 -->',
      '<!-- docguard:validator apiSurface n/a — CLI -->',
      '<!-- docguard:validator schemaSync n/a — no db -->',
      '<!-- docguard:validator testSpec n/a — minimal -->',
      '# Architecture',
      '',
      '## System Overview',
      'Core module.',
      '',
      '## Architecture Diagrams',
      'None.',
      '',
      '## Security Architecture',
      'Local.',
    ].join('\n'));
    writeFileSync(join(ciDir, '.docguard.json'), JSON.stringify({
      projectName: 'ci-demo',
      profile: 'starter',
      enforcement: 'standard',
      version: '0.5',
    }));
    // Clean run -> ci --no-history exits 0 (pass) or 2 (warnings); make threshold unreachable -> exit 1
    const ciHighThresh = spawnSync(process.execPath, [CLI_ENTRY, 'ci', '--dir', ciDir, '--threshold', '100', '--no-history', '--format', 'json'], { encoding: 'utf8', env: { ...process.env, DOCGUARD_NO_UPDATE_HINT: '1' } });
    assert.equal(ciHighThresh.status, 1, `ci below threshold must exit 1: ${ciHighThresh.stdout}\n${ciHighThresh.stderr}`);

    // Expired ignore pragma triggers IGN001 (disposition: escalate) -> rendered with `(review — signal, not a verdict)` and ci exits 2 (warn) / 1 (--fail-on-warning)
    writeFileSync(join(ciDir, 'src', 'app.js'), '// docguard:ignore SEC001 -- expires: 2020-01-01 temporary exception\nexport const ok = 1;\n');
    const grdText = spawnSync(process.execPath, [CLI_ENTRY, 'guard', '--dir', ciDir], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', DOCGUARD_NO_UPDATE_HINT: '1' } });
    assert.match(grdText.stdout, /\(review — signal, not a verdict\)/, 'escalating findings must render the review annotation in guard output');

    const ciWarn = spawnSync(process.execPath, [CLI_ENTRY, 'ci', '--dir', ciDir, '--no-history', '--format', 'json'], { encoding: 'utf8', env: { ...process.env, DOCGUARD_NO_UPDATE_HINT: '1' } });
    assert.equal(ciWarn.status, 2, `ci with warning under standard mode must exit 2: ${ciWarn.stdout}`);
    const ciFailWarn = spawnSync(process.execPath, [CLI_ENTRY, 'ci', '--dir', ciDir, '--fail-on-warning', '--no-history', '--format', 'json'], { encoding: 'utf8', env: { ...process.env, DOCGUARD_NO_UPDATE_HINT: '1' } });
    assert.equal(ciFailWarn.status, 1, `ci --fail-on-warning must exit 1: ${ciFailWarn.stdout}`);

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
    fixtureGit(dir, ['init', '-q', '-b', 'main']);
    fixtureGit(dir, ['config', 'user.email', 'test@example.com']);
    fixtureGit(dir, ['config', 'user.name', 'Tester']);
    mkdirSync(join(dir, 'docs-canonical'), { recursive: true });
    mkdirSync(join(dir, 'src'), { recursive: true });
    mkdirSync(join(dir, 'app', 'api', 'users', '[id]'), { recursive: true });
    mkdirSync(join(dir, 'specs', '001-x'), { recursive: true });
    writeFileSync(join(dir, 'src', 'real.js'), 'export function realSymbolInCode() { return 1; }\n');
    writeFileSync(join(dir, 'src', 'untouched.js'), 'export const untouchedFile = 1;\n');
    writeFileSync(join(dir, 'docs-canonical', 'ARCHITECTURE.md'), [
      '---',
      'title: Architecture',
      '---',
      '# Architecture',
      '',
      'The authentication module invokes `realSymbolInCode` when handling incoming user sessions across the API boundary.',
      'This service validates every request payload before persisting state and returns structured responses cleanly.',
      'Operators review configuration regularly to confirm thresholds stay aligned with latency budgets and error limits.',
      '',
      '1. Do not skip validation when checking requests.',
      '2. Don\'t bypass schema checks on input.',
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
    writeFileSync(join(dir, 'specs', '001-x', 'spec.md'), '# X\n\n**Status**: Draft\n\n**Spec ID**: `acme.x`\n\n- **FR-001**: Must work.\n');
    writeFileSync(join(dir, 'specs', '001-x', 'tasks.md'), '- [x] T001 Inspect .git/objects/maintenance.lock\n- [x] T002 Update src/untouched.js\n');
    writeFileSync(join(dir, '.docguard.json'), '{"projectName":"v","version":"0.1","specs":{"approvers":{"approve":["person","agent"],"complete":["person"]}}}');
    fixtureGit(dir, ['add', 'docs-canonical', 'src', 'app', 'openapi.yaml', '.docguard.json']);
    fixtureGit(dir, ['commit', '-qm', 'init base']);
    fixtureGit(dir, ['add', 'specs']);
    fixtureGit(dir, ['commit', '-qm', 'add specs']);
    const regWrite = spawnSync(process.execPath, [CLI_ENTRY, 'specs', '--write', '--dir', dir], { encoding: 'utf8' });
    assert.equal(regWrite.status, 0, regWrite.stdout + regWrite.stderr);
    const appWrite = spawnSync(process.execPath, [CLI_ENTRY, 'specs', 'approve', '--id', 'acme.x', '--delivery', 'implemented', '--as', 'agent', '--role', 'reviewer', '--write', '--dir', dir], { encoding: 'utf8' });
    assert.equal(appWrite.status, 0, appWrite.stdout + appWrite.stderr);
    fixtureGit(dir, ['add', '.docguard-specs.json', 'specs/001-x/spec.md']);
    fixtureGit(dir, ['commit', '-qm', 'agent approve']);

    // 1. DSY003: App Router match passes AND undocumented App Router triggers DSY003
    const dsy = validateDocsSync(dir, loadConfig(dir));
    assert.ok(dsy.passed >= 1, `dsy must evaluate at least 1 route: ${JSON.stringify(dsy)}`);
    assert.equal(dsy.warnings.some(w => w.includes('route.ts')), false, `Unexpected DSY003: ${JSON.stringify(dsy.warnings)}`);
    mkdirSync(join(dir, 'app', 'api', 'undocumented'), { recursive: true });
    writeFileSync(join(dir, 'app', 'api', 'undocumented', 'route.ts'), 'export async function GET() { return new Response("x"); }\n');
    const dsyPos = validateDocsSync(dir, loadConfig(dir));
    assert.equal(dsyPos.findings.some(f => f.code === 'DSY003' && f.location.includes('undocumented')), true, 'undocumented App Router route must emit DSY003');
    rmSync(join(dir, 'app', 'api', 'undocumented'), { recursive: true, force: true });

    // 2. DQ010: prose meets 50-word threshold (`performed > 0`), negated imperative passes, non-verb numbered step fails
    const dq = validateDocQuality(dir, loadConfig(dir));
    assert.ok(dq.performed > 0, `dq must examine prose (performed=${dq.performed}, emptyCause=${dq.emptyCause})`);
    assert.equal(dq.warnings.some(w => /numbered step/i.test(w)), false);
    const badArch = readFileSync(join(dir, 'docs-canonical', 'ARCHITECTURE.md'), 'utf8')
      .replace('1. Do not skip validation when checking requests.', '1. The system skips checks.')
      .replace('2. Don\'t bypass schema checks on input.', '2. It resets counters.');
    writeFileSync(join(dir, 'docs-canonical', 'ARCHITECTURE.md'), badArch);
    const dqPos = validateDocQuality(dir, loadConfig(dir));
    assert.ok(dqPos.warnings.some(w => /numbered step/i.test(w)), 'non-verb numbered step must trigger DQ010');

    // 3. Reference-Existence: applicable git repo evaluates code identifier & ignores tilde fences/comments/https
    const ref = validateReferenceExistence(dir, loadConfig(dir));
    assert.equal(ref.applicable, true, 'ref validator must be applicable in git repo');
    assert.ok(ref.performed > 0, 'ref validator must inspect references');
    assert.equal(ref.warnings.some(w => /fakeSymbolNotInCode|alsoIgnoredInComment/.test(w)), false);

    // 4. SPR013: evaluates real registry; accepts recorded agent approval when policy allows, flags when policy is person-only
    const spr = validateSpecRegistry(dir, loadConfig(dir));
    assert.ok(spr.performed > 0, `spr must inspect specs (performed=${spr.performed})`);
    assert.equal(spr.warnings.some(w => /recorded as (?:a person|an agent)/i.test(w)), false);
    const strictPersonCfg = { ...loadConfig(dir), specs: { approvers: { approve: ['person'], complete: ['person'] } } };
    const sprPos = validateSpecRegistry(dir, strictPersonCfg);
    assert.ok(sprPos.findings.some(f => f.code === 'SPR013' && /recorded as an agent/.test(f.message)), `SPR013 must fire when policy disallows recorded agent approval: ${JSON.stringify(sprPos.findings)}`);

    // 5. SPK010: spk must return non-empty entries, skip .git/ paths, and still flag real untouched src/ files
    mkdirSync(join(dir, '.git', 'objects'), { recursive: true });
    writeFileSync(join(dir, '.git', 'objects', 'maintenance.lock'), '');
    const spk = detectUntouchedClaims(dir, [{ specId: 'acme.x', hasTasks: true, tasksPath: join(dir, 'specs', '001-x', 'tasks.md') }]);
    assert.ok(spk.length > 0, 'spk must not be empty');
    assert.equal(spk.some(entry => entry.untouched.some(u => u.paths.some(p => p.startsWith('.git')))), false, '.git paths must not trigger SPK010');
    assert.equal(spk.some(entry => entry.untouched.some(u => u.paths.includes('src/untouched.js'))), true, 'real untouched source file must still be flagged by detectUntouchedClaims');

    const ddfTests = extractDocumentedTests('~~~bash\nnpx playwright test fake.spec.ts\n~~~\n<!-- `commented.test.mjs` -->\nRuns `real.test.mjs`.\n');
    assert.equal(ddfTests.has('fake.spec.ts'), false);
    assert.equal(ddfTests.has('commented.test.mjs'), false);
    assert.equal(ddfTests.has('real.test.mjs'), true);
  });

  it('retire --plan lists candidates and --write retires tracked files while refusing symlinks or dirty trees', (t) => {
    const dir = makeTempDir('dg-p1-retire-', t);
    fixtureGit(dir, ['init', '-q', '-b', 'main']);
    fixtureGit(dir, ['config', 'user.email', 'test@example.com']);
    fixtureGit(dir, ['config', 'user.name', 'Tester']);
    mkdirSync(join(dir, 'docs'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'retire-demo', version: '1.0.0' }));
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify({ projectName: 'retire-demo', version: '0.5' }));
    writeFileSync(join(dir, 'docs', 'obsolete.md'), '# Old Plan\n\n**Status**: Superseded\n');
    writeFileSync(join(dir, 'docs', 'target.md'), '# Target\n');
    symlinkSync(join(dir, 'docs', 'target.md'), join(dir, 'docs', 'sym.md'));
    fixtureGit(dir, ['add', '-A']);
    fixtureGit(dir, ['commit', '-qm', 'init retire repo']);

    const plan = spawnSync(process.execPath, [CLI_ENTRY, 'retire', '--plan', '--dir', dir, '--format', 'json'], { encoding: 'utf8' });
    assert.equal(plan.status, 0, plan.stderr);
    const planJson = JSON.parse(plan.stdout);
    assert.equal(planJson.status, 'PLAN');
    assert.ok(
      planJson.candidates.some(c => c.path === 'docs/obsolete.md' && c.confidence === 'high'),
      `expected docs/obsolete.md as high-confidence candidate, got: ${JSON.stringify(planJson.candidates)}`,
    );

    const badSym = spawnSync(process.execPath, [CLI_ENTRY, 'retire', '--write', '--dir', dir, '--path', 'docs/sym.md', '--reason', 'symlink test', '--retention-ref', 'refs/heads/main', '--format', 'json'], { encoding: 'utf8' });
    assert.equal(badSym.status, 1, 'retire --write must exit 1 on symlink path');
    assert.match(JSON.parse(badSym.stdout).error, /Retirement refuses symlinks: docs\/sym\.md/);

    const okRetire = spawnSync(process.execPath, [CLI_ENTRY, 'retire', '--write', '--dir', dir, '--path', 'docs/obsolete.md', '--reason', 'superseded note', '--retention-ref', 'refs/heads/main', '--format', 'json'], { encoding: 'utf8' });
    assert.equal(okRetire.status, 0, okRetire.stdout + okRetire.stderr);
    const retiredJson = JSON.parse(okRetire.stdout);
    assert.equal(retiredJson.status, 'ARCHIVED');
    assert.equal(retiredJson.entries[0].path, 'docs/obsolete.md');

    const badArchiveSelf = spawnSync(process.execPath, [CLI_ENTRY, 'retire', '--write', '--dir', dir, '--path', '.docguard-archive.json', '--reason', 'self', '--retention-ref', 'refs/heads/main', '--format', 'json'], { encoding: 'utf8' });
    assert.equal(badArchiveSelf.status, 1);
    assert.match(JSON.parse(badArchiveSelf.stdout).error, /recovery manifest/);

    const badConsolidatedArchive = spawnSync(process.execPath, [CLI_ENTRY, 'retire', '--write', '--dir', dir, '--path', '.docguard/archive.json', '--reason', 'self', '--retention-ref', 'refs/heads/main', '--format', 'json'], { encoding: 'utf8' });
    assert.equal(badConsolidatedArchive.status, 1);
    assert.match(JSON.parse(badConsolidatedArchive.stdout).error, /recovery manifest/);
  });

  it('suppresses repeated insert-changelog-unreleased fixes via ping-pong memory and invalidates treeKey on symlink edits', (t) => {
    const chgDir = makeTempDir('dg-nit-chg-', t);
    writeFileSync(join(chgDir, 'CHANGELOG.md'), '# Changelog\n\n## [1.0.0] - 2026-01-01\n- Init\n');
    const c1 = validateChangelog(chgDir, { requiredFiles: { changelog: 'CHANGELOG.md' } });
    assert.equal(c1.fixes.length, 1);
    assert.ok(c1.fixes[0].summary, 'insert-changelog-unreleased fix must include summary');
    const r1 = applyMechanicalFixes(chgDir, c1.fixes, { pingPongThreshold: 1 });
    assert.equal(r1.applied.length, 1);
    writeFileSync(join(chgDir, 'CHANGELOG.md'), '# Changelog\n\n## [1.0.0] - 2026-01-01\n- Init\n');
    const r2 = applyMechanicalFixes(chgDir, validateChangelog(chgDir, { requiredFiles: { changelog: 'CHANGELOG.md' } }).fixes, { pingPongThreshold: 1 });
    assert.equal(r2.applied.length, 0, '2nd application on the same file must be suppressed as a repeat');
    assert.match(r2.skipped[0].reason, /suppressed:/);

    // Also confirm default threshold (2) suppresses the 3rd attempt
    const chgDir2 = makeTempDir('dg-nit-chg2-', t);
    writeFileSync(join(chgDir2, 'CHANGELOG.md'), '# Changelog\n\n## [1.0.0] - 2026-01-01\n- Init\n');
    assert.equal(applyMechanicalFixes(chgDir2, validateChangelog(chgDir2, { requiredFiles: { changelog: 'CHANGELOG.md' } }).fixes).applied.length, 1);
    writeFileSync(join(chgDir2, 'CHANGELOG.md'), '# Changelog\n\n## [1.0.0] - 2026-01-01\n- Init\n');
    assert.equal(applyMechanicalFixes(chgDir2, validateChangelog(chgDir2, { requiredFiles: { changelog: 'CHANGELOG.md' } }).fixes).applied.length, 1);
    writeFileSync(join(chgDir2, 'CHANGELOG.md'), '# Changelog\n\n## [1.0.0] - 2026-01-01\n- Init\n');
    const r3 = applyMechanicalFixes(chgDir2, validateChangelog(chgDir2, { requiredFiles: { changelog: 'CHANGELOG.md' } }).fixes);
    assert.equal(r3.applied.length, 0);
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
