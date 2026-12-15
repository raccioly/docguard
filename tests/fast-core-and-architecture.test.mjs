/**
 * Regression suite for Phase 2 fast core, registry consolidation & slimmer package
 * (`specs/120-fast-core-and-architecture`).
 */

import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTempDir } from './helpers/temp-dir.mjs';
import { fixtureGit } from './helpers/git.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const CLI = join(ROOT, 'cli/docguard.mjs');

// @req docguard.fast-core-and-architecture#FR-001
// @req docguard.fast-core-and-architecture#FR-002
describe('FR-001 & FR-002: RunContext caching and ignore/walk reuse', () => {
  it('stacks RunContext cleanly, resets on close, and never caches throws', async () => {
    const { openRunContext, currentRunContext, cachedInRun, closeRunContext } = await import('../cli/run-context.mjs');
    const dirA = makeTempDir('dg-ctx-a-');
    const dirB = makeTempDir('dg-ctx-b-');
    assert.equal(currentRunContext(dirA), null);

    let calls = 0;
    openRunContext(dirA);
    const outer = currentRunContext(dirA);
    assert.ok(outer);
    assert.equal(cachedInRun('data', 'k1', () => ++calls, dirA), 1);
    assert.equal(cachedInRun('data', 'k1', () => ++calls, dirA), 1);

    // Different root stays uncached for dirA context.
    assert.equal(cachedInRun('data', 'k1', () => ++calls, dirB), 2);
    assert.equal(cachedInRun('data', 'k1', () => ++calls, dirB), 3);

    // Thrown computation must not poison the bucket.
    assert.throws(() => cachedInRun('data', 'boom', () => { throw new Error('boom'); }, dirA), /boom/);
    assert.equal(cachedInRun('data', 'boom', () => 'recovered', dirA), 'recovered');

    // Nested context overrides outer and restores it on close.
    openRunContext(dirB);
    const inner = currentRunContext(dirB);
    assert.ok(inner && inner !== outer);
    assert.equal(cachedInRun('data', 'k1', () => ++calls, dirB), 4);
    assert.equal(cachedInRun('data', 'k1', () => ++calls, dirB), 4);
    closeRunContext();
    assert.equal(currentRunContext(dirA), outer);

    closeRunContext();
    assert.equal(currentRunContext(dirA), null);
    assert.equal(cachedInRun('data', 'k1', () => ++calls, dirA), 5);
  });

  it('caches loadDocguardIgnoreEntries inside RunContext and preserves 3+-star glob parity', async () => {
    const { openRunContext, closeRunContext, currentRunContext } = await import('../cli/run-context.mjs');
    const { buildIgnoreFilter, loadDocguardIgnoreEntries } = await import('../cli/shared-ignore.mjs');
    const dir = makeTempDir('dg-ignore-ctx-');
    writeFileSync(join(dir, '.docguardignore'), 'dist/ # build artifact\n');

    openRunContext(dir);
    try {
      const first = loadDocguardIgnoreEntries(dir);
      assert.equal(first.length, 1);
      assert.equal(Object.isFrozen(first), true, 'cached loadDocguardIgnoreEntries array must be frozen');
      assert.equal(loadDocguardIgnoreEntries(dir), first);
    } finally {
      closeRunContext();
    }

    const filter = buildIgnoreFilter(['**/*a*b*', '/exact.txt']);
    assert.equal(filter('nested/xxaybzz.js'), true);
    assert.equal(filter('exact.txt'), true);
    assert.equal(filter('sub/exact.txt'), false);

    // compileGlob caching + 3+* linear matcher timing check
    const { compileGlob } = await import('../cli/shared-file-kind.mjs');
    assert.equal(compileGlob('src/**/*.mjs'), compileGlob('src/**/*.mjs'), 'compileGlob must reuse cached regex');
    const t0 = Date.now();
    const starFilter = buildIgnoreFilter(['a*b*c*d*e*f*g*h*x']);
    assert.equal(starFilter('a'.repeat(500) + 'b'.repeat(500) + 'y'), false);
    assert.ok(Date.now() - t0 < 200);

    // Freshness getCodeHistory pagination + frozen listTrackedFiles + bounded LRU AST cache
    const { getCodeHistory } = await import('../cli/validators/freshness.mjs');
    const { listTrackedFiles } = await import('../cli/shared-git.mjs');
    const { parseJsTs, AST_CACHE_MAX_ENTRIES } = await import('../cli/scanners/js-ast.mjs');
    const { fixtureGit } = await import('./helpers/git.mjs');

    const gdir = makeTempDir('dg-nits2-git-');
    fixtureGit(gdir, ['init', '-q', '-b', 'main']);
    fixtureGit(gdir, ['config', 'user.email', 't@example.com']);
    fixtureGit(gdir, ['config', 'user.name', 'T']);
    mkdirSync(join(gdir, 'src'), { recursive: true });
    for (let i = 0; i < 7; i++) {
      writeFileSync(join(gdir, 'src', 'app.js'), `export const v = ${i};\n`);
      fixtureGit(gdir, ['add', '.']);
      fixtureGit(gdir, ['commit', '-qm', `c${i}`]);
    }
    const histAll = getCodeHistory(gdir, () => false);
    const histPaged = getCodeHistory(gdir, () => false, { pageSize: 2 });
    assert.equal(histAll.length, 7);
    assert.deepEqual(histPaged.map(c => c.hash), histAll.map(c => c.hash));

    openRunContext(gdir);
    try {
      const tr = listTrackedFiles(gdir);
      assert.equal(Object.isFrozen(tr), true, 'cached listTrackedFiles array must be frozen');
      assert.equal(AST_CACHE_MAX_ENTRIES <= 256, true);
      for (let i = 0; i < AST_CACHE_MAX_ENTRIES + 25; i++) {
        parseJsTs(`export const x${i} = ${i};\n`, `f${i}.js`);
      }
      assert.equal(currentRunContext(gdir).ast.size <= AST_CACHE_MAX_ENTRIES, true, 'AST cache must stay bounded by LRU cap');
    } finally {
      closeRunContext();
    }
  });
});

