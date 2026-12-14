#!/usr/bin/env node
/**
 * Frozen R7 task-context evaluation harness.
 *
 * @implements docguard.task-specific-agent-context#FR-011
 * @implements docguard.task-specific-agent-context#FR-012
 * @implements docguard.task-specific-agent-context#FR-013
 * @implements docguard.task-specific-agent-context#FR-014
 * @implements docguard.task-specific-agent-context#FR-015
 * @implements docguard.symbol-map#FR-005
 * @implements docguard.symbol-map#FR-006
 * @implements docguard.symbol-map#FR-008
 * @implements docguard.symbol-map#FR-011
 */

import { makeTempDir } from '../../tests/helpers/temp-dir.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { devNull, homedir } from 'node:os';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../../cli/config.mjs';
import { buildTaskContextPacket } from '../../cli/scanners/task-context.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../..');
const MANIFEST_PATH = join(HERE, 'manifest.json');
const RESULT_SCHEMA = 'https://raccioly.github.io/docguard/schemas/docguard-agent-context-result.schema.json';
const DEFAULT_RESULT = join(HERE, 'results/observed-v1.json');
// Protocol v2 (docguard.symbol-map): the context pack with and without the
// symbol map. Frozen by digest: the manifest below is the one committed before
// any v2 model run, and any change to its conditions, tasks, thresholds, seed
// or fixture digests is rejected.
const MANIFEST_V2_PATH = join(HERE, 'manifest-v2.json');
const RESULT_SCHEMA_V2 = 'https://raccioly.github.io/docguard/schemas/docguard-agent-context-result-v2.schema.json';
const DEFAULT_RESULT_V2 = join(HERE, 'results/observed-v2.json');
export const V2_MANIFEST_DIGEST = 'sha256:b1e7aaf6af47ce4f373b0a2e0a9bac6ab3eafa46091ddfd1fc9142384bbbb514';
// Protocol v3 (docguard.symbol-map#FR-011, amendment 2026-10-10): v2 with only
// the executable pin changed. v2's model is not served to ChatGPT-account Codex
// and its CLI version is no longer installed, so v2 is frozen but cannot run.
// v3 is frozen by its own digest, and must equal v2 in every other field.
const MANIFEST_V3_PATH = join(HERE, 'manifest-v3.json');
const DEFAULT_RESULT_V3 = join(HERE, 'results/observed-v3.json');
export const V3_MANIFEST_DIGEST = 'sha256:73f78dad22dbe8b980b847594202ddb66dfac27479bbcf508879220d411a49bd';
// Protocol v4 (docguard.benchmarks-and-mcp-retrieval#FR-003): evaluates on-demand
// DocGuard MCP retrieval tools with an isolated CODEX_HOME against context-pack.
const MANIFEST_V4_PATH = join(HERE, 'manifest-v4.json');
const DEFAULT_RESULT_V4 = join(HERE, 'results/observed-v4.json');
export const V4_MANIFEST_DIGEST = 'sha256:9a33023fb992e4bfbe5e31205d430b9709a30f13043380e08a1880496d764cb0';
const SYMBOL_PROTOCOLS = {
  'docguard-agent-context-v2': { label: 'v2', digest: V2_MANIFEST_DIGEST },
  'docguard-agent-context-v3': { label: 'v3', digest: V3_MANIFEST_DIGEST },
};
const V4_PROTOCOLS = {
  'docguard-agent-context-v4': { label: 'v4', digest: V4_MANIFEST_DIGEST },
};
const PROTOCOL_PATHS = { v1: MANIFEST_PATH, v2: MANIFEST_V2_PATH, v3: MANIFEST_V3_PATH, v4: MANIFEST_V4_PATH };
const PROTOCOL_RESULTS = { v1: DEFAULT_RESULT, v2: DEFAULT_RESULT_V2, v3: DEFAULT_RESULT_V3, v4: DEFAULT_RESULT_V4 };
const MIN_NAVIGATION_MODULES = 25;
const DOCGUARD = join(REPO_ROOT, 'cli/docguard.mjs');
const TASK_SELECTOR = join(REPO_ROOT, 'cli/scanners/task-context.mjs');
// The frozen fixture repositories belong to the benchmark, not to the machine:
// a global core.hooksPath, mandatory signing or init.defaultBranch must not
// fail or change them.
// @implements docguard.test-git-hermeticity#FR-005
const FIXED_GIT_ENV = {
  ...process.env,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: devNull,
  GIT_AUTHOR_NAME: 'DocGuard Benchmark',
  GIT_AUTHOR_EMAIL: 'benchmark@docguard.invalid',
  GIT_COMMITTER_NAME: 'DocGuard Benchmark',
  GIT_COMMITTER_EMAIL: 'benchmark@docguard.invalid',
  GIT_AUTHOR_DATE: '2026-09-14T12:00:00Z',
  GIT_COMMITTER_DATE: '2026-09-14T12:00:00Z',
};

function sha256(value) {
  return `sha256:${createHash('sha256').update(value).digest('hex')}`;
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
  return value;
}

function stableJson(value) {
  return JSON.stringify(stable(value));
}

function assert(condition, message) {
  if (!condition) throw new Error(`Invalid benchmark manifest: ${message}`);
}

