/**
 * Code fixes from the 0.54 audit (specs/125-audit-code-fixes).
 *
 * One block per requirement. Each assertion failed on main at v0.54.0.
 *
 * @req docguard.audit-code-fixes#FR-001
 * @req docguard.audit-code-fixes#FR-002
 * @req docguard.audit-code-fixes#FR-003
 * @req docguard.audit-code-fixes#FR-004
 * @req docguard.audit-code-fixes#FR-005
 * @req docguard.audit-code-fixes#FR-006
 * @req docguard.audit-code-fixes#FR-007
 * @req docguard.audit-code-fixes#FR-008
 * @req docguard.audit-code-fixes#FR-009
 * @req docguard.audit-code-fixes#FR-010
 * @req docguard.audit-code-fixes#FR-011
 */

import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTempDir } from './helpers/temp-dir.mjs';
import { fixtureGit } from './helpers/git.mjs';
import { PROFILES } from '../cli/shared.mjs';
import { loadConfig } from '../cli/config.mjs';
import { STATE_FILES } from '../cli/shared-state-paths.mjs';
import { CODES } from '../cli/findings.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'cli', 'docguard.mjs');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const NO_CI = (() => { const env = { ...process.env, NO_COLOR: '1' }; delete env.CI; delete env.GITHUB_ACTIONS; return env; })();
const run = (cwd, args, env = NO_CI) => spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', env, timeout: 120000 });
const commit = (dir, message) => { fixtureGit(dir, ['add', '-A']); fixtureGit(dir, ['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-qm', message]); };
const unixOnly = { skip: process.platform === 'win32' ? 'bash scripts' : false };

describe('FR-001: committed state files keep the anchor cache trusted', () => {
  it('the ANC010 help never tells a consolidated project to untrack .docguard/', () => {
    const help = CODES.ANC010.help;
    assert.doesNotMatch(help, /git rm --cached -r \.docguard/);
    assert.match(help, /not a DocGuard state file or `\.docguard\/\.gitignore`/);
    assert.match(help, /upgrade --consolidate-state/);
    for (const file of ['cli/commands/explain.mjs', 'cli/validators/requirement-anchors.mjs']) {
      assert.doesNotMatch(read(file), /git rm --cached -r \.docguard/, file);
    }
  });

  function consolidated(t) {
    const dir = makeTempDir('dg-125-anc-', t);
    fixtureGit(dir, ['init', '-q']);
    mkdirSync(join(dir, 'specs', '001-a'), { recursive: true });
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'specs', '001-a', 'spec.md'), '# A\n\n**Spec ID**: `acme.a`\n\n- **FR-001**: Do the thing.\n');
    writeFileSync(join(dir, 'src', 'a.js'), '// @implements acme.a#FR-001 {scope=file}\nexport function a() { return 1; }\n');
    writeFileSync(join(dir, '.docguard.json'), '{}\n');
    assert.equal(run(dir, ['specs', '--write']).status, 0);
    commit(dir, 'init');
    const up = run(dir, ['upgrade', '--consolidate-state', '--write']);
    assert.equal(up.status, 0, up.stdout + up.stderr);
    commit(dir, 'consolidate');
    assert.ok(fixtureGit(dir, ['ls-files', '.docguard']).includes('.docguard/specs.json'), 'consolidation tracks the registry');
    return dir;
  }
  const anchors = (dir) => JSON.parse(run(dir, ['anchors', '--format', 'json']).stdout);

  it('consolidated and committed: no ANC010, and the cache is written and used', (t) => {
    const dir = consolidated(t);
    const first = anchors(dir);
    assert.deepEqual(first.problems.filter(p => p.code === 'ANC010'), []);
    assert.equal(first.cache.enabled, true, JSON.stringify(first.cache));
    assert.ok(existsSync(join(dir, '.docguard', 'anchors.cache.json')), 'the cache file is written');
    assert.equal(anchors(dir).cache.enabled, true);
  });

  it('a forced-in cache file is still reported, and it is the only file named', (t) => {
    const dir = consolidated(t);
    anchors(dir);
    fixtureGit(dir, ['add', '-f', '.docguard/anchors.cache.json']);
    commit(dir, 'plant');
    const result = anchors(dir);
    const anc010 = result.problems.filter(p => p.code === 'ANC010');
    assert.equal(anc010.length, 1);
    assert.match(anc010[0].message, /\(\.docguard\/anchors\.cache\.json\)/);
    assert.equal(result.cache.enabled, false);
  });

  it('the exemption is exactly the canonical state paths and .docguard/.gitignore', async () => {
    const { trustedStatePaths } = await import('../cli/scanners/anchor-cache.mjs');
    const expected = [...Object.values(STATE_FILES).map(s => s.canonical), '.docguard/.gitignore'].sort();
    assert.deepEqual([...trustedStatePaths()].sort(), expected);
  });
});

