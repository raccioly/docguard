/**
 * Spec 126: the public text agrees with the 0.54.0 CLI and with itself.
 *
 * Each check reads a fact from the code (the command list, the state file
 * table, the MCP tool list, the exit decision) and looks for it in the pages
 * that must carry it. Prose quality is a reviewer's job; this file keeps the
 * facts from drifting again.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { makeTempDir } from './helpers/temp-dir.mjs';
import { staleLlmsParts } from './helpers/llms-bundles.mjs';
import { llmsDocSet } from '../cli/commands/llms.mjs';
import { renderLlmsBundles } from '../tools/generate-llms.mjs';
import { cutChangelog } from '../.github/scripts/release-changelog.mjs';
import { STATE_FILES } from '../cli/shared-state-paths.mjs';
import { VALIDATOR_REGISTRY } from '../cli/validator-registry.mjs';

const CLI = resolve('cli/docguard.mjs');
const read = rel => readFileSync(rel, 'utf8');
const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, NO_COLOR: '1' } });
const changelogSection = (version) => {
  const text = read('CHANGELOG.md');
  const start = text.indexOf(`## [${version}]`);
  assert.ok(start >= 0, `CHANGELOG has ${version}`);
  const end = text.indexOf('\n## [', start + 5);
  return text.slice(start, end === -1 ? undefined : end);
};
/** Command names listed in the tiers of `docguard --help` (before the `init --with` list). */
function helpCommands() {
  const help = run('--help').stdout;
  const body = help.slice(help.indexOf('The Daily 5'), help.indexOf('init --with <name>'));
  return [...body.matchAll(/^ {2}([a-z]+) {2,}\S/gm)].map(m => m[1]);
}
const MCP_TOOLS = [...read('cli/commands/mcp.mjs').matchAll(/name: '(docguard_[a-z_]+)'/g)].map(m => m[1]);

