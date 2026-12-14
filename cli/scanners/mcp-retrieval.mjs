/**
 * Bounded deterministic document search and requirement lookup behind
 * `docguard_search_docs` and `docguard_requirement` MCP tools.
 *
 * Read-only, no model calls, respects symlink confinement (`safeProjectPath`),
 * and caps result arrays & snippets so agents stay within small token budgets.
 *
 * @implements docguard.benchmarks-and-mcp-retrieval#FR-002 {scope=file}
 */

import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { listCanonicalDocs } from '../shared-ignore.mjs';
import { rootAgentDocs } from '../shared-agent-instructions.mjs';
import { gitIgnoredPaths } from '../shared-git.mjs';
import { treeKey } from '../sensor-cache.mjs';
import { docStructure } from './doc-references.mjs';
import { instructionFilesOnDisk, safeProjectPath } from './instruction-scopes.mjs';
import { computeAnchorStatus, testReferences } from './anchors.mjs';
import { resolveStatePath } from '../shared-state-paths.mjs';

const VALID_SCOPES = new Set(['all', 'canonical', 'specs', 'agent']);
const MAX_SEARCH_LIMIT = 25;
const DEFAULT_SEARCH_LIMIT = 10;
const MAX_QUERY_CHARS = 512;
const MAX_QUERY_TERMS = 24;
const MAX_FILE_BYTES = 512 * 1024;
const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
const SNIPPET_MAX_CHARS = 240;
const REQUIREMENT_ITEM_CAP = 100;
const MAX_BARE_MATCHES = 25;
const _anchorStatusCache = new Map();
const MAX_ANCHOR_STATUS_CACHE = 4;

