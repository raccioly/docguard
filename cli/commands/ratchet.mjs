/**
 * The ratchet gate (specs/115-ratchet-gate).
 *
 * A thin layer over the data `ci` already computes: the score, the blocking
 * findings and each validator's failures (total minus passed) may not get
 * worse than a committed ratchet file. It runs no second analysis.
 *
 * Two baselines, two jobs. `.docguard.baseline.json` (the finding baseline)
 * hides each known finding and fails on new ones. `.docguard-ratchet.json`
 * (the ratchet file) holds totals and fails when a total gets worse. Use the
 * finding baseline to start gating new findings; use the ratchet to promise
 * that nothing gets worse while old findings are paid down.
 *
 * Exit codes: 0 nothing got worse, 1 something got worse, 2 an input could not
 * be read or compared.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, relative, resolve, isAbsolute } from 'node:path';
import { runGuardInternal } from './guard.mjs';
import { runScoreInternal } from './score.mjs';
import { buildReadinessAssessment } from '../assessment.mjs';
import { safeWrite } from '../writers/generate-io.mjs';
import { resolveStatePath, STATE_FILES } from '../shared-state-paths.mjs';

export const RATCHET_FILE = '.docguard-ratchet.json';
export const EXCEPTIONS_FILE = '.docguard-ratchet-exceptions.json';
const CLI_VERSION = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf-8')).version;
const EXIT = { ok: 0, worse: 1, unreadable: 2 };

/**
 * The totals a ratchet compares, from the data `ci` computes.
 * @implements docguard.ratchet-gate#FR-001
 */
export function ratchetSnapshot({ score, blockingFindings, validators }) {
  const byKey = {};
  for (const v of validators || []) {
    if (!v?.key || v.status === 'skipped') continue;
    const failures = Math.max(0, (Number(v.total) || 0) - (Number(v.passed) || 0));
    byKey[v.key] = { failures, ...(v.volatile ? { volatile: v.volatile } : {}) };
  }
  return {
    schemaVersion: 1,
    docguardVersion: CLI_VERSION,
    score: Number(score) || 0,
    blockingFindings: Number(blockingFindings) || 0,
    validators: Object.fromEntries(Object.entries(byKey).sort(([a], [b]) => a.localeCompare(b))),
  };
}

/** Run guard and score as `ci` does, and take the totals. */
export function currentSnapshot(projectDir, config) {
  const guardData = runGuardInternal(projectDir, config);
  const scoreData = runScoreInternal(projectDir, config);
  const assessment = buildReadinessAssessment(guardData, scoreData, { threshold: 0, thresholdMet: true, failOnWarning: false, failOnInconclusive: false });
  return ratchetSnapshot({ score: scoreData.score, blockingFindings: assessment.blockingFindings, validators: guardData.validators });
}

function validSnapshot(value) {
  return value && typeof value === 'object' && value.schemaVersion === 1 && typeof value.docguardVersion === 'string'
    && Number.isFinite(value.score) && Number.isFinite(value.blockingFindings)
    && value.validators && typeof value.validators === 'object' && !Array.isArray(value.validators)
    && Object.values(value.validators).every(v => v && Number.isInteger(v.failures) && v.failures >= 0);
}

function realAncestor(targetPath) {
  let current = targetPath;
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  try { return realpathSync(current); } catch { return current; }
}

/**
 * A file argument must stay inside the project: `ratchet --update` writes to it.
 * @implements docguard.ratchet-gate#FR-009
 */
export function insideProject(projectDir, file) {
  const rootAbs = resolve(projectDir);
  const targetAbs = resolve(rootAbs, String(file));
  const rel = relative(rootAbs, targetAbs);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return false;
  try {
    const rootReal = realpathSync(rootAbs);
    const parentReal = realAncestor(dirname(targetAbs));
    const parentRel = relative(rootReal, parentReal);
    if (parentRel.startsWith('..') || isAbsolute(parentRel)) return false;
    let stat = null;
    try { stat = lstatSync(targetAbs); } catch (err) {
      if (err?.code !== 'ENOENT') return false;
    }
    if (stat && stat.isSymbolicLink()) {
      let targetReal;
      try { targetReal = realpathSync(targetAbs); } catch { return false; }
      const targetRel = relative(rootReal, targetReal);
      if (!targetRel || targetRel.startsWith('..') || isAbsolute(targetRel)) return false;
    }
  } catch { /* projectDir may not exist in pure unit tests */ }
  return true;
}