// @req docguard.fast-core-and-architecture#FR-003
describe('FR-003: Freshness batch dates and Generated-Staleness diagram-only path', () => {
  it('batches git last-commit dates across multiple docs identically to single lookups', async () => {
    const { validateFreshness } = await import('../cli/validators/freshness.mjs');
    const dir = makeTempDir('dg-fresh-batch-');
    fixtureGit(dir, ['init', '-b', 'main']);
    fixtureGit(dir, ['config', 'user.email', 'fixture@example.invalid']);
    fixtureGit(dir, ['config', 'user.name', 'Fixture']);
    mkdirSync(join(dir, 'docs-canonical'), { recursive: true });
    writeFileSync(join(dir, 'docs-canonical/ARCHITECTURE.md'), '# Architecture\n');
    writeFileSync(join(dir, 'docs-canonical/TEST-SPEC.md'), '# Test Spec\n');
    writeFileSync(join(dir, 'app.js'), 'export const a = 1;\n');
    fixtureGit(dir, ['add', '.']);
    fixtureGit(dir, ['commit', '-m', 'init']);
    writeFileSync(join(dir, 'app.js'), 'export const a = 2;\n');
    fixtureGit(dir, ['add', 'app.js']);
    fixtureGit(dir, ['commit', '-m', 'code 2']);
    writeFileSync(join(dir, 'app.js'), 'export const a = 3;\n');
    fixtureGit(dir, ['add', 'app.js']);
    fixtureGit(dir, ['commit', '-m', 'code 3']);

    const results = validateFreshness(dir, {});
    assert.ok(results.some(r => r.status === 'pass'));
    assert.equal(results.some(r => r.code === 'FRS001'), false);
  });

  it('ignores quoted prose section tags when selecting diagram-only memory plan', async () => {
    const { validateGeneratedStaleness } = await import('../cli/validators/generated-staleness.mjs');
    const dir = makeTempDir('dg-gst-prose-');
    mkdirSync(join(dir, 'docs-canonical'), { recursive: true });
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'src/a.mjs'), 'export const x = 1;\n');
    writeFileSync(join(dir, 'PHILOSOPHY.md'), 'Use `<!-- docguard:section id=... source=code -->` for code sections.\n');
    writeFileSync(join(dir, 'docs-canonical/ARCHITECTURE.md'), [
      '# Architecture',
      '<!-- docguard:section id=module-graph source=code -->',
      '```mermaid',
      'flowchart LR',
      '  stale --> graph',
      '```',
      '<!-- /docguard:section -->',
    ].join('\n'));

    const res = validateGeneratedStaleness(dir, {});
    assert.ok(res.warnings.length > 0 || res.errors.length > 0, 'stale module-graph must still be detected');
  });
});

