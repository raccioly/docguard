/**
 * v0.19-P1 — npm-pack smoke test.
 *
 * @req NFR-002 — published package runs with zero runtime dependencies on Node ≥18.
 *
 * Builds the actual tarball that would be published to npm, extracts it
 * into a temp directory, and runs the CLI against a tiny fixture. Catches
 * the class of bugs where a needed file is missing from `package.json`'s
 * `files:` array (regression after adding new modules), or the published
 * package has a structural problem.
 *
 * The local `npm test` against source files can't catch these — only
 * exercising the packed tarball reveals them. v0.15.0 nearly shipped with
 * a missing `schemas/` directory until we added it to the files array.
 *
 * @req SC-PACK-001 — npm pack succeeds without errors
 * @req specs/009-language-repository-coverage/spec.md#SC-005
 * @req SC-PACK-002 — packed tarball includes cli/, schemas/, templates/, commands/
 * @req SC-PACK-003 — extracted package can run `docguard --version`
 * @req SC-PACK-004 — extracted package can run a full guard against a fixture
 * @req SC-PACK-005 — schemas/docguard-config.schema.json is in the package
 * @req docguard.evidence-scoped-verification#SC-005
 * @req docguard.language-repository-coverage#FR-008
 * @req docguard.task-specific-agent-context#FR-010
 * @req docguard.adoption-workflow-integrity#FR-010
 * @req docs-canonical/REQUIREMENTS.md#NFR-004
 */
import { makeTempDir } from './helpers/temp-dir.mjs';
import { describe, it, afterEach } from 'node:test';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fixtureGit } from './helpers/git.mjs';

// Skip if NPM_PACK_SMOKE=0 — opt-out only. By default this runs in regular
// CI because catching publish-time gaps is core hygiene.
const SKIP = process.env.NPM_PACK_SMOKE === '0';

function tmp(prefix) {
  return makeTempDir(`docguard-pack-${prefix}-`);
}

