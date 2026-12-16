# Feature Specification: Score and Section Checks Read the Canonical Documents the Configuration Names

**Feature Branch**: `maint/2026-11-11`

**Created**: 2026-11-11

**Status**: Active

**Spec ID**: `docguard.configured-canonical-paths`

**Lineage**: Corrects one defect reported against 0.47.0 (issue 625) and closes the open half of issue 619.
- It applies the role resolution of `docguard.dogfood-findings` (FR-002), which already finds the one same-named document in `requiredFiles.canonical`, to the two readers that bypassed it: docQuality in `score`, and the section checks STR003 and STR007.
- It keeps the single section registry of `docguard.authoring-contract` (FR-002): `score` and guard read the same document.
- It re-pins the claimspec schemas vendored by `docguard.ignore-reasons` (FR-009) to the TestGuard release that ships the evidence fields `docguard.requirement-anchors` FR-045 and FR-046 read.

**Input**: Issue 625, with a reproduction against the installed 0.47.0 package, and the pending schema re-pin of issue 619.

1. A project lists its five canonical documents under `docs/canonical/` in `requiredFiles.canonical`. `docguard score` gives Structure 100%, but docQuality says every document is "file missing" and scores 0%. ALCOA+ Original says "No docs-canonical/ directory found" and Available says "No docs directory found".
2. TestGuard v0.22.0 and v0.22.1 ship `inputs.dependencyHashes`, `inputs.dependencyClosure` and `run.claimsSource`. DocGuard's vendored claimspec schemas are still those of v0.18.3.

## Problem

- **Two readers bypass the resolver.** `resolveDocRole` reads an explicit `docs.roles` mapping, then the default path, then the one same-named document in `requiredFiles.canonical` or the canonical tree. The testing, security, environment and architecture score categories use it. docQuality and the section checks use `remapDocPath`, which knows only `docs.roles`. For the #625 layout they look for `docs-canonical/ARCHITECTURE.md`, find nothing, and either count the document as missing (docQuality) or skip it (STR003, STR007).
- **ALCOA+ reads only the canonical directory.** Original and Available test whether `docs-canonical/` exists. Attributable and Contemporaneous read the documents in that directory, so for the #625 layout Contemporaneous passes after checking nothing.
- **A suggestion names a path.** The docQuality suggestion built `docguard fix --doc` from the path with `docs-canonical/` removed, so a relocated document produced `--doc docs/canonical/architecture`, which `fix` does not accept.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The score reads the documents the configuration lists (Priority: P1)

**Independent Test**: The #625 reproduction: five complete documents under `docs/canonical/`, listed in `requiredFiles.canonical`, no `docs-canonical/` directory.

**Acceptance Scenarios**:

1. **Given** the #625 layout, **Then** docQuality is above 0 and equals the score the same documents get under `docs-canonical/`.
2. **Given** the #625 layout with an incomplete ARCHITECTURE.md, **Then** the suggestion does not say "file missing" and names `docguard fix --doc architecture`.
3. **Given** the #625 layout, **Then** ALCOA+ Original and Available are met.
4. **Given** the #625 layout with one document last modified 40 days ago, **Then** ALCOA+ Contemporaneous is a gap.
5. **Given** a project with no canonical document anywhere, **Then** Original is still a gap.

### User Story 2 - Guard checks the sections of those documents (Priority: P1)

**Acceptance Scenarios**:

1. **Given** the #625 layout with an ARCHITECTURE.md that lacks its required sections, **Then** STR003 is reported for `docs/canonical/ARCHITECTURE.md`.
2. **Given** the #625 layout with complete documents, **Then** there is no STR003.

### User Story 3 - Existing layouts are unchanged (Priority: P1)

**Acceptance Scenarios**:

1. **Given** the default `docs-canonical/` layout, **Then** docQuality, ALCOA+ and STR003 behave as before.
2. **Given** an explicit `docs.roles.architecture` mapping and an incomplete same-named document in `requiredFiles.canonical`, **Then** the mapping wins.
3. **Given** two same-named documents in `requiredFiles.canonical`, **Then** the role is ambiguous and keeps its default path, as `resolveDocRole` already decides.

### User Story 4 - The vendored schemas match the TestGuard release DocGuard reads (Priority: P2)

**Acceptance Scenarios**:

