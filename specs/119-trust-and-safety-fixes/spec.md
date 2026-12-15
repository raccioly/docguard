# Feature Specification: Phase 1 Trust, Safety, Security, CLI & Accuracy Fixes

**Feature Branch**: `fix/phase-1-trust-and-safety`

**Created**: 2026-12-14

**Status**: Active

**Spec ID**: `docguard.trust-and-safety-fixes`

**Input**: "Full code review Phase 1 fixes: eliminate destructive mechanical writes, broken CI/distribution workflows, security/confinement/MCP/evidence bugs, CLI parser and core command defects, scanner/parser false positives, and self-repo circular dependency."

**Amended**: 2026-12-15 by `docguard.audit-code-fixes` (specs/125-audit-code-fixes, FR-003). An invalid `ci --threshold` that FR-009 rejects exits 1, a usage error, in the exit code and in the JSON `exitCode` field. It exited 2 before, which for `ci` means "warnings only". The message is unchanged.

## Problem

A full-codebase audit of DocGuard v0.52.0 identified high-impact defects across six areas:
1. Unscoped mechanical writers (`applyReplaceVersion`, `applyReplaceCount`, `applyReplaceAnchor`), non-fence-aware section editing (`inspectSections`, `removeEndpoints`), broken fix-memory suppression, and incomplete transaction rollbacks (`commitFileTransaction`).
2. Broken distribution and CI surfaces (`action.yml` committing `docguard-fix-output.txt` and bypassing version pins via `npx docguard-cli`, multi-line JSON breaking `$GITHUB_OUTPUT`, `Dockerfile` lacking `.dockerignore`/`git`/`USER node`, `wrapper.py` ignoring installed version and walking to `/`).
3. Security, confinement, MCP, evidence, and sensor bugs (`loadConfig()` calling `process.exit(1)` inside MCP, HTTP MCP 413 `ERR_HTTP_HEADERS_SENT`, IPv6 loopback rejection, missing `Host`/`Content-Type`/timing-safe checks, `walkFiles()` symlink loop crash and MCP symlink escape, `globToRegex()` ReDoS/crash, `sensor-cache.mjs` rename path slicing reading `/...`, `selectMarkdownStatement` truncating trailing `{{value}}` to 1 char, `security.mjs` skipping `SECRET_PATTERNS` on config files and `.env.*`, `ratchet.mjs` symlink check).
4. CLI & core command bugs (`docguard.mjs` swallowing `-h`, unreachable `retire --evidence`, `hooks --remove` invoking `init`, broken banner padding, `guard` hiding escalated findings when `v.status === 'fail'`, kebab/camel validator mismatch in `liteValidatorsConfig`, `changedFilesSince` missing working-tree edits and `-z`, `PRAGMA_RE` rejecting `-`/`--`/`owner:`, `ci --threshold abc` passing exit 0, `fix --auto` lying on existing repos, `retire --write` failing to remove empty directories, `task-context` dropping specs and `AGENTS.md` before scoring).
5. Scanner & parser accuracy bugs (`import-graph.mjs` dead barrel index resolution, missing `.mts`/`.cts` & `.js`->`.ts` remapping, `import type` cycles; `schemas.mjs` & `js-ast.mjs` Rails/Go/JPA/Zod/Hono gaps; `py-outline.mjs` `\U` crash & f-string bugs, `python-routes.mjs` prefix scope, `py-ast.mjs` `ast.Match`; `pattern-lexer.mjs` & `anchor-tags.mjs` floor corruption; `route-lexing.mjs` Rust raw/multiline strings; `routes.mjs` silent regex fallback; `shared-source.mjs` Go raw strings & Rust lifetimes).
6. Validator accuracy & self-repo hygiene (`docs-sync` ignoring `.docguardignore` and false-positiving Next.js App Router `DSY003`; `doc-quality` passive voice `DQ001`, fence/frontmatter/image extraction, `NON_VERB_START`; `freshness` `ENOBUFS` Exit 4 & staged tracking files; `spec-registry` `SPR013` on drafts; `speckit` `SPK010` on `.git/`; `reference-existence` `https://` & fences; `docs-diff` comments & Windows paths; circular dependency `spec-registry.mjs` <-> `spec-ids.mjs`).

