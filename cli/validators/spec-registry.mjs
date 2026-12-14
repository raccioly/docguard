import { mkFinding, resultFromFindings } from '../findings.mjs';
import { referenceRules } from '../scanners/spec-references.mjs';
import { specIdRule } from '../scanners/spec-ids.mjs';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { assetPathCovers, projectSpecRegistry, SPEC_REGISTRY_PATH, unrecordedCompletions } from '../scanners/spec-registry.mjs';
import { checkAsBuiltSync, isPatternTier } from '../scanners/as-built.mjs';
import { isShallowRepository, strandedRevisions } from '../scanners/revision-anchor.mjs';
import { staleCompletions, describeFiles, STALE_COMMAND } from '../scanners/stale-completions.mjs';
import { gitMetadataStatus, listTrackedFiles } from '../shared-git.mjs';
import { contractFields } from '../shared-result-contract.mjs';
import { parseLifecycleStatus } from '../scanners/lifecycle-status.mjs';
import { approverPolicy } from '../scanners/spec-approvers.mjs';
import { explainPaddedEmpty } from '../shared-project-evidence.mjs';
import { resolveStatePath } from '../shared-state-paths.mjs';

/**
 * Does this kind of check belong to the project? It does when the project has
 * specs (a Spec Kit `specs/<feature>/` directory) or already keeps a registry.
 *
 * @implements docguard.strict-by-default#FR-006
 */
export function applies(projectDir, config = {}, projection = projectSpecRegistry(projectDir, config)) {
  if (projection.detected === 0 && !projection.exists) return { applies: false, evidence: `no specs/<feature>/ directory and no ${SPEC_REGISTRY_PATH}, so the project has no specification to register` };
  return { applies: true, evidence: `${projection.detected} specification(s) detected${projection.exists ? ` and ${SPEC_REGISTRY_PATH} exists` : ''}` };
}

/**
 * @implements docguard.lifecycle-evidence-gaps#FR-001
 * @implements docguard.as-built-specs#FR-005
 * @implements docguard.completion-revision-anchoring#FR-002
 * @implements docguard.asset-path-attribution#FR-003
 * @implements docguard.completion-one-commit#FR-006
 * @implements docguard.completion-one-commit#FR-011
 * @implements docguard.completion-upkeep#FR-001
 * @implements docguard.completion-upkeep#FR-003
 * @implements docguard.lifecycle-visibility#FR-001
 */
