/**
 * Regression suite for Phase 4: Precision Corpus Expansion, Bounded MCP
 * Retrieval Tools, and Agent Context Benchmark v4
 * (`specs/122-benchmarks-and-mcp-retrieval`).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTempDir } from './helpers/temp-dir.mjs';
import { PRECISION_EVIDENCE } from '../cli/precision-evidence.mjs';
import { searchDocs, lookupRequirement } from '../cli/scanners/mcp-retrieval.mjs';
import {
  assertTrialMcpConfiguration,
  buildCodexExecArgs,
  buildSmokeMcpPrompt,
  buildTrialPrompt,
  loadManifest,
  mcpUsageFrom,
  orderedTrials,
  parseArgs,
  V4_MANIFEST_DIGEST,
  verifyFixtures,
} from '../benchmarks/agent-context/run.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const CLI = join(ROOT, 'cli/docguard.mjs');

function mcpCall(cwd, requests) {
  const proc = spawn(process.execPath, [CLI, 'mcp', '--dir', cwd], { stdio: ['pipe', 'pipe', 'pipe'] });
  return new Promise((res, rej) => {
    let out = '';
    let err = '';
    proc.stdout.on('data', d => { out += d; });
    proc.stderr.on('data', d => { err += d; });
    proc.on('error', rej);
    proc.on('close', () => {
      const responses = out.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
      res({ responses, err });
    });
    for (const msg of requests) proc.stdin.write(`${JSON.stringify(msg)}\n`);
    proc.stdin.end();
  });
}

// @req docguard.benchmarks-and-mcp-retrieval#FR-001
describe('FR-001: Precision corpus coverage across ten core doc-drift validators', () => {
  it('measures all ten newly added doc-drift validators and their codes in PRECISION_EVIDENCE', () => {
    const expected = [
      ['drift', 'DRF002'],
      ['environment', 'ENV003'],
      ['apiSurface', 'API005'],
      ['schemaSync', 'SCH002'],
      ['testSpec', 'TSP003'],
      ['docQuality', 'DQ009'],
      ['changelog', 'CHG001'],
      ['traceability', 'TRC004'],
      ['generatedStaleness', 'GST002'],
      ['crossReference', 'XRF001'],
    ];
    for (const [validatorKey, code] of expected) {
      assert.equal(PRECISION_EVIDENCE.byValidator[validatorKey]?.cases >= 2, true, `${validatorKey} in byValidator`);
      assert.equal(PRECISION_EVIDENCE.byCode[code]?.status, 'measured', `${code} measured`);
      assert.equal(PRECISION_EVIDENCE.byCode[code]?.truePositives >= 1, true, `${code} TP`);
      assert.equal(PRECISION_EVIDENCE.byCode[code]?.cleanControls >= 1, true, `${code} clean control`);
    }
  });
});

// @req docguard.benchmarks-and-mcp-retrieval#FR-002
// @req docguard.benchmarks-and-mcp-retrieval#SC-002
describe('FR-002: Bounded MCP retrieval (docguard_search_docs & docguard_requirement)', () => {
  it('ranks relevant sections with read hints and resolves requirements + anchors + tests', async () => {
    const root = makeTempDir('dg-p4-mcp-');
    const proj = join(root, 'app');
    const outside = join(root, 'secret');
    mkdirSync(join(proj, 'docs-canonical'), { recursive: true });
    mkdirSync(join(proj, 'specs/001-billing'), { recursive: true });
    mkdirSync(join(proj, 'src'), { recursive: true });
    mkdirSync(join(proj, 'tests'), { recursive: true });
    mkdirSync(outside, { recursive: true });
    writeFileSync(join(outside, 'AGENTS.md'), '# Outside\nsecret token\n');

    writeFileSync(join(proj, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }));
    writeFileSync(join(proj, '.docguard.json'), JSON.stringify({ projectName: 'demo', profile: 'starter', version: '0.5' }));
    writeFileSync(join(proj, 'docs-canonical/ARCHITECTURE.md'),
      '# Architecture\n\n## Payment Retries\n\nExponential backoff caps at 5 attempts for idempotent webhook delivery.\n');
    writeFileSync(join(proj, 'specs/001-billing/spec.md'),
      '# Spec\n\n**Spec ID**: `acme.billing`\n\n- **FR-001**: Cap webhook retry attempts at 5.\n');
    writeFileSync(join(proj, 'src/retry.mjs'),
      '/** @implements acme.billing#FR-001 */\nexport const MAX_RETRIES = 5;\n');
    writeFileSync(join(proj, 'tests/retry.test.mjs'),
      '/** @req acme.billing#FR-001 */\nimport test from "node:test";\ntest("caps retries", () => {});\n');

    const unitSearch = searchDocs(proj, {}, { query: 'webhook backoff', scope: 'all', limit: 5 });
    assert.equal(unitSearch.results.length >= 1, true);
    assert.equal(unitSearch.results[0].doc, 'docs-canonical/ARCHITECTURE.md');
    assert.equal(unitSearch.results[0].anchor, 'payment-retries');
    assert.equal(unitSearch.results[0].readHint.tool, 'docguard_read_section');
    assert.ok(unitSearch.results[0].snippet.length <= 240);

    const req = lookupRequirement(proj, {}, { id: 'acme.billing#FR-001' });
    assert.equal(req.found, true);
    assert.equal(req.matches.length, 1);
    assert.equal(req.matches[0].fullId, 'acme.billing#FR-001');
    assert.ok(req.matches[0].anchors.some(a => a.file === 'src/retry.mjs'));
    assert.ok(req.matches[0].tests.some(t => t.file === 'tests/retry.test.mjs'));

    const { responses } = await mcpCall(proj, [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {} } },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'docguard_search_docs', arguments: { query: 'webhook', scope: 'canonical' } } },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'docguard_requirement', arguments: { id: 'FR-001' } } },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'docguard_search_docs', arguments: { query: 'secret', projectDir: '../secret' } } },
    ]);
    const searchRes = JSON.parse(responses.find(r => r.id === 2).result.content[0].text);
    assert.equal(searchRes.results[0].doc, 'docs-canonical/ARCHITECTURE.md');
    const reqRes = JSON.parse(responses.find(r => r.id === 3).result.content[0].text);
    assert.equal(reqRes.found, true);
    const confinedRes = responses.find(r => r.id === 4).result;
    assert.equal(confinedRes.isError, true, 'outside projectDir must be refused');
  });

  it('caps query length, file/total bytes, bare-ID matches, and excludes gitignored CLAUDE.local.md', async (t) => {
    const { fixtureGit } = await import('./helpers/git.mjs');
    const dir = makeTempDir('dg-p4-limits-', t);
    fixtureGit(dir, ['init', '-q', '-b', 'main']);
    fixtureGit(dir, ['config', 'user.email', 'test@example.com']);
    fixtureGit(dir, ['config', 'user.name', 'Tester']);
    mkdirSync(join(dir, 'docs-canonical'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }));
    writeFileSync(join(dir, '.docguard.json'), JSON.stringify({ projectName: 'demo', profile: 'starter', version: '0.5' }));
    writeFileSync(join(dir, '.gitignore'), 'CLAUDE.local.md\n');
    writeFileSync(join(dir, 'AGENTS.md'), '# Agents\n\nPublic publicMarker.\n');
    writeFileSync(join(dir, 'CLAUDE.local.md'), '# Local\n\nsecretLocalToken publicMarker.\n');
    writeFileSync(join(dir, 'docs-canonical/ARCHITECTURE.md'), '# Arch\n\nNormal doc.\n');
    // Oversized canonical doc (> 512 KiB)
    writeFileSync(join(dir, 'docs-canonical/HUGE.md'), `# Huge\n\nhugeNeedle ${'x '.repeat(300_000)}\n`);

    // 30 specs sharing FR-001 to trigger bare-ID match cap
    for (let i = 1; i <= 30; i++) {
      const slug = `0${String(i).padStart(2, '0')}-item-${i}`;
      mkdirSync(join(dir, 'specs', slug), { recursive: true });
      writeFileSync(join(dir, 'specs', slug, 'spec.md'), `# S${i}\n\n**Spec ID**: \`acme.item-${i}\`\n\n- **FR-001**: Item ${i} requirement.\n`);
    }
    fixtureGit(dir, ['add', 'AGENTS.md', '.gitignore', '.docguard.json', 'package.json', 'docs-canonical/ARCHITECTURE.md', 'specs']);
    fixtureGit(dir, ['commit', '-qm', 'init']);

    // Query length > 512 must be rejected
    assert.throws(() => searchDocs(dir, {}, { query: 'q'.repeat(600) }), /512/);

    // Oversized file must be skipped with truncated: true
    const hugeSearch = searchDocs(dir, {}, { query: 'hugeNeedle', scope: 'canonical' });
    assert.equal(hugeSearch.results.length, 0);
    assert.equal(hugeSearch.truncated, true);

    // Gitignored CLAUDE.local.md must be excluded from scope=agent and scope=all
    const agentSearch = searchDocs(dir, {}, { query: 'secretLocalToken', scope: 'agent' });
    assert.equal(agentSearch.results.length, 0, 'gitignored CLAUDE.local.md must not leak to MCP scope=agent');
    const allSearch = searchDocs(dir, {}, { query: 'secretLocalToken', scope: 'all' });
    assert.equal(allSearch.results.length, 0, 'gitignored CLAUDE.local.md must not leak to MCP scope=all');
    const pubSearch = searchDocs(dir, {}, { query: 'publicMarker', scope: 'agent' });
    assert.equal(pubSearch.results.some(r => r.doc === 'AGENTS.md'), true);

    // Bare ID matches capped at 25 with totalMatches and truncated: true
    const req = lookupRequirement(dir, {}, { id: 'FR-001' });
    assert.equal(req.found, true);
    assert.equal(req.matches.length, 25);
    assert.equal(req.totalMatches, 30);
    assert.equal(req.truncated, true);

    // Many small files exceeding 4 MiB total cap stop traversal cleanly with truncated: true
    const totalCapDir = makeTempDir('dg-p4-totalcap-', t);
    mkdirSync(join(totalCapDir, 'docs-canonical'), { recursive: true });
    writeFileSync(join(totalCapDir, 'package.json'), JSON.stringify({ name: 'cap-demo', version: '1.0.0' }));
    writeFileSync(join(totalCapDir, '.docguard.json'), JSON.stringify({ projectName: 'cap-demo', profile: 'starter', version: '0.5' }));
    const padBlock = `${'word '.repeat(52_000)}\n`; // ~260 KiB (< 512 KiB per-file limit)
    for (let i = 1; i <= 20; i++) {
      const idx = String(i).padStart(2, '0');
      const marker = i === 1 ? 'firstCapHit' : i === 20 ? 'beyondTotalCapNeedle' : 'filler';
      const body = i === 20 ? '' : `\n\n${padBlock}`;
      writeFileSync(join(totalCapDir, 'docs-canonical', `DOC-${idx}.md`), `# Doc ${idx}\n\n${marker}${body}\n`);
    }
    const firstRes = searchDocs(totalCapDir, {}, { query: 'firstCapHit', scope: 'canonical' });
    assert.equal(firstRes.results.some(r => r.doc === 'docs-canonical/DOC-01.md'), true);
    assert.equal(firstRes.truncated, true, 'exceeding 4 MiB total budget across many small files must mark truncated');
    const tailRes = searchDocs(totalCapDir, {}, { query: 'beyondTotalCapNeedle', scope: 'canonical' });
    assert.equal(tailRes.results.length, 0, 'loop must break when 4 MiB total budget is reached so DOC-20 is not read');
    assert.equal(tailRes.truncated, true);
  });
});

