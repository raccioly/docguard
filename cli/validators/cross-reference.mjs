/**
 * Cross-Reference Validator — S-8 / K-7
 *
 * Scans canonical docs for cross-references between docs and verifies they
 * resolve. Catches stale links when a section is renamed or removed.
 *
 * Reference forms supported (in rough order of frequency):
 *   - Markdown relative links:        [text](./OTHER.md)
 *                                     [text](./OTHER.md#anchor)
 *                                     [text](#anchor-in-same-doc)
 *                                     [text](<path with spaces.md>)
 *   - Obsidian wikilinks:             [[OTHER]]  [[OTHER#Heading]]  [[OTHER|alias]]
 *     Validated only when the repo shows wikilinks-are-files evidence
 *     (`.obsidian/` exists, or at least one wikilink target resolves) — some
 *     repos use [[name]] as a non-file convention (template placeholders,
 *     memory links) and must not be flagged. Image embeds `![[x.png]]` are
 *     never treated as doc links.
 *   - Bare anchor refs:               see §3.2 ARCHITECTURE.md
 *                                     (Section 3.2 in DATA-MODEL.md)
 *   - Bracketed section refs:         [Section X.Y]
 *                                     [ARCHITECTURE.md § Components]
 *
 * For each ref we extract: target_file (optional), anchor (optional). Then
 * we check:
 *   1. target_file exists (relative to projectDir or canonical doc dir)
 *   2. anchor resolves to a heading or an explicit `<a name="...">` in that file
 *
 * Zero NPM dependencies. Pure Node.js built-ins.
 *
 * @req SC-K7-001 — broken markdown links between canonical docs are reported
 * @req SC-K7-002 — broken intra-doc anchors are reported
 * @req SC-K7-003 — external URLs (http/https) are NOT checked (those are not our problem)
 * @req SC-K7-004 — code-fenced examples don't trigger false positives
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname, basename, relative } from 'node:path';
import { mkFinding, resultFromFindings } from '../findings.mjs';
import { resolveDocDirs } from '../shared.mjs';
import { walkFiles, listCanonicalDocs } from '../shared-ignore.mjs';
import { contractFields } from '../shared-result-contract.mjs';
import { explainPaddedEmpty, sample } from '../shared-project-evidence.mjs';

// Heading slugs and extraction are shared with the MCP doc tools
// (docguard.mcp-doc-tools#FR-004), so they live in a shared module; the
// re-export keeps this module's public surface unchanged.
export { slugifyHeading, extractHeadings } from '../shared-headings.mjs';
import { slugifyHeading, extractHeadings } from '../shared-headings.mjs';

/**
 * Extract all candidate cross-references from a markdown file.
 *
 * Returns an array of { source, file, anchor, raw } where:
 *   - source = path of the document containing the reference (for reporting)
 *   - file   = target file path, RELATIVE to the source file's directory.
 *              null if the link is intra-doc (just `#anchor`).
 *   - anchor = anchor part without `#`. null if no anchor.
 *   - raw    = the original text matched (for error messages)
 *
 * Skips:
 *   - External http(s) URLs (not our problem)
 *   - mailto: links
 *   - Code-fenced blocks
 *   - Inline `code` with backticks
 */
