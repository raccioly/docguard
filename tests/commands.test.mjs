/**
 * DocGuard CLI Tests — Tests all commands and flags
 * Run with: npm test
 */

import { makeTempDir } from './helpers/temp-dir.mjs';
import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { execSync, execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, existsSync, writeFileSync, readFileSync, chmodSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { runCI } from '../cli/commands/ci.mjs';
import { runSpecs } from '../cli/commands/specs.mjs';
import { loadConfig } from '../cli/config.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI = join(__dirname, '..', 'cli', 'docguard.mjs');
const run = (args, cwd) => execSync(`node ${CLI} ${args}`, {
  encoding: 'utf-8',
  cwd: cwd || join(__dirname, '..'),
  env: { ...process.env, NO_COLOR: '1' },
});

describe('docguard --help', () => {
  it('shows help text', () => {
    // v0.20: --help reorganized into 4 sections: The Daily 5, Tools,
    // init --with, Deprecation aliases. (Was: Getting Started / Enforcement /
    // Memory / Analysis / CI-CD / Utilities / Experimental — 7 sections.)
    const output = run('--help');
    assert.match(output, /The Daily 5/);
    assert.match(output, /Tools/);
    assert.match(output, /init --with/);
    assert.match(output, /guard/);
    assert.match(output, /score/);
    assert.match(output, /diff/);
    assert.match(output, /generate/);
    // agents and hooks are now in `init --with`, not standalone
    assert.match(output, /agents/);
    assert.match(output, /hooks/);
  });

  it('shows version', () => {
    const output = run('--version');
    assert.match(output, /docguard v\d+\.\d+\.\d+/);
  });
});

describe('docguard audit', () => {
  it('runs on DocGuard itself', () => {
    try {
      const output = run('audit');
      assert.match(output, /DocGuard Guard/);
    } catch (e) {
      // audit aliases to guard, which may exit with code 2 for warnings
      const output = e.stdout || '';
      assert.match(output, /DocGuard Guard/);
    }
  });

  it('runs validators like guard does', () => {
    try {
      const output = run('audit');
      assert.match(output, /Structure/);
    } catch (e) {
      const output = e.stdout || '';
      assert.match(output, /Structure/);
    }
  });

  it('shows validator results with --verbose', () => {
    try {
      const output = run('audit --verbose');
      assert.match(output, /Structure/);
    } catch (e) {
      const output = e.stdout || '';
      assert.match(output, /Structure/);
    }
  });
});


describe('docguard badge', () => {
  // The deprecated alias initializes skills: keep its writes out of the source tree.
  function runBadge(t, args = []) {
    const project = makeTempDir('dg-badge-command-');
    t.after(() => rmSync(project, { recursive: true, force: true }));
    return execFileSync(process.execPath, [CLI, 'badge', ...args], {
      cwd: project, encoding: 'utf8', timeout: 15000,
      // No host Spec Kit installation may run during this fixture.
      env: { ...process.env, NO_COLOR: '1', PATH: '' },
    });
  }

  it('runs and shows badges', t => {
    const output = runBadge(t);
    assert.match(output, /DocGuard Badge/);
    assert.match(output, /Score Badge:/);
    assert.match(output, /Type Badge:/);
    assert.match(output, /README snippet:/);
    assert.match(output, /img\.shields\.io/);
  });

  it('outputs JSON with --format json', t => {
    const output = runBadge(t, ['--format', 'json']);
    const jsonStart = output.indexOf('{');
    const jsonStr = output.substring(jsonStart);
    const parsed = JSON.parse(jsonStr);
    assert.equal(typeof parsed.score, 'number');
    assert.ok(parsed.grade);
    assert.ok(parsed.color);
    assert.ok(parsed.badges);
    assert.ok(parsed.badges.score);
    assert.ok(parsed.badges.type);
    assert.ok(parsed.badges.docguard);
    assert.ok(parsed.readmeSnippet);
  });
});

describe('docguard score', () => {
  it('runs and shows a score', () => {
    const output = run('score');
    assert.match(output, /CDD Maturity Score:/);
    assert.match(output, /\/100/);
  });

  it('outputs JSON with --format json', () => {
    const output = run('score --format json');
    // Output may contain banner before JSON — extract the JSON part
    const jsonStart = output.indexOf('{');
    assert.ok(jsonStart >= 0, 'Should contain JSON object');
    const json = JSON.parse(output.slice(jsonStart));
    assert.ok(typeof json.score === 'number');
    assert.ok(typeof json.grade === 'string');
    assert.ok(json.score >= 0 && json.score <= 100);
  });

  it('respects projectTypeConfig — CLI projects not penalized for missing .env.example', () => {
    const output = run('score --format json');
    const jsonStart = output.indexOf('{');
    const json = JSON.parse(output.slice(jsonStart));
    // DocGuard is a CLI with needsEnvExample: false — env/security should get full marks
    assert.ok(json.categories.environment.score === 100,
      `environment should be 100 for CLI (got ${json.categories.environment.score})`);
    assert.ok(json.categories.security.score === 100,
      `security should be 100 for CLI (got ${json.categories.security.score})`);
  });

  it('gives full testing score for node:test projects', () => {
    const output = run('score --format json');
    const jsonStart = output.indexOf('{');
    const json = JSON.parse(output.slice(jsonStart));
    // DocGuard uses node:test — should get full testing marks
    assert.ok(json.categories.testing.score === 100,
      `testing should be 100 for node:test project (got ${json.categories.testing.score})`);
  });

  it('shows badge snippet', () => {
    const output = run('score');
    assert.match(output, /Badge:.*CDD_Score/);
  });

  it('outputs multi-signal breakdown with --signals and ALCOA+ compliance under --alcoa', () => {
    const output = run('score --signals --alcoa');
    assert.match(output, /Multi-Signal Quality Breakdown/);
    assert.match(output, /Composite: Σ\(signal_score × weight\)/);
    assert.match(output, /Quality labels: HIGH/);
    assert.match(output, /ALCOA\+ Compliance/);
    assert.match(output, /FDA Data Integrity Framework/);
  });

  it('summarizes ALCOA+ by default with --alcoa hint', () => {
    const dir = makeTempDir('dg-score-alcoa-');
    mkdirSync(join(dir, 'docs-canonical'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }));
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify({ projectName: 'demo', profile: 'standard', version: '0.5' }));
    writeFileSync(join(dir, 'docs-canonical/ARCHITECTURE.md'), '# Architecture\n\n## System Overview\n\nDemo.\n');
    writeFileSync(join(dir, 'CHANGELOG.md'), '# Changelog\n\n## [Unreleased]\n');

    const output = run('score', dir);
    assert.match(output, /ALCOA\+ \d+%/);
    assert.match(output, /docguard score --alcoa/);
    assert.doesNotMatch(output, /FDA Data Integrity Framework/);

    // Enterprise repos (like DocGuard itself) continue expanding ALCOA+ on `docguard score`.
    const entOutput = run('score');
    assert.match(entOutput, /FDA Data Integrity Framework/);
  });

});