function listSpecDocs(projectDir) {
  const specsDir = resolve(projectDir, 'specs');
  if (!existsSync(specsDir)) return [];
  let entries;
  try {
    if (lstatSync(specsDir).isSymbolicLink()) return [];
    entries = readdirSync(specsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
  const out = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
    const rel = `specs/${entry.name}/spec.md`;
    if (existsSync(resolve(projectDir, rel))) out.push(rel);
  }
  return out;
}

function discoverDocs(projectDir, config, scope) {
  if (!VALID_SCOPES.has(scope)) {
    throw new Error(`Invalid search scope ${JSON.stringify(scope)}; expected one of: all, canonical, specs, agent.`);
  }
  const relPosix = p => String(p || '').replaceAll('\\', '/').replace(/^\.\//, '');
  const candidates = new Set();
  if (scope === 'all' || scope === 'canonical') {
    for (const doc of listCanonicalDocs(projectDir, { config })) {
      candidates.add(relPosix(doc.rel));
    }
  }
  if (scope === 'all' || scope === 'specs') {
    for (const specRel of listSpecDocs(projectDir)) candidates.add(specRel);
  }
  if (scope === 'all' || scope === 'agent') {
    for (const rel of rootAgentDocs(projectDir, config)) candidates.add(relPosix(rel));
    for (const rel of instructionFilesOnDisk(projectDir).files) candidates.add(relPosix(rel));
  }
  const safe = [];
  for (const rel of [...candidates].sort()) {
    if (extname(rel).toLowerCase() !== '.md') continue;
    if (safeProjectPath(projectDir, rel) === null) continue;
    const abs = resolve(projectDir, rel);
    try {
      if (!existsSync(abs) || lstatSync(abs).isSymbolicLink()) continue;
    } catch { continue; }
    safe.push(rel);
  }
  const ignoreInfo = safe.length ? gitIgnoredPaths(projectDir, safe) : null;
  if (ignoreInfo?.ignored?.size) {
    return safe.filter(rel => !ignoreInfo.ignored.has(rel));
  }
  // When git metadata is absent, still exclude local-only instruction files (e.g. CLAUDE.local.md).
  return safe.filter(rel => !/(?:^|\/)(?:CLAUDE|AGENTS)\.local\.md$/i.test(rel));
}

function boundedSnippet(text, terms) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= SNIPPET_MAX_CHARS) return clean;
  const lower = clean.toLowerCase();
  const hitIndex = terms.reduce((best, term) => {
    const idx = lower.indexOf(term);
    return idx >= 0 && (best < 0 || idx < best) ? idx : best;
  }, -1);
  if (hitIndex < 0) return `${clean.slice(0, SNIPPET_MAX_CHARS - 1)}…`;
  const start = Math.max(0, hitIndex - 60);
  const end = Math.min(clean.length, start + SNIPPET_MAX_CHARS);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end).trim()}${end < clean.length ? '…' : ''}`.slice(0, SNIPPET_MAX_CHARS);
}

function scoreSlice(sliceText, headingText, phrase, terms) {
  const headingLower = String(headingText || '').toLowerCase();
  const bodyLower = sliceText.toLowerCase();
  let headingHits = 0;
  let bodyHits = 0;
  let termsPresent = 0;
  for (const term of terms) {
    const inHeading = headingLower.includes(term);
    const inBody = bodyLower.includes(term);
    if (inHeading) headingHits++;
    if (inBody) bodyHits++;
    if (inHeading || inBody) termsPresent++;
  }
  if (termsPresent === 0) return 0;
  const phraseHit = phrase && (headingLower.includes(phrase) || bodyLower.includes(phrase)) ? 10 : 0;
  const allTermsBonus = terms.length > 1 && termsPresent === terms.length ? 4 : 0;
  return phraseHit + (headingHits * 5) + (bodyHits * 2) + allTermsBonus;
}

function sectionIdForLine(sections, line) {
  const hit = sections.find(s => line >= s.startLine && line <= s.endLine);
  return hit ? hit.id : null;
}

/**
 * Bounded search across canonical docs, specs, and/or agent instruction files.
 * Returns ranked section snippets with `docguard_read_section` drill-down hints.
 */
export function searchDocs(projectDir, config = {}, { query, scope = 'all', limit = DEFAULT_SEARCH_LIMIT } = {}) {
  if (typeof query !== 'string' || !query.trim()) {
    throw new Error('query must be a non-empty string.');
  }
  const cleanQuery = query.trim();
  if (cleanQuery.length > MAX_QUERY_CHARS) {
    throw new Error(`query must be at most ${MAX_QUERY_CHARS} characters.`);
  }
  const cappedLimit = Math.min(Math.max(1, Number.isInteger(limit) ? limit : Number(limit) || DEFAULT_SEARCH_LIMIT), MAX_SEARCH_LIMIT);
  const resolvedScope = typeof scope === 'string' && scope.trim() ? scope.trim() : 'all';
  const docs = discoverDocs(projectDir, config, resolvedScope);

  const phrase = cleanQuery.toLowerCase();
  const terms = [...new Set(phrase.split(/\s+/).filter(Boolean))].slice(0, MAX_QUERY_TERMS);
  const hits = [];
  let bytesRead = 0;
  let truncatedByBudget = false;

  for (const doc of docs) {
    const absDoc = resolve(projectDir, doc);
    let docBytes = 0;
    try { docBytes = statSync(absDoc).size; } catch { continue; }
    if (docBytes > MAX_FILE_BYTES) {
      truncatedByBudget = true;
      continue;
    }
    if ((bytesRead + docBytes) > MAX_TOTAL_BYTES) {
      truncatedByBudget = true;
      break;
    }
    let structure;
    let lines;
    try {
      structure = docStructure(projectDir, config, doc);
      const raw = readFileSync(absDoc, 'utf8');
      bytesRead += Buffer.byteLength(raw, 'utf8');
      lines = raw.split('\n');
    } catch {
      continue;
    }
    const headings = structure.headings?.items || [];
    const sections = structure.sections?.items || [];
    const ranges = headings.length
      ? headings.map((h, i) => ({
        heading: h.text,
        anchor: h.anchor,
        startLine: h.startLine,
        endLine: headings[i + 1] ? headings[i + 1].startLine - 1 : lines.length,
      }))
      : [{ heading: null, anchor: null, startLine: 1, endLine: lines.length }];

    for (const slice of ranges) {
      const sliceLines = lines.slice(slice.startLine - 1, slice.endLine);
      const sliceText = sliceLines.join('\n');
      const score = scoreSlice(sliceText, slice.heading, phrase, terms);
      if (score === 0) continue;

      const offset = sliceLines.findIndex(line => {
        const lower = line.toLowerCase();
        return lower.includes(phrase) || terms.some(term => lower.includes(term));
      });
      const matchLine = offset >= 0 ? slice.startLine + offset : slice.startLine;
      const snippetSource = offset >= 0 ? sliceLines.slice(Math.max(0, offset - 1), offset + 3).join(' ') : sliceText;
      const sectionId = sectionIdForLine(sections, matchLine);
      const readArgs = sectionId
        ? { doc, id: sectionId }
        : slice.anchor
          ? { doc, anchor: slice.anchor }
          : { doc, line: matchLine };

      hits.push({
        doc,
        heading: slice.heading,
        anchor: slice.anchor,
        sectionId,
        line: matchLine,
        score,
        snippet: boundedSnippet(snippetSource, terms),
        readHint: { tool: 'docguard_read_section', arguments: readArgs },
      });
    }
  }

  hits.sort((a, b) => b.score - a.score || a.doc.localeCompare(b.doc) || a.line - b.line);
  const results = hits.slice(0, cappedLimit);
  return {
    query: cleanQuery,
    scope: resolvedScope,
    totalMatches: hits.length,
    truncated: truncatedByBudget || hits.length > results.length,
    results,
  };
}

function readRegistryMap(projectDir) {
  const map = new Map();
  const state = resolveStatePath(projectDir, 'specs');
  if (!state.exists) return map;
  try {
    const data = JSON.parse(readFileSync(state.abs, 'utf8'));
    for (const spec of Array.isArray(data?.specs) ? data.specs : []) {
      if (!spec?.specId) continue;
      map.set(spec.specId, {
        delivery: spec.reviewed?.lifecycle?.delivery || null,
        approval: spec.reviewed?.approval?.status || null,
        lastReviewedRevision: spec.reviewed?.reconciliation?.lastReviewedRevision || null,
      });
    }
  } catch { /* corrupt/partial registry leaves metadata null */ }
  return map;
}

function cachedAnchorSnapshot(projectDir, config) {
  const key = `${resolve(projectDir)}|${treeKey(projectDir)}|${JSON.stringify(config || {})}`;
  if (_anchorStatusCache.has(key)) {
    const val = _anchorStatusCache.get(key);
    _anchorStatusCache.delete(key);
    _anchorStatusCache.set(key, val);
    return val;
  }
  const anchorStatus = computeAnchorStatus(projectDir, config, { ripple: false, tests: true });
  const registry = readRegistryMap(projectDir);
  const refs = testReferences(projectDir, config, anchorStatus.index);
  const snapshot = { anchorStatus, registry, refs };
  if (_anchorStatusCache.size >= MAX_ANCHOR_STATUS_CACHE) {
    _anchorStatusCache.delete(_anchorStatusCache.keys().next().value);
  }
  _anchorStatusCache.set(key, snapshot);
  return snapshot;
}

/**
 * Resolve one requirement by full (`specId#FR-001`) or bare (`FR-001`) ID,
 * returning its definition, spec status, anchored code links, and @req tests.
 */
