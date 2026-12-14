/**
 * Regression suite for Phase 3 Product, Onboarding & DX Overhaul
 * (`specs/121-dx-onboarding-and-ux`).
 *
 * @req docguard.dx-onboarding-and-ux#FR-001
 * @req docguard.dx-onboarding-and-ux#FR-002
 * @req docguard.dx-onboarding-and-ux#FR-003
 * @req docguard.dx-onboarding-and-ux#FR-004
 * @req docguard.dx-onboarding-and-ux#FR-005
 * @req docguard.dx-onboarding-and-ux#FR-006
 * @req docguard.dx-onboarding-and-ux#SC-001
 * @req docguard.dx-onboarding-and-ux#SC-002
 * @req docguard.dx-onboarding-and-ux#SC-003
 * @req docguard.dx-onboarding-and-ux#SC-004
 */

import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTempDir } from './helpers/temp-dir.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const CLI = join(ROOT, 'cli/docguard.mjs');

function cli(dir, args) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1', DOCGUARD_NO_UPDATE_HINT: '1' },
  });
}

describe('FR-001: Day-1 Smart Mode onboarding (--write, --yes, --baseline)', () => {
  it('writes generated docs, CHANGELOG.md, DRIFT-LOG.md, and baseline on init --write --baseline', () => {
    const dir = makeTempDir('dg-p3-init-');
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }));
    writeFileSync(join(dir, 'src/index.js'), 'export const hello = () => "world";\n');

    const init = cli(dir, ['init', '--write', '--baseline', '--yes']);
    assert.equal(init.status, 0, init.stderr);
    assert.match(init.stdout, /Smart Mode/);
    assert.ok(existsSync(join(dir, '.docguard.json')), '.docguard.json written');
    assert.ok(existsSync(join(dir, 'docs-canonical/ARCHITECTURE.md')), 'ARCHITECTURE.md written');
    assert.ok(existsSync(join(dir, 'CHANGELOG.md')), 'CHANGELOG.md written');
    assert.ok(existsSync(join(dir, 'DRIFT-LOG.md')), 'DRIFT-LOG.md written');
    assert.ok(existsSync(join(dir, '.docguard.baseline.json')), 'baseline written');

    const guard = cli(dir, ['guard', '--format', 'json']);
    const data = JSON.parse(guard.stdout);
    assert.equal(data.exitCode === 0 || data.exitCode === 2 || data.exitCode === 4, true, 'no unbaselined errors remain');
  });

  it('keeps preview behavior without --write and runs skeleton mode non-interactively with -y', () => {
    const dir = makeTempDir('dg-p3-init-dry-');
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }));
    writeFileSync(join(dir, 'src/index.js'), 'export const x = 1;\n');

    const preview = cli(dir, ['init']);
    assert.equal(preview.status, 0, preview.stderr);
    assert.equal(existsSync(join(dir, 'docs-canonical/ARCHITECTURE.md')), false);
    assert.match(preview.stdout, /init --write/);

    const skelDir = makeTempDir('dg-p3-init-yes-');
    mkdirSync(join(skelDir, 'src'), { recursive: true });
    writeFileSync(join(skelDir, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }));
    writeFileSync(join(skelDir, 'src/index.js'), 'export const x = 1;\n');

    const skel = cli(skelDir, ['init', '-y']);
    assert.equal(skel.status, 0, skel.stderr);
    assert.ok(existsSync(join(skelDir, '.docguard.json')));
    assert.ok(existsSync(join(skelDir, 'docs-canonical/ARCHITECTURE.md')));
  });

  it('preserves an existing baseline on init -y --baseline and refuses when coverage gaps exist', async () => {
    const dir = makeTempDir('dg-p3-init-preserve-');
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }));
    writeFileSync(join(dir, 'src/index.js'), 'export const x = 1;\n');
    const handCrafted = {
      version: 2,
      generatedAt: '2026-12-01T00:00:00.000Z',
      count: 9,
      fingerprints: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`custom-fp-${i}`, 1])),
    };
    writeFileSync(join(dir, '.docguard.baseline.json'), JSON.stringify(handCrafted, null, 2));

    const res = cli(dir, ['init', '-y', '--baseline']);
    assert.equal(res.status, 0, res.stderr);
    const after = JSON.parse(readFileSync(join(dir, '.docguard.baseline.json'), 'utf8'));
    assert.deepEqual(after, handCrafted, 'existing baseline must not be overwritten by init --baseline');

    // Also test coverage-gap refusal when a git repository fails observation (e.g. corrupt .git/index)
    const { fixtureGit } = await import('./helpers/git.mjs');
    const gapDir = makeTempDir('dg-p3-init-gap-');
    fixtureGit(gapDir, ['init', '-q', '-b', 'main']);
    fixtureGit(gapDir, ['config', 'user.email', 'test@example.com']);
    fixtureGit(gapDir, ['config', 'user.name', 'Tester']);
    mkdirSync(join(gapDir, 'src'), { recursive: true });
    writeFileSync(join(gapDir, 'package.json'), JSON.stringify({ name: 'gap-demo', version: '1.0.0' }));
    writeFileSync(join(gapDir, 'src/index.js'), 'export const g = 1;\n');
    fixtureGit(gapDir, ['add', '-A']);
    fixtureGit(gapDir, ['commit', '-qm', 'init']);
    writeFileSync(join(gapDir, '.git', 'index'), 'CORRUPT_INDEX');
    const gapRes = cli(gapDir, ['init', '-y', '--baseline']);
    assert.equal(gapRes.status, 0, gapRes.stderr);
    assert.match(gapRes.stdout, /Baseline not written/);
    assert.equal(existsSync(join(gapDir, '.docguard.baseline.json')), false, 'must refuse baseline write when coverage gaps exist');
  });
});

