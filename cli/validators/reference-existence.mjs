/**
 * Two-Revision Reference-Existence validator (REF001) — v0.31.0.
 *
 * Method (arXiv 2212.01479, field-tested at ~50% maintainer acceptance):
 * extract code-element references from a doc, then compare their existence in
 * the source tree at TWO revisions — the commit where the doc was LAST UPDATED
 * vs HEAD. A reference that matched source when the doc was written but matches
 * ZERO source instances now is flagged outdated. Fully deterministic.
 *
 * Performance: the "present now?" gate is answered from ONE in-memory identifier
 * set built by a single source walk (not a git grep per symbol — that was ~7s
 * on a 167-ref repo). The walk skips dot-directories (.github, .specify), so a
 * symbol the walk misses is CONFIRMED absent with an authoritative `git grep` at
 * HEAD before we trust it — otherwise a symbol living in a dot-dir reads as a
 * false "removed" (caught dogfooding DocGuard's own AGENTS.md). Only symbols
 * absent from BOTH the walk and HEAD git grep — the rare case — pay for the
 * historical `git grep` at the doc's last-update revision.
 *
 * Precision guards:
 *   - Only PURE COMPOUND identifiers (camelCase / snake_case / Pascal-multiword)
 *     from backticks are checked — never prose words ("`token`" is ignored), and
 *     dotted member/file refs are out of scope for v1 (documented).
 *   - CLI/config flags (`--foo`) excluded — the "removed but still relevant"
 *     false-positive mode (a) from the paper.
 *   - present-then-AND-absent-now is required, so a symbol that never existed
 *     at doc-time (a typo, an external lib) is not accused — false-positive
 *     mode (b) ("literal deleted but logic remains") is bounded by compound
 *     shape + the two-revision gate.
 * All findings are confidence:'low' / soft — "verify", never a hard failure.
 *
 * REF002 (ADR citations, the code→doc direction): a code comment citing
 * `ADR-NNN` is a reference into the docs — if no ADR document defines that
 * number, the citation is stale (renumbered, removed, or never written).
 * ADRs have no external registry, so a missing number is a real signal.
 * RFC citations are deliberately OUT of scope: `RFC 793` in a comment almost
 * always cites the IETF registry (external, unverifiable) and would
 * false-positive on every network stack. Numbers compare as integers, so
 * `ADR-00NN` in code matches `ADR-NN` in docs.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, extname, relative, basename } from 'node:path';
import { lastCommitHash, symbolExistsAtRev, gitMetadataStatus, unreadableGitApplicability } from '../shared-git.mjs';
import { walkFiles, isNonProductPath, listCanonicalDocs } from '../shared-ignore.mjs';
import { fileKind } from '../shared-file-kind.mjs';
import { findConstitution } from '../scanners/speckit.mjs';
import { readScannable } from '../shared-source.mjs';
import { resolveDocDirs } from '../shared.mjs';
import { mkFinding, resultFromFindings, lineSuppresses } from '../findings.mjs';
import { rootAgentDocs } from '../shared-agent-instructions.mjs';
import { contractFields } from '../shared-result-contract.mjs';
import { codeExtensions } from '../shared-languages.mjs';
import { nativeLanguageFor, prepareNativeReader, readNativeNames } from '../scanners/native-names.mjs';

const NOTHING_HOW = 'Nothing to configure unless a document backticks a code identifier (camelCase, snake_case or PascalCase) or source code cites an ADR in a comment (`ADR-012`): Reference-Existence compares what a document names with the code at the commit where the document was last updated and at HEAD, and checks that a cited ADR is defined.';

/**
 * Does this kind of check belong to the project? It does when the project is a
 * git repository and either a canonical or agent-instruction document backticks
 * a compound code identifier, or non-test source code cites `ADR-NNN` in a
 * comment (and `referenceExistence.adrCitations` is not switched off). A project
 * that names no code in its documents and cites no decision has no reference to check.
 *
 * @implements docguard.strict-by-default#FR-006
 */
export function applies(projectDir, config = {}) {
  const run = validateReferenceExistence(projectDir, config);
  return { applies: run.applies.applies, evidence: run.applies.evidence };
}

/**
 * The files whose symbols do not count as "the code the document names" (spec 100 D2): a template, fixture,
 * vendored or generated copy, or a nested checkout. A fixture that still defines a removed function must not
 * hide the stale reference. Tests stay code: a document may name a test helper, and a test that defines it is
 * the project's own.
 */