export function lookupRequirement(projectDir, config = {}, { id } = {}) {
  if (typeof id !== 'string' || !id.trim()) {
    throw new Error('id must be a non-empty string.');
  }
  const cleanId = id.trim();
  const hashIdx = cleanId.indexOf('#');
  const targetSpecId = hashIdx >= 0 ? cleanId.slice(0, hashIdx) : null;
  const targetReqId = hashIdx >= 0 ? cleanId.slice(hashIdx + 1) : cleanId;

  const { anchorStatus, registry, refs } = cachedAnchorSnapshot(projectDir, config);

  const entries = [];
  if (targetSpecId) {
    const direct = anchorStatus.index.byQualified.get(cleanId);
    if (direct) entries.push(direct);
  } else {
    entries.push(...(anchorStatus.index.byId.get(targetReqId) || []));
  }

  // Deduplicate by identity (byQualified may map file#id and specId#id to same entry)
  const unique = [...new Map(entries.map(e => [e.identity, e])).values()]
    .sort((a, b) => a.identity.localeCompare(b.identity));
  const capped = targetSpecId ? unique : unique.slice(0, MAX_BARE_MATCHES);

  const linksByReq = new Map();
  for (const link of anchorStatus.links) {
    const list = linksByReq.get(link.requirement) || [];
    list.push({
      file: link.file,
      line: link.tagLine,
      anchor: link.anchor,
      scope: link.scope,
      verb: link.verb,
      state: link.state,
      tier: link.tier,
    });
    linksByReq.set(link.requirement, list);
  }

  const matches = capped.map(entry => {
    const def = entry.definition;
    const identity = entry.identity;
    const anchors = (linksByReq.get(identity) || []).slice(0, REQUIREMENT_ITEM_CAP);
    const tests = [...(refs.get(identity)?.values() || [])]
      .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
      .slice(0, REQUIREMENT_ITEM_CAP);
    return {
      specId: entry.specId || null,
      requirementId: def.id,
      fullId: identity,
      doc: def.file,
      line: def.line,
      text: boundedSnippet(def.block || def.text, []),
      specStatus: entry.specId ? (registry.get(entry.specId) || null) : null,
      anchors,
      tests,
    };
  });

  return {
    id: cleanId,
    found: matches.length > 0,
    totalMatches: unique.length,
    truncated: unique.length > capped.length,
    matches,
  };
}