describe('FR-002: the configuration schema accepts every profile init offers', () => {
  const schema = JSON.parse(read('schemas/docguard-config.schema.json'));

  it('the profile enum equals the keys of PROFILES', () => {
    assert.deepEqual([...schema.properties.profile.enum].sort(), Object.keys(PROFILES).sort());
  });

  for (const profile of Object.keys(PROFILES)) {
    it(`init --profile ${profile} writes a config the schema accepts and DocGuard loads`, (t) => {
      const dir = makeTempDir(`dg-125-prof-${profile}-`, t);
      fixtureGit(dir, ['init', '-q']);
      const r = run(dir, ['init', '--profile', profile, '--yes', '--no-spec-kit']);
      assert.equal(r.status, 0, r.stdout + r.stderr);
      const config = JSON.parse(readFileSync(join(dir, '.docguard.json'), 'utf8'));
      assert.equal(config.profile, profile);
      assert.ok(schema.properties.profile.enum.includes(config.profile));
      assert.doesNotThrow(() => loadConfig(dir, { throwOnError: true }));
      assert.notEqual(run(dir, ['guard']).status, 1, 'the written config is not a configuration error');
    });
  }
});

describe('FR-003: an invalid ci --threshold is a usage error (exit 1)', () => {
  it('exits 1, and the JSON exitCode says 1', (t) => {
    const dir = makeTempDir('dg-125-thr-', t);
    for (const bad of ['80%', '85.5', 'abc']) {
      const r = run(dir, ['ci', '--threshold', bad, '--format', 'json']);
      assert.equal(r.status, 1, `--threshold ${bad}`);
      const json = JSON.parse(r.stdout);
      assert.equal(json.exitCode, 1);
      assert.match(json.error, /--threshold must be a non-negative integer/);
    }
  });
});