/** Why the ratchet arguments cannot be used, or null. */
export function ratchetArgumentProblem(projectDir, flags) {
  for (const [flag, value] of [['--ratchet', typeof flags.ratchet === 'string' ? flags.ratchet : null], ['--base-baseline', flags.baseBaseline], ['--exceptions', flags.exceptions]]) {
    if (value && !insideProject(projectDir, value)) return `${flag} ${value} is outside the project; ratchet files stay inside it`;
  }
  if (flags.base && String(flags.base).startsWith('-')) return `--base ${flags.base} starts with "-", which git would read as an option`;
  return null;
}

function parse(text, label) {
  try {
    const value = JSON.parse(text);
    return validSnapshot(value) ? { value, error: null } : { value: null, error: `${label} is not a ratchet file (schemaVersion 1 with score, blockingFindings and validators)` };
  } catch (error) { return { value: null, error: `${label} is not valid JSON: ${error.message}` }; }
}

/**
 * The ratchet to compare with: `--base-baseline <file>`, the ratchet file as
 * committed at `--base <ref>` (so a push compares with the previous commit), or
 * the working file. Also the working file, when it is a different source.
 * @implements docguard.ratchet-gate#FR-004
 */
function stateCounterpart(relPath) {
  for (const spec of [STATE_FILES.ratchet, STATE_FILES.ratchetExceptions, STATE_FILES.baseline]) {
    if (relPath === spec.canonical) return spec.legacy;
    if (relPath === spec.legacy) return spec.canonical;
  }
  return null;
}

export function readRatchetSources(projectDir, { file = null, base = null, baseBaseline = null } = {}) {
  const effectiveFile = file || resolveStatePath(projectDir, 'ratchet').rel;
  const working = existsSync(resolve(projectDir, effectiveFile))
    ? parse(readFileSync(resolve(projectDir, effectiveFile), 'utf8'), effectiveFile)
    : { value: null, error: `${effectiveFile} does not exist; run \`docguard ratchet --update\` and commit it` };
  if (baseBaseline) {
    let targetBaseline = baseBaseline;
    if (!existsSync(resolve(projectDir, targetBaseline))) {
      const alt = stateCounterpart(targetBaseline);
      if (alt && existsSync(resolve(projectDir, alt))) targetBaseline = alt;
    }
    if (!existsSync(resolve(projectDir, targetBaseline))) return { base: { value: null, error: `${baseBaseline} does not exist` }, working, label: baseBaseline };
    return { base: parse(readFileSync(resolve(projectDir, targetBaseline), 'utf8'), targetBaseline), working, label: targetBaseline };
  }
  if (base) {
    let baseRel = effectiveFile;
    let text;
    try {
      text = execFileSync('git', ['show', '--end-of-options', `${base}:${baseRel}`], { cwd: projectDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000, maxBuffer: 8 * 1024 * 1024 });
    } catch {
      const alt = !file || file === STATE_FILES.ratchet.canonical || file === STATE_FILES.ratchet.legacy
        ? stateCounterpart(baseRel)
        : null;
      if (alt) {
        try {
          text = execFileSync('git', ['show', '--end-of-options', `${base}:${alt}`], { cwd: projectDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000, maxBuffer: 8 * 1024 * 1024 });
          baseRel = alt;
        } catch {
          return { base: { value: null, error: `${effectiveFile} could not be read at ${base} (unknown ref, or the file was not committed there)` }, working, label: `${effectiveFile}@${base}` };
        }
      } else {
        return { base: { value: null, error: `${effectiveFile} could not be read at ${base} (unknown ref, or the file was not committed there)` }, working, label: `${effectiveFile}@${base}` };
      }
    }
    return { base: parse(text, `${baseRel}@${base}`), working, label: `${baseRel}@${base}` };
  }
  return { base: working, working: null, label: effectiveFile };
}

/**
 * Exceptions: the lowest accepted value, with a reason, per target (`score`,
 * `blockingFindings`, or a validator key).
 * @implements docguard.ratchet-gate#FR-006
 */
