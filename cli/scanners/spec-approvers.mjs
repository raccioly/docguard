/**
 * Who may record each lifecycle step (specs/111-agent-approvals).
 *
 * `specs.approvers` maps a step (`approve`, `complete`) to the kinds it
 * accepts (`person`, `agent`). Absent, every step accepts a person only, which
 * is what an approval meant before this key existed. A malformed policy never
 * falls back: every command that records an approver is blocked and told which
 * key to fix.
 */

import { runGit } from '../shared-git.mjs';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { canonicalApprover, validApprover } from './spec-registry.mjs';

export const APPROVER_STEPS = ['approve', 'complete'];
const KINDS = ['person', 'agent'];
const DEFAULT_POLICY = Object.freeze({ approve: ['person'], complete: ['person'] });

/**
 * The project's approver policy, or the problem that makes it unusable.
 * @implements docguard.agent-approvals#FR-002
 */
export function approverPolicy(config = {}) {
  const raw = config?.specs?.approvers;
  if (raw === undefined) return { policy: DEFAULT_POLICY, problem: null };
  const bad = reason => ({ policy: null, problem: `specs.approvers in .docguard.json is invalid: ${reason}. Each of ${APPROVER_STEPS.join(', ')} takes a non-empty list of ${KINDS.join(', ')}.` });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('it must be an object');
  const unknown = Object.keys(raw).filter(step => !APPROVER_STEPS.includes(step));
  if (unknown.length) return bad(`unknown step(s) ${unknown.join(', ')}`);
  const policy = { ...DEFAULT_POLICY };
  for (const [step, kinds] of Object.entries(raw)) {
    if (!Array.isArray(kinds) || !kinds.length) return bad(`${step} must be a non-empty list`);
    const wrong = kinds.filter(kind => !KINDS.includes(kind));
    if (wrong.length) return bad(`${step} has unknown kind(s) ${wrong.map(String).join(', ')}`);
    policy[step] = KINDS.filter(kind => kinds.includes(kind));
  }
  return { policy, problem: null };
}

/** The kinds a step accepts, for the plans; a malformed policy accepts none. */
export function acceptedApprovers(config, step) {
  const { policy } = approverPolicy(config);
  return policy ? [...policy[step]] : [];
}

function trackedFile(projectDir, path) {
  const absolute = resolve(projectDir, path);
  if (!existsSync(absolute) || !statSync(absolute).isFile()) return false;
  const result = runGit(projectDir, ['ls-files', '--error-unmatch', '--', path], { operation: 'git ls-files (approver evidence)', answers: [0, 1] });
  return result.status === 0;
}

/**
 * Check the approver a command would record for `step`, from its flags.
 * Returns `{ approvedBy, blockers }`: `approvedBy` is null when no flag asked
 * for a record (a plain run is a person and writes nothing), and every problem
 * is an SPC009 blocker.
 * @implements docguard.agent-approvals#FR-003
 */
export function checkApprover(projectDir, config, step, flags = {}) {
  const blockers = [];
  const block = message => blockers.push({ code: 'SPC009', message });
  const { policy, problem } = approverPolicy(config);
  if (problem) block(problem);
  const asked = flags.as !== undefined || flags.role !== undefined || flags.model !== undefined || flags.approverEvidence !== undefined;
  const kind = flags.as === undefined ? 'person' : String(flags.as);
  if (!KINDS.includes(kind)) {
    block(`--as must be ${KINDS.join(' or ')}; got ${kind}.`);
    return { approvedBy: null, blockers };
  }
  if (policy && !policy[step].includes(kind)) {
    block(`specs.approvers.${step} accepts ${policy[step].join(', ')}; this ${step} is recorded as ${kind === 'agent' ? 'an agent' : 'a person'}. A person runs it, or the project adds ${kind} to specs.approvers.${step} in .docguard.json.`);
  }
  if (!asked) return { approvedBy: null, blockers };
  const value = {
    kind,
    ...(flags.role !== undefined ? { role: String(flags.role) } : {}),
    ...(flags.model !== undefined ? { model: String(flags.model) } : {}),
    ...(flags.approverEvidence !== undefined ? { evidence: String(flags.approverEvidence) } : {}),
  };
  if (kind === 'agent' && value.role === undefined) block('--as agent requires --role <text>, for example --role reviewer.');
  else if (!validApprover(value)) block('--role and --model take one line of 1-100 characters; --evidence takes a project-relative path without ".." or a leading "/".');
  else if (value.evidence !== undefined && !trackedFile(projectDir, value.evidence)) block(`--evidence ${value.evidence} must be a tracked file in this project; commit it first.`);
  return { approvedBy: blockers.length ? null : canonicalApprover(value), blockers };
}
