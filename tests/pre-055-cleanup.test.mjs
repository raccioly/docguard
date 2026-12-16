/**
 * Code findings from the pre-0.55.0 review (spec 125, User Story 4).
 * Each test failed on main at 7cf0700.
 */
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { makeTempDir } from './helpers/temp-dir.mjs';
import { fixtureGit } from './helpers/git.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'cli', 'docguard.mjs');
const { CI: _ci, ...AMBIENT } = process.env;
const ENV = { ...AMBIENT, NO_COLOR: '1', DOCGUARD_NO_UPDATE_HINT: '1' };
const run = (args, opts = {}) => {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: ENV, maxBuffer: 64 * 1024 * 1024, ...opts });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, stdout: r.stdout };
};
const read = file => readFileSync(join(ROOT, file), 'utf8');
// `hooks` refuses a global or system core.hooksPath (spec 065), so the hook tests meet an empty global Git
// configuration of their own, like tests/field-report-followups.test.mjs.
const hooksEnv = (t) => {
  const config = join(makeTempDir('dg-055-gitcfg-', t), 'gitconfig');
  writeFileSync(config, '');
  return { ...ENV, GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: '1' };
};

describe('FR-012: the demo grades a score on the scale score uses', () => {
  // @req docguard.audit-code-fixes#FR-012
  it('prints the grade getGrade gives for the fixture score', async () => {
    const { getGrade } = await import('../cli/commands/score.mjs');
    const r = run(['demo']);
    const m = r.out.match(/CDD Maturity Score:\s*(\d+)\/100 \(([A-F][+]?)\)/);
    assert.ok(m, r.out);
    assert.equal(m[2], getGrade(Number(m[1])));
  });
});

describe('FR-013: diagnose names the document a fix --doc command writes', () => {
  // @req docguard.audit-code-fixes#FR-013
  it('reads the document from the finding location or message', async () => {
    const { withDocName } = await import('../cli/commands/diagnose.mjs');
    assert.equal(withDocName('docguard fix --doc', { location: 'docs-canonical/ARCHITECTURE.md:19' }, ''), 'docguard fix --doc architecture');
    assert.equal(withDocName('/docguard.fix --doc', null, 'SECURITY.md: section is a placeholder'), '/docguard.fix --doc security');
    // A document fix --doc does not write: the command still runs.
    assert.equal(withDocName('docguard fix --doc', { location: 'docs-canonical/CI-RECIPES.md' }, ''), 'docguard fix');
    assert.equal(withDocName('docguard init', {}, ''), 'docguard init');
  });
});

describe('FR-014: generate --doc writes only the named document', () => {
  const project = t => {
    const dir = makeTempDir('dg-gen-doc-', t);
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0', dependencies: { express: '4.0.0' } }));
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src', 'index.js'), 'export const a = 1;\n');
    return dir;
  };
  // @req docguard.audit-code-fixes#FR-014
  it('generate --doc security creates SECURITY.md and nothing else', (t) => {
    const dir = project(t);
    const r = run(['generate', '--doc', 'security', '--dir', dir]);
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(readdirSync(join(dir, 'docs-canonical')), ['SECURITY.md']);
    for (const root of ['AGENTS.md', 'CHANGELOG.md', 'DRIFT-LOG.md']) assert.equal(existsSync(join(dir, root)), false, root);
  });
  // @req docguard.audit-code-fixes#FR-014
  it('an unknown document exits 1 and writes nothing; help lists the flag', (t) => {
    const dir = project(t);
    const r = run(['generate', '--doc', 'nonsense', '--dir', dir]);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /Unknown document: nonsense/);
    assert.equal(existsSync(join(dir, 'docs-canonical')), false);
    assert.match(run(['generate', '--help']).out, /--doc <name>/);
  });
  // @req docguard.audit-code-fixes#FR-014
  it('the generate command file numbers its steps in order', () => {
    const steps = [...read('extensions/spec-kit-docguard/commands/generate.md').matchAll(/^(\d+)\. /gm)].map(m => Number(m[1]));
    assert.deepEqual(steps, steps.map((_, i) => i + 1));
  });
});

