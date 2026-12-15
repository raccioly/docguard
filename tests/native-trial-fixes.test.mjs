/**
 * Native trial fixes (specs/123-native-trial-fixes): the reporter's trial of
 * spec 118 on issue 740. REF003 checks a one-word member of a declared type,
 * and the environment checks skip operating-system variables on the code side
 * as they already do on the documentation side. The REF003 tests that parse
 * need the vetted artifacts, which the anchor-oracle CI job installs;
 * `nativeRefs()` is tested without a parser.
 *
 * @req docguard.native-trial-fixes#FR-001
 * @req docguard.native-trial-fixes#FR-002
 */
import { makeTempDir } from './helpers/temp-dir.mjs';
import { describe, it, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { nativeRefs, validateReferenceExistence } from '../cli/validators/reference-existence.mjs';
import { validateEnvironment } from '../cli/validators/environment.mjs';
import { diffEnvVars } from '../cli/commands/diff.mjs';
import { isSystemEnvVar } from '../cli/shared-source.mjs';
import { treeSitterManifest } from '../cli/scanners/ts-anchors.mjs';
import { fixtureGit } from './helpers/git.mjs';

const ORACLE = resolve('tools/anchor-oracle/node_modules');
const REAL = existsSync(join(ORACLE, 'web-tree-sitter/web-tree-sitter.js'));
const SKIP = !REAL && 'the anchor-oracle CI job installs the vetted artifacts; locally run `npm ci --ignore-scripts --prefix tools/anchor-oracle`';
const manifest = treeSitterManifest();
const artifact = lang => join(ORACLE, manifest.grammars[lang].package, manifest.grammars[lang].file);
const TIER = Object.freeze({
  anchors: { treeSitter: { artifacts: {
    runtime: join(ORACLE, 'web-tree-sitter/web-tree-sitter.js'),
    runtimeWasm: join(ORACLE, 'web-tree-sitter/web-tree-sitter.wasm'),
    grammars: { c: artifact('c'), cpp: artifact('cpp') },
  } } },
});

const dirs = [];
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

/** A committed project (fixture git, `init -b main`). */
function project(files) {
  const dir = makeTempDir('dg-123-');
  dirs.push(dir);
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  fixtureGit(dir, ['init', '-q', '-b', 'main']);
  fixtureGit(dir, ['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'add', '-A']);
  fixtureGit(dir, ['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-q', '-m', 'init']);
  return dir;
}

const ref003 = result => result.findings.filter(f => f.code === 'REF003').map(f => f.message.match(/`([^`]+)`/)?.[1]);

// The reporter's shape (invented code): a declared type with a compound method.
const PREPARED_CPP = 'struct Prepared {\n  void RewindAll();\n};\nvoid Prepared::RewindAll() {}\n';

describe('FR-001: a one-word member of a declared type is checked', () => {
  it('nativeRefs keeps a one-word qualified member and still drops a one-word bare call', () => {
    const names = nativeRefs('`Prepared::Rewind()` and `Prepared::RewindAll()` and `free()` and `::reset()` and `kGain`\n')
      .map(r => `${r.scope || ''}::${r.name}`);
    assert.deepEqual(names, ['Prepared::Rewind', 'Prepared::RewindAll', '::kGain']);
  });

  it('REF003 reports Prepared::Rewind() and passes the controls', { skip: SKIP }, () => {
    const dir = project({
      'src/Prepared.cpp': `${PREPARED_CPP}#include <utility>\nvoid go() { Prepared p; p.RewindAll(); }\n`,
      'docs-canonical/ARCHITECTURE.md': '# A\n\n`Prepared::Rewind()` is gone. `Prepared::RewindAll()` stays. `std::move()` is external. `free()` is a bare call.\n',
    });
    assert.deepEqual(ref003(validateReferenceExistence(dir, TIER)), ['Rewind']);
  });

  it('a one-word member the type declares is not reported', { skip: SKIP }, () => {
    const dir = project({
      'src/Prepared.cpp': 'struct Prepared {\n  void Rewind();\n};\nvoid Prepared::Rewind() {}\n',
      'docs-canonical/ARCHITECTURE.md': '# A\n\n`Prepared::Rewind()` rewinds.\n',
    });
    assert.deepEqual(ref003(validateReferenceExistence(dir, TIER)), []);
  });
});

const ENV_DOC = '# Environment\n\n## Setup Steps\n\nRun it.\n\n## Environment Variables\n\nNone yet.\n';
const env003 = dir => validateEnvironment(dir, {}).findings?.filter(f => f.code === 'ENV003').map(f => f.message) || [];

describe('FR-002: operating-system variables are not undocumented configuration', () => {
  it('the shared list holds the system variables and not app configuration', () => {
    for (const name of ['HOME', 'PATH', 'TMPDIR', 'USER', 'LANG']) assert.ok(isSystemEnvVar(name), name);
    for (const name of ['NODE_ENV', 'API_URL', 'CI', 'PLUGIN_HOME']) assert.ok(!isSystemEnvVar(name), name);
  });

  it('ENV003 names the app variable and not HOME in C++', () => {
    const dir = project({
      'docs-canonical/ENVIRONMENT.md': ENV_DOC,
      'src/Config.cpp': '#include <cstdlib>\nconst char* home = std::getenv("HOME");\nconst char* url = std::getenv("API_URL");\n',
    });
    const [message, ...rest] = env003(dir);
    assert.equal(rest.length, 0);
    assert.match(message, /API_URL/);
    assert.doesNotMatch(message, /HOME/);
  });

  it('JavaScript and Python system reads are skipped; NODE_ENV is still reported', () => {
    const dir = project({
      'docs-canonical/ENVIRONMENT.md': ENV_DOC,
      'src/app.js': 'const p = process.env.PATH;\nconst mode = process.env.NODE_ENV;\n',
      'tools/run.py': 'import os\ntmp = os.getenv("TMPDIR")\n',
    });
    const [message] = env003(dir);
    assert.match(message, /^1 env var\(s\)[^\n]*NODE_ENV/);
    assert.doesNotMatch(message, /PATH|TMPDIR/);
  });

  it('a project whose only env reads are system variables has nothing for ENV003 to assess', () => {
    const dir = project({
      'docs-canonical/ENVIRONMENT.md': ENV_DOC,
      'src/Paths.cpp': '#include <cstdlib>\nconst char* home = std::getenv("HOME");\n',
    });
    assert.deepEqual(env003(dir), []);
  });

  it('docguard diff does not list HOME as in code but not in the docs', () => {
    const dir = project({
      'docs-canonical/ENVIRONMENT.md': ENV_DOC.replace('None yet.', '| `API_URL` | the API |'),
      'src/Config.cpp': '#include <cstdlib>\nconst char* home = std::getenv("HOME");\nconst char* url = std::getenv("API_URL");\nconst char* k = std::getenv("API_KEY");\n',
    });
    const result = diffEnvVars(dir, {});
    assert.deepEqual(result.onlyInCode, ['API_KEY']);
    assert.deepEqual(result.matched, ['API_URL']);
  });
});
