/**
 * CI Command — Single command for CI/CD pipelines
 * Uses runGuardInternal directly (no subprocess) for reliability.
 *
 * Exit codes:
 *   0 = All pass, score meets threshold
 *   1 = Guard errors or score below threshold
 *   2 = Guard warnings only
 *
 * v0.33: each run appends one line to `.docguard/history.jsonl` (score,
 * grade, commit, guard counts) so `docguard score --trend` can show the
 * trajectory. Opt out with `--no-history`. The append is silent-on-failure —
 * recording history must never fail the pipeline it records.
 */

import { evaluateRatchet, printRatchet, ratchetSnapshot } from './ratchet.mjs';
import { c } from '../shared.mjs';
import { runGuardInternal } from './guard.mjs';
import { runScoreInternal } from './score.mjs';
import { appendHistory } from '../writers/history.mjs';
import { getHeadInfo, isGitRepo } from '../shared-git.mjs';
import { buildReadinessAssessment } from '../assessment.mjs';
import { guardExitDecision } from '../enforcement.mjs';
import { readFileSync } from 'node:fs';
import { resolveStatePath } from '../shared-state-paths.mjs';

const CLI_VERSION = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf-8')).version;

/**
 * Per-code evidence for `docguard policy`: how often each code fired after
 * the baseline, and the enforcement level it had when it did.
 * @implements docguard.enforcement-ladder#FR-005
 */
function codeEvidence(findings) {
  const codes = {};
  for (const f of findings || []) {
    if (!f.code) continue;
    const entry = codes[f.code] ||= { n: 0, level: f.effectiveSeverity || f.severity };
    entry.n++;
  }
  return codes;
}

