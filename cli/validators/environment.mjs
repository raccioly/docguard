/**
 * @implements docguard.language-repository-coverage#FR-006
 * @implements docguard.language-repository-coverage#FR-007
 * @implements docguard.language-repository-coverage#FR-008
 * @implements docguard.fallback-language-coverage#FR-002
 * @implements docguard.fallback-language-coverage#FR-004
 */
import { docRolePath, resolveDocRole } from '../shared-doc-roles.mjs';
import { roleDocument } from '../shared-doc-role-hint.mjs';
/**
 * Environment Validator — Checks ENVIRONMENT.md docs and .env.example
 * Now respects projectTypeConfig (e.g., skip env checks for CLI tools)
 *
 * v0.29: migrated to structured findings (ENV001–ENV005). Messages are
 * byte-identical to the legacy strings — resultFromFindings derives the
 * errors/warnings arrays from the same findings, so counts, exit codes, and
 * existing tests are unaffected; guard just renders richer output.
 */

import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { describeLanguageCounts, grepEnvUsage, isSystemEnvVar, resolveSourceRoots, summarizeTiers, SYSTEM_ENV_VARS, tierFor } from '../shared-source.mjs';
import { shouldIgnore } from '../shared-ignore.mjs';
import { sectionState } from '../shared.mjs';
import { acceptedFormsHint, LANGUAGE_NOT_SUPPORTED, unsupportedEntry } from '../shared-labels.mjs';
import { documentLanguage } from '../shared-doc-language.mjs';
import { mkFinding, resultFromFindings } from '../findings.mjs';
import { contractFields } from '../shared-result-contract.mjs';

const ENV_TEMPLATE_NAMES = ['.env.example', '.env.template'];

