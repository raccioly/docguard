/**
 * Declarations from C and C++ (specs/118-native-declarations): REF003 reports a
 * documented symbol that no C or C++ file declares or uses, through the opt-in
 * tree-sitter tier; the `native-initializer` evidence adapter reads a constant's
 * initializer; guard's `unanalyzed` list follows the tier. The tests that parse
 * need the vetted artifacts, which the anchor-oracle CI job installs.
 *
 * @req docguard.native-declarations#FR-001
 * @req docguard.native-declarations#FR-002
 * @req docguard.native-declarations#FR-003
 * @req docguard.native-declarations#FR-004
 * @req docguard.native-declarations#FR-006
 * @req docguard.native-declarations#FR-007
 * @req docguard.native-trial-fixes#FR-001
 */
import { makeTempDir } from './helpers/temp-dir.mjs';
import { describe, it, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { validateReferenceExistence } from '../cli/validators/reference-existence.mjs';
import { computeUnanalyzed } from '../cli/commands/guard.mjs';
import { evaluateEvidence } from '../cli/evidence/evaluate.mjs';
import { EVIDENCE_SCHEMA_URL, validateEvidenceManifest } from '../cli/evidence/manifest.mjs';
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
const git = (dir, ...args) => fixtureGit(dir, ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args]);

/** A committed project. A file whose content is null is skipped. */
export function project(files) {
  const dir = makeTempDir('dg-native-');
  dirs.push(dir);
  for (const [rel, text] of Object.entries(files)) {
    if (text === null) continue;
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  git(dir, 'init', '-q');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'init');
  return dir;
}

// The reporter's reproduction in issue 740 (invented code).
const GAIN_CPP = 'struct Param { const char* id; float min; float max; float def; };\n'
  + 'static const Param kGain = { "gain_db", -24.0f, 24.0f, 0.0f };\n'
  + 'float applyGain(float sample, float linear) { return sample * linear; }\n';
const WRONG = '# Architecture\n\nThe plug-in has one parameter, `gain_db`, ranging from -12 dB to +12 dB, default 3 dB. `applyLimiter()` caps the output.\n';
const RIGHT = '# Architecture\n\nThe plug-in has one parameter, `gain_db`, ranging from -24 dB to +24 dB, default 0 dB. `applyGain()` scales each sample, and `kGain` holds the parameter.\n';

const ref003 = result => result.findings.filter(f => f.code === 'REF003').map(f => f.symbol || f.message.match(/`([^`]+)`/)?.[1]);

describe('REF003 with the tier on (FR-001 to FR-003)', { skip: SKIP }, () => {
  it('reports the reporter\'s applyLimiter() and passes the controls', () => {
    const wrong = validateReferenceExistence(project({ 'src/GainParams.cpp': GAIN_CPP, 'docs-canonical/ARCHITECTURE.md': WRONG }), TIER);
    assert.deepEqual(ref003(wrong), ['applyLimiter']);
    const [finding] = wrong.findings.filter(f => f.code === 'REF003');
    assert.equal(finding.severity, 'warn');
    assert.equal(finding.disposition, 'escalate');
    assert.equal(finding.location, 'docs-canonical/ARCHITECTURE.md:3');
    const right = validateReferenceExistence(project({ 'src/GainParams.cpp': GAIN_CPP, 'docs-canonical/ARCHITECTURE.md': RIGHT }), TIER);
    assert.deepEqual(ref003(right), []);
  });

  it('a name only in a C++ comment does not exist; a library call the code makes does', () => {
    const dir = project({
      'src/GainParams.cpp': `${GAIN_CPP}// TODO applyLimiter()\nvoid run() { juce::dsp::processBlock(); }\n`,
      'docs-canonical/ARCHITECTURE.md': '# A\n\n`applyLimiter()` caps it. `processBlock()` runs it. `juce::dsp::makeGain()` is external.\n',
    });
    assert.deepEqual(ref003(validateReferenceExistence(dir, TIER)), ['applyLimiter']);
  });

  it('a name used in another language, or in an .mm file, exists; .mm is never parsed as C++', () => {
    const dir = project({
      'src/GainParams.cpp': GAIN_CPP,
      'src/Panel.mm': '// applyLimiter is wired in the panel\n@implementation Panel\n@end\n',
      'web/app.js': 'export function fetchPresetList() { return []; }\n',
      'docs-canonical/ARCHITECTURE.md': '# A\n\n`applyLimiter()` and `fetchPresetList()` and `missingThing()`.\n',
    });
    assert.deepEqual(ref003(validateReferenceExistence(dir, TIER)), ['missingThing']);
  });

  it('reads canonical documents only, and only the call, qualified and k-constant forms', () => {
    const dir = project({
      'src/GainParams.cpp': GAIN_CPP,
      'AGENTS.md': '# Agents\n\n`applyLimiter()` is named here.\n',
      'docs-canonical/ARCHITECTURE.md': '# A\n\n`MAX_LIMIT`, `limit_db`, `applyLimit`, `Param::outputTrim()` and `kOutputTrim`.\n',
    });
    assert.deepEqual(ref003(validateReferenceExistence(dir, TIER)).sort(), ['kOutputTrim', 'outputTrim']);
  });

  it('a header that does not parse as C or C++ counts as plain words, and the check is partial', () => {
    const dir = project({
      'src/GainParams.cpp': GAIN_CPP,
      'src/PanelView.h': '@interface PanelView : NSView\n- (void)applyLimiter;\n@end\n',
      'docs-canonical/ARCHITECTURE.md': '# A\n\n`applyLimiter()` and `missingThing()`.\n',
    });
    const result = validateReferenceExistence(dir, TIER);
    assert.deepEqual(ref003(result), ['missingThing']);
    assert.equal(result.applicability?.status, 'partial');
    assert.match(result.applicability.reason, /1 C or C\+\+ file/);
  });
});

