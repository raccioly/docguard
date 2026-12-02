/**
 * Required references beyond the spec (specs/114-required-references).
 *
 * `specFirst.references` lists extra kinds a change must cite, such as a work
 * item from the team's tracker, each by a regular expression and with its own
 * exemption line. DocGuard only matches the pattern; whether a cited id exists
 * is answered by an optional `existsCommand` the pipeline supplies, run once
 * per id without a shell, with the id as its last argument. Patterns come from
 * configuration, so they are treated as untrusted: one that could take more
 * than linear time is refused and never run.
 */

import { spawnSync } from 'node:child_process';

const MAX_PATTERN = 200;
const MAX_IDS = 20;
const MIN_REASON = 10;
const COMMAND_TIMEOUT_MS = 10000;
const KIND_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

/**
 * Why a pattern is unsafe to run, or null. Refused: over 200 characters, not
 * compilable, a back-reference, or a quantified group whose body has a
 * quantifier (the nested-quantifier shape behind catastrophic backtracking).
 * @implements docguard.required-references#FR-004
 */
export function unsafePatternReason(pattern) {
  if (typeof pattern !== 'string' || !pattern) return 'it must be a non-empty string';
  if (pattern.length > MAX_PATTERN) return `it is longer than ${MAX_PATTERN} characters`;
  try { new RegExp(pattern); } catch (error) { return `it does not compile (${error.message})`; }
  if (/\\[1-9]|\\k</.test(pattern)) return 'it uses a back-reference';
  // Walk the groups: a group closed and then quantified must not hold a quantifier itself.
  const stack = [];
  let escaped = false;
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (escaped) { escaped = false; continue; }
    if (ch === '\\') { escaped = true; continue; }
    if (inClass) { if (ch === ']') inClass = false; continue; }
    if (ch === '[') { inClass = true; continue; }
    if (ch === '(') { stack.push({ quantified: false }); continue; }
    if (ch === ')') {
      const group = stack.pop() || { quantified: false };
      const next = pattern[i + 1];
      const quantifiedGroup = next === '*' || next === '+' || next === '?' || next === '{';
      if (quantifiedGroup && group.quantified) return 'it nests a quantifier inside a quantified group';
      if (stack.length && (group.quantified || quantifiedGroup)) stack[stack.length - 1].quantified = true;
      continue;
    }
    if ((ch === '*' || ch === '+' || ch === '{') && stack.length) stack[stack.length - 1].quantified = true;
  }
  return null;
}

const defaultExemptLabel = kind => `${kind.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('-')}-Exempt`;

/**
 * The configured reference rules and every problem with them.
 * @implements docguard.required-references#FR-001
 */
export function referenceRules(config = {}) {
  const raw = config?.specFirst?.references;
  if (raw === undefined) return { rules: [], problems: [] };
  if (!Array.isArray(raw)) return { rules: [], problems: ['specFirst.references must be a list'] };
  const rules = [];
  const problems = [];
  raw.forEach((entry, index) => {
    const at = `specFirst.references[${index}]`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) { problems.push(`${at} must be an object`); return; }
    if (!KIND_RE.test(entry.kind || '')) { problems.push(`${at}.kind must be lowercase letters, digits and hyphens`); return; }
    const unsafe = unsafePatternReason(entry.pattern);
    if (unsafe) { problems.push(`${at}.pattern (${entry.kind}) is refused: ${unsafe}`); return; }
    if (entry.exemptWith !== undefined && !/^[A-Za-z][A-Za-z-]{0,39}$/.test(entry.exemptWith)) { problems.push(`${at}.exemptWith must be a label of letters and hyphens`); return; }
    if (entry.existsCommand !== undefined && (!Array.isArray(entry.existsCommand) || !entry.existsCommand.length
      || entry.existsCommand.some(part => typeof part !== 'string' || !part))) { problems.push(`${at}.existsCommand must be a non-empty list of strings`); return; }
    rules.push({
      kind: entry.kind,
      pattern: entry.pattern,
      exemptWith: entry.exemptWith || defaultExemptLabel(entry.kind),
      existsCommand: entry.existsCommand || null,
    });
  });
  return { rules, problems };
}

function runExists(projectDir, command, id) {
  const result = spawnSync(command[0], [...command.slice(1), id], {
    cwd: projectDir, shell: false, stdio: ['ignore', 'ignore', 'ignore'], timeout: COMMAND_TIMEOUT_MS, windowsHide: true,
  });
  if (result.error || result.signal) return { status: 'failed', reason: result.error ? result.error.message : `stopped by ${result.signal}` };
  return { status: result.status === 0 ? 'exists' : 'missing' };
}

/**
 * Each rule against the change's text: the ids it cites, the ones that count,
 * the exemption, and whether anything could not be decided.
 * @implements docguard.required-references#FR-002
 * @implements docguard.required-references#FR-003
 */
export function checkReferences(projectDir, rules, text) {
  return rules.map(rule => {
    const ids = [...new Set([...text.matchAll(new RegExp(rule.pattern, 'g'))].map(m => m[0]).filter(Boolean))].slice(0, MAX_IDS);
    const counted = [];
    const unresolved = [];
    let failure = null;
    for (const id of ids) {
      if (!rule.existsCommand) { counted.push(id); continue; }
      const outcome = runExists(projectDir, rule.existsCommand, id);
      if (outcome.status === 'exists') counted.push(id);
      else if (outcome.status === 'missing') unresolved.push(id);
      else { failure = `existsCommand for ${rule.kind} could not decide ${id}: ${outcome.reason}`; break; }
    }
    const label = rule.exemptWith.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let exemption = null;
    const invalidExemptions = [];
    for (const m of text.matchAll(new RegExp(`^\\s*${label}:\\s*(.*)$`, 'gim'))) {
      const reason = m[1].replace(/^[—–-]+\s*/, '').trim();
      if (reason.length < MIN_REASON) invalidExemptions.push({ label: rule.exemptWith, reason, problem: `reason shorter than ${MIN_REASON} characters` });
      else if (!exemption) exemption = { label: rule.exemptWith, reason };
    }
    return { kind: rule.kind, exemptWith: rule.exemptWith, ids, counted, unresolved, exemption, invalidExemptions, failure, satisfied: counted.length > 0 || Boolean(exemption) };
  });
}