export function extractRefs(content, sourcePath) {
  const refs = [];
  const lines = content.split('\n');
  let inCodeFence = false;

  // [text](target)  where target is one of:
  //   ./RELATIVE.md
  //   ../OTHER.md#anchor
  //   #intra-doc-anchor
  //   <path with spaces.md>   (CommonMark angle-bracket form)
  // We DON'T match http(s) targets here.
  const markdownLinkRe = /\[([^\]]+)\]\(((?!https?:|mailto:)[^)]+)\)/g;
  // [[Target]] / [[Target#Heading]] / [[Target|alias]]. The (?<!!) guard
  // excludes Obsidian image embeds ![[img.png]] — an embed is content, not a
  // doc cross-reference.
  const wikiLinkRe = /(?<!!)\[\[([^\]|#\n]+)(?:#([^\]|\n]*))?(?:\|[^\]\n]*)?\]\]/g;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('```')) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;

    // Strip inline `code` so we don't match links inside it
    const stripped = line.replace(/`[^`]+`/g, '');

    let m;
    markdownLinkRe.lastIndex = 0;
    while ((m = markdownLinkRe.exec(stripped)) !== null) {
      const target = m[2].trim();
      let cleanTarget;
      if (target.startsWith('<') && target.includes('>')) {
        // Angle-bracket form: the target is everything inside <…>, spaces allowed.
        cleanTarget = target.slice(1, target.indexOf('>'));
      } else {
        // Drop any title text: [foo](bar "title") → bar
        cleanTarget = target.split(/\s+/)[0];
      }
      const hashIdx = cleanTarget.indexOf('#');
      let file, anchor;
      if (hashIdx === 0) {
        // Intra-doc anchor only
        file = null;
        anchor = cleanTarget.slice(1);
      } else if (hashIdx > 0) {
        file = cleanTarget.slice(0, hashIdx);
        anchor = cleanTarget.slice(hashIdx + 1);
      } else {
        file = cleanTarget;
        anchor = null;
      }
      // `./repo.md?x=1#setup` targets repo.md — the query never names a file.
      if (file) file = file.split('?')[0];
      refs.push({ source: sourcePath, file, anchor, raw: m[0], line: i + 1 });
    }

    wikiLinkRe.lastIndex = 0;
    while ((m = wikiLinkRe.exec(stripped)) !== null) {
      const target = m[1].trim();
      if (!target) continue;
      const anchor = m[2] !== undefined ? m[2].trim() : null;
      refs.push({ source: sourcePath, file: target, anchor: anchor || null, raw: m[0], line: i + 1, wiki: true });
    }
  }

  return refs;
}

/**
 * Basename-stem → path index of every markdown file in the project's doc
 * homes plus the already-collected canonical docs. Obsidian resolves
 * wikilinks vault-wide by basename; this is the named-doc-dirs equivalent
 * (never an arbitrary-subdir walk).
 */
function buildWikiIndex(projectDir, config, docs) {
  const idx = new Map();
  const add = (p) => {
    const stem = basename(p).replace(/\.mdx?$/i, '').toLowerCase();
    if (!idx.has(stem)) idx.set(stem, p);
  };
  for (const d of docs) add(d);
  for (const d of resolveDocDirs(projectDir, config)) {
    const abs = resolve(projectDir, d);
    if (!existsSync(abs)) continue;
    // A backup-named document is not a document (specs/100-file-kinds D6).
    walkFiles(abs, (full) => { if (/\.mdx?$/i.test(full)) add(full); }, { root: resolve(projectDir), config, skipKinds: ['backup'] });
  }
  return idx;
}

/** Resolve a wikilink target: sibling path, project root, then vault index. */
function resolveWikiTarget(sourcePath, target, projectDir, wikiIndex) {
  const withExt = /\.mdx?$/i.test(target) ? target : `${target}.md`;
  for (const base of [dirname(sourcePath), projectDir]) {
    const p = resolve(base, withExt);
    if (existsSync(p)) return p;
  }
  const stem = basename(withExt).replace(/\.mdx?$/i, '').toLowerCase();
  return wikiIndex.get(stem) || null;
}

/**
 * Resolve a target file path relative to a source markdown file.
 * Returns the absolute path or null if the file doesn't exist.
 */
/**
 * S-12: Suggest the closest matching anchor when a broken-anchor warning
 * fires. Uses a cheap two-pass match:
 *   1. Exact substring match (anchor is contained in or contains a heading)
 *   2. Levenshtein-like edit-distance within a budget (max 3 edits)
 *
 * Returns the best-matching slug string, or null when no candidate scores
 * well enough to suggest with confidence. Suggestion threshold tuned so
 * cosmetic typos surface but unrelated headings don't false-positive.
 *
 * @param {string} broken - the slug the user wrote (e.g. "athena-setup")
 * @param {Set<string>} candidates - anchors that exist in the target doc
 * @returns {string|null}
 */