// specs/123-native-trial-fixes: the reporter's trial (invented code). A one-word member of a declared type is checked.
const PREPARED_CPP = 'struct Prepared {\n  void RewindAll();\n};\nvoid Prepared::RewindAll() {}\n';

describe('REF003 one-word members of declared types (docguard.native-trial-fixes#FR-001)', { skip: SKIP }, () => {
  it('REF003 reports Prepared::Rewind() and passes the controls', () => {
    const dir = project({
      'src/Prepared.cpp': `${PREPARED_CPP}#include <utility>\nvoid go() { Prepared p; p.RewindAll(); }\n`,
      'docs-canonical/ARCHITECTURE.md': '# A\n\n`Prepared::Rewind()` is gone. `Prepared::RewindAll()` stays. `std::move()` is external. `free()` is a bare call.\n',
    });
    assert.deepEqual(ref003(validateReferenceExistence(dir, TIER)), ['Rewind']);
  });

  it('a one-word member the type declares is not reported', () => {
    const dir = project({
      'src/Prepared.cpp': 'struct Prepared {\n  void Rewind();\n};\nvoid Prepared::Rewind() {}\n',
      'docs-canonical/ARCHITECTURE.md': '# A\n\n`Prepared::Rewind()` rewinds.\n',
    });
    assert.deepEqual(ref003(validateReferenceExistence(dir, TIER)), []);
  });
});

describe('REF003 with the tier off (decision 3)', () => {
  it('reports nothing, and unanalyzed keeps C++ under declarations with the setting that turns it on', () => {
    const dir = project({ 'src/GainParams.cpp': GAIN_CPP, 'docs-canonical/ARCHITECTURE.md': WRONG });
    assert.deepEqual(ref003(validateReferenceExistence(dir, {})), []);
    const cpp = computeUnanalyzed(dir, {}).find(u => u.language === 'cpp');
    assert.ok(cpp?.missing.includes('declarations'));
    assert.match(cpp.enable || '', /anchors\.treeSitter\.artifacts/);
  });

  it('with the tier on, C++ leaves unanalyzed declarations (FR-006)', { skip: SKIP }, () => {
    const dir = project({ 'src/GainParams.cpp': GAIN_CPP, 'src/App.swift': 'let x = 1\n' });
    const items = computeUnanalyzed(dir, TIER);
    assert.equal(items.find(u => u.language === 'cpp'), undefined);
    assert.ok(items.find(u => u.language === 'swift')?.missing.includes('declarations'));
  });
});

const declaration = (id, statement, field, valueType = 'number') => ({
  id, applicability: { mode: 'always' },
  target: { document: 'docs-canonical/ARCHITECTURE.md', heading: 'Architecture', statement },
  source: { adapter: 'native-initializer', path: 'src/GainParams.cpp', symbol: 'kGain', ...(field === null ? {} : { field }) },
  predicate: { kind: 'equals', valueType },
});
const evidenceManifest = declarations => JSON.stringify({ $schema: EVIDENCE_SCHEMA_URL, schemaVersion: 1, declarations }, null, 2);
const GAIN_DECLS = [
  declaration('gain.id', 'one parameter, `{{value}}`', 0, 'string'),
  declaration('gain.min', 'ranging from {{value}} dB', 1),
  declaration('gain.default', 'default {{value}} dB', 3),
];