1. **Given** the vendored schemas, **Then** they are byte-identical to TestGuard v0.22.1 and the recorded revision and hashes say so.
2. **Given** a `path` ignore entry, the only kind `ignore --format claimspec` writes, **Then** it validates.
3. **Given** the vendored common schema, **Then** `claimsSource` requires `external: true` and `sha256`, the shape the evidence adapter reads.

### Edge Cases

- A mapped role path that is a symlink still fails `resolveDocRole`. The section checks then read the pure mapping, as they did before, and do not throw.
- A `requiredFiles.canonical` entry that is not Markdown, does not exist, or resolves outside the project is not counted by ALCOA+.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: docQuality MUST read each role's document from the path `resolveDocRole` resolves: an explicit `docs.roles` mapping, the default path, or the one same-named document in `requiredFiles.canonical` or the canonical tree.
- **FR-002**: STR003 and STR007 MUST read the same path as FR-001.
- **FR-003**: ALCOA+ MUST read the canonical documents as the canonical tree plus every existing Markdown entry of `requiredFiles.canonical` inside the project. Original and Available MUST be met when that set is not empty or the canonical directory exists. Attributable and Contemporaneous MUST read that set.
- **FR-004**: The docQuality suggestion and its `fix --doc` argument MUST name the document by file name and role, never by a relocated path.
- **FR-005**: The default layout, an explicit `docs.roles` mapping and an ambiguous pair of same-named documents MUST behave as before.
- **FR-006**: `schemas/claimspec/v1/` MUST be byte-identical to TestGuard v0.22.1, with `CLAIMSPEC_VENDOR` recording that release, its commit and the file hashes. The exported `path` entries MUST still validate.
- **FR-007**: `cli/findings.mjs` (STR003), `docs/reference/findings.md`, the canonical ARCHITECTURE and DATA-MODEL documents and `CHANGELOG.md` MUST describe the new behavior.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Each of FR-001 to FR-004 has a test that fails on 0.47.0 and passes after, with positive controls for FR-005.
- **SC-002**: A guard and score A/B (0.47.0 against this change), on this repository and every other local project, from one fresh `git clone --local` per CLI, run serially, changes only findings and scores that FR-001 to FR-004 explain. Every change is reviewed by hand.
- **SC-003**: The #625 reproduction scores docQuality above 0 with no "file missing" and ALCOA+ Original and Available met.

## Assumptions

- A relocated document missing a section now gets STR003 where it got nothing. That is a new warning on projects with this layout, and it is the check the configuration asked for.
- The re-pin changes no DocGuard output: DocGuard exports only `path` entries, and the evidence adapter checks its fields by hand rather than through these schemas.

## Out of Scope

- Changing `listCanonicalDocs`, which many validators share. ALCOA+ adds the configured entries locally.
- Validating TestGuard evidence documents against the vendored evidence schema.

## Verification Notes

Verified 2026-11-11 on the branch head.

- **SC-001**: `tests/configured-canonical-paths.test.mjs` failed 6 of 11 cases on 0.47.0, and every control passed there. All 15 cases, including the four FR-006 checks, pass here.
- **Suite**: `npm test` ran 4,356 tests: 4,353 pass, 1 skipped, and 2 failed. One was the stale `llms-full.txt`, regenerated in this branch. The other was the fixed-seed fuzz run's 5-second wall-clock limit (SC-003 of spec 088), which failed at a machine load average near 55 and passes when rerun alone. `guard` passes on this repository, and `npm run budget` passes against main.
- **SC-002**: A/B of 0.47.0 against the branch, with one fresh `git clone --local` per project per CLI, `guard` and `score`, run serially. 51 local repositories, 0 errors, 0 findings removed, 3 findings added. Three projects changed, all keeping their canonical documents in a nested `docs-canonical/03-architecture/` folder, which `resolveDocRole` already resolved for the other score categories:
  - Project A: docQuality 0 → 75 (total 23 → 38), plus one STR003 for a SECURITY document with no Secrets Management heading.
  - Project B: docQuality 0 → 50 (total 16 → 26), plus one STR003 for a DATA-MODEL document with a Tables section and no Entities heading.
  - Project C: docQuality 0 → 80 (total 59 → 75), plus one STR003 for a SECURITY document with no Secrets Management heading.
  - Each new STR003 was checked against the document's headings by hand. Each section is genuinely absent, and the same document would get the same warning at its default path.
