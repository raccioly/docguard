#!/usr/bin/env node
/**
 * Copy schemas/*.json to docs/schemas/, so every
 * https://raccioly.github.io/docguard/schemas/<name>.json URL DocGuard writes
 * resolves. GitHub Pages builds this repository from main:/docs.
 *
 *   node tools/publish-schemas.mjs           # write
 *   node tools/publish-schemas.mjs --check   # exit 1 when a copy is missing, differs or is stale (CI, tests)
 *
 * The copies are byte-identical; schemas/ stays the source.
 *
 * @implements docguard.audit-code-fixes#FR-011
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCE_DIR = 'schemas';
export const PUBLISHED_DIR = 'docs/schemas';

/** The differences between schemas/ and docs/schemas/, as { missing, differs, stale } file-name lists. */
export function schemaDrift(root = ROOT) {
  const json = dir => (existsSync(join(root, dir)) ? readdirSync(join(root, dir)).filter(n => n.endsWith('.json')).sort() : []);
  const source = json(SOURCE_DIR);
  const published = json(PUBLISHED_DIR);
  const missing = source.filter(n => !published.includes(n));
  const differs = source.filter(n => published.includes(n)
    && !readFileSync(join(root, SOURCE_DIR, n)).equals(readFileSync(join(root, PUBLISHED_DIR, n))));
  const stale = published.filter(n => !source.includes(n));
  return { source, missing, differs, stale };
}

function main(argv) {
  const check = argv.includes('--check');
  const drift = schemaDrift();
  const problems = [
    ...drift.missing.map(n => `missing: ${PUBLISHED_DIR}/${n}`),
    ...drift.differs.map(n => `differs: ${PUBLISHED_DIR}/${n}`),
    ...drift.stale.map(n => `stale: ${PUBLISHED_DIR}/${n} (no ${SOURCE_DIR}/${n})`),
  ];
  if (check) {
    if (problems.length === 0) {
      console.log(`${PUBLISHED_DIR}/ is current (${drift.source.length} schemas).`);
      return 0;
    }
    console.log(`Out of date — run \`node tools/publish-schemas.mjs\`:\n  ${problems.join('\n  ')}`);
    return 1;
  }
  mkdirSync(join(ROOT, PUBLISHED_DIR), { recursive: true });
  for (const n of [...drift.missing, ...drift.differs]) writeFileSync(join(ROOT, PUBLISHED_DIR, n), readFileSync(join(ROOT, SOURCE_DIR, n)));
  for (const n of drift.stale) rmSync(join(ROOT, PUBLISHED_DIR, n));
  console.log(problems.length ? `Published:\n  ${problems.join('\n  ')}` : `${PUBLISHED_DIR}/ is current (${drift.source.length} schemas).`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
