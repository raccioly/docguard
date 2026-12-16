/**
 * @implements docguard.language-repository-coverage#FR-010
 * @implements docguard.language-repository-coverage#FR-011
 * @implements docguard.output-ux#FR-001
 */
/**
 * Fix Command — The AI Orchestrator
 * 
 * The CLI does NOT write documentation content.
 * It FLAGS what needs work and generates intelligent prompts
 * that tell the AI exactly what to research and write.
 * 
 * Output modes:
 *   --format text   Human-readable issue list (default)
 *   --format json   Machine-readable for VS Code / CI
 *   --format prompt Full AI-ready prompt with codebase research instructions
 *   --doc <name>    Generate deep prompt for a specific document
 *   --auto          Create skeleton files (NOT content) via init
 */

import { existsSync, readFileSync, mkdirSync } from 'node:fs';
import { resolve, basename, dirname } from 'node:path';
import { execSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { authoringLines } from '../authoring-contract.mjs';
import { c } from '../shared.mjs';
import { computeApiSurfaceDrift } from '../validators/api-surface.mjs';
import { applyMechanicalFixes } from '../writers/mechanical.mjs';
import { loadFixMemory } from '../writers/fix-memory.mjs';
import { labelContext, unreleasedState } from '../shared-labels.mjs';
import { safeWrite } from '../writers/generate-io.mjs';
import { runGuardInternal } from './guard.mjs';
import { readAgentSurface, commandHint } from '../agent-surface.mjs';
import { glossaryDocuments, glossaryPath } from '../shared-glossary.mjs';

/**
 * Compatibility entry point for the former API deletion writer.
 *
 * OpenAPI can prove a contract omission, while bounded route discovery cannot
 * prove runtime absence and canonical documentation may represent intended
 * behavior. Contract mismatches therefore require review and this entry point
 * is deliberately read-only, including under `--force`.
 *
 * @returns {{ applied: boolean, removed: Array<{method,path}>, skipped?: string }}
 */
export function applyApiSurfaceWrites(projectDir, config) {
  const drift = computeApiSurfaceDrift(projectDir, config);
  const reviewCount = drift.confidence === 'spec' ? drift.contractMismatches.length : 0;
  return {
    applied: false,
    removed: [],
    ...(reviewCount > 0 ? {
      skipped: `${reviewCount} endpoint contract mismatch(es) require review; negative route-scan evidence cannot authorize documentation deletion.`,
    } : {}),
  };
}

// ── Document Quality Definitions ───────────────────────────────────────────
// What each doc SHOULD contain, and what to look for in the codebase

export const DOC_EXPECTATIONS = {
  __proto__: null,
  'docs-canonical/ARCHITECTURE.md': {
    label: 'Architecture',
    purpose: 'Define the system design: layers, components, boundaries, and data flow',
    qualitySignals: [
      'Has a system overview (not a TODO placeholder)',
      'Lists actual components/modules with responsibilities',
      'Defines layer boundaries and allowed imports',
      'Includes a data flow or request lifecycle description',
      'References real file paths or directories',
    ],
    aiResearchInstructions: `
RESEARCH STEPS:
1. Read package.json for project name, description, dependencies, and scripts
2. List the top-level directory structure (ls -la, focus on src/, lib/, cli/, app/, etc.)
3. Identify the entry point(s) — check "main", "bin", or "exports" in package.json
4. For each major directory, read 2-3 representative files to understand its purpose
5. Map the import graph — which modules import which
6. Identify external dependencies and what role they play

WRITE THE DOCUMENT:
Use one ## heading per section, named as below.
${authoringLines('docs-canonical/ARCHITECTURE.md').join('\n')}
- Key Design Decisions (recommended): why the architecture is the way it is

FORMAT: Use the docguard metadata header (version, status, last-reviewed).
IMPORTANT: Use REAL file paths, REAL module names, REAL dependency names. No placeholders.`,
  },

  'docs-canonical/DATA-MODEL.md': {
    label: 'Data Model',
    purpose: 'Document all data structures, schemas, database tables, and relationships',
    qualitySignals: [
      'Lists actual database tables/collections or data structures',
      'Shows field names, types, and constraints',
      'Documents relationships (foreign keys, references)',
      'Includes indexes if applicable',
      'No TODO or example placeholders in table rows',
    ],
    aiResearchInstructions: `
RESEARCH STEPS:
1. Search for schema definitions: grep -r "Schema\\|model\\|Table\\|Entity\\|interface\\|type " src/ lib/ --include="*.ts" --include="*.js" --include="*.mjs"
2. Look for database config: grep -r "database\\|sequelize\\|prisma\\|mongoose\\|drizzle\\|knex" package.json
3. Check for migration files in migrations/, db/, prisma/, etc.
4. Look for TypeScript interfaces/types that define data shapes
5. Check for Zod schemas, JSON schemas, or validation files
6. If no database: document the config file format (.docguard.json, etc.)

WRITE THE DOCUMENT:
Use one ## heading per section, named as below.
${authoringLines('docs-canonical/DATA-MODEL.md').join('\n')}
- If database project: Document each table with columns, types, constraints, indexes, relationships
- If config-driven: Document each config file format with all fields, types, defaults, and validation rules
- If API project: Document request/response shapes
- If CLI project: Document any configuration formats, file formats the tool reads/writes

FORMAT: Use markdown tables. Include field name, type, required/optional, default, description.
IMPORTANT: Research the actual codebase. Do NOT use placeholder values.`,
  },

  'docs-canonical/SECURITY.md': {
    label: 'Security',
    purpose: 'Document authentication, authorization, secrets management, and security boundaries',
    qualitySignals: [
      'Documents actual auth mechanism (or explicitly states "no auth needed")',
      'Lists secrets/credentials and where they are stored',
      'Describes RBAC/permissions if applicable',
      'Has a threat model or security boundaries section',
      'References .gitignore patterns for sensitive files',
    ],
    aiResearchInstructions: `
RESEARCH STEPS:
1. Check .gitignore for security-related patterns (.env, secrets, keys, credentials)
2. Search for auth: grep -r "auth\\|token\\|jwt\\|session\\|password\\|secret\\|apiKey\\|API_KEY" src/ lib/ --include="*.ts" --include="*.js" --include="*.mjs"
3. Check package.json for auth-related dependencies (passport, jwt, bcrypt, etc.)
4. Look for middleware or guards that enforce permissions
5. Check for .env files (but DON'T include secret values — only variable names)
6. Look for CORS configuration, rate limiting, input validation

WRITE THE DOCUMENT:
Use one ## heading per section, named as below.
${authoringLines('docs-canonical/SECURITY.md').join('\n')}
- .gitignore Audit: Confirm sensitive files are excluded from version control
- If CLI tool with no auth: State explicitly "No authentication required — this is a local CLI tool"

IMPORTANT: Be specific to THIS project. Don't add generic security boilerplate for features the project doesn't have.`,
  },

  'docs-canonical/TEST-SPEC.md': {
    label: 'Test Spec',
    purpose: 'Document test strategy, coverage requirements, and critical test scenarios',
    qualitySignals: [
      'References actual test files and test frameworks',
      'Lists critical flows that must be tested',
      'Documents test commands (npm test, etc.)',
      'Has coverage thresholds or quality gates',
      'No generic placeholder test scenarios',
    ],
    aiResearchInstructions: `
RESEARCH STEPS:
1. Read package.json "scripts" for test commands
2. Find test files: find . -name "*.test.*" -o -name "*.spec.*" -o -name "__tests__" | head -20
3. Read the test configuration (jest.config, vitest.config, .mocharc, etc.)
4. Read 2-3 test files to understand the testing patterns used
5. Check for E2E test setup (playwright, cypress, puppeteer configs)
6. Look for CI config that runs tests (.github/workflows/)

WRITE THE DOCUMENT:
Use one ## heading per section, named as below.
${authoringLines('docs-canonical/TEST-SPEC.md').join('\n')}

IMPORTANT: Reference REAL test files. If there are no tests yet, document what SHOULD be tested.`,
  },

  'docs-canonical/API-REFERENCE.md': {
    label: 'API Reference',
    purpose: 'Document every HTTP endpoint so the docs match the real API surface (no phantom or missing routes)',
    qualitySignals: [
      'Every documented endpoint exists in the OpenAPI spec or route definitions',
      'No endpoints that were removed from code are still documented',
      'Every real endpoint in code is documented',
      'Method + path + auth + request/response shapes are accurate',
      'No TODO or example placeholders',
    ],
    aiResearchInstructions: `
RESEARCH STEPS:
1. Find the authoritative API surface FIRST:
   - Look for an OpenAPI/Swagger spec (openapi.yaml/json, swagger.yaml) under the project root,
     the source-root package (e.g. backend/), and docs/ — this is the source of truth.
   - If no spec, scan route definitions: Express \`app.get/post/...\`, Next.js app/api route.ts,
     Fastify/Hono \`.get/.post\`, FastAPI/Django decorators — under the configured sourceRoot.
2. Build the real list of {METHOD, path} endpoints from that surface.
3. Read the CURRENT docs-canonical/API-REFERENCE.md and extract its documented endpoints.
4. Diff the two lists:
   - DOCUMENTED-BUT-ABSENT: in the doc but NOT in code → these are stale, DELETE them.
   - PRESENT-BUT-UNDOCUMENTED: in code but NOT in the doc → ADD them.

WRITE THE DOCUMENT:
- Remove every endpoint that no longer exists in code (e.g. a deleted integration's routes).
- Add every real endpoint that is missing, with method, path, auth requirement, and request/response.
- Keep the existing table/heading format the doc already uses.
- After editing, also update CHANGELOG.md ([Unreleased]) and DRIFT-LOG.md to record the removal/addition.

IMPORTANT: The OpenAPI spec / route code is the source of truth — the doc must conform to it, not vice versa.
Do NOT invent endpoints. Use REAL method+path values.`,
  },

  'docs-canonical/ENVIRONMENT.md': {
    label: 'Environment',
    purpose: 'Document setup steps, dependencies, and environment variables',
    qualitySignals: [
      'Has actual setup commands (not placeholders)',
      'Lists real environment variables with descriptions',
      'Documents Node/Python/runtime version requirements',
      'Includes troubleshooting for common setup issues',
      'Works as a "new contributor can follow this and get running" guide',
    ],
    aiResearchInstructions: `
RESEARCH STEPS:
1. Read package.json for: engines, scripts, dependencies
2. Check for .nvmrc, .node-version, .python-version, .tool-versions
3. Search for process.env usage: grep -r "process.env\\|os.environ" src/ lib/ cli/ --include="*.ts" --include="*.js" --include="*.mjs" --include="*.py"
4. Check for .env.example or .env.template files
5. Check for Docker/docker-compose files
6. Look for setup scripts in scripts/ or Makefile

WRITE THE DOCUMENT:
Use one ## heading per section, named as below.
${authoringLines('docs-canonical/ENVIRONMENT.md').join('\n')}
- In Environment Variables, a table: name, required/optional, description, example value (never a real secret)
- If CLI with no env vars: State "No environment variables required"
- Common Issues: Known gotchas during setup

IMPORTANT: A new contributor should be able to follow this doc and have the project running in under 10 minutes.`,
  },
};

// ── Deterministic --write mode ───────────────────────────────────────────────

/**
 * Collect every structured mechanical fix surfaced by the validators and apply
 * them deterministically (no LLM). Covers: remove-endpoint (API-Surface),
 * replace-count (Metrics-Consistency), replace-version (Metadata-Sync),
 * insert-changelog-unreleased (Changelog).
 * @returns {{ applied: object[], skipped: object[], total: number }}
 */
export function applyAllMechanicalFixes(projectDir, config, opts = {}) {
  const { force = false, forceRedo = false } = opts;
  const guardData = runGuardInternal(projectDir, config);
  const fixes = [];
  for (const v of guardData.validators) {
    if (Array.isArray(v.fixes)) fixes.push(...v.fixes);
  }
  // v0.14-P1: forwarding forceRedo so users with `--force-redo` can override
  // ping-pong suppression for a specific fix they actually want re-applied.
  const { applied, skipped } = applyMechanicalFixes(projectDir, fixes, { force, forceRedo, config });
  return { applied, skipped, total: fixes.length };
}

/**
 * M-2 — `docguard fix --history` shows the audit log of mechanical fixes
 * that have been applied to this project. Reads `.docguard/fixed.json`
 * and pretty-prints (or emits JSON when --format json).
 */
function runHistoryMode(projectDir, flags) {
  const mem = loadFixMemory(projectDir);
  const isJson = flags.format === 'json';

  if (isJson) {
    console.log(JSON.stringify(mem, null, 2));
    return;
  }

  if (mem.entries.length === 0) {
    console.log(`${c.bold}🗂  DocGuard Fix History${c.reset}`);
    console.log(`${c.dim}   No fixes recorded yet. Run \`docguard fix --write\` to start the audit log.${c.reset}`);
    return;
  }

  console.log(`${c.bold}🗂  DocGuard Fix History${c.reset} ${c.dim}(${mem.entries.length} entries, newest first)${c.reset}\n`);

  // Group by date for readability
  const byDate = new Map();
  for (const e of mem.entries) {
    const day = (e.appliedAt || '').slice(0, 10);
    if (!byDate.has(day)) byDate.set(day, []);
    byDate.get(day).push(e);
  }

  // Show the most recent N days (cap output at 20 entries)
  let printed = 0;
  for (const [day, dayEntries] of byDate) {
    if (printed >= 20) break;
    console.log(`  ${c.cyan}${day}${c.reset} ${c.dim}(${dayEntries.length} fix${dayEntries.length > 1 ? 'es' : ''})${c.reset}`);
    for (const e of dayEntries.slice(0, 5)) {
      if (printed >= 20) break;
      const time = (e.appliedAt || '').slice(11, 16);
      console.log(`     ${c.dim}${time}${c.reset} ${e.type} → ${c.cyan}${e.file}${c.reset} ${c.dim}${e.summary || ''}${c.reset}`);
      printed++;
    }
    if (dayEntries.length > 5) console.log(`     ${c.dim}... ${dayEntries.length - 5} more on this day${c.reset}`);
  }

  if (mem.entries.length > 20) {
    console.log(`\n  ${c.dim}... ${mem.entries.length - 20} older entries. Use ${c.cyan}--format json${c.dim} for the full log.${c.reset}`);
  }
}

function runWriteMode(projectDir, config, flags) {
  const isJson = flags.format === 'json';
  const { applied, skipped, total } = applyAllMechanicalFixes(projectDir, config, {
    force: flags.force,
    forceRedo: flags.forceRedo,  // v0.14-P1: bypass ping-pong suppression
  });

  if (isJson) {
    console.log(JSON.stringify({
      status: applied.length ? 'applied' : (total ? 'skipped' : 'clean'),
      applied,
      skipped,
    }, null, 2));
    return;
  }

  console.log(`${c.bold}🔧 DocGuard Fix --write — ${config.projectName}${c.reset}\n`);
  if (total === 0) {
    console.log(`  ${c.green}✅ No mechanical fixes needed — the docs match the code.${c.reset}\n`);
    return;
  }
  if (applied.length === 0) {
    console.log(`  ${c.dim}Nothing applied (idempotent or gated).${c.reset}`);
    for (const s of skipped) console.log(`     ${c.yellow}⚠ ${s.type}: ${s.reason}${c.reset}`);
    console.log('');
    return;
  }
  console.log(`  ${c.green}✅ Applied ${applied.length} deterministic fix(es):${c.reset}`);
  for (const a of applied) console.log(`     ${c.green}✔ ${a.detail}${c.reset}`);
  if (skipped.length) {
    for (const s of skipped) console.log(`     ${c.yellow}⚠ ${s.type}: ${s.reason}${c.reset}`);
  }
  console.log(`\n  ${c.dim}Verify with ${c.cyan}docguard guard${c.dim}, then commit. Prose rewrites still need an AI agent (${c.cyan}${commandHint(projectDir, readAgentSurface(projectDir), 'fix', '--doc <name>')}${c.dim}).${c.reset}\n`);
}

// ── Main Entry ─────────────────────────────────────────────────────────────

export function runFix(projectDir, config, flags) {
  const isJson = flags.format === 'json';
  const isPrompt = flags.format === 'prompt';
  const autoFix = flags.auto || false;
  const specificDoc = flags.doc || null;

  // M-2: --history shows the audit trail of past mechanical fixes.
  if (flags.history) {
    return runHistoryMode(projectDir, flags);
  }

  // --write: deterministically APPLY mechanical fixes (no LLM). Currently:
  // remove API-REFERENCE.md endpoints the OpenAPI spec confirms no longer exist.
  if (flags.write) {
    return runWriteMode(projectDir, config, flags);
  }

  // If --doc flag is provided, generate a deep prompt for that specific document
  if (specificDoc) {
    return generateDocPrompt(projectDir, config, specificDoc, { json: isJson });
  }

  if (!isJson && !isPrompt) {
    console.log(`${c.bold}🔧 DocGuard Fix — ${config.projectName}${c.reset}`);
    console.log(`${c.dim}   Directory: ${projectDir}${c.reset}`);
    console.log(`${c.dim}   Scanning for issues...${c.reset}\n`);
  }

  const issues = collectIssues(projectDir, config);

  if (autoFix) {
    const fixed = autoFixIssues(projectDir, config, issues);
    if (!isJson) {
      console.log(`  ${c.green}✅ Created ${fixed} skeleton file(s)${c.reset}`);
      console.log(`  ${c.dim}   Now run ${c.cyan}docguard fix --format prompt${c.dim} to generate AI instructions for filling them in${c.reset}\n`);
    }
    const remaining = collectIssues(projectDir, config);
    outputResults(remaining, projectDir, config, flags);
  } else {
    outputResults(issues, projectDir, config, flags);
  }
}

// ── Issue Collection ───────────────────────────────────────────────────────

function collectIssues(projectDir, config) {
  const issues = [];
  const ptc = config.projectTypeConfig || {};

  // 1. Missing required files
  const requiredFiles = [
    ...config.requiredFiles.canonical,
    config.requiredFiles.changelog,
    config.requiredFiles.driftLog,
  ];

  for (const file of requiredFiles) {
    if (!existsSync(resolve(projectDir, file))) {
      issues.push({
        type: 'missing-file',
        severity: 'error',
        file,
        message: `Missing: ${file}`,
        autoFixable: true,
        fix: {
          action: 'create',
          command: 'docguard fix --auto',
          ai_instruction: `Create ${file} with real project content. Run: docguard fix --doc ${basename(file, '.md').toLowerCase()}`,
        },
      });
    }
  }

  // Agent file check
  const hasAgent = config.requiredFiles.agentFile.some(f =>
    existsSync(resolve(projectDir, f))
  );
  if (!hasAgent) {
    issues.push({
      type: 'missing-file',
      severity: 'error',
      file: 'AGENTS.md',
      message: 'Missing: AGENTS.md (AI agent config)',
      autoFixable: true,
      fix: {
        action: 'create',
        command: 'docguard fix --auto',
        ai_instruction: 'Create AGENTS.md with project stack, workflow rules, and DocGuard integration.',
      },
    });
  }

  // 2. Document quality assessment (not just placeholder detection)
  for (const [filePath, expectations] of Object.entries(DOC_EXPECTATIONS)) {
    const fullPath = resolve(projectDir, filePath);
    if (!existsSync(fullPath)) continue;

    const content = readFileSync(fullPath, 'utf-8');
    const quality = assessDocQuality(content, expectations);

    if (quality.score === 'empty') {
      issues.push({
        type: 'empty-doc',
        severity: 'error',
        file: filePath,
        message: `${expectations.label} doc is a skeleton template with no real content`,
        autoFixable: false,
        fix: {
          action: 'rewrite',
          ai_instruction: `This document is just a template. Run: docguard fix --doc ${basename(filePath, '.md').toLowerCase()}\nThen have your AI assistant execute the generated prompt to write real content.`,
        },
      });
    } else if (quality.score === 'partial') {
      issues.push({
        type: 'partial-doc',
        severity: 'warning',
        file: filePath,
        message: `${expectations.label} doc has ${quality.placeholders} unfilled placeholder(s) — needs AI to complete`,
        autoFixable: false,
        fix: {
          action: 'improve',
          ai_instruction: `${[`Improve ${filePath}.`, ...quality.failedSignals.map(signal => `${signal}.`)].join(' ')}\nRun: docguard fix --doc ${basename(filePath, '.md').toLowerCase()} --format prompt`,
        },
      });
    }
    // quality.score === 'good' → no issue
  }

  // 3. Missing .docguard.json
  if (!existsSync(resolve(projectDir, '.docguard.json'))) {
    issues.push({
      type: 'missing-config',
      severity: 'info',
      file: '.docguard.json',
      message: 'No .docguard.json — using defaults',
      autoFixable: true,
      fix: {
        action: 'create',
        command: 'docguard fix --auto',
        ai_instruction: 'Create .docguard.json with projectName, projectType, and projectTypeConfig.',
      },
    });
  }

  // 4. Check .env.example if needed
  if (ptc.needsEnvExample !== false && ptc.needsEnvVars !== false) {
    if (!existsSync(resolve(projectDir, '.env.example'))) {
      const hasEnv = ['.env', '.env.local', '.env.development'].some(f =>
        existsSync(resolve(projectDir, f))
      );
      if (hasEnv) {
        issues.push({
          type: 'missing-env-example',
          severity: 'warning',
          file: '.env.example',
          message: '.env exists but no .env.example for contributors',
          autoFixable: false,
          fix: {
            action: 'create',
            ai_instruction: 'Create .env.example with all env var names from .env, replace secrets with descriptions.',
          },
        });
      }
    }
  }

  // 5. CHANGELOG quality
  const changelogPath = resolve(projectDir, config.requiredFiles.changelog);
  if (existsSync(changelogPath)) {
    const content = readFileSync(changelogPath, 'utf-8');
    if (!content.includes('[Unreleased]') && !content.includes('## [') && unreleasedState(content, labelContext(config)) === 'missing') {
      issues.push({
        type: 'empty-changelog',
        severity: 'warning',
        file: config.requiredFiles.changelog,
        message: 'CHANGELOG.md has no version entries',
        autoFixable: false,
        fix: {
          action: 'edit',
          ai_instruction: 'Add version entries to CHANGELOG.md following Keep a Changelog format. Check git log for recent changes.',
        },
      });
    }
  }

  return issues;
}

// ── Document Quality Assessment ────────────────────────────────────────────

function assessDocQuality(content, expectations) {
  const lines = content.split('\n');
  const nonEmptyLines = lines.filter(l => l.trim() && !l.startsWith('<!--'));
  const placeholders = (content.match(/<!-- TODO|<!-- e\.g\./g) || []).length;
  const hasRealContent = nonEmptyLines.length > 10; // More than just headers

  // Check if this is basically just a template
  const contentLines = lines.filter(l =>
    l.trim() &&
    !l.startsWith('#') &&
    !l.startsWith('<!--') &&
    !l.startsWith('|--') &&
    !l.startsWith('| *') &&
    !l.match(/^\|\s*$/)
  );

  // Count lines that are actual content (not table headers, not metadata)
  const realContentLines = contentLines.filter(l =>
    !l.includes('<!-- TODO') &&
    !l.includes('<!-- e.g.') &&
    !l.match(/^\|\s*\|/) // empty table cells
  );

  const failedSignals = [];
  for (const signal of expectations.qualitySignals) {
    // Simple heuristic checks
    if (signal.includes('TODO placeholder') && placeholders > 0) {
      failedSignals.push(`Still has ${placeholders} placeholder(s)`);
    }
    if (signal.includes('actual') && realContentLines.length < 5) {
      failedSignals.push('Lacks specific, project-relevant content');
    }
  }

  if (!hasRealContent || realContentLines.length < 5) {
    return { score: 'empty', placeholders, failedSignals };
  }

  if (placeholders > 0 || failedSignals.length > 2) {
    return { score: 'partial', placeholders, failedSignals };
  }

  return { score: 'good', placeholders: 0, failedSignals: [] };
}

// ── Deep Document Prompt Generator ─────────────────────────────────────────

/**
 * What the glossary should hold, in the shape of a DOC_EXPECTATIONS entry. It is not in that table:
 * the table also drives the scan of `fix` for canonical documents, and a glossary is not one (its
 * path is configurable and a project may not have one by choice).
 * @implements docguard.glossary-and-plain-writing#FR-019
 */
const GLOSSARY_EXPECTATIONS = {
  label: 'Glossary',
  purpose: 'Give each concept of the project one name: a table of the term to Use, the terms to Avoid and what it Means, so DocGuard can report a document that uses another word',
  aiResearchInstructions: `
RESEARCH STEPS:
1. Read the project documents listed above (README, canonical documents, the documentation folders)
2. List every concept that is named two or more ways ("spec" and "specification", "config" and "configuration", a product name written in two spellings)
3. Choose ONE term for each concept WITH THE MAINTAINER: ask which word the project wants; do not decide alone
4. Write one table row per concept: | Use | Avoid | Meaning |. Put the chosen term in Use, the other words in Avoid separated by commas, and one sentence in Meaning
5. If the file has a "docguard:glossary-proposals" comment, move each accepted proposal into the table and delete the rest of the comment
6. Keep each Use term once, and never list a word as both Use and Avoid
7. Run \`docguard guard\` and fix the Glossary findings (GLS001 lists each document and line that still uses an Avoid term)`,
};

function generateGlossaryPrompt(projectDir, config, { json = false } = {}) {
  const target = glossaryPath(projectDir, config);
  const action = target.exists ? 'IMPROVE' : 'CREATE';
  const projectType = config.projectType || 'unknown';
  const projectName = config.projectName || basename(projectDir);
  const docs = glossaryDocuments(projectDir, config);
  const lines = [
    `\nYou are documenting the project "${projectName}" (a ${projectType} project).`,
    `Project directory: ${projectDir}\n`,
    `TASK: ${action} the file ${target.rel}`,
    `PURPOSE: ${GLOSSARY_EXPECTATIONS.purpose}\n`,
    docs.length
      ? `DOCUMENTS TO READ (${docs.length}): ${docs.slice(0, 12).map(d => d.rel).join(', ')}${docs.length > 12 ? `, and ${docs.length - 12} more` : ''}\n`
      : 'DOCUMENTS TO READ: none found yet; write the glossary from the project README and code.\n',
    GLOSSARY_EXPECTATIONS.aiResearchInstructions.trim(),
    `\nVALIDATION: After writing, run \`npx docguard-cli guard\` and check that the Glossary validator reports no GLS001, GLS002 or GLS003.`,
  ];
  if (json) {
    console.log(JSON.stringify({ doc: target.rel, action, projectType, prompt: lines.join('\n').trim() }, null, 2));
    return;
  }
  for (const line of lines) console.log(line);
}

function generateDocPrompt(projectDir, config, docName, { json = false } = {}) {
  // Normalize doc name: "architecture" → "docs-canonical/ARCHITECTURE.md"
  const normalized = docName.toLowerCase().replace(/\.md$/, '');
  if (normalized === 'glossary') return generateGlossaryPrompt(projectDir, config, { json });
  const mapping = {
    'architecture': 'docs-canonical/ARCHITECTURE.md',
    'data-model': 'docs-canonical/DATA-MODEL.md',
    'datamodel': 'docs-canonical/DATA-MODEL.md',
    'security': 'docs-canonical/SECURITY.md',
    'test-spec': 'docs-canonical/TEST-SPEC.md',
    'testspec': 'docs-canonical/TEST-SPEC.md',
    'environment': 'docs-canonical/ENVIRONMENT.md',
    'env': 'docs-canonical/ENVIRONMENT.md',
    'api-reference': 'docs-canonical/API-REFERENCE.md',
    'api': 'docs-canonical/API-REFERENCE.md',
    'apireference': 'docs-canonical/API-REFERENCE.md',
  };

  const filePath = mapping[normalized];
  if (!filePath) {
    console.error(`${c.red}Unknown document: ${docName}${c.reset}`);
    console.error(`${c.dim}Available: architecture, data-model, security, test-spec, environment, api-reference, glossary${c.reset}`);
    process.exit(1);
  }

  const expectations = DOC_EXPECTATIONS[filePath];
  if (!expectations) {
    console.error(`${c.red}No prompt template for: ${filePath}${c.reset}`);
    process.exit(1);
  }

  // Build context about the project
  const projectType = config.projectType || 'unknown';
  const projectName = config.projectName || basename(projectDir);

  // Check if doc exists and what state it's in
  const fullPath = resolve(projectDir, filePath);
  const exists = existsSync(fullPath);
  const currentContent = exists ? readFileSync(fullPath, 'utf-8') : null;
  const quality = currentContent ? assessDocQuality(currentContent, expectations) : null;

  const action = !exists ? 'CREATE' : quality?.score === 'empty' ? 'REWRITE (current file is just a template)' : 'IMPROVE';

  // docguard.output-ux#FR-001: build the prompt once; JSON mode wraps it so
  // stdout stays parseable.
  const lines = [
    `\nYou are documenting the project "${projectName}" (a ${projectType} project).`,
    `Project directory: ${projectDir}\n`,
    `TASK: ${action} the file ${filePath}`,
    `PURPOSE: ${expectations.purpose}\n`,
  ];
  if (exists && quality?.score !== 'good') {
    lines.push(`CURRENT STATE: The document ${quality?.score === 'empty' ? 'is just a skeleton template with TODO placeholders — it needs to be completely rewritten with REAL project content' : `has ${quality?.placeholders} placeholder(s) that need to be replaced with real content`}.`);
    lines.push('');
  }
  lines.push(expectations.aiResearchInstructions.trim());
  lines.push(`\nVALIDATION: After writing, run \`npx docguard-cli guard\` to verify the document passes all checks.`);
  lines.push(`The document should have NO <!-- TODO --> or <!-- e.g. --> placeholders.`);
  lines.push(`Set the docguard:status header to 'active' (not 'draft').`);
  if (json) {
    console.log(JSON.stringify({ doc: filePath, action, projectType, prompt: lines.join('\n').trim() }, null, 2));
    return;
  }
  for (const line of lines) console.log(line);
}

// ── Auto-Fix (skeleton creation only) ──────────────────────────────────────

function autoFixIssues(projectDir, config, issues) {
  const autoFixable = issues.filter(i => i.autoFixable);

  if (autoFixable.length === 0) return 0;

  const docsDir = resolve(projectDir, 'docs-canonical');
  if (!existsSync(docsDir)) {
    mkdirSync(docsDir, { recursive: true });
  }

  const candidateFiles = (config?.requiredFiles?.canonical || [
    'docs-canonical/ARCHITECTURE.md',
    'docs-canonical/DATA-MODEL.md',
    'docs-canonical/SECURITY.md',
    'docs-canonical/TEST-SPEC.md',
    'docs-canonical/ENVIRONMENT.md',
  ]).filter(Boolean);
  const beforeMissing = candidateFiles.filter(rel => !existsSync(resolve(projectDir, rel)));

  try {
    const cliPath = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'docguard.mjs');
    execFileSync(process.execPath, [cliPath, 'init', '--dir', projectDir, '--skeleton', '--skip-prompts'], {
      encoding: 'utf-8',
      stdio: 'pipe',
    });
    const created = beforeMissing.filter(rel => existsSync(resolve(projectDir, rel))).length;
    return created;
  } catch (err) {
    console.error(`${c.yellow}⚠ docguard fix --auto: skeleton init failed (${err.message})${c.reset}`);
    return beforeMissing.filter(rel => existsSync(resolve(projectDir, rel))).length;
  }
}

