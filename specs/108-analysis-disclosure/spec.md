# Feature Specification: Config Secrets and Analysis Disclosure

**Feature Branch**: `fix/language-registry`

**Created**: 2026-11-27

**Status**: Active

**Spec ID**: `docguard.analysis-disclosure`

**Lineage**: Builds on `docguard.language-registry` (spec 107) and `docguard.field-report-fixes` (spec 106 FR-009, the value shapes). Closes issues 718 and 719, from the same field report as 711 to 717. The report's projects are not named here.

**Input**: "The secret scan never reads YAML, .properties or XML config (719). Each validator had its own extension list, and no output names the files that no check reads: SEC011 fires only when nothing was scanned, and `generate` writes confident zeros for a stack it has no analyzer for (718)."

## Problem

1. Spring, MuleSoft and .NET projects keep credentials in `application.yml`, `.properties`, `config/*.yaml`, `appsettings*.json`, Mule connector attributes and Salesforce Flow variables. The secret scan read none of them, and a project with one `.java` file got no SEC011 either.
2. Spec 107 put every language in one registry, but nothing tells a reader which recognized files no check reads: DataWeave, LWC templates, and the parts of Mule flow XML DocGuard does not analyze.
3. `generate` on a Mule API prints "0 components, 0 env vars, 0 tests" as if measured. Naming the MuleSoft framework would make API-Surface apply and examine nothing (the same trap as Salesforce DX in spec 107).

## User Scenarios & Testing

### User Story 1 - A committed credential in a config file is found (Priority: P1)

**Independent Test**: the Spring tree of issue 719: SEC001 at `application.yml:5` and `application.properties:1`, SEC003 at `application.yml:7` and `config/dev.yaml:2`; nothing for `${PARTNER_API_KEY}` or `${secure::partner.token}`.

**Acceptance Scenarios**:

1. **Given** a placeholder (`${VAR}`, `${VAR:}`, `${secure::k}`, `p('secure::k')`, `${{ secrets.X }}`, `{{ .Values.x }}`, `%env(X)%`, `<%= %>`, `{cipher}…`, `ENC(…)`, `vault:`, `!vault`, `$VAR`, empty, `null`, `~`), **Then** nothing is reported. A literal default in `${VAR:default}` is judged as a value.
2. **Given** a well-known default (`POSTGRES_PASSWORD: postgres`), a value shape from spec 106 (route, URL, name, label) or prose, **Then** a low-confidence warning names why.
3. **Given** a lockfile, a `*.example` file or `src/test/resources/`, **Then** no error: lockfiles and examples are not read, test resources are `context: test-path`.
4. **Given** `appsettings*.json`, Mule flow XML under `src/main/mule/` and a Salesforce Flow `<variables>` block, **Then** a credential key with a literal value is reported; `package.json` and `pom.xml` are not read by key.

### User Story 2 - What DocGuard did not read is said (Priority: P1)

**Independent Test**: the mixed Salesforce and Mule tree of issue 718: `unanalyzed` names DataWeave (`secrets`, `traceability` missing) and Mule flow XML (`traceability` missing); SEC012 counts the files the secret scan left out; the text output prints one line.

### User Story 3 - An unsupported stack is named, not measured (Priority: P2)

**Independent Test**: a pom with `mule-application` packaging: `generate` says MuleSoft has no DocGuard analyzer; API-Surface does not apply.

## Requirements

### Functional Requirements

- **FR-001**: The secret scan reads YAML, `.properties`/`.conf`, `appsettings*.json`, Mule flow XML and Salesforce Flow metadata by key, and shell scripts by the code pattern. A key is a credential when its last segment's words end in password, passwd, pwd, token, secret, or `key` after api, secret, private, signing, encryption or access. Placeholders are dropped; a literal default is judged; the value rules of `isSyntheticValue`, spec 106 FR-009 and `looksLikeProse` apply, plus a closed list of well-known defaults. Password keys need 8 characters, the others 16.
- **FR-002**: `guard --format json` carries `unanalyzed`: one entry per recognized language with files some check does not read: `{ language, name, files, missing, example }`. `missing` comes from each consumer's own predicate (the secret scan's `scansForSecrets`, the requirement scan's `readsRequirementTags`), so it cannot drift from the code. The compact form keeps `{ language, files }`. The text output prints one line. It is skipped on the lite path, never changes a finding or the exit code, and is not part of `checkCoverage.limitations`.
- **FR-003**: SEC012 (informational, `defaultLevel: info`) fires when the secret scan scanned at least one file and left out files in a recognized language; it counts them by language. SEC011 keeps its meaning (nothing scanned).
- **FR-004**: The registry recognizes DataWeave (`.dwl`), YAML and properties config, and, by path rule, Mule flow XML (`src/main/mule/**/*.xml`), Salesforce Flow (`*.flow-meta.xml`), LWC templates (`lwc/**/*.html`) and `appsettings*.json`. None of them joins `CODE_EXTENSIONS` or `LANGUAGE_NAMES`.
- **FR-005**: The project profile names MuleSoft (a pom with `mule-application` packaging). An ecosystem whose framework DocGuard reads no route of (`NO_ROUTE_READER`: Salesforce DX, MuleSoft) does not make API-Surface apply; `generate` says the stack has no DocGuard analyzer.
- **FR-006**: `schemas/docguard-guard-result.schema.json` describes `unanalyzed`.
- **FR-007**: Docs: `docs/configuration.md`, README, CHANGELOG with every changed code and the exit-code effect.
- **FR-008**: The `@req` tests cover each tree of issues 718 and 719.

