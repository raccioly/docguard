# Feature Specification: Agent Approvals

**Feature Branch**: `feat/111-agent-approvals`

**Created**: 2026-12-02

**Status**: Active

**Spec ID**: `docguard.agent-approvals`

**Lineage**: Request 4 of issue 636 (option C of its 2026-11-30 triage), approved by the maintainer on 2026-12-02. It follows spec 110 (`docguard.lifecycle-visibility`). It amends `docguard.first-spec-preflight#FR-005`: `specs approve` records who approved, not only that a person did.

**Input**: "Our specs are reviewed by agents, and the registry cannot say so. An approval in `.docguard-specs.json` can only mean that a person approved."

## Problem

1. `.docguard-specs.json` records that a spec is approved or verified, never who recorded it. Readers assume a person did. An agent that runs `specs approve` or `specs complete` is recorded the same way as a person.
2. A project that wants agents to close specs, but not to approve intent, cannot say so. A project that wants only people to do both cannot enforce it.

## User Scenarios & Testing

### User Story 1 - Nothing changes unless the project asks (Priority: P1)

**Independent Test**: on a project with no `specs.approvers` key, `specs approve` and `specs complete` without `--as` write the same registry bytes as before this spec, and `specs --check` stays current. An existing registry reads every approval and outcome as `kind: person`.

### User Story 2 - The registry says an agent did it (Priority: P1)

**Independent Test**: with `specs.approvers.complete: ["person", "agent"]`, `specs complete --id <id> --as agent --role reviewer --model <m> --evidence <path> ... --write` records `approvedBy: { kind: "agent", role: "reviewer", model: "<m>", evidence: "<path>" }` on the outcome it writes.

**Acceptance Scenarios**:

1. **Given** no policy, **When** `specs approve --as agent --role reviewer --write` runs, **Then** it is BLOCKED with SPC009, and nothing is written.
2. **Given** `specs.approvers: { approve: ["person"], complete: ["person", "agent"] }`, **Then** an agent approve is blocked and an agent complete is recorded.
3. **Given** a policy that accepts agents, **When** `specs complete --stale --as agent --role reviewer --write` runs, **Then** every outcome it writes records the agent. Without that policy it is blocked.
4. **Given** `--evidence` that is absolute, contains `..`, does not exist or is not tracked, **Then** the command is blocked with SPC009.

### User Story 3 - The plan says which approver a step accepts (Priority: P1)

**Independent Test**: `specs approve --all --plan` and `specs complete --all --plan` carry `approvers` (the kinds the step accepts) on every entry. The text names them. When agents are accepted, the text also gives the `--as agent` form of the command.

### User Story 4 - A hand edit cannot get around the policy (Priority: P2)

**Independent Test**: a registry whose approval or latest outcome records `kind: agent` while the policy for that step accepts only `person` gets SPR013 (warn, disposition `act`) at the spec.

## Requirements

### Functional Requirements

- **FR-001**: The registry may record `approvedBy` in two places. `reviewed.lifecycle.approvedBy` is written by `specs approve`. `reviewed.reconciliation.outcomes[].approvedBy` is written by `specs complete`, `specs complete --stale` and an attested `specs reanchor`. The shape is `{ kind: "person" | "agent", role, model?, evidence? }`. `role` and `model` are single-line text of 1 to 100 characters. `evidence` is a project-relative, tracked file path. The field is optional and written only when `--as` or `--role` is given. An absent field reads as `kind: person`. A registry without it is unchanged, and `specs --check` stays current.
- **FR-002**: The config key `specs.approvers` maps each step (`approve`, `complete`) to a non-empty list of the kinds it accepts (`person`, `agent`). Absent, every step accepts `person` only. An unknown step, an unknown kind, an empty list or a value that is not a list is a configuration error. Every command that records an approver is then blocked with SPC009, which names the key. It never silently falls back.
- **FR-003**: `specs approve`, `specs complete` (including `--stale`) and `specs reanchor --to ... --reason ...` accept `--as person|agent`, `--role <text>`, `--model <text>` and `--evidence <path>`. `--as` defaults to `person`. `--as agent` requires `--role`. `--model` and `--evidence` are optional. A kind the step's policy does not accept, a missing or invalid value, or an evidence path that is not a tracked project file blocks the command with SPC009. Nothing is written. A plain run with none of these flags behaves as before, as a person.
- **FR-004**: `specs approve --all --plan` and `specs complete --all --plan` carry `approvers` on every entry: the kinds that step accepts. The text output prints them once per plan. When `agent` is accepted, the approve plan also prints each command's `--as agent --role <role>` form.
- **FR-005**: SPR013 (Spec-Registry, warn, disposition `act`): a spec whose `reviewed.lifecycle.approvedBy.kind`, or whose latest outcome's `approvedBy.kind`, is a kind that step's policy does not accept. The message names the step, the recorded kind and the key. An invalid `specs.approvers` is reported once, at `.docguard.json`. It never gates.
- **FR-006**: `schemas/docguard-specs.schema.json` and `schemas/docguard-config.schema.json` describe the new fields. `docs-canonical/DATA-MODEL.md` and `docs-canonical/SECURITY.md` describe who writes them. `docs/commands.md` and `docs/configuration.md` describe the flags and the key. `docs/GLOSSARY.md` defines `person` and `approver`. The Spec Kit extension's `complete` command tells an agent to declare `--as agent` and to stop when the policy does not accept agents.
- **FR-007**: CHANGELOG `[Unreleased]` names SPC009, SPR013, the flags, the key and the exit-code effect (none). It also says that DocGuard 0.51 and older read a registry with `approvedBy` as SPR003.

## Success Criteria

- **SC-001**: The full suite passes by exit code.
- **SC-002**: A hermetic A/B against the main branch before this change, on DocGuard and the local projects: no finding and no exit code changes. No registry changes when nothing is approved.
- **SC-003**: The release-gate rehearsal against v0.51.0 passes (`tools/release-ab.mjs`, `tools/budget.mjs ab`, the benchmark).

## Verification Notes

- **SC-001**: The full suite passed by exit code on 2026-12-02: 6050 tests, 6049 passed, 0 failed, 1 skipped. `tests/agent-approvals.test.mjs` has 10 tests; 9 failed on the base code, and the one that passed is the control that nothing changes without a policy.
- **SC-002**: A hermetic A/B against the main branch before this change (02e9f2c), over DocGuard and 26 local projects: no finding, validator verdict, exit code or outcome changed, and no registry changed.
- **SC-003**: The release-gate rehearsal against v0.51.0 passed: `tools/release-ab.mjs` PASS over 26 corpus directories, `tools/budget.mjs ab` PASS, and `benchmarks/run.mjs` against the released baseline PASS.
