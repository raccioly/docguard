/**
 * @implements docguard.language-repository-coverage#FR-009
 * @implements docguard.language-repository-coverage#FR-010
 * @implements docguard.language-repository-coverage#FR-011
 * @implements docguard.coverage-followups#FR-001
 */
import { assertMappedFullDocumentWrites, docRolePath, isMappedDocPath, mappedRolesForPath, resolveDocRole } from '../shared-doc-roles.mjs';
/**
 * Generate Command — Reverse-engineer canonical docs from an existing codebase
 * Scans source code and creates documentation templates pre-filled with project data.
 * 
 * This is the "killer feature" — take any project and auto-generate CDD docs.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve, extname, basename, relative } from 'node:path';
import { c } from '../shared.mjs';
import { runGenerateAsBuilt } from './generate-as-built.mjs';
import { walkFiles as sharedWalkFiles } from '../shared-ignore.mjs';
import { TEST_LOCATIONS } from '../shared-file-kind.mjs';
import { detectDocTools } from '../scanners/doc-tools.mjs';
import { scanRoutesDeep } from '../scanners/routes.mjs';
import { scanSchemasDeep } from '../scanners/schemas.mjs';
import { buildMemoryPlan } from '../scanners/memory-plan.mjs';
import { scanComponents as scanModules, scanTestInventory } from '../scanners/inventory.mjs';
import { detectIntegrations } from '../scanners/integrations.mjs';
import { collectEnvVars } from '../shared-source.mjs';
import { detectCodeTechnologies } from '../scanners/tech-stack.mjs';
import { detectRouteFramework } from '../validators/api-surface.mjs';
import { collectCodeTests } from '../validators/docs-diff.mjs';
import { assertOwnedCodeSection, getSection, replaceSection, upsertSection } from '../writers/sections.mjs';
import { labelContext } from '../shared-labels.mjs';
import { registerGeneratedCanonicalDocs, surfaceConfidence, writeOwnedSections } from '../writers/generate-io.mjs';
import { detectProjectProfile, detectEcosystems, NO_ROUTE_READER } from '../scanners/project-type.mjs';
import {
  generateArchitecture, generateApiReference, generateDataModel,
  generateEnvironment, generateTestSpec, generateSecurity, generateRootFiles,
} from '../writers/doc-generators.mjs';
import { readAgentSurface, commandHint } from '../agent-surface.mjs';
import { codeExtensions } from '../shared-languages.mjs';

// One language list for every scanner (specs/107-language-registry): every programming language.
const CODE_EXTENSIONS = codeExtensions();

/**
 * `docguard generate --plan` — AI-powered Generate.
 * Builds the code-truth skeleton (marked sections) and emits the agent task
 * manifest. `--format json` → machine manifest for an agent; text → summary.
 * `--write` → scaffold the skeleton docs (code sections filled; prose sections
 * inserted as agent-task placeholders), respecting human prose via markers.
 */