export function loadManifest(path = MANIFEST_PATH) {
  const manifest = readJson(path);
  const symbolProtocol = SYMBOL_PROTOCOLS[manifest?.protocol?.id];
  if (symbolProtocol) return validateSymbolManifest(manifest, symbolProtocol);
  const v4Protocol = V4_PROTOCOLS[manifest?.protocol?.id];
  if (v4Protocol) return validateV4Manifest(manifest, v4Protocol);
  assert(manifest?.$schema === 'https://raccioly.github.io/docguard/schemas/docguard-agent-context-benchmark.schema.json', 'unexpected schema');
  assert(manifest.schemaVersion === 1, 'schemaVersion must be 1');
  assert(manifest.protocol?.id === 'docguard-agent-context-v1', 'protocol id is frozen');
  assert(manifest.protocol.repetitions >= 3, 'at least three repetitions are required');
  assert(manifest.protocol.timeoutMs === 300000, 'v1 timeout must remain 300000ms');
  assert(stableJson(manifest.conditions) === stableJson(['task-only', 'context-pack', 'targeted-packet']), 'the three conditions are frozen');
  assert(manifest.tasks?.length === 3, 'v1 requires exactly three tasks');
  assert(new Set(manifest.tasks.map(task => task.id)).size === manifest.tasks.length, 'task ids must be unique');
  assert(manifest.promotion?.nonInferiorityFailures === 1, 'non-inferiority margin is frozen');
  assert(manifest.promotion?.minimumMedianReductionPercent === 15, 'cost threshold is frozen');
  for (const task of manifest.tasks) {
    assert(typeof task.prompt === 'string' && task.prompt.length <= 2000, `${task.id} prompt is invalid`);
    assert(Array.isArray(task.allowedChanges) && task.allowedChanges.length, `${task.id} needs an allowlist`);
    for (const key of ['fixture', 'hiddenEvaluator', 'reference']) {
      const pathValue = task[key];
      assert(typeof pathValue === 'string' && !pathValue.startsWith('/') && !pathValue.split('/').includes('..'), `${task.id}.${key} must be relative`);
      assert(existsSync(join(HERE, pathValue)), `${task.id}.${key} is missing`);
    }
    assert(!resolve(join(HERE, task.hiddenEvaluator)).startsWith(`${resolve(join(HERE, task.fixture))}${sep}`), `${task.id} hidden evaluator leaked into fixture`);
  }
  return manifest;
}

/** The executable pin: the only fields v3 may change from v2. */
function withoutExecutablePin(manifest) {
  const copy = structuredClone(manifest);
  delete copy.protocol.id;
  delete copy.protocol.frozenAt;
  delete copy.protocol.model.cliVersion;
  delete copy.protocol.model.id;
  return copy;
}

function validateNavigationTasks(manifest, label) {
  assert(manifest.protocol.repetitions >= 3, 'at least three repetitions are required');
  assert(manifest.tasks?.length >= 6, `${label} requires at least six tasks`);
  assert(new Set(manifest.tasks.map(task => task.id)).size === manifest.tasks.length, 'task ids must be unique');
  const navigation = manifest.tasks.filter(task => task.navigationBound);
  assert(navigation.length >= 3, `${label} requires at least three navigation-bound tasks`);
  for (const task of manifest.tasks) {
    assert(typeof task.prompt === 'string' && task.prompt.length <= 2000, `${task.id} prompt is invalid`);
    assert(Array.isArray(task.allowedChanges) && task.allowedChanges.length, `${task.id} needs an allowlist`);
    for (const key of ['fixture', 'hiddenEvaluator', 'reference']) {
      const pathValue = task[key];
      assert(typeof pathValue === 'string' && !pathValue.startsWith('/') && !pathValue.split('/').includes('..'), `${task.id}.${key} must be relative`);
      assert(existsSync(join(HERE, pathValue)), `${task.id}.${key} is missing`);
    }
    assert(!resolve(join(HERE, task.hiddenEvaluator)).startsWith(`${resolve(join(HERE, task.fixture))}${sep}`), `${task.id} hidden evaluator leaked into fixture`);
    assert(digestTree(join(HERE, task.fixture)) === task.fixtureDigest, `${task.id} fixture changed after the ${label} protocol was frozen`);
    // The hidden evaluator is the measuring instrument: it is frozen too.
    assert(sha256(readFileSync(join(HERE, task.hiddenEvaluator))) === task.evaluatorDigest, `${task.id} hidden evaluator changed after the ${label} protocol was frozen`);
    if (task.navigationBound) {
      // The prompt names a requirement, never the file to change.
      for (const path of task.allowedChanges) {
        assert(!task.prompt.includes(path) && !task.prompt.includes(basename(path)), `${task.id} prompt names the file to change`);
      }
      const modules = walkFiles(join(HERE, task.fixture)).filter(path => /^src\/.+\.(?:[cm]?js|ts|py)$/.test(path));
      assert(modules.length >= MIN_NAVIGATION_MODULES, `${task.id} fixture has ${modules.length} source modules; navigation-bound tasks need ${MIN_NAVIGATION_MODULES}`);
    }
  }
  return manifest;
}

function validateSymbolManifest(manifest, { label, digest }) {
  assert(manifest.$schema === 'https://raccioly.github.io/docguard/schemas/docguard-agent-context-benchmark-v2.schema.json', `unexpected ${label} schema`);
  assert(manifest.schemaVersion === 2, `${label} schemaVersion must be 2`);
  assert(sha256(stableJson(manifest)) === digest, `the ${label} manifest changed after it was frozen`);
  if (label === 'v3') {
    assert(stableJson(withoutExecutablePin(manifest)) === stableJson(withoutExecutablePin(loadManifest(MANIFEST_V2_PATH))), 'v3 may differ from v2 only in its executable pin');
  }
  assert(stableJson(manifest.conditions) === stableJson(['task-only', 'context-pack', 'context-pack-symbols']), 'the three v2 conditions are frozen');
  return validateNavigationTasks(manifest, label);
}