describe('docguard diff', () => {
  it('runs without errors', () => {
    const output = run('diff');
    assert.match(output, /DocGuard Diff/);
  });

  it('shows no false positives on DocGuard', () => {
    const output = run('diff');
    // Should not flag template words as entities
    assert.ok(!output.includes('− metadata'));
    assert.ok(!output.includes('− tbd'));
    assert.ok(!output.includes('− fields'));
  });
});

describe('docguard init', () => {
  it('creates docs in a temp directory', () => {
    const tmpDir = makeTempDir('sg-test-');
    try {
      const output = run(`init --dir ${tmpDir} --force`);
      assert.match(output, /Created/);
      assert.ok(existsSync(join(tmpDir, 'docs-canonical', 'ARCHITECTURE.md')));
      assert.ok(existsSync(join(tmpDir, 'AGENTS.md')));
      assert.ok(existsSync(join(tmpDir, '.docguard.json')));
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('docguard generate', () => {
  it('generates docs in empty dir', () => {
    const tmpDir = makeTempDir('sg-gen-');
    try {
      const output = run(`generate --dir ${tmpDir}`);
      assert.match(output, /Generated: 8/);
      assert.ok(existsSync(join(tmpDir, 'docs-canonical', 'ARCHITECTURE.md')));
      assert.ok(existsSync(join(tmpDir, 'CHANGELOG.md')));
      assert.ok(existsSync(join(tmpDir, 'DRIFT-LOG.md')));
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('skips existing files without --force', () => {
    const tmpDir = makeTempDir('sg-gen-');
    try {
      run(`generate --dir ${tmpDir}`);
      const output = run(`generate --dir ${tmpDir}`);
      assert.match(output, /Skipped: 8/);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('--plan --write creates docs-implementation/ when absent (B2 regression)', () => {
    // Regression: the --plan --write loop mkdir'd only docs-canonical/, then
    // wrote every doc with a raw writeFileSync. The plan ALWAYS includes
    // docs-implementation/KNOWN-GOTCHAS.md, so the first write into that
    // not-yet-created dir ENOENT-crashed. safeWrite now creates each parent dir.
    const tmpDir = makeTempDir('sg-gen-b2-');
    try {
      writeFileSync(join(tmpDir, 'package.json'), '{"name":"b2","version":"1.0.0"}');
      writeFileSync(join(tmpDir, 'index.js'), 'export const x = 1;\n');
      // execSync throws on non-zero exit — so reaching the asserts means no crash.
      run(`generate --plan --write --dir ${tmpDir}`);
      assert.ok(
        existsSync(join(tmpDir, 'docs-implementation', 'KNOWN-GOTCHAS.md')),
        'docs-implementation/KNOWN-GOTCHAS.md should be created, not ENOENT'
      );
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('--plan --write registers emitted canonical docs in .docguard.json (B7)', () => {
    // generate used to emit canonical docs that guard then flagged as "not in
    // your requiredFiles". generate now registers what it emits so guard stays
    // coherent with the generator's own output.
    const tmpDir = makeTempDir('sg-gen-b7-');
    try {
      writeFileSync(join(tmpDir, 'package.json'), '{"name":"b7","version":"1.0.0","dependencies":{"react":"^18"}}');
      writeFileSync(join(tmpDir, 'index.js'), 'export const x = 1;\n');
      // Config whose requiredFiles.canonical does NOT yet list the docs.
      writeFileSync(join(tmpDir, '.docguard.json'),
        JSON.stringify({ projectName: 'b7', requiredFiles: { canonical: [] } }, null, 2));
      run(`generate --plan --write --dir ${tmpDir}`);
      const cfg = JSON.parse(readFileSync(join(tmpDir, '.docguard.json'), 'utf-8'));
      assert.ok(Array.isArray(cfg.requiredFiles.canonical));
      assert.ok(cfg.requiredFiles.canonical.includes('docs-canonical/ARCHITECTURE.md'),
        `expected ARCHITECTURE registered, got: ${JSON.stringify(cfg.requiredFiles.canonical)}`);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('field report fixes — init --fix headless + generate --plan no side-effects', () => {
  it('init --fix creates missing docs non-interactively (B3)', () => {
    // --fix is documented "auto-create missing files from templates" but was a
    // dead flag (set, never read) — init fell into the interactive doc-picker
    // and hung/failed with no TTY. It must now run headless and create docs.
    const tmpDir = makeTempDir('sg-init-fix-');
    try {
      const output = run(`init --fix --dir ${tmpDir}`);
      assert.doesNotMatch(output, /Which canonical docs/, 'must not enter the interactive picker');
      assert.ok(existsSync(join(tmpDir, 'docs-canonical', 'ARCHITECTURE.md')));
      assert.ok(existsSync(join(tmpDir, '.docguard.json')));
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('generate --plan leaves .agent/ and .specify/ untouched (B4)', () => {
    // `--plan` is a preview; the dispatcher used to run ensureSkills on it,
    // scaffolding .agent/ (+ .specify/) into the user's tree. --plan is now
    // headless, so a preview must not write to the AI-agent skill directories.
    const tmpDir = makeTempDir('sg-gen-plan-');
    try {
      writeFileSync(join(tmpDir, 'package.json'), '{"name":"b4","version":"1.0.0"}');
      writeFileSync(join(tmpDir, 'index.js'), 'export const x = 1;\n');
      run(`generate --plan --dir ${tmpDir}`);
      assert.equal(existsSync(join(tmpDir, '.agent')), false, '.agent/ must not be scaffolded by a preview');
      assert.equal(existsSync(join(tmpDir, '.specify')), false, '.specify/ must not be scaffolded by a preview');
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('read-only commands are side-effect-free (v0.26 field report Bug #3)', () => {
  // A bare `docguard guard`/`score`/`diff`/`fix` used to run ensureSkills →
  // auto-init Spec Kit and write .agent/.specify into the tree before printing
  // results. A validate/report command must never mutate the working tree —
  // this holds even when the `specify` CLI is absent, because ensureSkills
  // writes .agent/skills unconditionally regardless of the spawn.
  for (const cmd of ['guard', 'score', 'diff', 'fix']) {
    it(`docguard ${cmd} does not scaffold .agent/ or .specify/`, () => {
      const tmpDir = makeTempDir(`sg-readonly-${cmd}-`);
      try {
        writeFileSync(join(tmpDir, 'package.json'), '{"name":"ro","version":"1.0.0"}');
        writeFileSync(join(tmpDir, 'index.js'), 'export const x = 1;\n');
        try {
          run(cmd, tmpDir); // cwd = tmpDir
        } catch {
          // guard/score/diff exit non-zero on warnings/errors — irrelevant here;
          // we only assert the absence of side effects.
        }
        assert.equal(existsSync(join(tmpDir, '.agent')), false, `${cmd} must not scaffold .agent/`);
        assert.equal(existsSync(join(tmpDir, '.specify')), false, `${cmd} must not scaffold .specify/`);
      } finally {
        rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  }
});

describe('per-command --help (B6)', () => {
  it('generate --help shows generate-specific flags + examples', () => {
    const out = run('generate --help');
    assert.match(out, /docguard generate/);
    assert.match(out, /--plan/);
    assert.match(out, /--plan --write/); // the example makes the combo discoverable
  });

  it('init --help shows init-specific flags', () => {
    const out = run('init --help');
    assert.match(out, /--skeleton/);
    assert.match(out, /--wizard/);
    assert.match(out, /--with <name>/);
  });

  it('agent --help shows the task-graph command + flags', () => {
    const out = run('agent --help');
    assert.match(out, /docguard agent/);
    assert.match(out, /task graph/i);
    assert.match(out, /--format json/);
    assert.match(out, /--profile/);
  });

  it('a command without a focused entry falls back to global help', () => {
    // `watch` has no focused entry (and is long-running) — --help must still
    // render the global help and exit, never start watching.
    const out = run('watch --help');
    assert.match(out, /Usage:/);
  });
});

describe('field report F1/F3 — kind-aware generate + cli/library profiles', () => {
  it('F1: generate --plan flags low-confidence surface for non-web kinds', () => {
    const cli = makeTempDir('sg-f1-cli-');
    const web = makeTempDir('sg-f1-web-');
    try {
      // A CLI (bin, no web framework) → kind cli → surface.confidence 'low'.
      writeFileSync(join(cli, 'package.json'), JSON.stringify({ name: 'tool', bin: { tool: './cli.js' }, devDependencies: { typescript: '^5' } }));
      writeFileSync(join(cli, 'cli.js'), 'export const x = 1;\n');
      const cliJson = JSON.parse(run(`generate --plan --format json --dir ${cli}`));
      assert.equal(cliJson.profile.kind, 'cli');
      assert.equal(cliJson.surface.confidence, 'low');

      // Control: a web app (express) → kind api → 'normal'. Keeps this honest.
      writeFileSync(join(web, 'package.json'), JSON.stringify({ name: 'svc', dependencies: { express: '^4' } }));
      writeFileSync(join(web, 'index.js'), 'export const x = 1;\n');
      const webJson = JSON.parse(run(`generate --plan --format json --dir ${web}`));
      assert.equal(webJson.surface.confidence, 'normal');
    } finally {
      rmSync(cli, { recursive: true, force: true });
      rmSync(web, { recursive: true, force: true });
    }
  });

  it('F3: init --profile cli creates a non-web doc set', () => {
    const tmpDir = makeTempDir('sg-f3-');
    try {
      run(`init --profile cli --skip-prompts --dir ${tmpDir}`);
      assert.ok(existsSync(join(tmpDir, 'docs-canonical', 'ARCHITECTURE.md')));
      assert.ok(existsSync(join(tmpDir, 'docs-canonical', 'TEST-SPEC.md')));
      assert.ok(existsSync(join(tmpDir, 'docs-canonical', 'SECURITY.md')));
      assert.ok(existsSync(join(tmpDir, 'docs-canonical', 'ENVIRONMENT.md')));
      // No HTTP/DB-shaped docs for a CLI.
      assert.ok(!existsSync(join(tmpDir, 'docs-canonical', 'DATA-MODEL.md')), 'CLI profile must not require DATA-MODEL');
      assert.ok(!existsSync(join(tmpDir, 'docs-canonical', 'API-REFERENCE.md')), 'CLI profile must not require API-REFERENCE');
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('docguard hooks', () => {
  it('lists available hooks without scaffolding the inspected repository', t => {
    const tmpDir = makeTempDir('sg-hooks-list-');
    t.after(() => rmSync(tmpDir, { recursive: true, force: true }));
    execSync(`git ${FIXTURE_GIT_SHELL} init -q`, { cwd: tmpDir });
    writeFileSync(join(tmpDir, 'package.json'), '{"name":"hooks-list","version":"1.0.0"}');

    const output = run(`hooks --list --dir ${tmpDir}`);
    assert.match(output, /pre-commit/);
    assert.match(output, /pre-push/);
    assert.match(output, /commit-msg/);
    assert.equal(existsSync(join(tmpDir, '.agent')), false, 'listing hooks must not install agent skills');
  });

  it('distinguishes an existing foreign hook from a DocGuard installation', t => {
    const tmpDir = makeTempDir('sg-hooks-foreign-');
    t.after(() => rmSync(tmpDir, { recursive: true, force: true }));
    execSync(`git ${FIXTURE_GIT_SHELL} init -q`, { cwd: tmpDir });
    writeFileSync(join(tmpDir, 'package.json'), '{"name":"hooks-foreign","version":"1.0.0"}');
    writeFileSync(join(tmpDir, '.git/hooks/pre-commit'), '#!/bin/sh\nnpm test\n');

    const output = run(`hooks --list --dir ${tmpDir}`);
    assert.match(output, /pre-commit.*existing non-DocGuard hook/);
    assert.doesNotMatch(output, /pre-commit.*DocGuard installed/);
  });

  it('routes init --with hooks --list directly to read-only inventory', t => {
    const tmpDir = makeTempDir('sg-init-hooks-list-');
    t.after(() => rmSync(tmpDir, { recursive: true, force: true }));
    execSync(`git ${FIXTURE_GIT_SHELL} init -q`, { cwd: tmpDir });
    writeFileSync(join(tmpDir, 'package.json'), '{"name":"hooks-nested-list","version":"1.0.0"}');

    const output = run(`init --with hooks --list --dir ${tmpDir}`);
    assert.match(output, /Available hooks/);
    assert.equal(existsSync(join(tmpDir, 'docs-canonical')), false);
    assert.equal(existsSync(join(tmpDir, '.agent')), false);
  });
});

describe('docguard guard', () => {
  it('runs all validators', () => {
    try {
      run('guard');
    } catch (e) {
      // guard exits with code 2 for warnings, that's OK
      const output = e.stdout || '';
      assert.match(output, /Structure/);
      assert.match(output, /Freshness/);
    }
  });
});

describe('project type detection', () => {
  it('detects DocGuard as CLI project', () => {
    const output = run('score --format json');
    const jsonStart = output.indexOf('{');
    const json = JSON.parse(output.slice(jsonStart));
    assert.ok(json.score >= 80, `Score ${json.score} should be ≥80 for properly configured CLI project`);
  });
});

describe('docguard fix', () => {
  it('runs and shows issues or clean status', () => {
    const output = run('fix');
    // Should either show "No issues" or show issue list
    assert.ok(output.includes('Fix') || output.includes('issues') || output.includes('No issues'));
  });

  it('outputs JSON with --format json', () => {
    const output = run('fix --format json');
    const jsonStart = output.indexOf('{');
    assert.ok(jsonStart >= 0, 'Should contain JSON object');
    const json = JSON.parse(output.slice(jsonStart));
    assert.ok(typeof json.status === 'string');
    assert.ok(typeof json.issueCount === 'number' || json.status === 'clean');
  });

  it('generates doc prompt with --doc architecture', () => {
    const output = run('fix --doc architecture');
    assert.match(output, /TASK:/);
    assert.match(output, /RESEARCH STEPS:/);
    assert.match(output, /WRITE THE DOCUMENT:/);
    assert.match(output, /VALIDATION:/);
  });

  it('generates prompt for all doc types', () => {
    for (const doc of ['architecture', 'data-model', 'security', 'test-spec', 'environment']) {
      const output = run(`fix --doc ${doc}`);
      assert.match(output, /TASK:/, `fix --doc ${doc} should include TASK`);
    }
  });
});

describe('init auto-detection', () => {
  it('auto-detects CLI project type and writes config', () => {
    const tmpDir = makeTempDir('sg-autodetect-');
    try {
      // Create a package.json with bin field (CLI)
      writeFileSync(join(tmpDir, 'package.json'), JSON.stringify({
        name: 'test-cli',
        bin: { 'test-cli': './cli.js' }
      }));

      run(`init --dir ${tmpDir} --force`);

      const config = JSON.parse(readFileSync(
        join(tmpDir, '.docguard.json'), 'utf-8'
      ));
      assert.equal(config.projectType, 'cli');
      assert.equal(config.projectTypeConfig.needsDatabase, false);
      assert.equal(config.projectTypeConfig.needsEnvVars, false);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('docguard help completeness', () => {
  it('lists all major commands', () => {
    const output = run('--help');
    const expectedCommands = ['init', 'guard', 'score', 'diff',
      'agents', 'generate', 'hooks', 'badge', 'ci', 'fix', 'watch', 'diagnose'];
    for (const cmd of expectedCommands) {
      assert.match(output, new RegExp(cmd), `Help should list '${cmd}' command`);
    }
  });

  it('shows profile options in help', () => {
    const output = run('--help');
    assert.match(output, /starter/);
    assert.match(output, /standard/);
    assert.match(output, /enterprise/);
    assert.match(output, /--profile/);
    assert.match(output, /--tax/);
  });
});

describe('compliance profiles', () => {
  it('starter profile creates minimal files', () => {
    const tmpDir = makeTempDir('sg-starter-');
    try {
      run(`init --dir ${tmpDir} --profile starter --force`);

      // Should create ARCHITECTURE.md but NOT DATA-MODEL.md
      assert.ok(existsSync(join(tmpDir, 'docs-canonical', 'ARCHITECTURE.md')));
      assert.ok(!existsSync(join(tmpDir, 'docs-canonical', 'DATA-MODEL.md')));
      assert.ok(!existsSync(join(tmpDir, 'docs-canonical', 'SECURITY.md')));
      assert.ok(!existsSync(join(tmpDir, 'docs-canonical', 'TEST-SPEC.md')));

      // Config should have starter profile
      const config = JSON.parse(readFileSync(join(tmpDir, '.docguard.json'), 'utf-8'));
      assert.equal(config.profile, 'starter');
      assert.equal(config.validators.freshness, false);
      assert.equal(config.validators.testSpec, false);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('score --tax', () => {
  it('shows doc tax estimate', () => {
    const output = run('score --tax');
    assert.match(output, /Documentation Tax Estimate/);
    assert.match(output, /Tracked docs/);
    assert.match(output, /Est\. maintenance/);
    assert.match(output, /Tax-to-value ratio/);
  });
});

describe('docguard diagnose', () => {
  it('outputs remediation plan', () => {
    const output = run('diagnose');
    assert.match(output, /Diagnose/);
    // Should have either "All clear" or remediation/diagnostic content
    assert.ok(output.includes('Remediation') || output.includes('All clear') || output.includes('Warnings') || output.includes('AI-Ready Prompt'));
  });

  it('outputs valid JSON with --format json', () => {
    const output = run('diagnose --format json');
    // Extract JSON from output (skip banner)
    const jsonStart = output.indexOf('{');
    assert.ok(jsonStart >= 0, 'Should contain JSON');
    const json = JSON.parse(output.slice(jsonStart));
    assert.ok('issues' in json);
    assert.ok('fixCommands' in json);
    assert.ok('score' in json);
  });
});

describe('guard --format json', () => {
  it('outputs valid JSON', () => {
    let output;
    try {
      output = run('guard --format json');
    } catch (e) {
      output = e.stdout || '';
    }
    const jsonStart = output.indexOf('{');
    assert.ok(jsonStart >= 0, 'Should contain JSON');
    const json = JSON.parse(output.slice(jsonStart));
    assert.ok('validators' in json);
    assert.ok('status' in json);
    assert.ok('profile' in json);
  });

  it('shows diagnose hint on warnings', () => {
    try {
      run('guard');
    } catch (e) {
      const output = e.stdout || '';
      if (output.includes('WARN') || output.includes('FAIL')) {
        assert.match(output, /diagnose/);
      }
    }
  });
});

describe('help completeness v0.5', () => {
  it('lists diagnose command', () => {
    const output = run('--help');
    assert.match(output, /diagnose/);
    assert.match(output, /AI orchestrator/);
  });

  it('shows current version from package.json', () => {
    const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf-8'));
    const output = run('--version');
    assert.ok(output.includes(pkg.version), `Expected version ${pkg.version} in output: ${output}`);
  });
});

// ── New tests for v0.9.9 bug fixes ──────────────────────────────────────────

describe('shared ignore utility', () => {
  it('buildIgnoreFilter matches exact paths', async () => {
    const { buildIgnoreFilter } = await import('../cli/shared-ignore.mjs');
    const filter = buildIgnoreFilter(['src/foo.ts', 'backend/test.js']);
    assert.ok(filter('src/foo.ts'), 'Should match exact path');
    assert.ok(filter('backend/test.js'), 'Should match exact path');
    assert.ok(!filter('src/bar.ts'), 'Should not match different file');
  });

  it('buildIgnoreFilter matches glob patterns', async () => {
    const { buildIgnoreFilter } = await import('../cli/shared-ignore.mjs');
    const filter = buildIgnoreFilter(['packages/cdk/**', 'backend/src/__tests__/**']);
    assert.ok(filter('packages/cdk/lib/stacks/app-stack.ts'), 'Should match ** glob');
    assert.ok(filter('backend/src/__tests__/schemaContracts.test.ts'), 'Should match ** glob');
    assert.ok(!filter('backend/src/services/auth.ts'), 'Should not match non-test file');
  });

  it('shouldIgnore checks both global and validator-specific ignore', async () => {
    const { shouldIgnore } = await import('../cli/shared-ignore.mjs');
    const config = {
      ignore: ['example_settlement'],
      securityIgnore: ['backend/src/__tests__/**'],
    };
    assert.ok(shouldIgnore('example_settlement/foo.ts', config), 'Global ignore should work');
    assert.ok(shouldIgnore('backend/src/__tests__/foo.test.ts', config, 'securityIgnore'), 'Validator-specific ignore should work');
    assert.ok(!shouldIgnore('backend/src/services/auth.ts', config, 'securityIgnore'), 'Non-ignored file should pass');
  });

  it('empty patterns return false', async () => {
    const { buildIgnoreFilter } = await import('../cli/shared-ignore.mjs');
    const filter = buildIgnoreFilter([]);
    assert.ok(!filter('any/file.ts'), 'Empty patterns should not match anything');
  });
});

describe('securityIgnore config', () => {
  it('security validator respects securityIgnore', () => {
    const tmpDir = makeTempDir('sg-sec-');
    try {
      // Create a file with a fake secret
      mkdirSync(join(tmpDir, 'src'), { recursive: true });
      writeFileSync(join(tmpDir, 'src', 'config.ts'), 'const apiKey = "sk-live-abcdefghijklmnopqrstuvwxyz123456";');

      // Create .docguard.json with securityIgnore
      writeFileSync(join(tmpDir, '.docguard.json'), JSON.stringify({
        profile: 'enterprise',
        securityIgnore: ['src/config.ts'],
        validators: { security: true },
      }));

      // Create minimal required files
      writeFileSync(join(tmpDir, '.gitignore'), '.env\n');
      mkdirSync(join(tmpDir, 'docs-canonical'), { recursive: true });
      writeFileSync(join(tmpDir, 'docs-canonical', 'SECURITY.md'), '# Security\n## Authentication\n## Secrets Management\n');

      let output;
      try {
        output = run(`guard --dir ${tmpDir} --format json`);
      } catch (e) {
        output = e.stdout || '';
      }
      const jsonStart = output.indexOf('{');
      if (jsonStart >= 0) {
        const json = JSON.parse(output.slice(jsonStart));
        const secValidator = json.validators?.find(v => v.key === 'security');
        if (secValidator) {
          assert.equal(secValidator.errors.length, 0,
            `securityIgnore should suppress findings, but got: ${JSON.stringify(secValidator.errors)}`);
        }
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('placeholder exclusions', () => {
  it('does not flag AWS example keys', () => {
    const tmpDir = makeTempDir('sg-placeholder-');
    try {
      mkdirSync(join(tmpDir, 'src'), { recursive: true });
      writeFileSync(join(tmpDir, 'src', 'form.tsx'),
        'const placeholder = "AKIAIOSFODNN7EXAMPLE";\n');
      writeFileSync(join(tmpDir, '.gitignore'), '.env\n');
      writeFileSync(join(tmpDir, '.docguard.json'), JSON.stringify({
        profile: 'enterprise',
        validators: { security: true },
      }));
      mkdirSync(join(tmpDir, 'docs-canonical'), { recursive: true });
      writeFileSync(join(tmpDir, 'docs-canonical', 'SECURITY.md'), '# Security\n## Authentication\n## Secrets Management\n');

      let output;
      try {
        output = run(`guard --dir ${tmpDir} --format json`);
      } catch (e) {
        output = e.stdout || '';
      }
      const jsonStart = output.indexOf('{');
      if (jsonStart >= 0) {
        const json = JSON.parse(output.slice(jsonStart));
        const secValidator = json.validators?.find(v => v.key === 'security');
        if (secValidator) {
          const awsFindings = secValidator.errors.filter(e => e.includes('AWS'));
          assert.equal(awsFindings.length, 0,
            `AKIAIOSFODNN7EXAMPLE should not be flagged, but got: ${JSON.stringify(awsFindings)}`);
        }
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('testPatterns config', () => {
  it('score recognizes testPatterns in config', () => {
    const output = run('score --format json');
    const jsonStart = output.indexOf('{');
    const json = JSON.parse(output.slice(jsonStart));
    // DocGuard has a tests/ dir so testing should get full marks
    assert.ok(json.categories.testing.score >= 85,
      `Testing score should be >= 85 (got ${json.categories.testing.score})`);
  });
});

describe('globMatch — positive pattern matching with node_modules exclusion', () => {
  // Import globMatch dynamically
  let globMatch;

  it('loads globMatch from shared-ignore.mjs', async () => {
    const mod = await import(join(__dirname, '..', 'cli', 'shared-ignore.mjs'));
    globMatch = mod.globMatch;
    assert.ok(typeof globMatch === 'function', 'globMatch should be a function');
  });

  it('rejects paths containing node_modules at root', async () => {
    if (!globMatch) {
      const mod = await import(join(__dirname, '..', 'cli', 'shared-ignore.mjs'));
      globMatch = mod.globMatch;
    }
    const patterns = ['**/__tests__/**/*.test.ts'];
    assert.equal(globMatch('node_modules/zod/__tests__/foo.test.ts', patterns), false,
      'Should reject root-level node_modules');
  });

  it('rejects paths containing node_modules at any depth', async () => {
    if (!globMatch) {
      const mod = await import(join(__dirname, '..', 'cli', 'shared-ignore.mjs'));
      globMatch = mod.globMatch;
    }
    const patterns = ['backend/**/__tests__/**/*.test.ts'];
    assert.equal(globMatch('backend/node_modules/zod/__tests__/string.test.ts', patterns), false,
      'Should reject nested node_modules');
    assert.equal(globMatch('packages/foo/node_modules/bar/__tests__/baz.test.ts', patterns), false,
      'Should reject deeply nested node_modules');
  });

  it('matches valid test paths', async () => {
    if (!globMatch) {
      const mod = await import(join(__dirname, '..', 'cli', 'shared-ignore.mjs'));
      globMatch = mod.globMatch;
    }
    const patterns = ['backend/**/__tests__/**/*.test.ts'];
    assert.equal(globMatch('backend/src/__tests__/auth.test.ts', patterns), true,
      'Should match valid test file');
    assert.equal(globMatch('backend/src/controllers/__tests__/admin.test.ts', patterns), true,
      'Should match deeply nested test file');
  });

  it('handles multiple patterns', async () => {
    if (!globMatch) {
      const mod = await import(join(__dirname, '..', 'cli', 'shared-ignore.mjs'));
      globMatch = mod.globMatch;
    }
    const patterns = [
      'backend/**/__tests__/**/*.test.ts',
      'e2e/**/*.spec.ts',
    ];
    assert.equal(globMatch('backend/src/__tests__/auth.test.ts', patterns), true,
      'Should match first pattern');
    assert.equal(globMatch('e2e/login.spec.ts', patterns), true,
      'Should match second pattern');
    assert.equal(globMatch('frontend/src/app.ts', patterns), false,
      'Should not match unrelated file');
  });
});

describe('CI detection expansion', () => {
  it('score detects buildspec.yml as CI config', () => {
    const tmpDir = makeTempDir('docguard-ci-');
    try {
      // Create minimal project structure
      writeFileSync(join(tmpDir, 'package.json'), JSON.stringify({
        name: 'test-ci', version: '1.0.0',
        scripts: { test: 'vitest' },
      }));
      mkdirSync(join(tmpDir, 'docs-canonical'), { recursive: true });
      writeFileSync(join(tmpDir, 'docs-canonical/TEST-SPEC.md'), '# Test Spec\n');
      writeFileSync(join(tmpDir, 'buildspec.yml'), 'version: 0.2\nphases:\n  build:\n    commands:\n      - npm test\n');
      mkdirSync(join(tmpDir, 'tests'), { recursive: true });
      writeFileSync(join(tmpDir, 'tests/sample.test.js'), 'test("ok", () => {});\n');
      writeFileSync(join(tmpDir, 'vitest.config.ts'), 'export default {};\n');

      const output = execSync(`node "${CLI}" score --format json`, {
        cwd: tmpDir, encoding: 'utf-8', timeout: 15000,
      });
      const jsonStart = output.indexOf('{');
      if (jsonStart >= 0) {
        const json = JSON.parse(output.slice(jsonStart));
        // With buildspec.yml, the testing CI check should award full 15 points
        // testing score: tests exist (40) + TEST-SPEC.md (30) + vitest config (15) + CI (15) = 100
        assert.ok(json.categories.testing.score >= 85,
          `Testing score with buildspec.yml should be >= 85 (got ${json.categories.testing.score})`);
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('docguard trace error handling', () => {
  it('gracefully handles missing project directory in scanDir', async () => {
    // We mock runTrace from cli/commands/trace.mjs
    const { runTrace } = await import('../cli/commands/trace.mjs');
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const assert = await import('node:assert');

    const tmpDir = makeTempDir('docguard-trace-err-');
    const missingDir = join(tmpDir, 'does-not-exist');

    try {
      // Temporarily suppress console output to keep tests clean
      const originalLog = console.log;
      console.log = () => {};

      // Should not throw an error, should just return gracefully
      // due to the try/catch in scanDir
      assert.doesNotThrow(() => {
        runTrace(missingDir, { projectName: 'Test', requiredFiles: { canonical: [] } }, {});
      });

      console.log = originalLog;
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

import { getTestFilesFromPatterns } from '../cli/validators/docs-diff.mjs';
import { FIXTURE_GIT_SHELL } from './helpers/git.mjs';
// @implements docguard.test-git-hermeticity#FR-001: this file's fixture git goes through the helper.
describe('getTestFilesFromPatterns', () => {
  it('should return empty array if directory does not exist', () => {
    const results = getTestFilesFromPatterns('/path/that/does/not/exist/for/sure/12345', ['**/*.test.js']);
    assert.deepEqual(results, []);
  });

  it('should find test files matching patterns', () => {
    const tempDir = makeTempDir('docguard-test-');
    try {
      mkdirSync(join(tempDir, 'src'));
      writeFileSync(join(tempDir, 'src', 'app.test.js'), 'test');
      writeFileSync(join(tempDir, 'src', 'app.js'), 'code');

      const results = getTestFilesFromPatterns(tempDir, ['**/*.test.js']);
      assert.deepEqual(results, ['src/app.test.js']);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('should skip directories without read permissions in readdirSync', () => {
    const tempDir = makeTempDir('docguard-test-');
    try {
      mkdirSync(join(tempDir, 'src'));
      writeFileSync(join(tempDir, 'src', 'app.test.js'), 'test');

      const noReadDir = join(tempDir, 'no-read');
      mkdirSync(noReadDir);
      writeFileSync(join(noReadDir, 'hidden.test.js'), 'test');
      // For cross-platform support without requiring root we can just mock readdirSync
      // by relying on another method if necessary, but chmod 0 is a standard way to test EACCES
      chmodSync(noReadDir, 0o000);

      const results = getTestFilesFromPatterns(tempDir, ['**/*.test.js']);
      assert.deepEqual(results, ['src/app.test.js']);

      chmodSync(noReadDir, 0o777); // Restore permissions for cleanup
    } finally {
      // Need chmodSync here again if the test fails before the restore
      try { chmodSync(join(tempDir, 'no-read'), 0o777); } catch(e) {}
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

// @req docguard.watch-deterministic#FR-004
// @req docguard.watch-deterministic#SC-003
describe('docguard watch', () => {
  // v0.29 flake fix: these two spawn tests polled with a FIXED 2s cap
  // (20×100ms) — a hair-trigger race against CLI startup (init + spawn +
  // first guard run) that intermittently lost on slow CI runners, then passed
  // on identical-code re-run (see cerebrum 2026-06-05). The remedy is a
  // generous DEADLINE, not a retry: assertions stay exactly as strict; only
  // the "how long may startup take" assumption is realistic now. A genuinely
  // broken watch still fails — after 15s instead of 2s.
  const waitFor = async (predicate, timeoutMs = 15000, stepMs = 100) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (predicate()) return true;
      await new Promise(r => setTimeout(r, stepMs));
    }
    return false;
  };

  it('starts watch mode and reacts to file changes', async () => {
    const tmpDir = makeTempDir('sg-watch-');
    let child;
    try {
      // Init a project first so guard doesn't fail instantly
      execSync(`node ${CLI} init --dir ${tmpDir} --force`, { encoding: 'utf-8' });

      mkdirSync(join(tmpDir, 'src'));
      writeFileSync(join(tmpDir, 'src', 'index.js'), 'console.log("hello");');

      child = spawn(process.execPath, [CLI, 'watch'], {
        cwd: tmpDir,
        env: { ...process.env, NO_COLOR: '1' }
      });

      let output = '';
      child.stdout.on('data', (data) => {
        output += data.toString();
      });
      child.stderr.on('data', (data) => {
        output += data.toString();
      });

      // Wait for the REAL readiness marker: "Watching N directories", which is
      // printed only after the initial guard run finishes and the watchers are
      // actually registered. Order of output is:
      //
      //     👁️  DocGuard Watch — <dir>
      //        Watching for changes... (Ctrl+C to stop)   ← NOT ready yet
      //        [HH:MM:SS] Running guard...                ← takes seconds
      //        Watching N directories                     ← ready
      //
      // This used to wait on `'Watching 5 directories' || 'Watching for
      // changes'`. The count is actually 4, so the first branch never matched
      // and it always fell through to the second — which fires BEFORE the
      // initial guard run. The file write below then landed while the watchers
      // were still unregistered and was missed entirely. On a fast runner the
      // guard run finished inside the 500ms buffer and it passed; on a loaded
      // one it didn't. That flake failed 2 of 3 release runs (on Node 24 and
      // then Node 22) and blocked the pipeline. Match the count, don't hardcode.
      await waitFor(() => /Watching \d+ directories/.test(output));

      assert.match(output, /DocGuard Watch/);
      assert.match(output, /Watching for changes/);
      assert.match(output, /Watching \d+ directories/);

      // Small extra buffer: fs.watch registration can lag the log line slightly.
      await new Promise(r => setTimeout(r, 500));

      // Test file change
      writeFileSync(join(tmpDir, 'src', 'index.js'), 'console.log("world");');

      // Wait on the pattern asserted below: two separate substrings could both
      // be present before they are on one line (docguard.watch-deterministic#FR-004).
      await waitFor(() => /Changed: .*index\.js/.test(output));

      // Ensure it detected our modification
      assert.match(output, /Changed: .*index\.js/);

    } finally {
      // Wait for the watcher to exit before removing its folder: a guard run it
      // started can still be writing there, and rmSync then fails with ENOTEMPTY.
      if (child && child.exitCode === null && child.signalCode === null) {
        const exited = new Promise(r => child.once('exit', r));
        child.kill('SIGINT');
        await Promise.race([exited, new Promise(r => setTimeout(r, 5000))]);
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      }
      rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('runs auto-fix prompts when enabled', async () => {
    const tmpDir = makeTempDir('sg-watch-autofix-');
    let child;
    try {
      // Init a project first
      execSync(`node ${CLI} init --dir ${tmpDir} --force`, { encoding: 'utf-8' });

      // We know there will be errors out of the box because the docs are empty templates
      child = spawn(process.execPath, [CLI, 'watch', '--auto-fix'], {
        cwd: tmpDir,
        env: { ...process.env, NO_COLOR: '1' }
      });

      let output = '';
      child.stdout.on('data', (data) => {
        output += data.toString();
      });

      // The prompts arrive in a later stdout chunk than their header: wait for the
      // last line asserted, or the assertions race the stream.
      await waitFor(() => output.includes('docguard fix --doc'));

      assert.match(output, /Mode: auto-fix/);
      assert.match(output, /Auto-fix prompts:/);
      assert.match(output, /docguard fix --doc/);
    } finally {
      if (child) child.kill('SIGINT');
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

// runCI and runSpecs called in-process, as the MCP server and the GitHub
// Action do. Both report through process.exitCode instead of exiting, so each
// case resets it; a leftover non-zero code would fail the test runner.
describe('runCI and runSpecs report through their return value and process.exitCode', () => {
  const captured = fn => {
    const out = [];
    const write = process.stdout.write;
    const log = console.log;
    const error = console.error;
    process.stdout.write = chunk => { out.push(String(chunk)); return true; };
    console.log = (...args) => { out.push(args.join(' ')); };
    console.error = () => {};
    process.exitCode = 0;
    try { return { value: fn(), out: out.join('') }; } finally {
      process.stdout.write = write;
      console.log = log;
      console.error = error;
    }
  };
  const fixture = () => {
    const dir = makeTempDir('docguard-inproc-');
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify({ projectName: 'inproc', profile: 'starter' }));
    writeFileSync(join(dir, 'README.md'), '# inproc\n');
    return dir;
  };

  it('runCI: the exit code follows the JSON status, and an unreachable threshold fails', () => {
    const dir = fixture();
    try {
      const { out } = captured(() => runCI(dir, loadConfig(dir), { format: 'json', threshold: '101', noHistory: true }));
      const code = process.exitCode;
      process.exitCode = 0;
      const result = JSON.parse(out);
      assert.equal(result.threshold, 101);
      assert.equal(result.thresholdMet, false, 'no project scores above 100');
      assert.equal(result.status, 'FAIL');
      assert.equal(code, 1, 'FAIL exits 1');
      assert.equal(existsSync(join(dir, '.docguard', 'history.jsonl')), false, '--no-history writes nothing');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('runCI: records one history line carrying the reported score', () => {
    const dir = fixture();
    try {
      const { out } = captured(() => runCI(dir, loadConfig(dir), { format: 'json' }));
      const code = process.exitCode;
      process.exitCode = 0;
      const result = JSON.parse(out);
      assert.equal(code, { FAIL: 1, WARN: 2, PASS: 0 }[result.status], `exit ${code} for ${result.status}`);
      const lines = readFileSync(join(dir, '.docguard', 'history.jsonl'), 'utf-8').trim().split('\n');
      assert.equal(lines.length, 1);
      const entry = JSON.parse(lines[0]);
      assert.equal(entry.score, result.score);
      assert.equal(entry.status, result.status);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('runSpecs: --check reports a missing registry, --write creates it, then --check is CURRENT', () => {
    const dir = fixture();
    mkdirSync(join(dir, '.specify', 'memory'), { recursive: true });
    writeFileSync(join(dir, '.specify', 'memory', 'constitution.md'), '# Constitution\n');
    mkdirSync(join(dir, 'specs', '001-alpha'), { recursive: true });
    writeFileSync(join(dir, 'specs', '001-alpha', 'spec.md'), '# Feature Specification: Alpha\n\n**Spec ID**: `inproc.alpha`\n\n## Requirements\n\n- **FR-001**: Alpha works.\n');
    const config = loadConfig(dir);
    try {
      const missing = captured(() => runSpecs(dir, config, { check: true })).value;
      assert.equal(missing.status, 'MISSING');
      assert.equal(process.exitCode, 2, '--check fails on a missing registry');

      const written = captured(() => runSpecs(dir, config, { write: true })).value;
      assert.equal(written.status, 'WRITTEN');
      assert.equal(written.specs, 1);
      assert.ok(existsSync(join(dir, '.docguard-specs.json')));

      const current = captured(() => runSpecs(dir, config, { check: true })).value;
      assert.equal(current.status, 'CURRENT');
      assert.equal(process.exitCode, 0);
    } finally {
      process.exitCode = 0;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('runSpecs: an unknown action is an error, not a silent success', () => {
    const dir = fixture();
    try {
      captured(() => runSpecs(dir, loadConfig(dir), { args: ['bogus'] }));
      assert.equal(process.exitCode, 1);
    } finally {
      process.exitCode = 0;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