describe('the native-initializer evidence adapter (FR-004)', () => {
  it('the manifest accepts it with equals and a non-negative field, and rejects other shapes', () => {
    assert.deepEqual(validateEvidenceManifest(JSON.parse(evidenceManifest(GAIN_DECLS))), []);
    const bad = [
      { ...GAIN_DECLS[1], source: { ...GAIN_DECLS[1].source, field: -1 } },
      { ...GAIN_DECLS[1], id: 'gain.py', source: { ...GAIN_DECLS[1].source, path: 'src/gain.py' } },
      { ...GAIN_DECLS[1], id: 'gain.count', predicate: { kind: 'count-equals' } },
      { ...GAIN_DECLS[1], id: 'gain.sym', source: { ...GAIN_DECLS[1].source, symbol: 'k Gain' } },
    ];
    for (const decl of bad) assert.notDeepEqual(validateEvidenceManifest(JSON.parse(evidenceManifest([decl]))), [], decl.id);
  });

  it('is inconclusive, never verified, with the tier off', () => {
    const dir = project({ 'src/GainParams.cpp': GAIN_CPP, 'docs-canonical/ARCHITECTURE.md': RIGHT, '.docguard-evidence.json': evidenceManifest(GAIN_DECLS) });
    const states = evaluateEvidence(dir, {}).results.map(r => [r.declarationId, r.state, r.reasonCode]);
    assert.equal(states.length, 3);
    for (const [, state, reason] of states) {
      assert.equal(state, 'inconclusive');
      assert.equal(reason, 'native-reader-not-configured');
    }
  });

  it('verifies the controls and contradicts 3 dB and -12 dB, with the tier on', { skip: SKIP }, () => {
    const right = project({ 'src/GainParams.cpp': GAIN_CPP, 'docs-canonical/ARCHITECTURE.md': RIGHT, '.docguard-evidence.json': evidenceManifest(GAIN_DECLS) });
    assert.deepEqual(evaluateEvidence(right, TIER).results.map(r => [r.declarationId, r.state]),
      [['gain.id', 'verified-within-scope'], ['gain.min', 'verified-within-scope'], ['gain.default', 'verified-within-scope']]);
    const wrong = project({ 'src/GainParams.cpp': GAIN_CPP, 'docs-canonical/ARCHITECTURE.md': WRONG, '.docguard-evidence.json': evidenceManifest(GAIN_DECLS) });
    assert.deepEqual(evaluateEvidence(wrong, TIER).results.map(r => [r.declarationId, r.state]),
      [['gain.id', 'verified-within-scope'], ['gain.min', 'contradicted'], ['gain.default', 'contradicted']]);
  });

  it('reads a scalar constant, hex and suffixed numbers, and calls a non-literal inconclusive', { skip: SKIP }, () => {
    const dir = project({
      'src/limits.hpp': 'namespace audio {\nconstexpr int kMaxVoices = 0x10;\nconstexpr float kCeiling = 24.f;\nconst float kTrim = computeTrim();\n}\n',
      'docs-canonical/ARCHITECTURE.md': '# Architecture\n\nUp to 16 voices. The ceiling is 24 dB. The trim is 2 dB.\n',
      '.docguard-evidence.json': evidenceManifest([
        { ...declaration('voices', 'Up to {{value}} voices', null), source: { adapter: 'native-initializer', path: 'src/limits.hpp', symbol: 'kMaxVoices' } },
        { ...declaration('ceiling', 'ceiling is {{value}} dB', null), source: { adapter: 'native-initializer', path: 'src/limits.hpp', symbol: 'kCeiling' } },
        { ...declaration('trim', 'trim is {{value}} dB', null), source: { adapter: 'native-initializer', path: 'src/limits.hpp', symbol: 'kTrim' } },
      ]),
    });
    assert.deepEqual(evaluateEvidence(dir, TIER).results.map(r => [r.declarationId, r.state, r.reasonCode]).map(([id, state, reason]) => (state === 'inconclusive' ? [id, state, reason] : [id, state])),
      [['voices', 'verified-within-scope'], ['ceiling', 'verified-within-scope'], ['trim', 'inconclusive', 'non-literal-initializer']]);
  });
});

/** Wilson 95% lower bound. */
function wilsonLower(k, n) {
  if (n === 0) return 0;
  const z = 1.96, p = k / n;
  return (p + z * z / (2 * n) - z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n)) / (1 + z * z / n);
}

describe('REF003 precision on the labeled corpus (FR-007)', { skip: SKIP }, () => {
  const corpus = JSON.parse(readFileSync(resolve('tests/fixtures/native-declarations/corpus.json'), 'utf8'));

  it('the recorded precision is what the check does on the labeled cases', () => {
    // A label is a person's judgment: is this documented symbol really missing from the code? The check's
    // answer is compared with it, so a false positive or a miss is counted, never fixed in the label.
    let truePositives = 0, falsePositives = 0, falseNegatives = 0;
    const perCase = {};
    for (const c of corpus.cases) {
      const got = ref003(validateReferenceExistence(project(c.files), TIER)).sort();
      const fp = got.filter(sym => !c.defects.includes(sym));
      const fn = c.defects.filter(sym => !got.includes(sym));
      truePositives += got.length - fp.length;
      falsePositives += fp.length;
      falseNegatives += fn.length;
      if (fp.length || fn.length) perCase[c.id] = { falsePositives: fp, misses: fn };
    }
    const findings = truePositives + falsePositives;
    assert.ok(findings >= 30, `at least 30 labeled REF003 findings (got ${findings})`);
    assert.ok(corpus.cases.filter(c => c.defects.length === 0).length >= 10, 'at least 10 clean controls');
    assert.deepEqual({ ...corpus.measured, errors: corpus.errors }, {
      findings, truePositives, falsePositives, falseNegatives,
      precision: Number((truePositives / findings).toFixed(3)),
      wilsonLower95: Number(wilsonLower(truePositives, findings).toFixed(3)),
      errors: perCase,
    });
  });
});