const COPY_OF_CODE_KINDS = ['template', 'fixture', 'vendored', 'generated', 'nested-checkout'];

// One language list for every scanner (specs/107-language-registry): every programming language.
const CODE_EXT = codeExtensions();
const IDENT = /[A-Za-z_][A-Za-z0-9_]*/g;

// Compound = clearly a code symbol, not a prose word: camelCase, snake_case,
// or PascalCase-multiword. Pure lowercase single words are excluded.
const COMPOUND = /[a-z][A-Z]|_|^[A-Z][a-z]+[A-Z]/;
function isCodeIdentifier(s) {
  if (s.length < 4 || s.length > 80) return false;
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(s)) return false; // pure identifier (no dots)
  return COMPOUND.test(s);
}

// ── REF002 helpers ──────────────────────────────────────────────────────────

// Uppercase-only by design: teams cite decision records as "ADR-NNN" / "ADR NN";
// lowercase "adr" is too often an abbreviation for something else.
const ADR_CITE_SRC = String.raw`\bADR[- ]?(\d{1,5})\b`;

/**
 * Index of the comment portion of a code line, or -1 when the line has no
 * comment. A citation only counts when it sits inside a comment — `ADR-NN`
 * in a string literal or identifier is data, not a citation. Whole-line
 * comments (incl. `*` block-comment continuations) count from column 0;
 * trailing comments are recognized by their marker. ` # ` requires spacing so
 * `"#fff"`-style literals don't read as Python/shell comments.
 */
function commentIndex(line) {
  const t = line.trimStart();
  if (/^(\/\/|\/\*|\*|#|--|<!--)/.test(t)) return 0;
  let idx = -1;
  // Find '//' skipping URL schemes like 'https://'
  let pos = 0;
  while (pos < line.length) {
    const s = line.indexOf('//', pos);
    if (s < 0) break;
    if (s > 0 && line[s - 1] === ':') { pos = s + 2; continue; }
    idx = s;
    break;
  }
  for (const marker of ['/*', '<!--', ' # ', ' -- ']) {
    const i = line.indexOf(marker);
    if (i >= 0 && (idx < 0 || i < idx)) idx = i;
  }
  return idx;
}

/** Collect ADR citations found in comments of one source file. */
function collectAdrCitations(content, relPath, out) {
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.includes('ADR')) continue;
    const ci = commentIndex(line);
    if (ci < 0) continue;
    const re = new RegExp(ADR_CITE_SRC, 'g'); // local: shared stateful g-regexes are a footgun
    let m;
    while ((m = re.exec(line)) !== null) {
      if (m.index < ci) continue;
      if (lineSuppresses('REF002', line, lines[i - 1] || '')) continue;
      out.push({ num: parseInt(m[1], 10), raw: m[0], file: relPath, line: i + 1 });
    }
  }
}

/**
 * Discover which ADR numbers the project's docs actually define.
 * Sources, in decreasing specificity:
 *   - files/dirs named after ADRs (`ADR.md`, `docs/adr/`, `docs/decisions/`):
 *     every ADR-NNN mention counts, plus madr-style numeric filenames
 *     (`0001-use-postgres.md`);
 *   - any other markdown in a doc home: heading lines only (`## ADR-NNN: …`),
 *     so a prose mention ("see ADR-NN") never counts as a definition.
 */