export function suggestAnchor(broken, candidates) {
  if (!broken || !candidates || candidates.size === 0) return null;

  // Pass 1: substring containment — high-confidence match. Both sides must
  // be at least 4 chars to avoid spurious matches against very short anchors
  // (e.g. `#a` would otherwise match any broken slug containing the letter a).
  // Hand-set matching floor, not a fitted value. Deriving it from observed
  // feedback requires a strictly proper scoring rule —
  // docguard.calibrated-finding-channels#FR-018.
  const MIN_SUBSTRING = 4;
  for (const c of candidates) {
    if (c.length < MIN_SUBSTRING || broken.length < MIN_SUBSTRING) continue;
    if (c.startsWith(broken) || broken.startsWith(c) || c.includes(broken) || broken.includes(c)) {
      // Additionally require >= 50% overlap of the shorter into the longer.
      // Avoids "user-id" matching "user-management-and-administration" via
      // the bare "user" prefix.
      const overlap = Math.min(c.length, broken.length) / Math.max(c.length, broken.length);
      if (overlap >= 0.5) return c;
    }
  }

  // Pass 2: edit distance — pick the closest if within budget.
  let best = null;
  let bestDist = Infinity;
  for (const c of candidates) {
    // Cheap early-out: huge length difference can't be within budget.
    if (Math.abs(c.length - broken.length) > 8) continue;
    const d = editDistance(broken, c);
    if (d < bestDist) { bestDist = d; best = c; }
  }
  // Budget: max(3, length / 5) — proportional to slug length but cap small.
  const budget = Math.max(3, Math.floor(broken.length / 5));
  if (bestDist <= budget) return best;
  return null;
}

/**
 * Levenshtein edit distance. O(m·n) time, O(min) space. We bound input
 * size before calling (S-12's pass 2 pre-filters), so a textbook impl is
 * fine. Adding a dependency for one cheap routine isn't worth it.
 */
function editDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array(b.length + 1);
  let curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,        // deletion
        curr[j - 1] + 1,    // insertion
        prev[j - 1] + cost, // substitution
      );
    }
    [prev, curr] = [curr, prev];
  }
  return prev[b.length];
}

function resolveTarget(sourcePath, targetRel, projectDir) {
  if (!targetRel) return null;
  // B-6: try BOTH the literal path and the URL-decoded form. CommonMark
  // accepts `[name](../Client%20Documentation/foo.md)` for paths with spaces,
  // and the decoded form (`../Client Documentation/foo.md`) is what hits the
  // filesystem. The angle-bracket form `<../Client Documentation/foo.md>` is
  // already non-URL-encoded by the time it reaches us. Try literal first
  // (handles paths that legitimately contain `%`), then decoded.
  const candidates = [targetRel];
  try {
    const decoded = decodeURIComponent(targetRel);
    if (decoded !== targetRel) candidates.push(decoded);
  } catch {
    // Malformed % escapes — fall back to literal-only.
  }
  for (const cand of candidates) {
    // Try relative to source's directory first
    const fromSource = resolve(dirname(sourcePath), cand);
    if (existsSync(fromSource)) return fromSource;
    // Also try from project root (some authors write `docs-canonical/X.md`)
    const fromRoot = resolve(projectDir, cand);
    if (existsSync(fromRoot)) return fromRoot;
  }
  return null;
}

/**
 * Collect canonical markdown docs to scan. Same selection logic as other
 * validators — `docs-canonical/`, root tracking files, and AGENTS.md.
 */
function collectCanonicalDocs(projectDir) {
  const docs = listCanonicalDocs(projectDir).map(d => d.abs); // recursive
  // Standard root-level docs that are commonly cross-referenced. We index
  // them so links like [CONTRIBUTING.md](CONTRIBUTING.md#some-section) can
  // resolve. The list is conservative — adding everything would pull in
  // boilerplate (LICENSE, NOTICE) that doesn't have meaningful headings.
  for (const f of [
    'README.md', 'AGENTS.md', 'CHANGELOG.md', 'DRIFT-LOG.md', 'ROADMAP.md',
    'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md',
    'PHILOSOPHY.md', 'STANDARD.md', 'COMPARISONS.md',
  ]) {
    const p = resolve(projectDir, f);
    if (existsSync(p)) docs.push(p);
  }
  return docs;
}

/**
 * Markdown documents in the project's documentation homes (docs/ and the other
 * homes `docs.dirs` names) that Cross-Reference does not read, and that link to
 * another document: the layout it does not recognize.
 */