function isWithin(projectRoot, path) {
  const rel = relative(projectRoot, path);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

/**
 * Discover repository-owned env templates at the root and package boundaries.
 * Source roots may point inside a package (for example `backend/src`), so every
 * ancestor up to the repository root is considered. `resolveSourceRoots()` also
 * contributes declared npm/pnpm workspace packages. Candidates are de-duplicated
 * before reading and rejected when ignored, outside the repository, or reached
 * through a symlink.
 */
function discoverEnvTemplates(projectDir, config) {
  const projectRoot = resolve(projectDir);
  const candidateDirs = new Set([projectRoot]);

  for (const sourceRoot of resolveSourceRoots(projectRoot, config)) {
    let current = resolve(sourceRoot);
    while (isWithin(projectRoot, current)) {
      candidateDirs.add(current);
      if (current === projectRoot) break;
      const parent = dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }

  const templates = new Set();
  for (const dir of candidateDirs) {
    for (const name of ENV_TEMPLATE_NAMES) {
      const abs = resolve(dir, name);
      const rel = relative(projectRoot, abs);
      if (!rel || !isWithin(projectRoot, abs)) continue;
      const relPosix = rel.split(sep).join('/');
      if (shouldIgnore(relPosix, config)) continue;

      let current = projectRoot;
      let safe = true;
      for (const segment of rel.split(sep)) {
        current = resolve(current, segment);
        try {
          const stat = lstatSync(current);
          if (stat.isSymbolicLink()) { safe = false; break; }
          if (current === abs && !stat.isFile()) { safe = false; break; }
        } catch {
          safe = false;
          break;
        }
      }
      if (safe) templates.add(abs);
    }
  }

  return [...templates].sort();
}

/**
 * Whether Environment's kind of check belongs to the project: it applies when
 * the project has an environment document, a `.env.example` / `.env.template`,
 * or source that reads environment variables. A project with none of the three
 * has no environment to document; a missing ENVIRONMENT.md is not the reason.
 * @implements docguard.strict-by-default#FR-006
 */
export function applies(projectDir, config = {}) {
  const envDoc = docRolePath(config, 'environment');
  if (existsSync(resolveDocRole(projectDir, config, 'environment'))) return { applies: true, evidence: `${envDoc} exists` };
  const templates = discoverEnvTemplates(projectDir, config);
  if (templates.length > 0) return { applies: true, evidence: `${relative(resolve(projectDir), templates[0]).split(sep).join('/')} lists environment variables` };
  const used = grepEnvUsage(projectDir, config);
  if (used.size > 0) return { applies: true, evidence: `source reads ${used.size} environment variable(s), for example ${[...used][0]}` };
  return { applies: false, evidence: `no ${envDoc}, no .env.example or .env.template, and no source file that reads an environment variable` };
}

function environmentContract(projectDir, config, performed, found, notSupported = []) {
  const envDoc = docRolePath(config, 'environment');
  return contractFields({
    performed, found, ran: `checked the sections of ${envDoc} and the variables the code reads against it`,
    decide: () => applies(projectDir, config),
    empty: (decision) => decision.applies && notSupported.length
      // Every section was read and none could be judged for the document's language: a limit of DocGuard (spec 104 FR-019).
      ? { emptyCause: LANGUAGE_NOT_SUPPORTED, note: `Environment read ${envDoc} and judged no section: ${notSupported[0].reason}.`, howToConfigure: notSupported[0].howToConfigure }
      : decision.applies
      ? (() => {
        const role = roleDocument(projectDir, config, 'environment');
        const content = 'a "## Setup Steps" section and a "## Environment Variables" section that lists every variable the code reads; `.env.example` entries count as documentation';
        return { emptyCause: 'needs-declaration', note: `Environment found ${decision.evidence}, but no ${envDoc}, so it compared no variable with a document.`, howToConfigure: role.lead ? `${role.lead}The document needs ${content}.` : `Create ${envDoc} with ${content} (\`docguard generate\` drafts it from the code).${role.tail}` };
      })()
      : { note: `Environment found no ${envDoc}, no .env template and no source that reads an environment variable, so there is nothing to document.`, howToConfigure: `Nothing to configure unless the project reads environment variables: then document them in ${envDoc}.` },
  });
}

/**
 * @implements docguard.document-languages#FR-008
 * @implements docguard.document-languages#FR-011
 */
export function validateEnvironment(projectDir, config) {
  const findings = [];
  let passed = 0;
  let total = 0;
  let applicability = null;
  const ptc = config.projectTypeConfig || {};

  const envDoc = docRolePath(config, 'environment');
  const envDocPath = resolveDocRole(projectDir, config, 'environment');
  if (!existsSync(envDocPath)) {
    // Structure validator catches missing files. Keep the exact legacy shape
    // here (no `findings` key) — tests deep-equal this early return.
    return { name: 'environment', errors: [], warnings: [], passed: 0, total: 0, ...environmentContract(projectDir, config, 0, false) };
  }

  const content = readFileSync(envDocPath, 'utf-8');

  // Required sections use the matcher STR003 uses (docHasSection: case-,
  // whitespace-, section-number- and synonym-tolerant), so the two validators
  // cannot disagree about the same heading.
  // @implements docguard.doc-validator-fidelity#FR-001
  // spec 104: the same resolver with the project's label context. A section the
  // language cannot be judged for (a `docs.language` with no built-in set) is
  // listed in `unexaminedDocuments` (cause `language-not-supported`) and counted as neither passed nor failed.
  const labels = documentLanguage(config, envDoc);
  const unjudged = [];
  const setup = [sectionState(content, '## Setup Steps', labels), sectionState(content, '## Prerequisites', labels)];
  if (setup.includes('present')) {
    total++;
    passed++;
  } else if (setup.includes('unsupported')) {
    unjudged.push('setup-steps', 'prerequisites');
  } else {
    total++;
    findings.push(mkFinding({
      code: 'ENV001',
      validator: 'environment',
      severity: 'warn',
      message: 'ENVIRONMENT.md: missing "## Prerequisites" or "## Setup Steps" section' + acceptedFormsHint('setup-steps', labels) + acceptedFormsHint('prerequisites', labels),
      location: envDoc,
      suggestion: { kind: 'fix', text: 'Add a "## Setup Steps" (or "## Prerequisites") section describing how to get the project running' },
    }));
  }

  const variables = sectionState(content, '## Environment Variables', labels);
  if (variables === 'unsupported') {
    unjudged.push('environment-variables');
  } else {
    total++;
    if (variables === 'present') {
      passed++;
    } else {
      findings.push(mkFinding({
        code: 'ENV002',
        validator: 'environment',
        severity: 'warn',
        message: 'ENVIRONMENT.md: missing "## Environment Variables" section' + acceptedFormsHint('environment-variables', labels),
        location: envDoc,
        suggestion: { kind: 'fix', text: 'Add a "## Environment Variables" section documenting each variable the app reads' },
      }));
    }
  }

  // ── Real code-truth check: env vars USED in code but documented nowhere ──
  // (Replaces the old pure section-presence heuristic with an actual comparison
  // against process.env / import.meta.env usage. .env.example counts as docs.
  // CLI/library projects that declare no env vars skip this.)
  if (ptc.needsEnvVars !== false) {
    const documented = new Set();
    // Require the matched name to end with a letter/digit — prevents prose-only
    // tokens like `VITE_` (the convention prefix) from being treated as a real
    // variable name.
    const varRe = /`([A-Z][A-Z0-9_]*[A-Z0-9])`/g;
    // v0.16-P4 (revised in v0.17.1-B7): skip backticked SYSTEM env vars
    // (PATH, HOME, USER, etc.) that appear in ENVIRONMENT.md prose. Trimmed
    // to TRULY-system-only after downstream feedback — NODE_ENV / CI / GITHUB_* were
    // causing asymmetric flagging between diff and this validator. Apps
    // legitimately treat NODE_ENV as app config; keep the list to vars that
    // no sane application would read as runtime config.
    // One list, shared with `docguard diff` (docguard.native-trial-fixes#FR-002).
    const SYSTEM = SYSTEM_ENV_VARS;
    let m;
    while ((m = varRe.exec(content)) !== null) {
      if (m[1].length < 3) continue; // 'OK' / 'ID' etc. are too short to be env var refs
      if (SYSTEM.has(m[1])) continue; // v0.16-P4: prose mentions of system vars are not docs
      documented.add(m[1]);
    }
    // Also extract markdown table rows where the first column is a bare env
    // var name (no backticks). Real-world ENVIRONMENT.md docs frequently use
    // pipe tables with un-backticked names — the backtick-only regex above
    // silently misses every suffixed variant (DYNAMODB_TABLE_JOBS,
    // DYNAMODB_TABLE_SOURCES, …) and they get reported as undocumented.
    // Match `| VAR_NAME |` anywhere on the line; require the row to also
    // contain a second `|` (real table row), not a stray pipe in prose.
    const tableRe = /^\s*\|\s*([A-Z][A-Z0-9_]*[A-Z0-9])\s*\|/gm;
    while ((m = tableRe.exec(content)) !== null) {
      if (m[1].length < 3) continue;
      if (SYSTEM.has(m[1])) continue;
      documented.add(m[1]);
    }
    for (const p of discoverEnvTemplates(projectDir, config)) {
      const re = /^([A-Z][A-Z0-9_]*[A-Z0-9])\s*=/gm;
      const ex = readFileSync(p, 'utf-8');
      let em;
      while ((em = re.exec(ex)) !== null) documented.add(em[1]);
    }

    const codeUsed = grepEnvUsage(projectDir, config);
    const gaps = [];
    if (codeUsed.limitations?.length) {
      const forms = [...new Set(codeUsed.limitations.map(item => item.code))].join(', ');
      gaps.push(`Environment findings are retained; the parser fallback cannot verify these Worker forms: ${forms}`);
    }
    // A source language with no env patterns is not "nothing to check": a
    // variable read there is unseen, and an empty result used to skip the
    // comparison as vacuous while the validator still said `checked`
    // (docguard.fallback-language-coverage#FR-004).
    if (codeUsed.unscanned?.length) {
      const total = codeUsed.unscanned.reduce((sum, item) => sum + item.files, 0);
      gaps.push(`Env reads are matched by pattern in JS/TS, Python, Go, Java, Kotlin, Ruby, PHP, C#, Rust, C, C++, Objective-C, Objective-C++ and Swift, and in Spring config files; ${describeLanguageCounts(codeUsed.unscanned)} ${total === 1 ? 'has' : 'have'} no env patterns, so a variable read there is not seen and cannot be checked against ${envDoc}.`);
    }
    if (gaps.length) applicability = { status: 'partial', reason: gaps.join(' ') };

    // Only assess when code actually reads env vars — otherwise the check is
    // vacuous (always passes) and would just inflate the count.
    // docguard.native-trial-fixes#FR-002: system variables are skipped on the code side too, as on the docs side
    // above; otherwise a read of HOME could never count as documented.
    const appUsed = [...codeUsed].filter(v => !isSystemEnvVar(v));
    if (appUsed.length > 0) {
      const usedButUndocumented = appUsed.filter(v => !documented.has(v));
      total++;
      if (usedButUndocumented.length === 0) {
        passed++;
      } else {
        const shown = usedButUndocumented.slice(0, 10).join(', ');
        const more = usedButUndocumented.length > 10 ? ` (+${usedButUndocumented.length - 10} more)` : '';
        // The finding carries the analyzer tier of the files behind it: a
        // variable read in Go or Java was matched in a language with no
        // syntax tree (docguard.fallback-language-coverage#FR-002).
        const tierItems = [];
        for (const name of usedButUndocumented) {
          for (const ext of codeUsed.origins?.get(name) || []) {
            const item = tierFor(`file${ext}`, null);
            if (item.tier === 'fallback-language') tierItems.push({ ...item, file: `file${ext}` });
          }
        }
        findings.push(mkFinding({
          code: 'ENV003',
          validator: 'environment',
          parserTier: summarizeTiers(tierItems).tier,
          severity: 'warn',
          message: `${usedButUndocumented.length} env var(s) used in code but not documented in ENVIRONMENT.md / .env.example: ${shown}${more}`,
          location: envDoc,
          suggestion: { kind: 'fix', text: 'Document each listed variable in ENVIRONMENT.md, or add it to .env.example' },
        }));
      }
    }
  }

  // Only check .env.example if the project type needs it
  if (ptc.needsEnvExample !== false && ptc.needsEnvVars !== false) {
    // Check if .env.example is referenced and exists. A mention inside an
    // HTML comment is template placeholder text (`<!-- e.g. Copy .env.example -->`),
    // not a reference (docguard.generated-docs-consistency#FR-006).
    if (content.replace(/<!--[\s\S]*?-->/g, '').includes('.env.example')) {
      total++;
      if (existsSync(resolve(projectDir, '.env.example'))) {
        passed++;
      } else {
        findings.push(mkFinding({
          code: 'ENV004',
          validator: 'environment',
          severity: 'warn',
          message: 'ENVIRONMENT.md references .env.example but the file does not exist',
          location: envDoc,
          suggestion: { kind: 'fix', text: 'Create .env.example with placeholder values, or remove the stale reference from ENVIRONMENT.md' },
        }));
      }
    }

    // Check if any .env file exists but no .env.example is provided
    total++;
    const hasEnvFile = ['.env', '.env.local', '.env.development'].some(f =>
      existsSync(resolve(projectDir, f))
    );
    const hasEnvExample = existsSync(resolve(projectDir, '.env.example'));

    if (hasEnvFile && !hasEnvExample) {
      findings.push(mkFinding({
        code: 'ENV005',
        validator: 'environment',
        severity: 'warn',
        message: '.env file exists but no .env.example template — new contributors won\'t know what vars to set',
        location: '.env.example',
        suggestion: { kind: 'fix', text: 'Create a .env.example template listing every variable with a placeholder value' },
      }));
    } else {
      passed++;
    }
  } else {
    // CLI/library project — just verify doc exists and has basic content
    total++;
    passed++;
  }

  const notSupported = unjudged.length ? [unsupportedEntry(envDoc, unjudged, labels)] : [];
  return {
    name: 'environment',
    ...(applicability ? { applicability: { status: 'partial', reason: applicability.reason } } : {}),
    ...resultFromFindings(findings, { passed, total }),
    // A section that could not be judged is listed with the cause; only when nothing was judged is the result empty for it.
    ...environmentContract(projectDir, config, total, findings.length > 0, notSupported),
    ...(notSupported.length ? { unexaminedDocuments: notSupported } : {}),
  };
}
