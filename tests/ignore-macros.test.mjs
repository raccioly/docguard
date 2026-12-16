/**
 * Macros the C and C++ reader ignores (specs/124-ignore-macros): the names in
 * `anchors.treeSitter.ignoreMacros` are replaced with spaces in C and C++
 * source before the tree-sitter tier parses it, so SDK macros such as
 * `AAX_CALLBACK` no longer stop a file from parsing. The tests that parse need
 * the vetted artifacts, which the anchor-oracle CI job installs.
 *
 * @req docguard.ignore-macros#FR-001
 * @req docguard.ignore-macros#FR-002
 * @req docguard.ignore-macros#FR-003
 * @req docguard.ignore-macros#FR-004
 */
import { makeTempDir } from './helpers/temp-dir.mjs';
import { describe, it, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { ConfigError, loadConfig } from '../cli/config.mjs';
import { blankMacros, ignoreMacrosProblem } from '../cli/scanners/ts-macros.mjs';
import { prepareNativeReader, readNativeNames } from '../cli/scanners/native-names.mjs';
import { treeSitterManifest } from '../cli/scanners/ts-anchors.mjs';
import { computeLinks } from '../cli/scanners/anchors.mjs';
import { validateReferenceExistence } from '../cli/validators/reference-existence.mjs';
import { evaluateEvidence } from '../cli/evidence/evaluate.mjs';
import { EVIDENCE_SCHEMA_URL } from '../cli/evidence/manifest.mjs';
import { fixtureGit } from './helpers/git.mjs';

const CLI = resolve('cli/docguard.mjs');
const ORACLE = resolve('tools/anchor-oracle/node_modules');
const REAL = existsSync(join(ORACLE, 'web-tree-sitter/web-tree-sitter.js'));
const SKIP = !REAL && 'the anchor-oracle CI job installs the vetted artifacts; locally run `npm ci --ignore-scripts --prefix tools/anchor-oracle`';
const manifest = treeSitterManifest();
const artifact = lang => join(ORACLE, manifest.grammars[lang].package, manifest.grammars[lang].file);
const ARTIFACTS = Object.freeze({
  runtime: join(ORACLE, 'web-tree-sitter/web-tree-sitter.js'),
  runtimeWasm: join(ORACLE, 'web-tree-sitter/web-tree-sitter.wasm'),
  grammars: { c: artifact('c'), cpp: artifact('cpp'), go: artifact('go') },
});
const MACROS = ['AAX_CALLBACK', 'AAX_OVERRIDE'];
const tier = ignoreMacros => ({ anchors: { treeSitter: { artifacts: ARTIFACTS, ...(ignoreMacros ? { ignoreMacros } : {}) } } });

const dirs = [];
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const git = (dir, ...args) => fixtureGit(dir, ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args]);

/** A committed project. */
function project(files) {
  const dir = makeTempDir('dg-macros-');
  dirs.push(dir);
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  git(dir, 'init', '-q');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'init');
  return dir;
}

// The reporter's three snippets from issue 740 (invented code). Each fails to parse on its own.
const SNIPPETS = {
  'src/Create.h': 'class Gain {\n  static Gain* AAX_CALLBACK Create();\n};\n',
  'src/Destroy.h': 'class Gain {\n  ~Gain() AAX_OVERRIDE;\n};\n',
  'src/Create.cpp': 'Gain* AAX_CALLBACK Gain::Create() { return new Gain(); }\n',
};

describe('blankMacros (FR-002)', () => {
  const SOURCE = [
    '#define AAX_CALLBACK __stdcall',
    '#ifdef AAX_OVERRIDE',
    '#endif',
    '// AAX_CALLBACK in a comment',
    '/* AAX_OVERRIDE in a block */',
    'const char* s = "AAX_CALLBACK";',
    'auto r = R"x(AAX_OVERRIDE)x";',
    'typedef int AAX_CALLBACK_TYPE;',
    'static Gain* AAX_CALLBACK Create(); ~Gain() AAX_OVERRIDE; int ünïcode = 1;',
    '',
  ].join('\n');

  it('replaces each listed identifier with spaces and keeps every other character at its offset', () => {
    const out = blankMacros(SOURCE, 'cpp', new Set(MACROS));
    assert.equal(out.length, SOURCE.length);
    const changed = [];
    for (let i = 0; i < SOURCE.length; i++) {
      if (out[i] === SOURCE[i]) continue;
      assert.equal(out[i], ' ', `offset ${i}`);
      changed.push(i);
    }
    // Only the two tokens on the declaration line changed, and nothing else.
    const line = SOURCE.indexOf('static Gain*');
    const a = SOURCE.indexOf('AAX_CALLBACK', line);
    const b = SOURCE.indexOf('AAX_OVERRIDE', line);
    const expected = [...Array(12).keys()].map(k => a + k).concat([...Array(12).keys()].map(k => b + k));
    assert.deepEqual(changed, expected);
    assert.equal(Buffer.byteLength(out), Buffer.byteLength(SOURCE));
    assert.deepEqual([...out.matchAll(/\n/g)].map(m => m.index), [...SOURCE.matchAll(/\n/g)].map(m => m.index));
  });

  it('reads C the same way, and never changes another language or an empty list', () => {
    const c = 'int AAX_CALLBACK run(void);\n';
    assert.equal(blankMacros(c, 'c', new Set(MACROS)), 'int              run(void);\n');
    const go = 'package p\n\nfunc AAX_CALLBACK() {}\n';
    assert.equal(blankMacros(go, 'go', new Set(MACROS)), go);
    assert.equal(blankMacros(SNIPPETS['src/Create.h'], 'cpp', new Set()), SNIPPETS['src/Create.h']);
  });
});