describe('FR-004: the extension scripts read guard JSON and accept every exit code', unixOnly, () => {
  const SCRIPTS = join(ROOT, 'extensions', 'spec-kit-docguard', 'scripts', 'bash');
  function project(t, { breakIt = false } = {}) {
    const dir = makeTempDir('dg-125-ext-', t);
    fixtureGit(dir, ['init', '-q']);
    assert.equal(run(dir, ['init', '--yes', '--no-spec-kit']).status, 0);
    if (breakIt) rmSync(join(dir, 'docs-canonical', 'ARCHITECTURE.md'));
    // common.sh finds the CLI under node_modules/docguard-cli first.
    mkdirSync(join(dir, 'node_modules'));
    symlinkSync(ROOT, join(dir, 'node_modules', 'docguard-cli'), 'dir');
    return dir;
  }
  const bash = (dir, script, args) => spawnSync('bash', [join(SCRIPTS, script), ...args], { cwd: dir, encoding: 'utf8', env: NO_CI, timeout: 180000 });

  for (const [label, breakIt, exit] of [['strict exit 4', false, 4], ['failing exit 1', true, 1]]) {
    it(`docguard-check-docs.sh --json --verbose on a ${label} project`, (t) => {
      const dir = project(t, { breakIt });
      assert.equal(run(dir, ['guard']).status, exit, 'fixture exit code');
      const r = bash(dir, 'docguard-check-docs.sh', ['--json', '--verbose']);
      assert.equal(r.status, 0, r.stderr);
      const json = JSON.parse(r.stdout);
      assert.equal(json.guardExitCode, exit);
      assert.ok(Number.isInteger(json.guardPass) && Number.isInteger(json.guardTotal));
    });

    it(`docguard-suggest-fix.sh --json on a ${label} project reads the JSON findings`, (t) => {
      const dir = project(t, { breakIt });
      const r = bash(dir, 'docguard-suggest-fix.sh', ['--json', '--top', '3']);
      assert.equal(r.status, 0, r.stderr);
      const json = JSON.parse(r.stdout);
      assert.equal(json.guardExitCode, exit);
      assert.ok(json.findings.length > 0 && json.findings.length <= 3);
      for (const f of json.findings) assert.match(f.code, /^[A-Z]+\d+$/);
      if (breakIt) assert.equal(json.findings[0].code, 'STR001', 'errors come first');
    });
  }

  it('docguard-suggest-fix.sh fails when guard prints no JSON', (t) => {
    const dir = makeTempDir('dg-125-ext-none-', t);
    writeFileSync(join(dir, '.docguard.json'), '{}\n');
    mkdirSync(join(dir, 'node_modules', 'docguard-cli', 'cli'), { recursive: true });
    writeFileSync(join(dir, 'node_modules', 'docguard-cli', 'cli', 'docguard.mjs'), 'process.stdout.write("not json"); process.exit(1);\n');
    const r = bash(dir, 'docguard-suggest-fix.sh', ['--json']);
    assert.notEqual(r.status, 0);
  });
});

describe('FR-005: CI templates and the exit codes ci returns', unixOnly, () => {
  // Run the GitLab component's own script with its inputs filled in and a stub npx.
  function gitlab(t, { command, rc, failOnWarning }) {
    const text = read('templates/ci/gitlab-component.yml');
    const start = '  script:\n    - |\n';
    const block = text.slice(text.indexOf(start) + start.length, text.indexOf('\n  artifacts:'));
    const script = block.split('\n').map(l => l.replace(/^ {6}/, '')).join('\n')
      .replaceAll('$[[ inputs.command ]]', command)
      .replaceAll('$[[ inputs.fail_on_warning ]]', String(failOnWarning))
      .replaceAll('$[[ inputs.threshold ]]', '0')
      .replaceAll('$[[ inputs.version ]]', '0.0.0');
    const dir = makeTempDir('dg-125-gl-', t);
    writeFileSync(join(dir, 'npx'), `#!/bin/sh\ncase "$*" in *sarif*) exit 0;; esac\nexit ${rc}\n`, { mode: 0o755 });
    return spawnSync('bash', ['-c', script], { cwd: dir, encoding: 'utf8', env: { ...NO_CI, PATH: `${dir}:${process.env.PATH}` } }).status;
  }

  for (const command of ['guard', 'ci']) {
    it(`GitLab component: ${command} exit 2 passes unless fail_on_warning is set`, (t) => {
      assert.equal(gitlab(t, { command, rc: 2, failOnWarning: false }), 0);
      assert.equal(gitlab(t, { command, rc: 2, failOnWarning: true }), 1);
      assert.equal(gitlab(t, { command, rc: 1, failOnWarning: false }), 1);
      assert.equal(gitlab(t, { command, rc: 0, failOnWarning: false }), 0);
    });
  }

  it('the GitHub Actions template does not claim that ci exits 4', () => {
    const text = read('templates/ci/github-actions.yml');
    assert.doesNotMatch(text, /Exit 4/);
    assert.match(text, /ci exits 0 \(pass\), 1 \(errors, a missed threshold or a usage error\) or 2 \(warnings\)/);
  });
});