// ── Output ─────────────────────────────────────────────────────────────────

function outputResults(issues, projectDir, config, flags) {
  const isJson = flags.format === 'json';
  const isPrompt = flags.format === 'prompt';

  if (issues.length === 0) {
    // v0.24: `fix` only handles issues it can mechanically resolve / prompt for.
    // It used to claim "documentation is complete!" even when `guard` still had
    // advisory warnings (e.g. an unmapped Test-Spec table), so the two commands
    // contradicted each other (field report). Surface guard's advisory count so
    // they agree: 0 fixable ≠ 0 warnings.
    let advisory = 0;
    try {
      const g = runGuardInternal(projectDir, config);
      advisory = (g.validators || []).reduce((n, v) => n + ((v.warnings && v.warnings.length) || 0), 0);
    } catch { /* if guard can't run, fall back to the plain clean message */ }

    if (isJson) {
      console.log(JSON.stringify({ status: 'clean', issues: [], fixCount: 0, advisoryWarnings: advisory }));
    } else if (isPrompt) {
      console.log(advisory > 0
        ? `No mechanically-fixable issues. ${advisory} advisory warning(s) remain — run \`docguard guard\` to see them.`
        : 'No CDD issues found. All documentation is complete.');
    } else if (advisory > 0) {
      console.log(`  ${c.green}${c.bold}✅ No fixable issues here.${c.reset} ${c.dim}guard still reports ${advisory} advisory warning(s) that need authoring, not mechanical fixes — run ${c.reset}${c.cyan}docguard guard${c.dim} to see them.${c.reset}\n`);
    } else {
      console.log(`  ${c.green}${c.bold}✅ No issues — documentation is complete!${c.reset}\n`);
    }
    return;
  }

  if (isJson) {
    console.log(JSON.stringify({
      status: 'issues-found',
      project: config.projectName,
      projectType: config.projectType || 'unknown',
      issueCount: issues.length,
      autoFixable: issues.filter(i => i.autoFixable).length,
      issues: issues.map(i => ({
        type: i.type,
        severity: i.severity,
        file: i.file,
        message: i.message,
        autoFixable: i.autoFixable,
        fix: i.fix,
      })),
    }, null, 2));
    return;
  }

  if (isPrompt) {
    // Smart prompt that groups by action type
    console.log(`You are working on "${config.projectName}" (${config.projectType || 'unknown'} project).`);
    console.log(`DocGuard found ${issues.length} documentation issue(s).\n`);

    // Group: empty/missing docs first (these need AI to write)
    const needsWriting = issues.filter(i => i.type === 'empty-doc' || i.type === 'missing-file');
    const needsFixing = issues.filter(i => i.type === 'partial-doc' || i.type === 'missing-env-example' || i.type === 'empty-changelog');
    const other = issues.filter(i => !needsWriting.includes(i) && !needsFixing.includes(i));

    if (needsWriting.length > 0) {
      console.log('## Documents That Need To Be Written\n');
      console.log('These documents are empty templates or missing. For each one, run the docguard fix --doc command to get detailed research instructions:\n');
      for (const issue of needsWriting) {
        const docKey = basename(issue.file, '.md').toLowerCase();
        console.log(`- **${issue.file}**: ${issue.message}`);
        console.log(`  → Run: \`docguard fix --doc ${docKey}\` for AI research prompt\n`);
      }
    }

    if (needsFixing.length > 0) {
      console.log('## Documents That Need Improvement\n');
      for (const issue of needsFixing) {
        console.log(`- **${issue.file}**: ${issue.message}`);
        console.log(`  → ${issue.fix.ai_instruction}\n`);
      }
    }

    if (other.length > 0) {
      console.log('## Other Issues\n');
      for (const issue of other) {
        console.log(`- **${issue.file}**: ${issue.message}`);
        console.log(`  → ${issue.fix.ai_instruction}\n`);
      }
    }

    console.log('\nAfter fixing, run `docguard guard` to verify compliance.');
    return;
  }

  // Text output
  const errors = issues.filter(i => i.severity === 'error');
  const warnings = issues.filter(i => i.severity === 'warning');
  const infos = issues.filter(i => i.severity === 'info');

  if (errors.length > 0) {
    console.log(`  ${c.red}${c.bold}Errors (${errors.length})${c.reset}`);
    for (const e of errors) {
      console.log(`    ${c.red}✖${c.reset} ${e.message}`);
      if (e.type === 'empty-doc') {
        const docKey = basename(e.file, '.md').toLowerCase();
        console.log(`      ${c.dim}Run: ${c.cyan}docguard fix --doc ${docKey}${c.dim} → paste prompt into AI${c.reset}`);
      } else {
        console.log(`      ${c.dim}Run: ${c.cyan}${e.fix.command || 'docguard fix --auto'}${c.reset}`);
      }
    }
    console.log('');
  }

  if (warnings.length > 0) {
    console.log(`  ${c.yellow}${c.bold}Warnings (${warnings.length})${c.reset}`);
    for (const w of warnings) {
      console.log(`    ${c.yellow}⚠${c.reset} ${w.message}`);
      if (w.type === 'partial-doc') {
        const docKey = basename(w.file, '.md').toLowerCase();
        console.log(`      ${c.dim}Run: ${c.cyan}docguard fix --doc ${docKey}${c.dim} → paste prompt into AI${c.reset}`);
      } else {
        console.log(`      ${c.dim}${w.fix.ai_instruction.slice(0, 100)}${c.reset}`);
      }
    }
    console.log('');
  }

  if (infos.length > 0) {
    console.log(`  ${c.cyan}${c.bold}Info (${infos.length})${c.reset}`);
    for (const info of infos) {
      console.log(`    ${c.cyan}ℹ${c.reset} ${info.message}`);
    }
    console.log('');
  }

  console.log(`  ${c.bold}─────────────────────────────────────${c.reset}`);
  console.log(`  ${c.bold}Total: ${issues.length} issue(s)${c.reset}`);
  console.log('');
  console.log(`  ${c.dim}${c.bold}Workflow:${c.reset}`);
  console.log(`  ${c.dim}  1. ${c.cyan}docguard fix --auto${c.dim}            Create skeleton files${c.reset}`);
  console.log(`  ${c.dim}  2. ${c.cyan}docguard fix --doc architecture${c.dim}  Get AI prompt for each doc${c.reset}`);
  console.log(`  ${c.dim}  3. Paste prompt into your AI assistant (Copilot, Cursor, Claude)${c.reset}`);
  console.log(`  ${c.dim}  4. ${c.cyan}docguard guard${c.dim}                  Verify compliance${c.reset}\n`);
}