export function readExceptions(projectDir, file = null, required = false) {
  let effectiveFile = file || resolveStatePath(projectDir, 'ratchetExceptions').rel;
  let path = resolve(projectDir, effectiveFile);
  if (!existsSync(path)) {
    const alt = stateCounterpart(effectiveFile);
    if (alt && existsSync(resolve(projectDir, alt))) {
      effectiveFile = alt;
      path = resolve(projectDir, effectiveFile);
    }
  }
  if (!existsSync(path)) return required ? { entries: [], error: `${effectiveFile} does not exist` } : { entries: [], error: null };
  let raw;
  try { raw = JSON.parse(readFileSync(path, 'utf8')); } catch (error) { return { entries: [], error: `${effectiveFile} is not valid JSON: ${error.message}` }; }
  const list = Array.isArray(raw?.exceptions) ? raw.exceptions : null;
  if (!list) return { entries: [], error: `${effectiveFile} must hold { "exceptions": [ { "target", "accept", "reason" } ] }` };
  const bad = list.filter(e => !e || typeof e.target !== 'string' || !Number.isFinite(e.accept) || typeof e.reason !== 'string' || e.reason.trim().length < 10);
  if (bad.length) return { entries: [], error: `${effectiveFile}: every exception needs a target, a numeric accept and a reason of at least 10 characters` };
  return { entries: list.map(e => ({ target: e.target, accept: e.accept, reason: e.reason.trim() })), error: null };
}

/**
 * Compare two snapshots under the seven rules.
 * @implements docguard.ratchet-gate#FR-002
 * @implements docguard.ratchet-gate#FR-003
 * @implements docguard.ratchet-gate#FR-005
 * @implements docguard.ratchet-gate#FR-007
 */
export function compareRatchet(base, current, { exceptions = [], gate = [] } = {}) {
  if (base.docguardVersion !== current.docguardVersion) {
    return { status: 'unreadable', reason: `the ratchet was written by DocGuard ${base.docguardVersion} and this is ${current.docguardVersion}; rules change between versions, so run \`docguard ratchet --update\` first and commit the result`, regressions: [], volatile: [], exceptions: [] };
  }
  const regressions = [];
  const volatile = [];
  const used = [];
  const excepted = (target, value, worse) => {
    const e = exceptions.find(x => x.target === target);
    if (!e) return false;
    const ok = worse === 'lower' ? value >= e.accept : value <= e.accept;
    if (ok) used.push(e);
    return ok;
  };
  if (current.score < base.score && !excepted('score', current.score, 'lower')) regressions.push({ target: 'score', base: base.score, current: current.score });
  if (current.blockingFindings > base.blockingFindings && !excepted('blockingFindings', current.blockingFindings, 'higher')) regressions.push({ target: 'blockingFindings', base: base.blockingFindings, current: current.blockingFindings });
  for (const [key, v] of Object.entries(current.validators)) {
    const before = base.validators[key]?.failures ?? 0;
    if (v.failures <= before) continue;
    const change = { target: key, base: before, current: v.failures };
    if (v.volatile && !gate.includes(key)) { volatile.push({ ...change, volatile: v.volatile }); continue; }
    if (!excepted(key, v.failures, 'higher')) regressions.push(change);
  }
  // A validator the base records and this run does not have would hide its failures: turning one off is worse,
  // unless an exception for it says why (docguard.ratchet-gate#FR-003).
  for (const [key, v] of Object.entries(base.validators)) {
    if (current.validators[key]) continue;
    const change = { target: key, base: v.failures, current: null, missing: true, message: `validator ${key} no longer runs` };
    if (v.volatile && !gate.includes(key)) { volatile.push({ ...change, volatile: v.volatile }); continue; }
    const e = exceptions.find(x => x.target === key);
    if (e) used.push(e); else regressions.push(change);
  }
  return { status: regressions.length ? 'worse' : 'ok', reason: null, regressions, volatile, exceptions: exceptions.filter(e => used.includes(e)) };
}

