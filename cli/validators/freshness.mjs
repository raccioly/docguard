/**
 * Freshness Validator — Identify documentation review tasks from code history.
 * Uses git history to compare when docs were last modified vs when code was last changed.
 * 
 * This is a repository-wide review heuristic, not proof of semantic drift.
 *
 * FRS005 counts added DRIFT lines with Drift's own rules (cli/shared-drift.mjs).
 * @implements docguard.calibrated-finding-channels#FR-022
 * @implements docguard.agent-instruction-role#FR-003
 * @implements docguard.agent-instruction-role#FR-005
 * @implements docguard.recorded-document-reviews#FR-006
 */

import { existsSync, readdirSync, readFileSync, lstatSync } from 'node:fs';
import { resolve, join, extname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildIgnoreFilter, loadDocguardIgnore, DEFAULT_IGNORE_DIRS, relPosix } from '../shared-ignore.mjs';
import { fileKind } from '../shared-file-kind.mjs';
// FR-005: the shared helper, not a private copy of `git rev-parse`.
import { gitMetadataStatus, isShallowRepository, unreadableGitApplicability, getLastCommitDate as _sharedGetLastCommitDate } from '../shared-git.mjs';
import { recordGap } from '../observations.mjs';
import { DRIFT_COMMENT, driftReadsPath } from '../shared-drift.mjs';
import { agentInstructionDocs } from '../shared-agent-instructions.mjs';
import { contractFields } from '../shared-result-contract.mjs';
import { recordedReviewSignals, recordedReviewDate, laterDate } from '../scanners/recorded-review-signals.mjs';
import { CODE_EXTENSIONS as LANGUAGE_CODE_EXTENSIONS } from '../shared-languages.mjs';

// One language list for every scanner (specs/107-language-registry): every programming language.
const CODE_EXTS = [...LANGUAGE_CODE_EXTENSIONS];
const CODE_PATHS = CODE_EXTS.map(ext => `*${ext}`);

function pathFilter(dir, config) {
  const ignored = buildIgnoreFilter([...(config.ignore || []), ...loadDocguardIgnore(dir)]);
  return path => path === '..' || path.startsWith('../') ||
    path.split('/').some(part => part === '.local' || DEFAULT_IGNORE_DIRS.has(part)) || ignored(path);
}

function safeExistingPath(dir, abs) {
  try {
    let current = dir;
    for (const part of relPosix(dir, abs).split('/')) {
      current = join(current, part);
      if (lstatSync(current).isSymbolicLink()) return false;
    }
    return true;
  } catch { return false; }
}

// Unlike a stat-based walk, this never follows a symlink into private/outside data.
function collectDocs(dir, config, ignored) {
  const files = new Set();
  function add(path, recurse = false) {
    if (typeof path !== 'string') return;
    const abs = resolve(dir, path);
    const rel = relPosix(dir, abs);
    if (ignored(rel)) return;
    try {
      if (!safeExistingPath(dir, abs)) return;
      const stat = lstatSync(abs);
      if (stat.isFile()) files.add(rel);
      else if (recurse && stat.isDirectory()) {
        for (const entry of readdirSync(abs, { withFileTypes: true })) {
          if (entry.name.startsWith('.')) continue;
          // A backup-named document (`ARCHITECTURE copy.md`) or one below an archive folder is not reviewed as a
          // document, and a nested checkout is another project's (specs/100-file-kinds D6).
          const child = relPosix(dir, join(abs, entry.name));
          if (fileKind(child, config, { asDirectory: entry.isDirectory(), root: resolve(dir), kinds: ['backup', 'nested-checkout'] }).kind !== 'own') continue;
          if (entry.isDirectory() || extname(entry.name).toLowerCase() === '.md') add(join(rel, entry.name), true);
        }
      }
    } catch { /* Missing/unreadable docs are handled by structural validators. */ }
  }
  add('docs-canonical', true);
  // Additional homes are opt-in: inferred doc directories are not review policy.
  for (const path of Array.isArray(config.docs?.dirs) ? config.docs.dirs : []) add(path, true);
  for (const file of config.requiredFiles?.canonical || []) add(file, true);
  // docguard.agent-instruction-role#FR-003: every authored agent-instruction
  // document; pointers are reviewed through their target, vendored copies by
  // their upstream (PSR005 checks that the copy is unchanged).
  for (const doc of agentInstructionDocs(dir, config).docs) {
    if (!doc.pointer && !doc.vendored) add(doc.path);
  }
  for (const [file, spec] of Object.entries(config.documentTypes || {})) {
    if (spec?.category === 'canonical') add(file, true);
  }
  add('ROADMAP.md');
  // Changelog and deviation logs have their own review signals below.
  const tracking = [config.requiredFiles?.changelog || 'CHANGELOG.md', config.requiredFiles?.driftLog || 'DRIFT-LOG.md']
    .map(path => relPosix(dir, resolve(dir, path)));
  return [...files].filter(file => !tracking.includes(file)).sort();
}