export function runGeneratePlan(projectDir, config, flags) {
  // `--profile <name>` previews a profile's doc set without needing `init` first.
  if (flags.profile) config = { ...config, profile: flags.profile };
  const plan = buildMemoryPlan(projectDir, config);

  // Existing mapped human documents grant ownership section-by-section. Check
  // every target before the first write so one malformed later file cannot
  // leave an earlier document partially updated.
  if (flags.write) {
    for (const doc of plan.docs) {
      const full = resolve(projectDir, doc.path);
      if (!isMappedDocPath(config, doc.path)) continue;
      if (!existsSync(full)) {
        if (mappedRolesForPath(config, doc.path).length > 1) {
          throw new Error(`Mapped document ${doc.path} serves multiple roles; whole-document scaffolding is unavailable.`);
        }
        continue;
      }
      const content = readFileSync(full, 'utf8');
      const fullyOwned = /^[ \t]*<!--\s*docguard:generated\s+true\s*-->[ \t]*$/mi.test(content);
      if (fullyOwned) assertMappedFullDocumentWrites(projectDir, config, mappedRolesForPath(config, doc.path));
      else for (const sec of doc.sections.filter(item => item.source === 'code')) {
        assertOwnedCodeSection(content, sec.id, doc.path);
      }
    }
  }

  if (flags.format === 'json') {
    console.log(JSON.stringify({
      project: config.projectName,
      profile: {
        languages: plan.profile.languages,
        frameworks: plan.profile.frameworks,
        polyglot: plan.profile.polyglot,
        kind: plan.profile.kind,
        ecosystems: plan.profile.ecosystems.map(e => ({
          dir: e.dir, language: e.language, framework: e.framework,
          ...(e.libraries?.length ? { libraries: e.libraries } : {}), kind: e.kind,
        })),
      },
      surface: {
        endpoints: plan.surface.endpoints.length,
        entities: plan.surface.entities.length,
        screens: plan.surface.screens.length,
        components: plan.surface.components.length,
        modules: plan.surface.modules.length,
        tests: { files: plan.surface.tests.totalFiles, cases: plan.surface.tests.totalCases },
        envVars: plan.surface.envVars.length,
        // Pattern-tier facts lower confidence whatever the kind
        // (docguard.python-extraction#FR-012).
        confidence: plan.surface.parserTiers?.degraded ? 'low' : surfaceConfidence(plan.profile.kind),
        parserTiers: plan.surface.parserTiers,
      },
      docs: plan.docs.map(d => ({
        path: d.path,
        sections: d.sections.map(s => s.source === 'code'
          ? { id: s.id, source: 'code' }
          : { id: s.id, source: 'human', task: s.task, grounding: s.grounding }),
      })),
      agentTasks: plan.agentTasks,
      notes: plan.notes || [],
      timestamp: new Date().toISOString(),
    }, null, 2));
    return;
  }

  // --write: scaffold the skeleton docs with code sections + agent-task placeholders.
  if (flags.write) {
    let wrote = 0;
    // spec 104 D7: the host heading is found through the resolver, and a heading
    // that has to be written is written in the project's language, never in English.
    const labels = labelContext(config);
    const unwritten = [];
    for (const doc of plan.docs) {
      const full = resolve(projectDir, doc.path);
      const title = basename(doc.path, '.md').replace(/-/g, ' ');
      const before = existsSync(full) ? readFileSync(full, 'utf-8') : null;
      let content = before ?? `# ${title}\n\n<!-- docguard:generated true -->\n`;
      const boundedMapped = isMappedDocPath(config, doc.path) && before !== null
        && !/^[ \t]*<!--\s*docguard:generated\s+true\s*-->[ \t]*$/mi.test(content);
      let previous = null;
      for (const sec of doc.sections) {
        const prior = previous;
        previous = sec.id;
        if (boundedMapped && sec.source !== 'code') continue;
        const existing = getSection(content, sec.id);
        if (existing) {
          // docguard.generated-docs-consistency#FR-009: a human section is
          // insert-only — re-running the plan used to replace an agent's prose
          // with the task placeholder. A pinned code section is hand-kept, as
          // `sync` already honors.
          if (sec.source !== 'code' || existing.attrs?.pinned !== undefined) continue;
          content = replaceSection(content, sec.id, sec.body).content;
          continue;
        }
        if (boundedMapped) continue;
        const body = sec.source === 'code'
          ? sec.body
          : `> **AI task:** ${sec.task}\n<!-- docguard:pending agent writes this section -->`;
        // A section with a heading is titled (FR-003); one without continues
        // the section before it.
        const position = !sec.heading && prior ? `after:${prior}` : 'end';
        const upserted = upsertSection(content, sec.id, body, { source: sec.source, heading: sec.heading || null, position, labels });
        content = upserted.content;
        if (upserted.languageNotSupported) unwritten.push({ doc: doc.path, heading: upserted.languageNotSupported });
      }
      // writeOwnedSections creates the parent dir (docs-implementation/ may not
      // exist yet) and keeps a .bak only when a byte a person owns would change.
      writeOwnedSections(full, before, content, { projectDir });
      wrote++;
    }
    // B7: register the scaffolded canonical docs so guard doesn't flag them.
    const registered = registerGeneratedCanonicalDocs(projectDir, plan.docs.map(d => d.path));
    console.log(`${c.bold}🔮 DocGuard Generate --plan --write — ${config.projectName}${c.reset}`);
    console.log(`  ${c.green}✅ Scaffolded ${wrote} doc(s)${c.reset} with code-truth sections + ${plan.agentTasks.length} agent task(s).`);
    if (registered > 0) {
      console.log(`  ${c.dim}Registered ${registered} canonical doc(s) in .docguard.json requiredFiles.${c.reset}`);
    }
    for (const note of plan.notes || []) {
      console.log(`  ${c.yellow}ℹ️  ${note}${c.reset}`);
    }
    for (const { doc, heading } of unwritten) {
      console.log(`  ${c.yellow}ℹ️  language-not-supported: ${doc}: wrote the "${heading}" block without a heading, because docs.language "${labels.tag}" has no heading for it. Put <!-- docguard:heading <id> --> under the heading you want, or add it to docs.labelAliases.${c.reset}`);
    }
    console.log(`  ${c.dim}Now have your AI agent write the prose sections (${c.cyan}${commandHint(projectDir, readAgentSurface(projectDir), 'fix', '--doc <name>')}${c.dim} gives the prompt), then ${c.cyan}docguard guard${c.dim}.${c.reset}\n`);
    return;
  }

  // Text summary.
  console.log(`${c.bold}🔮 DocGuard Generate Plan — ${config.projectName}${c.reset}`);
  console.log(`${c.dim}   ${plan.profile.polyglot ? 'Polyglot' : 'Single-language'}: ${plan.profile.languages.join(', ')} | frameworks: ${plan.profile.frameworks.join(', ') || '—'} | kind: ${plan.profile.kind}${c.reset}\n`);
  console.log(`  ${c.bold}Code-truth surface:${c.reset} ${plan.surface.modules.length} modules · ${plan.surface.tests.totalFiles} test files (${plan.surface.tests.totalCases} cases) · ${plan.surface.endpoints.length} endpoints · ${plan.surface.entities.length} entities · ${plan.surface.screens.length} screens · ${plan.surface.envVars.length} env vars\n`);
  const tiers = plan.surface.parserTiers;
  if (tiers && (tiers.endpoints.tier !== 'not-applicable' || tiers.entities.tier !== 'not-applicable')) {
    const color = tiers.degraded || tiers.patternRead ? c.yellow : c.dim;
    // docguard.coverage-followups#FR-001: say which surfaces a pattern read
    // because their language has no parser — partial, not low confidence.
    const patternRead = ['endpoints', 'entities'].filter(k => tiers[k].patternRead);
    const patternNote = patternRead.length
      ? ` (${patternRead.join(' and ')} read by pattern: no parser for ${(tiers.patternLanguages || []).join(', ') || 'that language'}; partial)`
      : '';
    console.log(`  ${color}Parser tier: endpoints ${tiers.endpoints.tier} · entities ${tiers.entities.tier}${tiers.degraded ? ' (low confidence)' : ''}${patternNote}${c.reset}\n`);
  }
  const webSurface = plan.surface.endpoints.length + plan.surface.entities.length + plan.surface.screens.length + plan.surface.components.length;
  if (surfaceConfidence(plan.profile.kind) === 'low' && webSurface > 0) {
    console.log(`  ${c.yellow}⚠️  Low-confidence surface:${c.reset} ${c.dim}this looks like a ${plan.profile.kind} (not a web app), so the HTTP/SDK/route surface above may be pattern-matches in your OWN source — not real usage. Verify before documenting; pin any corrected code section with ${c.cyan}pinned="reason"${c.dim}.${c.reset}\n`);
  }
  console.log(`  ${c.bold}Documents to build (${plan.docs.length}):${c.reset}`);
  for (const d of plan.docs) {
    const code = d.sections.filter(s => s.source === 'code').length;
    const prose = d.sections.filter(s => s.source === 'human').length;
    console.log(`    ${c.cyan}${d.path}${c.reset} ${c.dim}(${code} code section(s), ${prose} agent task(s))${c.reset}`);
  }
  for (const note of plan.notes || []) {
    console.log(`  ${c.yellow}ℹ️  ${note}${c.reset}`);
  }
  console.log(`\n  ${c.bold}🤖 Agent tasks (${plan.agentTasks.length}):${c.reset} ${c.dim}prose the AI must write, grounded in scanned facts.${c.reset}`);
  for (const t of plan.agentTasks) {
    console.log(`    ${c.dim}• [${t.doc} → ${t.sectionId}] ${t.instruction}${c.reset}`);
  }
  console.log(`\n  ${c.dim}Scaffold the skeleton: ${c.cyan}docguard generate --plan --write${c.dim} · Machine manifest: ${c.cyan}--plan --format json${c.reset}\n`);
}