// @req docguard.fast-core-and-architecture#FR-004
describe('FR-004: Single validator registry', () => {
  it('derives defaults, prerequisites, changedOnly, and all keys from VALIDATOR_REGISTRY', async () => {
    const {
      VALIDATOR_REGISTRY,
      VALIDATOR_BY_KEY,
      ALL_VALIDATOR_KEYS,
      CHANGED_ONLY_VALIDATORS,
      VALIDATOR_PREREQUISITES,
      defaultValidatorConfig,
    } = await import('../cli/validator-registry.mjs');
    const { liteValidatorsConfig, CHANGED_ONLY_VALIDATORS: guardChangedOnly } = await import('../cli/commands/guard.mjs');

    assert.equal(VALIDATOR_REGISTRY.length, 38);
    assert.equal(new Set(ALL_VALIDATOR_KEYS).size, 38);
    assert.equal(VALIDATOR_BY_KEY.architecture.defaultEnabled, false);
    assert.equal(VALIDATOR_BY_KEY.security.defaultEnabled, false);
    assert.deepEqual(CHANGED_ONLY_VALIDATORS, guardChangedOnly);
    assert.deepEqual(VALIDATOR_PREREQUISITES, {
      testSpec: 'testSpec',
      environment: 'environment',
      apiSurface: 'apiReference',
      architecture: 'architecture',
    });

    const defaults = defaultValidatorConfig();
    assert.equal(Object.keys(defaults).length, 21);
    assert.equal(defaults.architecture, false);
    assert.equal(defaults.security, false);
    assert.equal(defaults.structure, true);

    const lite = liteValidatorsConfig({});
    assert.equal(Object.keys(lite).length, 38);
    for (const k of CHANGED_ONLY_VALIDATORS) assert.equal(lite[k], true);
  });
});

// @req docguard.fast-core-and-architecture#FR-005
// @req docguard.fast-core-and-architecture#SC-002
describe('FR-005: Lazy CLI command loading', () => {
  it('runs --version and --help cleanly without eager command imports', () => {
    const ver = execFileSync(process.execPath, [CLI, '--version'], { encoding: 'utf8' });
    assert.match(ver.trim(), /^docguard v\d+\.\d+\.\d+/);

    const help = execFileSync(process.execPath, [CLI, '--help'], { encoding: 'utf8' });
    assert.match(help, /The Daily 5/i);

    const src = readFileSync(CLI, 'utf8');
    assert.equal(/^import\s+\{[^}]*\}\s+from\s+'\.\/commands\//m.test(src), false, 'no static command imports at top level');
  });
});