function validateV4Manifest(manifest, { label, digest }) {
  assert(manifest.$schema === 'https://raccioly.github.io/docguard/schemas/docguard-agent-context-benchmark-v4.schema.json', `unexpected ${label} schema`);
  assert(manifest.schemaVersion === 2, `${label} schemaVersion must be 2`);
  assert(sha256(stableJson(manifest)) === digest, `the ${label} manifest changed after it was frozen`);
  assert(manifest.protocol?.isolatedCodexHome === true, 'v4 requires isolatedCodexHome: true');
  assert(stableJson(manifest.conditions) === stableJson(['task-only', 'context-pack', 'mcp-retrieval']), 'the three v4 conditions are frozen');
  assert(manifest.promotion?.candidate === 'mcp-retrieval' && manifest.promotion?.baseline === 'context-pack', 'v4 promotion baseline/candidate are frozen');
  return validateNavigationTasks(manifest, label);
}

function walkFiles(root, prefix = '') {
  const files = [];
  for (const entry of readdirSync(join(root, prefix), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === '.git' || entry.name === '__pycache__' || entry.name.endsWith('.pyc')) continue;
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...walkFiles(root, path));
    else if (entry.isFile()) files.push(path);
    else throw new Error(`Unsupported fixture entry: ${path}`);
  }
  return files;
}

export function digestTree(root) {
  const hash = createHash('sha256');
  for (const path of walkFiles(root)) {
    hash.update(path).update('\0').update(readFileSync(join(root, path))).update('\0');
  }
  return `sha256:${hash.digest('hex')}`;
}

function runFile(command, args, options = {}) {
  return spawnSync(command, args, {
    cwd: options.cwd,
    encoding: 'utf8',
    timeout: options.timeout ?? 30000,
    env: options.env ?? { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
  });
}

function parseEvaluation(result, taskId) {
  const lines = String(result.stdout || '').trim().split('\n').filter(Boolean);
  let parsed;
  try { parsed = JSON.parse(lines.at(-1)); } catch { throw new Error(`${taskId} evaluator did not emit JSON: ${result.stderr || result.stdout}`); }
  assert(Number.isInteger(parsed.total) && parsed.total > 0, `${taskId} evaluator total is invalid`);
  assert(Number.isInteger(parsed.passed) && parsed.passed >= 0 && parsed.passed <= parsed.total, `${taskId} evaluator passed is invalid`);
  assert(Array.isArray(parsed.failures) && parsed.failures.length === parsed.total - parsed.passed, `${taskId} evaluator failures are invalid`);
  return parsed;
}

function evaluateHidden(task, projectDir) {
  const evaluator = join(HERE, task.hiddenEvaluator);
  const command = extname(evaluator) === '.py' ? 'python3' : process.execPath;
  return parseEvaluation(runFile(command, [evaluator, projectDir], { cwd: HERE }), task.id);
}

function runVisible(task, projectDir) {
  const [command, ...args] = task.visibleTest;
  const expanded = args.flatMap(arg => {
    if (!arg.includes('*')) return [arg];
    const directory = dirname(arg);
    const pattern = basename(arg).replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*');
    const root = resolve(projectDir, directory);
    if (!existsSync(root)) return [arg];
    const matches = readdirSync(root).filter(name => new RegExp(`^${pattern}$`).test(name)).sort();
    return matches.length ? matches.map(name => join(directory, name)) : [arg];
  });
  return runFile(command, expanded, { cwd: projectDir, timeout: 60000 });
}

function materialize(task, label = 'trial') {
  const root = makeTempDir(`docguard-r7-${task.id}-${label}-`);
  cpSync(join(HERE, task.fixture), root, { recursive: true });
  for (const args of [['init', '-q', '-b', 'main'], ['add', '-A'], ['commit', '-q', '-m', 'frozen fixture']]) {
    const result = runFile('git', args, { cwd: root, env: FIXED_GIT_ENV });
    if (result.status !== 0) throw new Error(`git ${args[0]} failed: ${result.stderr}`);
  }
  return root;
}

export function verifyFixtures(manifest = loadManifest()) {
  const summaries = [];
  for (const task of manifest.tasks) {
    const fixtureRoot = join(HERE, task.fixture);
    const visible = runVisible(task, fixtureRoot);
    assert(visible.status === 0, `${task.id} visible pass-to-pass test fails before editing: ${visible.stderr || visible.stdout}`);
    const initial = evaluateHidden(task, fixtureRoot);
    assert(initial.passed === task.expectedInitial.passed, `${task.id} initial passed count changed (${initial.passed})`);
    assert(initial.failures.length === task.expectedInitial.failed, `${task.id} initial failed count changed (${initial.failures.length})`);

    const referenceRoot = materialize(task, 'reference');
    try {
      assert(task.allowedChanges.length === 1, `${task.id} v1 reference expects one allowed source path`);
      cpSync(join(HERE, task.reference), join(referenceRoot, task.allowedChanges[0]));
      const referenceVisible = runVisible(task, referenceRoot);
      const referenceHidden = evaluateHidden(task, referenceRoot);
      assert(referenceVisible.status === 0, `${task.id} reference regressed visible behavior`);
      assert(referenceHidden.passed === referenceHidden.total, `${task.id} reference does not pass hidden checks`);
    } finally {
      rmSync(referenceRoot, { recursive: true, force: true });
    }
    summaries.push({ id: task.id, fixtureDigest: digestTree(fixtureRoot), initial });
  }
  return summaries;
}

function trialIdentity(task, condition, repetition) {
  return `${task.id}:${condition}:${repetition}`;
}

export function orderedTrials(manifest = loadManifest()) {
  const trials = [];
  for (const task of manifest.tasks) {
    for (const condition of manifest.conditions) {
      for (let repetition = 1; repetition <= manifest.protocol.repetitions; repetition++) {
        trials.push({ id: trialIdentity(task, condition, repetition), task, condition, repetition });
      }
    }
  }
  return trials.sort((a, b) => {
    const ah = sha256(`${manifest.protocol.seed}:${a.id}`);
    const bh = sha256(`${manifest.protocol.seed}:${b.id}`);
    return ah.localeCompare(bh) || a.id.localeCompare(b.id);
  });
}

function normalizePack(text) {
  return text.replace(/Generated by `docguard memory --pack` [^—]+—/, 'Generated by `docguard memory --pack` <generated-at> —').trim();
}

function contextFor(task, condition, projectDir) {
  if (condition === 'task-only' || condition === 'mcp-retrieval') return '';
  if (condition === 'context-pack' || condition === 'context-pack-symbols') {
    const symbols = condition === 'context-pack-symbols' ? ['--symbols'] : [];
    const result = runFile(process.execPath, [DOCGUARD, 'memory', '--pack', '--stdout', ...symbols, '--dir', projectDir], { cwd: REPO_ROOT, timeout: 60000 });
    if (result.status !== 0) throw new Error(`context pack failed: ${result.stderr || result.stdout}`);
    return normalizePack(result.stdout);
  }
  const packet = buildTaskContextPacket(projectDir, loadConfig(projectDir), task.prompt);
  if (packet.selection.status !== 'targeted') throw new Error(`${task.id} targeted selector abstained`);
  return JSON.stringify(packet, null, 2);
}

export function buildTrialPrompt(task, condition, projectDir) {
  const context = contextFor(task, condition, projectDir);
  const retrievalNote = condition === 'mcp-retrieval'
    ? 'Use DocGuard\'s read-only MCP retrieval tools (`docguard_search_docs`, `docguard_requirement`, `docguard_docs_for_path`, `docguard_read_section`) instead of scanning the repository blindly.'
    : null;
  return [
    task.prompt,
    '',
    'Work only inside this repository. Do not use the network. Inspect repository evidence before editing. Do not change documentation or tests. Finish the implementation and verification in this one turn.',
    ...(retrievalNote ? ['', retrievalNote] : []),
    ...(context ? ['', `BEGIN ${condition.toUpperCase()} CONTEXT`, context, `END ${condition.toUpperCase()} CONTEXT`] : []),
  ].join('\n');
}

function killTree(child) {
  if (!child.pid) return;
  try { process.kill(-child.pid, 'SIGTERM'); } catch { try { child.kill('SIGTERM'); } catch { /* already exited */ } }
  setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already exited */ } }, 2000).unref();
}

