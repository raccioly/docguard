/**
 * End-to-end behavioral tests for Spec 127: Code Comment Integrity.
 */

import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { makeTempDir } from './helpers/temp-dir.mjs';
import { fixtureGit } from './helpers/git.mjs';
import { runGuardInternal } from '../cli/commands/guard.mjs';
import { loadConfig } from '../cli/config.mjs';
import { validateResultContract } from '../cli/validator-coverage.mjs';
import { PRECISION_EVIDENCE } from '../cli/precision-evidence-data.mjs';
import { ablateSourceComments, applyCommentAblationToTree } from '../benchmarks/agent-context/comment-ablation.mjs';
import { V4_MANIFEST_DIGEST, loadManifest } from '../benchmarks/agent-context/run.mjs';
import { validateCodeComments } from '../cli/validators/code-comments.mjs';
import {
  scanJsTsCodeComments,
  scanPythonCodeCommentsBatch,
} from '../cli/scanners/code-comments.mjs';
import { pythonCommand } from '../cli/scanners/py-ast.mjs';

const CLI_ENTRY = resolve('cli/docguard.mjs');
const ENV = { ...process.env, DOCGUARD_NO_UPDATE_HINT: '1' };

function writeFiles(dir, files) {
  for (const [rel, body] of Object.entries(files)) {
    const abs = join(dir, rel);
    mkdirSync(join(abs, '..'), { recursive: true });
    writeFileSync(abs, body);
  }
}

function minimalConfig(extra = {}) {
  return {
    projectName: 'cmt-demo',
    version: '0.6',
    profile: 'starter',
    enforcement: 'standard',
    requiredFiles: { canonical: [], agentFile: [] },
    validators: {
      structure: false,
      docSections: false,
      docsSync: false,
      drift: false,
      changelog: false,
      testSpec: false,
      environment: false,
      security: false,
      architecture: false,
      freshness: false,
      traceability: false,
      docsDiff: false,
      apiSurface: false,
      metadataSync: false,
      docsCoverage: false,
      docQuality: false,
      todoTracking: false,
      schemaSync: false,
      specKit: false,
      documentLifecycle: false,
      specRegistry: false,
      docDependency: false,
      requirementAnchors: false,
      pathScopedRules: false,
      docOwnership: false,
      evidence: false,
      crossReference: false,
      generatedStaleness: false,
      surfaceSync: false,
      suppressions: false,
      diffSuspicion: false,
      referenceExistence: false,
      apiDocSmells: false,
      decisionRecords: false,
      aidlc: false,
      glossary: false,
      canonicalSync: false,
      metricsConsistency: false,
      codeComments: true,
    },
    ...extra,
  };
}