describe('FR-015: a run that exits 4 says blocked, not PASS', () => {
  // @req docguard.audit-code-fixes#FR-015
  it('guard and ci print BLOCKED beside exit 4, and init does not promise a clean run', (t) => {
    const dir = makeTempDir('dg-exit4-', t);
    fixtureGit(dir, ['init', '-q']);
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0' }));
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src', 'a.js'), 'export const a = 1;\n');
    const init = run(['init', '--baseline', '--yes', '--dir', dir]);
    assert.doesNotMatch(init.out, /run `docguard guard` cleanly today/);
    const guard = run(['guard', '--dir', dir]);
    assert.equal(guard.status, 4, guard.out);
    assert.match(guard.out, /⛔ BLOCKED — \d+\/\d+ passed, but \d+ check\(s\) that apply examined nothing \(exit 4\)/);
    assert.doesNotMatch(guard.out, /✅ PASS|commit with confidence/);
    const ci = run(['ci', '--dir', dir]);
    assert.match(ci.out, /Guard:\s+⛔ BLOCKED/);
    assert.doesNotMatch(ci.out, /Guard:\s+✅ PASS/);
  });
});

describe('FR-016: hook pointers name the current commands and install only the hook', () => {
  // @req docguard.audit-code-fixes#FR-016
  it('no shipped pointer tells a user to run the deprecated hooks or llms command', () => {
    for (const file of ['cli/commands/init.mjs', 'cli/commands/hooks.mjs', 'cli/scanners/agent-readability.mjs']) {
      const text = read(file).replace(/docguard hooks --claude[^\n]*/g, '');
      assert.doesNotMatch(text, /docguard hooks( --type| --remove|\$\{|`|\n)|Run docguard llms/, file);
    }
  });
  // @req docguard.audit-code-fixes#FR-016
  it('the hook-manager lines tolerate warnings, and ci accepts --warnings-exit-zero', () => {
    const hooks = read('cli/commands/hooks.mjs');
    assert.match(hooks, /'pre-commit': 'npx docguard-cli guard --changed-only --warnings-exit-zero'/);
    assert.match(hooks, /'pre-push': 'npx docguard-cli ci --warnings-exit-zero'/);
    assert.match(run(['ci', '--help']).out, /--warnings-exit-zero/);
  });
  // @req docguard.audit-code-fixes#FR-016
  it('hooks --type pre-commit in a bare git repository writes only the hook', (t) => {
    const dir = makeTempDir('dg-hooks-only-', t);
    fixtureGit(dir, ['init', '-q']);
    const r = run(['hooks', '--type', 'pre-commit', '--dir', dir], { env: hooksEnv(t) });
    assert.equal(r.status, 0, r.out);
    assert.ok(existsSync(join(dir, '.git', 'hooks', 'pre-commit')));
    assert.deepEqual(readdirSync(dir).filter(f => f !== '.git'), []);
  });
  // @req docguard.audit-code-fixes#FR-016
  it('init --with hooks in a set-up project asks nothing and writes only the hook', (t) => {
    const dir = makeTempDir('dg-with-hooks-', t);
    fixtureGit(dir, ['init', '-q']);
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify({ projectName: 'fixture' }));
    const r = run(['init', '--with', 'hooks', '--type', 'pre-commit', '--dir', dir], { input: '', env: hooksEnv(t) });
    assert.equal(r.status, 0, r.out);
    assert.doesNotMatch(r.out, /Which canonical docs/);
    assert.deepEqual(readdirSync(dir).filter(f => f !== '.git').sort(), ['.docguard.json']);
    assert.ok(existsSync(join(dir, '.git', 'hooks', 'pre-commit')));
  });
});

describe('FR-017: every schema identifier resolves on the project site', () => {
  // @req docguard.audit-code-fixes#FR-017
  it('each schemas/*.schema.json $id and each configs/*.json $schema is a Pages URL', () => {
    for (const file of readdirSync(join(ROOT, 'schemas')).filter(f => f.endsWith('.schema.json'))) {
      const { $id } = JSON.parse(read(`schemas/${file}`));
      assert.equal($id, `https://raccioly.github.io/docguard/schemas/${file}`, file);
    }
    for (const file of readdirSync(join(ROOT, 'configs')).filter(f => f.endsWith('.json'))) {
      assert.equal(JSON.parse(read(`configs/${file}`)).$schema, 'https://raccioly.github.io/docguard/schemas/docguard-config.schema.json', file);
    }
  });
});

describe('FR-018: every command and alias has its own help page', () => {
  // @req docguard.audit-code-fixes#FR-018
  it('prints a focused page, never the global help, for these commands and aliases', () => {
    const globalHelp = run(['--help']).out;
    const pages = { diagnose: 'diagnose', explain: 'explain', report: 'report', watch: 'watch', demo: 'demo', hooks: 'hooks',
      audit: 'guard', setup: 'init', agents: 'init', badge: 'init', llms: 'init', publish: 'init', impact: 'diff' };
    for (const [command, page] of Object.entries(pages)) {
      const out = run([command, '--help']).out;
      assert.notEqual(out, globalHelp, command);
      assert.match(out, new RegExp(`docguard ${page} — `), command);
      assert.ok(out.split('\n').length < 60, `${command}: ${out.split('\n').length} lines`);
    }
  });
});

describe('FR-020: the Action runs audit as guard and has a ci branch', () => {
  // Run the Action's main step with a stub docguard that records its arguments and exits rc.
  function action(t, { command, rc, failOnWarning = 'false', threshold = '0' }) {
    const text = read('action.yml');
    const start = text.indexOf('      run: |\n', text.indexOf('INPUT_COMMAND: ${{ inputs.command }}')) + '      run: |\n'.length;
    const end = text.indexOf('\n    - name:', start);
    const script = text.slice(start, end).split('\n').map(l => l.replace(/^ {8}/, '')).join('\n');
    const dir = makeTempDir('dg-action-', t);
    writeFileSync(join(dir, 'docguard'), `#!/bin/sh\necho "$*" > "${join(dir, 'args.txt')}"\nexit ${rc}\n`, { mode: 0o755 });
    const r = spawnSync('bash', ['-c', script], { cwd: dir, encoding: 'utf8', env: { ...AMBIENT, PATH: `${dir}:${process.env.PATH}`, INPUT_COMMAND: command, INPUT_FORMAT: 'text',
      INPUT_FAIL_ON_WARNING: failOnWarning, INPUT_FAIL_ON_INCONCLUSIVE: 'false', INPUT_SCORE_THRESHOLD: threshold, GITHUB_OUTPUT: join(dir, 'out.txt') } });
    return { status: r.status, out: r.stdout, args: existsSync(join(dir, 'args.txt')) ? readFileSync(join(dir, 'args.txt'), 'utf8').trim() : '' };
  }
  const unixOnly = { skip: process.platform === 'win32' ? 'bash' : false };
  // @req docguard.audit-code-fixes#FR-020
  it('audit takes the guard branch: exit 2 passes, 4 fails with a message', unixOnly, (t) => {
    assert.equal(action(t, { command: 'audit', rc: 2 }).status, 0);
    assert.match(action(t, { command: 'audit', rc: 2 }).args, /^guard/);
    const four = action(t, { command: 'audit', rc: 4 });
    assert.equal(four.status, 1);
    assert.match(four.out, /exited 4/);
    assert.equal(action(t, { command: 'audit', rc: 2, failOnWarning: 'true' }).status, 1);
  });
  // @req docguard.audit-code-fixes#FR-020
  it('ci passes the threshold and fail-on-warning, and exit 2 passes', unixOnly, (t) => {
    const ci = action(t, { command: 'ci', rc: 2, threshold: '70', failOnWarning: 'true' });
    assert.match(ci.args, /^ci .*--threshold 70 --fail-on-warning/);
    assert.equal(action(t, { command: 'ci', rc: 2 }).status, 0);
    assert.equal(action(t, { command: 'ci', rc: 1 }).status, 1);
    assert.equal(action(t, { command: 'ci', rc: 0 }).status, 0);
  });
});

describe('FR-019: invalid input is refused, not run silently', () => {
  // @req docguard.audit-code-fixes#FR-019
  it('an unknown flag, an unknown --format and a missing --dir exit 1 with a message', () => {
    const typo = run(['guard', '--fail-on-warnng']);
    assert.equal(typo.status, 1);
    assert.match(typo.out, /unknown option --fail-on-warnng for `docguard guard`/);
    const xml = run(['guard', '--format', 'xml']);
    assert.equal(xml.status, 1);
    assert.match(xml.out, /`docguard guard` has no --format xml; use text, json, sarif, junit/);
    const missing = run(['guard', '--dir', join(ROOT, 'no-such-directory')]);
    assert.equal(missing.status, 1);
    assert.match(missing.out, /directory not found: /);
    const json = run(['guard', '--format', 'json', '--dir', join(ROOT, 'no-such-directory')]);
    assert.equal(JSON.parse(json.stdout).exitCode, 1);
  });
});

describe('FR-021: shipped text is American English and points at what ships', () => {
  // @req docguard.audit-code-fixes#FR-021
  it('the complete command says check off, and DDF001 links the published languages page', async () => {
    assert.doesNotMatch(read('extensions/spec-kit-docguard/commands/complete.md'), /\bTick\b|\bthe tick\b/);
    const { CODES } = await import('../cli/findings.mjs');
    assert.doesNotMatch(CODES.DDF001.help, /docs\/reference\/languages\.md/);
    assert.match(CODES.DDF001.help, /https:\/\/raccioly\.github\.io\/docguard\/reference\/languages\.html/);
  });
});

describe('FR-022: a message that names a state file names both locations', () => {
  const PAIRS = Object.entries({
    '.docguard.baseline.json': '.docguard/baseline.json', '.docguard-specs.json': '.docguard/specs.json',
    '.docguard-doc-lock.json': '.docguard/doc-lock.json', '.docguard-doc-reviews.json': '.docguard/doc-reviews.json',
    '.docguard-anchor-lock.jsonl': '.docguard/anchor-lock.jsonl', '.docguard-evidence.json': '.docguard/evidence.json',
    '.docguard-archive.json': '.docguard/archive.json',
  });
  // @req docguard.audit-code-fixes#FR-022
  it('explain, finding help, the MCP tool list, verify, report, ignore and the AGENTS.md template', () => {
    const files = ['cli/commands/explain.mjs', 'cli/findings.mjs', 'cli/commands/mcp.mjs', 'cli/commands/verify.mjs', 'cli/commands/report.mjs',
      'cli/commands/ignore.mjs', 'cli/validators/evidence.mjs', 'templates/AGENTS.md.template'];
    const misses = [];
    for (const file of files) {
      read(file).split('\n').forEach((line, i) => {
        if (/^\s*(\/\/|\*)/.test(line)) return;
        for (const [legacy, canonical] of PAIRS) if (line.includes(legacy) && !line.includes(canonical)) misses.push(`${file}:${i + 1} ${legacy}`);
      });
    }
    assert.deepEqual(misses, []);
  });  // @req docguard.audit-code-fixes#FR-022
  it('the template line "If `.docguard/evidence.json` (or ...) exists" is a condition, not a pointer PSR002 checks', async () => {
    const { extractInstructionPointers } = await import('../cli/scanners/instruction-audit.mjs');
    const line = read('templates/AGENTS.md.template').split('\n').find(l => l.includes('.docguard/evidence.json'));
    assert.ok(line);
    assert.deepEqual(extractInstructionPointers(line), []);
    // A code span followed by a capital still starts a new sentence, so a later plain pointer is still checked.
    assert.deepEqual(extractInstructionPointers('Run `a/x.sh` Read `b/y.md` if present.').map(p => p.path), ['a/x.sh']);
  });
});

describe('FR-023: the pre-commit framework comments say what each hook does', () => {
  // @req docguard.audit-code-fixes#FR-023
  it('says that --changed-only never evaluates the exit 4 rule and that the installed hook tolerates exit 2 itself', () => {
    const text = read('.pre-commit-hooks.yaml');
    assert.match(text, /`--changed-only` reads a subset of the validators, so it\n# never evaluates that rule/);
    assert.match(text, /runs\n# plain `docguard guard` and lets exit 2 through itself/);
    assert.doesNotMatch(text, /like the hooks `docguard init --with hooks` writes/);
  });
});

describe('FR-024: shipped command files and prompts match the code', () => {
  // @req docguard.audit-code-fixes#FR-024
  it('fix.md names all three fixKind values, sync.md says what --since does, the template points at the JSON that carries ai_instruction', async () => {
    const fixMd = read('extensions/spec-kit-docguard/commands/fix.md');
    for (const kind of ['mechanical', 'agent', 'review']) assert.match(fixMd, new RegExp(`fixKind: ${kind}`));
    assert.match(read('cli/commands/diagnose.mjs'), /fixKind: isEscalation\(i\) \? 'review' : i\.mechanical \? 'mechanical' : 'agent'/);
    assert.match(read('extensions/spec-kit-docguard/commands/sync.md'), /--since <ref>` — refresh only the sections whose source files changed/);
    assert.doesNotMatch(read('packaging/submissions.md'), /`docguard mcp --help` and `docs\/reference\/mcp\.md` list all of them/);
    const template = read('templates/AGENTS.md.template');
    assert.match(template, /Run `docguard fix --format json` to find remaining issues/);
  });
  // @req docguard.audit-code-fixes#FR-024
  it('fix --format prompt never prints a stray ". ."', (t) => {
    const dir = makeTempDir('dg-fix-prompt-', t);
    mkdirSync(join(dir, 'docs-canonical'));
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify({ projectName: 'fixture' }));
    // The scaffold `init` writes: a partial document whose quality signals list is empty, which is what printed
    // "Improve docs-canonical/DATA-MODEL.md. ." on main.
    writeFileSync(join(dir, 'docs-canonical', 'DATA-MODEL.md'), read('templates/DATA-MODEL.md.template'));
    writeFileSync(join(dir, 'docs-canonical', 'SECURITY.md'), '# Security\n\n<!-- TODO: fill -->\n\n## Authentication\n\n[TODO]\n');
    const out = run(['fix', '--format', 'prompt', '--dir', dir]).out;
    assert.match(out, /Improve docs-canonical\/DATA-MODEL\.md\./);
    assert.doesNotMatch(out, /\. \.(\s|$)/);
  });
  // @req docguard.audit-code-fixes#FR-024
  it('guard does not report a validators:false entry the project never wrote', (t) => {
    const dir = makeTempDir('dg-not-honored-', t);
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify({ projectName: 'fixture', validators: { changelog: false } }));
    const out = run(['guard', '--dir', dir]).out;
    assert.match(out, /Not honored under strict \(these validators run\): "validators": false for changelog\n/);
  });
});

describe('FR-025: init --with agents --sync and --check replace the deprecated agents command', () => {
  // @req docguard.audit-code-fixes#FR-025
  it('sync writes the agent files, check passes, and an edit to AGENTS.md makes check exit 2', (t) => {
    const dir = makeTempDir('dg-agents-sync-', t);
    fixtureGit(dir, ['init', '-q']);
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify({ projectName: 'fixture' }));
    writeFileSync(join(dir, 'AGENTS.md'), '# Agents\n\nRun the tests.\n');
    const sync = run(['init', '--with', 'agents', '--sync', '--dir', dir]);
    assert.equal(sync.status, 0, sync.out);
    assert.ok(existsSync(join(dir, 'CLAUDE.md')));
    assert.match(readFileSync(join(dir, 'CLAUDE.md'), 'utf8'), /regenerate with: docguard init --with agents --sync/);
    assert.match(sync.out, /docguard init --with agents --check/);
    assert.equal(run(['init', '--with', 'agents', '--check', '--dir', dir]).status, 0);
    writeFileSync(join(dir, 'AGENTS.md'), '# Agents\n\nRun the tests.\n\nNew rule.\n');
    const stale = run(['init', '--with', 'agents', '--check', '--dir', dir]);
    assert.equal(stale.status, 2);
    assert.match(stale.out, /Fix: docguard init --with agents --sync/);
    assert.doesNotMatch(stale.out, /docguard agents --/);
  });
});

describe('FR-027: llms.txt never describes a document by repeating its name', () => {
  // @req docguard.audit-code-fixes#FR-027
  it('a known doc gets its curated line, an unknown one its first prose sentence, one with no prose no description', async (t) => {
    const { generateLlmsTxt, generateLlmsFullTxt } = await import('../cli/commands/llms.mjs');
    const dir = makeTempDir('dg-llms-desc-', t);
    mkdirSync(join(dir, 'docs-canonical'));
    writeFileSync(join(dir, 'docs-canonical', 'CI-RECIPES.md'), '# CI Recipes\n\n## Recipe 1\n\nRun it.\n');
    writeFileSync(join(dir, 'docs-canonical', 'BILLING.md'), '# Billing\n\n<!-- docguard:status active -->\n\nInvoices are issued on the first day of each month. Late fees follow.\n');
    writeFileSync(join(dir, 'docs-canonical', 'NOTES.md'), '# Notes\n\n| a | b |\n|---|---|\n');
    const index = generateLlmsTxt(dir, { projectName: 'fixture' });
    assert.match(index, /- \[CI-RECIPES\]\(docs-canonical\/CI-RECIPES\.md\): How to run DocGuard in CI/);
    assert.match(index, /- \[BILLING\]\(docs-canonical\/BILLING\.md\): Invoices are issued on the first day of each month\.\n/);
    assert.match(index, /- \[NOTES\]\(docs-canonical\/NOTES\.md\)\n/);
    assert.doesNotMatch(index, /\b[A-Z-]+ documentation\b/);
    assert.match(generateLlmsFullTxt(dir, { projectName: 'fixture' }), /## docs-canonical\/BILLING\.md\n> Invoices are issued/);
    assert.doesNotMatch(read('llms.txt'), /: [A-Z-]+ documentation$/m);
  });
});