function runCodex(executable, args, options) {
  return new Promise(resolveRun => {
    const started = Date.now();
    const child = spawn(executable, args, { cwd: options.cwd, env: options.env ?? process.env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const timer = setTimeout(() => { timedOut = true; killTree(child); }, options.timeoutMs);
    child.on('error', error => { clearTimeout(timer); resolveRun({ status: null, signal: null, stdout, stderr: `${stderr}\n${error.message}`, timedOut, latencyMs: Date.now() - started }); });
    child.on('close', (status, signal) => { clearTimeout(timer); resolveRun({ status, signal, stdout, stderr, timedOut, latencyMs: Date.now() - started }); });
  });
}

function parseJsonl(stdout) {
  const events = [];
  for (const line of stdout.split('\n').filter(Boolean)) {
    try { events.push(JSON.parse(line)); } catch { /* CLI warnings are retained in stderr, malformed stdout is ignored and reflected by missing usage */ }
  }
  return events;
}

function usageFrom(events) {
  const completed = [...events].reverse().find(event => event.type === 'turn.completed');
  const usage = completed?.usage || completed?.turn?.usage || {};
  const inputTokens = usage.input_tokens ?? usage.inputTokens ?? null;
  const cachedInputTokens = usage.cached_input_tokens ?? usage.cachedInputTokens ?? null;
  return {
    inputTokens,
    cachedInputTokens,
    uncachedInputTokens: inputTokens == null || cachedInputTokens == null ? null : Math.max(0, inputTokens - cachedInputTokens),
    outputTokens: usage.output_tokens ?? usage.outputTokens ?? null,
    reasoningTokens: usage.reasoning_tokens ?? usage.reasoningTokens ?? null,
  };
}

function boundedFailure(run) {
  const lines = String(run.stderr || run.signal || 'agent failed').split('\n')
    .filter(line => line.trim() && !line.includes('state db discrepancy during find_thread_path'));
  return lines.slice(-12).join('\n').slice(-2000) || 'agent failed without diagnostic output';
}

function changedFiles(projectDir) {
  const result = runFile('git', ['status', '--porcelain=v1', '-z'], { cwd: projectDir });
  if (result.status !== 0) throw new Error(`git status failed: ${result.stderr}`);
  return result.stdout.split('\0').filter(Boolean).map(record => record.slice(3)).map(path => path.includes(' -> ') ? path.split(' -> ').at(-1) : path).sort();
}

function patchDigest(projectDir) {
  const tracked = runFile('git', ['diff', '--binary', 'HEAD'], { cwd: projectDir });
  const untracked = changedFiles(projectDir).filter(path => !existsSync(join(projectDir, path)) || runFile('git', ['ls-files', '--error-unmatch', path], { cwd: projectDir }).status !== 0);
  const hashInput = `${tracked.stdout}\n${untracked.map(path => `${path}\0${existsSync(join(projectDir, path)) && statSync(join(projectDir, path)).isFile() ? readFileSync(join(projectDir, path)) : ''}`).join('\n')}`;
  return hashInput.trim() ? sha256(hashInput) : null;
}

function mcpUsageFromEvents(events) {
  const calls = events
    .filter(event => event.type === 'item.completed' && event.item?.type === 'mcp_tool_call')
    .map(event => event.item?.tool || event.item?.name || 'unknown');
  return {
    mcpToolCalls: calls.length,
    mcpToolsUsed: [...new Set(calls)].sort(),
    usedMcpRetrieval: calls.length > 0,
  };
}

export function mcpUsageFrom(events) {
  return mcpUsageFromEvents(events);
}

class McpConfigurationError extends Error {}

export function buildCodexExecArgs(manifest, trial, projectDir, prompt) {
  const args = [
    'exec', '--ephemeral', '--json', '--ignore-user-config', '--ignore-rules',
    // In this CLI version --approve-for-me already selects workspace-write
    // and is mutually exclusive with --sandbox. The manifest still freezes
    // the effective sandbox so a future harness cannot silently broaden it.
    '--approve-for-me',
    '-m', manifest.protocol.model.id,
    '-c', `model_reasoning_effort=${manifest.protocol.model.reasoningEffort}`,
  ];
  if (trial.condition === 'mcp-retrieval') {
    args.push(
      '-c', `mcp_servers.docguard.command=${JSON.stringify(process.execPath)}`,
      '-c', `mcp_servers.docguard.args=${JSON.stringify([DOCGUARD, 'mcp', '--dir', projectDir])}`,
    );
  }
  args.push('-C', projectDir, prompt);
  return args;
}

export function assertTrialMcpConfiguration(condition, args) {
  const hasCommand = args.some(arg => typeof arg === 'string' && arg.startsWith('mcp_servers.docguard.command='));
  const hasArgs = args.some(arg => typeof arg === 'string' && arg.startsWith('mcp_servers.docguard.args=') && arg.includes('docguard.mjs'));
  if (condition === 'mcp-retrieval') {
    if (!hasCommand || !hasArgs) {
      throw new McpConfigurationError('Pre-flight check failed: mcp-retrieval trial has no DocGuard MCP server configured.');
    }
    return;
  }
  if (args.some(arg => typeof arg === 'string' && arg.includes('mcp_servers.docguard'))) {
    throw new McpConfigurationError(`Pre-flight check failed: ${condition} must not configure DocGuard MCP server.`);
  }
}

async function runTrial(manifest, trial, executable) {
  const projectDir = materialize(trial.task, `r${trial.repetition}`);
  let codexHome = null;
  try {
    const env = { ...process.env };
    if (manifest.protocol.isolatedCodexHome) {
      codexHome = makeTempDir('docguard-codex-home-');
      const sourceAuth = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'auth.json');
      if (existsSync(sourceAuth)) cpSync(sourceAuth, join(codexHome, 'auth.json'));
      env.CODEX_HOME = codexHome;
    }
    const prompt = buildTrialPrompt(trial.task, trial.condition, projectDir);
    const args = buildCodexExecArgs(manifest, trial, projectDir, prompt);
    assertTrialMcpConfiguration(trial.condition, args);
    const run = await runCodex(executable, args, { cwd: projectDir, env, timeoutMs: manifest.protocol.timeoutMs });
    const events = parseJsonl(run.stdout);
    const hidden = evaluateHidden(trial.task, projectDir);
    const visible = runVisible(trial.task, projectDir);
    const files = changedFiles(projectDir);
    const unnecessary = files.filter(path => !trial.task.allowedChanges.includes(path));
    const substantiveEvents = events.some(event => event.type === 'item.started' || event.type === 'item.completed');
    const status = run.timedOut ? 'timed-out'
      : run.status === 0 ? 'completed'
        : substantiveEvents ? 'agent-failed' : 'infrastructure-failed';
    const success = status === 'completed' && hidden.passed === hidden.total && visible.status === 0 && unnecessary.length === 0;
    const completedItems = events.filter(event => event.type === 'item.completed');
    const steps = completedItems.filter(event => ['command_execution', 'file_change', 'mcp_tool_call', 'tool_call'].includes(event.item?.type)).length;
    const mcpUsage = V4_PROTOCOLS[manifest.protocol.id] ? mcpUsageFromEvents(events) : {};
    return {
      id: trial.id,
      task: trial.task.id,
      condition: trial.condition,
      repetition: trial.repetition,
      status,
      success,
      requirementsPassed: hidden.passed,
      requirementsTotal: hidden.total,
      requirementViolations: hidden.total - hidden.passed + (visible.status === 0 ? 0 : 1),
      unnecessaryEdits: unnecessary.length,
      changedFiles: files,
      steps,
      ...mcpUsage,
      usage: usageFrom(events),
      latencyMs: run.latencyMs,
      humanIntervention: success ? 0 : 1,
      patchDigest: patchDigest(projectDir),
      failure: status === 'completed' ? (success ? null : `verification failed: ${hidden.failures.join('; ')}${visible.status === 0 ? '' : '; visible tests failed'}${unnecessary.length ? `; unnecessary edits: ${unnecessary.join(', ')}` : ''}`) : boundedFailure(run),
    };
  } catch (error) {
    if (error instanceof McpConfigurationError) throw error;
    return {
      id: trial.id, task: trial.task.id, condition: trial.condition, repetition: trial.repetition,
      status: 'infrastructure-failed', success: false, requirementsPassed: 0, requirementsTotal: 1,
      requirementViolations: 1, unnecessaryEdits: 0, changedFiles: [], steps: 0,
      ...(V4_PROTOCOLS[manifest.protocol.id] ? { mcpToolCalls: 0, mcpToolsUsed: [], usedMcpRetrieval: false } : {}),
      usage: { inputTokens: null, cachedInputTokens: null, uncachedInputTokens: null, outputTokens: null, reasoningTokens: null },
      latencyMs: 0, humanIntervention: 1, patchDigest: null, failure: error.message,
    };
  } finally {
    if (codexHome) rmSync(codexHome, { recursive: true, force: true });
    rmSync(projectDir, { recursive: true, force: true });
  }
}

function median(values) {
  const usable = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!usable.length) return null;
  const middle = Math.floor(usable.length / 2);
  return usable.length % 2 ? usable[middle] : (usable[middle - 1] + usable[middle]) / 2;
}