// `generate --doc <name>` names, with the aliases `fix --doc` accepts.
const GENERATE_DOC_ROLES = {
  __proto__: null,
  architecture: 'architecture',
  'api-reference': 'apiReference', api: 'apiReference', apireference: 'apiReference',
  'data-model': 'dataModel', datamodel: 'dataModel',
  environment: 'environment', env: 'environment',
  'test-spec': 'testSpec', testspec: 'testSpec',
  security: 'security',
};

export function runGenerate(projectDir, config, flags) {
  // --spec <area>: an as-built Spec Kit spec for one area (specs/024-as-built-specs).
  if (flags.spec) {
    return runGenerateAsBuilt(projectDir, config, flags);
  }
  // --plan: emit the AI-powered "memory plan" — the agent task manifest. The CLI
  // builds the code-truth skeleton (marked sections) + tells the agent exactly
  // what prose to write per section. This is the language-aware Generate path.
  if (flags.plan) {
    return runGeneratePlan(projectDir, config, flags);
  }

  // --doc <name>: generate that one canonical document and nothing else.
  const only = flags.doc ? GENERATE_DOC_ROLES[String(flags.doc).toLowerCase().replace(/\.md$/, '')] : null;
  if (flags.doc && !only) {
    console.error(`${c.red}Unknown document: ${flags.doc}${c.reset}`);
    console.error(`${c.dim}Available: architecture, api-reference, data-model, environment, test-spec, security${c.reset}`);
    process.exitCode = 1;
    return;
  }
  const wants = role => !only || only === role;

  console.log(`${c.bold}🔮 DocGuard Generate — ${config.projectName}${c.reset}`);
  console.log(`${c.dim}   Directory: ${projectDir}${c.reset}`);
  console.log(`${c.dim}   Scanning codebase to generate canonical documentation...${c.reset}\n`);

  // ── 1. Detect Framework/Stack ──
  const stack = detectStack(projectDir);
  console.log(`  ${c.bold}Detected Stack:${c.reset}`);
  for (const [category, tech] of Object.entries(stack)) {
    if (tech) console.log(`    ${c.cyan}${category}:${c.reset} ${tech}`);
  }
  // docguard.analysis-disclosure#FR-005: a stack DocGuard has no analyzer for is named, so a zero below is not
  // read as a measurement.
  try {
    for (const eco of detectEcosystems(projectDir, config)) {
      if (eco.framework && NO_ROUTE_READER.has(eco.framework)) {
        console.log(`    ${c.yellow}${eco.framework} (no DocGuard analyzer: its routes, components, env vars and tests are not read, so the counts below are not measurements)${c.reset}`);
      }
    }
  } catch { /* detection is advisory here */ }
  console.log('');

  // ── 2. Detect Existing Doc Tools ──
  const docTools = detectDocTools(projectDir);
  if (docTools._detected.length > 0) {
    console.log(`  ${c.bold}Detected Documentation Tools:${c.reset}`);
    for (const tool of docTools._detected) {
      const info = docTools[tool];
      const details = info.config || info.path || info.middleware || '';
      let extra = '';
      if (tool === 'openapi' && info.endpoints) extra = ` — ${info.endpoints.length} endpoints, ${info.schemas?.length || 0} schemas`;
      if (tool === 'storybook' && info.storyCount) extra = ` — ${info.storyCount} stories`;
      console.log(`    ${c.cyan}${tool}:${c.reset} ${details}${extra}`);
    }
    console.log('');
  }

  // ── 3. Scan Project Structure ──
  // Facts the checks read come from the checks' own scanners, so guard run
  // straight after generate agrees with what was written
  // (docguard.generated-docs-consistency#FR-008, FR-010).
  const scan = scanProject(projectDir, config);

  // ── 4. Deep Scan Routes ──
  // The ecosystem-aware framework guard's API-surface check uses (a FastAPI,
  // Django or Gin project has no package.json framework to read).
  const routeFramework = [detectRouteFramework(projectDir, config), stack.framework].filter(Boolean).join(' ');
  const deepRoutes = scanRoutesDeep(projectDir, { ...stack, framework: routeFramework }, docTools, { config });
  if (deepRoutes.length > 0) {
    console.log(`  ${c.bold}Route Scanning:${c.reset} ${deepRoutes.length} endpoints found (source: ${deepRoutes[0]?.source || 'code'})`);
  }

  // ── 5. Deep Scan Schemas ──
  const deepSchemas = scanSchemasDeep(projectDir, stack, docTools, config);
  if (deepSchemas.entities.length > 0) {
    console.log(`  ${c.bold}Schema Scanning:${c.reset} ${deepSchemas.entities.length} entities, ${deepSchemas.relationships.length} relationships (source: ${deepSchemas.source})`);
  }
  console.log('');

  // ── 6. Generate Documents ──
  // Preflight every mapped whole-document target before the first generator
  // writes. Existing targets are skipped unless --force, so they do not need
  // ownership merely to run ordinary generation.
  const candidateRoles = ['architecture', ...(deepRoutes.length > 0 || only === 'apiReference' ? ['apiReference'] : []),
    'dataModel', 'environment', 'testSpec', 'security'].filter(wants);
  const writableRoles = candidateRoles.filter(role => {
    const target = resolveDocRole(projectDir, config, role);
    return !existsSync(target) || flags.force;
  });
  assertMappedFullDocumentWrites(projectDir, config, writableRoles);

  // ── Safety: warn if --force will overwrite existing files ──
  if (flags.force) {
    const targetFiles = only ? [docRolePath(config, only)] : [
      docRolePath(config, 'architecture'), docRolePath(config, 'apiReference'),
      docRolePath(config, 'dataModel'), docRolePath(config, 'environment'),
      docRolePath(config, 'testSpec'), docRolePath(config, 'security'),
      'AGENTS.md', 'CHANGELOG.md', 'DRIFT-LOG.md',
    ];
    const existing = targetFiles.filter(f => existsSync(resolve(projectDir, f)));
    if (existing.length > 0) {
      console.log(`  ${c.yellow}⚠️  --force: ${existing.length} existing file(s) will be overwritten.${c.reset}`);
      console.log(`  ${c.dim}   Backups saved as .bak files.${c.reset}\n`);
    }
  }

  let created = 0;
  let skipped = 0;

  // Generate ARCHITECTURE.md (arc42-aligned)
  if (wants('architecture')) {
    const archResult = generateArchitecture(projectDir, config, stack, scan, flags, docTools);
    if (archResult) { created++; } else { skipped++; }
  }

  // Generate API-REFERENCE.md (NEW — from deep route scanning)
  if (wants('apiReference') && (deepRoutes.length > 0 || only === 'apiReference')) {
    const apiResult = generateApiReference(projectDir, config, stack, deepRoutes, flags);
    if (apiResult) { created++; } else { skipped++; }
  }

  // Generate DATA-MODEL.md (enhanced with deep schema scanning)
  if (wants('dataModel')) {
    const dataResult = generateDataModel(projectDir, config, stack, scan, flags, deepSchemas);
    if (dataResult) { created++; } else { skipped++; }
  }

  // Generate ENVIRONMENT.md
  if (wants('environment')) {
    const envResult = generateEnvironment(projectDir, config, stack, scan, flags);
    if (envResult) { created++; } else { skipped++; }
  }

  // Generate TEST-SPEC.md
  if (wants('testSpec')) {
    const testResult = generateTestSpec(projectDir, config, stack, scan, flags);
    if (testResult) { created++; } else { skipped++; }
  }

  // Generate SECURITY.md
  if (wants('security')) {
    const secResult = generateSecurity(projectDir, config, stack, scan, flags);
    if (secResult) { created++; } else { skipped++; }
  }

  // Generate root files (AGENTS.md, CHANGELOG, DRIFT-LOG); --doc writes only its document.
  if (!only) {
    const rootResults = generateRootFiles(projectDir, config, stack, scan, flags, docTools);
    created += rootResults.created;
    skipped += rootResults.skipped;
  }

  // B7: keep guard coherent — register the canonical docs we emitted so the
  // traceability validator doesn't flag the generator's own output.
  const registered = registerGeneratedCanonicalDocs(projectDir, (only ? [only] : ['architecture', 'apiReference', 'dataModel', 'environment', 'testSpec', 'security'])
    .map(role => docRolePath(config, role)));

  console.log(`\n${c.bold}  ─────────────────────────────────────${c.reset}`);
  console.log(`  ${c.green}Generated: ${created}${c.reset}  Skipped: ${skipped} (already exist)`);
  if (registered > 0) {
    console.log(`  ${c.dim}Registered ${registered} canonical doc(s) in .docguard.json requiredFiles.${c.reset}`);
  }
  if (docTools._detected.length > 0) {
    console.log(`  ${c.dim}Leveraged: ${docTools._detected.join(', ')} (existing tools detected)${c.reset}`);
  }
  console.log(`\n  ${c.yellow}${c.bold}⚠️  Review all generated docs!${c.reset}`);
  console.log(`  ${c.dim}Generated docs are a starting point — review and refine them.${c.reset}`);
  console.log(`  ${c.dim}Run ${c.cyan}docguard score${c.dim} to check your CDD maturity.${c.reset}\n`);
}