describe('the configuration key (FR-001)', () => {
  const configDir = value => project({ '.docguard.json': JSON.stringify({ anchors: { treeSitter: { ignoreMacros: value } } }) });
  const BAD = {
    'not an array': 'AAX_CALLBACK',
    'a number in the list': ['AAX_CALLBACK', 7],
    'an empty name': [''],
    'a name that is not an identifier': ['AAX-CALLBACK'],
    'a name that starts with a digit': ['1AAX'],
    'a name longer than 128 characters': ['A'.repeat(129)],
    'more than 1,000 names': Array.from({ length: 1001 }, (_, i) => `M${i}`),
  };

  it('accepts a list of identifiers, with or without artifacts, and the problem check agrees', () => {
    assert.equal(ignoreMacrosProblem(MACROS), null);
    assert.equal(ignoreMacrosProblem([]), null);
    const config = loadConfig(configDir([...MACROS, 'AAX_CALLBACK']), { throwOnError: true });
    assert.deepEqual(config.anchors.treeSitter.ignoreMacros, [...MACROS, 'AAX_CALLBACK']);
  });

  for (const [label, value] of Object.entries(BAD)) {
    it(`rejects ${label}: ConfigError and exit code 1, naming the key`, () => {
      assert.match(ignoreMacrosProblem(value) || '', /anchors\.treeSitter\.ignoreMacros/);
      const dir = configDir(value);
      assert.throws(() => loadConfig(dir, { throwOnError: true }), err => err instanceof ConfigError && /anchors\.treeSitter\.ignoreMacros/.test(err.message));
      const run = spawnSync(process.execPath, [CLI, 'guard', '--dir', dir], { encoding: 'utf8', env: { ...process.env, DOCGUARD_NO_UPDATE_HINT: '1' } });
      assert.equal(run.status, 1, run.stderr);
      assert.match(run.stderr, /anchors\.treeSitter\.ignoreMacros/);
      assert.doesNotMatch(run.stderr, /\n\s+at /, 'no stack trace');
    });
  }

  it('exits like every other configuration error (exit code 1, never 2, which guard uses for warnings)', () => {
    const dir = project({ '.docguard.json': JSON.stringify({ findingSeverity: { NOPE1: 'high' } }) });
    const run = spawnSync(process.execPath, [CLI, 'guard', '--dir', dir], { encoding: 'utf8', env: { ...process.env, DOCGUARD_NO_UPDATE_HINT: '1' } });
    assert.equal(run.status, 1, run.stderr);
  });
});