describe('FR-006: the pre-commit framework hooks do not block on warnings', () => {
  it('every hook entry runs guard with --warnings-exit-zero', () => {
    const entries = read('.pre-commit-hooks.yaml').split('\n').filter(l => /^\s*entry:/.test(l));
    assert.equal(entries.length, 2);
    for (const e of entries) assert.match(e, /docguard guard .*--warnings-exit-zero/);
  });

  it('the hook script lets 0, 2 and 3 through and blocks the rest', (t) => {
    const dir = makeTempDir('dg-125-hook-', t);
    fixtureGit(dir, ['init', '-q']);
    writeFileSync(join(dir, '.docguard.json'), '{}\n');
    // The hooks command refuses a global or system core.hooksPath (correctly), so it
    // runs with an empty global config and no system config: no ambient Git setting applies.
    const globalConfig = join(dir, 'empty.gitconfig');
    writeFileSync(globalConfig, '');
    const env = { ...NO_CI, GIT_CONFIG_GLOBAL: globalConfig, GIT_CONFIG_NOSYSTEM: '1' };
    delete env.GIT_CONFIG_COUNT;
    const r = run(dir, ['hooks', '--type', 'pre-commit'], env);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const hook = readFileSync(join(dir, '.git', 'hooks', 'pre-commit'), 'utf8');
    assert.match(hook, /"\$EXIT_CODE" -eq 3/);
    assert.match(hook, /"\$EXIT_CODE" -ne 0 \] && \[ "\$EXIT_CODE" -ne 2/);
    assert.doesNotMatch(hook, /initialised/);
  });
});

describe('FR-007: action.yml says when each output is set, and explains exit 3', () => {
  const text = read('action.yml');
  const description = (name) => text.match(new RegExp(`\\n  ${name}:\\n    description: '([^']*)'`))?.[1] || '';
  it('score and grade are set only for command: score; result needs format: json too', () => {
    assert.match(description('score'), /only for `command: score`/);
    assert.match(description('grade'), /only for `command: score`/);
    assert.match(description('result'), /only for `command: score` with `format: json`/);
  });
  it('guard exit 3 gets its own error message and still fails', () => {
    const guard = text.slice(text.indexOf('elif [ "$CMD" = "guard" ]'), text.indexOf('elif [ "$CMD" = "spec-first" ]'));
    assert.match(guard, /if \[ "\$EXIT_CODE" = "3" \]; then\n\s+echo ""\n\s+echo "::error::DocGuard guard exited 3: [^"]*\.docguard\.json[^"]*"\n\s+exit 3/);
  });
});

describe('FR-008: the AGENTS.md template names a command that exists', () => {
  it('no line runs `npx docguard <cmd>`', (t) => {
    assert.doesNotMatch(read('templates/AGENTS.md.template'), /npx docguard(?!-cli)\b/);
    const dir = makeTempDir('dg-125-agents-', t);
    fixtureGit(dir, ['init', '-q']);
    assert.equal(run(dir, ['init', '--yes', '--no-spec-kit']).status, 0);
    const written = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
    assert.doesNotMatch(written, /npx docguard(?!-cli)\b/);
    assert.match(written, /npx docguard-cli/);
  });
});

// ── FR-009: American spelling in shipped prose ───────────────────────────
const BRITISH = /\b(?:un)?(?:judgements?|behaviours?|colour(?:s|ed|ing|ful)?|capitalis(?:e|ed|es|ing|ation)|licences?|catalogues?|initialis(?:e|ed|es|ing|ation)|recognis(?:e|ed|es|ing)|honour(?:s|ed|ing)?|labell(?:ed|ing)|normalis(?:e|ed|es|ing|ation)|neighbour(?:s|ing|hood)?|analys(?:e|ed|ing)|organis(?:e|ed|es|ing|ation)|favour(?:s|ed|ite)?|centre|artefacts?|cancelled|modelled)\b/gi;
const SHIPPED = ['cli', 'templates', 'extensions', '.agent', 'commands', 'benchmarks/lib', 'action.yml', 'smithery.yaml', 'mcpb', '.pre-commit-hooks.yaml'];
/**
 * Spec decision 4: spellings that stay. Finding messages are part of each
 * baseline fingerprint; the others are names or match user text.
 */