/** @implements docguard.ratchet-gate#FR-010 */
export function runCI(projectDir, config, flags) {
  // docguard.ratchet-gate#FR-010: one gate per run. With --ratchet the exit answers only "did anything get worse",
  // so a flag that would set the exit another way is refused rather than ignored.
  if (flags.ratchet) {
    const clash = [flags.threshold ? '--threshold' : null, flags.failOnWarning ? '--fail-on-warning' : null, flags.failOnInconclusive ? '--fail-on-inconclusive' : null].filter(Boolean);
    if (clash.length) {
      const message = `--ratchet cannot be combined with ${clash.join(', ')}: with --ratchet the exit code says only whether a total got worse. Run them as separate steps.`;
      if (flags.format === 'json') process.stdout.write(`${JSON.stringify({ status: 'ERROR', error: message, exitCode: 2 }, null, 2)}\n`);
      else console.error(`Error: ${message}`);
      process.exitCode = 2;
      return;
    }
  }
  if (flags.threshold !== undefined && flags.threshold !== true) {
    const rawThreshold = String(flags.threshold).trim();
    if (!/^\d+$/.test(rawThreshold)) {
      // docguard.audit-code-fixes#FR-003: a usage error exits 1. Exit 2 means "warnings only" for ci.
      const message = `--threshold must be a non-negative integer; got "${flags.threshold}"`;
      if (flags.format === 'json') process.stdout.write(`${JSON.stringify({ status: 'ERROR', error: message, exitCode: 1 }, null, 2)}\n`);
      else console.error(`Error: ${message}`);
      process.exitCode = 1;
      return;
    }
  }
  const threshold = parseInt(flags.threshold || '0', 10);
  const failOnWarning = flags.failOnWarning || false;
  const failOnInconclusive = flags.failOnInconclusive || false;
  const isJson = flags.format === 'json';

  if (!isJson) {
    console.log(`${c.bold}🔄 DocGuard CI — ${config.projectName}${c.reset}`);
    console.log(`${c.dim}   Directory: ${projectDir}${c.reset}`);
    if (threshold > 0) console.log(`${c.dim}   Score threshold: ${threshold}${c.reset}`);
    console.log('');
  }

  // ── Run guard (internal — no subprocess) ──
  const guardData = runGuardInternal(projectDir, config);
  // Severity-aware effective counts (M2): `guard` gates on these, so `ci`
  // must too — a severity=low demotion or severity=high escalation has to
  // produce the same verdict from both commands.
  const hasErrors = guardData.effectiveErrors > 0;
  const hasWarnings = guardData.effectiveWarnings > 0;

  // ── Get score ──
  const scoreData = runScoreInternal(projectDir, config);

  // The exit code answers "does the pipeline stop". It cannot answer "is there
  // work to do, and whose". A green-but-escalating run and a green-and-silent
  // run exit 0 alike, so `ci` reports the split beside the verdict rather than
  // letting a consumer infer "nothing to look at" from the exit code.
  // `unclassified` = a legacy string-only validator that carries no channel.
  const ciFindings = guardData.findings || [];
  const dispositionCounts = {
    act: ciFindings.filter(f => f.disposition === 'act').length,
    escalate: ciFindings.filter(f => f.disposition === 'escalate').length,
    unclassified: ciFindings.filter(f => f.disposition !== 'act' && f.disposition !== 'escalate').length,
  };

  // Status reflects EVERY gate, not just guard (L3): a threshold or
  // --fail-on-warning failure exits 1 and must not be recorded as PASS in
  // history or the JSON consumers parse.
  const thresholdMet = threshold <= 0 || scoreData.score >= threshold;
  const assessment = buildReadinessAssessment(guardData, scoreData, {
    threshold,
    thresholdMet,
    failOnWarning,
    failOnInconclusive,
  });
  const status = assessment.status === 'BLOCKED'
    ? 'FAIL'
    : assessment.status === 'ATTENTION' ? 'WARN' : 'PASS';
  // Exit code follows `status` exactly — one derivation, no drift between what history/JSON record and what
  // the pipeline does. The JSON carries it (docguard.field-report-fixes#FR-011).
  // --warnings-exit-zero: warnings only exit 0, as with guard (a non-blocking hook line).
  const exitCode = status === 'FAIL' ? 1 : status === 'WARN' ? (flags.warningsExitZero ? 0 : 2) : 0;
  const outcome = status === 'FAIL' ? 'blocked' : status === 'WARN' ? 'warnings' : 'pass';
  // docguard.ratchet-gate#FR-001: with --ratchet the exit answers "did anything get worse" (0, 1, or 2 for an
  // input that cannot be compared), from the totals this run already computed.
  const ratchet = flags.ratchet
    ? evaluateRatchet(projectDir, config, ratchetSnapshot({ score: scoreData.score, blockingFindings: assessment.blockingFindings, validators: guardData.validators }), flags)
    : null;

  // ── Record history (unless opted out) ──
  if (!flags.noHistory) {
    const git = isGitRepo(projectDir) ? getHeadInfo(projectDir) : null;
    appendHistory(projectDir, {
      timestamp: new Date().toISOString(),
      commit: git ? git.commit.slice(0, 12) : null,
      score: scoreData.score,
      grade: scoreData.grade,
      errors: guardData.errors,
      warnings: guardData.warnings,
      baselineSuppressed: guardData.baselineSuppressed || 0,
        checkCoverage: guardData.checkCoverage,
      passed: guardData.passed,
      total: guardData.total,
      status,
      docguardVersion: CLI_VERSION,
      codes: codeEvidence(guardData.findings),
      verdicts: { ...(guardData.verdicts?.counts || {}), gaps: guardData.verdicts?.gaps?.length || 0 },
    });
  }

  // ── Output ──
  if (isJson) {
    const result = {
      project: config.projectName,
      profile: config.profile || 'standard',
      projectType: config.projectType || 'unknown',
      scoreKind: scoreData.scoreKind,
      assurance: scoreData.assurance,
      score: scoreData.score,
      grade: scoreData.grade,
      guard: {
        passed: guardData.passed,
        total: guardData.total,
        status: guardData.status,
        baselineSuppressed: guardData.baselineSuppressed || 0,
        dispositionCounts,
        validators: guardData.validators.filter(v => v.status !== 'skipped'),
      },
      threshold,
      thresholdMet,
      status,
      exitCode: ratchet ? ratchet.exitCode : exitCode,
      outcome,
      // docguard.lifecycle-visibility#FR-006: every cause that blocks, beside `outcome`.
      blockedBy: assessment.blockedBy,
      assessment,
      ...(ratchet ? { ratchet } : {}),
      timestamp: new Date().toISOString(),
    };
    // Machine output must survive a pipe: stdout.write + natural exit, never
    // console.log + process.exit (>8 KB payloads truncate mid-flush — same
    // class as the guard --format json bug fixed in v0.28).
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } else {
    // Text output
    // A guard run that exits 4 (a check that applies examined nothing, or did not decide) says
    // BLOCKED, as guard does, never PASS beside a blocked readiness line.
    const guardBlocked = !hasErrors && guardExitDecision(guardData, { failOnInconclusive }).exitCode === 4;
    const guardStatus = hasErrors
      ? `${c.red}❌ FAIL${c.reset}`
      : guardBlocked
      ? `${c.red}⛔ BLOCKED${c.reset}`
      : hasWarnings
      ? `${c.yellow}⚠️  WARN${c.reset}`
      : `${c.green}✅ PASS${c.reset}`;

    console.log(`  ${c.bold}Guard:${c.reset}  ${guardStatus}  (${guardData.passed}/${guardData.total})`);
    if (dispositionCounts.act > 0 || dispositionCounts.escalate > 0) {
      const parts = [];
      if (dispositionCounts.act > 0) parts.push(`${c.cyan}${dispositionCounts.act} to fix${c.reset}${c.dim}`);
      if (dispositionCounts.escalate > 0) parts.push(`${c.yellow}${dispositionCounts.escalate} to review${c.reset}${c.dim}`);
      console.log(`  ${c.dim}        ${parts.join(' · ')}${c.reset}${c.dim} (fix = DocGuard names the correction; review = the judgment is yours)${c.reset}`);
    }
    if (guardData.baselineSuppressed > 0) {
      console.log(`  ${c.dim}📋 ${guardData.baselineSuppressed} pre-existing finding(s) suppressed by the committed baseline${c.reset}`);
    }
    console.log(`  ${c.bold}Structural Maturity:${c.reset}  ${scoreData.score}/100 (${scoreData.grade})`);

    if (threshold > 0) {
      console.log(`  ${c.bold}Threshold:${c.reset}  ${thresholdMet ? `${c.green}✅ ≥${threshold}` : `${c.red}❌ <${threshold}`}${c.reset}`);
    }

    const readinessColor = assessment.status === 'READY' ? c.green : assessment.status === 'ATTENTION' ? c.yellow : c.red;
    console.log(`  ${c.bold}Readiness:${c.reset}  ${readinessColor}${c.bold}${assessment.status}${c.reset}`);
    console.log(`  ${c.dim}${assessment.summary}${c.reset}`);
    // docguard.lifecycle-visibility#FR-005: warnings that pass without a gate are named with the two ratchet steps.
    const baseState = resolveStatePath(projectDir, 'baseline');
    if (assessment.advisoryFindings > 0 && !failOnWarning && !baseState.exists) {
      console.log(`  ${c.yellow}To make warnings gate:${c.reset} ${c.dim}run \`docguard guard --update-baseline\` and commit ${baseState.rel}, then run \`docguard ci --fail-on-warning\`: existing warnings stay accepted and a new one fails. Exit 2 means warnings, not gated.${c.reset}`);
    }

    if (ratchet) printRatchet(ratchet);
    console.log('');
  }

  process.exitCode = ratchet ? ratchet.exitCode : exitCode;
}