describe('with the tier on (FR-002, FR-003)', { skip: SKIP }, () => {
  const read = (dir, ignoreMacros) => {
    const prepared = prepareNativeReader(dir, tier(ignoreMacros));
    assert.equal(prepared.ok, true, prepared.reason);
    return readNativeNames(prepared, Object.entries(SNIPPETS).map(([rel, content]) => ({ rel, content })));
  };

  it('the three reporter snippets parse with the key and do not without it', () => {
    const dir = project(SNIPPETS);
    const off = read(dir);
    assert.deepEqual(off.unread.sort(), Object.keys(SNIPPETS).sort());
    const on = read(dir, MACROS);
    assert.deepEqual(on.unread, []);
    for (const rel of Object.keys(SNIPPETS)) {
      assert.ok(on.parsed.get(rel).used.has('Gain'), rel);
      assert.ok(!on.parsed.get(rel).used.has('AAX_CALLBACK'), rel);
    }
  });

  // A removed function survives only in a comment of a file that uses the macros.
  const PLUGIN = {
    'src/Gain.h': 'class Gain {\n public:\n  static Gain* AAX_CALLBACK Create();\n  ~Gain() AAX_OVERRIDE;\n  // applyLimiter() was removed\n};\n',
    'docs-canonical/ARCHITECTURE.md': '# Architecture\n\n`Gain::Create()` builds the effect and `applyLimiter()` caps the output.\n',
  };
  const ref003 = result => result.findings.filter(f => f.code === 'REF003').map(f => f.message.match(/`([^`]+)`/)?.[1]);

  it('REF003: a name left only in a comment is reported with the key; without it the file is plain words and the check is partial', () => {
    const dir = project(PLUGIN);
    const off = validateReferenceExistence(dir, tier());
    assert.deepEqual(ref003(off), []);
    assert.equal(off.applicability?.status, 'partial');
    const on = validateReferenceExistence(dir, tier(MACROS));
    assert.deepEqual(ref003(on), ['applyLimiter']);
    assert.notEqual(on.applicability?.status, 'partial');
  });

  it('the partial note still names a file that fails for another reason', () => {
    const dir = project({ ...PLUGIN, 'src/Other.h': 'class Other {\n  static Other* PLUGIN_EXPORT Make();\n};\n' });
    const on = validateReferenceExistence(dir, tier(MACROS));
    assert.deepEqual(ref003(on), ['applyLimiter']);
    assert.equal(on.applicability?.status, 'partial');
    assert.match(on.applicability.reason, /1 C or C\+\+ file/);
  });

  it('the native-initializer adapter reads a constant in a file that uses the macros', () => {
    const cpp = 'struct Param { const char* id; float min; float max; float def; };\n'
      + 'static const Param kGain = { "gain_db", -24.0f, 24.0f, 0.0f };\n'
      + 'class Gain {\n  static Gain* AAX_CALLBACK Create();\n};\n';
    const decl = {
      id: 'gain.default', applicability: { mode: 'always' },
      target: { document: 'docs-canonical/ARCHITECTURE.md', heading: 'Architecture', statement: 'default {{value}} dB' },
      source: { adapter: 'native-initializer', path: 'src/GainParams.cpp', symbol: 'kGain', field: 3 },
      predicate: { kind: 'equals', valueType: 'number' },
    };
    const dir = project({
      'src/GainParams.cpp': cpp,
      'docs-canonical/ARCHITECTURE.md': '# Architecture\n\nThe gain is default 0 dB.\n',
      '.docguard-evidence.json': JSON.stringify({ $schema: EVIDENCE_SCHEMA_URL, schemaVersion: 1, declarations: [decl] }),
    });
    const [off] = evaluateEvidence(dir, tier()).results;
    assert.equal(off.state, 'inconclusive');
    const [on] = evaluateEvidence(dir, tier(MACROS)).results;
    assert.equal(on.state, 'verified-within-scope');
  });

  const ANCHORED = {
    'specs/001-gain/spec.md': '# Gain\n\n**Spec ID**: `acme.gain`\n\n- **FR-001**: Create the effect.\n- **FR-002**: Serve.\n',
    'src/Gain.cpp': '#include "Gain.h"\n\n// @implements acme.gain#FR-001\nGain* AAX_CALLBACK Gain::Create() {\n  return new Gain();\n}\n',
    'src/serve.go': 'package svc\n\n// @implements acme.gain#FR-002\nfunc Serve(AAX_CALLBACK int) int {\n\treturn AAX_CALLBACK + 1\n}\n',
  };
  const link = (result, file) => result.links.find(l => l.file === file);

  it('anchors: the C++ function is read by tree-sitter at the same lines, and the Go function is unchanged', () => {
    const dir = project(ANCHORED);
    const off = computeLinks(dir, tier(), { noCache: true });
    const on = computeLinks(dir, tier(MACROS), { noCache: true });
    assert.doesNotMatch(link(off, 'src/Gain.cpp').tier, /^treesitter@/);
    const cpp = link(on, 'src/Gain.cpp');
    assert.match(cpp.tier, /^treesitter@/);
    assert.deepEqual([cpp.startLine, cpp.endLine], [4, 6]);
    // Same tier label for every language: the list is not part of it.
    assert.equal(cpp.tier, link(off, 'src/serve.go').tier);
    assert.deepEqual(link(on, 'src/serve.go'), link(off, 'src/serve.go'));
  });

  it('anchors: the list is part of the cache identity, so turning it on parses again (FR-004)', () => {
    const dir = project(ANCHORED);
    const env = { ...process.env };
    assert.doesNotMatch(link(computeLinks(dir, tier(), { env }), 'src/Gain.cpp').tier, /^treesitter@/);
    assert.match(link(computeLinks(dir, tier(MACROS), { env }), 'src/Gain.cpp').tier, /^treesitter@/);
    assert.doesNotMatch(link(computeLinks(dir, tier(), { env }), 'src/Gain.cpp').tier, /^treesitter@/);
  });
});

describe('FR-005: the key is documented', () => {
  // @req docguard.ignore-macros#FR-005
  it('docs/configuration.md lists the key, and the languages reference says only the C and C++ grammars read it', async () => {
    const { readFileSync } = await import('node:fs');
    const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
    const config = readFileSync(join(root, 'docs', 'configuration.md'), 'utf8');
    assert.match(config, /^\| `anchors\.treeSitter\.ignoreMacros` \| unset \| C and C\+\+ macro names/m);
    assert.match(readFileSync(join(root, 'docs', 'reference', 'languages.md'), 'utf8'), /`anchors\.treeSitter\.ignoreMacros`/);
    assert.match(readFileSync(join(root, 'CHANGELOG.md'), 'utf8'), /docguard\.ignore-macros/);
  });
});