function unreadDocsWithLinks(projectDir, config, read) {
  const readSet = new Set(read);
  const out = [];
  for (const dir of resolveDocDirs(projectDir, config)) {
    const abs = resolve(projectDir, dir);
    if (!existsSync(abs)) continue;
    walkFiles(abs, (full) => {
      if (!full.toLowerCase().endsWith('.md') || readSet.has(full)) return;
      let content;
      try { content = readFileSync(full, 'utf-8'); } catch { return; }
      if (extractRefs(content, full).some(r => !r.wiki && (!r.file || r.file.toLowerCase().endsWith('.md')))) out.push(relative(projectDir, full).replace(/\\/g, '/'));
    }, { root: resolve(projectDir), config, skipKinds: ['backup'] });
  }
  return out.sort();
}

/**
 * Does this kind of check belong to the project? It does when the documents it
 * reads state a link to another markdown document or an anchor, or when
 * documents it does not read do (a layout it does not recognize). A project
 * whose documents link to nothing has nothing of this kind.
 *
 * @implements docguard.strict-by-default#FR-006
 */
export function applies(projectDir, config = {}) {
  const docs = collectCanonicalDocs(projectDir);
  let links = 0;
  let wiki = 0;
  for (const doc of docs) {
    let content;
    try { content = readFileSync(doc, 'utf-8'); } catch { continue; }
    for (const ref of extractRefs(content, doc)) {
      if (ref.wiki) wiki++;
      else if (!ref.file || ref.file.toLowerCase().endsWith('.md')) links++;
    }
  }
  if (links > 0) return { applies: true, kind: 'recognized', evidence: `${links} markdown link(s) or anchor(s) between the ${docs.length} document(s) it reads` };
  const elsewhere = unreadDocsWithLinks(projectDir, config, docs);
  if (elsewhere.length > 0) return { applies: true, kind: 'unrecognized-layout', files: elsewhere, evidence: `${elsewhere.length} document(s) outside docs-canonical/ link to other documents (${sample(elsewhere)}), a layout Cross-Reference does not read` };
  if (wiki > 0) return { applies: true, kind: 'wikilinks', evidence: `${wiki} wikilink(s) in the documents it reads, none of which resolves to a file` };
  return { applies: false, kind: 'none', evidence: docs.length === 0
    ? 'no document in docs-canonical/ and none of README.md, AGENTS.md, CHANGELOG.md, CONTRIBUTING.md and the other root documents it reads'
    : `${docs.length} document(s) read, none with a link to another markdown document or an anchor` };
}

const READS = 'docs-canonical/**/*.md, the documents a docs.roles mapping names, and the root README.md, AGENTS.md, CHANGELOG.md, DRIFT-LOG.md, ROADMAP.md, CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md, PHILOSOPHY.md, STANDARD.md and COMPARISONS.md';
function emptyFor(d) {
  if (d.kind === 'unrecognized-layout') {
    return { emptyCause: 'layout-not-recognized', note: `Cross-Reference read no link where it looks: ${d.evidence}.`, howToConfigure: `Cross-Reference reads ${READS}. Found links in: ${sample(d.files, 5)}, which it does not read. Your documents stay where they are, so their relative links keep resolving. If one of them is a role document (architecture, dataModel, security, testSpec, environment, apiReference or requirements), map it in .docguard.json, for example "docs": { "roles": { "architecture": "docs/ARCHITECTURE.md" } }, and Cross-Reference reads it there. Documents that are not a role are not read for links yet: that is a limit of DocGuard, and \`docguard feedback\` reports the layout.` };
  }
  if (d.kind === 'wikilinks') {
    return { emptyCause: 'layout-not-recognized', note: `Cross-Reference skipped the wikilinks it found: ${d.evidence}.`, howToConfigure: 'Cross-Reference validates [[wikilinks]] only when the repository shows they are file links: a `.obsidian/` directory exists, or at least one [[name]] resolves to a document. Add the `.obsidian/` directory if this is an Obsidian vault, or link documents with markdown links ([text](./OTHER.md)).' };
  }
  return { emptyCause: 'nothing-of-this-kind', note: `Cross-Reference found no document link to check: ${d.evidence}.`, howToConfigure: `Nothing to configure unless the documents link to each other: Cross-Reference checks markdown links, anchors and wikilinks in ${READS}.` };
}

/**
 * Validator entrypoint — matches the standard signature returning
 * { errors, warnings, passed, total }.
 *
 * v0.29: migrated to structured findings (XRF001–XRF002). Messages are
 * byte-identical to the legacy strings — resultFromFindings derives the
 * errors/warnings arrays from the same findings, so counts, exit codes, and
 * existing tests are unaffected; guard just renders richer output.
 */