const KEEP = [
  { file: 'cli/enforcement.mjs', word: 'uninitialised', why: 'option key of guardExitDecision' },
  { file: 'cli/commands/guard.mjs', word: 'uninitialised', why: 'option key of guardExitDecision' },
  { file: 'cli/scanners/anchor-tags.mjs', word: 'recognises', why: 'anchor note text, part of finding messages' },
  { file: 'cli/shared-requirement-ids.mjs', word: 'behaviour', why: 'the `{{behaviour}}` slot as templates write it' },
  { file: 'cli/shared-labels.mjs', word: 'licence', why: 'a README heading users write in British English, matched as well as License' },
  { file: 'cli/validators/docs-coverage.mjs', word: 'licence', why: 'a README heading users write in British English, matched as well as license' },
  { file: 'benchmarks/lib/baseline.mjs', word: 'labelled', why: 'the caveat of the reviewed benchmark envelope (benchmarks/baseline.json)' },
  { file: 'cli/precision-evidence-data.mjs', word: 'labelled', why: 'the same caveat, generated from the envelope' },
];

function shippedFiles() {
  const out = [];
  const walk = (rel) => {
    const abs = join(ROOT, rel);
    if (!existsSync(abs)) return;
    if (statSync(abs).isFile()) { out.push(rel); return; }
    for (const name of readdirSync(abs)) {
      if (name === 'node_modules') continue;
      walk(`${rel}/${name}`);
    }
  };
  for (const s of SHIPPED) walk(s);
  return out.filter(f => /\.(m?js|md|ya?ml|json|template|sh|txt|toml)$/.test(f));
}

describe('FR-009: shipped text uses American spelling', () => {
  it('no British spelling outside the recorded exceptions', () => {
    const hits = [];
    for (const file of shippedFiles()) {
      for (const m of read(file).matchAll(BRITISH)) {
        const word = m[0].toLowerCase();
        if (!KEEP.some(k => k.file === file && k.word === word)) hits.push(`${file}: ${m[0]}`);
      }
    }
    assert.deepEqual(hits, []);
  });

  it('each recorded exception is still needed', () => {
    for (const k of KEEP) assert.ok(read(k.file).toLowerCase().includes(k.word), `${k.file} no longer has ${k.word}: drop it from KEEP`);
  });

  it('no code comment says the package includes CHANGELOG.md', () => {
    assert.doesNotMatch(read('cli/release-age.mjs'), /CHANGELOG\.md ships in every channel/);
    assert.match(read('cli/release-age.mjs'), /`releaseDate` in package\.json/);
  });
});