export function validateSpecRegistry(projectDir, config = {}) {
  const projection = projectSpecRegistry(projectDir, config);
  if (projection.detected === 0 && !projection.exists) {
    return {
      ...resultFromFindings([], { passed: 0, total: 0, applicable: false }),
      ...contractFields({
        performed: 0,
        decide: () => applies(projectDir, config, projection),
        empty: d => ({ emptyCause: 'nothing-of-this-kind', note: `Spec-Registry found no specification to register: ${d.evidence}.`, howToConfigure: `Nothing to configure unless the project writes specifications: Spec-Registry reads specs/<feature>/spec.md and ${SPEC_REGISTRY_PATH}.` }),
      }),
    };
  }
  const findings = projection.issues.map(issue => mkFinding({
    code: issue.code,
    validator: 'specRegistry',
    severity: 'warn',
    confidence: 'high',
    message: issue.message,
    location: issue.path,
    suggestion: issue.code === 'SPR002'
      ? {
          kind: 'review',
          text: 'Add a unique immutable Spec ID to the authoritative spec using the `**Spec ID**: <unique-id>` or `<!-- docguard:spec-id <unique-id> -->` form; then run `docguard specs --write`.',
        }
      : {
          kind: 'review',
          text: 'Resolve the lifecycle or registry integrity conflict, then refresh the registry.',
          command: 'docguard specs --write',
        },
  }));
  if (!projection.current && projection.issues.length === 0) {
    const detail = projection.differences.slice(0, 3)
      .map(difference => `${difference.path}: ${difference.message}`)
      .join(' ');
    findings.push(mkFinding({
      code: 'SPR001',
      validator: 'specRegistry',
      severity: 'warn',
      confidence: 'high',
      message: projection.exists
        ? `${SPEC_REGISTRY_PATH} does not match the current deterministic spec evidence projection.${detail ? ` ${detail}` : ''}`
        : `${SPEC_REGISTRY_PATH} is missing while active specifications exist.`,
      location: SPEC_REGISTRY_PATH,
      suggestion: {
        kind: 'fix',
        text: 'Refresh derived evidence without changing reviewed lifecycle fields.',
        command: 'docguard specs --write',
      },
    }));
  }
  // SPR006 (docguard.lifecycle-evidence-gaps#FR-001): work is claimed (a task
  // is checked) but no source file says which requirement it implements.
  // Without this, the gap surfaced only at `specs complete`, after the fact,
  // and reconcile meanwhile called the changed sources unsupported.
  for (const spec of projection.registry.specs) {
    if ((spec.observed?.taskCompletion?.checked || 0) === 0) continue;
    if ((spec.observed?.implementationEvidence || []).length > 0) continue;
    const firstReq = spec.intent?.requirements?.[0] || `${spec.specId}#FR-001`;
    findings.push(mkFinding({
      code: 'SPR006',
      validator: 'specRegistry',
      severity: 'warn',
      confidence: 'high',
      disposition: 'escalate',
      message: `${spec.specId}: ${spec.observed.taskCompletion.checked} task(s) checked but no source file carries an @implements annotation for any of its requirements`,
      location: spec.path,
      suggestion: {
        kind: 'review',
        text: `Annotate the implementing code, e.g. \`// @implements ${firstReq}\` (or \`# @implements …\` in Python/YAML), then run \`docguard specs --write\`. If nothing is implemented yet, uncheck the tasks.`,
      },
    }));
  }
  // SPR012 (docguard.lifecycle-visibility#FR-001): the spec says it is done (a completion status, or every
  // task checked) while the registry still records it as a draft or as planned. Two sources of truth disagree,
  // so the finding names the two commands that record the truth. A warning: it never gates.
  for (const spec of projection.registry.specs) {
    const lifecycle = spec.reviewed?.lifecycle || {};
    if (lifecycle.context && lifecycle.context !== 'current') continue;
    if (lifecycle.approval !== 'draft' && lifecycle.delivery !== 'planned') continue;
    const tasks = spec.observed?.taskCompletion || {};
    let status = null;
    try { status = parseLifecycleStatus(readFileSync(resolve(projectDir, spec.path), 'utf8')); } catch { status = null; }
    const saysDone = status && DONE_STATUSES.has(status.trim().toLowerCase());
    const allChecked = (tasks.total || 0) > 0 && tasks.checked === tasks.total;
    if (!saysDone && !allChecked) continue;
    const evidence = saysDone ? `its status line says ${status.trim()}` : `all ${tasks.total} task(s) are checked`;
    findings.push(mkFinding({
      code: 'SPR012',
      validator: 'specRegistry',
      severity: 'warn',
      confidence: 'high',
      disposition: 'act',
      message: `${spec.specId}: ${evidence}, but ${SPEC_REGISTRY_PATH} records approval ${lifecycle.approval} and delivery ${lifecycle.delivery}`,
      location: spec.path,
      suggestion: {
        kind: 'fix',
        text: `Record what is true: \`docguard specs approve --id ${spec.specId} --delivery implemented --write\`, then \`docguard specs complete --id ${spec.specId} --since <ref> --reason "<what was reviewed>" --write\`. If the spec is not done, correct its status line or its tasks. \`docguard specs approve --all --plan\` lists every spec in this state.`,
        command: `docguard specs approve --id ${spec.specId} --delivery implemented --write`,
      },
    }));
  }
  // SPR013 (docguard.agent-approvals#FR-005): a recorded approver the policy does not accept for its step,
  // for example a hand-edited registry, or a policy narrowed after agents approved. A warning: the record is
  // still what happened, so it is reviewed, never gated. A malformed policy is reported once, at the config.
  // SPR015 (docguard.required-references#FR-004): a reference rule the gate cannot use, such as a pattern
  // refused as unsafe. The gate is inconclusive until it is fixed, so guard says why ahead of the pull request.
  for (const problem of referenceRules(config).problems) {
    findings.push(mkFinding({
      code: 'SPR015', validator: 'specRegistry', severity: 'warn', confidence: 'high', disposition: 'act',
      message: `${problem}; \`specs require\` is inconclusive (exit 2) until it is fixed`, location: '.docguard.json',
      suggestion: { kind: 'fix', text: 'Use a pattern of at most 200 characters with no back-reference and no quantifier inside a quantified group, for example \\bABC-\\d+\\b.' },
    }));
  }
  // SPR014 (docguard.spec-ids-from-path#FR-001): an invalid ID rule falls back to declared IDs only, so it is reported.
  for (const problem of specIdRule(config).problems) {
    findings.push(mkFinding({
      code: 'SPR014', validator: 'specRegistry', severity: 'warn', confidence: 'high', disposition: 'act',
      message: `${problem}; specs without a **Spec ID** line get no ID until it is fixed`, location: '.docguard.json',
      suggestion: { kind: 'fix', text: 'Set specRegistry.idFrom to "declared" or "path" and specRegistry.idPrefix to lowercase text such as "billing.", or remove them.' },
    }));
  }
  const approvers = approverPolicy(config);
  if (approvers.problem) {
    findings.push(mkFinding({
      code: 'SPR013', validator: 'specRegistry', severity: 'warn', confidence: 'high', disposition: 'act',
      message: approvers.problem, location: '.docguard.json',
      suggestion: { kind: 'fix', text: 'Fix specs.approvers, or remove it to accept a person only for every step. Until then `specs approve`, `specs complete` and an attested `specs reanchor` are blocked (SPC009).' },
    }));
  }
  for (const spec of approvers.policy ? projection.registry.specs : []) {
    const lifecycle = spec.reviewed?.lifecycle || {};
    if (lifecycle.context && lifecycle.context !== 'current') continue;
    const latest = (spec.reviewed?.reconciliation?.outcomes || []).at(-1);
    const records = [];
    if (lifecycle.approval === 'approved') records.push(['approve', lifecycle.approvedBy]);
    if (latest) records.push(['complete', latest.approvedBy]);
    for (const [step, by] of records) {
      const kind = by?.kind || 'person';
      if (approvers.policy[step].includes(kind)) continue;
      findings.push(mkFinding({
        code: 'SPR013', validator: 'specRegistry', severity: 'warn', confidence: 'high', disposition: 'act',
        message: `${spec.specId}: its ${step === 'approve' ? 'approval' : 'latest completion'} is recorded as ${kind === 'agent' ? 'an agent' : 'a person'}, but specs.approvers.${step} accepts ${approvers.policy[step].join(', ')}`,
        location: spec.path,
        suggestion: {
          kind: 'fix',
          text: step === 'approve'
            ? `Have an accepted approver record it again: \`docguard specs approve --id ${spec.specId} --write\`. If the policy is what changed, confirm the earlier record still stands.`
            : `Have an accepted approver close it again: \`docguard specs complete --id ${spec.specId} --reason "<what was reviewed>" --write\`. If the policy is what changed, confirm the earlier record still stands.`,
        },
      }));
    }
  }
  // SPR007 (docguard.as-built-specs#FR-005): an as-built spec must keep
  // describing its source paths — code nobody accounted for, and cited facts
  // that no longer exist, are both drift.
  const MAX_PER_SPEC = 10;
  for (const spec of projection.registry.specs) {
    if (spec.reviewed?.lifecycle?.origin !== 'as_built') continue;
    const sourcePaths = spec.reviewed?.scope?.sourcePaths || [];
    if (sourcePaths.length === 0) continue;
    let content;
    try { content = readFileSync(resolve(projectDir, spec.path), 'utf8'); } catch { continue; }
    const { unclaimed, vanished, tiers } = checkAsBuiltSync(projectDir, content, sourcePaths, config);
    // A route or entity read by the pattern fallback may be missing only
    // because the fallback cannot see it: the finding says which analyzer
    // read it and drops to low confidence (docguard.python-extraction#FR-013).
    const tierOf = (kind, factTier) => (kind === 'route' || kind === 'entity' ? factTier || tiers?.[kind]?.tier || 'not-applicable' : 'not-applicable');
    const items = [
      ...unclaimed.map(f => ({ tier: tierOf(f.kind, f.tier), text: `${f.kind} \`${f.key}\`${f.file ? ` (${f.file})` : ''} is in the code under ${sourcePaths.join(', ')} but the spec neither specifies it nor lists it under Out of Scope`, fix: `Add a requirement carrying <!-- docguard:fact ${f.kind} ${f.key} -->, or move that marker under ## Out of Scope with a reason` })),
      ...vanished.map(id => ({ tier: tierOf(id.split(' ')[0]), text: `${id.replace(' ', ' `')}\` is cited by the spec but no longer exists in the code`, fix: 'Update or remove the requirement: the code it described has changed' })),
    ];
    for (const item of items.slice(0, MAX_PER_SPEC)) {
      findings.push(mkFinding({
        code: 'SPR007',
        validator: 'specRegistry',
        parserTier: item.tier,
        severity: 'warn',
        confidence: isPatternTier(item.tier) ? 'low' : 'high',
        disposition: 'escalate',
        message: `${spec.specId} (as-built): ${item.text}`,
        location: spec.path,
        suggestion: { kind: 'review', text: item.fix },
      }));
    }
    if (items.length > MAX_PER_SPEC) {
      const rest = items.slice(MAX_PER_SPEC);
      const weak = rest.find(item => isPatternTier(item.tier));
      findings.push(mkFinding({
        code: 'SPR007', validator: 'specRegistry', severity: 'warn', disposition: 'escalate',
        parserTier: weak ? weak.tier : 'not-applicable', confidence: weak ? 'low' : 'high',
        message: `${spec.specId} (as-built): …and ${items.length - MAX_PER_SPEC} more drifted fact(s)`,
        location: spec.path,
        suggestion: { kind: 'review', text: 'Resolve the facts above and re-run guard to see the rest' },
      }));
    }
  }
  // SPR009 (docguard.asset-path-attribution#FR-003): a reviewed asset path
  // that covers no file grants nothing, and left in place it reads as an
  // ownership record for files that are gone.
  const withAssets = projection.registry.specs.filter(spec => (spec.reviewed?.scope?.assetPaths || []).length);
  if (withAssets.length) {
    const tracked = listTrackedFiles(projectDir);
    const covered = assetPath => (tracked
      ? tracked.some(file => assetPathCovers(assetPath, file))
      : hasFileOnDisk(resolve(projectDir, assetPath), assetPath.endsWith('/')));
    for (const spec of withAssets) {
      for (const assetPath of spec.reviewed.scope.assetPaths.filter(p => !covered(p))) {
        findings.push(mkFinding({
          code: 'SPR009',
          validator: 'specRegistry',
          severity: 'warn',
          confidence: 'high',
          disposition: 'act',
          message: `${spec.specId} lists asset path ${assetPath}, which covers no ${tracked ? 'tracked ' : ''}file`,
          location: SPEC_REGISTRY_PATH,
          suggestion: { kind: 'fix', text: `Remove ${assetPath} from ${spec.specId}.reviewed.scope.assetPaths, or correct it to the files the spec owns` },
        }));
      }
    }
  }
  // SPR008 (docguard.completion-revision-anchoring#FR-002): a recorded review
  // revision that a squash merge discarded cannot anchor the next
  // reconciliation. A shallow clone cannot tell, so it reports partial.
  let partial = null;
  const hasRecorded = projection.registry.specs.some(spec => spec.reviewed?.reconciliation?.lastReviewedRevision
    || (spec.reviewed?.reconciliation?.outcomes || []).length);
  if (hasRecorded && gitMetadataStatus(projectDir).status === 'ok') {
    if (isShallowRepository(projectDir)) {
      partial = 'This is a shallow clone, so whether recorded review revisions are on this history (SPR008) could not be checked.';
    } else {
      const registryRel = resolveStatePath(projectDir, 'specs').rel;
      for (const { specId, revision, reason, content } of strandedRevisions(projectDir, projection.registry, { registryPath: registryRel })) {
        const spec = projection.registry.specs.find(entry => entry.specId === specId);
        // docguard.completion-one-commit#FR-006: an outcome that carries its evidence blobs
        // is anchored by content. The commit that landed it has those blobs, or SPR008 names
        // the files that differ from what was reviewed.
        const detail = !content.hasBlobs ? ''
          : content.commit
            ? `; the evidence differs from what was reviewed in: ${content.differing.join(', ')}`
            : '; no commit on this history introduced that record, so the reviewed evidence cannot be compared';
        findings.push(mkFinding({
          code: 'SPR008',
          validator: 'specRegistry',
          severity: 'warn',
          confidence: 'high',
          disposition: 'escalate',
          message: `${specId}: recorded review revision ${revision.slice(0, 12)} ${reason === 'missing' ? 'does not resolve in this repository' : 'is not on this branch\'s history'}${detail}; the next maintenance completion cannot reconcile from it`,
          location: spec?.path || SPEC_REGISTRY_PATH,
          suggestion: {
            kind: 'review',
            text: reason === 'missing'
              ? `Run \`docguard specs reanchor --id ${specId} --to <revision> --write --reason "<why that revision carries the reviewed evidence>"\``
              : `Run \`docguard specs reanchor --id ${specId} --write\` to move it to the commit with byte-identical evidence`,
            command: `docguard specs reanchor --id ${specId}`,
          },
        }));
      }
    }
  }
  // SPR010 (docguard.completion-one-commit#FR-011): `approve` cannot set verified or
  // released, and `complete` always records an outcome with them, so a spec in that
  // state with none was edited by hand, or predates outcomes.
  for (const specId of unrecordedCompletions(projection.registry)) {
    const spec = projection.registry.specs.find(entry => entry.specId === specId);
    findings.push(mkFinding({
      code: 'SPR010',
      validator: 'specRegistry',
      severity: 'warn',
      confidence: 'high',
      disposition: 'escalate',
      message: `${specId}: delivery is ${spec.reviewed.lifecycle.delivery} but it has no recorded outcome in the registry, so no review is on record`,
      location: spec.path,
      suggestion: {
        kind: 'review',
        text: `Record the review with \`docguard specs complete --id ${specId} --since <ref> --reason "<what was reviewed>" --write\`; \`complete\` is the only command that sets verified.`,
        command: `docguard specs complete --id ${specId}`,
      },
    }));
  }
  // SPR011 (docguard.completion-upkeep#FR-001): a closed spec whose implementation or
  // test files differ from the blobs its last review recorded. SPR008 cannot see this on
  // a pull request's merge ref, where the record landed with main's squash commit.
  if (gitMetadataStatus(projectDir).status === 'ok') {
    for (const stale of staleCompletions(projectDir, projection.registry)) {
      findings.push(mkFinding({
        code: 'SPR011',
        validator: 'specRegistry',
        severity: 'warn',
        confidence: 'high',
        disposition: 'escalate',
        message: `${stale.specId}: its evidence changed after the last review (${describeFiles(stale.files, stale.removed)}), so the recorded completion no longer describes the code; close it again with \`${STALE_COMMAND}\``,
        location: stale.path,
        suggestion: {
          kind: 'review',
          text: `Review the change against ${stale.specId}'s requirements, then run \`${STALE_COMMAND}\`; it closes every spec that drifted in one commit, keeping each spec's canonical documents and persistence.`,
          command: 'docguard specs complete --stale',
        },
      }));
    }
  }
  // Every detected specification was examined, at least for its Spec ID: one that has none yields a finding
  // (SPR002) and is not in the registry, so counting only the registry would report zero checks beside findings
  // that a baseline or waiver can later remove, leaving an empty result with no cause.
  const compared = Math.max(projection.registry.specs.length + projection.registry.tombstones.length, projection.detected);
  const checks = Math.max(1, compared);
  const result = {
    ...resultFromFindings(findings, {
      passed: Math.max(0, checks - findings.length),
      total: checks,
      applicable: true,
    }),
    // `total` is padded to 1; `performed` is the specs and tombstones compared with the registry.
    ...explainPaddedEmpty(contractFields({
      performed: compared,
      found: findings.length > 0,
      ran: `${compared} specification(s) and tombstone(s) examined (${projection.registry.specs.length} compared with ${SPEC_REGISTRY_PATH})`,
      decide: () => applies(projectDir, config, projection),
      empty: d => ({
        emptyCause: 'needs-content',
        note: `Spec-Registry found ${projection.detected} specs/ entr(ies) but none has a spec.md to register: ${d.evidence}.`,
        howToConfigure: 'Add a spec.md to each specs/<feature>/ directory (`/speckit.specify` writes one) with a `**Spec ID**: <unique-id>` line, then run `docguard specs --write`.',
      }),
    })),
  };
  return partial ? { ...result, applicability: { status: 'partial', reason: partial } } : result;
}

/** Status words that say a spec's work is done (docguard.lifecycle-visibility#FR-001). */
const DONE_STATUSES = new Set(['complete', 'completed', 'delivered', 'done', 'implemented']);

/** Outside git: a file exists, or a directory holds at least one file. */
function hasFileOnDisk(abs, isDir) {
  try {
    if (!isDir) return existsSync(abs) && statSync(abs).isFile();
    return readdirSync(abs, { recursive: true, withFileTypes: true }).some(entry => entry.isFile());
  } catch { return false; }
}