export function validateCrossReferences(projectDir, config = {}) {
  const findings = [];
  const fixes = [];
  const wikiRefs = []; // validated in a second pass — evidence gate needs the full set
  let passed = 0;
  let total = 0;

  const docs = collectCanonicalDocs(projectDir);
  if (docs.length === 0) {
    return { ...resultFromFindings([], { passed, total, applicable: false }), ...contractFields({ performed: 0, decide: () => applies(projectDir, config), empty: emptyFor }) };
  }
  // A link to a file that is not a document passes without being looked at: not a check.
  let skippedNonDocLinks = 0;

  // Build a map of doc path → anchor set for fast lookups during ref resolution.
  const anchorIndex = new Map();
  for (const d of docs) {
    try {
      const content = readFileSync(d, 'utf-8');
      const headings = extractHeadings(content);
      anchorIndex.set(d, new Set(headings.map(h => h.anchor)));
    } catch {
      anchorIndex.set(d, new Set());
    }
  }

  // Walk every doc and validate each ref.
  for (const docPath of docs) {
    let content;
    try { content = readFileSync(docPath, 'utf-8'); } catch { continue; }
    const refs = extractRefs(content, docPath);
    const docName = basename(docPath);

    for (const ref of refs) {
      if (ref.wiki) {
        wikiRefs.push({ ...ref, docPath, docName });
        continue;
      }
      total++;

      // Resolve the target file (if any)
      let targetPath = null;
      if (ref.file) {
        // Skip non-markdown files — we only validate doc cross-refs, not
        // links to images / code / config files. Those have their own truth.
        if (!ref.file.toLowerCase().endsWith('.md')) {
          passed++;
          skippedNonDocLinks++;
          continue;
        }
        targetPath = resolveTarget(docPath, ref.file, projectDir);
        if (!targetPath) {
          findings.push(mkFinding({
            code: 'XRF001',
            validator: 'crossReference',
            severity: 'warn',
            message: `${docName}:${ref.line} — broken link: target file "${ref.file}" not found`,
            location: `${relative(projectDir, docPath)}:${ref.line}`,
            suggestion: { kind: 'fix', text: 'Fix the link target path (or remove the dead link)' },
          }));
          continue;
        }
      } else {
        // Intra-doc anchor reference
        targetPath = docPath;
      }

      // If there's an anchor, verify it resolves in the target doc.
      // URL-decode the anchor first — some editors percent-encode chars
      // like `️` (variation selector) in TOC links that wouldn't
      // appear in the actual GitHub-rendered anchor. Decoding makes
      // `#%EF%B8%8F-cicd-integration` compare against `#-cicd-integration`.
      if (ref.anchor) {
        let decodedAnchor;
        try {
          decodedAnchor = decodeURIComponent(ref.anchor);
        } catch {
          decodedAnchor = ref.anchor;
        }
        // After decode, re-apply the slug pipeline so we compare like-for-like.
        const normalizedAnchor = slugifyHeading(decodedAnchor);
        const anchors = anchorIndex.get(targetPath);
        const matches = anchors && (anchors.has(ref.anchor) || anchors.has(normalizedAnchor));
        if (!matches) {
          const where = targetPath === docPath ? 'same doc' : basename(targetPath);
          // S-12: suggest the closest matching anchor when there's a near-miss.
          const suggestion = anchors ? suggestAnchor(normalizedAnchor, anchors) : null;
          const hint = suggestion ? ` (did you mean #${suggestion}?)` : '';
          // v0.14.1-S12+: when the suggestion is HIGH-CONFIDENCE — unambiguous
          // and very close (edit distance <= 2) — emit a mechanical fix so
          // `docguard fix --write` resolves it without AI. Other near-misses
          // still get the hint but no fix (the user needs to verify intent).
          const isHighConfidence = suggestion && isUnambiguousSuggestion(normalizedAnchor, suggestion, anchors);
          findings.push(mkFinding({
            code: 'XRF002',
            validator: 'crossReference',
            severity: 'warn',
            message: `${docName}:${ref.line} — broken anchor: "#${ref.anchor}" in ${where} doesn't match any heading${hint}` +
              (isHighConfidence ? ' [auto-fixable]' : ''),
            location: `${relative(projectDir, docPath)}:${ref.line}`,
            suggestion: isHighConfidence
              ? { kind: 'fix', text: `Replace #${ref.anchor} with #${suggestion}`, command: 'docguard fix --write' }
              : { kind: 'review', text: 'Update the anchor to match a real heading in the target doc' },
          }));
          if (isHighConfidence) {
            fixes.push({
              type: 'replace-anchor',
              doc: relative(projectDir, docPath),
              targetFile: ref.file || null,
              line: ref.line,
              from: ref.anchor,
              to: suggestion,
              summary: `${docName}:${ref.line} #${ref.anchor} → #${suggestion}`,
            });
          }
          continue;
        }
      }

      passed++;
    }
  }

  // ── Wikilink pass — only when the repo demonstrably uses [[x]] as FILE
  // links: `.obsidian/` exists, or at least one wikilink target resolves.
  // Repos using [[name]] as a non-file convention are skipped silently.
  if (wikiRefs.length > 0) {
    const wikiIndex = buildWikiIndex(projectDir, config, docs);
    const resolved = wikiRefs.map(r => ({
      r,
      path: resolveWikiTarget(r.docPath, r.file, projectDir, wikiIndex),
    }));
    const evidence = existsSync(resolve(projectDir, '.obsidian')) || resolved.some(x => x.path);
    if (evidence) {
      for (const { r, path } of resolved) {
        total++;
        if (!path) {
          findings.push(mkFinding({
            code: 'XRF001',
            validator: 'crossReference',
            severity: 'warn',
            message: `${r.docName}:${r.line} — broken wikilink: target "[[${r.file}]]" not found`,
            location: `${relative(projectDir, r.docPath)}:${r.line}`,
            suggestion: { kind: 'fix', text: 'Fix the wikilink target (or remove the dead link)' },
          }));
          continue;
        }
        if (r.anchor) {
          let anchors = anchorIndex.get(path);
          if (!anchors) {
            try {
              anchors = new Set(extractHeadings(readFileSync(path, 'utf-8')).map(h => h.anchor));
            } catch { anchors = new Set(); }
            anchorIndex.set(path, anchors);
          }
          // Obsidian anchors are heading TEXT ([[Doc#Quick Start]]); compare
          // through the same slug pipeline as inline links.
          const normalized = slugifyHeading(r.anchor);
          if (!anchors.has(normalized) && !anchors.has(r.anchor)) {
            const suggestion = suggestAnchor(normalized, anchors);
            const hint = suggestion ? ` (did you mean #${suggestion}?)` : '';
            findings.push(mkFinding({
              code: 'XRF002',
              validator: 'crossReference',
              severity: 'warn',
              message: `${r.docName}:${r.line} — broken anchor: "[[${r.file}#${r.anchor}]]" doesn't match any heading in ${basename(path)}${hint}`,
              location: `${relative(projectDir, r.docPath)}:${r.line}`,
              suggestion: { kind: 'review', text: 'Update the wikilink heading to match a real heading in the target doc' },
            }));
            continue;
          }
        }
        passed++;
      }
    }
  }

  const performed = total - skippedNonDocLinks;
  return {
    ...resultFromFindings(findings, { passed, total }), fixes,
    ...explainPaddedEmpty(contractFields({
      performed,
      found: findings.length > 0,
      ran: `${performed} document link(s) and anchor(s) resolved`,
      decide: () => applies(projectDir, config),
      empty: emptyFor,
    })),
  };
}

/**
 * v0.14.1-S12+ — is the suggested anchor an unambiguous, high-confidence
 * match? Two criteria, both must hold:
 *   1. Edit distance between the broken anchor and the suggestion is <= 2
 *      (catches typos and minor renames, refuses major slug rewrites).
 *   2. The suggestion is the ONLY anchor that close — no other anchor
 *      within distance <= 2. Avoids fixing to the wrong candidate when
 *      multiple are similar.
 */
function isUnambiguousSuggestion(broken, suggestion, anchors) {
  if (!broken || !suggestion || !anchors) return false;
  const sugDist = editDistance(broken, suggestion);
  if (sugDist > 2) return false;
  // Count other anchors that are also within the same tight budget.
  let closeCandidates = 0;
  for (const a of anchors) {
    if (a === suggestion) continue;
    if (editDistance(broken, a) <= 2) closeCandidates++;
    if (closeCandidates > 0) return false; // ambiguous
  }
  return true;
}