## User Scenarios & Testing

### User Story 1 - Safe mechanical writers, section editing, and transactions (Priority: P1)

**Independent Test**: `docguard fix --write` updates only the target package version and same-document anchors, repairs `config.collections` counts, matches ping-pong fix fingerprints, leaves fenced `docguard:section` examples untouched, and rolls back failed `commitFileTransaction` writes cleanly.

### User Story 2 - Reliable distribution and CI surfaces (Priority: P1)

**Independent Test**: `action.yml` uses the pinned `docguard` binary without duplicate mapping keys, avoids committing `docguard-fix-output.txt`, safely frames `$GITHUB_OUTPUT`, parses pretty-printed JSON scores, and reports Exit 4 as failure; `Dockerfile` pairs with `.dockerignore`, installs `git`, configures `safe.directory /workspace`, and runs as `node`; `docguard_cli/wrapper.py` pins its own package version and bounds local CLI discovery.

### User Story 3 - Hardened security, MCP, evidence, and sensor boundaries (Priority: P1)

**Independent Test**: `loadConfig(..., { throwOnError: true })` throws `ConfigError` instead of exiting MCP; HTTP MCP handles oversized bodies without `ERR_HTTP_HEADERS_SENT`, accepts `[::1]`, validates `Host`/`Content-Type` (enforcing loopback `Host` without an API key, permitting wildcard `0.0.0.0`/`::` hosts when an API key is configured, and honoring `--allowed-hosts`), and uses timing-safe auth; `walkFiles()` follows inside-repository symlinks with loop detection while skipping and recording outside/broken symlinks via `onError`; `globToRegex()` handles `[z-a]` and repeated stars safely; `sensor-cache.mjs` hashes staged renames plus symlink/large-file stats cleanly; `selectMarkdownStatement` captures full trailing `{{value}}`; `security.mjs` scans config secrets, `.env.*`, and real `.gitignore` semantics (`git check-ignore` + fallback); `ratchet.mjs` rejects dangling/outside symlinks; `safeWrite` (through `resolveWriteTarget`) writes through symlinks whose real target stays inside the project root and refuses dangling or outside symlinks with `WritePathError`.

### User Story 4 - Predictable CLI flags, guard reporting, and task context (Priority: P1)

**Independent Test**: `docguard <cmd> -h` prints help without executing; `retire --evidence` collects paths; `hooks --remove` skips `init`; banner border aligns; `guard` prints escalated errors even alongside intrinsic errors, keeps `observations` stack balanced, normalizes `liteValidatorsConfig`, handles `PRAGMA_RE` `-`/`--`/`owner:`, validates `ci --threshold`, fixes `fix --auto` and `retire --write` empty dirs, and `task-context` scores all eligible specs and `AGENTS.md` before slicing.

### User Story 5 - Accurate scanners and parsers across languages (Priority: P1)

**Independent Test**: `import-graph.mjs` resolves directory `index.*` barrels, `.js`->`.ts` ESM specifiers, and excludes `import type` from cycles; `schemas.mjs` & `js-ast.mjs` extract Rails `db/schema.rb`, Go `interface{}`, JPA `extends`/Kotlin, chained Zod `.strict()`/`z.coerce.*`, and `new Hono()`; Python scanners guard `\U` code points, quote-aware f-strings, mounting-file prefixes, and `ast.Match`; `anchor-tags.mjs` never stores corrupted `pattern-lexer` floor hashes; Rust raw/multiline strings and Go/Rust env scans parse accurately; Express/Fastify/Next.js report parser tiers.

### User Story 6 - Accurate validators and clean self-governance (Priority: P1)