// @req docguard.benchmarks-and-mcp-retrieval#FR-003
describe('FR-003: Agent Context Benchmark v4 (mcp-retrieval, isolated CODEX_HOME)', () => {
  it('validates manifest-v4.json digest, 54-trial matrix, mcp-retrieval prompt, and fixtures', () => {
    assert.match(V4_MANIFEST_DIGEST, /^sha256:[a-f0-9]{64}$/);
    const manifest = loadManifest(join(ROOT, 'benchmarks/agent-context/manifest-v4.json'));
    assert.equal(manifest.protocol.id, 'docguard-agent-context-v4');
    assert.equal(manifest.protocol.isolatedCodexHome, true);
    assert.deepEqual(manifest.conditions, ['task-only', 'context-pack', 'mcp-retrieval']);
    assert.equal(orderedTrials(manifest).length, 54);

    const task = manifest.tasks[0];
    const prompt = buildTrialPrompt(task, 'mcp-retrieval', join(ROOT, 'benchmarks/agent-context', task.fixture));
    assert.match(prompt, /docguard_search_docs/);
    assert.match(prompt, /docguard_requirement/);
    assert.doesNotMatch(prompt, /BEGIN MCP-RETRIEVAL CONTEXT/);

    const cliRes = spawnSync(process.execPath, [join(ROOT, 'benchmarks/agent-context/run.mjs'), '--protocol', 'v4'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    assert.equal(cliRes.status, 0, cliRes.stderr);
    assert.equal(JSON.parse(cliRes.stdout).status, 'validated');
  });

  it('registers the DocGuard MCP server only for mcp-retrieval and tracks mcp_tool_call usage', () => {
    const manifest = loadManifest(join(ROOT, 'benchmarks/agent-context/manifest-v4.json'));
    const trialBase = { task: manifest.tasks[0], repetition: 1 };
    const projectDir = '/tmp/docguard-v4-test-proj';

    const mcpArgs = buildCodexExecArgs(manifest, { ...trialBase, condition: 'mcp-retrieval' }, projectDir, 'prompt');
    assert.ok(mcpArgs.some(a => a.startsWith('mcp_servers.docguard.command=')), 'mcp-retrieval must set command');
    assert.ok(mcpArgs.some(a => a.startsWith('mcp_servers.docguard.args=') && a.includes('docguard.mjs') && a.includes(projectDir)), 'mcp-retrieval must set args with --dir');
    assert.doesNotThrow(() => assertTrialMcpConfiguration('mcp-retrieval', mcpArgs));

    for (const condition of ['task-only', 'context-pack']) {
      const args = buildCodexExecArgs(manifest, { ...trialBase, condition }, projectDir, 'prompt');
      assert.equal(args.some(a => a.includes('mcp_servers.docguard')), false, `${condition} must not register docguard MCP server`);
      assert.doesNotThrow(() => assertTrialMcpConfiguration(condition, args));
    }

    assert.throws(() => assertTrialMcpConfiguration('mcp-retrieval', ['exec', '--json']), /MCP/i);
    assert.throws(() => assertTrialMcpConfiguration('context-pack', mcpArgs), /must not/i);

    const noCalls = mcpUsageFrom([{ type: 'item.completed', item: { type: 'command_execution' } }]);
    assert.deepEqual(noCalls, { mcpToolCalls: 0, mcpToolsUsed: [], usedMcpRetrieval: false });

    const withCalls = mcpUsageFrom([
      { type: 'item.completed', item: { type: 'mcp_tool_call', tool: 'docguard_search_docs' } },
      { type: 'item.completed', item: { type: 'mcp_tool_call', tool: 'docguard_read_section' } },
      { type: 'item.completed', item: { type: 'mcp_tool_call', tool: 'docguard_search_docs' } },
    ]);
    assert.deepEqual(withCalls, {
      mcpToolCalls: 3,
      mcpToolsUsed: ['docguard_read_section', 'docguard_search_docs'],
      usedMcpRetrieval: true,
    });

    const smokeOpts = parseArgs(['--protocol', 'v4', '--smoke-mcp']);
    assert.equal(smokeOpts.protocol, 'v4');
    assert.equal(smokeOpts.smokeMcp, true);
    assert.throws(() => parseArgs(['--smoke-mcp']), /--protocol v4/);
    const smokePrompt = buildSmokeMcpPrompt();
    assert.match(smokePrompt, /docguard_search_docs/);
    const smokeArgs = buildCodexExecArgs(manifest, { ...trialBase, condition: 'mcp-retrieval' }, projectDir, smokePrompt);
    assert.doesNotThrow(() => assertTrialMcpConfiguration('mcp-retrieval', smokeArgs));
  });
});