// ── Stack Detection ────────────────────────────────────────────────────────

function detectStack(dir) {
  const stack = {
    language: null,
    framework: null,
    database: null,
    orm: null,
    testing: null,
    hosting: null,
    css: null,
    auth: null,
  };

  // Check package.json
  const pkgPath = resolve(dir, 'package.json');
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
    const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };

    // Language
    if (allDeps.typescript) stack.language = `TypeScript ${allDeps.typescript}`;
    else stack.language = 'JavaScript';

    // Framework
    if (allDeps.next) stack.framework = `Next.js ${allDeps.next}`;
    else if (allDeps.fastify) stack.framework = `Fastify ${allDeps.fastify}`;
    else if (allDeps.express) stack.framework = `Express ${allDeps.express}`;
    else if (allDeps.hono) stack.framework = `Hono ${allDeps.hono}`;
    else if (allDeps.nuxt) stack.framework = `Nuxt ${allDeps.nuxt}`;
    else if (allDeps.svelte || allDeps['@sveltejs/kit']) stack.framework = 'SvelteKit';
    else if (allDeps.react) stack.framework = `React ${allDeps.react}`;
    else if (allDeps.vue) stack.framework = `Vue ${allDeps.vue}`;
    else if (allDeps.angular || allDeps['@angular/core']) stack.framework = 'Angular';

    // Database
    if (allDeps['@aws-sdk/client-dynamodb'] || allDeps['aws-sdk']) stack.database = 'DynamoDB';
    else if (allDeps.pg || allDeps['@neondatabase/serverless']) stack.database = 'PostgreSQL';
    else if (allDeps.mysql2) stack.database = 'MySQL';
    else if (allDeps.mongoose || allDeps.mongodb) stack.database = 'MongoDB';
    else if (allDeps['better-sqlite3']) stack.database = 'SQLite';

    // ORM
    if (allDeps['drizzle-orm']) stack.orm = `Drizzle ${allDeps['drizzle-orm']}`;
    else if (allDeps['@prisma/client'] || allDeps.prisma) stack.orm = 'Prisma';
    else if (allDeps.typeorm) stack.orm = 'TypeORM';
    else if (allDeps.sequelize) stack.orm = 'Sequelize';
    else if (allDeps.knex) stack.orm = 'Knex.js';

    // Testing
    if (allDeps.vitest) stack.testing = 'Vitest';
    else if (allDeps.jest) stack.testing = 'Jest';
    else if (allDeps.mocha) stack.testing = 'Mocha';
    else if (allDeps.playwright || allDeps['@playwright/test']) stack.testing = 'Playwright';

    // CSS
    if (allDeps.tailwindcss) stack.css = `Tailwind ${allDeps.tailwindcss}`;
    else if (allDeps['styled-components']) stack.css = 'Styled Components';

    // Auth
    if (allDeps['next-auth']) stack.auth = 'NextAuth.js';
    else if (allDeps.passport) stack.auth = 'Passport.js';
    else if (allDeps['@auth0/auth0-react']) stack.auth = 'Auth0';
    else if (allDeps.bcryptjs || allDeps.bcrypt) stack.auth = 'Custom (bcrypt)';
  }

  // Check for Python
  if (existsSync(resolve(dir, 'requirements.txt')) || existsSync(resolve(dir, 'pyproject.toml'))) {
    stack.language = 'Python';
    // The framework comes from the same detector as init and generate --plan
    // (docguard.python-extraction#FR-010), so an app under app/main.py is
    // still scanned for routes.
    const eco = detectProjectProfile(dir).ecosystems.find(e => e.language === 'Python' && e.framework);
    if (eco) stack.framework = eco.framework;
    else if (existsSync(resolve(dir, 'manage.py'))) stack.framework = 'Django';
    else if (existsSync(resolve(dir, 'app.py')) || existsSync(resolve(dir, 'main.py'))) stack.framework = 'FastAPI/Flask';
  }

  // Check for Go
  if (existsSync(resolve(dir, 'go.mod'))) {
    stack.language = 'Go';
  }

  // Hosting detection
  if (existsSync(resolve(dir, 'amplify.yml'))) stack.hosting = 'AWS Amplify';
  else if (existsSync(resolve(dir, 'vercel.json'))) stack.hosting = 'Vercel';
  else if (existsSync(resolve(dir, 'Dockerfile'))) stack.hosting = 'Docker';
  else if (existsSync(resolve(dir, 'fly.toml'))) stack.hosting = 'Fly.io';
  else if (existsSync(resolve(dir, 'railway.json'))) stack.hosting = 'Railway';
  else if (existsSync(resolve(dir, 'render.yaml'))) stack.hosting = 'Render';

  return stack;
}