describe('FR-002: ALCOA+ gated behind --alcoa in human score output', () => {
  it('hides FDA table by default, shows summary line, and expands under --alcoa and enterprise profile', () => {
    const dir = makeTempDir('dg-p3-score-');
    mkdirSync(join(dir, 'docs-canonical'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }));
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify({ projectName: 'demo', profile: 'starter', version: '0.5' }));
    writeFileSync(join(dir, 'docs-canonical/ARCHITECTURE.md'), '# Architecture\n\n## System Overview\n\nDemo.\n');
    writeFileSync(join(dir, 'CHANGELOG.md'), '# Changelog\n\n## [Unreleased]\n');

    const base = cli(dir, ['score']);
    assert.equal(base.status, 0, base.stderr);
    assert.doesNotMatch(base.stdout, /FDA Data Integrity Framework/);
    assert.match(base.stdout, /docguard score --alcoa/);

    const expanded = cli(dir, ['score', '--alcoa']);
    assert.equal(expanded.status, 0, expanded.stderr);
    assert.match(expanded.stdout, /FDA Data Integrity Framework/);

    const jsonOut = JSON.parse(cli(dir, ['score', '--alcoa', '--format', 'json']).stdout);
    assert.equal(jsonOut.alcoa.total, 9);

    writeFileSync(join(dir, '.docguard.json'), JSON.stringify({ projectName: 'demo', profile: 'enterprise', version: '0.5' }));
    const ent = cli(dir, ['score']);
    assert.match(ent.stdout, /FDA Data Integrity Framework/);
  });
});

describe('FR-003: .docguard/ state path resolution & consolidation', () => {
  it('prefers .docguard/<name> when present, falls back to root legacy files, and migrates cleanly', async () => {
    const { resolveStatePath, planStateConsolidation } = await import('../cli/shared-state-paths.mjs');
    const dir = makeTempDir('dg-p3-state-');
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify({ projectName: 'demo', version: '0.5' }));
    writeFileSync(join(dir, '.docguard.baseline.json'), JSON.stringify({
      version: 2, generatedAt: '2026-12-14T00:00:00Z', count: 1, fingerprints: { abc123: 1 },
    }));

    assert.equal(resolveStatePath(dir, 'baseline').rel, '.docguard.baseline.json');
    assert.equal(planStateConsolidation(dir).candidates.length, 1);

    const dry = cli(dir, ['upgrade', '--consolidate-state']);
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /\.docguard\.baseline\.json → \.docguard\/baseline\.json/);
    assert.ok(existsSync(join(dir, '.docguard.baseline.json')));

    const apply = cli(dir, ['upgrade', '--consolidate-state', '--write']);
    assert.equal(apply.status, 0, apply.stderr);
    assert.equal(existsSync(join(dir, '.docguard.baseline.json')), false);
    assert.ok(existsSync(join(dir, '.docguard/baseline.json')));
    assert.equal(resolveStatePath(dir, 'baseline').rel, '.docguard/baseline.json');

    const gitignore = readFileSync(join(dir, '.docguard/.gitignore'), 'utf8');
    assert.match(gitignore, /^\*/m);
    assert.match(gitignore, /^!baseline\.json$/m);

    const { loadBaseline } = await import('../cli/writers/baseline.mjs');
    const loaded = loadBaseline(dir);
    assert.equal(loaded.get('abc123'), 1);
  });
});

