# AI Agent Instructions — DocGuard

<!-- docguard:last-reviewed 2026-12-14 -->

> This project follows **Canonical-Driven Development (CDD)**.
> Documentation is the source of truth. Read before coding.
> Extended CLI & contract reference: [docs/contributing-agents.md](docs/contributing-agents.md).

## Workflow

1. **Read** `docs-canonical/` before suggesting changes
2. **Check** existing patterns in the codebase
3. **Run** `docguard diagnose` to see what needs fixing
4. **Confirm** your approach before writing code
5. **Implement** matching existing code style
6. **Log** any deviations in `DRIFT-LOG.md` with `// DRIFT: reason`
7. **Verify** with `docguard guard` — all checks must pass

## Project Stack & Key Files

- **Stack**: JavaScript (ES modules), Node.js 18+, one optional-load npm dependency (`@babel/parser`, exact-pinned), `node:test` built-in runner.
- **Version**: see `package.json` (single source of truth — do not hardcode).
- **Commands**: `docguard --help` (The Daily 5: `init`, `guard`, `diff`, `sync`, `score`, plus Everyday Fix, AI Navigation, and Governance tools).

| File | Purpose |
|------|---------|
| `docs-canonical/ARCHITECTURE.md` | System design & module graph |
| `docs-canonical/DATA-MODEL.md` | Config, state files & output contracts |
| `docs-canonical/SECURITY.md` | Auth, confinement & secrets |
| `docs-canonical/TEST-SPEC.md` | Test & coverage requirements |
| `docs-canonical/ENVIRONMENT.md` | Environment setup |
| `docs-canonical/REQUIREMENTS.md` | Spec-kit aligned requirements |
| `CHANGELOG.md` / `DRIFT-LOG.md` | Release history & documented deviations |
| `docs/contributing-agents.md` | Extended guard JSON, hooks & TestGuard guide |

## Consuming Guard Output

Run `docguard guard --format json` and gate on `exitCode` (`0`, `1`, `2`, `3`, `4`) and `outcome` (`pass`, `warnings`, `errors`, `not-initialized`, `unexamined`, `undecided`), not on `status` or raw counts (`schemas/docguard-guard-result.schema.json`). Triage on `disposition` (`act` = fix named defect; `escalate` = verify source first), read `evidence.status` and `parserTier`, apply deterministic fixes with `docguard fix --write`, suppress real false positives at the site with `// docguard:ignore <CODE>` or `<!-- docguard:validator <key> n/a — reason -->`, and never hand-edit docs to match regressed code.

## Non-Negotiable Engineering Rules

- **Spec-first (Constitution X)**: changes to `cli/**` follow `specs/###-slug/` (`spec -> plan -> tasks -> implement`) or declare `Spec-Exempt: <release|deps|typo|test-only> — <reason>` in the PR body (`docguard specs require --since origin/main --message-file <body>`). Run `docguard specs preflight` before drafting/planning and `docguard reconcile --since <ref> --format json` before completion.
- **Non-regression budgets & parser fuzzing**: keep guard runtime, errors, agent bytes, package weight, and dependencies within `budgets.json` (`npm run budget -- --base <base-worktree>`; PR exemptions use `Budget-Exempt: <reason>`). CI fails any single test > 100s at reference-runner speed (`TEST_CEILING_MS`, `tools/suite-runtime-budget.mjs`); suite total is reported, not gated. Run `npm run fuzz` after parser edits.
- **Task discovery & retirement**: prefer `docguard agent --task <text> --format json` for concrete implementation tasks (follow only selected current evidence, keep retrieval-only assurance). Review lifecycle candidates with `docguard retire --plan` and retire only explicit clean tracked docs after shipped outcomes live in current docs and `CHANGELOG.md`.
- **One-commit spec closure & approvers (`specs.approvers` in `.docguard.json`)**: tick the final task, run `docguard specs --write`, run `docguard specs complete --id <spec-id> --canonical-doc <path> --as agent --role <role> --model <model> --write` (agents NEVER run `specs approve` — approval is human-only), and commit once in **one commit**. If closed-spec evidence changed, run `docguard specs complete --stale --as agent --role <role> --model <model> --reason "<text>" --write` before committing so CI never sees `SPR011`. Run `docguard specs reanchor` only when guard reports `SPR008` (use `--as agent --role <role> --model <model>` for attested reanchors). Requirements with no code target use `describes()` or `recorded()` (`tests/program-verification.test.mjs`). Put doc-only tests in their own `@req`-tagged file.
- **Requirement anchor lock**: review changed links and run `docguard anchors accept --link '<key>'` or `--file <path> --bulk --reason "<checked>"` (only for files you touched). The lock uses `merge=union` in `.gitattributes` so branches merge without conflict — do NOT restore `origin/main`'s lock by hand; run `docguard anchors merge --write` to collapse duplicates/conflict markers. `CODEOWNERS` routes every lock change to a maintainer.
- **Claim probing (TestGuard)**: `testguard.claims.json` states guarantees as claims with mechanical faults. Run `npx testguard-cli@0.26.0 probe --changed origin/main` and `npx testguard-cli@0.26.0 gate --changed origin/main` (an empty `--changed` selection is not a pass — inspect listed uncovered files; use `brew` `testguard` if `~/.npmrc` `min-release-age` blocks `npx`).
- **PR-first, changelog & generated bundles**: never commit directly to `main`; update `CHANGELOG.md`; regenerate `npm run llms` (docs changes), `npm run docs:reference` (finding codes/names), and `npm run generate:precision-evidence` (benchmark changes).
- **Safe writes & Node 18 hermeticity**: use `safeWrite()` for single files and `commitFileTransaction()` for multi-file updates; never use `import.meta.dirname`; route all fixture `git` calls through `tests/helpers/git.mjs` and temp dirs through `tests/helpers/temp-dir.mjs`.
- **Automated PR policy & CI security**: follow `.jules/RULES.md` (enforced by `.github/scripts/jules-policy.mjs` and `.jules/preflight.mjs`); exact-pinned versions only on npm/PyPI (>10k weekly downloads, >30 days old); never edit `.npmrc`, `pnpm-workspace.yaml`, `.github/`, or `dependabot.yml` unasked; pin GitHub Actions to commit SHAs; CI test jobs need read-only permissions and `persist-credentials: false`; never use `pull_request_target` with PR checkouts.
- **Run `docguard guard`** before pushing — all checks must pass.