// ── Project Scanner ────────────────────────────────────────────────────────



function scanProject(dir, config = {}) {
  const scan = {
    routes: [],
    models: [],
    services: [],
    tests: [],
    envVars: [],
    components: [],
    middlewares: [],
    totalFiles: 0,
    totalLines: 0,
  };

  scanRoutes(dir, scan);
  scanModels(dir, scan);
  scanServices(dir, scan);
  scanTests(dir, scan);
  scanComponents(dir, scan);
  scanMiddlewares(dir, scan);
  scan.envVars = collectEnvVars(dir, config);
  scan.modules = scanModules(dir, config);
  scan.technologies = detectCodeTechnologies(dir, config);
  scan.authLibraries = detectIntegrations(dir, config).filter(i => i.category === 'Auth');

  // Count files and lines
  countFilesAndLines(dir, scan);

  // ── Filter test files out of source lists ──
  // Test files (*.test.*, *.spec.*, __tests__/) should NOT appear as source files
  const isTestFile = (f) => f.includes('__tests__') || f.includes('__test__') || /\.(test|spec)\.[^.]+$/.test(f);
  scan.routes = scan.routes.filter(f => !isTestFile(f));
  scan.models = scan.models.filter(f => !isTestFile(f));
  scan.services = scan.services.filter(f => !isTestFile(f));
  scan.components = scan.components.filter(f => !isTestFile(f));
  scan.middlewares = scan.middlewares.filter(f => !isTestFile(f));
  // Every test file the test-drift check (DDF002) and the plan's inventory see.
  // Files under a test directory count only when they are test files, so
  // fixtures and helpers are not listed as tests.
  const isTestLike = (f) => /(?:\.(?:test|spec)\.[^./]+|(?:^|\/)test_[^/]*\.py|(?:^|\/)tests\.py|_test\.(?:py|go)|_spec\.rb)$/.test(f);
  scan.tests = [...new Set([
    ...scan.tests.filter(isTestLike),
    ...collectCodeTests(dir, config),
    ...scanTestInventory(dir, config).files.map(t => t.file),
  ].map(f => f.replace(/\\/g, '/')))].sort();

  return scan;
}