export function aggregateTrials(manifest, trials) {
  const aggregate = {};
  for (const condition of manifest.conditions) {
    const group = trials.filter(trial => trial.condition === condition);
    aggregate[condition] = {
      runs: group.length,
      completedRuns: group.filter(trial => trial.status === 'completed').length,
      infrastructureFailures: group.filter(trial => trial.status === 'infrastructure-failed').length,
      timedOut: group.filter(trial => trial.status === 'timed-out').length,
      agentFailures: group.filter(trial => trial.status === 'agent-failed').length,
      successes: group.filter(trial => trial.success).length,
      failures: group.filter(trial => !trial.success).length,
      requirementViolations: group.reduce((sum, trial) => sum + trial.requirementViolations, 0),
      unnecessaryEdits: group.reduce((sum, trial) => sum + trial.unnecessaryEdits, 0),
      medianSteps: median(group.map(trial => trial.steps)),
      medianUncachedInputTokens: median(group.map(trial => trial.usage.uncachedInputTokens)),
      medianLatencyMs: median(group.map(trial => trial.latencyMs)),
    };
  }
  return aggregate;
}

function reduction(targeted, baseline) {
  if (!Number.isFinite(targeted) || !Number.isFinite(baseline) || baseline <= 0) return null;
  return ((baseline - targeted) / baseline) * 100;
}

