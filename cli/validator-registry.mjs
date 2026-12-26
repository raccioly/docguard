/**
 * Single authoritative registry for DocGuard's 39 validators (specs/120-fast-core-and-architecture).
 *
 * Replaces four separate hand-maintained lists across guard.mjs, config.mjs, and
 * validator-coverage.mjs (`validatorMap`, `defaults.validators`, `_KNOWN_VALIDATORS`,
 * `liteValidatorsConfig`, `CHANGED_ONLY_VALIDATORS`, and `PREREQUISITES`).
 *
 * Adding a new validator starts here: guard execution order, config defaults,
 * changed-only inclusion, prerequisite doc roles, and volatility metadata all
 * derive from this table.
 *
 * @implements docguard.fast-core-and-architecture#FR-004
 */

function freezeEntry(entry) {
  return Object.freeze({
    defaultEnabled: true,
    inConfigDefaults: false,
    changedOnly: false,
    postLoop: false,
    ...entry,
  });
}

/**
 * Ordered list of all validators. Loop validators execute in this order;
 * `postLoop: true` validators (`canonicalSync`, `metricsConsistency`) run after
 * the main loop completes.
 */
export const VALIDATOR_REGISTRY = Object.freeze([
  freezeEntry({ key: 'structure', name: 'Structure', inConfigDefaults: true }),
  freezeEntry({ key: 'docSections', name: 'Doc Sections', parent: 'structure' }),
  freezeEntry({ key: 'docsSync', name: 'Docs-Sync', inConfigDefaults: true, changedOnly: true }),
  freezeEntry({ key: 'drift', name: 'Drift-Comments', inConfigDefaults: true, changedOnly: true }),
  freezeEntry({ key: 'changelog', name: 'Changelog', inConfigDefaults: true }),
  freezeEntry({ key: 'testSpec', name: 'Test-Spec', inConfigDefaults: true, prerequisiteRole: 'testSpec' }),
  freezeEntry({ key: 'environment', name: 'Environment', inConfigDefaults: true, changedOnly: true, prerequisiteRole: 'environment' }),
  freezeEntry({ key: 'security', name: 'Security', defaultEnabled: false, inConfigDefaults: true }),
  freezeEntry({ key: 'architecture', name: 'Architecture', defaultEnabled: false, inConfigDefaults: true, prerequisiteRole: 'architecture' }),
  freezeEntry({ key: 'freshness', name: 'Freshness', inConfigDefaults: true, volatile: 'clock' }),
  freezeEntry({ key: 'traceability', name: 'Traceability' }),
  freezeEntry({ key: 'docsDiff', name: 'Docs-Diff' }),
  freezeEntry({ key: 'apiSurface', name: 'API-Surface', changedOnly: true, prerequisiteRole: 'apiReference' }),
  freezeEntry({ key: 'metadataSync', name: 'Metadata-Sync' }),
  freezeEntry({ key: 'docsCoverage', name: 'Docs-Coverage' }),
  freezeEntry({ key: 'docQuality', name: 'Doc-Quality' }),
  freezeEntry({ key: 'todoTracking', name: 'TODO-Tracking', changedOnly: true }),
  freezeEntry({ key: 'schemaSync', name: 'Schema-Sync' }),
  freezeEntry({ key: 'specKit', name: 'Spec-Kit' }),
  freezeEntry({ key: 'documentLifecycle', name: 'Document-Lifecycle', inConfigDefaults: true }),
  freezeEntry({ key: 'specRegistry', name: 'Spec-Registry', inConfigDefaults: true }),
  freezeEntry({ key: 'docDependency', name: 'Doc-Dependency', inConfigDefaults: true, changedOnly: true }),
  freezeEntry({ key: 'requirementAnchors', name: 'Requirement-Anchors', inConfigDefaults: true }),
  freezeEntry({ key: 'pathScopedRules', name: 'Path-Scoped-Rules', inConfigDefaults: true }),
  freezeEntry({ key: 'docOwnership', name: 'Doc-Ownership', inConfigDefaults: true }),
  freezeEntry({ key: 'evidence', name: 'Evidence', inConfigDefaults: true, changedOnly: true }),
  freezeEntry({ key: 'crossReference', name: 'Cross-Reference' }),
  freezeEntry({ key: 'generatedStaleness', name: 'Generated-Staleness', volatile: 'clock' }),
  freezeEntry({ key: 'surfaceSync', name: 'Surface-Sync' }),
  freezeEntry({ key: 'suppressions', name: 'Suppressions', volatile: 'clock' }),
  freezeEntry({ key: 'diffSuspicion', name: 'Diff-Suspicion', inConfigDefaults: true, changedOnly: true, volatile: 'commit' }),
  freezeEntry({ key: 'referenceExistence', name: 'Reference-Existence', inConfigDefaults: true }),
  freezeEntry({ key: 'apiDocSmells', name: 'API-Doc-Smells', inConfigDefaults: true }),
  freezeEntry({ key: 'decisionRecords', name: 'Decision-Records', inConfigDefaults: true }),
  freezeEntry({ key: 'aidlc', name: 'AI-DLC', inConfigDefaults: true }),
  freezeEntry({ key: 'glossary', name: 'Glossary' }),
  freezeEntry({ key: 'codeComments', name: 'Code-Comments', inConfigDefaults: true, changedOnly: true }),
  // Post-loop validators (run after all main-loop validators complete).
  freezeEntry({ key: 'canonicalSync', name: 'Canonical-Sync', postLoop: true }),
  freezeEntry({ key: 'metricsConsistency', name: 'Metrics-Consistency', postLoop: true }),
]);

/** Fast lookup map by camelCase validator key. */
export const VALIDATOR_BY_KEY = Object.freeze(
  Object.fromEntries(VALIDATOR_REGISTRY.map(entry => [entry.key, entry]))
);

/** Every registered camelCase validator key, in registry order. */
export const ALL_VALIDATOR_KEYS = Object.freeze(VALIDATOR_REGISTRY.map(entry => entry.key));

/** Pre-commit `--changed-only` fast validator keys. */
export const CHANGED_ONLY_VALIDATORS = Object.freeze(
  VALIDATOR_REGISTRY.filter(entry => entry.changedOnly).map(entry => entry.key)
);

/** Validator key → doc role prerequisite when `total === 0`. */
export const VALIDATOR_PREREQUISITES = Object.freeze(
  Object.fromEntries(
    VALIDATOR_REGISTRY
      .filter(entry => entry.prerequisiteRole)
      .map(entry => [entry.key, entry.prerequisiteRole])
  )
);

/** Fresh copy of the default `.docguard.json` `validators` map. */
export function defaultValidatorConfig() {
  const out = {};
  for (const entry of VALIDATOR_REGISTRY) {
    if (entry.inConfigDefaults) out[entry.key] = entry.defaultEnabled;
  }
  return out;
}