// `_sharedGetLastCommitDate` is imported statically above; if unavailable, `getLastGitDate()` falls back safely.

/**
 * Read the `<!-- docguard:last-reviewed YYYY-MM-DD -->` header from a doc file.
 * Returns the parsed Date when present, null otherwise (file missing, header
 * absent, or date unparseable). The header is the authoritative review date
 * — it represents an explicit human review action that `git log` cannot see
 * (e.g., the reviewer read the file, confirmed it still matches reality, and
 * stamped the header without touching content, so there is no commit to find).
 */
export function readLastReviewedDate(absPath) {
  try {
    const content = readFileSync(absPath, 'utf-8');
    const m = content.match(/<!--\s*docguard:last-reviewed\s+(\d{4}-\d{2}-\d{2})\s*-->/);
    if (!m) return null;
    const d = new Date(m[1] + 'T00:00:00Z');
    if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== m[1]) return null;
    // Reject future-dated headers. A typo'd or copy-pasted future date (e.g.
    // 2030-01-01) would otherwise make a genuinely stale doc look "fresh"
    // forever — its age goes negative and "commits since" rounds to zero. A
    // review can't legitimately have happened in the future, so we ignore the
    // header and fall back to the real git date (UTC calendar days).
    if (d.getTime() > Date.now()) return null;
    return d;
  } catch {
    return null;
  }
}

/**
 * Read the `<!-- docguard:status <value> -->` marker (draft | review | approved
 * | living | active | deprecated | historical | superseded). Returns the lowercased value, or null. Used by the uncommitted-doc
 * check (Bug #6): a doc the agent generated this session and marked `approved`
 * has an explicit currency signal even before it's committed.
 */