/** Evaluate the ratchet for a `ci` run; returns the result and its exit code. */
export function evaluateRatchet(projectDir, config, current, flags) {
  const file = typeof flags.ratchet === 'string' ? flags.ratchet : resolveStatePath(projectDir, 'ratchet').rel;
  const problem = ratchetArgumentProblem(projectDir, flags);
  if (problem) return { status: 'unreadable', reason: problem, file, regressions: [], volatile: [], exceptions: [], volatileValidators: [], notes: [], exitCode: EXIT.unreadable };
  const sources = readRatchetSources(projectDir, { file, base: flags.base || null, baseBaseline: flags.baseBaseline || null });
  // docguard.ratchet-gate#FR-004: without a base, a pull request can lower the file it is compared with.
  const notes = !flags.base && !flags.baseBaseline && process.env.CI
    ? [`no --base was given, so this run compares with ${file} as it is in this checkout, which the change itself can lower; in a pull request pass --base <target branch ref>`]
    : [];
  const exceptions = readExceptions(projectDir, flags.exceptions || resolveStatePath(projectDir, 'ratchetExceptions').rel, Boolean(flags.exceptions));
  const gate = Array.isArray(config?.ratchet?.gate) ? config.ratchet.gate : [];
  const volatileKeys = Object.entries(current.validators).filter(([, v]) => v.volatile).map(([key, v]) => ({ key, volatile: v.volatile, gated: gate.includes(key) }));
  const unreadable = reason => ({ status: 'unreadable', reason, file: sources.label, regressions: [], volatile: [], exceptions: [], volatileValidators: volatileKeys, notes, exitCode: EXIT.unreadable });
  if (sources.base.error) return unreadable(sources.base.error);
  if (exceptions.error) return unreadable(exceptions.error);
  const result = compareRatchet(sources.base.value, current, { exceptions: exceptions.entries, gate });
  // Rule 4: with a base, the committed ratchet file may not be lowered either.
  if (result.status !== 'unreadable' && sources.working?.value && (flags.base || flags.baseBaseline)) {
    const lowered = compareRatchet(sources.base.value, { ...sources.working.value, docguardVersion: sources.base.value.docguardVersion }, { exceptions: exceptions.entries, gate });
    for (const r of lowered.regressions) result.regressions.push({ ...r, target: `${r.target} (in ${file})`, lowered: true });
    // A validator removed from the committed file lowers it too, even one that is not gated.
    for (const v of lowered.volatile.filter(x => x.missing)) result.regressions.push({ ...v, target: `${v.target} (in ${file})`, lowered: true });
    if (result.regressions.length) result.status = 'worse';
  }
  return { ...result, file: sources.label, volatileValidators: volatileKeys, notes, exitCode: EXIT[result.status] };
}

/** Print a ratchet result. */
export function printRatchet(result) {
  const head = { ok: '✅ Ratchet: nothing got worse', worse: '❌ Ratchet: worse than the baseline', unreadable: '⚠️  Ratchet: could not compare' }[result.status];
  console.log(`\n${head} (${result.file})`);
  if (result.reason) console.log(`  ${result.reason}`);
  for (const r of result.regressions) console.log(`  ${r.target}: ${r.missing ? `${r.message} (it had ${r.base} failure(s))` : `${r.base} → ${r.current}`}${r.lowered ? ' (the committed ratchet file was lowered)' : ''}`);
  for (const note of result.notes || []) console.log(`  note: ${note}`);
  for (const e of result.exceptions) console.log(`  exception: ${e.target} accepted at ${e.accept} — ${e.reason}`);
  for (const v of result.volatile) console.log(`  not gated (${v.volatile}-dependent): ${v.target} ${v.missing ? 'no longer runs' : `${v.base} → ${v.current}`}`);
  if (result.volatileValidators.length) {
    console.log(`  Depend on the ${[...new Set(result.volatileValidators.map(v => v.volatile))].join(' or ')}: ${result.volatileValidators.map(v => `${v.key} (${v.volatile}${v.gated ? ', gated by ratchet.gate' : ''})`).join(', ')}`);
  }
}

/**
 * `docguard ratchet --update [--ratchet <file>]` writes the current totals;
 * `docguard ratchet` compares, as `ci --ratchet` does.
 * @implements docguard.ratchet-gate#FR-008
 */
export function runRatchet(projectDir, config, flags) {
  const file = typeof flags.ratchet === 'string' ? flags.ratchet : resolveStatePath(projectDir, 'ratchet').rel;
  const problem = ratchetArgumentProblem(projectDir, flags);
  if (problem) {
    if (flags.format === 'json') console.log(JSON.stringify({ command: 'ratchet', status: 'unreadable', reason: problem, exitCode: EXIT.unreadable }, null, 2));
    else console.error(`Error: ${problem}`);
    process.exitCode = EXIT.unreadable;
    return;
  }
  const current = currentSnapshot(projectDir, config);
  if (flags.update) {
    safeWrite(resolve(projectDir, file), `${JSON.stringify(current, null, 2)}\n`);
    if (flags.format === 'json') console.log(JSON.stringify({ command: 'ratchet', status: 'WRITTEN', file, snapshot: current }, null, 2));
    else console.log(`Wrote ${file}: score ${current.score}, ${current.blockingFindings} blocking finding(s), ${Object.keys(current.validators).length} validator(s). Commit it.`);
    return;
  }
  const result = evaluateRatchet(projectDir, config, current, flags);
  if (flags.format === 'json') console.log(JSON.stringify({ command: 'ratchet', ...result, snapshot: current }, null, 2));
  else printRatchet(result);
  process.exitCode = result.exitCode;
}