describe('FR-010: shipped command and skill files match the code', () => {
  const EXT = 'extensions/spec-kit-docguard';
  const allDocs = shippedFiles().filter(f => f.endsWith('.md') && !f.startsWith('cli/'));

  it('every grade table and target uses the thresholds getGrade uses', () => {
    const expected = { 'A+': 95, A: 80, B: 65, C: 50, D: 30 };
    let rows = 0;
    for (const file of allDocs) {
      const text = read(file);
      for (const [grade, low] of Object.entries(expected)) {
        const g = grade.replace('+', '\\+');
        for (const re of [`\\|\\s*${g}\\s*\\|\\s*(\\d+)\\s*[-–]\\s*\\d+\\s*\\|`, `\\|\\s*(\\d+)\\s*[-–]\\s*\\d+\\s*\\|\\s*${g}\\s*\\|`]) {
          for (const m of text.matchAll(new RegExp(re, 'g'))) { rows++; assert.equal(Number(m[1]), low, `${file}: ${m[0]}`); }
        }
        for (const m of text.matchAll(new RegExp(`Next Grade\\*\\*: ${g} \\((\\d+)/100\\)`, 'g'))) assert.equal(Number(m[1]), low, `${file}: ${m[0]}`);
      }
    }
    assert.ok(rows >= 8, `found ${rows} grade rows`);
  });

  it('init.md lists every profile and the init flags that exist', () => {
    const text = read(`${EXT}/commands/init.md`);
    assert.match(text, /docguard init --yes/);
    for (const p of Object.keys(PROFILES)) assert.match(text, new RegExp(`\\*\\*${p}\\*\\*`), p);
    const help = run(ROOT, ['init', '--help']).stdout;
    for (const flag of ['--yes', '--baseline', '--write', '--skeleton', '--wizard', '--with', '--enforcement', '--no-spec-kit']) {
      assert.ok(text.includes(`\`${flag}`), `init.md names ${flag}`);
      assert.ok(help.includes(flag), `init --help has ${flag}`);
    }
  });

  it('guard.md points at guard --help, lists the flags and states the exit codes', () => {
    const text = read(`${EXT}/commands/guard.md`);
    assert.doesNotMatch(text, /\| Validator \| What It Checks \|/);
    assert.match(text, /docguard guard --help/);
    assert.match(text, /docguard explain/);
    const help = run(ROOT, ['guard', '--help']).stdout;
    for (const flag of ['--warnings-exit-zero', '--fail-on-warning', '--changed-only', '--update-baseline', '--no-baseline', '--compact']) {
      assert.ok(text.includes(`\`${flag}`), `guard.md names ${flag}`);
      assert.ok(help.includes(flag), `guard --help has ${flag}`);
    }
    for (const code of [0, 1, 2, 3, 4]) assert.match(text, new RegExp(`\\| ${code} \\|`), `exit ${code}`);
    const flags = text.slice(text.indexOf('## Flags'));
    const end = flags.indexOf('\n## ', 3);
    assert.ok(flags.indexOf('`--dir') > 0 && (end < 0 || flags.indexOf('`--dir') < end), 'the --dir bullet is under Flags');
  });

  it('the guard skill covers exit 4, the adopt block, the exit codes and the flags', () => {
    const text = read(`${EXT}/skills/docguard-guard/SKILL.md`);
    assert.match(text, /Adopt/);
    assert.match(text, /Do not write `"enforcement": "standard"`/);
    for (const code of [0, 1, 2, 3, 4]) assert.match(text, new RegExp(`\\| ${code} \\|`), `exit ${code}`);
    for (const flag of ['--warnings-exit-zero', '--fail-on-warning', '--changed-only', '--update-baseline']) assert.ok(text.includes(flag), flag);
  });

  it('the score skill says the full ALCOA+ table needs score --alcoa', () => {
    const text = read(`${EXT}/skills/docguard-score/SKILL.md`);
    const from = text.indexOf('### Step 6');
    const to = text.indexOf('### Step 7');
    assert.match(text.slice(from, to > from ? to : undefined), /docguard score --alcoa/);
  });

  it('complete.md drops --check and names .docguard/specs.json first', () => {
    const text = read(`${EXT}/commands/complete.md`);
    assert.doesNotMatch(text, /specs complete [^\n]*--check/);
    assert.match(text, /`\.docguard\/specs\.json` \(or the legacy\s+`\.docguard-specs\.json`\)/);
  });

  it('fix.md names every document fix --doc accepts', () => {
    for (const file of [`${EXT}/commands/fix.md`, 'commands/docguard.fix.md']) {
      const text = read(file);
      for (const doc of ['architecture', 'data-model', 'security', 'test-spec', 'environment', 'api-reference', 'glossary']) assert.ok(text.includes(doc), `${file}: ${doc}`);
    }
  });

  it('the autofix workflow comment names the version it uses', () => {
    const text = read(`${EXT}/templates/github-workflows/docguard-autofix.yml`);
    const used = text.match(/uses: raccioly\/docguard@(v[\d.]+)/)[1];
    for (const m of text.matchAll(/`@(v\d+\.\d+\.\d+)`/g)) assert.equal(m[1], used);
  });

  it('the MCP bundle manifest states the README validator count', () => {
    const count = read('README.md').match(/Check against canonical docs — (\d+) validators/)[1];
    const manifest = JSON.parse(read('mcpb/manifest.template.json'));
    assert.match(manifest.long_description, new RegExp(`\\b${count} deterministic validators\\b`));
  });

  it('smithery.yaml comments are wrapped like the rest of the file', () => {
    assert.deepEqual(read('smithery.yaml').split('\n').filter(l => l.startsWith('#') && l.length > 80), []);
  });

  it('.agent copies stay byte-identical to their sources', () => {
    for (const name of readdirSync(join(ROOT, '.agent', 'commands'))) assert.equal(read(`.agent/commands/${name}`), read(`commands/${name}`), name);
    for (const name of readdirSync(join(ROOT, '.agent', 'skills'))) assert.equal(read(`.agent/skills/${name}/SKILL.md`), read(`${EXT}/skills/${name}/SKILL.md`), name);
  });
});