export function decidePromotion(manifest, aggregate) {
  const taskOnly = aggregate['task-only'];
  const full = aggregate['context-pack'];
  const targeted = aggregate['targeted-packet'];
  if ([taskOnly, full, targeted].some(value => value.runs !== manifest.tasks.length * manifest.protocol.repetitions)) {
    return { status: 'incomplete', reasons: ['The frozen 27-run matrix is incomplete.'] };
  }
  const infrastructureFailures = taskOnly.infrastructureFailures + full.infrastructureFailures + targeted.infrastructureFailures;
  if (infrastructureFailures > 0) {
    return { status: 'incomplete', reasons: [`${infrastructureFailures} trial(s) ended in infrastructure failure; promotion requires observations from every frozen trial.`] };
  }
  const reasons = [];
  const nonInferior = targeted.failures <= Math.min(taskOnly.failures, full.failures) + manifest.promotion.nonInferiorityFailures;
  if (!nonInferior) reasons.push('Targeted context exceeded the frozen failure non-inferiority margin.');
  const requirementsSafe = targeted.requirementViolations <= taskOnly.requirementViolations
    && targeted.requirementViolations <= full.requirementViolations;
  if (!requirementsSafe) reasons.push('Targeted context introduced additional requirement violations.');
  const editsSafe = targeted.unnecessaryEdits <= taskOnly.unnecessaryEdits
    && targeted.unnecessaryEdits <= full.unnecessaryEdits;
  if (!editsSafe) reasons.push('Targeted context introduced additional unnecessary edits.');
  const reductions = {
    uncachedInputTokens: reduction(targeted.medianUncachedInputTokens, full.medianUncachedInputTokens),
    steps: reduction(targeted.medianSteps, full.medianSteps),
    latency: reduction(targeted.medianLatencyMs, full.medianLatencyMs),
  };
  const successGain = targeted.successes > full.successes;
  const costGain = Object.values(reductions).some(value => value != null && value >= manifest.promotion.minimumMedianReductionPercent);
  if (!successGain && !costGain) reasons.push('Targeted context produced neither a success gain nor the frozen 15% median cost reduction versus the context pack.');
  if (nonInferior && requirementsSafe && editsSafe && (successGain || costGain)) {
    reasons.push(successGain ? 'Targeted context gained at least one success versus the context pack.' : 'Targeted context met the frozen median cost-reduction threshold.');
    return { status: 'promote', reasons, reductions };
  }
  return { status: 'reject', reasons, reductions };
}

function increase(candidate, baseline) {
  if (!Number.isFinite(candidate) || !Number.isFinite(baseline) || baseline <= 0) return null;
  return ((candidate - baseline) / baseline) * 100;
}

/**
 * The v2 promotion rule (docguard.symbol-map#FR-008), comparing
 * `context-pack-symbols` with `context-pack`. No regression: at most one more
 * failed trial, no more requirement violations or unnecessary edits, and median
 * uncached input tokens and steps each at most 5% higher. Benefit: more
 * successes, or a median reduction of at least 15% in steps or latency on the
 * navigation-bound tasks. Default-on needs both; `--symbols` stays available
 * with no regression; a regression means the feature is not released.
 */
