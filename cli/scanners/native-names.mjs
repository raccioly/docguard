/**
 * C and C++ names through the opt-in tree-sitter tier (specs/118-native-declarations).
 *
 * The tier is the one specs/070-requirement-anchors FR-009 defines: only the
 * artifacts `anchors.treeSitter.artifacts` names, each checked against the
 * shipped manifest's sha256, parsed in one child process with no environment.
 * Nothing here is auto-detected (decision 3), and only the C and C++ grammars
 * are used (decision 1). Objective-C (`.m`) and Objective-C++ (`.mm`) are never
 * handed to them: those files stay plain words for the caller.
 *
 * @implements docguard.native-declarations#FR-001
 * @implements docguard.native-declarations#FR-006
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { prepareTreeSitter, treeSitterBatch, treeSitterManifest, treeSitterSettings } from './ts-anchors.mjs';

export const NATIVE_LANGUAGES = Object.freeze(['c', 'cpp']);
export const NATIVE_READER_SETTING = 'anchors.treeSitter.artifacts';
const MAX_FILES = 5_000;
const MAX_BYTES = 32 * 1024 * 1024;
const MAX_FILE_BYTES = 1024 * 1024;

// LANGUAGE EXEMPTION (tests/language-registry.test.mjs): the extensions each vetted grammar parses.
const C_ONLY = new Set(['.c']);
const CPP = new Set(['.cc', '.cpp', '.cxx', '.c++', '.hpp', '.hh', '.hxx', '.h++', '.ipp', '.inl']);

const ext = rel => { const m = /\.[^./]+$/.exec(rel); return m ? m[0].toLowerCase() : ''; };

/**
 * The grammar a file reads with, given the languages the tier has: `.c` with C,
 * the C++ extensions with C++, and `.h` with C++ when it is configured (a C++
 * grammar reads C headers), else C. `.m`, `.mm` and everything else: null.
 */
export function nativeLanguageFor(rel, languages) {
  const e = ext(rel);
  if (C_ONLY.has(e)) return languages.has('c') ? 'c' : languages.has('cpp') ? 'cpp' : null;
  if (CPP.has(e)) return languages.has('cpp') ? 'cpp' : null;
  if (e === '.h') return languages.has('cpp') ? 'cpp' : languages.has('c') ? 'c' : null;
  return null;
}

const sha256 = path => { try { return createHash('sha256').update(readFileSync(path)).digest('hex'); } catch { return null; } };
const verifiedCache = new Map();

/**
 * The C and C++ grammars the configured tier can load, checked against the
 * manifest without staging anything: guard's `unanalyzed` list asks this on
 * every run. An empty set means the reader is off.
 * @returns {Set<string>}
 */
export function nativeReaderLanguages(projectDir, config = {}, options = {}) {
  const artifacts = treeSitterSettings(config);
  if (!artifacts) return new Set();
  const manifest = options.manifest || treeSitterManifest();
  const abs = p => (typeof p === 'string' && p ? (isAbsolute(p) ? p : resolve(projectDir, p)) : null);
  const key = JSON.stringify([projectDir, artifacts]);
  if (verifiedCache.has(key)) return verifiedCache.get(key);
  const out = new Set();
  const runtimeOk = sha256(abs(artifacts.runtime)) === manifest.runtime.files['web-tree-sitter.js']
    && sha256(abs(artifacts.runtimeWasm)) === manifest.runtime.files['web-tree-sitter.wasm'];
  if (runtimeOk) {
    for (const lang of NATIVE_LANGUAGES) {
      const path = abs(artifacts.grammars?.[lang]);
      if (path && manifest.grammars[lang] && sha256(path) === manifest.grammars[lang].sha256) out.add(lang);
    }
  }
  verifiedCache.set(key, out);
  return out;
}

/**
 * Prepare the tier for C and C++ only. `{ ok: false, reason }` when it is not
 * configured, a pinned artifact does not match, or neither grammar is there.
 */
export function prepareNativeReader(projectDir, config = {}, options = {}) {
  const artifacts = treeSitterSettings(config);
  if (!artifacts) return { ok: false, configured: false, reason: `the tree-sitter tier is off (${NATIVE_READER_SETTING} is not set)` };
  const grammars = Object.fromEntries(NATIVE_LANGUAGES.filter(l => artifacts.grammars?.[l]).map(l => [l, artifacts.grammars[l]]));
  if (!Object.keys(grammars).length) return { ok: false, configured: true, reason: `${NATIVE_READER_SETTING}.grammars names neither c nor cpp` };
  // docguard.ignore-macros#FR-003: the macro list goes with the artifacts, so every reader blanks the same names.
  const ignoreMacros = config.anchors?.treeSitter?.ignoreMacros;
  const prepared = prepareTreeSitter(projectDir, { anchors: { treeSitter: { artifacts: { ...artifacts, grammars }, ...(ignoreMacros === undefined ? {} : { ignoreMacros }) } } }, { manifest: options.manifest });
  if (!prepared.ok) return { ok: false, configured: true, reason: prepared.reason || 'the tree-sitter tier could not be prepared' };
  return { ...prepared, nativeLanguages: new Set(prepared.languages.filter(l => NATIVE_LANGUAGES.includes(l))) };
}

/**
 * Parse files with the prepared reader in one batch.
 * @param {{ key: string, lang: string, content: string, mode: string, symbol?: string, field?: number|null }[]} requests
 */
export function nativeBatch(prepared, requests) {
  if (!requests.length) return { ok: true, files: {} };
  return treeSitterBatch(prepared, requests);
}

/**
 * Names used in each readable C or C++ file. A file that is too large, past the
 * batch limits, or does not parse is listed in `unread`: the caller reads it as
 * plain words, so it can only make a name exist.
 * @param {{ rel: string, content: string }[]} files
 * @returns {{ ok: boolean, reason?: string, parsed: Map<string, { used: Set<string>, scopes: Set<string> }>, unread: string[] }}
 */
export function readNativeNames(prepared, files) {
  const parsed = new Map();
  const unread = [];
  const requests = [];
  let bytes = 0;
  for (const f of files) {
    const lang = nativeLanguageFor(f.rel, prepared.nativeLanguages);
    if (!lang) continue;
    if (f.content.length > MAX_FILE_BYTES || requests.length >= MAX_FILES || bytes + f.content.length > MAX_BYTES) { unread.push(f.rel); continue; }
    bytes += f.content.length;
    requests.push({ key: f.rel, lang, content: f.content, mode: 'names' });
  }
  const batch = nativeBatch(prepared, requests);
  if (!batch.ok) return { ok: false, reason: batch.reason, parsed, unread: files.map(f => f.rel) };
  for (const r of requests) {
    const out = batch.files?.[r.key];
    if (!out || out.error || !Array.isArray(out.used)) { unread.push(r.key); continue; }
    parsed.set(r.key, { used: new Set(out.used), scopes: new Set(out.scopes) });
  }
  return { ok: true, parsed, unread };
}