// @req docguard.fast-core-and-architecture#FR-006
describe('FR-006: Modular pattern-lexer barrel parity', () => {
  it('keeps identical lex, outline, floorTokens, floorFingerprint, volatileOnly, and statementSpan outputs', async () => {
    const barrel = await import('../cli/scanners/pattern-lexer.mjs');
    const core = await import('../cli/scanners/lexer/core.mjs');
    const floor = await import('../cli/scanners/lexer/floor.mjs');
    const outlineMod = await import('../cli/scanners/lexer/outline.mjs');

    assert.equal(barrel.lex, core.lex);
    assert.equal(barrel.languageOf, core.languageOf);
    assert.equal(barrel.floorFingerprint, floor.floorFingerprint);
    assert.equal(barrel.outline, outlineMod.outline);
    assert.equal(barrel.statementSpan, outlineMod.statementSpan);

    const goSample = 'package main\nfunc add(a int, b int) int {\n  return a + b\n}\n';
    const lx = barrel.lex(goSample, 'go');
    const out = barrel.outline(goSample, 'go');
    assert.equal(lx.error, null);
    assert.equal(out.error, null);
    assert.equal(out.symbols[0].name, 'add');
    assert.deepEqual(barrel.floorTokens(lx, 0, goSample.length), floor.floorTokens(lx, 0, goSample.length));
    assert.equal(barrel.volatileOnly(lx, 0, goSample.length), floor.volatileOnly(lx, 0, goSample.length));
  });

  it('covers every transitive module imported by extractor entry points in EXTRACTOR_MODULES and memory-plan identity', async () => {
    const { EXTRACTOR_MODULES } = await import('../cli/scanners/anchors.mjs');
    const { scannerIdentityFiles } = await import('../cli/scanners/memory-plan.mjs');
    const { parseJsTs } = await import('../cli/scanners/js-ast.mjs');
    const { existsSync } = await import('node:fs');

    assert.ok(Array.isArray(EXTRACTOR_MODULES), 'EXTRACTOR_MODULES must be exported');
    const baseDir = join(ROOT, 'cli/scanners');
    const seen = new Set();
    const queue = EXTRACTOR_MODULES.map(m => resolve(baseDir, m));
    while (queue.length > 0) {
      const abs = queue.shift();
      if (seen.has(abs) || !existsSync(abs)) continue;
      seen.add(abs);
      const src = readFileSync(abs, 'utf8');
      const parsed = parseJsTs(src, abs);
      for (const node of parsed?.ast?.program?.body || []) {
        const spec = (node.type === 'ImportDeclaration' || node.type === 'ExportAllDeclaration' || node.type === 'ExportNamedDeclaration') && node.source?.value;
        if (typeof spec === 'string' && spec.startsWith('.')) {
          const target = resolve(dirname(abs), spec);
          if (existsSync(target) && !seen.has(target)) queue.push(target);
        }
      }
      for (const m of src.matchAll(/(?:import\(\s*|new\s+URL\(\s*)['"](\.[^'"]+\.mjs)['"]/g)) {
        const target = resolve(dirname(abs), m[1]);
        if (existsSync(target) && !seen.has(target)) queue.push(target);
      }
    }
    const resolvedSet = new Set(EXTRACTOR_MODULES.map(m => resolve(baseDir, m)));
    for (const modAbs of seen) {
      assert.ok(resolvedSet.has(modAbs), `EXTRACTOR_MODULES missing transitive dependency: ${modAbs}`);
    }
    for (const keyMod of ['../shared-source.mjs', '../shared-file-kind.mjs', './ts-names.mjs', './py-ast.mjs', '../shared-ignore.mjs']) {
      assert.ok(resolvedSet.has(resolve(baseDir, keyMod)), `EXTRACTOR_MODULES must cover ${keyMod}`);
    }

    const memFiles = new Set(scannerIdentityFiles());
    for (const sub of ['scanners/lexer/core.mjs', 'scanners/lexer/floor.mjs', 'scanners/lexer/literals.mjs', 'scanners/lexer/outline.mjs']) {
      assert.ok(memFiles.has(sub), `memory-plan identity hash must include ${sub}`);
    }
  });
});

// @req docguard.fast-core-and-architecture#FR-007
describe('FR-007: Slim npm tarball & package.json releaseDate fallback', () => {
  it('excludes docs/ and CHANGELOG.md in package.json and falls back to releaseDate in releaseAge', async () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    assert.match(pkg.releaseDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(pkg.files.includes('docs/'), false);
    assert.equal(pkg.files.includes('CHANGELOG.md'), false);

    const { releaseAge } = await import('../cli/release-age.mjs');
    const dir = makeTempDir('dg-pkg-age-');
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'docguard-cli', version: '0.52.0', releaseDate: '2026-12-01' }));

    const res = releaseAge({ pkgDir: dir, now: Date.UTC(2026, 11, 20), env: {} });
    assert.equal(res.reason, 'shown');
    assert.equal(res.releasedOn, '2026-12-01');
    assert.equal(res.ageDays, 19);
    assert.equal(res.show, true);

    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'docguard-cli', version: '0.52.0', releaseDate: '2026-02-31' }));
    assert.equal(releaseAge({ pkgDir: dir, now: Date.UTC(2026, 11, 20), env: {} }).reason, 'bad-date');

    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'docguard-cli', version: '0.52.0' }));
    assert.equal(releaseAge({ pkgDir: dir, now: Date.UTC(2026, 11, 20), env: {} }).reason, 'missing-changelog');
  });

  it('keeps package.json releaseDate aligned with CHANGELOG.md top heading and updates it in scheduled-release.yml', async () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    const changelog = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8');
    const topMatch = /^## \[([^\]]+)\] - (\d{4}-\d{2}-\d{2})/m.exec(changelog);
    assert.ok(topMatch, 'CHANGELOG.md must have a top dated release heading');
    assert.equal(pkg.releaseDate, topMatch[2], `package.json releaseDate (${pkg.releaseDate}) must match top CHANGELOG.md date (${topMatch[2]})`);

    const wf = readFileSync(join(ROOT, '.github/workflows/scheduled-release.yml'), 'utf8');
    assert.match(wf, /p\.releaseDate\s*=/, 'scheduled-release.yml must update package.json releaseDate alongside version');

    const { evaluateReleaseCandidate } = await import('../cli/release-pr-policy.mjs');
    const pkgWithNewDate = JSON.stringify({ name: pkg.name, version: '0.52.1', releaseDate: '2026-12-14' });
    const evalRes = evaluateReleaseCandidate({
      repository: 'raccioly/docguard',
      headRepo: 'raccioly/docguard',
      defaultBranch: 'main',
      baseRef: 'main',
      headRef: 'release/v0.52.1',
      title: 'release: v0.52.1 — automated weekly batch',
      author: 'github-actions[bot]',
      baseVersion: '0.52.0',
      paths: ['package.json', 'package-lock.json', 'pyproject.toml', 'server.json', 'extensions/spec-kit-docguard/extension.yml', 'CHANGELOG.md'],
      files: {
        packageJson: pkgWithNewDate,
        packageLock: JSON.stringify({ version: '0.52.1', packages: { '': { version: '0.52.1' } } }),
        pyproject: 'version = "0.52.1"\n',
        server: JSON.stringify({ version: '0.52.1' }),
        extension: '  version: "0.52.1"\n',
      },
      tagExists: false,
    });
    assert.equal(evalRes.ok, true, `Release policy rejected releaseDate update: ${evalRes.errors.join('; ')}`);
  });
});