export function decideSymbolPromotion(manifest, aggregate, navigationAggregate) {
  const { candidate: c, baseline: b, noRegression, benefit } = manifest.promotion;
  const cand = aggregate[c];
  const base = aggregate[b];
  const expected = manifest.tasks.length * manifest.protocol.repetitions;
  if (manifest.conditions.some(condition => aggregate[condition]?.runs !== expected)) {
    return { status: 'incomplete', reasons: [`The frozen ${expected * manifest.conditions.length}-run matrix is incomplete.`] };
  }
  const infrastructureFailures = manifest.conditions.reduce((n, condition) => n + aggregate[condition].infrastructureFailures, 0);
  if (infrastructureFailures > 0) {
    return { status: 'incomplete', reasons: [`${infrastructureFailures} trial(s) ended in infrastructure failure; the decision requires every frozen trial.`] };
  }
  const reasons = [];
  const increases = {
    uncachedInputTokens: increase(cand.medianUncachedInputTokens, base.medianUncachedInputTokens),
    steps: increase(cand.medianSteps, base.medianSteps),
  };
  const checks = [
    [cand.failures <= base.failures + noRegression.maxAdditionalFailures, 'The symbol map added more than one failed trial.'],
    [cand.requirementViolations <= base.requirementViolations + noRegression.maxAdditionalRequirementViolations, 'The symbol map added requirement violations.'],
    [cand.unnecessaryEdits <= base.unnecessaryEdits + noRegression.maxAdditionalUnnecessaryEdits, 'The symbol map added unnecessary edits.'],
    [increases.uncachedInputTokens == null || increases.uncachedInputTokens <= noRegression.maxMedianIncreasePercent.uncachedInputTokens, 'Median uncached input tokens rose more than 5%.'],
    [increases.steps == null || increases.steps <= noRegression.maxMedianIncreasePercent.steps, 'Median steps rose more than 5%.'],
  ];
  for (const [ok, reason] of checks) if (!ok) reasons.push(reason);
  const regression = reasons.length > 0;
  const navCand = navigationAggregate[c];
  const navBase = navigationAggregate[b];
  const reductions = {
    steps: reduction(navCand.medianSteps, navBase.medianSteps),
    ...(benefit.measures.includes('uncachedInputTokens')
      ? { uncachedInputTokens: reduction(navCand.medianUncachedInputTokens, navBase.medianUncachedInputTokens) }
      : {}),
    latency: reduction(navCand.medianLatencyMs, navBase.medianLatencyMs),
  };
  const successGain = benefit.successGainQualifies && cand.successes > base.successes;
  const costGain = benefit.measures.some(measure => reductions[measure] != null && reductions[measure] >= benefit.minimumMedianReductionPercent);
  const label = c === 'mcp-retrieval' ? 'MCP retrieval' : 'The symbol map';
  if (regression) return { status: 'not-released', reasons, reductions, increases };
  if (successGain || costGain) {
    reasons.push(successGain ? `${label} gained at least one success with no regression.` : `${label} met the frozen 15% median reduction on navigation-bound tasks with no regression.`);
    return { status: 'promote', reasons, reductions, increases };
  }
  reasons.push(c === 'mcp-retrieval'
    ? 'No regression, but no predeclared benefit.'
    : 'No regression, but no predeclared benefit: the section stays behind --symbols.');
  return { status: 'opt-in', reasons, reductions, increases };
}

