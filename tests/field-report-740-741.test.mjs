/**
 * Field report fixes for issues 740 and 741 (specs/117-field-report-740-741).
 * Every fixture is a real repository and every command is the real CLI.
 *
 * @req docguard.field-report-740-741#FR-001
 * @req docguard.field-report-740-741#FR-002
 * @req docguard.field-report-740-741#FR-003
 * @req docguard.field-report-740-741#FR-004
 * @req docguard.field-report-740-741#FR-005
 * @req docguard.field-report-740-741#FR-006
 * @req docguard.field-report-740-741#FR-007
 * @req docguard.field-report-740-741#FR-008
 * @req docguard.field-report-740-741#FR-009
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureGit } from './helpers/git.mjs';
import { makeTempDir } from './helpers/temp-dir.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'cli', 'docguard.mjs');
const { CI: _ci, ...AMBIENT } = process.env;
const ENV = { ...AMBIENT, NO_COLOR: '1', DOCGUARD_NO_UPDATE_HINT: '1' };
const run = (dir, args) => spawnSync(process.execPath, [CLI, ...args, '--dir', dir], { encoding: 'utf8', env: ENV, maxBuffer: 64 * 1024 * 1024 });
const put = (dir, path, content) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), content); };

/** A project made by `init`, with `files` added and committed. */
function project(t, files) {
  const dir = makeTempDir('dg-117-', t);
  fixtureGit(dir, ['init', '-q', '-b', 'main']);
  fixtureGit(dir, ['config', 'user.email', 't@example.com']);
  fixtureGit(dir, ['config', 'user.name', 'Test']);
  put(dir, 'package.json', '{"name":"demo","version":"1.0.0","scripts":{"test":"node --test"}}\n');
  const init = spawnSync(process.execPath, [CLI, 'init', '--skip-prompts', '--no-spec-kit'], { cwd: dir, encoding: 'utf8', env: ENV });
  assert.equal(init.status, 0, init.stderr || init.stdout);
  for (const [path, content] of Object.entries(files)) if (content !== null) put(dir, path, content);
  fixtureGit(dir, ['add', '-A']);
  fixtureGit(dir, ['commit', '-qm', 'fixture']);
  return dir;
}
const guard = dir => JSON.parse(run(dir, ['guard', '--format', 'json']).stdout);
const codes = (data, code) => data.findings.filter(f => f.code === code);

describe('PSR002 reports only missing paths (issue 741, item 1)', () => {
  it('keeps a backup suffix, skips A/B shorthand, resolves a sub-folder tail, and still reports the control', (t) => {
    const dir = project(t, {
      'scripts/tool_before_fix.py.bak': 'x = 1\n',
      'scripts/dry_run.py': 'x = 1\n',
      'DESIGN.md': '# Design\n',
      'plugin/App/Resources/bridge.py': 'x = 1\n',
      'CLAUDE.md': '# Rules\n- Backup of the old tool: scripts/tool_before_fix.py.bak.\n- Later: refresh DESIGN.md/dry_run.py.\n- The launcher is `Resources/bridge.py` inside the plug-in bundle.\n- Control case, really missing: `scripts/gone.py`.\n- A missing backup: scripts/old.py.bak.\n',
    });
    const found = codes(guard(dir), 'PSR002').map(f => f.message.replace(/^CLAUDE\.md:\d+ points at /, '').replace(/, which does not exist$/, ''));
    assert.deepEqual(found.sort(), ['scripts/gone.py', 'scripts/old.py.bak']);
  });
});

describe('SEC001: a demo value in a demo place is a review signal (issue 741, item 2)', () => {
  it('warns for a demo value in demo/seed.mjs; fails for the same value in product code, or a real-looking value in a seed', (t) => {
    const dir = project(t, {
      'demo/seed.mjs': "export const PASSWORD = 'demo-studio';\n",
      'src/auth.js': "export const PASSWORD = 'demo-studio';\n",
      'scripts/seed.mjs': "export const PASSWORD = 'Hx7#kQ2!vLp9zR';\n",
    });
    const sec = codes(guard(dir), 'SEC001');
    const at = file => sec.find(f => String(f.location).startsWith(file));
    assert.equal(at('demo/seed.mjs')?.effectiveSeverity, 'warn');
    assert.equal(at('demo/seed.mjs')?.context, 'demo');
    assert.equal(at('src/auth.js')?.effectiveSeverity, 'error', 'a demo word alone in product code still fails');
    assert.equal(at('scripts/seed.mjs')?.effectiveSeverity, 'error', 'a real-looking value in a seed still fails');
  });
});