function scanRoutes(dir, scan) {
  // Find routes
  ['src/app/api', 'src/routes', 'routes', 'api', 'src/api'].forEach(routeDir => {
    const fullDir = resolve(dir, routeDir);
    if (existsSync(fullDir)) {
      const files = getFilesRecursive(fullDir);
      for (const f of files) {
        scan.routes.push(relative(dir, f));
      }
    }
  });
}


function scanModels(dir, scan) {
  // Find models/entities
  ['src/models', 'models', 'src/entities', 'entities', 'src/schema', 'schema', 'prisma'].forEach(modelDir => {
    const fullDir = resolve(dir, modelDir);
    if (existsSync(fullDir)) {
      const files = getFilesRecursive(fullDir);
      for (const f of files) {
        scan.models.push(relative(dir, f));
      }
    }
  });
}


function scanServices(dir, scan) {
  // Find services
  ['src/services', 'services', 'src/lib', 'lib'].forEach(svcDir => {
    const fullDir = resolve(dir, svcDir);
    if (existsSync(fullDir)) {
      const files = getFilesRecursive(fullDir);
      for (const f of files) {
        scan.services.push(relative(dir, f));
      }
    }
  });
}


function scanTests(dir, scan) {
  // Find tests — top-level test dirs
  TEST_LOCATIONS.forEach(testDir => {
    const fullDir = resolve(dir, testDir);
    if (existsSync(fullDir)) {
      const files = getFilesRecursive(fullDir);
      for (const f of files) {
        scan.tests.push(relative(dir, f));
      }
    }
  });

  // Find co-located tests: src/**/__tests__/ and src/**/*.test.* / src/**/*.spec.*
  const srcDir = resolve(dir, 'src');
  if (existsSync(srcDir)) {
    walkDir(srcDir, (filePath) => {
      const rel = relative(dir, filePath);
      const isTestDir = rel.includes('__tests__') || rel.includes('__test__');
      const isTestFile = /\.(test|spec)\.[^.]+$/.test(rel);
      if ((isTestDir || isTestFile) && !scan.tests.includes(rel)) {
        scan.tests.push(rel);
      }
    });
  }

  // Read vitest/jest config for custom test patterns
  const testConfigs = ['vitest.config.ts', 'vitest.config.js', 'vitest.config.mts', 'jest.config.ts', 'jest.config.js'];
  for (const cfgFile of testConfigs) {
    const cfgPath = resolve(dir, cfgFile);
    if (existsSync(cfgPath)) {
      try {
        const cfgContent = readFileSync(cfgPath, 'utf-8');
        // Extract include patterns like: include: ['src/**/*.test.ts']
        const includeMatch = cfgContent.match(/include\s*:\s*\[([^\]]+)\]/);
        if (includeMatch) {
          // Parse the test root from the pattern (e.g., 'src/**/*.test.ts' → 'src')
          const patterns = includeMatch[1].match(/['"]([^'"]+)['"]/g);
          if (patterns) {
            for (const p of patterns) {
              const pattern = p.replace(/['"]|\s/g, '');
              // Extract root dir from glob (e.g., 'src/**/*.test.ts' → 'src')
              const rootDir = pattern.split('/')[0];
              if (rootDir && rootDir !== '**' && rootDir !== '*') {
                const fullDir = resolve(dir, rootDir);
                if (existsSync(fullDir)) {
                  walkDir(fullDir, (filePath) => {
                    const rel = relative(dir, filePath);
                    if (/\.(test|spec)\.[^.]+$/.test(rel) && !scan.tests.includes(rel)) {
                      scan.tests.push(rel);
                    }
                  });
                }
              }
            }
          }
        }
      } catch { /* config parse may fail */ }
      break; // Use first found config
    }
  }
}


function scanComponents(dir, scan) {
  // Find components
  ['src/components', 'components', 'src/ui'].forEach(compDir => {
    const fullDir = resolve(dir, compDir);
    if (existsSync(fullDir)) {
      const files = getFilesRecursive(fullDir);
      for (const f of files) {
        scan.components.push(relative(dir, f));
      }
    }
  });
}


function scanMiddlewares(dir, scan) {
  // Find middleware
  ['src/middleware', 'middleware', 'src/middlewares'].forEach(mwDir => {
    const fullDir = resolve(dir, mwDir);
    if (existsSync(fullDir)) {
      const files = getFilesRecursive(fullDir);
      for (const f of files) {
        scan.middlewares.push(relative(dir, f));
      }
    }
  });
}


function countFilesAndLines(dir, scan) {
  walkDir(dir, (filePath) => {
    scan.totalFiles++;
    try {
      const content = readFileSync(filePath, 'utf-8');
      scan.totalLines += content.split('\n').length;
    } catch { /* skip binary files */ }
  });
}

// v0.29 consolidation: traversal delegates to the shared canonical walker.
function walkDir(dir, callback) {
  sharedWalkFiles(dir, (fullPath) => {
    if (CODE_EXTENSIONS.has(extname(fullPath))) callback(fullPath);
  });
}

function getFilesRecursive(dir) {
  const results = [];
  sharedWalkFiles(dir, (fullPath) => results.push(fullPath));
  return results;
}