- **SC-003**: The #625 reproduction (five documents under `docs/canonical/`) scores docQuality above 0 with no "file missing", and ALCOA+ Original and Available are met.

<!-- docguard:implementation-outcomes:start -->
## Implementation Outcomes

- `d531756de886c5f89d64125a22a8fb07bb9aafe9` — Verified the relocated-layout reproduction tests, the STR003 and docs surfaces, and the recorded A/B against the shipped behavior in DATA-MODEL (spec 093). Evidence: `cli/commands/score.mjs`, `cli/shared-doc-roles.mjs`, `docs-canonical/DATA-MODEL.md`, `tests/configured-canonical-paths.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Blobs: `cli/commands/score.mjs`=`e5ba699727a1b410bf410be2a34a23ac4317e27e`, `cli/shared-doc-roles.mjs`=`40a05cf54c004426b12cdf0211b295662e5f5710`, `docs-canonical/DATA-MODEL.md`=`536919770b97c233d68a92494ee154b4dafedfe2`, `tests/configured-canonical-paths.test.mjs`=`961e81f84c01e8de1c8ea507b3253e96269f1191`, `tests/program-verification.test.mjs`=`9d469f964d8b5646bce82e396b052e5dc53ad369`.
- `46fe53c404c5db84cab8c739cd94111eb963b336` — Evidence changed by spec 100 stage 2 (file-kind classification in the role, resolution and freshness code); requirements re-verified, their tests pass. Evidence: `cli/commands/score.mjs`, `cli/shared-doc-roles.mjs`, `docs-canonical/DATA-MODEL.md`, `tests/configured-canonical-paths.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Blobs: `cli/commands/score.mjs`=`193ad905e5f8d66fc78ddc980c1c15513bba9e0f`, `cli/shared-doc-roles.mjs`=`6809332af5791e6dd3b4d167f2e12d569c6e0f1f`, `docs-canonical/DATA-MODEL.md`=`536919770b97c233d68a92494ee154b4dafedfe2`, `tests/configured-canonical-paths.test.mjs`=`961e81f84c01e8de1c8ea507b3253e96269f1191`, `tests/program-verification.test.mjs`=`9d469f964d8b5646bce82e396b052e5dc53ad369`.
- `32242623b704fd4ec6c43f011b9487442e15b8e8` — Spec 104 stage 1 changed the Score section checks and the sync --tests map heading to read headings through the label registry; English behavior is unchanged (golden and differential tests, English A/B), and each spec's own tests were re-run and pass. Evidence: `cli/commands/score.mjs`, `cli/shared-doc-roles.mjs`, `docs-canonical/DATA-MODEL.md`, `tests/configured-canonical-paths.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Blobs: `cli/commands/score.mjs`=`6b41cde9679143550b0b28053b45514f24326a13`, `cli/shared-doc-roles.mjs`=`6809332af5791e6dd3b4d167f2e12d569c6e0f1f`, `docs-canonical/DATA-MODEL.md`=`689b15fc824043f3b22e9f82534ffbd29c7dd976`, `tests/configured-canonical-paths.test.mjs`=`961e81f84c01e8de1c8ea507b3253e96269f1191`, `tests/program-verification.test.mjs`=`b4d0b21ee869fa30ed15b394caf69f86031bc2d8`.
- `d66d57209b5aafec0e1a70f517f3ce3929254240` — Spec 104 stage 2: score.mjs calcChangelogScore reads the unreleased label through the registry; the English result is byte-identical (golden), the configured-canonical-paths behavior is unchanged Evidence: `cli/commands/score.mjs`, `cli/shared-doc-roles.mjs`, `docs-canonical/DATA-MODEL.md`, `tests/configured-canonical-paths.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Blobs: `cli/commands/score.mjs`=`a6dfdeca519e96946a840d4cd93cde4ca1a7d61f`, `cli/shared-doc-roles.mjs`=`6809332af5791e6dd3b4d167f2e12d569c6e0f1f`, `docs-canonical/DATA-MODEL.md`=`689b15fc824043f3b22e9f82534ffbd29c7dd976`, `tests/configured-canonical-paths.test.mjs`=`961e81f84c01e8de1c8ea507b3253e96269f1191`, `tests/program-verification.test.mjs`=`b4d0b21ee869fa30ed15b394caf69f86031bc2d8`.
- `be59b729e765cd7b072008551bfcbbd1a90ae120` — Spec 104 stage 3 edited score.mjs and guard.mjs (per-document language, skip report, claim-document gaps); neither spec's behavior changed Evidence: `cli/commands/score.mjs`, `cli/shared-doc-roles.mjs`, `docs-canonical/DATA-MODEL.md`, `tests/configured-canonical-paths.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Blobs: `cli/commands/score.mjs`=`7a91d344d13a019d24fbd4558a2d38764cbdfa1e`, `cli/shared-doc-roles.mjs`=`6809332af5791e6dd3b4d167f2e12d569c6e0f1f`, `docs-canonical/DATA-MODEL.md`=`9d0bd966f7792936e42bdbd720c0b487f5bee69b`, `tests/configured-canonical-paths.test.mjs`=`961e81f84c01e8de1c8ea507b3253e96269f1191`, `tests/program-verification.test.mjs`=`b4d0b21ee869fa30ed15b394caf69f86031bc2d8`.
- `661be3c93918978efe7d826e354c31c99107f0bb` — Phase 3 DX/UX improvements reviewed; tests, fuzz, and guard green Evidence: `cli/commands/score.mjs`, `cli/shared-doc-roles.mjs`, `docs-canonical/DATA-MODEL.md`, `tests/configured-canonical-paths.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Recorded by: agent (, g). Blobs: `cli/commands/score.mjs`=`93a0dc036ce1397fb76dc7597ab2ce776fd365da`, `cli/shared-doc-roles.mjs`=`6809332af5791e6dd3b4d167f2e12d569c6e0f1f`, `docs-canonical/DATA-MODEL.md`=`9731261ef9959a3cd054cbbe3c488d2358145d4a`, `tests/configured-canonical-paths.test.mjs`=`961e81f84c01e8de1c8ea507b3253e96269f1191`, `tests/program-verification.test.mjs`=`af7daf37a97bb624bcd85d58eb0b1dfee3d49b3e`.
- `8bbb8624b40d52298ee816c60d872a5b0cfa55c4` — spec 125 respelled comments and console text in this spec's evidence files (American English); the behavior its requirements cover is unchanged and its tests pass Evidence: `cli/commands/score.mjs`, `cli/shared-doc-roles.mjs`, `docs-canonical/DATA-MODEL.md`, `tests/configured-canonical-paths.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Recorded by: agent (maintainer-agent, claude-opus-5-5). Blobs: `cli/commands/score.mjs`=`15e158e90f6afe588bf8e7f6c71ebbb4422e3403`, `cli/shared-doc-roles.mjs`=`52ae2a1626f90c030fdfa21ba9d30f7203cf7406`, `docs-canonical/DATA-MODEL.md`=`9731261ef9959a3cd054cbbe3c488d2358145d4a`, `tests/configured-canonical-paths.test.mjs`=`961e81f84c01e8de1c8ea507b3253e96269f1191`, `tests/program-verification.test.mjs`=`77fc0feec9c68f0ed559b0834ccabead7033b41b`.
- `28fe5c6b83a60efc66e8609538a68a4f38a850b2` — pre-0.55 cleanup (spec 125 FR-012 to FR-027) edited help text, spelling and messages in these specs' evidence files; behavior they verify is unchanged and the full suite passes Evidence: `cli/commands/score.mjs`, `cli/shared-doc-roles.mjs`, `docs-canonical/DATA-MODEL.md`, `tests/configured-canonical-paths.test.mjs`, `tests/program-verification.test.mjs`. Accepted deviations: none. Successor: none. Recorded by: agent (maintainer-agent, claude-opus-5-5). Blobs: `cli/commands/score.mjs`=`30514ec4cf89595f0c707f34c50c57ac70e408da`, `cli/shared-doc-roles.mjs`=`52ae2a1626f90c030fdfa21ba9d30f7203cf7406`, `docs-canonical/DATA-MODEL.md`=`b5576337d0d7b39915a9f0f069101d92803bd9a2`, `tests/configured-canonical-paths.test.mjs`=`961e81f84c01e8de1c8ea507b3253e96269f1191`, `tests/program-verification.test.mjs`=`f2902ebf3f4b4b287911472e80b62633bf5a8f85`.
<!-- docguard:implementation-outcomes:end -->