describe('MET003: history is not a current claim (issue 741, item 3)', () => {
  const tests = Array.from({ length: 40 }, (_, i) => `test('t${i}', () => {});`).join('\n');
  it('skips a dated or handoff section and its subsections; checks the next heading at the same level', (t) => {
    const history = project(t, {
      'test/a.test.mjs': `import test from 'node:test';\n${tests}\n`,
      'CLAUDE.md': '# Notes\n\n## Handoff (2026-12-01)\n\n- 34 tests passed.\n\n### Details\n\n- 33 tests passed.\n',
    });
    assert.equal(codes(guard(history), 'MET003').length, 0);
    const current = project(t, {
      'test/a.test.mjs': `import test from 'node:test';\n${tests}\n`,
      'CLAUDE.md': '# Notes\n\n## Handoff (2026-12-01)\n\n- 34 tests passed.\n\n## Status\n\n- 34 tests passed.\n',
    });
    assert.equal(codes(guard(current), 'MET003').length, 1);
  });
});

describe('no file type is skipped silently (issue 740, the .mm bug)', () => {
  it('reads @implements in .mm and .m like .cpp and .swift', (t) => {
    const dir = project(t, {
      'docs-canonical/REQUIREMENTS.md': '# Requirements\n\n- **FR-001**: one.\n- **FR-002**: two.\n- **FR-003**: three.\n- **FR-004**: four.\n',
      'src/PanelView.mm': '// @implements docs-canonical/REQUIREMENTS.md#FR-002\nstatic void drawPanel(void) { }\n',
      'src/Legacy.m': '// @implements docs-canonical/REQUIREMENTS.md#FR-003\nstatic void legacy(void) { }\n',
      'src/Gain.cpp': '// @implements docs-canonical/REQUIREMENTS.md#FR-001\nfloat applyGain(float s) { return s; }\n',
      'src/App.swift': '// @implements docs-canonical/REQUIREMENTS.md#FR-004\nfunc start() { }\n',
    });
    const out = run(dir, ['anchors', '--format', 'json']).stdout;
    for (const file of ['src/PanelView.mm', 'src/Legacy.m', 'src/Gain.cpp', 'src/App.swift']) assert.match(out, new RegExp(file.replace(/\./g, '\\.')), file);
  });

  it('reports a tag in a language the anchor scanner cannot read (ANC012)', (t) => {
    const dir = project(t, {
      'docs-canonical/REQUIREMENTS.md': '# Requirements\n\n- **FR-001**: one.\n',
      'src/Main.scala': '// @implements docs-canonical/REQUIREMENTS.md#FR-001\nobject Main\n',
      '.docguard.json': null,
    });
    const cfg = JSON.parse(readFileSync(join(dir, '.docguard.json'), 'utf8'));
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify({ ...cfg, anchors: { enabled: true } }));
    assert.match(run(dir, ['anchors']).stdout, /ANC012|Scala/, 'docguard anchors says it');
    const found = codes(guard(dir), 'ANC012');
    assert.equal(found.length, 1);
    assert.match(found[0].message, /Scala/);
  });

  it('reads env vars in C++ and Swift', (t) => {
    const dir = project(t, {
      '.env.example': 'API_URL=\nPLUGIN_HOME=\n',
      'src/Config.cpp': '#include <cstdlib>\nconst char* url = std::getenv("API_URL");\n',
      'src/Paths.swift': 'let home = ProcessInfo.processInfo.environment["PLUGIN_HOME"]\n',
    });
    const out = run(dir, ['diff', '--format', 'json']).stdout;
    assert.doesNotMatch(out, /API_URL[^\n]*not found in code|PLUGIN_HOME[^\n]*not found in code/);
    assert.doesNotMatch(out, /Not read for env vars:[^\n]*(C\+\+|Swift)/);
  });
});

describe('guard names what it did not verify (issue 740, item 4)', () => {
  it('lists C++ and Swift as languages whose documented symbols and values are not verified', (t) => {
    const dir = project(t, {
      'src/Gain.cpp': 'float applyGain(float s) { return s; }\n',
      'src/App.swift': 'func start() { }\n',
    });
    const data = guard(dir);
    const undeclared = (data.unanalyzed || []).filter(u => u.missing.includes('declarations')).map(u => u.name);
    assert.ok(undeclared.includes('C++') && undeclared.includes('Swift'), JSON.stringify(data.unanalyzed));
    assert.match(run(dir, ['guard']).stdout, /Documented symbols and values in [^\n]*C\+\+[^\n]* are not verified/);
    const js = project(t, { 'src/index.js': 'export const a = 1;\n' });
    assert.deepEqual((guard(js).unanalyzed || []).filter(u => u.missing.includes('declarations')), []);
  });
});