export function buildResult(manifest, fixtureSummaries, trials, executableVersion) {
  const aggregate = aggregateTrials(manifest, trials);
  // v2, v3, and v4 share the extended result format; only protocolId differs.
  const v2 = Boolean(SYMBOL_PROTOCOLS[manifest.protocol.id] || V4_PROTOCOLS[manifest.protocol.id]);
  let navigationAggregate = null;
  if (v2) {
    const navigation = new Set(manifest.tasks.filter(task => task.navigationBound).map(task => task.id));
    navigationAggregate = aggregateTrials(manifest, trials.filter(trial => navigation.has(trial.task)));
  }
  const decision = v2 ? decideSymbolPromotion(manifest, aggregate, navigationAggregate) : decidePromotion(manifest, aggregate);
  return {
    $schema: v2 ? RESULT_SCHEMA_V2 : RESULT_SCHEMA,
    schemaVersion: v2 ? 2 : 1,
    core: {
      protocolId: manifest.protocol.id,
      manifestDigest: sha256(stableJson(manifest)),
      harnessDigest: sha256(readFileSync(fileURLToPath(import.meta.url))),
      analysisDigest: sha256(readFileSync(fileURLToPath(import.meta.url))),
      selectorDigest: sha256(readFileSync(TASK_SELECTOR)),
      fixtureDigests: Object.fromEntries(fixtureSummaries.map(item => [item.id, item.fixtureDigest])),
      trialOrder: orderedTrials(manifest).map(trial => trial.id),
      aggregate,
      ...(v2 ? { navigationAggregate } : {}),
      decision,
    },
    observations: {
      generatedAt: new Date().toISOString(),
      environment: { platform: process.platform, arch: process.arch, node: process.version, codex: executableVersion },
      trials: orderedTrials(manifest).map(({ id }) => trials.find(trial => trial.id === id)),
    },
  };
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

async function runMatrix(manifest, fixtureSummaries, options) {
  const executable = options.executable;
  const versionResult = runFile(executable, ['--version'], { cwd: REPO_ROOT });
  if (versionResult.status !== 0) throw new Error(`Codex CLI unavailable: ${versionResult.stderr}`);
  const version = versionResult.stdout.trim();
  if (!version.includes(manifest.protocol.model.cliVersion)) throw new Error(`Frozen CLI version ${manifest.protocol.model.cliVersion} required; found ${version}`);
  // Pre-flight check before launching any trial: verify MCP registration matches each condition.
  for (const condition of manifest.conditions) {
    assertTrialMcpConfiguration(condition, buildCodexExecArgs(manifest, { condition, task: manifest.tasks[0], repetition: 1 }, REPO_ROOT, 'preflight'));
  }
  const checkpointPath = `${options.out}.checkpoint`;
  const prior = existsSync(checkpointPath) ? readJson(checkpointPath) : { manifestDigest: sha256(stableJson(manifest)), trials: [] };
  if (prior.manifestDigest !== sha256(stableJson(manifest))) throw new Error('Checkpoint belongs to a different manifest.');
  const byId = new Map(prior.trials.map(trial => [trial.id, trial]));
  const pending = orderedTrials(manifest).filter(trial => !byId.has(trial.id));
  let next = 0;
  const workers = Array.from({ length: Math.min(options.concurrency, pending.length) }, async () => {
    while (next < pending.length) {
      const trial = pending[next++];
      process.stderr.write(`[r7] start ${trial.id}\n`);
      const result = await runTrial(manifest, trial, executable);
      byId.set(result.id, result);
      writeJson(checkpointPath, { manifestDigest: prior.manifestDigest, trials: [...byId.values()] });
      process.stderr.write(`[r7] ${result.success ? 'pass' : result.status} ${trial.id} (${result.latencyMs}ms)\n`);
    }
  });
  await Promise.all(workers);
  const result = buildResult(manifest, fixtureSummaries, [...byId.values()], version);
  writeJson(options.out, result);
  rmSync(checkpointPath, { force: true });
  return result;
}

function defaultCodexBin() {
  if (process.env.CODEX_BIN) return process.env.CODEX_BIN;
  for (const candidate of [
    '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex',
    '/Applications/ChatGPT.app/Contents/Resources/codex',
  ]) {
    if (existsSync(candidate)) return candidate;
  }
  return 'codex';
}

export function buildSmokeMcpPrompt() {
  return [
    'Use the DocGuard MCP tool `docguard_search_docs` with query "smoke sentinel token" and scope "canonical".',
    'Do not edit any files. Reply concisely with the exact sentinel token returned from docs-canonical/ARCHITECTURE.md.',
  ].join('\n');
}

export async function runSmokeMcp(manifest, options) {
  if (!V4_PROTOCOLS[manifest.protocol.id]) {
    throw new Error('--smoke-mcp requires --protocol v4.');
  }
  const executable = options.executable;
  const versionResult = runFile(executable, ['--version'], { cwd: REPO_ROOT });
  if (versionResult.status !== 0) {
    return {
      status: 'unavailable',
      codexVersion: null,
      exitCode: versionResult.status,
      mcpToolCalls: 0,
      mcpToolsUsed: [],
      usedMcpRetrieval: false,
      failure: boundedFailure(versionResult),
    };
  }
  const codexVersion = versionResult.stdout.trim();
  const smokeDir = makeTempDir('docguard-v4-smoke-');
  let codexHome = null;
  try {
    writeFileSync(join(smokeDir, '.docguard.json'), JSON.stringify({ projectName: 'smoke-demo', profile: 'starter', version: '0.5' }));
    mkdirSync(join(smokeDir, 'docs-canonical'), { recursive: true });
    writeFileSync(
      join(smokeDir, 'docs-canonical', 'ARCHITECTURE.md'),
      '# Architecture\n\n## Smoke Sentinel\n\nThe verification token is smoke-mcp-sentinel-42.\n',
    );
    for (const args of [['init', '-q', '-b', 'main'], ['add', '-A'], ['commit', '-q', '-m', 'smoke fixture']]) {
      const r = runFile('git', args, { cwd: smokeDir, env: FIXED_GIT_ENV });
      if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${r.stderr}`);
    }
    const env = { ...process.env };
    if (manifest.protocol.isolatedCodexHome) {
      codexHome = makeTempDir('docguard-smoke-codex-home-');
      const sourceAuth = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'auth.json');
      if (existsSync(sourceAuth)) cpSync(sourceAuth, join(codexHome, 'auth.json'));
      env.CODEX_HOME = codexHome;
    }
    const prompt = buildSmokeMcpPrompt();
    const args = buildCodexExecArgs(
      manifest,
      { condition: 'mcp-retrieval', task: manifest.tasks[0], repetition: 1 },
      smokeDir,
      prompt,
    );
    assertTrialMcpConfiguration('mcp-retrieval', args);
    const run = await runCodex(executable, args, { cwd: smokeDir, env, timeoutMs: 60000 });
    const events = parseJsonl(run.stdout);
    const usage = mcpUsageFromEvents(events);
    return {
      status: run.status === 0 && usage.usedMcpRetrieval ? 'ok' : run.status === 0 ? 'completed-without-mcp' : 'failed',
      codexVersion,
      exitCode: run.status,
      timedOut: Boolean(run.timedOut),
      ...usage,
      failure: run.status === 0 ? null : boundedFailure(run),
    };
  } finally {
    if (codexHome) rmSync(codexHome, { recursive: true, force: true });
    rmSync(smokeDir, { recursive: true, force: true });
  }
}

export function parseArgs(argv) {
  const options = { run: false, smokeMcp: false, out: null, protocol: 'v1', concurrency: 3, executable: defaultCodexBin() };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--run') options.run = true;
    else if (argv[i] === '--smoke-mcp') options.smokeMcp = true;
    else if (argv[i] === '--protocol' && PROTOCOL_PATHS[argv[i + 1]]) options.protocol = argv[++i];
    else if (argv[i] === '--out' && argv[i + 1]) options.out = resolve(argv[++i]);
    else if (argv[i] === '--concurrency' && argv[i + 1]) options.concurrency = Number(argv[++i]);
    else if (argv[i] === '--codex' && argv[i + 1]) options.executable = resolve(argv[++i]);
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  if (options.smokeMcp && options.protocol !== 'v4') {
    throw new Error('--smoke-mcp requires --protocol v4');
  }
  if (!Number.isInteger(options.concurrency) || options.concurrency < 1 || options.concurrency > 6) throw new Error('--concurrency must be an integer from 1 to 6');
  options.out ??= PROTOCOL_RESULTS[options.protocol];
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const manifest = loadManifest(PROTOCOL_PATHS[options.protocol]);
  if (options.smokeMcp) {
    const smoke = await runSmokeMcp(manifest, options);
    console.log(JSON.stringify(smoke, null, 2));
    return;
  }
  const fixtures = verifyFixtures(manifest);
  if (!options.run) {
    console.log(JSON.stringify({ status: 'validated', protocol: manifest.protocol.id, trials: orderedTrials(manifest).length, fixtures }, null, 2));
    return;
  }
  const result = await runMatrix(manifest, fixtures, options);
  console.log(JSON.stringify({ status: result.core.decision.status, aggregate: result.core.aggregate, decision: result.core.decision, out: relative(process.cwd(), options.out) }, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
}