**Independent Test**: `docs-sync` honors `.docguardignore` and avoids `DSY003` on Next.js App Router routes; `doc-quality` avoids technical noun/adjective passive-voice false positives; `freshness` handles `ENOBUFS` and staged `CHANGELOG.md`; `spec-registry` limits `SPR013` to approved/completed specs; `speckit` ignores `.git/` paths in `SPK010`; `reference-existence` ignores `https://` and fences; `docs-diff` strips HTML comments; `spec-ids.mjs` <-> `spec-registry.mjs` cycle is resolved.

## Requirements

### Functional Requirements

- **FR-001**: Scope `applyReplaceVersion`, `applyReplaceCount`, `applyReplaceAnchor`, and `applyMechanicalFixes` in `cli/writers/mechanical.mjs` and `cli/validators/metadata-sync.mjs` so unrelated versions, external links, and collection counts are handled safely and fix history matches fingerprints deterministically.
- **FR-002**: Make `inspectSections` in `cli/writers/sections.mjs` and `hasGeneratedMarker`/`removeEndpoints` in `cli/writers/api-reference.mjs` fence-aware, and ensure `commitFileTransaction` in `cli/writers/file-transaction.mjs` normalizes paths, refuses symlinks, rolls back mid-write failures, and surfaces rollback errors.
- **FR-003**: Fix `action.yml` to invoke pinned `docguard`, eliminate duplicate `CHANGED_FILES` YAML keys, write logs outside the tree, stage only changed fix files, safely frame `$GITHUB_OUTPUT`, parse JSON scores via Node, and map `exitCode` 4 to failure.
- **FR-004**: Add `.dockerignore`, install `git`, configure `git config --system --add safe.directory /workspace`, and run as `USER node` in `Dockerfile`; pin package version, bound parent walks, and handle `OSError` in `docguard_cli/wrapper.py`.
- **FR-005**: Support `{ throwOnError: true }` (`ConfigError`) in `cli/config.mjs` with prototype-pollution and object guards in `deepMerge`; harden `cli/commands/mcp.mjs` and `cli/scanners/doc-references.mjs` against `process.exit(1)`, `ERR_HTTP_HEADERS_SENT`, `[::1]` rejection, DNS rebinding on loopback binds (while accepting `Host` headers on wildcard `0.0.0.0`/`::` binds when an API key is set and honoring `--allowed-hosts` / `DOCGUARD_ALLOWED_HOSTS`), missing `Content-Type`/timing-safe auth, protocol edge cases, `docguard_diagnose` exit-4 blind spots, filtered `docguard_anchors` summaries, and UTF-8 pagination stalls.
- **FR-006**: Update `walkFiles()`, `globToRegex()`, and `countGlobFiles()` in `cli/shared-ignore.mjs` so `walkFiles()` processes real directories before symlinks, skips redundant inside-root directory symlinks whose real target will be walked via its canonical path (always reporting real directory paths rather than symlink aliases), follows inside-root file symlinks and non-redundant directory symlinks with visited-directory loop detection, treats dangling/broken symlinks as coverage gaps (`onError` + `complete = false`, never silently ignored), skips and records outside symlinks (`ESYMLINK_ESCAPE` + `complete = false`), and caches ReDoS-safe 3+-star matchers; fix `treeKey()` rename token parsing and symlink/`>10 MiB` metadata keys in `cli/sensor-cache.mjs`, atomic writes in `cli/commands/sensor.mjs`, and dangling/escaping symlink confinement shared between `cli/commands/ratchet.mjs` (`insideProject` on both explicit `--ratchet` and default paths) and `cli/writers/generate-io.mjs` (`resolveWriteTarget`, which writes through symlinks whose real target stays inside the project root and fails cleanly without stack traces on dangling or outside symlinks); document `ratchet` in CLI help and `README.md`.
- **FR-007**: Fix `selectMarkdownStatement` in `cli/evidence/markdown.mjs` for trailing and leading `{{value}}` placeholders; fix `cli/validators/security.mjs` so config files still run `SECRET_PATTERNS`, `.env.*` files are scanned, and `SEC010` `.gitignore` checks run `git check-ignore -q` (without `--no-index` so a tracked `.env` warns, with pattern fallback for `.env`, `/.env`, `**/.env`, `*.env`, `.env*`, `backend/.env` when git is unavailable or outside a repo, while rejecting comments, negations, `.env.local`, and `.env.*`).
- **FR-008**: Fix `cli/docguard.mjs` banner alignment, `-h` parsing order, `retire --evidence`, and `hooks --remove`; fix `cli/commands/guard.mjs`, `cli/findings.mjs`, and `cli/shared-git.mjs` for escalated error display, `observations` `try/finally`, `liteValidatorsConfig` normalization, `-z` git paths and working-tree changes, `PRAGMA_RE`, and baseline/observation-gap totals.
- **FR-009**: Fix `cli/commands/ci.mjs` invalid `--threshold` validation and `--ratchet --format json` `exitCode`, `cli/commands/fix.mjs` `--auto` skeleton args, `cli/commands/retire.mjs` `rmdirSync` and non-`.md` backreferences, and `cli/scanners/task-context.mjs` scoring before truncation with word-boundary and root-file matching.
- **FR-010**: Fix `cli/scanners/import-graph.mjs` barrel `index.*` resolution, `.mts`/`.cts` and `.js`->`.ts` ESM remapping, `import type` cycle exclusion, and `readScannable` usage; fix `cli/scanners/schemas.mjs` and `cli/scanners/js-ast.mjs` for Rails `db/schema.rb`, Go `interface{}`, JPA `extends`/Kotlin, chained Zod / `z.coerce.*`, and `new Hono()`.
- **FR-011**: Fix `cli/scanners/py-outline.mjs` `\U` bounds and quote-aware f-strings, `cli/scanners/python-routes.mjs` mounting-module prefix scope, `cli/scanners/py-ast.mjs` `ast.Match`, `cli/scanners/pattern-lexer.mjs` (`cli/scanners/lexer/`) JS regex after `)` and PHP 7.3+ heredoc closers (`(?![A-Za-z0-9_\x80-\xff])`), `cli/scanners/anchor-tags.mjs` error-checked floor fingerprints, `cli/scanners/route-lexing.mjs` Rust raw/multiline strings, `cli/scanners/routes.mjs` `tierItems`, and `cli/shared-source.mjs` Go raw backticks and Rust lifetimes.
- **FR-012**: Break the `spec-registry.mjs` <-> `spec-ids.mjs` cycle; fix `cli/validators/docs-sync.mjs` ignore filtering and Next.js `DSY003`, `cli/validators/doc-quality.mjs` `DQ001`/fences/frontmatter/images/`NON_VERB_START`, `cli/validators/freshness.mjs` paginated `getCodeHistory` (`ENOBUFS` prevention) and staged logs, `cli/validators/spec-registry.mjs` `SPR013`, `cli/scanners/speckit.mjs` `SPK010` `.git/` filter, `cli/validators/reference-existence.mjs` `https://` and fences, and `cli/validators/docs-diff.mjs` comments and Windows separators; update `CHANGELOG.md` (including strict `--threshold` integer validation) and canonical docs.

## Success Criteria

- **SC-001**: `tests/trust-and-safety-fixes.test.mjs`, `tests/action-yml.test.mjs`, `tests/mcp-http.test.mjs`, and `tests/ratchet-gate.test.mjs` cover `FR-001` through `FR-012` with positive and negative assertions and pass under `node --test`.
- **SC-002**: Full `npm test` and `npm run fuzz` pass with zero regressions (verified by CI / full-suite execution, not unit `@req` tags).
- **SC-003**: When this spec was completed, `node cli/docguard.mjs guard` passed with zero errors, zero `ANC*` findings, zero `SPR*` findings, zero `ARC002` circular dependencies, and zero `SSY002` command drift on `ratchet` (verified by full-repo guard / CI at that time). This is a point-in-time check. A later change to evidence files can raise `SPR*` review findings, such as `SPR011`.
- **SC-004**: `specs/119-trust-and-safety-fixes` passes `Spec-Kit` validation with zero `SPK*` warnings (verified by full-repo guard / CI).