function collectAdrNumbers(projectDir, config) {
  const nums = new Set();
  const addAll = (text) => {
    for (const m of text.matchAll(new RegExp(ADR_CITE_SRC, 'g'))) nums.add(parseInt(m[1], 10));
  };
  const files = new Set();
  try {
    for (const f of readdirSync(projectDir)) {
      if (f.endsWith('.md')) files.add(resolve(projectDir, f));
    }
  } catch { /* unreadable root */ }
  for (const d of resolveDocDirs(projectDir, config)) {
    const abs = resolve(projectDir, d);
    if (!existsSync(abs)) continue;
    walkFiles(abs, (full) => { if (full.endsWith('.md')) files.add(full); });
  }
  for (const full of files) {
    let content;
    try { content = readFileSync(full, 'utf-8'); } catch { continue; }
    const base = basename(full);
    const norm = full.replace(/\\/g, '/');
    const isAdrHome = /adr/i.test(base) || /\/(adrs?|decisions?)\//i.test(norm);
    const numericName = base.match(/^(\d{1,5})[-_.]/);
    if (isAdrHome && numericName) nums.add(parseInt(numericName[1], 10));
    const adrInName = base.match(/adr[-_ ]?(\d{1,5})/i);
    if (adrInName) nums.add(parseInt(adrInName[1], 10));
    if (isAdrHome) {
      addAll(content);
    } else {
      for (const line of content.split('\n')) {
        if (/^#{1,6}\s/.test(line)) addAll(line);
      }
    }
  }
  return nums;
}

function stripFencesAndComments(markdown) {
  const withoutComments = String(markdown).replace(/<!--[\s\S]*?-->/g, '');
  const lines = withoutComments.split('\n');
  const out = [];
  let fenceChar = null;
  let fenceLen = 0;
  for (const line of lines) {
    const m = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (m) {
      const ch = m[1][0];
      const len = m[1].length;
      if (!fenceChar) { fenceChar = ch; fenceLen = len; continue; }
      if (fenceChar === ch && len >= fenceLen && m[2].trim() === '') { fenceChar = null; fenceLen = 0; continue; }
    }
    if (!fenceChar) out.push(line);
  }
  return out.join('\n');
}

function extractRefs(content) {
  const refs = new Set();
  const clean = stripFencesAndComments(content);
  const backtick = /`([^`\n]{2,80})`/g;
  let m;
  while ((m = backtick.exec(clean)) !== null) {
    let tok = m[1].trim().replace(/\(.*$/, '').replace(/[.,;:]+$/, '').trim();
    if (/^-/.test(tok)) continue;              // CLI flag → FP mode (a)
    if (isCodeIdentifier(tok)) refs.add(tok);
  }
  return [...refs];
}

// docguard.native-declarations#FR-002: the three forms REF003 checks. A call (`applyLimiter()`), a C++ qualified
// name (`Type::name`, checked by its last segment when the project declares its first), and a `k` constant.
const NATIVE_CALL = /^([A-Za-z_]\w*)\s*\([^()]*\)$/;
const NATIVE_QUALIFIED = /^((?:[A-Za-z_]\w*)?(?:::[A-Za-z_]\w*)*)::([A-Za-z_]\w*)(?:\s*\([^()]*\))?$/;
const NATIVE_CONSTANT = /^k[A-Z][A-Za-z0-9]*$/;

/**
 * The documented symbols REF003 checks, with their line, outside fenced code: a member of a named scope
 * (`Type::name`) whatever its shape, and otherwise compound names only (REF001's rule).
 * @implements docguard.native-declarations#FR-002
 * @implements docguard.native-trial-fixes#FR-001
 */
export function nativeRefs(content) {
  const out = [];
  const seen = new Set();
  let fenced = false;
  String(content).split('\n').forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) { fenced = !fenced; return; }
    if (fenced) return;
    for (const m of line.matchAll(/`([^`\n]{2,120})`/g)) {
      const span = m[1].trim();
      let name = null, scope = null;
      const q = NATIVE_QUALIFIED.exec(span);
      if (q) { name = q[2]; scope = q[1].replace(/^::/, '').split('::')[0] || null; }
      else if (NATIVE_CALL.test(span)) name = NATIVE_CALL.exec(span)[1];
      else if (NATIVE_CONSTANT.test(span)) name = span;
      if (!name) continue;
      // docguard.native-trial-fixes#FR-001: `Type::name` already shows it is code, and the validator checks the
      // scope is declared, so its member is checked whatever its shape. Bare calls keep REF001's compound rule.
      if (!scope && !isCodeIdentifier(name)) continue;
      const key = `${scope || ''}::${name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name, scope, line: i + 1 });
    }
  });
  return out;
}

function indexDocs(projectDir, config = {}) {
  const docs = [];
  const push = (name, full, rel = name, canonical = false) => {
    try {
      const content = readFileSync(full, 'utf-8');
      // docguard.native-declarations decision 4: REF003 reads canonical documents only.
      docs.push({ name, rel, path: full, refs: extractRefs(content), nativeRefs: canonical ? nativeRefs(content) : [] });
    } catch { /* skip */ }
  };
  // Recursive. `name` stays the bare basename — matches this validator's
  // pre-existing flat-tree message/location format exactly.
  for (const doc of listCanonicalDocs(projectDir)) push(basename(doc.rel), doc.abs, doc.rel, true);
  // docguard.agent-instruction-role#FR-002: the role's root-level documents.
  for (const agent of rootAgentDocs(projectDir, config)) push(agent, resolve(projectDir, agent));
  // docguard.spec-kit-artifact-coverage#FR-006: the Spec Kit constitution names
  // the functions and modules its principles depend on; check them like any
  // governing document. It lives in a dot directory the source walk skips.
  const constitution = findConstitution(projectDir);
  if (constitution) push(constitution.rel, constitution.abs);
  return docs;
}

/**
 * @implements docguard.output-ux#FR-016
 * @implements docguard.native-declarations#FR-003
 */
export function validateReferenceExistence(projectDir, config = {}) {
  const cfg = config.referenceExistence || {};
  const maxRefsPerDoc = cfg.maxRefsPerDoc || 80;
  const adrEnabled = cfg.adrCitations !== false;

  // docguard.unreadable-git-metadata#FR-002: unreadable metadata means this
  // check could not run — say so, instead of looking like nothing matched.
  const git = gitMetadataStatus(projectDir);
  const nothing = d => ({ emptyCause: 'nothing-of-this-kind', note: `Reference-Existence found no reference to check: ${d.evidence}.`, howToConfigure: NOTHING_HOW });
  const notApplicable = evidence => ({ ...resultFromFindings([], { passed: 0, total: 0, applicable: false }), ...contractFields({ performed: 0, decide: () => ({ applies: false, evidence }), empty: nothing }) });
  if (git.status === 'unreadable') {
    return {
      ...resultFromFindings([], { passed: 0, total: 0 }), applicability: unreadableGitApplicability(git),
      // An observation gap, not an empty result: inconclusive, and its reason is the gap (no emptyCause).
      performed: 0,
      applies: { applies: true, evidence: `git metadata is present but unreadable (${git.reason}), so the documents' references could not be compared across revisions` },
    };
  }
  if (git.status !== 'ok') return notApplicable('the project is not a git repository, so there is no history to compare a reference across');
  const docs = indexDocs(projectDir, config);
  // docguard.native-declarations#FR-003: REF003 needs the C and C++ reader (the opt-in tree-sitter tier) and a
  // canonical document that names a symbol in one of its forms. Without both it does not run.
  const wantsNative = docs.some(d => d.nativeRefs.length > 0) && Boolean(config.anchors?.treeSitter?.artifacts);
  const native = wantsNative ? prepareNativeReader(projectDir, config) : null;
  const nativeOn = Boolean(native?.ok);
  const needIds = docs.some(d => d.refs.length > 0) || nativeOn;
  if (!needIds && !adrEnabled) {
    return notApplicable(`no document backticks a compound code identifier, and ADR citations are switched off (referenceExistence.adrCitations: false)`);
  }

  // ONE walk over the source tree serves both checks: the REF001 identifier
  // set and the REF002 ADR-citation scan. Each part is skipped when its check
  // has nothing to do, so the walk stays as cheap as before for either alone.
  const headIds = new Set();
  // REF003's view: raw words for every file the C and C++ reader does not parse, parse trees for the rest.
  const nativeIds = new Set();
  const nativeCandidates = [];
  const citations = [];
  const countsAsCode = rel => fileKind(rel, config, { root: resolve(projectDir), kinds: COPY_OF_CODE_KINDS }).kind === 'own';
  walkFiles(projectDir, (full) => {
    if (!CODE_EXT.has(extname(full))) return;
    const content = readScannable(full);
    if (!content) return;
    if (needIds) {
      const m = content.match(IDENT);
      if (m) for (const id of m) headIds.add(id);
      if (nativeOn) {
        const rel = relative(projectDir, full).replace(/\\/g, '/');
        if (nativeLanguageFor(rel, native.nativeLanguages)) nativeCandidates.push({ rel, content });
        else if (m) for (const id of m) nativeIds.add(id);
      }
    }
    if (adrEnabled && content.includes('ADR')) {
      // Tests/fixtures/examples cite ADRs as fixture data, not as real
      // citations — same non-product scoping the surface scanners use.
      const rel = relative(projectDir, full);
      if (!isNonProductPath(rel.replace(/\\/g, '/'), config)) {
        collectAdrCitations(content, rel, citations);
      }
    }
  }, { root: resolve(projectDir), config, skipKinds: COPY_OF_CODE_KINDS });

  // Parse the C and C++ files once. A file the reader could not parse counts as plain words (it can only make a
  // name exist), and the check says how many.
  let nativeParsed = new Map();
  let nativeUnread = 0;
  let nativeGap = native && !native.ok && native.configured ? native.reason : null;
  const nativeScopes = new Set();
  if (nativeOn && nativeCandidates.length) {
    const read = readNativeNames(native, nativeCandidates);
    if (!read.ok) nativeGap = read.reason;
    nativeParsed = read.parsed;
    for (const { used, scopes } of nativeParsed.values()) {
      for (const id of used) nativeIds.add(id);
      for (const sc of scopes) nativeScopes.add(sc);
    }
    for (const rel of read.unread) {
      const f = nativeCandidates.find(c => c.rel === rel);
      for (const id of f?.content.match(IDENT) || []) nativeIds.add(id);
    }
    nativeUnread = read.ok ? read.unread.length : 0;
  }
  nativeCandidates.length = 0;

  if (!needIds && citations.length === 0) {
    return notApplicable(`${docs.length} document(s) read, none backticks a compound code identifier (camelCase, snake_case, PascalCase) and no source comment cites ADR-NNN`);
  }

  const revPresence = new Map(); // `${sym}\0${rev}` → true | false | null (no answer)
  // Authoritative HEAD presence (covers dot-dirs the walk skipped). Cached.
  // null means git gave no answer: the symbol is neither present nor absent,
  // so it is withheld and counted (docguard.verdict-contract#FR-006).
  const headPresence = new Map();
  const presentAtHead = (sym) => {
    if (!headPresence.has(sym)) headPresence.set(sym, symbolExistsAtRev(projectDir, sym, 'HEAD', undefined, countsAsCode));
    return headPresence.get(sym);
  };
  let unknownPresence = 0;

  const findings = [];
  let totalChecked = 0;
  let absentAtHead = 0;
  for (const doc of docs) {
    let rev = null; // resolve lazily — only if a ref is actually absent now
    for (const sym of doc.refs.slice(0, maxRefsPerDoc)) {
      totalChecked++;
      if (headIds.has(sym)) continue;            // in the walked tree → present (cheap)
      const atHead = presentAtHead(sym);
      if (atHead === null) { unknownPresence++; continue; } // git could not answer → withheld
      if (atHead) continue;                      // walk missed it but git finds it (dot-dir) → present
      absentAtHead++;
      if (rev === null) rev = lastCommitHash(projectDir, doc.path) || '';
      if (!rev) continue;                        // untracked doc → no "then" snapshot
      const key = `${sym}\0${rev}`;
      if (!revPresence.has(key)) revPresence.set(key, symbolExistsAtRev(projectDir, sym, rev, undefined, countsAsCode));
      if (revPresence.get(key) === null) { unknownPresence++; continue; }
      if (!revPresence.get(key)) continue;       // never existed at doc-time → not our signal
      findings.push(mkFinding({
        code: 'REF001',
        validator: 'reference-existence',
        severity: 'warn',
        confidence: 'low',
        message: `${doc.name} references \`${sym}\`, which existed in the code when the doc was last updated but has ZERO matches at HEAD — likely renamed or removed.`,
        // docguard.output-ux#FR-016: the project-relative path; two nested
        // docs can share a basename.
        location: { file: doc.rel },
        suggestion: {
          kind: 'review',
          text: `Update or remove the \`${sym}\` reference in ${doc.name} (or suppress if it is a still-relevant user-facing name).`,
        },
      }));
    }
  }

  // ── REF003: a documented symbol no C or C++ file declares or uses (docguard.native-declarations#FR-003) ──
  let nativeChecked = 0;
  if (nativeParsed.size > 0) {
    const reported = new Set(findings.filter(f => f.code === 'REF001').map(f => `${f.location?.file}\0${(f.message.match(/`([^`]+)`/) || [])[1]}`));
    const notParsed = rel => countsAsCode(rel) && !nativeParsed.has(rel);
    const elsewhere = new Map();
    for (const doc of docs) {
      for (const ref of doc.nativeRefs.slice(0, maxRefsPerDoc)) {
        // A qualified name in a namespace or type the project does not declare is external (`std::`, `juce::`).
        if (ref.scope && !nativeScopes.has(ref.scope)) continue;
        nativeChecked++;
        if (nativeIds.has(ref.name)) continue;
        if (reported.has(`${doc.rel}\0${ref.name}`)) continue;
        if (!elsewhere.has(ref.name)) elsewhere.set(ref.name, symbolExistsAtRev(projectDir, ref.name, 'HEAD', undefined, notParsed));
        const other = elsewhere.get(ref.name);
        if (other === null) { unknownPresence++; continue; }
        if (other) continue;
        findings.push(mkFinding({
          code: 'REF003',
          validator: 'reference-existence',
          severity: 'warn',
          confidence: 'low',
          message: `${doc.name} names \`${ref.name}\`, which no C or C++ file declares or uses, and no other code file mentions.`,
          location: { file: doc.rel, line: ref.line },
          suggestion: {
            kind: 'review',
            text: `Correct the name in ${doc.name}, or write \`${ref.name}\` (suppress if it is an external name the code reaches another way).`,
          },
        }));
      }
    }
  }

  // ── REF002: every distinct cited ADR number is one check ──
  const MAX_ADR_FINDINGS = 10; // calm cap — a flood means a systemic numbering change, not 40 separate problems
  let adrDistinct = 0;
  let adrMissing = 0;
  if (adrEnabled && citations.length > 0) {
    const known = collectAdrNumbers(projectDir, config);
    const byNum = new Map(); // num → [{raw, file, line}]
    for (const c of citations) {
      if (!byNum.has(c.num)) byNum.set(c.num, []);
      byNum.get(c.num).push(c);
    }
    adrDistinct = byNum.size;
    for (const [num, locs] of byNum) {
      if (known.has(num)) continue;
      adrMissing++;
      if (adrMissing > MAX_ADR_FINDINGS) continue;
      const first = locs[0];
      const where = `${first.file}:${first.line}${locs.length > 1 ? ` (+${locs.length - 1} more)` : ''}`;
      const message = known.size > 0
        ? `Code cites ${first.raw} (${where}) but no ADR document defines that number — renumbered, removed, or never written.`
        : `Code cites ${first.raw} (${where}) but the repo has no ADR documents — the decision record it points to is missing.`;
      findings.push(mkFinding({
        code: 'REF002',
        validator: 'reference-existence',
        severity: 'warn',
        confidence: 'low',
        message,
        location: { file: first.file, line: first.line },
        suggestion: {
          kind: 'review',
          text: known.size > 0
            ? `Fix the number or write the missing ADR entry (or suppress with // docguard:ignore REF002 on the citation line).`
            : `Create an ADR doc (docguard init writes templates/ADR.md) or suppress with // docguard:ignore REF002.`,
        },
      }));
    }
  }

  // A missing number beyond the finding cap is still a failed check.
  const total = totalChecked + adrDistinct + nativeChecked;
  const overCap = Math.max(0, adrMissing - MAX_ADR_FINDINGS);
  const res = {
    ...resultFromFindings(findings, {
      passed: total - findings.length - overCap,
      total,
      applicable: true,
    }),
    ...contractFields({
      performed: total,
      found: findings.length > 0,
      ran: `${totalChecked} code reference(s) and ${adrDistinct} ADR citation(s) checked`,
      decide: () => ({ applies: false, evidence: `${docs.length} document(s) read, but every reference is outside the per-document limit (referenceExistence.maxRefsPerDoc: ${maxRefsPerDoc})` }),
      empty: nothing,
    }),
  };
  res.absentAtHead = absentAtHead; // instrumentation: proves the pipeline reaches the rev check
  const gaps = [];
  if (unknownPresence > 0) {
    gaps.push(`git could not tell whether ${unknownPresence} referenced symbol${unknownPresence === 1 ? '' : 's'} exist${unknownPresence === 1 ? 's' : ''}; ${unknownPresence === 1 ? 'it was' : 'they were'} not checked`);
  }
  // docguard.native-declarations edge cases: a file the reader could not parse, or a reader that did not start.
  if (nativeUnread > 0) gaps.push(`${nativeUnread} C or C++ file${nativeUnread === 1 ? '' : 's'} did not parse and ${nativeUnread === 1 ? 'was' : 'were'} read as plain words, so a name in ${nativeUnread === 1 ? 'it' : 'them'} counts as present (REF003)`);
  if (nativeGap) gaps.push(`the C and C++ reader did not run (${nativeGap}), so REF003 was not checked`);
  if (gaps.length) res.applicability = { status: 'partial', reason: gaps.join('; ') };
  return res;
}