function readDocStatus(absPath) {
  try {
    const content = readFileSync(absPath, 'utf-8');
    let fence = null;
    for (const line of content.split('\n')) {
      const marker = line.match(/^\s{0,3}(`{3,}|~{3,})/);
      if (fence) {
        if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length
          && line.slice(marker[0].length).trim() === '') fence = null;
        continue;
      }
      if (marker) { fence = marker[1]; continue; }
      const m = line.match(/^\s*<!--\s*docguard:status\s+([a-z]+)\s*-->\s*$/i);
      if (m) return m[1].toLowerCase();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Get the last git commit date for a file.
 * Returns null if the file isn't tracked or git isn't available.
 */
function getLastGitDate(filePath, dir) {
  // Prefer the shared-git --follow-aware path when available (v0.13+ default).
  // Fall back to inline implementation if the import failed at module load —
  // this guarantees the validator never throws a ReferenceError even in
  // environments where ESM resolution is broken.
  if (_sharedGetLastCommitDate) {
    try {
      return _sharedGetLastCommitDate(dir, filePath);
    } catch {
      // fall through to inline
    }
  }
  // Inline pre-v0.13 implementation — works without rename detection, but
  // is guaranteed to not throw a "not defined" error.
  try {
    const result = execFileSync(
      'git',
      ['log', '-1', '--format=%aI', '--', `:(literal)${filePath}`],
      { cwd: dir, encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] }
    ).trim();
    return result ? new Date(result) : null;
  } catch {
    return null;
  }
}

/**
 * Resolve last author-date per path in ONE git invocation.
 * Falls back per missing path via getLastGitDate (e.g., merge-only commits or untracked).
 */
function batchLastGitDates(dir, filePaths) {
  const unique = [...new Set(filePaths.map(p => String(p).replace(/\\/g, '/')).filter(Boolean))];
  if (unique.length === 0) return new Map();
  try {
    const out = execFileSync(
      'git',
      ['log', '--relative', '--format=%x1e%aI', '--name-only', '-z', '--no-renames', '--',
        ...unique.map(p => `:(literal)${p}`)],
      { cwd: dir, encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 }
    );
    const dates = new Map();
    const wanted = new Set(unique);
    for (const record of out.split('\x1e').slice(1)) {
      const parts = record.split('\0');
      const iso = (parts[0] || '').trim();
      if (!iso) continue;
      let parsed = null;
      for (let i = 1; i < parts.length; i++) {
        const name = parts[i].trim().replace(/\\/g, '/');
        if (!name || !wanted.has(name) || dates.has(name)) continue;
        parsed ??= new Date(iso);
        if (!Number.isNaN(parsed.getTime())) dates.set(name, parsed);
      }
      if (dates.size === wanted.size) break;
    }
    return dates;
  } catch {
    return null;
  }
}

/**
 * Read committed source changes once, including additions and deletions.
 * Paginates via `--skip` / `--max-count` so large histories never overflow `maxBuffer`.
 */
export function getCodeHistory(dir, ignored, { pageSize = 500 } = {}) {
  const commits = [];
  let skip = 0;
  for (;;) {
    const out = execFileSync('git',
      ['log', `--skip=${skip}`, `--max-count=${pageSize}`, '--format=%x1e%H%x00%aI%x00%cI', '--name-only', '-z', '--no-renames', '--',
        ...CODE_PATHS, ':(exclude).local/**', ':(exclude)**/.local/**'],
      { cwd: dir, encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 });
    const records = out.split('\x1e').slice(1);
    for (const record of records) {
      const [hash, authorDate, commitDate, ...names] = record.split('\0');
      const paths = names.map(name => name.replace(/^\n/, '')).filter(name =>
        name && CODE_EXTS.includes(extname(name)) && !ignored(name));
      if (paths.length) commits.push({ hash, date: new Date(authorDate), since: new Date(commitDate), paths });
    }
    if (records.length < pageSize) break;
    skip += records.length;
  }
  return commits;
}

/**
 * Documents staged in the commit currently being checked.
 *
 * A pre-commit hook runs guard against the very change being made, so a doc the
 * author is updating right now was still being reported "review due" — the work
 * the finding asks for is in the index (field report: AGENTS.md flagged while
 * staged). Returns POSIX-relative paths; empty when git is unavailable.
 */
function getStagedPaths(dir) {
  try {
    const out = execFileSync('git', ['diff', '--cached', '--name-only', '-z'],
      { cwd: dir, encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] });
    return new Set(out.split('\0').filter(Boolean));
  } catch {
    return new Set();
  }
}

/**
 * Get total number of commits in the repo.
 */
function getTotalCommits(dir) {
  try {
    return parseInt(execFileSync('git', ['rev-list', '--count', 'HEAD'], {
      cwd: dir, encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe']
    }).trim()) || 0;
  } catch {
    return 0;
  }
}

/**
 * Evaluate review signals against repository-wide code history.
 */
export function validateFreshness(dir, config) {
  const results = [];

  const git = gitMetadataStatus(dir);
  results.facts = { git }; // read by freshnessContract, so it asks Git nothing a second time
  if (git.status === 'unreadable') {
    // docguard.unreadable-git-metadata#FR-002: could not run, not "no matches".
    results.push({ status: 'skip', prerequisite: unreadableGitApplicability(git), message: unreadableGitApplicability(git).reason });
    return results;
  }
  if (git.status !== 'ok') {
    results.push({
      status: 'skip',
      message: 'Not a git repository — freshness check skipped',
    });
    return results;
  }

  const totalCommits = getTotalCommits(dir);
  results.facts.commits = totalCommits;
  if (totalCommits < 3) {
    results.facts.shallow = isShallowRepository(dir);
    results.push({
      status: 'skip',
      message: `Only ${totalCommits} commits — freshness check needs ≥3 commits${results.facts.shallow ? ' (this checkout is a shallow clone)' : ''}`,
      ...(results.facts.shallow ? { historyUnavailable: true } : {}),
    });
    // Spec 095's signals are facts (no review record, an unreadable reviews
    // file, a reference measured against a review point), not history
    // heuristics, so a young repository still gets them.
    results.push(...recordedReviewSignals(dir, config, { ignored: pathFilter(dir, config), docFiles: [], results }));
    return withDispositions(results);
  }

  // ── 1. Check each canonical doc's last update vs latest code commit ──
  const ignored = pathFilter(dir, config);
  const docFiles = collectDocs(dir, config, ignored);
  results.facts.docs = docFiles.length;
  let history;
  try { history = getCodeHistory(dir, ignored); } catch (err) {
    recordGap({ operation: 'git log', cause: err?.code || 'git-failed', scope: { count: 1 } });
    return [{ status: 'skip', message: 'Code history unavailable — freshness check skipped' }];
  }
  const latestCodeDate = history[0]?.date || null;
  const counts = new Map();
  const getCodeCommitsSince = date => {
    const key = date.toISOString();
    if (!counts.has(key)) counts.set(key, history.filter(commit => commit.since >= date).length);
    return counts.get(key);
  };

  // Hand-set review triggers, not fitted values. If either is ever derived
  // from observed feedback, it MUST be fitted against a strictly proper
  // scoring rule — see docguard.calibrated-finding-channels#FR-018.
  const REVIEW_THRESHOLD_DAYS = 30; // Repository-wide trigger, not proof of drift
  const WARNING_THRESHOLD_COMMITS = 10; // Repository-wide review trigger

  const stagedPaths = getStagedPaths(dir);
  const changelogConfigPath = config.requiredFiles?.changelog || 'CHANGELOG.md';
  const changelogRel = relPosix(dir, resolve(dir, changelogConfigPath));
  const driftConfigPath = config.requiredFiles?.driftLog || 'DRIFT-LOG.md';
  const driftRel = relPosix(dir, resolve(dir, driftConfigPath));
  let batchDates;
  const resolveGitDate = (filePath, normRel) => {
    if (batchDates === undefined) {
      batchDates = batchLastGitDates(dir, [...docFiles, changelogRel, driftRel]);
    }
    const key = String(normRel || filePath).replace(/\\/g, '/');
    if (batchDates && batchDates.has(key)) return batchDates.get(key);
    return getLastGitDate(filePath, dir);
  };

  // docguard.agent-instruction-role#FR-005: a pointer has no content of its
  // own to go stale; its target's review covers it.
  for (const doc of agentInstructionDocs(dir, config).docs) {
    if (!doc.pointer || ignored(doc.path)) continue;
    results.push({ status: 'skip', doc: doc.path, message: doc.pointer.target
      ? `${doc.path} points to ${doc.pointer.target}; reviewed through it`
      : `${doc.path} only points at a file outside the repository's instructions; no reviewed target, nothing here carries its instructions` });
  }

  for (const docFile of docFiles) {
    const docPath = resolve(dir, docFile);
    if (!existsSync(docPath)) continue;
    // Being edited in this very commit is the strongest possible freshness
    // signal; a repository-wide commit count cannot override it.
    if (stagedPaths.has(relPosix(dir, docPath))) {
      results.push({ status: 'skip', doc: docFile,
        message: `${docFile} is staged in this change — review not due; the document is being updated now` });
      continue;
    }
    const docStatus = readDocStatus(docPath);
    if (['historical', 'superseded', 'deprecated'].includes(docStatus)) {
      results.push({ status: 'skip', doc: docFile,
        message: `${docFile} is marked ${docStatus} — currentness review not applicable; historical accuracy is not verified` });
      continue;
    }

    // Prefer the explicit `<!-- docguard:last-reviewed YYYY-MM-DD -->` header
    // over the git commit date. A reviewer who reads a doc and stamps the
    // header without changing content has signaled "I confirmed this is still
    // current" — git log cannot see that signal, so it would falsely flag the
    // doc as stale despite the explicit review. Fall back to git log only when
    // the header is absent. Symmetric with the ALCOA+ "review metadata present"
    // check in score.mjs, which reads the same header.
    // A recorded review (spec 095) is a review too: the later of it and the marker.
    const reviewedDate = laterDate(readLastReviewedDate(docPath), recordedReviewDate(dir, docFile));
    const docDate = reviewedDate || resolveGitDate(docFile, relPosix(dir, docPath));
    if (!docDate) {
      // File exists but has no freshness signal (not in git, no last-reviewed).
      // Bug #6: an agent that generated the doc THIS session and stamped it
      // `<!-- docguard:status approved -->` has signaled it's intentionally
      // current. In the generate-then-fill flow the human hasn't committed yet,
      // so the "uncommitted" warning is noise — suppress it for approved docs.
      if (docStatus === 'approved') {
        results.push({
          status: 'pass',
          message: `${docFile} is marked approved (not yet committed; author signal, not semantic verification)`,
        });
        continue;
      }
      // State BOTH satisfiers — the warning used to mention only committing, so
      // an agent that can stamp a marker but not commit was left guessing.
      results.push({
        status: 'warn',
        code: 'FRS001',
        doc: docFile,
        message: `${docFile} exists but is not yet committed to git — review due: no dated review signal. After reviewing intent and implementation, commit it or add a <!-- docguard:last-reviewed YYYY-MM-DD --> marker.`,
      });
      continue;
    }

    // Check how many code commits happened since this doc was last updated.
    // A `last-reviewed` HEADER is day-granular and signals "I reviewed this ON
    // this day" — so it covers commits made that same day. Counting from
    // midnight would flag a doc as stale on the very day it was genuinely
    // reviewed whenever >10 code commits also landed that day (a heavy-dev day),
    // undermining the explicit-review signal this validator otherwise honors.
    // Advance a header date to end-of-day so only commits on LATER days count.
    // Git fallback dates are real timestamps and are used as-is.
    const sinceDate = reviewedDate
      ? new Date(reviewedDate.getTime() + 24 * 60 * 60 * 1000 - 1000)
      : docDate;
    const codeCommitsSince = getCodeCommitsSince(sinceDate);

    if (codeCommitsSince >= WARNING_THRESHOLD_COMMITS) {
      results.push({
        status: 'warn',
        code: 'FRS002',
        doc: docFile,
        message: `${docFile} — review due: ${codeCommitsSince} code commits since last doc update/review (${docDate.toISOString().split('T')[0]}); repository-wide heuristic, not evidence this document is stale`,
      });
      continue;
    }

    // Check age vs latest code commit
    if (latestCodeDate) {
      const daysDiff = Math.floor((latestCodeDate - docDate) / (1000 * 60 * 60 * 24));
      if (daysDiff > REVIEW_THRESHOLD_DAYS) {
        results.push({
          status: 'warn',
          code: 'FRS003',
          doc: docFile,
          message: `${docFile} — review due: last updated ${daysDiff} days before latest code change; repository-wide heuristic, not evidence this document is stale`,
        });
        continue;
      }
    }

    results.push({
      status: 'pass',
      message: `${docFile} — no review due by the repository-wide history heuristic; not proof the document is fresh (not semantic verification)`,
    });
  }

  // ── 2. Check CHANGELOG.md was updated in the last 5 code commits ──
  const changelogPath = resolve(dir, changelogRel);
  if (!ignored(changelogRel) && safeExistingPath(dir, changelogPath)
    && !['historical', 'superseded', 'deprecated'].includes(readDocStatus(changelogPath))) {
    if (stagedPaths.has(changelogRel)) {
      results.push({ status: 'skip', doc: config.requiredFiles?.changelog || 'CHANGELOG.md',
        message: `${config.requiredFiles?.changelog || 'CHANGELOG.md'} is staged in this change — review not due; the document is being updated now` });
    } else {
      const changelogDate =
        readLastReviewedDate(changelogPath) ||
        resolveGitDate(config.requiredFiles?.changelog || 'CHANGELOG.md', changelogRel);
      if (changelogDate && latestCodeDate) {
        const daysDiff = Math.floor((latestCodeDate - changelogDate) / (1000 * 60 * 60 * 24));
        if (daysDiff > 7) {
          results.push({
            status: 'warn',
            code: 'FRS004',
            doc: config.requiredFiles?.changelog || 'CHANGELOG.md',
            message: `${config.requiredFiles?.changelog || 'CHANGELOG.md'} — review due: last updated ${daysDiff} days before latest code change; verify whether release notes are needed`,
          });
        } else {
          results.push({
            status: 'pass',
            message: `${config.requiredFiles?.changelog || 'CHANGELOG.md'} — no review due by the history heuristic (not semantic verification)`,
          });
        }
      }
    }
  }

  // ── 3. Check DRIFT-LOG.md was updated if there are DRIFT comments ──
  const driftPath = resolve(dir, driftRel);
  if (history.length && !ignored(driftRel) && safeExistingPath(dir, driftPath)
    && !['historical', 'superseded', 'deprecated'].includes(readDocStatus(driftPath))) {
    if (stagedPaths.has(driftRel)) {
      results.push({ status: 'skip', doc: config.requiredFiles?.driftLog || 'DRIFT-LOG.md',
        message: `${config.requiredFiles?.driftLog || 'DRIFT-LOG.md'} is staged in this change — review not due; the document is being updated now` });
    } else {
      const driftDate = resolveGitDate(config.requiredFiles?.driftLog || 'DRIFT-LOG.md', driftRel);
      // Check for recent DRIFT comments ADDED to code. The old approach piped
      // `git log --all -p | grep -c DRIFT:`, which counted DRIFT: on removed
      // lines, unchanged context, and every branch (`--all`) — wildly inflating
      // the count and depending on `grep`. Here we read the last-5-commits diff
      // for the current branch and count only ADDED lines (`+`, not the `+++`
      // file header) that introduce a DRIFT comment, in a file Drift reads and in
      // Drift's comment form: a `// DRIFT:` inside a test's string fixture is not
      // a deviation to log (spec 013 FR-022).
      try {
        const diff = execFileSync(
          'git',
          ['log', '-5', '-p', '--src-prefix=a/', '--dst-prefix=b/', '--', ...[...new Set(history.slice(0, 5).flatMap(commit => commit.paths))]
            .map(path => `:(literal)${path}`)],
          { cwd: dir, encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] }
        );
        let file = null;
        let driftCount = 0;
        for (const l of diff.split('\n')) {
          if (l.startsWith('+++ ')) file = l.startsWith('+++ b/') ? l.slice(6) : null;
          else if (file && /^\+(?!\+\+)/.test(l) && DRIFT_COMMENT.test(l) && driftReadsPath(file, config)) driftCount++;
        }
        if (driftCount > 0 && driftDate) {
          const codeCommitsSince = getCodeCommitsSince(driftDate);
          if (codeCommitsSince > 3) {
            results.push({
              status: 'warn',
              code: 'FRS005',
              doc: config.requiredFiles?.driftLog || 'DRIFT-LOG.md',
              message: `${config.requiredFiles?.driftLog || 'DRIFT-LOG.md'} — review due: ${driftCount} added DRIFT comment lines found in recent commits; verify whether deviations are already recorded`,
            });
          }
        }
      } catch { /* skip */ }
    }
  }

  // ── 4. Recorded reviews and per-reference staleness (spec 095) ──
  results.push(...recordedReviewSignals(dir, config, { ignored, docFiles, results }));

  // Every warning here is an ESCALATION: a history signal whose judgement
  // belongs to the reader. That is a separate question from how sure the
  // detector is of what it counted.
  //
  // FRS002-FRS005 count commits, days, and added DRIFT lines read directly
  // from Git. Those quantities are facts, so the detector is certain of its
  // observation and reports confidence 'high'; only the inference to
  // staleness is uncertain, and `disposition: 'escalate'` is what carries
  // that. Labelling the whole finding low-confidence — as this adapter did
  // for every warning uniformly — told the reader DocGuard might have
  // miscounted, which was never the claim, and made the finding reportable
  // as a suspected false positive rather than as an unmeasured one.
  //
  // FRS001 is the exception: it fires on the ABSENCE of any dated signal,
  // which an uncommitted file or a shallow clone can produce, so the
  // observation itself is uncertain and stays 'low'.
  return withDispositions(results);
}

function withDispositions(results) {
  const reported = results.map(result => result.status === 'warn' ? {
    ...result,
    confidence: result.confidence || (result.code === 'FRS001' ? 'low' : 'high'),
    disposition: result.disposition || 'escalate',
    suggestion: result.suggestion || { kind: 'review', text: 'Review this history signal against the document’s purpose and intended behavior. Confirm whether documentation or code needs a change; record a review date only after reviewing. Preserve intentional historical content.' },
  } : result);
  reported.facts = results.facts; // what the run asked Git, for freshnessContract
  return reported;
}

// ── Result contract (specs/097-strict-by-default FR-004 to FR-006, FR-021) ───
// Kept apart from the checks above: it reads their outcome and adds the fields,
// and decides nothing about a finding. An agent-instruction document that has no
// review point, or whose review no longer covers it, is a document this run did
// not examine; it is listed in `unexaminedDocuments` (see unexaminedDocuments
// below), whatever Freshness performed on the other documents.

/**
 * Whether Freshness's kind of check belongs to the project: it compares
 * documents with the repository's commit history, so it applies to a project
 * that has one. A directory outside a Git repository has no history to compare
 * with; unreadable Git metadata is undecided and counts as applying.
 * @implements docguard.strict-by-default#FR-006
 */
export function applies(dir, config = {}, facts = {}) {
  // `facts` is what the run already asked Git (validateFreshness leaves it on its result); what is missing is asked
  // once and kept in it.
  const git = (facts.git ??= gitMetadataStatus(dir));
  if (git.status === 'unreadable') return { applies: true, evidence: 'the Git metadata is unreadable, so whether the project has history is undecided' };
  if (git.status !== 'ok') return { applies: false, evidence: 'not a git repository, so there is no commit history to compare documents with' };
  return { applies: true, evidence: `a git repository with ${(facts.commits ??= getTotalCommits(dir))} commit(s)` };
}

/**
 * The contract fields of a Freshness result.
 * @param {{ performed: number, found: boolean, skipped?: Array<{ message: string }>, facts?: object }} outcome
 */
export function freshnessContract(dir, config, { performed, found, skipped = [], facts = {} }) {
  // Unreadable Git metadata is an observation gap: the result is `inconclusive` and its reason is the gap
  // (the adapter sets the applicability), so it carries no cause and no fix (spec 097 FR-005).
  if (performed === 0 && !found && (facts.git ??= gitMetadataStatus(dir)).status === 'unreadable') {
    return { performed, applies: applies(dir, config, facts) };
  }
  const documents = unexaminedDocuments(facts.unexaminedDocuments);
  return { ...resultContract(dir, config, { performed, found, skipped, facts }), ...(documents.length ? { unexaminedDocuments: documents } : {}) };
}

/**
 * The agent-instruction documents this run did not examine (spec 097 FR-021),
 * each with its cause, whether the project can be asked to resolve it
 * (`blocking`), a reason, and the step that resolves it. `performed` is not
 * touched: Freshness did examine the other documents, and each document's gap
 * is reported on its own (enforcement reads this list).
 *   needs-content      a review that establishes ownership (any review point of a root file;
 *                      a recorded review of any other) no longer covers the document: a file
 *                      it names changed past `freshness.referenceShare` since (FRS006's
 *                      condition). Always blocking.
 *   needs-declaration  no review point at all, or a non-root file whose only review point is a
 *                      marker (a vendor may have written it). Blocking for a root instruction
 *                      file only; for any other, ownership is not established, so it is listed
 *                      and never blocks.
 * Order: suspect reviews, then root files without a record, then the rest, each in path order.
 * @implements docguard.strict-by-default#FR-021
 * @param {object[]|undefined} gaps what recordedReviewSignals recorded on the run's facts
 */
export function unexaminedDocuments(gaps) {
  if (!Array.isArray(gaps)) return [];
  const rank = g => (g.cause === 'needs-content' ? 0 : g.blocking ? 1 : 2);
  const review = path => `docguard review --accept ${path} --reason "<what you checked>"`;
  return [...gaps].sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path)).map(g => {
    if (g.cause === 'needs-content') {
      return {
        path: g.path, cause: g.cause, blocking: true,
        reason: `${g.path}: its ${g.reviewPoint.date} review no longer covers it; ${g.references.map(r => `${r.path} (${Math.round(r.share * 100)}% added since)`).join(', ')}${g.more ? ` and ${g.more} more` : ''}`,
        howToConfigure: `Read ${g.path} against the code it describes, update it where it no longer holds, then record the review: ${review(g.path)}`,
      };
    }
    if (g.cause === 'history-unavailable') {
      return {
        path: g.path, cause: g.cause, blocking: false,
        reason: g.detail || `${g.path}: this checkout is a shallow clone, so the commit its review point names is not in it`,
        howToConfigure: HISTORY_FIX,
      };
    }
    if (g.blocking) {
      return {
        path: g.path, cause: g.cause, blocking: true,
        reason: `${g.path} has no review record (no docguard:last-reviewed marker and no recorded review), so nothing says it was ever checked against the code`,
        howToConfigure: `Read ${g.path} against the code it describes, update it where it no longer holds, then record the review: ${review(g.path)}`,
      };
    }
    return {
      path: g.path, cause: g.cause, blocking: false,
      reason: g.marker
        ? `${g.path} carries a docguard:last-reviewed marker (${g.marker}) but no recorded review; a tool can ship a file with its vendor's marker, so only a recorded review establishes that the project owns it`
        : `${g.path} has no review record and no install record, so DocGuard cannot tell whether the project wrote it or a tool installed it`,
      howToConfigure: `If the project wrote it, read it against the code and record the review: ${review(g.path)}. If a tool installed it, leave it to that tool.`,
    };
  });
}