describe('npm pack smoke', { skip: SKIP }, () => {
  let packDir;
  let extractDir;
  afterEach(() => {
    if (packDir) rmSync(packDir, { recursive: true, force: true });
    if (extractDir) rmSync(extractDir, { recursive: true, force: true });
  });

  it('npm pack produces a tarball and extracts cleanly', () => {
    packDir = tmp('pack');
    // Run `npm pack` from the project root, writing tarball to packDir
    const r = spawnSync('npm', ['pack', '--pack-destination', packDir], {
      cwd: process.cwd(),
      encoding: 'utf-8',
    });
    assert.equal(r.status, 0, `npm pack should succeed; got ${r.status}\n${r.stderr}`);
    const tarballs = readdirSync(packDir).filter(f => f.endsWith('.tgz'));
    assert.equal(tarballs.length, 1, `expected exactly one .tgz in packDir; got: ${tarballs.join(', ')}`);

    // Extract the tarball
    extractDir = tmp('extract');
    const ex = spawnSync('tar', ['xzf', join(packDir, tarballs[0]), '-C', extractDir], {
      encoding: 'utf-8',
    });
    assert.equal(ex.status, 0, `tar extract should succeed; got ${ex.status}\n${ex.stderr}`);

    // Verify key directories are present in the extracted `package/`
    const pkgDir = join(extractDir, 'package');
    assert.ok(existsSync(join(pkgDir, 'cli')), 'cli/ should be in the tarball');
    assert.ok(existsSync(join(pkgDir, 'cli/docguard.mjs')), 'cli/docguard.mjs entry point');
    assert.ok(existsSync(join(pkgDir, 'schemas')), 'schemas/ should be in the tarball (v0.15-P4)');
    assert.ok(existsSync(join(pkgDir, 'schemas/docguard-config.schema.json')),
      'schemas/docguard-config.schema.json should ship');
    assert.ok(existsSync(join(pkgDir, 'schemas/docguard-specs.schema.json')),
      'schemas/docguard-specs.schema.json should ship');
    assert.ok(existsSync(join(pkgDir, 'schemas/docguard-evidence.schema.json')),
      'schemas/docguard-evidence.schema.json should ship');
    assert.ok(existsSync(join(pkgDir, 'schemas/docguard-task-context.schema.json')),
      'schemas/docguard-task-context.schema.json should ship');
    assert.ok(existsSync(join(pkgDir, 'cli/evidence/evaluate.mjs')),
      'evidence evaluator should ship');
    assert.ok(existsSync(join(pkgDir, 'templates/evidence-manifest.json')),
      'evidence manifest example should ship');
    assert.ok(existsSync(join(pkgDir, 'templates')), 'templates/ should be in the tarball');
    assert.ok(existsSync(join(pkgDir, 'commands')), 'commands/ should be in the tarball');
    assert.ok(existsSync(join(pkgDir, 'extensions')), 'extensions/ should be in the tarball');
    assert.ok(existsSync(join(pkgDir, 'package.json')), 'package.json should be in the tarball');
    const packedPkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
    assert.match(packedPkg.releaseDate || '', /^\d{4}-\d{2}-\d{2}$/,
      'package.json should carry releaseDate when CHANGELOG.md is omitted from the tarball');

    // npm renders the packaged README. Every relative link in that README must
    // resolve inside the tarball; repository-only material must use an absolute
    // GitHub URL. This catches attractive but broken post-install documentation.
    const readme = readFileSync(join(pkgDir, 'README.md'), 'utf8');
    const targets = [...readme.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)]
      .map(match => match[1].replace(/^<|>$/g, ''))
      .filter(target => !target.startsWith('#') && !/^[a-z][a-z0-9+.-]*:/i.test(target))
      .map(target => decodeURI(target.split('#')[0]).replace(/^\.\//, ''));
    const missing = [...new Set(targets)].filter(target => !existsSync(join(pkgDir, target)));
    assert.deepEqual(missing, [], `relative README links missing from npm package: ${missing.join(', ')}`);
  });

  it('extracted package reports its exact packed version (CLI loads end-to-end)', () => {
    packDir = tmp('pack');
    extractDir = tmp('extract');
    spawnSync('npm', ['pack', '--pack-destination', packDir], { cwd: process.cwd() });
    const tarball = readdirSync(packDir).find(f => f.endsWith('.tgz'));
    spawnSync('tar', ['xzf', join(packDir, tarball), '-C', extractDir]);

    // Run the CLI from the extracted location — this exercises EVERY import
    // chain (validators, scanners, writers, commands). A missing module
    // would crash here.
    const cli = join(extractDir, 'package/cli/docguard.mjs');
    const r = spawnSync('node', [cli, '--version'], { encoding: 'utf-8' });
    assert.equal(r.status, 0, `--version should exit 0; got ${r.status}\nstderr: ${r.stderr}`);
    const packed = JSON.parse(readFileSync(join(extractDir, 'package/package.json'), 'utf8'));
    assert.equal(r.stdout.trim(), `docguard v${packed.version}`,
      `--version must equal packed package.json ${packed.version}; got: ${r.stdout.trim()}`);
  });

  it('extracted package can run guard against a minimal fixture', () => {
    packDir = tmp('pack');
    extractDir = tmp('extract');
    const fixtureDir = tmp('fixture');
    spawnSync('npm', ['pack', '--pack-destination', packDir], { cwd: process.cwd() });
    const tarball = readdirSync(packDir).find(f => f.endsWith('.tgz'));
    spawnSync('tar', ['xzf', join(packDir, tarball), '-C', extractDir]);

    // Build a minimal fixture
    writeFileSync(join(fixtureDir, 'package.json'),
      JSON.stringify({ name: 'smoke', version: '0.0.1' }));
    mkdirSync(join(fixtureDir, 'docs-canonical'));
    writeFileSync(join(fixtureDir, 'docs-canonical/ARCHITECTURE.md'), '# A\nstub.\n');
    writeFileSync(join(fixtureDir, 'AGENTS.md'), '# Agents\n');
    writeFileSync(join(fixtureDir, 'CHANGELOG.md'), '# Changelog\n## [Unreleased]\n');
    writeFileSync(join(fixtureDir, 'DRIFT-LOG.md'), '# Drift\n');
    writeFileSync(join(fixtureDir, '.docguard.json'),
      JSON.stringify({ projectName: 'smoke', profile: 'starter', version: '0.6', enforcement: 'standard' }));
    fixtureGit(fixtureDir, ['init', '-q']);
    fixtureGit(fixtureDir, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '-A']);
    fixtureGit(fixtureDir, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'init']);

    const cli = join(extractDir, 'package/cli/docguard.mjs');
    const r = spawnSync('node', [cli, 'guard', '--quiet', '--format', 'json'], {
      cwd: fixtureDir,
      encoding: 'utf-8',
    });
    // Guard should exit 0 (pass) or 2 (warn) — both mean it ran cleanly
    assert.ok(r.status === 0 || r.status === 2,
      `guard should exit 0 or 2; got ${r.status}\nstderr: ${r.stderr}`);
    // Output should be valid JSON (no banner pollution — v0.16-P1 fix)
    const data = JSON.parse(r.stdout);
    assert.ok(data.project === 'smoke', `expected project in JSON output; got: ${r.stdout.slice(0, 200)}`);
    assert.ok(Array.isArray(data.validators), 'validators array should be present');

    rmSync(fixtureDir, { recursive: true, force: true });
  });

  it('extracted package discloses AST-only Worker forms when Babel is absent', () => {
    packDir = tmp('pack');
    extractDir = tmp('extract');
    spawnSync('npm', ['pack', '--pack-destination', packDir], { cwd: process.cwd() });
    const tarball = readdirSync(packDir).find(f => f.endsWith('.tgz'));
    spawnSync('tar', ['xzf', join(packDir, tarball), '-C', extractDir]);
    const modulePath = join(extractDir, 'package/cli/shared-source.mjs');
    const script = [
      `import { extractWorkerEnvBindings } from ${JSON.stringify('file://' + modulePath)};`,
      'const source = \'import { env } from "cloudflare:workers"; consume(env.API_TOKEN);\';',
      'const result = extractWorkerEnvBindings(source, "worker.ts");',
      'console.log(JSON.stringify({ names: [...result], limitations: result.limitations }));',
    ].join('\n');
    const r = spawnSync('node', ['--input-type=module', '-e', script], { encoding: 'utf-8' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), {
      names: [],
      limitations: ['worker-imported-env-needs-ast'],
    });
  });

  it('extracted package emits task context without the optional parser installed', () => {
    packDir = tmp('pack');
    extractDir = tmp('extract');
    const fixtureDir = tmp('task-context');
    spawnSync('npm', ['pack', '--pack-destination', packDir], { cwd: process.cwd() });
    const tarball = readdirSync(packDir).find(f => f.endsWith('.tgz'));
    spawnSync('tar', ['xzf', join(packDir, tarball), '-C', extractDir]);
    mkdirSync(join(fixtureDir, 'docs-canonical'));
    mkdirSync(join(fixtureDir, 'src'));
    writeFileSync(join(fixtureDir, 'package.json'), JSON.stringify({ name: 'task-smoke', version: '1.0.0', type: 'module' }));
    writeFileSync(join(fixtureDir, '.docguard.json'), JSON.stringify({ projectName: 'task-smoke', profile: 'starter', version: '0.6', requiredFiles: { canonical: ['docs-canonical/REQUIREMENTS.md'] } }));
    writeFileSync(join(fixtureDir, 'docs-canonical/REQUIREMENTS.md'), '# Requirements\n\nUpdate `normalizeThing` in `src/tool.mjs` without changing its public return type.\n');
    writeFileSync(join(fixtureDir, 'src/tool.mjs'), 'export const normalizeThing = value => value;\n');
    const cli = join(extractDir, 'package/cli/docguard.mjs');
    const result = spawnSync('node', [cli, 'agent', '--task', 'Update normalizeThing in src/tool.mjs', '--format', 'json', '--dir', fixtureDir], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const packet = JSON.parse(result.stdout);
    assert.equal(packet.kind, 'docguard.task-context');
    assert.equal(packet.selection.status, 'targeted');
    assert.ok(packet.pointers.some(pointer => pointer.path === 'src/tool.mjs'));
    rmSync(fixtureDir, { recursive: true, force: true });
  });
});