describe('the public text after 0.54.0 (spec 126)', () => {
  // @req docguard.docs-audit-0-54#FR-001
  it('FR-001: the 0.54.0 notes start with the upgrade block and keep the machine read budget lines', () => {
    const section = changelogSection('0.54.0');
    const headings = [...section.matchAll(/^### (.+)$/gm)].map(m => m[1]);
    assert.equal(headings[0], 'Upgrading from 0.53');
    assert.deepEqual(headings.slice(1, 4), ['Added', 'Fixed', 'Changed'], 'same order as 0.53.0');
    assert.equal(section.match(/^Budget-Exempt: /gm).length, 4);
    assert.doesNotMatch(section, /Phase [1-4]/);
    assert.match(section, /--warnings-exit-zero/);
    assert.match(section, /--allowed-hosts/);
    assert.match(section, /\(#746\)/);
  });

  // @req docguard.docs-audit-0-54#FR-002
  it('FR-002: every page that lists exit codes names both warning flags and no longer says "until PASS"', () => {
    const pages = ['README.md', 'docs/commands.md', 'docs/guides/ci.md', 'docs/guides/troubleshooting.md', 'docs-canonical/CI-RECIPES.md', 'STANDARD.md', 'docs/upgrading-to-strict.md'];
    for (const page of pages) {
      const text = read(page);
      assert.match(text, /--fail-on-warning/, `${page} names --fail-on-warning`);
      assert.match(text, /--warnings-exit-zero|warningsExitZero/, `${page} names the zero warning exit`);
      assert.doesNotMatch(text, /until (?:it )?PASS/i, `${page} says "until guard exits 0"`);
    }
    const troubleshooting = read('docs/guides/troubleshooting.md');
    for (const field of ['exitCode', 'outcome', 'blockedBy', 'enforcement', 'checkCoverage']) {
      assert.ok(troubleshooting.includes(field), `troubleshooting names ${field}`);
    }
    assert.match(read('docs/guides/ci.md'), /fail-on-inconclusive/);
    assert.doesNotMatch(read('docs/ai-integration.md'), /actions\/checkout@v4/);
  });

  // @req docguard.docs-audit-0-54#FR-003
  it('FR-003: the new flags, tools and the State files table are documented', () => {
    for (const page of ['README.md', 'docs/commands.md']) {
      const text = read(page);
      for (const term of ['--alcoa', '--consolidate-state', '--allowed-hosts', 'docguard_search_docs', 'docguard_requirement', '--baseline']) {
        assert.ok(text.includes(term), `${page} describes ${term}`);
      }
    }
    assert.match(read('docs/configuration.md'), /^## State files$/m);
    for (const { canonical, legacy } of Object.values(STATE_FILES)) {
      for (const page of ['README.md', 'docs/configuration.md']) {
        const text = read(page);
        assert.ok(text.includes(canonical), `${page} lists ${canonical}`);
        assert.ok(text.includes(legacy), `${page} lists ${legacy}`);
      }
    }
    assert.match(read('docs/reference/mcp.md'), /DOCGUARD_ALLOWED_HOSTS/);
  });

  // @req docguard.docs-audit-0-54#FR-004
  it('FR-004: counts and claims match the CLI', () => {
    const commands = helpCommands();
    assert.ok(commands.length > 0, 'docguard --help lists commands');
    assert.ok(read('README.md').includes(`ships **${commands.length} commands**`));
    assert.ok(read('docs/quickstart.md').includes(`${commands.length} commands`));
    assert.ok(MCP_TOOLS.length > 0);
    assert.match(read('docs/faq.md'), new RegExp(`\\b${MCP_TOOLS.length} (?:read.only )?(?:MCP )?tools\\b`), 'faq states the tool count');
    const modules = readdirSync('cli/validators').filter(f => f.endsWith('.mjs')).length;
    assert.equal(VALIDATOR_REGISTRY.length, modules + 1, 'the registry lists every validator module plus Doc Sections');
    assert.match(read('README.md'), new RegExp(`\\b${modules} automated validators\\b`));
    assert.match(read('README.md'), new RegExp(`\\b${VALIDATOR_REGISTRY.length} entries\\b`));
    assert.match(read('SECURITY.md'), /0\.54/);
    assert.doesNotMatch(read('SUPPORT.md'), /npx docguard /);
    assert.doesNotMatch(read('STANDARD.md'), /init --from-speckit/);
    assert.doesNotMatch(read('docs/reference/mcp.md') + read('docs/ai-integration.md'), /2025-06-18/, 'the server answers with the client revision, default 2024-11-05');
    assert.match(read('cli/commands/mcp.mjs'), /PROTOCOL_VERSION = '2024-11-05'/);
    assert.match(read('packaging/submissions.md'), /14/);
    assert.doesNotMatch(read('packaging/submissions.md'), /v0\.29\.0|zero-dependency/);
  });

  // @req docguard.docs-audit-0-54#FR-005
  it('FR-005: the canonical docs carry the review date and the new component rows', () => {
    for (const page of ['ENVIRONMENT', 'DATA-MODEL', 'ARCHITECTURE', 'TEST-SPEC', 'CI-RECIPES']) {
      assert.match(read(`docs-canonical/${page}.md`), /2026-12-15/, `${page} reviewed on 2026-12-15`);
    }
    assert.match(read('docs-canonical/ENVIRONMENT.md'), /DOCGUARD_ALLOWED_HOSTS/);
    assert.match(read('docs-canonical/ARCHITECTURE.md'), /mcp-retrieval\.mjs/);
    for (const test of ['trust-and-safety-fixes', 'fast-core-and-architecture', 'dx-onboarding-and-ux', 'benchmarks-and-mcp-retrieval', 'native-trial-fixes', 'action-yml', 'mcp-http']) {
      assert.ok(read('docs-canonical/TEST-SPEC.md').includes(test), `TEST-SPEC maps ${test}`);
    }
  });

  // @req docguard.docs-audit-0-54#FR-006
  it('FR-006: spec 123 task T006 is checked and spec 122 counts the corpus exactly', () => {
    assert.match(read('specs/123-native-trial-fixes/tasks.md'), /- \[x\] T006/);
    const corpus = JSON.parse(read('benchmarks/corpus.json')).cases;
    const fixtures = corpus.filter(c => c.source.kind === 'fixture').length;
    const pinned = corpus.filter(c => c.source.kind === 'git').length;
    assert.equal(fixtures + pinned, corpus.length, 'every case is a fixture or a pinned repository');
    assert.ok(read('specs/122-benchmarks-and-mcp-retrieval/spec.md').includes(`all ${fixtures} local fixture cases`));
    assert.ok(read('specs/122-benchmarks-and-mcp-retrieval/spec.md').includes(`${corpus.length} case corpus is these ${fixtures} plus ${pinned} cases`));
  });

  // @req docguard.docs-audit-0-54#FR-007
  it('FR-007: the glossary avoids the two variants of "canonical docs" and defines the state file terms', () => {
    const glossary = read('docs/GLOSSARY.md');
    assert.match(glossary, /\| canonical docs \| canonical documents, canonical documentation \|/);
    for (const term of ['state file', 'canonical name', 'legacy name']) assert.ok(glossary.includes(`| ${term} |`), term);
  });

  // @req docguard.docs-audit-0-54#FR-008
  it('FR-008: the translations follow the English facts and keep their review date', () => {
    for (const page of ['README.es.md', 'README.pt-BR.md']) {
      const text = read(page);
      assert.match(text, /--warnings-exit-zero/);
      assert.match(text, /\b14\b/, `${page} gives the number of MCP tools`);
      assert.match(text, /--consolidate-state/);
      assert.match(text, /\.docguard\/</);
      assert.match(text, /docguard:translation source=README\.md lang=[\w-]+ reviewed=\d{4}-\d{2}-\d{2}/, `${page} keeps its review header`);
    }
  });

  // @req docguard.docs-audit-0-54#FR-009
  it('FR-009: the pages this change owns use American spelling', () => {
    const pages = ['README.md', 'docs/commands.md', 'docs/configuration.md', 'docs/faq.md', 'docs/guides/ci.md', 'docs/quickstart.md', 'docs/installation.md', 'docs-canonical/ARCHITECTURE.md', 'docs-canonical/DATA-MODEL.md', 'docs-canonical/TEST-SPEC.md', 'docs-canonical/REQUIREMENTS.md', 'docs-canonical/CI-RECIPES.md', 'SECURITY.md', 'ROADMAP.md', 'extensions/aidlc/docguard/README.md'];
    const british = /\b(?:initialis\w+|honour\w*|recognis\w+|labelled|catalogue|behaviour\w*|colour\w*|normalis\w+|neighbour\w*|uninitialis\w+)\b/i;
    for (const page of pages) assert.doesNotMatch(read(page), british, `${page} uses American spelling`);
  });

  // @req docguard.docs-audit-0-54#FR-010
  // @req docguard.docs-audit-0-54#SC-003
  it('FR-010 SC-003: the generated bundles and reference are current', () => {
    // llms bundles by the drift rule: the inlined CHANGELOG body and the version stamp
    // may lag until the next regeneration (tests/llms-bundle-drift.test.mjs).
    assert.deepEqual(staleLlmsParts(process.cwd()), [], 'run `npm run llms` and commit the result');
    const result = spawnSync(process.execPath, ['tools/generate-docs-reference.mjs', '--check'], { encoding: 'utf8' });
    assert.equal(result.status, 0, `tools/generate-docs-reference.mjs --check: ${result.stdout}${result.stderr}`);
  });

  // @req docguard.docs-audit-0-54#FR-010
  it('FR-010: the bundle check still passes after a release cut moves [Unreleased] into a version', (t) => {
    const dir = makeTempDir('dg-llms-cut-', t);
    const files = [...llmsDocSet(process.cwd()).map(d => d.path), 'package.json', '.docguard.json', 'llms.txt', 'llms-full.txt'];
    for (const file of files) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      copyFileSync(resolve(file), join(dir, file));
    }
    assert.deepEqual(staleLlmsParts(dir), [], 'the copy starts current');
    const changelog = readFileSync(join(dir, 'CHANGELOG.md'), 'utf8');
    writeFileSync(join(dir, 'CHANGELOG.md'), cutChangelog(changelog, { version: '99.0.0', date: '2099-01-01', lastTag: 'v0.0.0', commits: [] }));
    // The cut changes what a byte-exact check compares, so the old check would fail the release...
    assert.notEqual(renderLlmsBundles(dir)['llms-full.txt'], readFileSync(join(dir, 'llms-full.txt'), 'utf8'));
    // ...and the drift rule does not.
    assert.deepEqual(staleLlmsParts(dir), []);
  });

  // @req docguard.docs-audit-0-54#SC-001
  it('SC-001: the exit decision the pages describe is the one the code makes', async () => {
    const { guardExitDecision } = await import('../cli/enforcement.mjs');
    assert.equal(guardExitDecision({ effectiveWarnings: 1 }).exitCode, 2);
    assert.equal(guardExitDecision({ effectiveWarnings: 1 }, { warningsExitZero: true }).exitCode, 0);
    assert.equal(guardExitDecision({ effectiveWarnings: 1 }, { failOnWarning: true }).exitCode, 1);
    assert.equal(guardExitDecision({ effectiveErrors: 1 }, { uninitialised: true }).exitCode, 3);
    assert.equal(guardExitDecision({ effectiveErrors: 1 }).exitCode, 1);
  });

  // @req docguard.docs-audit-0-54#SC-002
  it('SC-002: the 0.54.0 notes keep the budget exemptions the budget tool reads', () => {
    const lines = changelogSection('0.54.0').match(/^Budget-Exempt:\s*(\S+)\s+[—–-]{1,2}\s*(.{8,})$/gm);
    assert.equal(lines.length, 4);
    for (const metric of ['bytes:mcp:tools/list', 'bytes:agent-task:as-built', 'bytes:agent-task:spec-lifecycle', 'bytes:mcp:docguard_task_context']) {
      assert.ok(lines.some(line => line.includes(metric)), metric);
    }
  });
});