const HISTORY_FIX = 'Fetch the full history: for GitHub Actions set `fetch-depth: 0` on actions/checkout, for GitLab CI set `GIT_DEPTH: 0`, or run `git fetch --unshallow`. Until then Freshness compares nothing with the code history; this does not change the exit code.';

function resultContract(dir, config, { performed, found, skipped, facts }) {
  return contractFields({
    performed, found, ran: `compared ${performed} document(s) with the code history`,
    decide: () => applies(dir, config, facts),
    empty: (decision) => {
      if (!decision.applies) return { note: 'Freshness found no Git repository, so it compared no document with a commit history.', howToConfigure: 'Nothing to configure unless the project is under version control: run `git init` and commit the documents, and Freshness compares them with the code history.' };
      const commits = (facts.commits ??= getTotalCommits(dir));
      // FR-007 (2026-11-13): a shallow clone lacks the history, which is not the project's state; a complete repository with
      // too few commits is, and keeps blocking.
      const shallow = (facts.shallow ??= isShallowRepository(dir));
      if (shallow && commits < 3) return { emptyCause: 'history-unavailable', note: `Freshness found ${commits} commit(s) because this checkout is a shallow clone, so it compared no document with the code history.`, howToConfigure: HISTORY_FIX };
      if (shallow && skipped.some(r => r.historyUnavailable)) return { emptyCause: 'history-unavailable', note: `Freshness reviewed none of this shallow clone's documents: ${skipped.map(r => r.message).join('; ')}`, howToConfigure: HISTORY_FIX };
      if (commits < 3) return { emptyCause: 'needs-content', note: `Freshness found ${commits} commit(s) and needs at least 3 to compare documents with the code history.`, howToConfigure: 'Commit the project\'s work (`git commit`); in CI, fetch the full history (for GitHub Actions, `fetch-depth: 0` on actions/checkout), because a shallow clone has too few commits.' };
      const docCount = facts.docs ?? collectDocs(dir, config, pathFilter(dir, config)).length;
      if (docCount === 0) return { emptyCause: 'needs-declaration', note: 'Freshness found no canonical document, agent-instruction file or changelog to compare with the code history.', howToConfigure: 'Write at least one canonical document, for example docs-canonical/ARCHITECTURE.md (`docguard generate` drafts it), commit it, and Freshness reports when it falls behind the code.' };
      return { emptyCause: 'needs-content', note: skipped.length ? `Freshness reviewed none of ${docCount} document(s): ${skipped.map(r => r.message).join('; ')}` : `Freshness found ${docCount} document(s) but reviewed none of them.`, howToConfigure: 'Review the documents named above, or stamp them with `<!-- docguard:last-reviewed YYYY-MM-DD -->` after reading them; a document that is staged, historical, superseded or a pointer is not reviewed in this run.' };
    },
  });
}