describe('Spec 127: Code Comment Integrity (docguard.code-comment-integrity)', () => {
  // @req docguard.code-comment-integrity#FR-001
  // @req docguard.code-comment-integrity#FR-006
  // @req docguard.code-comment-integrity#SC-001
  it('FR-001 & FR-006: registers codeComments as default-on and enforces config contract', (t) => {
    const dir = makeTempDir('dg-cmt-reg-', t);
    writeFiles(dir, {
      'package.json': JSON.stringify({ name: 'cmt-demo', version: '1.0.0' }),
      'src/app.mjs': 'export function add(a, b) { return a + b; }\n',
      '.docguard.json': JSON.stringify(minimalConfig()),
    });
    const config = loadConfig(dir, { throwOnError: true });
    assert.equal(config.validators.codeComments, true);
    assert.equal(config.codeComments.mode, 'verified');

    const data = runGuardInternal(dir, config);
    const res = data.validators.find(v => v.key === 'codeComments');
    assert.ok(res, 'codeComments validator must run in guard');
    assert.deepEqual(validateResultContract(res), []);
    assert.equal(res.verdict, 'pass');
    assert.equal(res.performed, 1);

    // Invalid codeComments.mode throws ConfigError under throwOnError
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify({ projectName: 'cmt-demo', codeComments: { mode: 'bogus' } }));
    assert.throws(() => loadConfig(dir, { throwOnError: true }), /codeComments\.mode/);
  });

  // @req docguard.code-comment-integrity#FR-002
  it('FR-002: CMT001 catches stale JS/TS @param and Python docstring parameters while accepting destructured opts', (t) => {
    const staleJs = [
      '/**',
      ' * Calculate total.',
      ' * @param {number} price',
      ' * @param {number} legacyTaxRate',
      ' */',
      'export function total(price, discount = 0) {',
      '  return price - discount;',
      '}',
    ].join('\n');
    const jsRes = scanJsTsCodeComments(staleJs, 'src/billing.mjs');
    assert.equal(jsRes.cmt001.length, 1);
    assert.equal(jsRes.cmt001[0].code, 'CMT001');
    assert.equal(jsRes.cmt001[0].param, 'legacyTaxRate');

    // Valid destructured options pattern (`@param opts` + `@param opts.flag`) must NOT false-positive
    const validOptsJs = [
      '/**',
      ' * Scan routes.',
      ' * @param {object} opts',
      ' * @param {boolean} [opts.strict=false]',
      ' * @param {string} opts.missingProp',
      ' */',
      'export function scan({ strict = false } = {}) {',
      '  return strict;',
      '}',
    ].join('\n');
    const optsRes = scanJsTsCodeComments(validOptsJs, 'src/routes.mjs');
    assert.equal(optsRes.cmt001.length, 1, 'valid opts + opts.strict pass; removed opts.missingProp fails');
    assert.equal(optsRes.cmt001[0].param, 'opts.missingProp');

    if (pythonCommand()) {
      const pySrc = [
        'def compute(amount, currency="USD"):',
        '    """Compute amount.',
        '',
        '    Args:',
        '        amount: Numeric total.',
        '        obsolete_flag: Removed option.',
        '    """',
        '    return f"{amount} {currency}"',
        '',
        'def flexible(self, **kwargs):',
        '    """Accepts kwargs.',
        '    :param dynamic_key: Passed through kwargs.',
        '    """',
        '    return kwargs',
      ].join('\n');
      const pyBatch = scanPythonCodeCommentsBatch([{ relPath: 'app/calc.py', content: pySrc }]);
      assert.equal(pyBatch.available, true);
      const pyRes = pyBatch.results.get('app/calc.py');
      assert.equal(pyRes.cmt001.length, 1);
      assert.equal(pyRes.cmt001[0].param, 'obsolete_flag');
    }
  });

  // @req docguard.code-comment-integrity#FR-003
  it('FR-003: CMT002 catches AST-verified commented-out code and ignores JSDoc @example and prose', () => {
    const jsWithDeadCode = [
      '// Old implementation left behind:',
      '// const subtotal = items.reduce((sum, x) => sum + x.price, 0);',
      '// if (subtotal > 100) {',
      '//   return subtotal * 0.9;',
      '// }',
      '// return subtotal;',
      'export function total(items) { return items.length; }',
      '',
      '/**',
      ' * Example usage:',
      ' * @example',
      ' * const subtotal = 10;',
      ' * return subtotal * 2;',
      ' */',
      'export function helper() { return 1; }',
      '',
      '// This explains why we keep a deterministic cache.',
      '// It avoids repeated disk traversal across runs.',
      '// Each module shares one immutable snapshot.',
      'export const cacheVersion = 1;',
    ].join('\n');
    const res = scanJsTsCodeComments(jsWithDeadCode, 'src/dead.mjs');
    assert.equal(res.cmt002.length, 1);
    assert.equal(res.cmt002[0].code, 'CMT002');
    assert.equal(res.cmt002[0].line, 2);

    if (pythonCommand()) {
      const pyDead = [
        '# total = 0',
        '# for item in items:',
        '#     total += item',
        '# return total',
        'def count(items):',
        '    return len(items)',
        '',
        '# Keep the fallback simple for now.',
        '# It matches the existing CLI contract.',
        '# See canonical docs for details.',
        'VALUE = 42',
      ].join('\n');
      const pyBatch = scanPythonCodeCommentsBatch([{ relPath: 'app/dead.py', content: pyDead }]);
      const pyRes = pyBatch.results.get('app/dead.py');
      assert.equal(pyRes.cmt002.length, 1);
      assert.equal(pyRes.cmt002[0].code, 'CMT002');
    }
  });

  // @req docguard.code-comment-integrity#FR-004
  it('FR-004: CMT003 flags untouched leading prose comments when function body changes heavily in git diff', (t) => {
    const dir = makeTempDir('dg-cmt-diff-', t);
    writeFiles(dir, {
      'package.json': JSON.stringify({ name: 'cmt-diff', version: '1.0.0' }),
      '.docguard.json': JSON.stringify(minimalConfig()),
      'src/service.mjs': [
        '// Calculates standard billing using flat fees.',
        '// Applies regional tax tier A before rounding.',
        '// Never modifies invoice metadata in place.',
        '// Returns an integer cents total.',
        'export function bill(amount) {',
        '  const fee = 100;',
        '  const tax = amount * 0.05;',
        '  const total = Math.round(amount + fee + tax);',
        '  return total;',
        '}',
        '',
        '// @implements docguard.code-comment-integrity#FR-004',
        '// Structured pointer comments are exempt from prose drift.',
        '// Even across multiple lines.',
        '// Kept clean.',
        'export function tracked(x) {',
        '  const a = x + 1;',
        '  const b = a * 2;',
        '  const c = b - 3;',
        '  return c;',
        '}',
      ].join('\n'),
    });
    fixtureGit(dir, ['init', '-q', '-b', 'main']);
    fixtureGit(dir, ['config', 'user.email', 'test@example.com']);
    fixtureGit(dir, ['config', 'user.name', 'Tester']);
    fixtureGit(dir, ['add', '-A']);
    fixtureGit(dir, ['commit', '-qm', 'initial']);

    // Modify both functions heavily in working tree without touching leading comments
    writeFileSync(join(dir, 'src/service.mjs'), [
      '// Calculates standard billing using flat fees.',
      '// Applies regional tax tier A before rounding.',
      '// Never modifies invoice metadata in place.',
      '// Returns an integer cents total.',
      'export function bill(amount) {',
      '  const base = amount * 1.2;',
      '  const surcharge = 250;',
      '  const discount = base > 5000 ? 500 : 0;',
      '  return Math.floor(base + surcharge - discount);',
      '}',
      '',
      '// @implements docguard.code-comment-integrity#FR-004',
      '// Structured pointer comments are exempt from prose drift.',
      '// Even across multiple lines.',
      '// Kept clean.',
      'export function tracked(x) {',
      '  const a = x + 10;',
      '  const b = a * 5;',
      '  const c = b + 99;',
      '  return c;',
      '}',
    ].join('\n'));

    const data1 = runGuardInternal(dir, loadConfig(dir, { throwOnError: true }));
    const r1 = data1.validators.find(v => v.key === 'codeComments');
    const cmt003 = r1.findings.filter(f => f.code === 'CMT003');
    assert.equal(cmt003.length, 1, 'only bill() with untouched narrative prose should trigger CMT003');
    assert.equal(cmt003[0].disposition, 'escalate');
    assert.match(cmt003[0].message, /bill\(\)/);

    // Updating the comment clears CMT003
    writeFileSync(join(dir, 'src/service.mjs'), readFileSync(join(dir, 'src/service.mjs'), 'utf8').replace(
      '// Calculates standard billing using flat fees.',
      '// Calculates tiered billing with surcharge and discount.',
    ));
    const data2 = runGuardInternal(dir, loadConfig(dir, { throwOnError: true }));
    const r2 = data2.validators.find(v => v.key === 'codeComments');
    assert.equal(r2.findings.filter(f => f.code === 'CMT003').length, 0);
  });

  // @req docguard.code-comment-integrity#FR-005
  it('FR-005: CMT004 flags narrative prose only in pointers-only mode while preserving pointers, pragmas, and exported docstrings', (t) => {
    const dir = makeTempDir('dg-cmt-ponly-', t);
    writeFiles(dir, {
      'package.json': JSON.stringify({ name: 'ponly', version: '1.0.0' }),
      'src/core.mjs': [
        '// SPDX-License-Identifier: MIT',
        '// Copyright 2026 Example Corp',
        '// Licensed under MIT',
        '',
        '/**',
        ' * Exported API docstring kept when allowExportedDocstrings=true.',
        ' * Returns double the input.',
        ' * @param {number} n',
        ' */',
        'export function doubled(n) {',
        '  // @implements docguard.code-comment-integrity#FR-005',
        '  // Structured pointer block stays allowed.',
        '  // Even when spanning three lines.',
        '  return n * 2;',
        '}',
        '',
        'function internalHelper() {',
        '  // This internal narrative explains step by step what the loop does.',
        '  // It was generated by an assistant to summarize trivial logic.',
        '  // It should live in canonical docs instead of inline code.',
        '  return 1;',
        '}',
      ].join('\n'),
    });

    // Default verified mode: zero CMT004
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify(minimalConfig()));
    const verifiedData = runGuardInternal(dir, loadConfig(dir, { throwOnError: true }));
    assert.equal(verifiedData.validators.find(v => v.key === 'codeComments').findings.filter(f => f.code === 'CMT004').length, 0);

    // Pointers-only with allowExportedDocstrings: true -> flags internal prose only
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify(minimalConfig({ codeComments: { mode: 'pointers-only' } })));
    const pOnlyData = runGuardInternal(dir, loadConfig(dir, { throwOnError: true }));
    const cmt004 = pOnlyData.validators.find(v => v.key === 'codeComments').findings.filter(f => f.code === 'CMT004');
    assert.equal(cmt004.length, 1);
    assert.match(cmt004[0].location, /src\/core\.mjs:18/);

    // With allowExportedDocstrings: false -> exported JSDoc is also flagged
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify(minimalConfig({
      codeComments: { mode: 'pointers-only', allowExportedDocstrings: false },
    })));
    const strictData = runGuardInternal(dir, loadConfig(dir, { throwOnError: true }));
    const strictCmt004 = strictData.validators.find(v => v.key === 'codeComments').findings.filter(f => f.code === 'CMT004');
    assert.equal(strictCmt004.length, 2);
  });

  // @req docguard.code-comment-integrity#FR-007
  it('FR-007: init --pointers-only writes codeComments.mode and generated AGENTS.md includes minimal-comments rule', (t) => {
    const dir = makeTempDir('dg-cmt-init-', t);
    writeFiles(dir, {
      'package.json': JSON.stringify({ name: 'init-ponly', version: '1.0.0' }),
      'src/index.js': 'export const ok = true;\n',
    });
    const res = spawnSync(process.execPath, [CLI_ENTRY, 'init', '--yes', '--skeleton', '--pointers-only', '--no-spec-kit', '--dir', dir], {
      encoding: 'utf8',
      env: ENV,
    });
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const cfg = JSON.parse(readFileSync(join(dir, '.docguard.json'), 'utf8'));
    assert.equal(cfg.codeComments?.mode, 'pointers-only');
    const agents = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
    assert.match(agents, /@implements <spec>#<REQ>/);
    assert.match(agents, /commented-out code/);
  });

  // @req docguard.code-comment-integrity#FR-008
  // @req docguard.code-comment-integrity#SC-003
  it('FR-008: measures CMT001 and CMT002 in PRECISION_EVIDENCE and dogfoods cleanly on this repo', () => {
    assert.equal(PRECISION_EVIDENCE.byCode.CMT001?.status, 'measured');
    assert.equal(PRECISION_EVIDENCE.byCode.CMT001?.precisionDenominator, 1);
    assert.equal(PRECISION_EVIDENCE.byCode.CMT002?.status, 'measured');
    assert.equal(PRECISION_EVIDENCE.byCode.CMT002?.precisionDenominator, 1);
    const res = validateCodeComments(resolve('.'), loadConfig(resolve('.'), { throwOnError: true }));
    assert.equal(res.findings.length, 0, `expected 0 findings dogfooding repo, got: ${JSON.stringify(res.findings)}`);
  });

  // @req docguard.code-comment-integrity#FR-009
  // @req docguard.code-comment-integrity#SC-001
  it('FR-009: comment-ablation harness transforms JS/Python fixtures cleanly while keeping frozen manifests intact', (t) => {
    const jsSample = [
      '/**',
      ' * Calculates a discounted quote.',
      ' * Applies regional surcharge rules.',
      ' * @param {number} subtotal',
      ' */',
      'export function quote(subtotal) {',
      '  // @implements acme.billing#FR-001',
      '  // Verified rule pointer.',
      '  // Keep this reference.',
      '',
      '  // Explains base surcharge of 10 cents.',
      '  // Second narrative line.',
      '  // Third narrative line.',
      '  return subtotal + 10;',
      '}',
    ].join('\n');

    const stripped = ablateSourceComments(jsSample, 'src/quote.mjs', 'strip-prose');
    assert.doesNotMatch(stripped, /@implements/);
    assert.doesNotMatch(stripped, /discounted quote/);
    assert.match(stripped, /return subtotal \+ 10;/);

    const pOnly = ablateSourceComments(jsSample, 'src/quote.mjs', 'pointers-only');
    assert.match(pOnly, /@implements acme\.billing#FR-001/);
    assert.doesNotMatch(pOnly, /Calculates a discounted quote/);

    const drifted = ablateSourceComments(jsSample, 'src/quote.mjs', 'inject-drift');
    assert.match(drifted, /@param \{number\} legacy_subtotal/);
    assert.match(drifted, /Explains base surcharge of 17 cents/);
    assert.match(drifted, /return subtotal \+ 10;/, 'executable code must stay unchanged');

    const dir = makeTempDir('dg-cmt-ablate-', t);
    writeFiles(dir, {
      'package.json': JSON.stringify({ name: 'ablate-demo', version: '1.0.0' }),
      '.docguard.json': JSON.stringify(minimalConfig()),
      'src/app.mjs': jsSample,
      'src/worker.py': [
        '# First narrative line about retries.',
        '# Wait 5 seconds before retry.',
        '# Third narrative line about retries.',
        'def run_job(limit):',
        '    """Execute job.',
        '    :param limit: max runs',
        '    """',
        '    return limit * 2',
      ].join('\n'),
    });

    const pOnlyTree = applyCommentAblationToTree(dir, 'pointers-only');
    assert.equal(pOnlyTree.filesModified, 2);
    const pOnlyGuard = validateCodeComments(dir, { codeComments: { mode: 'pointers-only' } });
    assert.equal(pOnlyGuard.findings.filter(f => f.code === 'CMT004').length, 0);

    applyCommentAblationToTree(dir, 'inject-drift');
    const driftGuard = validateCodeComments(dir, { codeComments: { mode: 'verified' } });
    assert.equal(driftGuard.findings.some(f => f.code === 'CMT001'), true);

    const manifestV4 = loadManifest(resolve('benchmarks/agent-context/manifest-v4.json'));
    assert.equal(manifestV4.protocol.id, 'docguard-agent-context-v4');
    assert.match(V4_MANIFEST_DIGEST, /^sha256:[a-f0-9]{64}$/);

    const cliRes = spawnSync(
      process.execPath,
      [resolve('benchmarks/agent-context/comment-ablation.mjs'), '--protocol', 'v1', '--mode', 'pointers-only'],
      { cwd: resolve('.'), encoding: 'utf8', env: ENV },
    );
    assert.equal(cliRes.status, 0, cliRes.stderr + cliRes.stdout);
    const report = JSON.parse(cliRes.stdout);
    assert.equal(report.status, 'ok');
    assert.equal(report.tasks.length, 3);
    assert.equal(report.tasks.every(task => task.visibleTestPassed), true);
  });

  // @req docguard.code-comment-integrity#SC-002
  // @req docguard.code-comment-integrity#SC-004
  it('SC-002 & SC-004: keeps schema parity, canonical docs, and spec Verification Notes aligned', () => {
    const schema = readFileSync(resolve('schemas/docguard-config.schema.json'), 'utf8');
    const publishedSchema = readFileSync(resolve('docs/schemas/docguard-config.schema.json'), 'utf8');
    assert.equal(schema, publishedSchema);
    const parsedSchema = JSON.parse(schema);
    assert.ok(parsedSchema.properties?.codeComments?.properties?.mode);

    const arch = readFileSync(resolve('docs-canonical/ARCHITECTURE.md'), 'utf8');
    const dataModel = readFileSync(resolve('docs-canonical/DATA-MODEL.md'), 'utf8');
    assert.match(arch, /codeComments|code-comments\.mjs/);
    for (const code of ['CMT001', 'CMT002', 'CMT003', 'CMT004']) {
      assert.match(arch, new RegExp(code));
    }
    assert.match(dataModel, /codeComments/);
    assert.match(dataModel, /CMT001/);
    assert.match(dataModel, /CMT004/);

    const specText = readFileSync(resolve('specs/127-code-comment-integrity/spec.md'), 'utf8');
    const notesAt = specText.indexOf('## Verification Notes');
    assert.ok(notesAt >= 0, 'spec 127 must record Verification Notes');
    const notes = specText.slice(notesAt);
    for (const sc of ['SC-001', 'SC-002', 'SC-003', 'SC-004']) {
      assert.match(notes, new RegExp(`\\b${sc}\\b`));
    }
  });
});