describe('FR-011: schemas are published where their URLs point', () => {
  it('every schemas/*.json is byte-identical under docs/schemas/', () => {
    const names = readdirSync(join(ROOT, 'schemas')).filter(n => n.endsWith('.json'));
    assert.ok(names.length > 10);
    for (const name of names) {
      assert.ok(existsSync(join(ROOT, 'docs', 'schemas', name)), `docs/schemas/${name}`);
      assert.equal(read(`docs/schemas/${name}`), read(`schemas/${name}`), name);
    }
    const published = readdirSync(join(ROOT, 'docs', 'schemas')).filter(n => n.endsWith('.json'));
    assert.deepEqual(published.sort(), names.sort(), 'no stale copy');
  });

  it('tools/publish-schemas.mjs --check passes, so the copies cannot drift', () => {
    const result = spawnSync(process.execPath, [join(ROOT, 'tools', 'publish-schemas.mjs'), '--check'], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });

  it('the --check fails on a missing, changed or stale copy', async () => {
    const { schemaDrift } = await import('../tools/publish-schemas.mjs');
    const dir = makeTempDir('dg-125-pub-');
    try {
      mkdirSync(join(dir, 'schemas')); mkdirSync(join(dir, 'docs', 'schemas'), { recursive: true });
      writeFileSync(join(dir, 'schemas', 'a.json'), '{"a":1}\n');
      writeFileSync(join(dir, 'schemas', 'b.json'), '{"b":1}\n');
      writeFileSync(join(dir, 'docs', 'schemas', 'b.json'), '{"b":2}\n');
      writeFileSync(join(dir, 'docs', 'schemas', 'old.json'), '{}\n');
      const drift = schemaDrift(dir);
      assert.deepEqual({ missing: drift.missing, differs: drift.differs, stale: drift.stale }, { missing: ['a.json'], differs: ['b.json'], stale: ['old.json'] });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('every schema URL DocGuard writes names a published file', () => {
    const urls = new Set();
    const files = [...shippedFiles(), ...readdirSync(join(ROOT, 'schemas')).filter(n => n.endsWith('.json')).map(n => `schemas/${n}`)];
    for (const file of files) {
      for (const m of read(file).matchAll(/https:\/\/raccioly\.github\.io\/docguard\/schemas\/([\w.-]+\.json)/g)) urls.add(m[1]);
    }
    assert.ok(urls.size > 5);
    for (const name of urls) assert.ok(existsSync(join(ROOT, 'docs', 'schemas', name)), `docs/schemas/${name}`);
  });
});