describe('FR-004: Warning exit ergonomics (--warnings-exit-zero, --fail-on-warning)', () => {
  it('supports --fail-on-warning (exit 1), --warnings-exit-zero (exit 0), and enforcement.warningsExitZero', () => {
    const dir = makeTempDir('dg-p3-exit-');
    mkdirSync(join(dir, 'docs-canonical'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }));
    writeFileSync(join(dir, 'AGENTS.md'), '# Agents\n\nMinimal.\n');
    writeFileSync(join(dir, 'CHANGELOG.md'), '# Changelog\n\n## [Unreleased]\n');
    writeFileSync(join(dir, 'DRIFT-LOG.md'), '# Drift Log\n');
    writeFileSync(join(dir, 'docs-canonical/ARCHITECTURE.md'), '<!-- docguard:last-reviewed 2026-12-14 -->\n<!-- docguard:validator apiSurface n/a — CLI -->\n<!-- docguard:validator schemaSync n/a — no db -->\n<!-- docguard:validator testSpec n/a — minimal -->\n# Architecture\n\n## System Overview\n\nNo sections.\n\n## Architecture Diagrams\n\nNone.\n\n## Security Architecture\n\nLocal.\n');
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify({
      projectName: 'demo',
      profile: 'starter',
      enforcement: 'standard',
      version: '0.5',
    }));

    const warnRun = cli(dir, ['guard', '--format', 'json']);
    const warnJson = JSON.parse(warnRun.stdout);
    assert.equal(warnJson.outcome, 'warnings');
    assert.equal(warnRun.status, 2);

    const zeroFlag = cli(dir, ['guard', '--warnings-exit-zero', '--format', 'json']);
    const zeroJson = JSON.parse(zeroFlag.stdout);
    assert.equal(zeroFlag.status, 0);
    assert.equal(zeroJson.exitCode, 0);
    assert.equal(zeroJson.outcome, 'warnings');

    const failFlag = cli(dir, ['guard', '--fail-on-warning', '--format', 'json']);
    assert.equal(failFlag.status, 1);

    writeFileSync(join(dir, '.docguard.json'), JSON.stringify({
      projectName: 'demo',
      profile: 'starter',
      enforcement: { mode: 'standard', warningsExitZero: true },
      version: '0.5',
    }));
    const cfgZero = cli(dir, ['guard', '--format', 'json']);
    assert.equal(cfgZero.status, 0);
  });
});

describe('FR-005 & FR-006: Concise AGENTS.md and 3-tier --help', () => {
  it('keeps AGENTS.md concise (<8 KB) and links to docs/contributing-agents.md', () => {
    const bytes = statSync(join(ROOT, 'AGENTS.md')).size;
    assert.ok(bytes < 8000, `AGENTS.md expected < 8000 bytes, got ${bytes}`);
    assert.match(readFileSync(join(ROOT, 'AGENTS.md'), 'utf8'), /docs\/contributing-agents\.md/);
    assert.ok(existsSync(join(ROOT, 'docs/contributing-agents.md')));
  });

  it('groups --help into Everyday Core, AI Navigation, and Enterprise Governance', () => {
    const help = execFileSync(process.execPath, [CLI, '--help'], { encoding: 'utf8' });
    assert.match(help, /The Daily 5/);
    assert.match(help, /Everyday Fix & AI Tools/);
    assert.match(help, /AI Navigation & Diagnostics/);
    assert.match(help, /Enterprise Governance & Lifecycle/);
    assert.match(help, /--alcoa/);
    assert.match(help, /--warnings-exit-zero/);
    assert.match(help, /--consolidate-state/);
  });
});
