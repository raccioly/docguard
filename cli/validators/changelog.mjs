/**
 * Changelog Validator — Checks CHANGELOG.md has an [Unreleased] section,
 * follows Keep a Changelog format, and (per STANDARD.md) that staged code
 * changes are accompanied by a CHANGELOG update.
 *
 * The `[Unreleased]` label is read through the registry (spec 104 FR-012):
 * `## [Não lançado]` or `## [Sin publicar]` under `docs.language`, a
 * `docs.labelAliases` entry, or `<!-- docguard:heading unreleased -->` under the
 * heading. English is unchanged.
 *
 * @implements docguard.document-languages#FR-012
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import { mkFinding, resultFromFindings } from '../findings.mjs';
import { contractFields } from '../shared-result-contract.mjs';
import { acceptedFormsHint, unreleasedState, unsupportedEntry } from '../shared-labels.mjs';
import { documentLanguage } from '../shared-doc-language.mjs';
import { codePathPattern } from '../shared-languages.mjs';

// One language list for every scanner (specs/107-language-registry): every programming language.
const CODE_EXT_RE = codePathPattern([], { flags: '' });

/** Return staged file paths (relative to repo root), or null if git is unavailable. */
function getStagedFiles(projectDir) {
  try {
    const out = execFileSync('git', ['diff', '--cached', '--name-only'], {
      cwd: projectDir,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.split('\n').map(s => s.trim()).filter(Boolean);
  } catch {
    return null; // not a git repo, or git not installed
  }
}

/**
 * Whether Changelog's kind of check belongs to the project. It always does:
 * every project has a release history, and a project that keeps none yet is
 * told to start one, not excused.
 * @implements docguard.strict-by-default#FR-006
 */
export function applies() {
  return { applies: true, evidence: 'every project has a release history that a changelog records' };
}

function changelogContract(config, performed, found) {
  const path = config.requiredFiles?.changelog || 'CHANGELOG.md';
  return contractFields({
    performed, found, ran: `checked the structure of ${path}${performed > 2 ? ' and the staged changes' : ''}`,
    decide: applies,
    empty: () => ({
      emptyCause: 'needs-declaration',
      note: `Changelog found no ${path}, so it checked no [Unreleased] section and no version heading.`,
      howToConfigure: `Create ${path} with a "## [Unreleased]" section and one "## [x.y.z] - YYYY-MM-DD" heading per release (Keep a Changelog); \`docguard init\` writes the file, and \`requiredFiles.changelog\` in .docguard.json names a different path.`,
    }),
  });
}

// v0.29: migrated to structured findings (CHG001–CHG003). Messages are
// byte-identical to the legacy strings; the `fixes` array is preserved for
// the fix applier.
export function validateChangelog(projectDir, config) {
  const findings = [];
  const fixes = [];
  const notSupported = [];
  let passed = 0;
  let total = 0;

  const changelogPath = resolve(projectDir, config.requiredFiles.changelog);
  if (!existsSync(changelogPath)) {
    // Structure validator catches missing files
    return { name: 'changelog', ...resultFromFindings([], { passed: 0, total: 0 }), fixes, ...changelogContract(config, 0, false) };
  }

  const content = readFileSync(changelogPath, 'utf-8');

  // Check for [Unreleased] section. A language with no built-in set cannot tell
  // a missing section from one written in that language: the file is listed as
  // not judged, never reported as missing (spec 104 FR-011).
  const labels = documentLanguage(config, config.requiredFiles.changelog);
  const state = unreleasedState(content, labels);
  if (state === 'unsupported') {
    notSupported.push(unsupportedEntry(config.requiredFiles.changelog, ['unreleased'], labels));
  } else {
    total++;
    if (state === 'present') {
      passed++;
    } else {
      findings.push(mkFinding({
        code: 'CHG001',
        validator: 'changelog',
        severity: 'warn',
        message: 'CHANGELOG.md: missing [Unreleased] section — fix with `docguard fix --write`' + acceptedFormsHint('unreleased', labels),
        location: config.requiredFiles.changelog,
        suggestion: { kind: 'fix', text: 'Insert an [Unreleased] section', command: 'docguard fix --write' },
      }));
      fixes.push({ type: 'insert-changelog-unreleased', file: config.requiredFiles.changelog, summary: 'insert [Unreleased] section' });
    }
  }

  // Check it follows Keep a Changelog format (at least has ## headers)
  total++;
  const hasVersionHeaders = /^## \[/m.test(content);
  if (hasVersionHeaders) {
    passed++;
  } else {
    findings.push(mkFinding({
      code: 'CHG002',
      validator: 'changelog',
      severity: 'warn',
      message: 'CHANGELOG.md: no version sections found (expected ## [version] format)',
      location: config.requiredFiles.changelog,
      suggestion: { kind: 'review', text: 'Adopt Keep a Changelog format: ## [version] - YYYY-MM-DD headers' },
    }));
  }

  // Per STANDARD.md: if there are staged CODE changes, CHANGELOG.md should be
  // updated in the same commit. Only assessed when git is available AND there
  // are staged code changes (otherwise the check is not applicable).
  const staged = getStagedFiles(projectDir);
  if (staged && staged.length > 0) {
    const changelogName = basename(config.requiredFiles.changelog);
    const stagedCode = staged.filter(f => CODE_EXT_RE.test(f));
    const changelogStaged = staged.some(f => basename(f) === changelogName);

    if (stagedCode.length > 0) {
      total++;
      if (changelogStaged) {
        passed++;
      } else {
        findings.push(mkFinding({
          code: 'CHG003',
          validator: 'changelog',
          severity: 'warn',
          message: `${stagedCode.length} code file(s) staged but ${changelogName} is not — add a CHANGELOG entry for this change`,
          location: config.requiredFiles.changelog,
          suggestion: { kind: 'fix', text: `Describe the staged change under [Unreleased] in ${changelogName}, then stage it` },
        }));
      }
    }
  }

  return {
    name: 'changelog',
    ...resultFromFindings(findings, { passed, total }),
    fixes,
    ...changelogContract(config, total, findings.length > 0),
    ...(notSupported.length ? { unexaminedDocuments: notSupported } : {}),
  };
}
