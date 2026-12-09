/**
 * Product-code secrets fail by default (specs/116-product-secrets-fail).
 * Fixtures are real projects from `init`; isolation never relies on "validators": false,
 * which strict does not honor (spec 097).
 *
 * @req docguard.product-secrets-fail#FR-001
 * @req docguard.product-secrets-fail#FR-002
 * @req docguard.product-secrets-fail#FR-003
 * @req docguard.product-secrets-fail#FR-004
 * @req docguard.product-secrets-fail#FR-005
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTempDir } from './helpers/temp-dir.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'cli', 'docguard.mjs');
const { CI: _ci, ...AMBIENT } = process.env;
const ENV = { ...AMBIENT, NO_COLOR: '1', DOCGUARD_NO_UPDATE_HINT: '1' };
const SECRET = 'export const password = "Hx7#kQ2!vLp9zR";\n';

const run = (dir, args) => spawnSync(process.execPath, [CLI, ...args], { cwd: dir, env: ENV, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
function project(t, files) {
  const dir = makeTempDir('dg-116-', t);
  writeFileSync(join(dir, 'package.json'), '{"name":"demo","version":"1.0.0"}\n');
  for (const [rel, body] of Object.entries(files)) { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), body); }
  const r = run(dir, ['init', '--skip-prompts', '--no-spec-kit']);
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return dir;
}
function setConfig(dir, edit) {
  const file = join(dir, '.docguard.json');
  const config = JSON.parse(readFileSync(file, 'utf8'));
  edit(config);
  writeFileSync(file, JSON.stringify(config, null, 2));
}
const guard = dir => { const r = run(dir, ['guard', '--format', 'json']); return { status: r.status, data: JSON.parse(r.stdout) }; };
const secrets = data => data.findings.filter(f => /^SEC00[1-6]$/.test(f.code));

describe('a secret in product code fails under the default settings', () => {
  it('fails (exit 1) with no enforcement key and security not turned on', (t) => {
    const dir = project(t, { 'src/config.js': SECRET });
    setConfig(dir, c => { delete c.enforcement; if (c.validators) delete c.validators.security; });
    const { status, data } = guard(dir);
    assert.equal(status, 1);
    const found = secrets(data);
    assert.ok(found.length > 0);
    for (const f of found) {
      assert.equal(f.effectiveSeverity, 'error');
      assert.equal(f.enforcement.source, 'strict-product-secret');
    }
    assert.ok(data.blockedBy.includes('errors'));
  });

  it('the opt-out makes it a warning, and every run says so', (t) => {
    const dir = project(t, { 'src/config.js': SECRET });
    setConfig(dir, c => { c.enforcement = { mode: 'strict', productSecrets: 'warn' }; if (c.validators) delete c.validators.security; });
    const { status, data } = guard(dir);
    assert.notEqual(status, 1, 'the secret alone no longer fails');
    for (const f of secrets(data)) assert.equal(f.effectiveSeverity, 'warn');
    assert.ok(data.strict.demotedProductSecrets > 0);
    assert.match(run(dir, ['guard']).stdout, /are warnings under strict, because "enforcement" sets "productSecrets": "warn"|is a warning under strict, because "enforcement" sets "productSecrets": "warn"/);
  });

  it('a secret in a test path stays a warning', (t) => {
    const dir = project(t, { 'tests/config.test.js': SECRET });
    setConfig(dir, c => { delete c.enforcement; });
    const found = secrets(guard(dir).data);
    assert.ok(found.length > 0);
    for (const f of found) {
      assert.equal(f.context, 'test-path');
      assert.equal(f.effectiveSeverity, 'warn');
    }
  });

  it('an invalid productSecrets value is refused', (t) => {
    const dir = project(t, { 'src/config.js': SECRET });
    setConfig(dir, c => { c.enforcement = { mode: 'strict', productSecrets: 'ignore' }; });
    const r = run(dir, ['guard']);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr + r.stdout, /enforcement\.productSecrets must be "fail" or "warn"/);
  });
});