## Success Criteria

- **SC-001**: The full suite passes by exit code.
- **SC-002**: A hermetic A/B against main on DocGuard and the local projects: every new SEC finding is reviewed by location (no value is printed), and every exit-code change is reported.

## Verification Notes

- **SC-001**: `npm test` by exit code: 6021 pass, 0 fail.
- **SC-002**: hermetic A/B, main (`86a46ca`) against this branch, one fresh `git archive` per CLI, run one at a time. The first candidate turned three local projects from exit 4 or 2 to exit 1. Every new finding was reviewed by key name, length and a redacted shape, never the value, and each was a false positive: CloudFormation `!Ref`/`!Sub` values, compose `${VAR:?message}`, a shell `"$(openssl rand …)"`, an OpenAPI request `example:`, and lowercase local-development phrases. FR-001 now drops the first three and reports the last two as low-confidence warnings. On the rerun no exit code changed: DocGuard itself exits 2 → 2, five low-confidence SEC003 warnings in one project (development phrases in a compose file), one SEC001 warning in another, and one project loses SEC011 because its config files are now scanned. A test pins each of the five shapes.

<!-- docguard:implementation-outcomes:start -->
## Implementation Outcomes

- `19120bb51dec971a637bffcb45c9a2f1a9b6fa1d` — Issues 718 and 719: config files read by key with placeholder and value-shape rules, shell scripts scanned, unanalyzed block and SEC012 disclose what no check reads, MuleSoft detected and NO_ROUTE_READER keeps API-Surface off for route-less platforms; A/B shows no exit-code change. Evidence: `cli/commands/guard.mjs`, `cli/scanners/project-type.mjs`, `cli/shared-languages.mjs`, `cli/validators/security.mjs`, `docs/configuration.md`, `tests/config-secrets-and-coverage.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Blobs: `cli/commands/guard.mjs`=`81d8c48ebb99e3dccbf30abdb6dd655db61338bb`, `cli/scanners/project-type.mjs`=`56febd32c73104dd34fb3d792db4c38339ca9eb9`, `cli/shared-languages.mjs`=`2da22aa4471ffa99e5db4323422c6e1ca6783c2f`, `cli/validators/security.mjs`=`a6c3c803e42c0b33aedd1f9d2a0bd5270674e2e4`, `docs/configuration.md`=`322f26e9661f0a203b7d5eb2694baca981446078`, `tests/config-secrets-and-coverage.test.mjs`=`f2aa074107672e6b4db68ed462f90b2fc4867ce7`, `tests/program-verification.test.mjs`=`fc9926e314a2ac3e774a039770793d9756470d81`.
- `02e9f2cb25b3aa9fd30bc5cb0c2fea1934852c0b` — Issue 719 shipped in PR 721 (v0.51.0): config secret scan and analysis disclosure; SPR012 found the open record Evidence: `cli/commands/guard.mjs`, `cli/scanners/project-type.mjs`, `cli/shared-languages.mjs`, `cli/validators/security.mjs`, `docs-canonical/ARCHITECTURE.md`, `tests/config-secrets-and-coverage.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Blobs: `cli/commands/guard.mjs`=`ec908a2d3247141d020bce4589b8329930e47f3f`, `cli/scanners/project-type.mjs`=`56febd32c73104dd34fb3d792db4c38339ca9eb9`, `cli/shared-languages.mjs`=`2da22aa4471ffa99e5db4323422c6e1ca6783c2f`, `cli/validators/security.mjs`=`a6c3c803e42c0b33aedd1f9d2a0bd5270674e2e4`, `docs-canonical/ARCHITECTURE.md`=`3d5dde124462b8c2b1859830cb98dfeaa083eeaa`, `tests/config-secrets-and-coverage.test.mjs`=`f2aa074107672e6b4db68ed462f90b2fc4867ce7`, `tests/program-verification.test.mjs`=`90e3cbff6d127a59a78d2627b9e1a59368556519`.
- `05dcd3a8235708253aa1612b65a33111194317ca` — Spec 117 changed shared evidence: the language registry (Objective-C++, structure flag), the coverage test for unanalyzed declarations, and the history scope in metrics-consistency. The full suite passed with these changes; the behavior each spec records is unchanged. Evidence: `cli/commands/guard.mjs`, `cli/scanners/project-type.mjs`, `cli/shared-languages.mjs`, `cli/validators/security.mjs`, `docs-canonical/ARCHITECTURE.md`, `tests/config-secrets-and-coverage.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Recorded by: agent (, c). Blobs: `cli/commands/guard.mjs`=`43aaad852a8295afbc99a15a9bbdaa7e8834281a`, `cli/scanners/project-type.mjs`=`56febd32c73104dd34fb3d792db4c38339ca9eb9`, `cli/shared-languages.mjs`=`8eccb8a30fe20e9f5f98f645d89bd0aa180b07c8`, `cli/validators/security.mjs`=`aad7b26dd60165ddbcf8141bc50ccb7fabe2cee3`, `docs-canonical/ARCHITECTURE.md`=`6cf0306c2f79f66d8d5c1fcf7dab463a09483356`, `tests/config-secrets-and-coverage.test.mjs`=`e5ae7b4ba55b18a60f40b7a72e1afc26870a5421`, `tests/program-verification.test.mjs`=`b40457c44031669e72862cf417309cc9d98200f5`.
<!-- docguard:implementation-outcomes:end -->
