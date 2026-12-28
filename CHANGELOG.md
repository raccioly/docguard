# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.56.0] - 2026-12-28

### Added

- **Code-Comment Integrity (`codeComments`, spec 127, `docguard.code-comment-integrity`)**: added the default-on `codeComments` validator (`cli/validators/code-comments.mjs`, `cli/scanners/code-comments.mjs`, `VALIDATOR_REGISTRY`) with deterministic AST checks for doc-comment parameter drift (`CMT001`, JS/TS + Python, supporting destructured `opts` patterns), AST-verified commented-out code blocks (`CMT002`), and diff-scoped stale leading comments (`CMT003`), plus opt-in `codeComments.mode: "pointers-only"` (`CMT004`), `docguard init --pointers-only`, a default minimal-verifiable-comments rule in generated `AGENTS.md`, synthetic benchmark pairs for `CMT001` and `CMT002`, and the standalone comment-ablation benchmark harness (`benchmarks/agent-context/comment-ablation.mjs`).

### Changed

- **`guard --changed-only` checks the commit you are making (spec 128, `docguard.pending-change-and-backup-fixes`, issue 769).** Exit codes: a hook or job that runs `--changed-only --fail-on-warning` can now exit 1 on DSP001, and one without `--warnings-exit-zero` can exit 2.
  - Diff-Suspicion (DSP001) joins the `--changed-only` validators. Before, it ran there only when its severity was `high`.
  - Without `--since`, when a tracked file differs from `HEAD`, the compared range is `HEAD` to the working tree. Before, DSP001 read the previous commit (`HEAD~1..HEAD`), so a removal was reported one commit late. A clean tree, `--since <ref>` and the full guard compare the same range as before. In CI, pass `--since`.
  - Outside `strict`, `validators.<key>: false` now turns a validator off under `--changed-only` too, as it does in a full guard.

### Fixed

- **Backups no longer pile up beside a document (spec 128, issue 769).** After the first `.bak`, DocGuard writes a timestamped copy only when the write would replace content that neither `HEAD` nor another timestamped copy holds. A write that only refreshes DocGuard-owned sections adds no copy. DocGuard never deletes a backup, so remove copies from earlier versions by hand.
- **`generate --from-speckit --force` keeps your original `REQUIREMENTS.md` backup (spec 128).** The second run used to replace it.
- **DSP001 ignores the words of a removed comment (spec 128, issue 769)** in JavaScript, TypeScript and Python, also when the same file has a real code change. Strings and Python docstrings still count. This only removes findings.

### Commits

- maint: 2026-12-25 — pending changes in --changed-only, DSP001 comment words, backup growth (#770)
- chore(specs): refresh the spec 104 completion after PR 767 (#768)
- test(languages): the English identity golden survives the release cut (#767)
- feat(validators): code-comment integrity, pointers-only mode, comment-ablation harness & CI tool updates (spec 127) (#766)

## [0.55.0] - 2026-12-16

### Upgrading from 0.54

These changes can affect a pipeline. Some runs exit differently, and some print different text.

- Exit codes: an unknown option, a `--format` value that the command does not support, or a `--dir` that does not exist now exits 1 with a message (JSON with `--format json`), before the command runs. Before, DocGuard ignored them. A mistyped `--fail-on-warnng` dropped the gate in silence. Ratchet refusals still exit 2.
- Exit codes: `guard` and `ci` now print `⛔ BLOCKED` when a check that applies examined nothing. Before, the text said PASS or "commit with confidence" beside exit 4. The exit codes do not change: `guard` exits 4 and `ci` exits 1.
- Exit codes: `docguard ci --threshold` with a value that is not a whole number (`80%`, `85.5`) now exits 1. The 0.54.0 notes said 2. The JSON `exitCode` says 1 too.
- Exit codes: the GitLab component now passes a `ci` run that has only warnings, as `guard` does. Exit 2 becomes 0 unless `fail_on_warning` is true.
- Exit codes: the pre-commit framework hooks now run `guard --warnings-exit-zero`. Warnings (exit 2) no longer block a commit or a push. Errors still block.
- Exit codes: `action.yml` now prints an error when `guard` exits 3 (no `.docguard.json`). The exit code does not change.
- Exit codes: the GitHub Action runs `command: audit` as `guard`, and runs `command: ci` as `docguard ci`. For `ci`, `score-threshold` sets `--threshold` and `fail-on-warning` sets `--fail-on-warning`. Exit 1 fails the step, and exit 2 (warnings only) passes with a warning.
- Exit codes: `ci --warnings-exit-zero` is new, so a hook can run `ci` and let warnings (exit 2) pass. The hook-manager lines that DocGuard prints now include the flag.

### Added

- **Macros the C and C++ reader ignores (spec 124, `docguard.ignore-macros`, refs issue 740).** Exit codes: nothing changes unless you set the new key. With the key, a C or C++ file that uses a listed macro can parse where it did not before. REF003 can then report names that file lacks, and it stops reporting the file as `partial` (only partly read). Anchor fingerprints of code that uses a listed name can change.
  - The key `anchors.treeSitter.ignoreMacros` lists macro names, such as an SDK's `AAX_CALLBACK` and `AAX_OVERRIDE`.
  - Before the opt-in tree-sitter tier parses C or C++ source, DocGuard replaces each listed name with spaces. A file such as `static Gain* AAX_CALLBACK Create();` then parses. Before, it was read as plain words.
  - Only whole identifiers change. Comments, strings and preprocessor lines are kept, and every line and column stays the same. Other languages are never changed.
  - Anchors, REF003 and the `native-initializer` evidence adapter (it reads C and C++ initializers) all read the same text.
  - An invalid value is a configuration error, like every other one: it stops every command with exit code 1. A value is invalid when it is not a list, when a name is not a C identifier, or when it has more than 1,000 names.

- **New options and help pages.** `docguard generate --doc <name>` generates one document only. An unknown name exits 1 and lists the names. `docguard init --with agents --sync` and `--check` replace `docguard agents --sync` and `--check`: they sync or check the agent files without any scaffolding. The old forms still run and print a notice. `diagnose`, `explain`, `report`, `watch`, `demo` and `hooks` have their own `--help` pages, and each alias (`audit`, `setup`, `agents`, `hooks`, `badge`, `llms`, `publish`, `impact`) prints a note and the page of its target.

### Fixed

- **Pre-0.55 code cleanup (spec 125, FR-012 to FR-027, #763).**
  - `docguard hooks` and `init --with hooks` in a project that is set up install only the hook. They no longer scaffold again.
  - `diagnose` names the document in its `fix --doc` commands. `demo` grades on the same scale as `score`.
  - Every schema `$id`, and every `$schema` in `configs/*.json`, is a `https://raccioly.github.io/docguard/schemas/…` URL.
  - A message, help text or template line that names a legacy state file now also names its `.docguard/` location.
  - Under strict, "Not honored" lists only the `validators: false` entries that the project or its profile wrote.
  - PSR002 reads "If `a` (or `b`) exists" as one condition. It no longer reports it as two. This removes findings.
  - `llms.txt` and `llms-full.txt` describe each document with its curated line, else its first plain sentence, else nothing. No description repeats the file name.
  - The `init --baseline` line says that a baselined finding no longer fails guard, while a check that examined nothing still exits 4.
  - American spelling extends to "capitalized", "colored" and "license". The `.pre-commit-hooks.yaml` comments and the extension command files match the code.
- **Code fixes from the 0.54 audit (spec 125, `docguard.audit-code-fixes`).** The exit code changes are in "Upgrading from 0.54". Nothing else changes an exit code.
  - After `upgrade --consolidate-state` and a commit, `anchors` no longer reports ANC010 or ignores its cache. The nine state files and `.docguard/.gitignore` are exempt. Any other tracked file under `.docguard/` still makes the cache untrusted.
  - The configuration schema accepts all six profiles that `init --profile` writes (`cli`, `library` and `enterprise-ai` were rejected).
  - The Spec Kit extension scripts read guard's JSON. `docguard-check-docs.sh --verbose` accepts every guard exit code 0 to 4. `docguard-suggest-fix.sh` reads `guard --format json` instead of the text output.
  - `action.yml` says that `score` and `grade` are set only for `command: score`, and `result` only with `format: json` too.
  - The AGENTS.md that `init` writes runs `docguard <command>` or `npx docguard-cli <command>`. `npx docguard` named a package that does not exist.
  - Shipped command and skill files match the code: grade thresholds (A from 80), `init` profiles and flags, `guard` flags and exit codes, `score --alcoa`, `specs complete`, `fix --doc`. `init --help` and `guard --help` list `enterprise-ai`, `--yes` and `--fail-on-warning`.
  - Every `$schema` URL DocGuard writes (`https://raccioly.github.io/docguard/schemas/…`) resolves. The schemas are published under `docs/schemas/`.
  - American spelling in shipped messages, skills and comments. Finding messages keep their text, so committed baselines still match.
- **`specs reanchor` works for a spec that an agent completed (#758).** Before, it rolled back with "re-anchored registry does not match the resulting repository". It now keeps the agent approver's keys in the order the registry projection writes them.
- **The ANC010 advice no longer says `git rm --cached -r .docguard` (#759).** That command would untrack the committed state files that `upgrade --consolidate-state` moves into `.docguard/`. The finding help, `docguard explain ANC010` and the validator's suggestion now say to untrack only a tracked file that is not a state file or `.docguard/.gitignore`. The finding message is unchanged, so committed baselines still match.
- **The MCPB manifest says 37 validators.** Its long description said 27.

### Documentation

- **Public text audit after 0.54.0 (spec 126, #755 and #757).** The pages, the README translations and `docs-canonical/` now agree with the CLI. This covers exit codes, the six profiles, the pre-commit hooks, the `docs/schemas/` files and the counts of commands, validators and tools.
- **One tagline.** The README, its translations, the Pages site and the FAQ call DocGuard "the enforcement tool for Canonical-Driven Development (CDD)". It matches `package.json` and `pyproject.toml`.
- **Two flags are now documented.** `sync --tests` reconciles the TEST-SPEC Source-to-Test Map. `retire --superseded-by` names the document that replaces retired material.
- **`agents --sync` and `agents --check` point to `init --with agents --sync` and `--check`.** The Deprecated forms table, the README and its translations say so.
- **One page for the action inputs.** `docs/guides/ci.md` lists `command: ci`, `score-threshold` and `fail-on-warning` for it.
- **Hook lines for husky, lefthook and similar managers use `--warnings-exit-zero`, for `guard` and for `ci`.** `STANDARD.md` no longer shows a separate `docguard audit` scan: `audit` is a permanent alias of `guard`. Its config example uses the schema URL and the config version that `init` writes.
- **The text-quality note is exact.** DocGuard skips passive voice and Flesch readability for every language but English. For Portuguese and Spanish it measures negation, conditions, compound sentences and ambiguous pronouns.

### Maintenance

- TestGuard is pinned to 0.27.0 (#754).
- Forty stale TestGuard claim anchors point at the current code (#760).

### Commits

- chore(specs): approve specs 123 to 126 as implemented (#764)
- docs: pre-0.55.0 cleanup of the public text (#762)
- fix: pre-0.55 code cleanup (spec 125 FR-012 to FR-027) (#763)
- test(llms): the bundle check survives the release cut (#761)
- fix(anchors): ANC010 advice keeps committed .docguard/ state files (#759)
- chore(claims): repoint 40 stale TestGuard fault anchors; excuse one removed by spec 102 (#760)
- docs: follow the spec 125 code fixes (ANC010 row, pre-commit hooks, profiles, schemas) (#757)
- fix(specs): re-anchor the records PR 756 stranded; reanchor keeps an agent approver's key order (#758)
- fix: code fixes from the 0.54 audit (spec 125) (#756)
- docs: public text audit after 0.54.0 (spec 126) (#755)
- docs: pin TestGuard 0.27.0 (#754)
- feat: anchors.treeSitter.ignoreMacros, C and C++ macro names the tree-sitter tier ignores (spec 124) (#753)

## [0.54.0] - 2026-12-15

### Upgrading from 0.53

**Exit codes.** Two changes, and one new option.

- `docguard ci --threshold` with a value that is not a whole number (`80%`, `85.5`, `notanumber`) now stops with exit 2 and an error. Before, `80%` was read as 80 and `85.5` as 85.
- `docguard guard --warnings-exit-zero` (or `"enforcement": { "mode": "strict", "warningsExitZero": true }` in `.docguard.json`) makes a run that only has warnings exit 0 instead of 2. It is off unless you set it.
- `docguard guard --fail-on-warning` makes a run that has warnings exit 1. It is off unless you set it.
- Nothing else changes exit codes by default, except the findings below.

**Findings that can change.** A run that passed on 0.53 can report one of these on 0.54.

- SEC010 asks git whether `.env` is ignored. A `.env` that git tracks now warns, even when `.gitignore` lists it.
- Secret patterns now run on config files and on `.env.*` files.
- `docguard guard --changed-only` includes edits that are not committed yet.
- DocGuard follows symlinks that stay inside the repository. A symlink that points nowhere is reported as not read.
- SPR013 checks the approver of a spec only when that spec is approved.
- DSY003 understands Next.js App Router routes, so a documented route is no longer reported.
- `guard --changed-only` also runs a validator that you set to `severity: high`. It does the same for a validator that owns a code you set to `high` in `findingSeverity`. The quick set may leave such a validator out.

**New behavior.**

- The HTTP server of `docguard mcp` answers 403 to a request whose `Host` header is not allowed. On a loopback bind only loopback names are allowed. On another bind only that address is allowed. Behind a proxy, set `--allowed-hosts <csv>` or `DOCGUARD_ALLOWED_HOSTS`.
- The npm package no longer includes `docs/` or `CHANGELOG.md`. The release age check reads `releaseDate` in `package.json`.
- `docguard score` no longer prints the full ALCOA+ table. Use `docguard score --alcoa`. The `enterprise` profile still prints it, and JSON output is unchanged.
- `docguard init --baseline` does not write a baseline when a check could not read part of the project (a coverage gap). It says so and tells you how to write it later.
- The Docker image runs as the non-root user `node`.

**Opt in features.** `--warnings-exit-zero`, `score --alcoa`, `init --yes` and `init --baseline`, and `upgrade --consolidate-state` do nothing until you use them.

### Added

- **Day 1 setup (spec 121, `docguard.dx-onboarding-and-ux`).**
  - `docguard init --yes` (`-y`) skips the questions.
  - `docguard init --write` writes the canonical docs it found, plus a starter `CHANGELOG.md` and `DRIFT-LOG.md`.
  - `docguard init --baseline` records today's findings so only a new finding fails.
- **A shorter `score` (spec 121).** `docguard score` prints one ALCOA+ line. `docguard score --alcoa` prints the full table, and the JSON, report and MCP output keep all `alcoa` fields.
- **A grouped `--help` (spec 121).** `docguard --help` groups the commands as Everyday core, Everyday fix and AI tools, AI navigation and diagnostics, and Enterprise governance. `docguard <command> --help` prints that command's own page.
- **One `.docguard/` home for state files (spec 121).** DocGuard reads `.docguard/<name>` first and falls back to the old root name for all nine state files. `docguard upgrade --consolidate-state` shows the move, and `--write` does it. New projects still write the root names until you run it.
- **Warning exit options (spec 121).** `docguard guard` accepts `--warnings-exit-zero` and `--fail-on-warning`. The same choice can live in `enforcement.warningsExitZero`.
- **Two MCP search tools (spec 122, `docguard.benchmarks-and-mcp-retrieval`).** `docguard_search_docs` finds ranked sections in canonical docs, specs and instruction files. `docguard_requirement` returns a requirement with its spec status, `@implements` anchors and `@req` tests. Both stay inside the project root and skip files that git ignores.
- **Ten more measured validators (spec 122).** The precision corpus grows from 41 to 61 cases and now measures 16 validators (95% Wilson lower bound for precision: 0.889741). The agent benchmark has a frozen version 4 protocol that adds the MCP tools as a condition.

### Fixed

- **Native trial fixes (spec 123, `docguard.native-trial-fixes`, issue 740).**
  - REF003 now checks a one word member of a type your project declares, such as `Prepared::Rewind()`.
  - ENV003 and `docguard diff` skip operating system variables (`PATH`, `HOME`, `TMPDIR`) in code, as they already did in docs. `NODE_ENV` and other app variables are still reported.
- **Safer writes (spec 119, `docguard.trust-and-safety-fixes`).**
  - `fix` changes only the version, count or link it was asked to change, and no longer touches other tools, prereleases or outside URLs.
  - A write that fails part way is rolled back, and a failed rollback is reported.
  - A write goes through a symlink only when the real target stays inside the project. A symlink that points nowhere or outside is refused.
  - Fenced code blocks (backticks or tildes) are left alone by the section and API reference writers.
- **Security fixes (spec 119).**
  - The GitHub Action runs the pinned `docguard` binary, writes its logs outside your tree, and fails the job on exit 4.
  - The MCP server no longer exits on a bad request, rejects DNS rebinding on loopback binds, and compares the API key in constant time.
  - `ratchet` reads only files inside the project.
  - The security validator reads `.env.*` files and runs the secret patterns on config files.
- **Command fixes (spec 119).**
  - `docguard <command> --help` and `-h` reach the right page.
  - `retire --evidence` reads its value correctly.
  - `guard --changed-only` includes working tree changes.
  - `task-context` ranks sections before it cuts the list.
- **Validator accuracy (spec 119).**
  - Code readers now handle multi line Zod schemas, Go, Java, Kotlin and Rails schemas, Python f-strings and `match`, PHP heredocs, and Rust raw strings. They also find TypeScript import cycles through `import type`.
  - DQ001, DQ010 and the reference checks ignore fenced code, front matter and `https://` links.
  - SPK010 skips `.git/`.
  - The freshness check reads long git histories without failing.

### Changed

- **Faster guard (spec 120, `docguard.fast-core-and-architecture`).** A run reads each file, git fact and parsed tree once and shares them between validators. On this repository `guard` went from 10.3 s to 7.1 s.
- **One validator list (spec 120).** Validator names, defaults and the `--changed-only` set live in `cli/validator-registry.mjs`. Each command loads only when you call it.
- **A smaller package (spec 120).** The package went from 1.84 MB to 1.46 MB because it no longer includes `docs/` and `CHANGELOG.md`. Doc links in the README now point to GitHub.

### Maintenance

- The repository `AGENTS.md` is under 8 KB. The longer command and TestGuard notes moved to `docs/contributing-agents.md`.
- The pattern lexer is split into `cli/scanners/lexer/` modules. Behavior is the same.

### Budgets

The agent task and `docguard_task_context` replies grew for two reasons. First, they now score all specs and `AGENTS.md`. Before, they dropped specs after the first 32 files (spec 119, FR-009). Second, they gain a `pointers` section (spec 122). The tool list grew because of the two new tools.

A `Budget-Exempt:` line means that the size limit for one reply was raised on purpose. The release tool reads these lines, so the format is fixed. Each line names the reply and gives the reason.

Budget-Exempt: bytes:mcp:tools/list — +1.8 KB (+18.5%) is two new MCP tools, `docguard_search_docs` and `docguard_requirement` (spec 122); their names, descriptions and input schemas are part of the list.
Budget-Exempt: bytes:agent-task:as-built — +2.8 KB (+13%) measured on this repository: the task payload gains a `pointers` section (8 implementation files tagged for the task's requirements; empty at v0.53.0) and 1.3 KB more `excerpts` (spec 122).
Budget-Exempt: bytes:agent-task:spec-lifecycle — +4.7 KB (+21.6%) measured on this repository: `pointers` grows from empty to 8 implementation files (2.5 KB) and `excerpts` by 1.4 KB (spec 122).
Budget-Exempt: bytes:mcp:docguard_task_context — +5.2 KB (+22%) measured on this repository: the same `pointers` and `excerpts` growth as the spec-lifecycle agent task, run with the same task text (spec 122).

### Commits

- feat: four phase overhaul, specs 119 to 122 (#746)
- test, benchmarks: fix the two CI failures on main after specs 119-122 (#747)
- maint: 2026-12-14 — REF003 one-word members, OS env vars in ENV003 (issue 740 trial) (#748)
- docs(spec-119): describe the write-through symlink behavior of safeWrite (#749)

## [0.53.0] - 2026-12-14

### Added

- **Declarations from C and C++ (spec 118, `docguard.native-declarations`).** Issue 740, items 1 and 2. Works only when the opt-in tree-sitter tier is configured with the `c` or `cpp` grammar (`anchors.treeSitter.artifacts`); without it nothing changes.
  - **REF003** (warn, `escalate`): a canonical document names a call (`applyLimiter()`), a C++ qualified name (`Type::name`) or a `k` constant (`kGain`) that no C or C++ file declares or uses and that no other code file mentions. Parse trees ignore comments, so a name left only in a comment does not count. A qualified name in a namespace the project does not declare (`std::`, `juce::`) is external and not checked. A C or C++ file that does not parse counts as plain words, and the check says how many. Measured on a labeled corpus of 35 findings: precision 0.914 (32 true, 3 false: external names the code never touches), Wilson 95% lower bound 0.776. REF003 is not in the gating benchmark and stays a warning.
  - **`native-initializer`** evidence adapter: `.docguard-evidence.json` can point at a C or C++ constant's initializer, and a field of a braced initializer, so "default 3 dB" is contradicted by `{ "gain_db", -24.0f, 24.0f, 0.0f }`. Combines with `equals`. Without the tier, the declaration is inconclusive, never verified.
  - Guard's `unanalyzed` list drops C and C++ from `declarations` when the tier reads them, and otherwise names the setting that turns the reader on (`enable`).

Exit codes: unchanged without the tier. With the tier on, REF003 is a warning, so a project with no other warning exits 2 where it exited 0.

### Fixed

- **Field report fixes, issues 740 and 741 (spec 117, `docguard.field-report-740-741`).**
  - **PSR002** no longer reports paths that exist. A backup copy keeps its suffix (`x.py.bak` was read as `x.py`). "A/B" shorthand such as `DESIGN.md/dry_run.py` is not read as one path. A sub-folder path such as `Resources/bridge.py` resolves when a tracked file ends with it. A path that matches nothing is still reported.
  - **SEC001 to SEC004**: a value that says demo, sample or test, in a file or folder named demo, seed, fixture, example or sample (`'demo-studio'` in `demo/seed.mjs`), is a low-confidence warning with `context: demo`, not a failure. Either signal alone still fails, so a real credential in a seed script, or a demo password in product code, is still an error.
  - **MET003** and the other count checks treat a section under a dated heading (`## Handoff (2026-12-01)`), or a Handoff, History or Session log heading, and its subsections, as history. The next heading at the same level is checked again.
  - **Objective-C and Objective-C++**: `@implements` and `@req` tags in `.m` and `.mm` files are read (C and C++ lexers). A tag in a code language the anchor scanner cannot read is new **ANC012** (warn), never skipped silently. The symbol-existence search now covers every code extension in the language registry (it missed `.hpp`, `.hh`, `.cc`, `.cxx`, `.m` and `.mm`). The env scan reads `getenv` in C, C++, Objective-C and Objective-C++, and `ProcessInfo.processInfo.environment` in Swift.
  - **Guard names what it did not verify.** `unanalyzed` gains the capability `declarations` for every code language DocGuard reads no declarations from, such as C, C++, Objective-C++ and Swift. The text output says that documented symbols and values in them are not verified.

Exit codes: a project whose only failure was a demo value in a demo place no longer exits 1. No other change.

### Changed

- **A possible secret in product code fails by default (spec 116, `docguard.product-secrets-fail`).** Under the default strict enforcement, SEC001 to SEC006 in product code is now an error even when `security` is not turned on (`enforcement.source: strict-product-secret`). Before, it was a warning unless the project turned `security` on. A secret in a test path stays a warning, a project that turned `security` on keeps its intrinsic errors, and `findingSeverity` still sets one code's level exactly. The explicit opt-out is `"enforcement": { "mode": "strict", "productSecrets": "warn" }`; every run then reports the count (`strict.demotedProductSecrets`) and how to make them fail again. Four false-positive shapes found by the A/B are fixed first: SEC005 and SEC006 now carry `context` (a test file no longer counts as product), `name-test.js` and `name_test.mjs` are test files, a provider key whose body is one repeated character is a placeholder, and a password keyword inside a string literal (message text) is a low-confidence warning.

Exit codes: changed. A strict project with a possible secret in product code, and `security` not turned on, now exits 1 where it exited 2 or 0. Set `"productSecrets": "warn"` to keep the old behavior.

### Removed

- **The Jules triage workflow** (`.github/workflows/jules-triage.yml`) and its API glue (`.github/scripts/jules-triage.mjs`). Actions policy blocks `pull_request_target`, so it failed at startup on every pull request, and the Jules routines it served were retired on 2026-10-11. The policy in `.github/scripts/jules-policy.mjs` stays, run by `.jules/preflight.mjs` and `auto-merge.yml`. Repository maintenance only; the published package is unchanged.

### Commits

- feat: C and C++ declarations through the tree-sitter tier (spec 118, #740) (#743)
- fix: field report fixes for issues 740 and 741 (spec 117) (#742)
- feat: product secrets fail by default, agents record completion here, Jules triage removed (#739)

## [0.52.0] - 2026-12-07

### Added

- **The ratchet gate (spec 115, `docguard.ratchet-gate`, issue 731).** New `docguard ci --ratchet [file]` and `docguard ratchet --update`: the score, the blocking findings and each validator's failures (total minus passed) may not get worse than the committed ratchet file (`.docguard-ratchet.json`), with no second analysis. With `--ratchet` the exit code is 0 (nothing worse), 1 (worse) or 2 (cannot compare). `--base <ref>` reads the ratchet file as committed at a ref, so a push compares with the commit before it, and a lowered ratchet file fails. Validators that depend on the clock (freshness, generated-staleness, suppressions) or on the last commit (diff-suspicion) carry `volatile` in the `ci` JSON and are reported, not gated, unless `ratchet.gate` lists them. `.docguard-ratchet-exceptions.json` holds reasoned exceptions, printed on every run. A ratchet from another DocGuard version needs `ratchet --update`. A validator the ratchet records that no longer runs is worse unless an exception names it. In CI, pass `--base <target branch ref>`: the bare form compares with the checkout's own ratchet file and prints that it is not protected. `--ratchet` with `--threshold`, `--fail-on-warning` or `--fail-on-inconclusive` is refused (exit 2); `--base` may not start with `-`, and ratchet files stay inside the project. The glossary now names the two files: the finding baseline (`.docguard.baseline.json`) and the ratchet file; spec 110's text and the `init --with ci` workflow comment say "warning gate" for the first, so "ratchet" means only the second.

Exit codes: unchanged without `--ratchet`. With it, 0, 1 or 2 as above.

- **Required references and the trace row (spec 114, `docguard.required-references`, issue 730).** New config key `specFirst.references`: reference kinds a governed change must cite as well as its spec, each a regular expression with its own exemption line (`Work-Item-Exempt: <reason>`). A missing kind makes `specs require` uncovered (exit 1) and is listed in `missingReferences`. An optional `existsCommand`, supplied by the pipeline, runs once per cited id without a shell, with the id as its last argument; exit 0 means it exists, a program that cannot start or times out makes the result inconclusive (exit 2). DocGuard makes no network call. A pattern with a back-reference, a quantifier inside a quantified group, or over 200 characters is refused before it runs; guard reports it as new **SPR015** (warn). `specs require --format json` carries `trace` (Spec IDs, requirement IDs, work items, and the tests that carry `@req` for them), described by the new `schemas/docguard-spec-first-result.schema.json`.

Exit codes: unchanged. Without `specFirst.references`, `specs require` decides exactly as before; its JSON gains `referenceChecks`, `missingReferences`, `unresolvedReferences` and `trace`.

- **Spec IDs from the folder (spec 113, `docguard.spec-ids-from-path`, issue 729).** New config key `specRegistry.idFrom: "path"`, with an optional `specRegistry.idPrefix`: a spec without a `**Spec ID**` line gets `<idPrefix><folder>`, and with `specKit.specRoots` each folder a `*` matched is a segment (`synth.billing.001-export`). A declared ID always wins. The registry records a derived ID with `idSource: "path"` and keeps it while the spec's path is unchanged. Two equal IDs, declared or derived, are SPR002 and block `specs --write`. `specs --check` lists the derived IDs (JSON `derivedIds`). One resolver, `cli/scanners/spec-ids.mjs`, gives every reader a spec's ID. New **SPR014** (warn): `idFrom` or `idPrefix` is invalid.

Exit codes: unchanged. A project that does not set `specRegistry.idFrom` gets no new finding, and its registry is byte-identical.

- **Agent approvals (spec 111, `docguard.agent-approvals`, issue 636).** The registry can record who approved a spec and who completed it: `approvedBy: { kind: person | agent, role, model?, evidence? }` on `reviewed.lifecycle` (`specs approve`) and on each completion outcome (`specs complete`, `complete --stale`, an attested `specs reanchor`). New flags `--as person|agent`, `--role`, `--model` and `--evidence <path>` (a tracked file that holds the review). New config key `specs.approvers` (`{ "approve": [...], "complete": [...] }`, each a list of `person` and `agent`) decides which kinds each step accepts. Absent, every step accepts a person only, and a record without `approvedBy` reads as a person, so nothing changes for a project that sets nothing: a plain `specs approve` or `specs complete` writes the same registry as before. New blocker **SPC009**: the step does not accept that kind, `--as agent` has no `--role`, `--evidence` is not a tracked file, or `specs.approvers` is invalid; nothing is written. New warning **SPR013** (disposition `act`, never gates): a recorded approver the policy does not accept for its step (a hand edit, or a policy narrowed after agents approved), or an invalid `specs.approvers`. `specs approve --all --plan` and `specs complete --all --plan` list the kinds their step accepts, and the approve plan prints the `--as agent` form of each command when agents are accepted. The Spec Kit extension's `complete` command tells an agent to declare `--as agent` and to leave the step to a person when the project does not accept agents.

Exit codes: unchanged. A project that sets nothing gets no new finding. DocGuard 0.51 and older report a registry that carries `approvedBy` as SPR003.

- **Configurable spec roots (spec 112, `docguard.spec-roots`, issue 728).** New config key `specKit.specRoots`: folders that hold spec feature folders, relative to the project root, where a segment may be `*` (for example `docs/features/*/specs`). Set, every check that reads specs uses exactly these folders: Spec-Kit, the registry, traceability, `trace --features`, the spec-first gate (`specs require`), decision records and the spec-artifact path tests, so a repository with one `specs/` folder per area runs from its root. SPK012 compares spec numbers within one root, and its message names full paths. `specKit.newSpecRoot` sets where `generate --spec` writes (default `specs/`). One module, `cli/shared-spec-roots.mjs`, answers where specs live. New **SPK017** (warn): `specRoots` or `newSpecRoot` is invalid; the checks then use the default roots. New **SPK018** (info): a pattern matches no folder. Without the key, each check reads exactly what it read before (`.specify/specs` or `specs` for Spec Kit discovery, both for requirement documents, `specs` for the spec-first gate).

Exit codes: unchanged. A project that does not set `specKit.specRoots` gets no new finding.

- **Lifecycle visibility and the warning gate (spec 110, `docguard.lifecycle-visibility`, issue 636).** New **SPR012** (warn, disposition `act`, never gates): a spec whose `**Status**:` line says Complete, Delivered, Done or Implemented, or whose tasks are all checked, while `.docguard-specs.json` still records `draft` or `planned`; it names the approve and complete commands. `specs --check` ends with a lifecycle summary ("43 specs: 0 approved, 0 delivered"). New read-only `specs approve --all --plan` (the delivery each draft or planned spec's evidence supports, with its command) and `specs complete --all --plan` (every approved open spec, READY or its SPC blockers, one guard run). `ci` names both warning-gate steps (`guard --update-baseline`, then `ci --fail-on-warning`) when warnings pass ungated. `guard` and `ci` JSON carry `blockedBy`, every cause that blocks (`errors`, `unexamined`, `undecided`, `warnings`, `threshold`, `unknown`); `outcome` keeps its values. `init --with ci` writes a new workflow with `--fail-on-warning` and a baseline of today's findings; an existing workflow, and `upgrade`, are unchanged.

Exit codes: unchanged. SPR012 is a new warning: a project with a spec that says done while its registry entry is draft or planned gets one per spec (exit 2 under standard and under strict; it never makes a run fail).

### Changed

- **GitHub Actions pins bumped (Dependabot group, each SHA checked against its official tag).** `sigstore/cosign-installer` 4.1.2 to 4.1.4 (Cosign 3.1.5), `google/osv-scanner-action` reusable workflows 2.7.0 to 2.7.1, and `raccioly/websec-validator` 0.22.3 to 0.25.0 (the action inputs are unchanged). The release-readiness test pins the new cosign-installer SHA.

### Commits

- feat(ci): the ratchet gate (spec 115) (#736)
- feat(specs): required references and the trace row (spec 114) (#735)
- feat(specs): spec IDs from the folder (spec 113) (#734)
- feat(specs): configurable spec roots (spec 112) (#733)
- feat(specs): agent approvals (spec 111) (#732)
- feat(specs): lifecycle visibility and the warning gate (spec 110) (#727)
- chore(deps): bump the all-actions group with 4 updates (#726)
- chore(deps): bump @babel/parser (#725)

## [0.51.0] - 2026-11-28

### Added

- **Quantities in instruction documents are compared (spec 109, `docguard.documented-quantities`, issue 629, the last part of 628).** The claim extractor now reads the trailing `# comment` of a shell-fence line and a bare `s` unit (`~15s`), so `semanticClaims.count` can grow. New Metrics-Consistency codes: `MET005` (warn), a documented minimum Node.js version that disagrees with `engines.node`; `MET006` (warn), a documented duration for a package-script command above the CI budget of that command (`*_BUDGET_MS`, `timeout-minutes`); `MET007` (informational, no exit-code change), a CI budget ten times or more the documented time. Exit codes: a project with a contradicting Node.js minimum or a documented time above its CI budget gets a new warning (exit 2 under standard, no change under strict).

### Fixed

- **Strict no longer demotes a hardcoded secret when the project turned security on (issue 711, spec 106 `docguard.field-report-fixes`).** From 0.48.0, strict (the default) reported every error of `security` and `architecture` as a warning, even with `"validators": { "security": true }` or the `enterprise` profile, so a committed product credential failed `standard` (exit 1) but not the default (exit 4 or 2). The demotion now applies only when the merged config does not turn the validator on; both the structured and the legacy count paths read the same set. A finding in a test path stays a warning under strict either way (`enforcement.source: strict-test-path`), because a test path never fails a strict build. A project that did not turn security on keeps the warnings, and the text output now prints `N possible secrets in product code are warnings under strict` with the fix; `strict.demotedProductSecrets` carries the count. `SEC001` to `SEC004` and `ARC*` errors change from warn to error for projects that turned the validator on.
- **Salesforce Apex is read (issues 712 to 714).** One language entry (`cli/shared-languages.mjs`: `.cls`, `.trigger`, `.apex`, id `apex`) feeds every consumer. The secret scan reads Apex and Visualforce (`.page`, `.component`), so `SEC001` to `SEC004` can now fire on them. Apex test classes (`*Test.cls`, `*Tests.cls`, `*_Test.cls`, `Test_*.cls`, or `@isTest`) are tests, and `@req` in them is read, so `TRC004` clears. `sfdx-project.json` is detected as the Salesforce DX ecosystem; `projectType` is `webapp` when the package holds `lwc/`, `aura/` or `pages/`, else `unknown` as before. `SPK008` reads Apex and `*-meta.xml`, matches a metadata file by its API name and matches directory names, so a completed custom-object task is no longer a phantom; a file that quotes the task text (a saved guard report) is no longer evidence.
- **`TSP007` finds Maven and Gradle module tests (issue 713).** Test-Spec now detects tests with the classifier traceability uses, so `<module>/src/test/java/**` at any depth counts. A project that has such tests and no `TEST-SPEC.md` now has Test-Spec apply, and under strict that is `needs-declaration`.
- **`SEC001` and `SEC004` no longer fail on values that cannot be credentials (issue 715).** A route path, a URL without credentials (or a query parameter name), a name made of the key's own words (`idp_access_token`) and a dotted label (`auth.refreshAccessToken`) are low-confidence warnings whose message names the shape. A JWT, a URL with `user:pass@` or a credential query value, and high-entropy values stay errors. Storybook stories, `test-utils/` and `test-support/` are `context: test-path`; a story is never test coverage.
- **Guard JSON states its exit decision (issue 716).** `guard --format json` (full and `--compact`) carries `exitCode` and `outcome`; `ci --format json` carries `exitCode` and `outcome` (`pass`, `warnings`, `blocked`). `errors` keeps its meaning (intrinsic counts). New schemas `schemas/docguard-guard-result.schema.json` and `schemas/docguard-ci-result.schema.json`. The ci summary says "1 validator applies".
- **`DCV003` no longer lists `docs/` or a folder of only documents as a source directory, and `TRC002` no longer repeats `STR006` for an unedited scaffold (issue 717).**

- **One language registry for every scanner (spec 107, `docguard.language-registry`).** Each scanner used to keep its own list of source extensions, each a different subset, so Apex (and Swift, Kotlin, Elixir, Dart, C# in some of them) was read by one check and missed by the next. `cli/shared-languages.mjs` now has one entry per language, and every check that asks "is this file code?" reads it: TODO tracking (`TDO*`), drift comments (`DRF*`), freshness (`FRS*`), docs-diff, reference existence, changelog, diff suspicion, traceability, anchors, Spec Kit task evidence (`SPK008`), the secret scan (`SEC*`), doc ownership, AI-DLC, the instruction audit (`PSR*`), `generate`, `trace`, `verify`, `impact`, `watch` and the hooks. Lists tied to one parser (env reads, Spring routes, ORM schemas, Docs-Sync, test-name conventions) stay where they are with a written reason, and a test fails for any new private list. A Salesforce DX framework name no longer makes API-Surface apply (no Apex route reader exists).
- **The secret scan reads config files, and DocGuard says what it did not read (spec 108, `docguard.analysis-disclosure`, issues 718 and 719).** YAML, `.properties`/`.conf`, `appsettings*.json`, Mule flow XML (`src/main/mule/`) and Salesforce Flow variables are read by key, and shell scripts by the code pattern, so `SEC001` to `SEC004` can now fire on a committed `application.yml` password. Placeholders (`${VAR}`, `${secure::key}`, `${{ secrets.X }}`, `{{ .Values.x }}`, `%env()%`, `{cipher}`, `ENC()`, `vault:`) are not reported; a literal default in `${VAR:default}` is. Well-known defaults (`postgres`) and the spec 106 value shapes are low-confidence warnings; lockfiles and `*.example` files are not read; `src/test/resources/` is `test-path`. New informational `SEC012` counts files in a recognized language the scan left out (DataWeave, LWC templates). `guard --format json` carries `unanalyzed` (language, files, the checks that do not read them); the text output prints one line. MuleSoft (`mule-application` packaging) is detected; neither it nor Salesforce DX makes API-Surface apply, and `generate` says the stack has no DocGuard analyzer.

Exit codes: a project with `"security": true` (or `architecture: true`, or the `enterprise` profile) and a product-code secret now exits 1 under strict, as under standard. A Maven or Gradle project with module tests and no `TEST-SPEC.md` can now exit 4 under strict (Test-Spec applies). Fewer `SEC001`/`SEC004` errors can turn an exit 1 into 2 for the shapes above; new `SEC001`/`SEC004` errors in Apex can turn 2 into 1. A project in a language some checks did not read before (Apex, Elixir, Dart, Kotlin, Swift, C# depending on the check) can see new `TDO*`, `DRF*` (an unlogged `DRIFT:` comment is an error, exit 1), `FRS*` and `SEC*` findings, and Doc-Dependency, Requirement-Anchors and Doc-Ownership now apply to it when it has canonical documents, as they do for Java. A committed credential in a config file or shell script is now `SEC001` to `SEC004`, an error, and fails a project that turned security on (exit 1). Changed codes: SEC001, SEC002, SEC003, SEC004, SEC011, SEC012 (new, informational), TSP007, TRC002, TRC004, SPK008, DCV003, TDO002, DRF002, FRS002.

### Commits

- refactor: one language registry, config secret scan and analysis disclosure (specs 107, 108; #718, #719) (#721)
- feat(metrics): quantities in instruction documents (spec 109, #629, closes #628) (#723)
- fix: strict secrets, Salesforce Apex, guard exit contract, doc-folder noise (spec 106, #711–#717) (#720)

## [0.50.0] - 2026-11-23

### Added

- **A project glossary, and plain-writing checks from ASD STE100: new validator Glossary (`GLS001` to `GLS004`) and new Doc-Quality codes `DQ009` and `DQ010` (spec 105, `docguard.glossary-and-plain-writing`, issue 706).** This change ADDS findings (warnings only after a project writes a glossary); no existing finding changes, and `DQ001` to `DQ008` are byte-identical.
  - **Glossary.** `docs/GLOSSARY.md` (or the file `docs.glossary` names; without it, the first of `docs/GLOSSARY.md`, `docs-canonical/GLOSSARY.md` and `GLOSSARY.md`) is a table with Use, Avoid and Meaning columns, several Avoid terms separated by commas. `GLS001` (warn) reports each document that uses an Avoid term in prose, one finding per document and term with the count and the first five lines. Whole words only, case-insensitive except for terms such as `PR` or `GitHub`, regular plurals included; an Avoid term inside a longer Use term (`spec` in `Spec Kit`) is not reported. Code, inline code, links, URLs, file paths, quoted text, blockquotes, HTML comments and the headings DocGuard requires are not checked, nor are the glossary, `CHANGELOG.md`, `DRIFT-LOG.md`, decision records, `specs/` and agent-instruction files. `GLS002` (warn) reports a row it cannot read; `GLS003` (warn) reports a term that is Use in one row and Avoid in another. `GLS004` (informational, no exit-code change) reports a project with no glossary, or with a free-form one that has no Use and Avoid table. Waivers: `<!-- docguard:ignore GLS001 — reason -->` on a line, `<!-- docguard:glossary allow <term> — reason -->` and `<!-- docguard:glossary off — reason -->` for a document. A document in another language than the glossary is reported as `language-not-supported` and never blocks. The validator counts its glossary lookup as a check, so it is never `empty` and never makes a strict run exit 4; it joins strict in 0.50 (`STRICT_ADDITIONS`).
  - **Starting one.** `docguard init --with glossary` (and `init` when a project has none) writes `docs/GLOSSARY.md` with the table header and no active row; proposals go in an HTML comment, so they raise nothing: synonym pairs whose two forms both appear in your documents (for example `spec` and `specification`, with each count) and frequent capitalized terms. It never overwrites a file. `docguard fix --doc glossary` prints an agent prompt that fills the glossary in. For `docs.language` `pt` or `es` the header is `Usar | Evitar | Significado`.
  - **`DQ009` (informational, no exit-code change; `findingSeverity.DQ009` makes it a warning): a sentence over the word limit.** 25 words in descriptive text and 20 in a numbered step (`docQuality.sentenceLimit`, `docQuality.stepSentenceLimit`), one finding per document with the count and the first five `line (words)` pairs; `DQ006`, the average, is unchanged. It runs for every language that separates words with spaces. `<!-- docguard:quality sentence-limit 30 — reason -->` sets one document's limit and `sentence-limit off` turns it off. On DocGuard's own documents it reports 8 documents.
  - **`DQ010` (informational): a numbered step that does not start with a verb** (it starts with an article, a pronoun, a modal or auxiliary verb, or a long "-ing" word). English only; `<!-- docguard:quality step-verbs off — reason -->` turns it off.
  - **Counts.** Doc-Quality's `total` grows by one per scored document (two when it has a numbered step), and the validator count is 37.
  - Issue 706 asked for an opt-in `quality.profile: "ste"`; there is no profile key, because new checks join the default since spec 097 and each check has its own markers.

- **Text-quality metrics for Portuguese and Spanish documents: `DQ002`, `DQ003`, `DQ007` and `DQ008` can now appear for them (spec 104 task T033, issue 644).** For a document in `pt` (`pt-BR`, `pt-PT`) or `es` (every `es-*`), by `docs.language` or by its name, Doc-Quality now measures ambiguous pronouns (`DQ002`), compound sentences (`DQ003`), negation load (`DQ007`) and conditional load (`DQ008`) with word lists that the maintainer, a native Portuguese speaker, reviewed and approved on 2026-11-17, and with the same thresholds as English; a project with such documents can therefore see these four warnings, which were skipped for them in 0.49.0, and a metric that ran now counts in `passed` and `total`. Words are matched whole, ignoring case, with accents optional in the text (`nao` counts as `não`) but never invented (`é` is not `e`, `sí` is not `si`, `él` needs its accent). Portuguese `se` counts as a conditional only as the first word of a sentence or right after a comma, never after a hyphen (`configura-se`); `desde que` is included. Passive voice and both Flesch scores stay skipped for every language but English, and negation, conditional, compound and pronoun metrics stay skipped, with the reason `language-not-supported`, for every language other than `pt` and `es`. `<!-- docguard:quality negation-load off -->` and `docQuality.negationLoadThreshold` apply as in English. English results are byte-identical (a differential run on this repository and others). The lists are in `docs/languages.md`.

### Documentation

- **The user docs are rewritten in plain language (light ASD STE100).** README (English, Portuguese and Spanish), `docs/` (quickstart, installation, FAQ, guides, reference, commands, configuration), PHILOSOPHY, CONTRIBUTING, PRIVACY, SECURITY, SUPPORT, COMPARISONS and the technical brief (`docs/docguard-explained.html` and its PDF) now use short sentences, active voice and one term per concept. Sentences over 25 words fell from about 18% to under 10% on most pages. No command, flag, config key, finding code, heading or link changed, and no behavior changed. The canonical docs and the generated findings reference are unchanged.

### Commits

- feat: project glossary and STE100 plain-writing checks (spec 105) (#708)
- docs: plain-language rewrite of the user docs (light STE100) (#707)
- docs: 79-second explainer video (#705)
- feat(docs): text-quality metrics for Portuguese and Spanish, with reviewed word lists (spec 104 T033) (#704)

## [0.49.0] - 2026-11-17

### Added

- **Documents in any language: Portuguese and Spanish projects no longer need English headings, and any other language is reported instead of failing (spec 104, `docguard.document-languages`, issue 644).** DocGuard matched every structural label it looks for in English only, so a team that writes its documents in Portuguese got warnings it could not clear, and a strict run exited 4 over a Test-Spec table it could not read. Labels are now matched by id, in this order: a marker, the English label, a built-in alias, your own alias.
  - **What an adopter gets.** (1) `docs.language` in `.docguard.json`, a BCP 47 tag matched by its primary subtag: `pt-BR` and `pt-PT` use the built-in Portuguese heading and label set, `es` and `es-MX` the Spanish one; any other valid tag (`de`, `fr`) is accepted and has no set. (2) `docs.labelAliases`, flat and keyed by label id, each value a list of strings: your own wording, added to the built-in set and never replacing it. (3) The marker `<!-- docguard:heading <id> -->` on the next non-blank line under any heading, outside a code fence and a larger comment: it works in every language and with no `docs.language`. (4) Matching folds case and accents (`Visao geral` matches `Visão geral`), drops a leading section number and, for every language, compares headings from NFC, so a composed and a decomposed accent are the same heading. (5) The id list, the marker, the sets and how to extend them are in the new page `docs/languages.md` (its id table is generated from the registry) and in `docguard explain`.
  - **Labels read by id.** Canonical document headings (`STR003`, and `STR007` for a canonical label), `ENV001` and `ENV002`, the Test-Spec source-to-test map, README sections (`DCV005`), the changelog's unreleased section (`CHG001` and the Score's changelog check), decision-record status and supersession words (`DEC001` to `DEC005`, and `DEC006` for a record whose status is a terminal word), the lifecycle `Status` label and retired words (`DLC001`, which also ends `SPK013` and `SPK014` for such a spec), the Spec Kit section names and `Phase` (`SPK003` to `SPK005`, a bugfix spec included), a translated template row such as `O sistema DEVE [capacidade]` (`TRC004` and the Traceability and Requirement-Anchors counts), and the Score's section checks. English results do not change; a section marked `n/a` keeps its meaning.
  - **Findings removed (only for a project that sets `docs.language`, or writes the marker; `docs.labelAliases` counts only together with `docs.language`).** `STR003`, `STR007`, `ENV001`, `ENV002`, `DCV005`, `CHG001`, `DEC001`, `SPK003`, `SPK004` and `SPK005` no longer fire on a required label written with an alias, an alias of yours or the marker; the Test-Spec `empty` verdict with cause `needs-declaration` (strict exit 4) ends for a project whose map heading is read (`## Mapa de fontes para testes`, `## Mapa de código a pruebas` or a marked heading), and because the table is then read its rows can raise `TSP001` to `TSP004` as under the English heading. The Spec Kit templates and the `FR-`, `NFR-`, `REQ-` and `SC-` id prefixes are untouched.
  - **Findings added.** `STR009` (validator `docSections`, warn, not gating): a marker that cannot work (an unknown id, a second heading with the same id, a heading that is the English label of another id so the marker wins, a marker not on the line under a heading). It fires only for a document that carries a marker. A remaining `STR003`, `STR007`, `DCV005`, `ENV001` or `ENV002` under a configured language names the accepted headings and the marker in its message. No other code is added; the help of `STR003`, `CHG001`, `DEC001`, `SPK003` to `SPK005`, `DCV005` and `STR009` (so `explain` and `docs/reference/findings.md`) states each id, its marker, its English label and its `pt` and `es` aliases.
  - **A language with no built-in set is never blocked and never passed silently.** A required label that no form satisfies yields no missing-section finding; the validator lists the document in `unexaminedDocuments` with the new empty cause `language-not-supported`, strict reports it under `strict.couldNotRead` with the language, the reason and the fix, it never changes the exit code and is never labeled "ownership is not established", and the guard text prints one line per validator. Adding a marker or a `docs.labelAliases` entry removes it. Test-Spec reports a map it cannot find in such a language this way too, not as a blocking `needs-declaration`.
  - **Skipped metrics, with the reason.** For a document whose language is not English, Doc-Quality skips and reports as skipped (reason `language-not-supported`, in `skippedMetrics`) instead of scoring: `DQ001` (passive voice), `DQ004` and `DQ005` (Flesch), and `DQ002`, `DQ003`, `DQ007` and `DQ008` (pronouns, compound sentences, negation, conditional); a skip is not counted in `passed`, `total` or the Score. `DQ006` (sentence length) still runs with a Unicode-aware tokenizer (`não` is one word) where words are separated by spaces, and is skipped for `zh`, `ja`, `th`, `lo`, `km` and `my`. `DDF001` (Docs-Diff's tech stack), `MET001` to `MET004` (Metrics-Consistency) and the semantic claims behind guard's claim count and the Score's `unverifiedClaims` are not produced for such a document either, because their rules read English prose. **The Portuguese and Spanish closed-class word lists (`DQ002`, `DQ003`, `DQ007`, `DQ008`) stay skipped until a native speaker has reviewed them (task T033, not done): no Portuguese or Spanish word list ships in this release, and enabling the review will turn those four metrics on for `pt` and `es` only.** A document's own language comes from `docs.language` and, when that is set, from its name (`<name>.<lang>.md`, `i18n/<lang>/`, `locales/<lang>/`), never from its text and never for `AGENTS.md` and the other agent-instruction files.
  - **Writers.** `init` (and the wizard behind `setup`), `generate`, `generate --plan --write` and `generate --spec` write the marker under each required heading they create and, with `docs.language` `pt` or `es`, the first alias of the set (`## Stack tecnológica`, `## Stack tecnológico`); any other language keeps the English heading and the marker. A new `CHANGELOG.md` starts with `## [Não lançado]` or `## [Sin publicar]` plus its marker; `fix --write` for `CHG001` inserts the same; the English `## [Unreleased]` gets no marker. `generate --plan --write` puts a block under the heading that already holds the section, in any accepted form, and never writes an English heading into a translated document. No existing document is rewritten. `isUneditedScaffold` recognizes a translated, still-empty scaffold by the marker's id (`STR006`), and `isDocguardAuthored` compares with exactly what `init` writes, so a hand-translated copy keeps its backup.
  - **English output.** With no `docs.language` every result is byte-identical; `init`, `generate`, `generate --plan --write` and `generate --spec` write the same files plus one marker line under each required heading and the Test-Spec map (recommended headings such as Layer Boundaries are neither relabeled nor marked, because some readers still match their English text). A differential run of the previous commit and this one over DocGuard and eleven other repositories, one run at a time, found identical findings, status, exit codes and JSON; the NFC comparison of headings is enabled for English on that evidence.
  - **Also fixed.** A `docguard:section` comment without `id=` (a reasoned N/A marker, a bare id) no longer opens a bounded block, so a bounded write to that document is no longer refused with `nested-or-unclosed`; an id-less open that has a close is now `unmatched-close` instead of `missing-id`, still blocking writes. The keys and the marker load on v0.48.0 without error (measured).
  - **Reviewed by a native speaker (2026-11-17).** The Portuguese and Spanish label sets were reviewed by the maintainer, a native Portuguese speaker, and approved as proposed. Three Portuguese headings that `init` and `generate` write changed to the forms Brazilian teams use, and the old forms stay accepted: `Pilha tecnológica` is now `Stack tecnológica`, `Mapa de fontes para testes` is now `Mapa de código para testes`, and `Fronteiras de segurança` is now `Limites de segurança`. Accepted variants were added (29 Portuguese, 21 Spanish, plus the new Portuguese first alias `Limites de segurança`, for example `Stack tecnológico`, `Critérios de aceitação`, `Tipos de teste`, `Substituída por`, `Prerrequisitos`), and `External Dependencies` and `Revision History` now have translations. A Spec Kit heading that ends in a requirement marker, such as `## Requisitos funcionais *(obrigatório)*`, matched nothing and now matches: one trailing `(mandatory)`, `(optional)`, `(obrigatório)`, `(opcional)` or `(obligatorio)` marker, with or without `*` or `_` around it, is ignored (any other parenthetical, such as `(versão 2)`, still counts). The Portuguese and Spanish READMEs no longer show `Feito quando` and `Em desenvolvimento` (a team's own wording from the bug report, not built-in translations) as the `docs.labelAliases` example. The Portuguese and Spanish word lists for the text-quality metrics (T033) are still open.
  - **Tested.** Three committed projects, `tests/fixtures/languages/{pt-BR,es,de}/`, reproduce each row of the reporter's table: on v0.48.0 each raises the label findings and a blocking Test-Spec, on this version none of them, with the skipped metrics and the `language-not-supported` entries reported. `specs/104-document-languages/r1-coverage.md` records, row by row, the test that was red before the change or the decision that leaves a row unchanged.
- **A closed spec whose evidence changed is reported (new `SPR011`, a warning), and one command closes every such spec again (spec 103, `docguard.completion-upkeep`).** This change ADDS a warning, which a strict gate fails on, and one command; no existing finding changes.
  - **`SPR011`** (validator `specRegistry`, warn, not inline-suppressible): a `verified` or `released` spec whose latest outcome records evidence blobs, and whose implementation or test file is different at `HEAD` or gone. SPR008 cannot see this on a pull request's merge ref, because the commit that landed the record is the main branch's squash commit, whose files match; it showed only for a developer who merged main into a branch. The spec's canonical documents are not compared byte for byte, nor is a hub file that four or more closed specs list as evidence (guard JSON lists them under `files.completionHubs`), a record written before blobs existed is not judged, and only `HEAD`'s tree is read (one `git cat-file --batch-check`), so a shallow clone works. Replaying 30 squash commits on this repository, the median commit would need 2 specs closed again (10 among the 20 commits that change any evidence; mean 9.9 without canonical documents, 27.4 with them), which is why canonical documents are left out. Over the 20 commits that change evidence the median is 10; with hubs (26 of 393 files) left out it is 3 (mean 6.5 over 30, max 80). `complete --id` and `--stale` take uncommitted edits of the spec's evidence files and record their working-tree blobs, so the edit and the re-close are one commit and a gate that fails on warnings passes at every commit. Nothing is flagged on the tip of main.
  - **`docguard specs complete --stale --reason <text> [--write]`** closes every spec SPR011 flags, each as a maintenance completion that keeps its canonical documents and persistence, in one transaction: one guard run, one registry projection and one reconciliation per distinct base for the whole batch (about one second per further spec on this repository), a tick of the last task of a spec in the batch is accepted, and nothing written, with every blocker listed by spec, when one spec is blocked. The finding's message names the command.
  - Issue 684, the first use of the one-commit flow: `complete` accepts uncommitted edits that add the completing spec's own `@implements` and `@req` tags and change nothing else, not a blank line or a comment marker (the recorded blobs are the working-tree content), so tagging and closing land in one commit; `complete --write` prints the registry fields, the outcome line and the number of blobs it wrote, and moves the spec's `**Status**:` header from a draft value (`Draft`, `In Progress`, `Planned`) to `Active` and never rewrites a completed-like one; SPC006 names the newest commit that touched an unresolved file; an unknown `--id` lists the closest recorded IDs; SPC004's help and `AGENTS.md` describe the `describes()` and `recorded()` pattern for requirements with no code target. A branch that merged main can run `complete` without `--since`, with or without `--stale` (this amends spec 101 FR-007): the commit that carries the reviewed files is found through the merge's second parent. Not changed: the wide-range slowness (the guard run, about 25 s here, dominates; the reconciliation of 150 commits adds under 3 s), which the budget work in guard owns.

- **One rule for copied files: template and fixture instruction copies leave the
  agent-instruction role and the chain budget, `PSR006` names a copy that shares
  a governing file's name, and `fileKinds.own` is the override (specs 099 and
  100, Stage 1).** This change both REMOVES and ADDS findings.
  - **Removed.** A nested `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` or other
    instruction file below a template directory
    (`templates/<app>/files/AGENTS.md`, a form a scaffolder writes into other
    repositories) was reviewed as this repository's own instructions, so it
    could get FRS001, FRS002, FRS003, FRS006, FRS007 and FRS009 (adding a root
    package script made FRS007 say the template never mentions it, which no
    commit could clear under a gate that refuses every commit while it stands),
    PSR001 to PSR005, a strict `unexamined` entry and an excerpt-staleness
    mark. It is now out of the role, so those findings on it are gone. `STR004`
    also no longer counts such a copy, or a copy below a fixture or example
    directory, toward a chain's byte budget (D1 of spec 100); a governing nested
    file, `templates/AGENTS.md` and `tests/AGENTS.md` included, is still counted.
  - **Added.** `PSR006` (warning): a template, test, fixture or example copy
    named like one of the project's instruction files (`AGENTS.md`,
    `AGENTS.override.md`, `CLAUDE.md`, `GEMINI.md`,
    `.github/copilot-instructions.md`, a `requiredFiles.agentFile`) while a file
    that governs the project has the same name: an agent searching the
    repository may read the copy first. Rename it (`AGENTS.md.template`) or list
    a fixture that needs the name in `.docguardignore`. Template copies are high
    confidence, fixture and example copies low. A file that governs its own
    folder (`packages/api/AGENTS.md`, `templates/AGENTS.md`) is never reported.
    This ADDS a warning under strict for a project that keeps such a copy.
  - **How files are classified.** The new module `cli/shared-file-kind.mjs`
    answers from a closed list of kinds (`own`, `template`, `fixture`, `test`,
    `vendored`, `generated`, `backup`, `nested-checkout`); what it does not
    recognize is `own`. Directory names match as whole path segments in any case
    (`Examples/` and `Fixtures/` now leave the role like `examples/` and
    `fixtures/`), only before the first dot-directory, never for a package
    segment. The template names are `templates`, `template`, `_templates`,
    `__templates__`, `scaffold(s)`, `boilerplate(s)`, `starter-kit(s)` and
    `skeleton(s)`. Test directories (`test`, `tests`, `__tests__`, `spec(s)`) are
    their own kind, `test`, so the project's tests are never reported as
    fixtures; a Spec Kit `specs/012-feature/` is `own`. `corpus` and `golden`
    mark copies for instruction files only, because a product package can carry
    either name (`nltk.corpus`): detection and Security never skip them.
  - **Capitalized directory names now count for detection (Security gating).**
    `isNonProductPath` is case-insensitive, so a secret-shaped literal under
    `Examples/`, `Fixtures/`, `Tests/` or `__Mocks__/` is recorded with context
    `test-path` instead of `product` on `SEC001`, `SEC002`, `SEC003` and
    `SEC004`, and a `test-path` finding never gates under strict. That REMOVES
    gating from findings in such directories (the findings are still reported).
    Lowercase directories, `corpus/` and `golden/` are unchanged. Route
    detection likewise stops reading a capitalized `Examples/` directory, as it
    already skipped `examples/`. None of the ten other repositories checked
    changed.
  - **`fileKinds.own`** (glob patterns in `.docguard.json`) keeps a file the
    project's own wherever it sits, for example a real package named `examples`;
    `.docguardignore` and `ignore` still win. It replaces
    `agentInstructions.governing`, which was never released.
  - **Nothing is dropped silently.** `guard --format json` carries `files.kinds`
    (a count per kind and up to 20 paths per kind of instruction files left out
    as copies), and the text output prints one line when any were left out. A
    test fails when a file under `cli/` keeps its own directory-name ignore set
    or walks the tree without the shared classifier, with an allowlist of the 27
    files Stage 2 migrates.
  - The benchmark corpus gains a PSR006 pair and an STR004 pair (the control
    fails on the code before this change), so both codes now carry measured
    evidence.

### Changed

- **`specs complete` costs less over a wide range, with the same verdict, blockers and classification (issue 684 item 4, spec 103 FR-019).** The feature history resolves the introducing commits' parents in one git process instead of one per spec, the reconciliation finds the specs a changed file names by prefix before it scans identities (substring semantics unchanged), a deleted file's directories are judged against one `git ls-files`, and the `--since` narrowing check asks whether the recorded range can be read without classifying it. On this repository a dry run over 150 or 300 commits went from about 15 s to about 10 s (median); the guard run it needs is still paid once and is not cached. The dry-run output of 14 specs at 3 ranges is byte-identical.
- **Mirrors are checked once and drift is reported (spec 100, Stage 3, `docguard.file-kinds`).** The same file kept for several agent harnesses (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`; a skill or command at the same relative path under `.agent/`, `.agents/`, `.claude/`, `.codex/`, `.gemini/`, `.github/` or `.specify/extensions/<ext>/`) is one subject. A file with the same name in another folder is never a mirror.
  - **Removed (duplicates collapse into one).** A finding that any validator raised on each of several identical copies (same bytes) is now one finding on the first path (`AGENTS.md`, then `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`; for skills the lexically first path) and lists every path in `mirrors` (JSON) and an `also in:` line (text). Seen: `PSR002` (one defect repeated in `AGENTS.md`, `CLAUDE.md` and the Copilot file gave three findings, now one) and `FRS002` (one skill held at two roots gave two, now one); every other code that reads an instruction file or a skill collapses the same way when its copies raise the same message. Findings that still differ (a different commit count) all stay. The finding that stays is the one the validator wrote on that path, so a baseline entry for it still matches; the removed copies show as "no longer occur". What each harness loads, `STR004` and `PSR003` are unchanged. `location` stays a string: the paths are the sibling field `mirrors`.
  - **Added.** `PSR007` (validator `pathScopedRules`, warn, not gating): a skill or command exists at the same relative path under two agent roots and the copies differ. It names both paths, how many lines differ and which was committed more recently (or says it cannot tell), and says, per copy, whether a DocGuard command refreshes it (`docguard upgrade --apply --schema-only`, only in the folder DocGuard writes for the project) or which installer does. Two Spec Kit installs for different harnesses, and copies of one generated file that differ only in the harness its header names, differ by design and are not reported. `PSR008` (same validator, warn, not gating): two root instruction files that share at least 80% of their non-blank lines but are not identical (one says `npm`, the other `yarn`). A pointer file, a symlink and a file `docguard agents --sync` wrote are not compared. Guard JSON adds `files.mirrors` (groups, identical sets, renderings, drift list).
  - **Also.** `GEMINI.md` is read for dead pointers and `@` imports (`PSR002`) like the other instruction files, so a `GEMINI.md` with a dead pointer is now reported; it gets no scope or budget. On twenty repositories and this one the only differences were 42 new `PSR007` (stale copies of an installed skill beside a newer one, or one tool's skill at two versions) and one `FRS002` collapsed into its twin. **This release ADDS warnings.** `PSR007` is new: on 21 real repositories it found 42, almost all stale DocGuard-installed skills sitting beside a newer copy (39 of 42; the other 3 are one tool's skill at two versions). A project that gates on warnings (strict, or a fail-on-warning CI step) can go from exit 0 to exit 2 on upgrade; one of the 21 did. Fix: run `docguard upgrade --apply --schema-only` in the project. It rewrites DocGuard's skills in the one folder DocGuard writes for the detected agent (for example `.claude/skills`), which clears the finding when the stale copy is there. DocGuard writes no other folder, so a stale copy elsewhere (for example `.agents/skills` written by another installer) is cleared by copying the newer file over it, deleting it, or reinstalling with the tool that wrote it (a Spec Kit extension or integration, or the generator named in the message); each `PSR007` message says which case applies to each copy. A copy that is meant to differ goes in `.docguardignore`. SARIF carries the other mirror paths as `relatedLocations` and JUnit in the failure text.
- **The benchmark test suites run the corpus once and leave headroom under the runtime ceiling (spec 007, T029).** `benchmark runner` took 93 to 98 seconds and `benchmark run provenance` 77 to 87 seconds at reference speed because each test ran the whole corpus again, so the next benchmark case failed the 100-second ceiling. The runner suite now computes one real run of the whole corpus that every verdict assertion reads, and the determinism, retained-root, comparison and `--acknowledge-file` checks run a few real cases of the same corpus. Nothing in `benchmarks/` changed, the ceiling is unchanged, and no test was skipped or moved; the Go TODO verdict test is now nested in the runner suite.
- **Every validator and command asks the one file-kind rule; copies of files no longer stand in for this project's own or hide them (spec 100, Stage 2, `docguard.file-kinds`).** The 27 private directory-name lists and unclassified walks that Stage 1 left on an allowlist now ask `fileKind` (or the shared walker, which asks it); the registry test's allowlist is empty and keeps one reasoned exemption, Security, which reads every kind. This change REMOVES findings on copies and ADDS one finding code.
  - **Removed or changed (a file that is a copy, or build output, no longer counts).**
    - `REF001` (D2): a template, fixture, vendored or generated copy that still defines a removed function no longer hides a stale reference. Where a document names a symbol that now exists only in such a copy, `REF001` is now reported.
    - `STR001` and `STR003` (D3): `docs-canonical/archive/SECURITY.md` (or a backup-named copy) no longer stands in for a missing role document. `STR001` says it is missing and `STR003` no longer checks the archive copy's sections.
    - `XRF001` and the document-reading findings (D6): a backup-named document (`ARCHITECTURE copy.md`, `*.md.bak`, `-old.md`, `(1).md`) or a document below an archive folder of a documentation directory is read as no document: not a canonical document, not reviewed by Freshness (`FRS*`), not read for cross-references, not listed by `docguard llms` (D9), not read as evidence.
    - `TDO001`, `TDO002`, `TDO003` (D6, D8): TODO tracking skips template, fixture and nested-checkout paths and uses the shared build-output set, so `out/`, `target/` and `obj/` are skipped.
    - `ARC*`, `DCV*`, `DSY*`, `TRC*`, `TSP*`, `DFT*`, `MET*`, `RTE*`, `SCH*` and the other findings that read the tree: a nested checkout (a directory below the root with its own `.git`) is never walked, and the walkers that kept a private list now use the shared build-output set (`out/`, `target/`, `obj/`, `_build` and the others). Walkers that skipped `templates` now skip the `template` kind (`scaffold`, `boilerplate`, `starter-kit`, `skeleton`, in any case).
    - The canonical-layout detection and the role hint (D4) never propose a document under a template, fixture, test, vendored, generated, backup or nested-checkout path, so the `docs.roles` advice no longer names `examples/x/docs/ARCHITECTURE.md`.
  - **Added.** `STR008` (validator `structure`, warn, not gating): a document named like a backup (`ARCHITECTURE.md.bak`, `SECURITY copy.md`, `API (1).md`, `DATA-old.md`) inside a documentation directory (`docs`, `docs-canonical`, `docs-implementation`, `documentation`, `doc`). A document under an `archive/` folder leaves the document role and is listed under `files.kinds.excluded.backup`, without a warning. `docguard explain STR008` says how to fix it.
  - **Unchanged on purpose.** Security still reports secrets in copies and in nested checkouts. A project's own tests, and ADR numbering over archived records, are still read. `docs-canonical/X.md` beside `docs-implementation/X.md`, per-package READMEs and CHANGELOGs stay the project's own. `fileKinds.own` rescues a path everywhere.
  - **Also.** `isGeneratedPath`'s file-name rules (`*.min.js`, `*.bundle.js`, `*-generated.*`, `*.d.ts`) are the `generated` kind by name. `walkFiles` takes `skipKinds`, `config`, `root` and `nestedCheckouts`. The registry test now reads each function (a file that asks the classifier somewhere does not cover a walk elsewhere in it).

- **Specs 093, 094 and 095 are verified** (`docguard.configured-canonical-paths`,
  `docguard.agent-instruction-role`, `docguard.recorded-document-reviews`),
  closed with `specs complete` in the one-commit flow of spec 101. Guard no
  longer reports DLC002 for them. No finding code or exit code changes.
- **Specs: one commit closes a spec, and the completion record survives a squash merge
  or a rebase (`specs/101-completion-one-commit`).** This change REMOVES `SPR008` findings
  and `DLC002` findings and ADDS `SPR010`. Before, `specs complete` refused to run while the
  spec's last task tick was uncommitted (SPC001), so the tick was committed first and that
  commit raised `DLC002`; `canonicalDocs` and `persistenceModel` were hand edits of
  `.docguard-specs.json`; and the recorded commit id was not an ancestor of `HEAD` after a
  squash or a rebase, so `SPR008` fired until a second "reanchor" commit landed. Now:

  ```
  # tick the last task, then
  docguard specs --write
  docguard specs complete --id <spec-id> --since <ref> --canonical-doc <path> \
    --persistence living --reason "<what was reviewed>" --write
  git add -A && git commit
  ```

  `specs approve` takes the same repeatable `--canonical-doc <path>` (each must exist; stored
  sorted and deduplicated, replacing the list) and `--persistence living|flow_forward|flow_back`.
  Ticking boxes in the completing spec's own `tasks.md` no longer blocks `complete` (any other
  change to it, and any change to another spec's, still does), so the tick, the record and the
  outcome land in one commit that passes `guard`. Each new outcome also records the git blob of
  every evidence file, as a `Blobs:` segment of its line in the spec's outcome block (not in
  the registry, whose closed key set a 0.48.0 reader enforces). `SPR008` no longer fires for a
  recorded revision that is not on the history when the commit that landed the record has those
  blobs; it fires when the evidence changed between review and landing, and its message names
  the files that differ. The next `complete` takes that landing commit as its diff base, so it
  needs `--since` only when no commit carries the evidence. Records written before this change
  behave as before, and `specs reanchor` still repairs them (and adds the blobs).
  **Findings that can appear:** `SPR010` (warn): a current spec whose delivery is `verified` or
  `released` and whose registry entry records no outcome, which `specs approve` cannot set and
  `specs complete` never leaves empty, so it was set by hand. Measured on this repository
  and ten other repositories with a registry: 0 specs flagged (only this repository has any
  verified spec, 87 of them, all with outcomes). `specs --check` lists them too
  (`unrecordedCompletions` in `--format json`).

### Fixed

- **`backtickRefs` returns output linear in its input, and the fuzz harness reports an oversized result instead of crashing (issue 693, spec 088).** Each reference carried its whole line, so one line of k backticked tokens produced k copies of it: `--seed 7 --cases 3000` at an earlier commit crashed with `RangeError: Invalid string length` serializing a 3,795-reference result for a 318 KB document, and 40 KB on one line serialized to 320 MB. `text` is now the first 200 characters of the line; its only consumer, `MEM001`, already shows 120. No finding code changes: `MEM001` and `MEM002` report the same tokens, lines and messages. The harness now fails a result it cannot serialize as `oversized`, and a model of the shrunk input is a permanent fixture. The fuzz test's 5-second bound (spec 088 SC-003) is now measured at reference speed, like the suite runtime budget: it failed on slow runners, including the Monday release's verify step, and a test with an injected 2x slowdown proves it still fails when it should.
- **`guard` no longer asks git once per spec, so the CI budget job fits its 6-minute bound again (spec 031 SC-002, amended).** SPK010 ran three git processes per spec (one walking history), SPR008 two per recorded revision and the registry checks three per spec path, so a guard run cost specs x history: 6 s at 31 specs, 22 s at 93, and the budget job (12 guard runs) went from about 80 s to about 370 s and was cancelled at its bound. Each answer is now read once per scan (two `git log` calls, one index listing and two diffs, one `cat-file` and one `rev-list` for the recorded revisions); a guard run on this repository takes about 6 s locally (on the CI runner the budget job's head guard fell from 23 s to 16 s), the local A/B about 135 s, and the findings are identical. The reads are bounded by what the specs and the registry name, not by the repository: history older than the oldest spec's introducing commit is never listed, the registry checks are limited to the registry's own paths, and the recorded-revision check lists only the history a squash merge discarded. `tests/guard-git-cost.test.mjs` pins the equivalence with the per-spec answers (merge commits included) and the git process count.
- **The anchor lock merges cleanly: two lines for one link, left by a union
  merge or rebase, are resolved instead of refused (spec 102,
  `docguard.anchor-lock-merge`).** This change REMOVES findings and moves one.
  - **Removed.** `ANC009` ("conflicting entries for one link") is no longer
    reported, and no longer fails a gate. DocGuard keeps the line whose recorded
    fingerprints match the code and the requirement as they are now and ignores
    the others; if several match, the newest `date` stands, then the last line.
    The code stays registered, so `findingSeverity` entries and `explain ANC009`
    keep working.
  - **Moved.** When no line matches (both branches reviewed the link, then the
    merge produced code neither saw), the link is reported as `ANC001` or
    `ANC002` with its `docguard anchors accept` command, where `ANC009` alone
    used to appear. That is a link that does need a review.
  - **Fixed.** `anchors accept` and `anchors disposition` dropped every
    conflicted key they did not rewrite, so a reviewed link became `ANC004`
    (info). Every writer now leaves one line per link, in order.
  - **Added.** `docguard anchors merge --check` (exit 2 when the lock is not one
    line per link) and `--write` (normalize it, list each link that still needs
    review with its `anchors accept --file …` command). It also resolves git
    conflict markers, so a project that dropped `merge=union` repairs a
    conflicted lock in one command: `docguard anchors merge --write`. Guard
    reports a lock with markers as `ANC005` and names that command.
  - The lock format is unchanged; 0.48.0 reads what this version writes.

- **Tests: a fixture commit no longer starts git background maintenance.** `FIXTURE_GIT`
  now sets `gc.auto=0` and `maintenance.auto=false`, as CI already does globally, so a
  detached run cannot hold `.git/objects/maintenance.lock` while a test snapshots a fixture
  (the "writes nothing" tests of spec 097 failed intermittently on machines without that
  setting).
- **Security: the word `example` no longer hides a secret-shaped value just by
  appearing in it.** This change ADDS findings. Before, any value containing
  `example` anywhere (any case) was dropped silently, so
  `"k8Jd93kfLQ0exampleZp2Wm7xR41abc"` produced no `SEC002` while the same value
  without the word did. Now `example` exempts a value only as a whole segment
  (split on separators and camelCase boundaries) or at the start of the value,
  the rule already used for `placeholder`, `synthetic`, `dummy` and `changeme`.
  `EXAMPLE_API_KEY`, `my-example-token` and `exampleSecret123` stay exempt; the
  exact AWS documentation credentials keep their own exact-match exceptions:
  the access key `AKIAIOSFODNN7EXAMPLE` and the secret access keys
  `wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY` and
  `je7MtGbClwBF/2Zp9Utk/h3yCo8nvbEXAMPLEKEY`. Known consequence: a word buried
  in an unbroken run, such as `"myexamplepassword1"`, is now reported (`SEC001`).
  Findings that can appear: `SEC002` (and `SEC001`, `SEC003`, `SEC004` for
  values of those kinds). Baselines and `docguard:ignore` pragmas cover a value
  you have reviewed (#655).
- **The test suite, benchmarks and tools no longer leave temporary directories
  behind** (#662). Every fixture directory comes from one helper that removes it
  when the test, the file or the process ends, including on failure, Ctrl-C and
  SIGTERM, and `npm run test:temp-leaks` proves a full run leaves none.

### Budgets

Budget-Exempt: bytes:llms-full.txt — +42 KB (14.5%) is this release's new documentation: docs/languages.md and the language sections (spec 104, including the reviewed Portuguese and Spanish label tables), the file-kind rule (spec 100), one-commit completion and stale re-close (specs 101, 103) and the anchor-lock merge (spec 102), bundled for agents

### Commits

- fix(docs): Portuguese and Spanish labels reviewed by a native speaker; Spec Kit (obrigatório) headings match (spec 104) (#701)
- test(docs): fixture projects per language, final English A/B and NFC headings (spec 104 stage 5) (#699)
- feat(docs): init and generate write language-ready documents; explain names ids and aliases (spec 104 stage 4) (#698)
- perf(specs): completion over a wide range (batched git reads, indexed mentions) (#697)
- feat(docs): text metrics skip what they cannot read; language-not-supported in strict (spec 104 stage 3) (#696)
- fix(aidlc): backtickRefs output stays linear in its input (#693) (#695)
- feat(docs): changelog, decision records and Spec Kit sections in pt-BR and es (spec 104 stage 2) (#694)
- feat(docs): required sections in any language; pt-BR and es heading sets (spec 104 stage 1) (#692)
- fix(sections): a section marker without id= opens no bounded block (spec 104 stage 0) (#691)
- spec(104): documents in any language (issue 644) (#690)
- feat(files): mirrors are checked once and drift is reported (spec 100 stage 3) (#687)
- feat(specs): warn when a closed spec's evidence changes; one command re-closes them (spec 103) (#688)
- perf(tests): the benchmark suites run the corpus once and leave headroom under the runtime ceiling (#689)
- perf(guard): ask git once per scan, not per spec; the budget job fits its bound again (#686)
- feat(files): every validator uses the shared file-kind rule; copies never stand in for or hide this project's files (spec 100 stage 2) (#685)
- spec(093-095): complete with the one-commit flow (#683)
- feat(specs): close a spec in one commit; completion records survive squash and rebase (spec 101) (#682)
- fix(anchors): the lock merges cleanly; duplicates from a union merge are resolved, not refused (spec 102) (#681)
- feat(files): one rule for copied files; template and fixture instruction copies leave the role (specs 099, 100 stage 1) (#680)
- spec(098): reanchor completion after squash merge (#679)
- spec(098): complete test temporary directories (#678)
- fix(security): "example" exempts a value only as a whole segment (#655) (#676)
- fix(tests): temporary directories are removed after every run (#662) (#677)
- chore: TestGuard 0.26.0, config file and plain probe commands (#673)

## [0.48.0] - 2026-11-13

### Breaking

- **Strict is now the default enforcement mode.** A project with no
  `enforcement` key in `.docguard.json` runs under strict: `docguard guard`
  exits 4 (and `ci` blocks) when a validator that applies to the project
  examined nothing for a reason the project can resolve, and prints an **Adopt**
  block with each validator's cause and fix. A partial result, a layout DocGuard
  does not read and a finding that is not gating stay reported and do not change
  the exit code. If your build turned red after upgrading, in this order: apply
  the fix under each item, record existing findings with
  `docguard guard --update-baseline`, waive a validator that does not apply with
  `<!-- docguard:validator <key> n/a — <reason> owner:<@handle> expires:<YYYY-MM-DD> -->`,
  or set `"enforcement": "standard"` to keep the earlier exit codes. `docguard
  upgrade` previews all of this for your project and writes nothing; the page
  [Upgrading to Strict](docs/upgrading-to-strict.md) shows real output.
  `docguard init` writes no `enforcement` key unless you pass
  `--enforcement strict|standard` or answer the setup question with the
  non-default, and it no longer writes `"architecture": false` or
  `"security": false` into a new `.docguard.json`. Under strict a
  `"validators": { "<key>": false }` entry does not switch a check off (most
  were written by `init`, not chosen); guard names the entries it did not honor,
  and a validator is switched off on purpose with a reasoned waiver or
  `"enforcement": "standard"`. The Action,
  the GitLab component and the GitHub template fail on exit 4
  (`docguard.strict-by-default` FR-001, FR-017, FR-018, FR-022).
- **Exit codes:** a project that exited 0 or 2 on 0.47.0 can exit 4 on this
  release without changing a file, because the default mode changed. The two
  cases the release comparison shows: a repository with fewer than three
  commits (a fresh `git init`) exits 4 because Freshness applies and has no
  history to read, and the fix it prints is to commit the work. A shallow CI
  checkout does not exit 4: guard reports Freshness under "could not read" with
  the cause `history-unavailable` and the fix `fetch-depth: 0` on
  `actions/checkout`, on every run, and the exit code is unchanged; a project with
  documents and no test map, architecture section or other declaration a
  validator needs exits 4 with the Adopt block. Exit 1 is unchanged: no finding
  fails a build that did not on 0.47.0. `"enforcement": "standard"` restores the
  0.47.0 exit codes.
- **Security and Architecture run in every project.** They were off unless a
  project turned them on, so their findings are new on upgrade, for example
  SEC010 (no `.gitignore`) in a project that has none. Under strict their
  errors are reported as warnings until a code's measured precision clears the
  bar, so they do not change the exit code (FR-008, FR-009).

### Added

- **A release can declare a deliberate fixture correction to the benchmark.**
  The release gate compares the benchmark with the baseline as released, so a
  fixture corrected on purpose could never pass. A line
  `Benchmark-Rebaselined: <case id> — <reason>` in the release's CHANGELOG
  section now moves that case's evidence change into a `rebaselined` list.
  A new false positive, false negative or abstention on the same case still
  fails, and a line that names a case with no evidence change, or has no reason,
  fails too. `benchmarks/run.mjs` takes `--acknowledge-file <path>` for it
  (specs/087-release-trend-gate FR-006).
- **Sections handed to an agent say when their document may be stale.**
  `docguard_read_section`, `docguard_task_context` and `docguard agent --task`
  mark a section with `possiblyStale` when its agent-instruction document has a
  review that no longer covers the files it names (`suspect-review`) or a
  current guard run found it due for review (`review-due`), and give
  `stalenessBasis` so an unmarked section is not read as fresh. Nothing runs
  guard (specs/097-strict-by-default T028b, from spec 096, which spec 097 absorbed).
- **FRS002 ranked and capped in text.** Guard's text output shows the three
  most stale FRS002 findings and one line for the rest; `--verbose` and JSON
  keep every one, so exit codes, totals and baselines do not change (T028b).

- **DocGuard's own repository runs strict.** Its `.docguard.json` sets
  `"enforcement": "strict"`; in a full checkout no applicable validator is
  empty, inconclusive or blocked, so guard still exits 2 (warnings only) and CI
  needs no change. A test pins the key and the exit code (spec 097, FR-020).

- **An enforcement mode, `strict` or `standard`, that a project can select
  today.** `"enforcement": "strict"` (or `{ "mode": "strict", "asOf": "0.49" }`)
  in `.docguard.json` makes guard exit 4 when a validator that applies to the
  project examined nothing, and `docguard guard` prints an **Adopt** block with
  the fix for each one, the baseline command, the waiver form and the key for
  the lower mode. `--format json` carries `enforcement` and `strict`; SARIF and
  JUnit render an unexamined validator as they render an `inconclusive` one;
  `ci` blocks (`CI_STRICT_UNEXAMINED`). Only what a project can resolve blocks:
  a validator that performed zero checks and has cause `needs-declaration` or
  `needs-content`, or could not observe at all. A partial result (some routes
  unreadable, an optional parser absent) and a layout DocGuard does not read are
  listed after the Adopt block under "DocGuard could not read" and in
  `strict.couldNotRead[]`, and leave the exit code alone. `docguard upgrade` reports, read-only,
  what strict would change for the project. The default is unchanged in this
  release: an absent key is `standard`, and the first line of the summary says
  so (`docguard.strict-by-default` FR-001, FR-007, FR-014 to FR-016, FR-018;
  stage A of specs/097-strict-by-default).
- **A cause and a fix on an empty result.** API-Surface, Docs-Sync and
  Surface-Sync now report whether they apply to the project, how many checks
  they performed, and, when they examined nothing, a cause (`needs-declaration`,
  `needs-content`, `layout-not-recognized` or `nothing-of-this-kind`) with the
  text that makes them examine something. The contract is defined in
  `cli/validator-coverage.mjs`; the other validators move onto it next, and
  under strict a validator that is empty without a cause is listed as "cause
  not yet classified" and never fails the run (FR-005, FR-006).
- **Seventeen more validators report whether they apply, what they performed,
  and why they are empty.** Structure, Doc-Sections, Drift, Changelog, Test-Spec,
  Environment, Architecture, Freshness, Traceability, Docs-Diff, Metadata-Sync,
  Docs-Coverage, Doc-Quality, TODO-Tracking, Schema-Sync, Spec-Kit and
  Document-Lifecycle each decide from the project's files whether their kind of
  check belongs to it (never because their own document or configuration is
  missing), count the checks they genuinely made apart from the legacy `total`,
  and on an empty result carry a cause and the exact file, key or command that
  makes them examine something. Counts, badges, findings, levels and exit codes
  under `standard` do not change; an Architecture run over a clean import graph
  now counts the cycle check it made (`performed` 1, `total` unchanged)
  (`docguard.strict-by-default` FR-004 to FR-006, group A of stage A).
- **Group A answers to the Stage A proof.** Metadata-Sync does not apply to a
  package marked `"private": true`, and in a monorepo whose root has no version
  it reads the one published workspace package and names it (several published
  packages, or none, is not a project version). Test-Spec reads the older
  "Service-to-Test Map" heading at any level and every map section of a
  document, not only the first. Test-Spec, Environment and Docs-Diff name a
  `docs.roles` mapping, or a same-role document found elsewhere, before they
  suggest creating the default file. Schema-Sync no longer asks a DynamoDB or
  SQL project to write a model file it does not use, Architecture's partial
  result says plainly which imports it did not follow, and an Architecture
  `layers` entry that names a missing directory is `needs-declaration` (the
  project's declaration) rather than `layout-not-recognized`. Findings, levels
  and exit codes under `standard` do not change; reasons and fix texts do
  (`docguard.strict-by-default` FR-007, T018b to T018d).
- **Metadata-Sync asks for nothing to compare.** It applies only when the
  manifest has a version and a document it reads states one (a URL with a
  version, a `version:` line, `<package>@x.y.z`); where no document states a
  version nothing can drift, so it is not applicable instead of asking the
  project to write the version down. Docs-Diff offers the `docs.roles` mapping
  for an architecture document kept elsewhere even when the test spec exists,
  and Test-Spec names both accepted map headings in every fix text
  (`docguard.strict-by-default` FR-006, T018f).
- **Group A, third proof pass.** Metadata-Sync counts only a version stated for
  this package (`<package>@x.y.z`, a URL that names the package, a `version:`
  line that opens its line in a document that names the package); the
  comparison and the applicability decision share that one selection, so
  another tool's minimum version in a guide is neither compared nor counted.
  Traceability's `performed` is the number of requirements it examined (`total`
  is unchanged), a template row (`System MUST [capability]`) is no longer a
  requirement and draws no TRC004, and a project that declares no requirement
  is not applicable. The placeholder and requirement-ID definition moved to
  `cli/shared-requirement-definition.mjs`, shared with Requirement-Anchors.
  Docs-Diff, Test-Spec and Environment find an architecture, test or
  environment document by a folder or file name that contains the role's word,
  and otherwise give the exact `docs.roles` snippet with a placeholder path
  (`docguard.strict-by-default` FR-006, T018g).
- **The `docs.roles` mapping offer ranks its candidates.** A file whose own name
  has the role's word ranks above one that only sits in a folder with that word;
  within a folder match only an overview or index document (overview, index,
  README, summary) is a candidate, and siblings are not listed. Nothing is cut
  from the list before ranking. When the rule cannot tell which file is the
  document it offers none by name, says which folder it looked in, and prints the
  snippet with a placeholder path (`docguard.strict-by-default` FR-007, T018h).
- **OWN008: an ownership entry with a placeholder purpose.** A `purpose` that is
  blank or a `<placeholder>` is reported, so a drafted block applied unedited no
  longer passes. An entry that omits `purpose` is unaffected (FR-004).
- **The cause-and-fix contract reaches sixteen more validators.** Spec-Registry,
  Doc-Dependency, Requirement-Anchors, Path-Scoped-Rules, Doc-Ownership, Evidence,
  Cross-Reference, Generated-Staleness, Suppressions, Diff-Suspicion,
  Reference-Existence, API-Doc-Smells, Decision-Records, AI-DLC, Canonical-Sync and
  Metrics-Consistency each report how many checks they performed, whether the kind
  of check belongs to the project (decided from the project's files, never from the
  validator's own missing configuration) and, on an empty result, a cause and the
  exact file, key or snippet that makes them examine something. Requirement-Anchors and
  Doc-Dependency need a declaration no tool can infer and apply to a project that
  has the specs or documents and the code, saying what a person must write;
  Doc-Ownership and Evidence apply only once a map or manifest is declared. A
  validator that could not observe its input (unreadable git) is `inconclusive`
  and needs no cause. The drafted ownership block is never offered as a fix without
  saying it must be edited
  (`docguard.strict-by-default` FR-004 to FR-006, stage A).
- **Recorded document reviews** (#628, spec 095). `docguard review --accept <doc> --reason "…"`
  now records a whole-document review in `.docguard-doc-reviews.json`: the commit, the reason
  and a fingerprint of every file the document references. A `docguard:last-reviewed` date says
  when; this says what was checked.
- **FRS006: agent instructions name a file that changed since their review.** For AGENTS.md,
  CLAUDE.md, GEMINI.md, Copilot instructions and authored skills and rules: a referenced file at
  least half of whose current lines were added since the review (and, with a recorded review,
  whose fingerprint changed). The message names the line, the file, the share and
  `+added/−deleted`. On TestGuard at f89ca46 it reports `AGENTS.md:35 src/probe/probe.mjs 74%
  (+1066/−190)`. Canonical documents carry the same evidence on their FRS002.
- **FRS007: surface added since the review that the document never mentions** (package scripts,
  top-level directories). **FRS009**: a review date moved past a recorded review by a commit
  that changed nothing else. **FRS010**: an unreadable reviews file fails the run.
- **Guard says first when agents are served stale instructions**, in text (also with `--quiet`)
  and as `staleInstructions[]` in JSON.
- **`findingSeverity` accepts a document role**: `{ "FRS006": { "agent-instruction": "high" } }`
  fails the build for agent instructions only. `freshness.referenceShare` sets the FRS006
  threshold (default 0.5).

- **One agent-instruction document role** (#628, spec 094). DocGuard decided which
  files are agent instructions in twelve separate lists, and they disagreed: Freshness
  read only `AGENTS.md` and `CLAUDE.md`, so a stale `GEMINI.md` or
  `.github/copilot-instructions.md` was checked by nothing. One role now lists
  them: the root files every session loads (`AGENTS.md`, `AGENTS.override.md`,
  `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`, configured
  `requiredFiles.agentFile`), plus tracked nested instruction files and harness
  rules and skills outside test and fixture paths. Every agent-file reader uses it
  (`docguard.agent-instruction-role` FR-001 to FR-003).
- **PSR005: an installed instruction copy was edited.** A skill that a Spec Kit
  integration installed, listed with its sha256 in
  `.specify/integrations/<integration>.manifest.json`, no longer matches what was
  installed. The next install overwrites the edit (FR-007).
- **Vendored instruction files are counted and listed.** Guard's summary line says how
  many instruction files were treated as vendored and not reviewed, and JSON lists each
  with its reason in `coverage.vendoredInstructions[]`. A root file such as `AGENTS.md`
  is never vendored by a header alone, only by an install record with a hash (FR-011).

### Changed

- **The compact guard response carries the result contract by exception.** The
  MCP `docguard_guard` default and `guard --format json --compact` had grown by
  27 KB on the fixture the budget measures once every validator reported
  `performed`, `applies`, a cause and a fix. The compact form now drops
  `performed`, `applies` and `applicability.before`, keeps `emptyCause` where a
  validator examined nothing, keeps `howToConfigure` only where it applies and is
  empty, states the sentence of every validator that has nothing to check once,
  and refers to validators by key in `strict.unexamined`. The full form keeps
  every field.
- **Security reports how many files it scanned and why a run scanned none**
  (spec 097, stage A). The result now carries `performed` (files scanned),
  `applies` (a project applies when it has a source or configuration file with a
  scanned extension) and its evidence. When `securityIgnore`, `ignore` or
  `.docguardignore` excludes every candidate, the SEC011 suggestion names the
  setting. No finding, level, count or exit code changes under `standard`.
- **Pointer files are reviewed through their target.** A `CLAUDE.md` that only says
  "Follow `AGENTS.md`", or a one-line `@AGENTS.md`, no longer gets its own FRS
  finding; Freshness records that it is reviewed through its target. Installed
  Spec Kit and DocGuard skill copies are no longer reviewed for staleness, because
  they are owned upstream (FR-004 to FR-006). Projects with authored skills, rules,
  Copilot instructions, nested `AGENTS.md` or a `GEMINI.md` now see FRS findings
  for them.
- **A validator that performed no check is `empty`, never `pass`.** The verdict
  now requires at least one performed check. Requirement-Anchors enabled with
  zero anchors, and Doc-Ownership with a block that lists no entry, are `empty`
  where they were `pass`. No exit code changes under `standard`: `empty` does not
  affect one, except for a validator named in `requiredChecks`, which already
  held the gate on `empty` (FR-004).

- **Security classifies where a literal sits and drops provably synthetic values**
  (spec 097 FR-010, stage A). Two changes. (1) Every SEC001–SEC004 finding now
  carries `context: "product"` or `"test-path"` (`--format json`, SARIF
  `properties.context`, and the JUnit body). `test-path` is a test, fixture,
  example or mock path. The level does not change: a real secret pasted into a
  test file is still a leaked secret, and the message text is unchanged so
  baseline fingerprints do not move. `isGatingEligible(finding)` is false for
  `test-path`, so a later release can never make such a finding fail a build
  under strict. (2) A SEC001–SEC004 value that is synthetic by its own text
  (`placeholder`, `synthetic`, `not-a-real`, `notreal`, `dummy`, `changeme`,
  `change-me`, or one repeated character) is no longer reported, in every mode,
  alongside the existing `EXAMPLE` and `password123` exemptions. The word must
  be a whole segment or open the value; one buried in a high-entropy run does not
  count. `xxx` and `your-` values are still reported. Provider-signature keys
  (AWS, `sk-`) are unaffected.
- **The vendored claimspec schemas are re-pinned to TestGuard v0.22.1**
  (`9cdac55`), the release that ships `inputs.dependencyHashes`,
  `inputs.dependencyClosure` and `run.claimsSource`. The adapter's field names
  match the released schema. The `ignore` schema no longer lists the
  `fingerprint` kind, which DocGuard never exported (#619;
  `docguard.configured-canonical-paths` FR-006).


- **The READMEs say which labels must stay in English** (#644). A team
  writing its documentation in another language can now read, in `README.md`,
  `README.pt-BR.md` and `README.es.md`, what works today (prose and requirement
  ids in any language) and which labels are matched in English only: the
  required canonical headings, the Spec Kit section names, `[Unreleased]`, the
  decision-record status words, and that the text-quality numbers assume
  English. Documentation only; support for other languages stays open in #644.

### Fixed

- **A shallow checkout no longer fails the build under strict.**
  `actions/checkout` fetches one commit, which hides the git history Freshness
  reads; that is a property of the checkout, not of the project's documents. A
  validator, or an agent-instruction document whose review point is not in the
  clone, now has the new empty cause `history-unavailable`: it is listed under
  "DocGuard could not read" with the fix (`fetch-depth: 0` on
  `actions/checkout`, `GIT_DEPTH: 0` on GitLab) on every run, and the exit code
  is unchanged. A complete repository with fewer than three commits, and a
  document with no review record at all, still block as before
  (`docguard.strict-by-default` FR-007, FR-005).
- **`review --accept` with several paths** recorded only the first and exited 0.
  It now records every path in one transaction, or refuses all of them, writes
  nothing, and names the path it could not accept (T028a).
- **A strict row for unexamined documents said "Freshness is pass".** The
  Adopt block, `docguard upgrade` and the could-not-read block now say
  "Freshness did not examine N document(s) (cause)" (T028a).

- **One definition of a requirement ID, shared.** `cli/shared-requirement-ids.mjs`
  decides what counts as a requirement (FR, NFR, SC and REQ IDs in spec and
  requirement documents; not decision records, open-item or task lists, templates,
  task, design-element, story or acceptance IDs) and what is a template row
  (`[slot]`, `<slot>`, `{{slot}}`, `TBD`, or no text). Requirement-Anchors' branch for
  IDs in a form the scanner does not read now uses it, so decision, open-item and task
  IDs (`D-7`, `OI-001`, `T-7`) no longer make it apply; unfilled template rows and
  template documents are not requirements; the evidence lists each ID once.

- **A template row is a row whose only content is the slot.** The slot rule dropped real
  requirements whose text mentions `{file}`, `{name}`, `{count}` or `<region>` as part of a
  sentence. A row is now a template row only when, with every slot removed, what is left is
  the bare scaffold of a requirement sentence ("System MUST", "Users MUST be able to") or
  nothing; a sentence that still states something is a requirement. A requirement whose text
  sits on the lines under its ID is a requirement. Spec Kit's `[NEEDS CLARIFICATION]` example
  rows and a filled default row with no slot are counted unless the document is a template.

- **Requirement-Anchors counted identifiers that are not requirements.** Whether
  the project "declares requirement IDs" now counts only FR, NFR, SC and REQ IDs in
  spec and requirement documents, not decision records, open-item or question lists,
  task lists, task IDs (T001), design elements (ARCH, MOD, SYS) or story, use-case
  and acceptance IDs (US, STORY, UC, AC); a configured
  `traceability.requirementPattern` is the definition. The evidence names the kind of
  identifier it counted and the kinds it did not. A task checkbox (`[ ]`) is no longer
  mistaken for a template placeholder. The anchors the scanner reads are unchanged.

- **Generated-Staleness read a draft status out of body text.** The draft pattern's
  lazy front-matter match could run past the closing `---` into the body, so a
  published template whose front matter says `status: final` and whose body quotes
  "Status: Draft / Approved" was reported as a draft. The status is read only from
  the front matter that opens the document or from a marker, and the evidence now
  names the file it found (`docguard.strict-by-default` FR-006).
- **Spec-Registry could report no check beside findings.** A specification with no
  Spec ID was a finding but not a check, so a baselined or waived finding left an
  empty result with no cause. Every detected specification now counts as examined.
- **Requirement-Anchors and Doc-Dependency evidence.** A template row such as
  "System MUST [capability]" no longer counts as a requirement; tooling
  configuration (`*.config.*`, rc and setup files) is no longer offered as the
  project's source code or as the `covers=` example; the fix says where a Spec ID is
  declared; requirement IDs in a form the scanner does not read (`FR-1`) are
  reported as `layout-not-recognized` with the `traceability.requirementPattern`
  setting that reads them.
- **Cross-Reference no longer tells a project to move its documents.** Where the
  documents live outside what it reads, the text names what it reads and the
  `docs.roles` mapping; a declared collection whose glob matches nothing is
  `needs-content`, not a layout DocGuard fails to read.

- **Generated-Staleness never saw the draft marker DocGuard writes.** It looked
  for `<!-- status: draft -->` or `status: draft` front matter, while every
  generator writes `<!-- docguard:status draft -->`, so a generated skeleton left
  in draft was not flagged (GST001) and a project whose only generated documents
  were drafts was reported as having none. Both spellings are read. Under
  `standard` this adds GST001 findings for a draft left unchanged beyond the
  staleness window (14 days by default).

- **`ARCHITECTURE.md` listed exit codes 0-3.** It now documents exit 4 (a check that
  had to decide did not: `--fail-on-inconclusive`, `requiredChecks`).

- **Releases are now published to the official MCP registry.** The listing at
  `registry.modelcontextprotocol.io` had been stuck at 0.40.5 because
  publishing there was a manual step. The release workflow's new
  `publish-mcp-registry` job publishes each release with GitHub OIDC (no stored
  secret), and the 10-minute sweep backfills the registry whenever its latest
  version is behind the released one, so v0.47.0 is listed by the first sweep
  after this lands. An unreadable registry publishes nothing
  (`docguard.release-readiness` FR-007).
- **`score` reads canonical documents kept outside `docs-canonical/`** (#625).
  A project that lists its documents in `requiredFiles.canonical` (for example
  under `docs/canonical/`) passed Structure, but docQuality reported every
  document as "file missing" and scored 0%, and ALCOA+ Original and Available
  said no canonical directory exists. docQuality now reads the same file the
  other categories read: a `docs.roles` mapping, the default path, or the one
  same-named entry of `requiredFiles.canonical`. ALCOA+ counts those documents,
  so Contemporaneous also checks their age. The suggestion's `fix --doc` names
  the role (`architecture`), not a path (`docguard.configured-canonical-paths`
  FR-001, FR-003, FR-004).
- **Guard checks the sections of those documents.** STR003 and STR007 skipped a
  canonical document that was not at its default path, so a relocated document
  missing a required section passed silently. Projects with this layout may see
  new STR003 warnings for sections that were never checked (FR-002).

### Budgets

`bytes:mcp:docguard_read_section` grew by 439 bytes on the `finding-channels`
section of DATA-MODEL, 107 over its 332-byte allowance. The section now
documents the `context` field that Security findings carry and the rule that a
`test-path` finding never counts toward failing a build (spec 097 FR-010).

Budget-Exempt: bytes:mcp:docguard_read_section — the finding-channels section documents the new Security `context` field (spec 097 FR-010)

Benchmark-Rebaselined: dev-generated-security-control — the fixture's literal named itself a placeholder, which Security no longer reports (spec 097 FR-010); a neutral secret-shaped literal replaces it and no metric moved
Benchmark-Rebaselined: dev-generated-security-defect — the fixture's literal named itself a placeholder, which Security no longer reports (spec 097 FR-010); a neutral secret-shaped literal replaces it and no metric moved

### Commits

- spec(097): strict by default (#637)
- docs: pin TestGuard 0.25.0 in the probe commands (#664)
- docs: say which labels must stay in English in the three READMEs (#647)
- feat(role): one agent-instruction document role (spec 094) (#633)
- docs: note the min-release-age caveat for npx testguard-cli and the Homebrew form (#638)
- chore: TestGuard 0.24.0, parallel and change-scoped probes (#627)
- maint: 2026-11-11 — score reads configured canonical docs (#625); claimspec re-pin (#619) (#626)
- [jules:test-gaps] cli/commands/mcp.mjs — two exports covered (#624)
- fix(release): publish each release to the MCP registry and backfill it (#623)

## [0.47.0] - 2026-11-10

### Added

- **mcp.market safety badge in the README.** mcp.market scans every server in
  the official MCP registry and graded DocGuard A (92/100) with no critical or
  high findings. The badge updates itself after each scan; the full report is at
  <https://mcp.market/is-it-safe/raccioly-docguard>.
- **The test chain follows TestGuard's dependency-closure and external-claims
  evidence** (`docguard.requirement-anchors` FR-045, FR-046). These fields come
  from a TestGuard evidence schema that is not yet released, so the reader is
  tolerant and legacy evidence keeps every verdict. When a record carries its
  import closure, a changed imported module makes the test `inconclusive`
  (`inputs-stale`, naming the file) and an `indeterminate` closure is
  `closure-indeterminate`. When the claims were supplied from outside the
  repository and no claims file is configured, DocGuard reads none and reports
  `re-verified` with reason `claims-not-compared`. A `re-verified` test that
  rested on something not checked now lists it in `notChecked` (JSON) and
  prints in yellow, so it is no longer indistinguishable from a full pass.

### Fixed

- **Installed Spec Kit extensions no longer raise ANC007**
  (`docguard.requirement-anchors` FR-044). `specify extension add` copies an
  extension's files into `.specify/extensions/`, and DocGuard's own extension
  carries tags that cite DocGuard's specs. In the project that installed it,
  `docguard anchors` reported four ANC007 findings it could not fix. Requirement
  anchors now skip `.specify/extensions/`, like an installed package. On four
  local projects that installed the extension, `docguard anchors` lost exactly
  those four findings each and nothing else; a guard A/B over 47 projects
  changed no finding.

### Commits

- feat(anchors): follow TestGuard dependency-closure and external-claims evidence (FR-045, FR-046) (#620)
- docs: add mcp.market safety-grade badge (A, 92/100) (#618)
- fix(anchors): skip files Spec Kit installed under .specify/extensions/ (FR-044) (#616)
- spec: re-anchor docguard.release-trend-gate onto main after the #614 squash merge (#615)
- spec(release-trend-gate): verified — SC-003 measured on the v0.46.0 release (#614)

## [0.46.0] - 2026-11-04

### Added

- **Every check ends in a verdict** (`docguard.verdict-contract`, spec 081,
  program issue #607).
  - Each validator result carries a closed `verdict`: `pass`, `fail`,
    `empty` (nothing to judge), `inconclusive` (could not decide), `blocked`
    (threw) or `skipped` (disabled or declared N/A). Its applicability gains
    `class` (`applicable`, `not-applicable`, `unknown`), and only a
    `not-applicable` check can be skipped.
  - Guard JSON adds a `verdicts` summary (counts and gaps). SARIF records
    blocked and inconclusive checks as tool execution notifications, with
    `executionSuccessful: false` when one is blocked. JUnit renders blocked as
    `<error>` and inconclusive or empty as `<skipped message>`. Text output
    prints a verdict line and the reason for every inconclusive check.
  - `guard --fail-on-inconclusive` exits 4 when a check could not decide;
    `ci --fail-on-inconclusive` blocks readiness (`CI_INCONCLUSIVE_BLOCKED`);
    the GitHub Action takes `fail-on-inconclusive`. Without the flag, exit
    codes are unchanged.

- **Required checks and evidence-based promotion** (`docguard.enforcement-ladder`,
  spec 083). `requiredChecks` in `.docguard.json` names the validators a
  project depends on: one that does not decide makes `guard` exit 4 and `ci`
  block, and only a reasoned N/A marker bypasses it (REQ001 when config
  disables a required check, REQ002 for an unknown key). `ci` history now
  records per-code counts and levels, and the new read-only `docguard policy`
  lists advisory codes this project's history shows are ready to promote and
  blocking codes that are noisy. In text output, a validator whose findings are all
  informational now shows an informational row (ℹ️), not a warning (⚠️),
  and still lists its findings.

- **DocGuard runs inside AWS AI-DLC as a plugin** (`docguard.aidlc-plugin`,
  spec 090). `extensions/aidlc/docguard/` is a third-party AI-DLC plugin, valid
  under AI-DLC 2.11.2's own validator, whose `docguard-guard` sensor runs at the
  code-generation and build-and-test gates. The new `docguard sensor --aidlc`
  speaks AI-DLC's sensor contract and passes when the work in progress
  introduced no drift compared with HEAD. Pre-existing warnings don't fail
  gates. A missing DocGuard is recorded as "could not run", never as a pass.
  Proven end to end through AI-DLC (clean, doc drift, code drift, missing
  tool); CI validates and builds the plugin with a pinned, checksum-verified
  AI-DLC release, and the release sync keeps its version equal to DocGuard's.
  Guide: `docs/guides/aidlc.md`.
- **AWS AI-DLC workspaces are read natively** (`docguard.aidlc-profile`, spec
  089). A new advisory AI-DLC validator re-checks, on every change, what
  AI-DLC verified once at its gates: traceability targets that no longer exist
  (AID001), GAP/ORPHAN rows left in completed stages (AID002), unit
  deliverables removed after the unit (AID003; git tells a later removal from
  the unit's own deletion), and unreadable records (AID004). DocGuard never
  writes AI-DLC files. COMPARISONS.md gains an AI-DLC section and corrects the
  Kiro row.
- **AI-DLC agent memory is governed** (`docguard.memory-governance`, spec 091).
  Guard reports AI-DLC learned rules and CodeKB files that name deleted paths
  or unused environment variables (MEM001, MEM002, advisory).
  `docguard memory --export aidlc` feeds AI-DLC the facts DocGuard verified
  (dry run unless `--write`), and `docguard memory --consolidate aidlc` groups
  repeated stage-diary entries and flags stale ones without writing anything.
  DocGuard never edits AI-DLC memory layers and never runs `aidlc`.
  A rule's path counts as gone only if git history once had it, and template
  placeholders (`<active-space>`) are never paths: a fresh AI-DLC project's
  stock `org.md` reports nothing.

- **What DocGuard tells authors to write is what its validators accept**
  (`docguard.authoring-contract`, spec 082). One registry
  (`cli/authoring-contract.mjs`) now holds each canonical document's sections.
  STR003, the Doc Quality score, `explain`, the `fix` prompts and the Spec Kit
  `docguard-fix` skill all read it. Before this, the skill and `fix` asked
  agents for sections STR003 does not accept, so an agent following
  DocGuard's guidance wrote documents that failed DocGuard: "Technology
  Choices" instead of Tech Stack, "Test Framework" instead of Test
  Categories, "Data Structures" instead of Entities. A round-trip test feeds
  every piece of guidance and every template back through the validators.
  New STR007 reports a section the active profile requires (the
  `enterprise-ai` profile's Risk Assessment and Threat Model, which nothing
  read before). It is informational by default.
- **Every document parser is fuzzed on every test run**
  (`docguard.validator-fuzz`, spec 088). `tools/fuzz.mjs` is a seeded,
  dependency-free fuzzer, and `npm test` runs it with a fixed seed. Each of 19
  text parsers must not throw, must answer the same twice, and must finish
  within time linear in its input. That covers requirement IDs, ADRs, AI-DLC
  stage progress, waiver metadata, headings, doc sections, covers lists,
  lifecycle status, API tables, HTML comments and `.docguardignore`.
  `npm run fuzz -- --cases 20000 --save` runs deep and keeps what it finds.
- **A release is compared with the previous release before it ships**
  (`docguard.release-trend-gate`, spec 087). A new `release-gate` job in
  `release.yml` runs the previous release's CLI and the candidate over the
  repository and the benchmark fixtures. It fails unless this section names
  every finding code whose findings changed, and any exit-code change. It also
  re-runs the budgets and the precision benchmark against the previous tag.
  Maintainer tooling only (`tools/release-ab.mjs`, `release-gate.json`); the
  package is unchanged.
- **DORA's documentation and AI capabilities, from the repository**
  (`docguard.dora-evidence`, spec 092). `docguard score --dora` maps facts
  DocGuard already computes onto DORA's eight documentation-quality survey
  items and its AI Capabilities Model:
  - doc and code agreement;
  - the doc lock;
  - Agent Readability;
  - runbooks;
  - commit size over the last 90 days;
  - what git tracks.

  Each item is labeled `deterministic`, `proxy` or `survey-only`. It is
  `null`, with a reason, when there is no evidence. The view is display-only,
  like ALCOA+. `docguard_docs_for_path` now gives each referencing doc's
  `lifecycle`, so agents can skip superseded docs. It also gives that doc's
  open findings when the AI-DLC sensor has cached a guard run for the current
  tree state.
- **Decision records are checked** (`docguard.decision-records`, spec 086). A
  new advisory Decision-Records validator reads ADRs (one file with
  `## ADR-NNN` sections, or one file per decision) and reports a missing or
  unknown status (DEC001), a link or index row naming no record (DEC002),
  one-way supersession (DEC003), a superseded status without a successor or
  the reverse (DEC004), an index that disagrees with its record (DEC005), and
  Spec Kit clarifications or AI-DLC `[Answer]:` tags left unanswered (DEC006).
  Disable with `"validators": { "decisionRecords": false }`.
- **The Spec Kit chain is checked end to end** (`docguard.upstream-coverage`,
  spec 085). For each feature, the Spec-Kit validator reports requirements no
  task or plan cites (SPK013), cited IDs the spec does not define (SPK014), a
  plan or task list that names no upstream (SPK015), and user stories with no
  `[USn]` task (SPK016). The codes are advisory by default and never change the
  exit code until a project promotes them with `findingSeverity`; ranges,
  sub-IDs, IDs qualified by another spec, and IDs in code spans are handled.
  A requirement ID after a document name counts as that document's only for
  requirements documents (REQUIREMENTS, PRD, SRS, BRD): "TEST-SPEC, CHANGELOG
  (FR-007)" in a task still cites the spec's FR-007.

- **Every suppression can name an owner and an end date** (`docguard.accountable-suppressions`,
  spec 084). Inline pragmas, validator and section N/A markers and
  `.docguardignore` reasons accept trailing `owner:` and `expires:` tokens, and
  `.docguard.json` ignore arrays accept `{ pattern, reason, owner, expires }`
  objects. An expired suppression of any kind stops suppressing.
  `suppressions.requireOwner` (IGN004) and `suppressions.maxDays` (IGN005)
  make waivers accountable; `docguard ignore --owner` filters by owner. Forms
  without the new tokens read exactly as before.

### Changed

- **The Doc Quality score now asks for the same sections as STR003**
  (spec 082). For a project without a database (`needsDatabase: false`) or
  environment variables (`needsEnvVars: false`), it no longer counts the
  Entities or Environment Variables section, whether the document has it or
  not. Across 45 local projects, 3 Doc Quality scores moved by 2 points:
  two rose and one fell, where the exempt sections were present. No total
  score, grade or exit code changed.

- **DocGuard's own CI keeps its history between runs** (Recipe 4b, spec 083).
  Every CI run restores the `.docguard/history.jsonl` that main saved, records
  one more entry, and runs `docguard policy` on it. Only a push to main saves
  the history, so a pull request never writes what main reads. Until now each
  runner started empty, and `policy` could never recommend a promotion here.
- **`docguard fix` has tests for its JSON, history, write and prompt modes**
  (`tests/fix-apply.test.mjs`, contributed by the scheduled test-gap task).

### Fixed

- **FRS005 counts only DRIFT comments that Drift would log**
  (`docguard.calibrated-finding-channels` FR-022). It counted any added line
  containing `DRIFT:`, so a `// DRIFT:` inside a test's string fixture asked
  for a DRIFT-LOG review. It now uses Drift's own file and comment rules, and
  reads file names from the diff with fixed prefixes. A hermetic A/B over 47
  local projects changed no finding or exit code.

- **A long line full of HTML comments no longer stalls guard** (spec 088).
  The comment reader re-masked the rest of the line's code spans for every
  comment, so its time grew with the square of the comment count. One 265 KB
  line with 3,333 `docguard:section` comments took 9.7 s, and now takes under
  1 ms. Output is unchanged: a differential run over 590,732 lines found no
  difference. Docs-Sync, requirement parsing and instruction pointers all read
  through it.

- **A git call that fails is a gap, not a finding.** On a loaded machine
  `git check-ignore` could fail to spawn, and PSR002 then reported every
  unresolved pointer at high confidence; a failed `git grep` at HEAD could
  make REF001 report a documented symbol as removed. Shared git helpers now
  retry a transient spawn error once, then record the failure on the
  validator that was running. PSR002 and REF001 withhold what git could not
  answer and say how much. Because one failed call can leave shared inputs
  incomplete for every check (a fault-injection run turned 288 TRC004 into
  476 on one project), every absence claim (a missing pointer, symbol, test,
  link, source, revision or implementation evidence) is withheld while any
  gap stands, and the checks it affected report `inconclusive`. Private git
  calls in Document-Lifecycle, Spec-Registry, revision anchors, doc locks and
  task evidence now record gaps too; Document-Lifecycle reports a gap as
  `partial` instead of DLC003. `--update-baseline` refuses to freeze a run
  with a gap, so withheld findings cannot drop out of the baseline.

### Budgets

The `docguard_docs_for_path` MCP response is 612 bytes larger than in 0.45.2,
over its 489-byte allowance. 36 bytes are the new `docs` map (spec 092); the
rest is reference text the tool returns, because TEST-SPEC names
`cli/findings.mjs` in one more row.

Budget-Exempt: bytes:mcp:docguard_docs_for_path — 36 bytes are spec 092's docs map; the rest is one more TEST-SPEC row naming cli/findings.mjs, returned as reference text

### Commits

- spec: re-anchor 083 onto main after the #610 squash; refresh registry (#611)
- Pre-0.46.0: re-anchor 081–092, bring in #609, CI keeps its history, 083 verified, FRS005 precision (#610)
- DocGuard × AI-DLC program: verdicts, enforcement ladder, AI-DLC plugin, DORA evidence, authoring contract, release gate, fuzzing (specs 081–092) (#608)

## [0.45.2] - 2026-11-02

### Changed
  Requirement-anchor links that "lost their code" (ANC003), a stale spec
  registry (SPR001), checked tasks without annotations (SPR006) and asset
  paths covering no file (SPR009) are withheld the same way: on DocGuard's
  own repository, a failing `git ls-files` had produced 25 ANC003 and one
  SPR001 before this.

- **GitHub Actions pins move to their latest patch/minor releases** (#604).
  CI, release and the published `action.yml` now run `actions/setup-node`
  v7.1.0, `actions/upload-artifact` v7.0.2, `actions/download-artifact`
  v8.0.2, `actions/setup-python` v7.1.0, `pypa/gh-action-pypi-publish`
  v1.14.3, `google/osv-scanner-action` v2.7.0 and `websec-validator` v0.22.3.
  The CI workflows that `docguard init` and the Spec Kit extension generate
  pin the same setup-node and upload-artifact releases. Every commit SHA was
  checked against its official release tag before it was recorded as reviewed.

### Fixed

- **Counts are read whole, and only when they are counts**
  (`docguard.consumer-report-precision`, #593, #594, #596).
  - `1,183 checks` was read as `183 checks`, and `docguard fix --write` would
    have rewritten a correct number. Every count pattern now reads thousands
    separators. The fix rewrites either spelling of the stale number and keeps
    the document's digit grouping.
  - A count no longer starts inside an identifier, a version or a ratio.
    `FR365 tests`, `FR-365`, `#365` and `v3.65` are not test counts.
  - `400 cases across 20 test files` is no longer a claim of 20 test cases.
    Counts of test files, suites, modules and runs are not compared with
    declared cases, while `20 test cases` still is.
- **SPK010 no longer says a git-ignored file was "never changed"** (#597).
  Git cannot observe an ignored, untracked file such as a local diagnostic
  receipt, so its absence from the feature's history proves nothing. A
  tracked file is still reported, even under an ignore rule.
- **DSP001 reads the overlap where the document names the file** (#598).
  The removed-token overlap was computed over the whole document. A test file
  named once in an inventory table was therefore paired with common words
  from unrelated sections, and from other rows of the same table, which
  blocked `guard --fail-on-warning`. It is now counted in the smallest
  section holding the reference, without the table rows that name other
  files.
- **Auth middleware behind a path the router reader cannot read no longer
  marks every route as protected** (#595, found by the Jules bug-hunt
  routine). `router.use(API_PREFIX, requireAuth)` covers an unknown scope, so
  it is now recorded in `scan.unresolved`. A `use()` whose middleware is not
  auth records nothing.
- **The anchor-cache tests pass on CI** (#599). They asserted an enabled
  cache, but the cache turns itself off whenever `CI` is set.
- **The unreadable-git test accepts the CI runners' newer git wording**
  (`docguard.unreadable-git-metadata`). The runners' git now reports
  `gitfile does not point to a valid repository` where it used to say `not a
  git repository`. DocGuard already reported git's own first line; only the
  test pinned the old text. Test-only.

### Commits

- chore(deps): bump the all-actions group with 8 updates (#604)
- chore(deps): bump @babel/parser (#603)
- chore: re-anchor spec 080 to main after the squash merge of #601 (#602)
- maint: 2026-11-01 — spec 080 implementation outcomes (verified) (#601)
- fix: counts, SPK010, DSP001 and router auth say only what they can prove (spec 080) (#600)

## [0.45.1] - 2026-10-16

### Changed

- **The CI test runtime budget checks each test, not the suite total**
  (`specs/051-release-cut-green`, FR-007 revision).
  - **Why the total failed.** The 465-second total had been raised three
    times. Across 445 recent CI jobs, identical code ran 188–369 seconds: the
    spread is one speed factor per runner, not the code. The total also missed
    the class it exists for. Test files run about 2.8 at a time, so a test that
    gains 165 seconds (PR #328) adds about 59 to the wall clock. Replayed on
    all 445 jobs, the 465-second total caught none of those runaways.
  - **The new check.** `tools/suite-runtime-budget.mjs` reads the suite's TAP.
    It divides every top-level test by the run's speed factor, measured
    against `tools/suite-runtime-reference.json`, and fails any test over
    `TEST_CEILING_MS` (100 seconds at reference speed).
  - **Measured.** It passes all 445 recorded jobs: the slowest normal test is
    56.9 seconds at reference speed, 1.76× below the ceiling. It catches a
    165-second runaway in one test in all 445, whether the runaway scales with
    the runner or not.
  - **Unaffected by growth.** Adding tests does not change the check.
  - **Reported, not gated.** The suite total goes to the log and the job
    summary.
  - **TAP artifact.** Each leg uploads its TAP as `test-tap-node-<version>`,
    the input for refreshing the reference.

### Fixed

- **Five validator defects reported against 0.45.0** (`specs/079-doc-validator-fidelity`,
  issues 584–588). Four remove false statements; one stops a blank template
  from scoring as finished.
  - **ENV001 and ENV002 match headings as STR003 does** (FR-001). `## Setup steps`
    and `## Environment variables` were "missing" although sentence case passed
    STR003. Both validators now use `docHasSection`: any case, section
    numbers, synonyms (`Getting Started`, `Env Vars`). The generic synonyms
    `Environment` and `Configuration` now name a section only as the whole
    heading (or followed by `Reference`, `Variables`, `(.env)` …), for STR003 and
    `generate` too: `## Configuration Files` and `## Production environment`
    no longer satisfy Environment Variables.
  - **A brace pattern documents the files it expands to** (FR-002).
    `` `src/tests/{alpha,beta}.test.ts` `` and `` `foo.{test,spec}.ts` `` expand
    one level (at most 64 paths) in DDF002 and `docguard diff`; a missing
    expansion is reported by its expanded path; spaces after the commas are
    ignored. A brace glob (`src/**/*.test.{js,jsx}`) is one pattern matched as
    a union; in a documented glob `?` is one character and `**/` also matches
    no directory (`src/**/*.test.js` documents `src/a.test.js`).
  - **DDF001 reads negation over a list and removal verbs** (FR-003–FR-005).
    `no CDK, Terraform or Pulumi stacks`, `We removed Terraform`, `migrated off`,
    `was replaced by` no longer count as documenting the technology, and a
    Revision History, Changelog or Release Notes section is not read as a
    Tech Stack claim (a `#` line in a code fence is not a heading).
    `replaced MySQL with PostgreSQL` keeps PostgreSQL live, and so do sentences
    that only look negated: `No Docker, Express serves the API`, `Removed all
    Redis keys`, `No changes to PostgreSQL, Redis or Express`, `No Docker or
    Redis caches sessions`, `We dropped Redis support`.
  - **An unedited scaffold is reported and not scored as readable**
    (FR-006–FR-009). New warning STR006: a canonical document that holds
    nothing beyond the template `init` wrote it. Its docQuality checks all
    fail, ALCOA+ Legible is a gap, and Machine markers does not count it. A
    one-document project with a blank template scored docQuality 100%; it now
    scores 0%. A placeholder owner or status alone is not reported
    (`generate --plan --write` leaves both); a reasoned
    `<!-- docguard:section … n/a — reason -->` marker owns the document. A
    document `docs.roles` remaps is compared with its role's template.
  - **The word `constructor` no longer makes readability `NaN`** (FR-012). The
    syllable counter read `Object.prototype.constructor` from its exception
    dictionary, so DQ004 and DQ005 fired on any document containing the word.
    Every dictionary indexed by outside input is now null-prototype:
    `docguard explain constructor`, `docguard hooks --type constructor` and
    `docguard agents --agent constructor` no longer fail inside, `init --with
    toString` is an unknown scaffolder, and an MCP `tools/call` named
    `constructor` is an unknown tool. A Django REST Framework viewset whose base
    is named `constructor` no longer crashes `generate --plan`.

- **A living spec reviewed long ago can complete its maintenance again**
  (`specs/028-completion-revision-anchoring`, FR-008–FR-010). Completion
  reconciles from the spec's recorded revision, and `reconcile` read that
  range's whole patch in one Git call capped at 5 MB. Spec 028's own
  maintenance, recorded 83 commits before 0.45.0, was BLOCKED ("Patch exceeded
  its byte budget") with no way forward. A range whose single read overflows
  or times out is now read again in batches of changed paths, each under the
  same 5 MB budget (a rename's two paths together, every path literal), keeping
  only each file's derived links between batches. Coverage is complete and the
  classifications match one unbounded read; `range.batches` reports the reads.
  The range from spec 028's recorded revision (763 files, 7.2 MB) now
  reconciles in 4 batches. A range past every bound (one file's patch over
  5 MB, 64 MB in total, two minutes, or the 5,000-file inventory) stays
  BLOCKED and names the bound or the file.
- **`specs complete --since` no longer skips reviewed history silently.** With
  a recorded revision, `--since` replaced it unconditionally, so a newer ref
  dropped the commits in between from reconciliation and the outcome recorded
  nothing about it; `--help` described the flag as used only when no revision
  is recorded. The same or an older ref is accepted. A newer ref on `HEAD`'s
  history is accepted only when the recorded range is BLOCKED by a budget even
  in batches, and the outcome then records `narrowedFrom` (`revision`,
  `since`, `skippedCommits`, `reason`) in the registry, and the spec's outcome
  line says `Not reconciled: <revision>..<ref>`. Any other `--since` — newer
  over a reconcilable range, unrelated to the recorded revision, or with a
  recorded revision that does not resolve (which names `specs reanchor`) —
  blocks with SPC006 and writes nothing. A spec-text amendment alone still does
  not qualify a living spec for maintenance; the source, test or canonical
  change that implements it does.

### Commits

- chore: re-anchor spec 079 to main after the squash merge of #590 (#591)
- chore: spec 079 implementation outcomes (verified) (#590)
- fix: validators agree on headings, braces, negation; blank templates not scored as finished (spec 079) (#589)
- [jules:test-gaps] cli/precision-evidence.mjs — two exports covered (#583)
- chore: maintenance outcomes for specs 028 and 051 (#580, #579) (#582)
- chore: review docs after specs 070-078; tag ci-reproducibility with its spec (#581)
- fix: reconcile over-budget ranges in batches; --since never skips silently (spec 028) (#580)
- fix: CI runtime budget is a per-test ceiling at reference speed (spec 051 FR-007) (#579)

## [0.45.0] - 2026-10-13

### Added

- **Requirement anchors: a tag now points at the code under it, not the whole
  file** (`specs/070-requirement-anchors`, user story 1).
  - **Scope by position.** A tag anchors to the narrowest scope its position
    allows:
    - a tag in the file's leading block covers the whole file;
    - a tag directly above a function, class, method or top-level variable
      covers that symbol, by qualified path (`Cart.total`, `Server.Run`);
    - a tag inside a function body, or above another top-level statement,
      covers that statement;
    - a tag above an Express-style registration covers the route
      (`route:POST /login`);
    - a tag inside a Python docstring covers the docstring's owner.

    A file header sitting directly above a declaration stays file-scoped and
    is reported ambiguous, never silently reinterpreted.
  - **`docguard anchors` and the `docguard_anchors` MCP tool.** Both list every
    link, with the tier that placed it:
    - Babel for JS/TS;
    - one batched `python3` run for Python;
    - a string-aware, self-checking pattern lexer for Go, Rust, Java, Kotlin,
      C#, PHP, Ruby, Swift, C and C++;
    - file tier for YAML and shell.
  - **Opt-in for guard.** Guard reports anchors only once a project opts in
    (`anchors.enabled`, or the anchor lock that the next story adds):
    - **ANC007**: a tag cites a requirement nobody declares;
    - **ANC010**: a file was read below its exact tier.

    Projects that have not opted in see no new findings.
- **Reviewed requirement links turn suspect when the code or the requirement
  changes** (`specs/070-requirement-anchors`, user story 2).
  - **Lock.** `docguard anchors accept` records a review in a committed
    `.docguard-anchor-lock.jsonl`, one link per line so reviews on two
    branches merge with `merge=union`.
  - **Accept rules.** An accept:
    - is bound to the exact fingerprints it saw, so a later change flags
      the link again;
    - records the fingerprints it replaced;
    - needs a reason of 10–500 characters;
    - needs `--bulk` for more than one link;
    - refuses when a file changed during the run.
  - **Adoption.** `--baseline` stamps every link as baselined, never as
    reviewed, and the baselined share is reported. `--remove` deletes an
    entry.
  - **Guard findings:**
    - ANC001: a link whose code changed (formatting, comments and line moves
      do not count);
    - ANC002: a link whose requirement text changed (whitespace does not
      count);
    - ANC003: a reviewed link whose tag is gone;
    - ANC005: an unreadable lock, which fails;
    - ANC008: a tag citing a retired requirement;
    - ANC009: two different lock lines for one link after a merge.
  - **What DocGuard does not do.** It edits `.gitattributes` only with
    `--gitattributes`, and it authenticates nobody. CI recipe 3f shows how
    to require human review of the lock through CODEOWNERS.
- **A reviewed link fails guard only where the signal is proven**
  (`specs/070-requirement-anchors`, user story 3).
  - **Policy.** Under `anchors.failOn: reviewed-exact`, ANC001 and ANC003
    are errors for links that:
    - someone accepted as reviewed (never merely baselined);
    - sit at symbol, statement or route scope;
    - were read by Babel or python3's `ast`.

    Every other anchor finding warns, and a requirement-text change never
    fails.
  - **How the default was chosen.** `tools/anchor-churn-replay.mjs`
    replayed 150 commits of this repository: 1,058 flags, all from commits
    that changed code, none from formatting-only ones. `reviewed-exact` is
    therefore the default, and a test keeps the shipped default equal to the
    committed evidence.
  - **Completion.** `specs complete` no longer counts the completing spec's
    own failing anchors toward SPC007; it lists them with their accept
    commands.
- **A renamed or moved function keeps its review**
  (`specs/070-requirement-anchors`, user story 4).
  - **Moved.** The anchor fingerprint leaves out the symbol's own name, so a
    function renamed or moved with an unchanged body is reported as moved,
    not lost and unreviewed. The next accept rewrites its lock key.
  - **Lost.** Two identical candidate bodies, or a changed body, leave the
    old link lost (ANC003). DocGuard does no similarity matching.
- **See what else an anchored change may affect**
  (`specs/070-requirement-anchors`, user story 5).
  - **What is listed.** When an anchored function's code changes,
    `docguard anchors` lists the anchored links in files that:
    - import that file and use the changed name (named, default or
      `ns.name`);
    - sit one import further, at low confidence.

    Hub modules are excluded, and more than `anchors.fanOutLimit` files
    collapse into a count. It is advisory only.
  - **Shared walk.** The reverse-import walk and hub rule moved from the
    `impact` command into `cli/scanners/import-graph.mjs`, so `diff --since`
    and ripple share one implementation; `impact`'s output is unchanged.
  - **Edge names.** Import-graph edges now record the names each import
    binds.
- **Requirement anchors: the tests of a changed requirement need
  re-verification** (`specs/070-requirement-anchors`, user story 6).
  - **Listed.** Under each link whose code changed, `docguard anchors` names
    every test that cites the requirement, as `⊢ test` lines and `tests[]` in
    JSON.
  - **Re-verified from saved TestGuard evidence.** A test is re-verified only
    when all of these hold:
    - the evidence revision carried the anchored code at today's fingerprint;
    - a claim names the requirement as `req:<spec-id>#<requirement-id>` (the
      structured `source.ref` TestGuard validates);
    - the test defended that claim;
    - every fault was killed, with the claim, targets and defenders unchanged
      since the probe.
  - **Inconclusive.** An unreadable, provisional, foreign-revision or stale
    report is inconclusive, never re-verified. A claim that names the
    requirement by file path gets the `req:` form to write.
  - **Reads files only.** DocGuard reads `anchors.testguard.evidence` and
    `anchors.testguard.claims` and never runs a test or TestGuard.
  - **ANC002 data.** Requirement-side findings now carry `scope` and
    `reviewedState`, like ANC001.
- **Requirement anchors: code that implements no requirement**
  (`specs/070-requirement-anchors`, user story 7).
  - **`docguard anchors --orphans`** lists each exported or top-level function,
    class, struct, enum or top-level method that no tag anchors, once, in file
    and line order. It reads under `anchors.orphanPaths` or the current specs'
    `scope.sourcePaths`; `--spec` narrows to one spec. Each language keeps
    its own idea of private: `_name` in Python, lowercase in Go, Rust without
    `pub`, `static` in C.
  - **`docguard anchors disposition`** records why one implements no
    requirement (`derived`, `dead` or `infrastructure`, with a 10–500
    character reason) in the anchor lock. `--file … --bulk` covers a file,
    and `--remove` deletes one. A disposition whose symbol is gone is listed
    as stale. No requirement text is proposed and no model is called.
  - **Granularity.** `score` and `trace` report links by scope and tier as
    information, once a project has opted in.
- **`docguard trace --matrix` exports the requirement → anchor → test chain**
  (`specs/070-requirement-anchors`, user story 8).
  - **CSV.** Fixed, documented columns: requirement, fingerprints, spec state,
    file, anchor, scope, tier, link state, review revision and date, and the
    test with its status. Rows are in UTF-8 byte order, quoted per RFC 4180,
    and a cell that could run as a spreadsheet formula gets a `'` prefix.
  - **ReqIF 1.2.** `--format reqif` holds requirements, anchors and tests as
    spec objects, with `implements` and `verifies` relations, hash-stable
    identifiers and a fixed creation time, so two runs give the same bytes.
  - **Output.** `--spec` keeps one spec. `--out` (or `--output`) writes
    through the safe write, which backs up an existing file.
- **Requirement anchors read StrictDoc and OpenFastTrace tags**
  (`specs/070-requirement-anchors`, user story 9).
  - **Opt in.** `anchors.import: ["strictdoc", "openfasttrace"]` reads
    `@relation(REQ-1, scope=function)` and `[impl->dsn~name~3]` tags as
    anchors to the requirements `anchors.importMap` names, so existing tags
    gain content-based suspect detection without being rewritten.
  - **Findings.** An unmapped ID is ANC007. Native and imported tags for
    different requirements on one symbol are ANC006. An OpenFastTrace tag
    behind the mapped revision is an outdated, code-side suspect (ANC001,
    `cause: "oft-outdated"`).
  - **Cache.** The import settings are part of the anchor cache's identity,
    so editing the map is never answered from the cache.
- **Requirement anchors: provably deterministic fingerprints, and an opt-in
  tree-sitter tier** (`specs/070-requirement-anchors`, user story 10).
  - **Golden fixtures.** The golden set covers all 13 languages the anchors
    read. Python `ast` values are recorded for 3.11 through 3.14, because
    they differ between versions. Any change to a fingerprint fails the
    suite until the algorithm version is bumped. An entry stamped under an
    algorithm this DocGuard does not compute is unverifiable, never suspect.
  - **Oracle.** A CI-only job (`tools/anchor-oracle`) measures the pattern
    tier against tree-sitter on a vendored corpus of idiomatic code and the
    anchor fixtures. It fails when a high-confidence language disagrees on
    more than 1% of declarations. Every package in it passes the dependency
    vetting recorded in `VETTING.md` (Kotlin's and Swift's grammars do not,
    so those languages have no oracle). It installs from a lockfile with no
    install scripts, and nothing in it ships.
  - **Tree-sitter tier.** `anchors.treeSitter.artifacts` lets tree-sitter
    refine the span and exact fingerprint of each pattern-tier symbol in Go,
    Rust, Java, C#, PHP, Ruby, C and C++, keeping keys and floors unchanged.
    Only files matching the hashes in
    `schemas/docguard-anchor-treesitter.manifest.json` load. They are staged
    under `.docguard/ts/` and parsed in a child process with no environment,
    never through `node_modules`. Anything missing or mismatched is ANC010,
    and the pattern tier answers.
  - **Pattern tier fixes the oracle found.** These are:
    - Ruby `Const = Struct.new … do` class bodies;
    - Java compact constructors, and annotation elements with defaults;
    - C# expression bodies that span a switch expression;
    - C functions returning `struct x`;
    - C++ inline namespaces, user-defined literal operators, and
      `= delete` / `= default` members.

    On the corpus, every measured language agrees 100% with tree-sitter.
  - **Explicit scope wins.** `{scope=symbol}` in a file's leading comment
    block now anchors the declaration below, as ANC006's advice says. A tag
    inside a `switch` case anchors its statement.
  - **Cache identity.** The anchor cache is keyed by the resolver code and the
    requirement patterns too, so an upgrade or a custom
    `traceability.requirementPattern` is never answered with stale anchors.
- **DocGuard's own requirement tags name their scope.** Every tag that sat
  below an import, inside a function, or in a header directly above a
  declaration now says `{scope=file}`, `{scope=symbol}` or
  `{scope=statement}`. `docguard anchors` on this repository reports no ANC006
  or ANC007, and every link is reviewed or baselined.
- **Release-managed values no longer make requirement links suspect**
  (`docguard.volatile-anchor-lines`). A version string your release tool
  rewrites used to turn every link over its file suspect on every release.
  Mark the line with a `# docguard:volatile` comment:
  - Whatever lies wholly on the marked line is fingerprinted as a placeholder,
    at every tier, so the value can change and the link stays current.
  - Adding or removing the marker is itself a change that a reviewer sees.
  - A file with no marker fingerprints exactly as before.
  - An anchor made only of marked lines is listed as ANC011 by
    `docguard anchors`, never by guard.

  DocGuard marks its own two release-managed lines (`action.yml`,
  `extensions/spec-kit-docguard/extension.yml`), so a release cut leaves
  every anchor as it was.

### Changed

- **The doc lock's fingerprinting moved into a shared module.** It now lives
  in `cli/scanners/fingerprint.mjs`, byte for byte, as `doclock-v0`; every
  accepted section stays current.
  - Covered Python symbols are read in one `python3` run per check instead of
    one per symbol.
  - Member paths resolve at any depth (`Outer.Inner.method`,
    `outer.helper`).
- **Requirement definitions carry their whole `block`.** Every line of a list
  item, heading or paragraph is included, so a requirement fingerprint sees
  every line. `text` stays the first line.

### Fixed

- **Ten TestGuard faults that could not be injected are re-pointed.** TestGuard
  injects a fault only when its `find` text occurs exactly once in its file.
  Ten faults in `testguard.claims.json` matched zero or two times, so their
  claims were weaker than they read. The scanner refactors of 2026-10-10
  (#530, #532–#535, #537, #538) moved or duplicated the lines they pointed at:
  - FALLBACK-LANGUAGE-COVERAGE-IS-PARTIAL F8, F20;
  - PYTHON-EXTRACTION-IS-ACCURATE F1, F19, F28;
  - JS-TS-EXTRACTION-MATCHES-TRUTH F2, F4, F18, F30;
  - GENERATED-DOCS-PASS-OWN-CHECKS F37.

  Each now targets the code that implements the behaviour its description
  names, and every fault in the file matches exactly once. Test-only: no
  shipped behaviour changes.

- **Two `docguard watch` tests no longer race the watcher's output**
  (`docguard.watch-deterministic` FR-004). Each waited on an earlier or weaker
  marker than the line it then asserted, so a slow runner could read the
  header before the next line arrived (CI run 38300989325). Both now wait on
  the pattern they assert; the block passed 10 sequential and 3×4 concurrent
  runs. No sleep added.

- **A quoted `<!--` no longer hides the rest of a spec**
  (`docguard.quoted-comment-openers`). A requirement line that quoted an HTML
  comment opener in backticks, such as ``- **FR-001**: Strip the `<!--`
  marker``, opened a comment that never closed, so every requirement after it
  was dropped without a word: traceability under-counted and tags citing them
  read as citing nothing. Agent instruction files had the same gap for doc
  pointers. A `<!--` inside an inline code span is now text, and real HTML
  comments still hide what they hold. No requirement or pointer on this
  repository changed. Found by the TODO-parsing session (spec 073).

- **Kotlin routes built from a string template are no longer reported at a
  guessed path** (`docguard.go-spring-rails-routes` FR-006). `"\\$v"` (a
  backslash, then the template `$v`) and a raw `"""\$v"""` string (no escapes)
  were read as literal text; both are now templates, so the route is omitted.
  An escaped `"\$v"` stays literal. Found by Jules (#566).

- **A tag quoted inside a string is no longer requirement evidence.** The
  implementation-evidence scanner read `// @req FR-012` inside a help string
  (`cli/commands/explain.mjs`) as a tag. It now reads real comments only, in
  every language it can lex, and quote-aware `#` comments in YAML and shell.
  - **What changes on DocGuard itself.** Four implementation-evidence
    entries that 0.44.3 recorded disappear. Each came from a `/*` inside a
    string (a glob) that the old regex took for the start of a comment,
    swallowing the code after it:
    - `cli/commands/trace.mjs` for `docguard.doc-ownership-map#FR-004`,
      `docguard.mcp-doc-tools#FR-003` and `docguard.output-ux#FR-009`;
    - `cli/findings.mjs` for `docguard.ignore-reasons#FR-005`.

    The spec registry's projection changes accordingly. Guard output is
    otherwise unchanged against 0.44.3 on this repository and on the
    projects in the release gate.
- **A Python interpreter upgrade no longer reads as a code change in the doc
  lock.** A `python-ast` mismatch whose code is unchanged since the reviewed
  revision, re-read with today's interpreter, is now unverifiable instead of
  DLK001.
- **`specs complete --write` no longer rolls back on deviations given out of
  order** (`specs/028-completion-revision-anchoring`, FR-007). Two
  `--deviation` values not already sorted failed with "File transaction
  rolled back: completed registry does not match the resulting repository":
  completion recorded them in the order given, and the projection that
  validates the write sorts them. The same mismatch could hit:
  - deviations that differ only in whitespace, deduplicated before
    normalization;
  - evidence paths whose code-unit and `localeCompare` orders differ, such as
    `README.md` next to `cli/…`.

  Completion now builds its outcome with the projection's own
  `canonicalOutcome`. The spec's outcome line and the plan's evidence list use
  that order too, and the bound of 20 counts distinct deviations. Recorded
  outcomes are unchanged: the registry already stored them in this form.
- **A multi-line import is now an import-graph edge** (`specs/076-js-import-edges`).
  JS/TS imports were read by one pattern whose clause stopped at the end of a
  line, so `import {\n  a,\n  b,\n} from './x.mjs'` (Prettier's style for any
  long import) produced no edge. They are now read from the Babel syntax tree:
  - import declarations of any shape and length, `import type` included;
  - re-exports with a source (`export * from`, `export { … } from`), which load
    their module as an import does and were never read;
  - `require()` and TypeScript `import x = require()`;
  - `import()` and TypeScript or JSDoc `import('…')` type references, still
    dynamic edges outside cycle detection.

  Text that only spells an import, in a string, a template literal or a line
  comment, is no longer an edge. A file the parser cannot read falls back to a
  pattern whose clause spans lines but never a statement. The names each edge
  binds come from the same parse, so a comment inside a multi-line clause no
  longer drops a name from requirement-anchor ripple.
  - **What changes for adopters.** Every consumer of the graph sees the new
    edges: the Architecture validator's cycle (ARC002) and layer checks
    (ARC001, ARC003), the module diagram, `diff --since` indirect docs, the
    symbol map ranking and requirement-anchor ripple. A project whose
    multi-line imports or re-exports close a cycle or cross a declared layer
    gets that finding for the first time, and a committed module graph that
    gains an edge reports GST002 until `docguard sync --write` redraws it.
    ARC findings now carry the `parserTier` of the files they cite. A JS/TS
    file read by the fallback makes Architecture `partial` (`js-parse-failed`,
    or `js-parser-unavailable` without `@babel/parser`), and a missing parser
    also makes the module graph `partial`.
  - **What changes on DocGuard itself.** On the code at c9934dd the graph
    gains 61 edges and loses 2: 15 in `cli/`, 29 in `tests/` and 17 re-exports
    in an agent-context benchmark fixture. In `cli/`, 13 multi-line imports and 2 re-exports become edges, and the 2
    edges that `cli/feedback-fixture.mjs` drew from the test-file source it
    writes into a template literal are gone. Guard reports no Architecture
    finding before or after, and the module-graph section of
    `docs-canonical/ARCHITECTURE.md` is unchanged.
- **A file is no longer "named" by a longer file name that ends with it**
  (`specs/075-whole-token-doc-references`). The matcher that `trace --reverse`,
  `diff --since` / `impact` and the `docguard_docs_for_path` MCP tool share
  found a file's path or basename anywhere in a doc line, so a doc naming
  `src/hub.mjs` was reported as describing `src/b.mjs`. `impact` then listed it
  as directly affected when `src/b.mjs` changed, and as indirectly affected
  (`via: 'src/b.mjs'`) when anything `src/b.mjs` imports changed.
  - **Whole tokens.** A path or basename now matches only when no file-name
    character (ASCII letter or digit, `_`, `-`, `.`, `$`, `+`, `@`) sits
    against it on either side; a sentence period still ends it. So
    `test.mjs` is not named by `impact.test.mjs`, `config.js` by
    `config.json`, or `index.ts` by `index.tsx`. `/`, whitespace, Markdown
    punctuation and Chinese, Japanese or Thai prose are edges, so
    `src/b.mjs`, `**b.mjs**`, `[b.mjs](src/b.mjs)`, `b.mjs:12` and
    `参见b.mjs文件` still match, with the same kind.
  - **Doc-to-doc blast radius.** A changed `SPEC.md` no longer flags the
    docs that mention only `TEST-SPEC.md`.
  - **What changes on DocGuard itself.** Over its 624 tracked code files, 66
    of 894 doc-line references disappear, each a name inside a longer one
    (`guard.mjs` in `docguard.mjs`, `git.mjs` in `shared-git.mjs`,
    `server.js` in `server.json`); none is added. On four other local
    projects, one of 1,514 disappears, also a name inside a longer one.
- **The nudge hook, Docs-Sync and Diff-Suspicion name a file only by a whole
  name** (`specs/077-whole-token-sibling-matchers`). Three matchers that spec
  075 left out still found a name anywhere in a document.
  - **Nudge hook.** Editing `src/config.js` no longer nudges the agent about a
    document that names only `tsconfig.json`. The edited file's basename must
    appear as a whole file name, by the same rule as `trace --reverse`.
  - **Docs-Sync (DSY001, DSY002) — adds warnings.** A route or service counts
    as documented only when a canonical document names its module name (the
    file name without its extension) as a whole word. `users`, `user-service`
    and `superuser` no longer document `user.js`, and the word "routes" no
    longer documents every Next.js `route.ts`. A period is an edge, so
    `user.getById`, `app.routes.user` and `user.js` still do. On 12 local
    projects (773 route and service files), 47 warnings become 61. Each new
    one is a file no document names: 11 Next.js route handlers whose documents
    say only "API routes", and 3 services named only inside a longer
    identifier (`exportRetention` in `exportRetentionDays`). After a blank
    `init --skip-prompts`, a Next.js project now gets DSY001 for each route
    handler until a document names it; `generate --plan --write` does.
  - **Diff-Suspicion (DSP001).** A `path` reference is the whole path, so a
    document naming `othersrc/a.mjs` is no longer paired with a change to
    `src/a.mjs`.
  - **What changes on DocGuard itself.** Guard findings are unchanged. The
    nudge stops firing for 12 tracked code files that documents name only
    inside a longer file name (`cli/commands/sync.mjs` was matched by
    `schema-sync.mjs`). Across 41 other local projects, guard findings go
    from 2,500 to 2,514: the 14 DSY warnings above, and nothing removed.
- **Docs-Sync counts only names a reader sees and that identify the file**
  (`specs/078-docs-sync-specific-evidence`). DSY001 and DSY002 accepted a
  file's module name anywhere in a canonical document, so after a blank
  `init --skip-prompts` an Express route passed because DocGuard's own
  templates say `<!-- e.g. users table -->`, and the word "route" documented
  every Next.js `route.ts` handler.
  - **Hidden text.** A name inside an HTML comment no longer documents a
    file. A `<!--` quoted in a code span, and a fenced code block, are still
    text. A `docguard:section` marker whose `covers` lists the file still
    documents it.
  - **Next.js route handlers — adds warnings.** A handler is documented by
    the URL path it serves (`/api/users/{id}`, `GET /api/users/:id`,
    `/api/users/[userId]`, with any host or base path before it) or by its
    file or directory path, never by its module name. The path must end
    there, so `/api/users/{id}` does not document `/api/users`. A trailing
    wildcard below `/api` (`/api/deals/*`) documents the handlers under it;
    `/api/*` documents none.
  - **Shared names — adds warnings.** A module name that several checked
    files share is qualified by its directory (`auth/types`), and an `index`
    or `__init__` file is named by `auth/index` or by its directory as a
    module path (`services/auth`). A unique module name keeps the whole-word
    rule of spec 077.
  - **File trees.** A tree drawn in a document (`├──`, `└──`, `|--`) names
    the path of each entry, joined to the entries and the directory line
    above it.
  - **What changes.** Messages and severities are unchanged, so a baselined
    finding stays baselined and a pipeline that passes keeps passing; the
    suggestion now names the form that documents the file. DocGuard's own
    guard is unchanged. On `git archive` copies of 38 other local projects,
    findings go from 2,090 to 2,274 against the previous commit, with
    nothing removed and no status changed: 173 Next.js handlers and 11
    service barrels and `types.ts` files that no document names by path,
    URL, wildcard or tree.
- **A quoted TODO form is no longer reported as an untracked TODO**
  (`specs/073-todo-quoted-forms`). TODO tracking reports TDO002 only for an
  annotation a developer wrote in a comment:
  - a keyword inside backticks in a comment is a quotation (``Accepted:
    `TODO: …`, `HACK - …` ``), so a comment that documents the forms is quiet.
    A real annotation keeps its code spans in the reported text;
  - a keyword inside a string, template or regex is not a comment. Comments
    are read with the string-aware reader requirement tags use, for every
    language it knows; `.vue`, `.svelte` and `.astro` are still read by line;
  - the validator no longer skips its own source file. The skip only worked
    when the running CLI was that same file, so 0.44.3 from npm reported two
    TDO002 findings on this repository that the checkout's own CLI hid.

### Commits

- chore: verify specs 073-078 for 0.45.0; re-point 10 stale TestGuard faults (#576)
- fix: quoted TODO forms and strings are not annotations (spec 073) (#574)
- fix: Docs-Sync counts only visible, specific names (spec 078) (#575)
- fix: doc references and sibling matchers match whole file names (specs 075, 077) (#571)
- fix: multi-line imports become import-graph edges (spec 076) (#573)
- fix: a quoted <!-- no longer hides the rest of a spec (spec 074); watch test races (spec 055 FR-004) (#572)
- fix: specs complete records its outcome in the projection's canonical form (#570)
- fix: Kotlin route templates after even backslash runs and in raw strings (#569)
- chore: verify spec 072; record the 0.45.0 release gate at c9934dd (#568)
- feat: volatile lines in requirement anchors (spec 072) (#565)
- chore: verify spec 070 (requirement anchors) (#564)
- docs: record the spec 070 release gate at c644672 (#563)
- feat: requirement anchors and suspect links (spec 070) (#562)

## [0.44.3] - 2026-10-11

### Fixed

- **Route readers that undercounted real projects**
  (`specs/071-real-project-route-gaps`). Run on the public RealWorld example
  applications, which all serve the same 19 endpoints:
  - **Actix Web** read 0 routes and reported nothing missing. The builder
    style (`web::scope("/api").service(web::resource("users").route(web::post().to(h)))`,
    `.configure(f)`, functions returning a `Scope`) is now read, with scope
    prefixes composed across functions and files, and `#[get("/p")]` handlers
    take the prefix of the scope that registers them. Rocket's
    `.mount("/p", routes![a, b])` prefixes its handlers the same way.
  - **Axum** kept only the first method of `.route("/x", get(a).put(b))`
    (12 of 19). Every chained method is now reported, with `on(MethodFilter::…)`,
    `any` and `*_service`, and `.nest("/p", r)` / `.merge(r)` prefixes apply.
  - **Symfony** read 0: an invokable controller declares its route on the
    class (`@Route` or `#[Route]` above a class with `__invoke`), which was read
    only as a prefix. It is now the route of `__invoke` when no method declares
    one, as Symfony's loader does.
  - **Koa** dropped `/api` from all 19 paths: a module ending
    `module.exports = router.routes()` mounted with `api.use(users)` lost the
    prefix above it. Such exports (and `router.middleware()`,
    `export default router.routes()`) are now followed.
  - A JWT middleware built to let unauthenticated requests through (koa-jwt
    `passthrough: true`, express-jwt `credentialsRequired: false`) no longer
    marks every route below it as requiring auth; route-level auth middleware
    still does. On the Koa app, auth now sits on exactly the 12 routes that
    carry `auth`, not on `POST /api/users/login`.
  - A declaration an Actix, Axum, Rocket, Symfony or Laravel reader recognises
    but cannot turn into a route is listed in `scan.unresolved`
    (`route-unresolved-path`, `-prefix`, `-method`, `-declaration`), so the
    API-surface check reports `partial` instead of a silent zero; a Laravel
    route file no application loads is one of them.

### Commits

- chore: verify spec 071; review docs after specs 065-071 (#559)
- fix: route readers that undercounted real projects (spec 071) (#558)
- chore: verify spec 051 maintenance; map sync-tests.mjs in TEST-SPEC (#557)
- test: replace typeof-only export checks with behaviour tests (#556)

## [0.44.2] - 2026-10-11

### Fixed

- **A spec that removes a file can be completed**
  (`specs/069-removed-file-attribution`). Reconciliation could not attribute a
  deleted source or test file: it is no spec's evidence once it is gone, its
  diff holds only the removed lines, and an `assetPaths` entry for it covers
  nothing (SPR009). `specs complete` therefore blocked (SPC006) on any spec
  whose work removed code, even when the spec named the removal; spec 067's
  removal of `.jules-setup.sh` hit this. A deleted file is now linked to every
  current, approved spec whose own documents name its exact path, or name a
  directory containing it that HEAD no longer tracks anything under. Only
  deletions are linked this way: a file that still exists needs an annotation,
  and a near-miss name (`scripts/old.sh` for `scripts/old.sh.mjs`) does not
  count.
### Security

- **No workflow job runs code beside a repository write token**
  (`specs/068-release-least-privilege`). The release test job inherited
  `contents: write`, and the scheduled release ran `npm ci` and `npm test` in
  the one job that held `contents`, `actions` and `pull-requests` write and
  later pushed the release branch; both left the token in the checkout, where
  any test could read it. A bot may now merge new test files (spec 067), so:
  - every workflow defaults to `contents: read`, and each job asks for its own
    scope;
  - a job that runs the test suite or DocGuard holds no write permission and
    checks out with `persist-credentials: false`;
  - the scheduled release is four jobs: `cut` and `verify` are read-only and
    produce and test the release patch, `open-pr` applies that exact patch
    after checking its paths and runs only `git`, `gh` and `jq`, and `recover`
    holds only `actions: write`;
  - the Spec Kit ZIP, the Claude Desktop bundle and the PyPI distribution are
    built without credentials and handed to `attach-assets` and `publish-pypi`
    as workflow artifacts;
  - the GHCR job logs in only after building and smoke-testing the image.

  `tests/workflow-permissions.test.mjs` reads every workflow and fails one
  that breaks these rules.

### Commits

- chore: verify specs 065-069 (#553)
- fix: a spec that removes a file can be completed (spec 069) (#552)
- test: name spec 066 in the test files it moved onto the fixture-git helper (#551)
- fix: workflow jobs run code without repository write tokens (spec 068) (#549)

## [0.44.1] - 2026-10-11

### Security

- **A Jules pull request auto-merges only when it adds new test files**
  (`specs/067-jules-policy`). `.github/workflows/auto-merge.yml` merged a
  green Jules PR whenever every path was under `tests/` or `docs/` or ended
  in `.md`: that admitted `AGENTS.md`, `CLAUDE.md`, `.agents/skills/`, the
  constitution, and prompt files that ship to npm (`commands/`, `templates/`,
  `extensions/**/commands/`), as well as edits to existing tests (#421, #451
  and #516 each edited one), deletions, renames and fixtures. Now
  `.github/scripts/jules-policy.mjs` decides: 1 to 10 files, each a newly
  added `tests/<name>.test.mjs`; everything else waits for a maintainer. The
  files come from comparing the PR base with the exact head commit CI
  verified, not from one 100-file page of the live branch, and every merge
  (Dependabot's too) is pinned to that commit with `sha`, so a push after CI
  makes GitHub refuse it.

### Changed

- **Jules triage is a tested policy, and Jules runs repository routines**
  (`specs/067-jules-policy`). `jules-triage.yml` now runs
  `.github/scripts/jules-triage.mjs`, which closes a Jules PR that is empty,
  a duplicate of an open PR (same `[jules:<routine>] <target>` or same
  files), work declined in the last 60 days, over a five-PR review queue, or
  off its routine's contract, reading every page of PRs and files. It no
  longer closes PRs by title keyword, so a new security or performance fix
  reaches a maintainer, and its comments no longer mention the agent, which
  in Jules' Reactive Mode is an instruction. Three weekly routines live in
  `.jules/routines/` (`bug-hunt`, `test-gaps`, `docs-drift`), each started
  by `.jules/preflight.mjs`, which answers STOP when the queue is full or the
  routine already has a PR waiting; `.jules/RULES.md` tells them never to
  ask a question. `.jules/setup.sh` replaces `.jules-setup.sh`: it fails
  unless the suite and guard pass on the full history, and sets no dummy API
  keys. The Sentinel, Bolt and Palette notes in `.jules/` are retired.
### Fixed

- **The test suite no longer depends on the machine's git config**
  (`specs/066-test-git-hermeticity`). Under a global config with failing
  hooks, mandatory signing through a failing gpg and `init.defaultBranch=trunk`
  (TestGuard's hostile CI config), `npm test` reported 189 failures in 34
  files; CI runners carry no global config and could not see them. Some were
  silent: a fixture commit failed, nobody read its status, and the test
  asserted against an empty repository (`shared-git` counted "0 commits"; all
  20 `generated-docs-e2e` cases reported CHG003 about the broken fixture),
  and 107 more passed although one of their fixture steps had failed.
  - Fixture git goes through the new `tests/helpers/git.mjs`: `FIXTURE_GIT`
    turns hooks and signing off per call, never in the environment, so
    DocGuard's own git calls still meet the real config. `fixtureGit()` throws
    with git's stderr when a setup step fails.
  - `tests/test-git-hermeticity.test.mjs` fails on a git spawn in `tests/`
    that bypasses the helper.
  - New CI job `hermeticity`: it writes that hostile config, fails if a plain
    commit still succeeds or a new repository is not on `trunk`, then runs
    `npm test` under it.
  - The agent-context benchmark builds its frozen fixtures without the
    machine's global or system config, as the precision benchmark already did.
  - Under the hostile config, 6 failures remain, all in hook installation and
    `upgrade --pr`; spec 065 covers them.
- **`docguard demo` commits its fixture on a machine with global hooks or
  mandatory signing** (`specs/066-test-git-hermeticity`). The demo's scratch
  commit ran the user's global hooks and signing, and nobody checked its
  status, so on such a machine the fixture had no commit, and the user's
  global pre-commit hook ran on a repository they never asked DocGuard to
  touch. That commit now runs with hooks and signing off.
- **Git hooks stay inside the repository** (`specs/065-hooks-repo-scope`).
  With a `core.hooksPath` in the global Git config, `docguard hooks` wrote its
  `pre-commit`, `pre-push` and `commit-msg` hooks into that shared folder, so
  they ran in every repository on the machine; `--force` replaced the user's
  global hook and `--remove` deleted the hooks everywhere. DocGuard now writes,
  replaces and removes hooks only in a folder the repository owns: no
  `core.hooksPath`, or one from the repository's local or worktree config that
  points inside it. A global, system or command-line `core.hooksPath`, or one
  outside the repository, makes `hooks` change nothing and exit 1 with the line
  to add to the shared hooks or how to give the repository its own folder.
  `--list` stays read-only and says the folder is shared. The tests that
  install hooks no longer touch a contributor's global hooks.
- **`docguard setup` installs its hook where Git runs it.** Its hook step
  hard-coded `.git/hooks`, which is wrong in a linked worktree and with a
  repo-local `core.hooksPath`. It now uses the same rule as `docguard hooks`
  and does not offer to install into a shared folder.
- **A failed `upgrade --apply --pr` leaves the repository as it was.** It used
  to leave you on its new branch with the migration half applied. It now
  returns to the branch (or commit) you started from, restores
  `.docguard.json`, deletes the branch unless it was pushed, and names the
  pushed branch when only `gh pr create` failed.

### Commits

- fix: Jules auto-merges only new test files; tested triage and routines (spec 067) (#547)
- fix: test suite independent of the machine's git config (spec 066) (#546)
- fix: Git hooks stay inside the repository (spec 065) (#545)

## [0.44.0] - 2026-10-11

### Added

- **Koa mounts, Cloudflare Pages Functions and `@hono/zod-openapi` routes
  are read** (`specs/064-js-route-shapes`, part of #519). Three JavaScript
  route shapes spec 058 left out:
  - Koa: routers move to the router reader, so `new Router({ prefix })`,
    `router.prefix()`, nested `router.use('/users', users.routes())` and
    koa-mount `mount('/admin', admin)` compose across files (also through
    `require`/`module.exports`); `router.del()` and named routes are read,
    a `use()` path guards everything under it, and routes now carry their
    tier. Every literal-path route the old scanner found is still reported.
  - Cloudflare Pages: a Wrangler file with `pages_build_output_dir`, or a
    `functions/` tree exporting `onRequest` handlers, is labelled Cloudflare
    Pages (a Wrangler file without that key stays a Worker). Each
    `onRequest*` export is a route at the path its file serves (`[id]` as
    `:id`, `[[path]]` as `:path*`, `index` for its directory), and a
    `_middleware` file that checks credentials marks the routes below it as
    auth (`cli/scanners/pages-routes.mjs`).
  - `@hono/zod-openapi`: `app.openapi(createRoute({ method, path }), h)`,
    with the definition inline, in a variable or imported from another file,
    is read under `basePath()` and `route()` mounts, `{id}` as `:id`; `doc()`
    serves `GET` at its path.
  - Pages advanced mode: a `_worker.js` in the output directory (or a
    `_worker.ts` source) is read as a Worker `fetch` entry and `functions/`
    is ignored, as Pages ignores it; `_routes.json` include/exclude rules
    drop the Functions requests never reach.
  - koa-router `redirect('/from', to)` is a route, `ALL /from`.
  - Express and Fastify: a route path that is not literal (a template with a
    runtime value, an imported constant, a regular expression) is no longer
    reported as `/x/:param`; it is recorded and makes the API-surface check
    `partial`. Literal routes are unchanged.
  - Express mounts: a `use()` prefix built from same-file or imported
    `const` strings is resolved; one that cannot be read (`config.apiPrefix`,
    `` `${process.env.BASE}/v1` ``) no longer leaves the mounted router's
    routes at the root. They are omitted and the prefix is recorded.
  - Imported constants: Express, Fastify, Koa, Hono and itty-router route
    paths and prefixes built from `const` strings another project file
    exports resolve, through `import` (named or namespace) and CommonJS
    (`const { PREFIX } = require('./config')`, `cfg.PREFIX` from
    `module.exports = { PREFIX: '/api' }` or `exports.PREFIX = '/api'`).

  A prefix, mount path, route definition or Pages export that is not literal
  is recorded and makes the API-surface check `partial`; the routes below an
  unresolved Koa, Hono or itty-router prefix are no longer reported at the
  root.
- **Routes for Sinatra, Starlette, Warp, Tide and Go `net/http`-only
  services** (`specs/060-more-route-frameworks`, part of #519). These
  frameworks were classified but no scanner read them, so `generate`, `diff`
  and guard's API-surface check saw no endpoint. Now:
  - Sinatra: classic and modular apps across files, nested `namespace`
    prefixes, `register`ed extensions, and `config.ru` `map`/`Rack::URLMap`
    mounts (`cli/scanners/sinatra-routes.mjs`).
  - Starlette: `Route`, `Mount`, `Router` and `Starlette(routes=...)` lists,
    `add_route` and `@app.route`, in the same graph as FastAPI and Flask, at the
    Python parser tier (`cli/scanners/python-routes.mjs`).
  - Warp: filter chains evaluated through `and`/`or`, `let` bindings and
    functions in other files; Tide: `at()` trees and `nest()` mounts
    (`cli/scanners/rust-routes.mjs`).
  - Go: a module with no router dependency that serves HTTP with `net/http` is
    classified `net/http`, so its routes are read.

  A route whose path is not literal text is omitted, never guessed, and the
  API-surface coverage reason says how many were omitted.
- **Laravel, Symfony and ASP.NET Core routes are read**
  (`specs/059-php-dotnet-routes`, part of #519). These frameworks were
  classified but no scanner read their routes, so guard's API-surface check,
  `diff` and `generate` saw no endpoints. Two new pattern readers
  (`php-routes.mjs`, `dotnet-routes.mjs`) now report:
  - Laravel routes from the files the app loads (`routes/web.php`, and
    `routes/api.php` under `/api`, or what `bootstrap/app.php` or
    `RouteServiceProvider` maps), with `prefix`/`middleware`/`group` chains
    and `resource`, `apiResource` and `singleton` expanded; `auth` and `can:`
    middleware count as auth evidence;
  - Symfony `#[Route]` attributes and `@Route` annotations under their class
    route, and `config/routes.yaml` routes and prefixed imports;
  - ASP.NET Core attribute-routed controllers (with `[controller]`,
    `[action]` and `[area]` tokens and `[Authorize]`/`[AllowAnonymous]`) and
    minimal APIs (`MapGet` and the other `Map*` calls under `MapGroup`
    prefixes, including groups passed to extension methods).

  A route whose path is not literal text is omitted, never guessed, and the
  API-surface check now reports how many were omitted and where. A `.csproj`
  using the `Microsoft.NET.Sdk.Web` SDK (every `dotnet new webapi` project)
  is now labelled ASP.NET Core; before, the check tested the wrong string and
  never matched.
- **Routes for NestJS and Cloudflare Workers** (`specs/058-js-framework-routes`,
  part of #519). Both were detected but their routes were not read, so the
  API-surface check, `diff` and `generate` saw no endpoints.
  - NestJS: `@Controller` paths joined with `@Get`, `@Post` and the other
    method decorators, under `setGlobalPrefix` (with `exclude`), URI versioning
    (`@Version`, `defaultVersion`, `VERSION_NEUTRAL`) and `RouterModule`
    paths. `@UseGuards` with an auth guard, a global auth guard and
    `@Public()`-style opt-outs set each route's auth; `ThrottlerGuard` is not
    auth. A NestJS project that also lists `express` is now labelled NestJS.
  - Cloudflare Workers: the paths a Worker's `fetch` entry tests
    (`url.pathname === '/x'`, `switch`, tables keyed by pathname, `URLPattern`),
    with methods from the `request.method` checks around them. A Durable
    Object's `fetch` is not public and is not read.
  - itty-router (with `base`) and Hono on Workers. Hono now applies
    `basePath()` and `app.route('/prefix', subApp)` across files, with or
    without Wrangler, and reads routers with any name.

  These routes carry the tier they were read at (`js-ast`, or
  `regex-fallback` for a file that does not parse). A path DocGuard cannot
  read statically, such as an imported constant or a `startsWith` dispatch, is
  left out, and the API-surface check reports `partial` with the count and the
  first location.

- **Suppressions that say why, and until when** (`specs/057-ignore-reasons`,
  #420). A `.docguardignore` line can now end with an expiry and a reason:
  `src/legacy/**  expires:2026-12-31  # removed with the v2 API`. A `#` starts
  the reason only after whitespace, so `C#/` is still a pattern, and a line
  without the new parts reads exactly as before; a line such as
  `fixtures/ # test data`, which used to match nothing, now excludes
  `fixtures/`. An entry applies through its expiry day (UTC) and then excludes
  nothing. A new Suppressions validator reports an expired entry (IGN001), an
  entry whose expiry is not a calendar date, which also excludes nothing
  (IGN003), and, with `"suppressions": { "requireReason": true }`, an entry
  without a reason (IGN002). `docguard ignore` lists every suppression the
  project has (ignore file, `.docguard.json` arrays, inline `docguard:ignore`
  pragmas with the reason written after the codes, validator and section N/A
  markers, baseline fingerprints) with its reason, expiry and state, and
  writes nothing. `docguard ignore --format claimspec` prints a claimspec v1
  `ignore` document holding only the `.docguardignore` entries whose reason
  (8 to 2000 characters), expiry and scope survive exactly; every other
  suppression is listed or counted on stderr with the reason it was left out,
  and no reason is invented. The claimspec `ignore` and `common` schemas are
  vendored from raccioly/testguard and every document is validated before it
  is printed.
- **The symbol map's benchmark has run, and it stays opt-in**
  (`specs/036-symbol-map`). Agent-context protocol v2 could not run: its pinned
  Codex CLI is no longer installed, and its model is refused for
  ChatGPT-account Codex. Protocol v3 (`benchmarks/agent-context/manifest-v3.json`)
  changes only that executable pin, to `codex-cli 0.162.0-alpha.17.2` and
  `gpt-6.1-sol` at low reasoning. It was frozen and committed before the first
  trial, and the runner rejects a v3 manifest that differs from v2 anywhere
  else (`--protocol v3`). All 54 trials succeeded. With the map, median
  uncached input rose 1.0% and median steps did not change. On the
  navigation-bound tasks, median latency fell 6.0%, short of the 15% threshold.
  The frozen rule therefore computed `opt-in`: `memory --pack --symbols` stays
  available, and the default pack is unchanged
  (`benchmarks/agent-context/results/README-v3.md`).

- **A documentation site with the guides a larger project ships**
  (`specs/053-user-documentation`). The GitHub Pages site
  (raccioly.github.io/docguard) now has a landing page, sidebar navigation and
  search, using the Just the Docs theme that Pages builds itself, with no
  build step or dependency. New pages:
  - guides for existing projects, Spec Kit, CI, monorepos, upgrading and
    troubleshooting;
  - references for languages and frameworks, coding agents, the MCP server and
    every finding code;
  - a fuller installation page.

  The finding-code reference is generated from the code registry
  (`npm run docs:reference`), and a test fails when it is stale. Existing page
  paths are unchanged. The Spanish and Portuguese READMEs link the English
  guides.

### Removed

- **`templates/commands/`**, an old copy of the slash commands that nothing
  installed (the installer reads `commands/`). Its `/docguard.init` and
  `/docguard.update` were listed in the README although no agent ever received
  them. The README, `ai-integration.md`, `quickstart.md` and CLI help now match
  what DocGuard installs and does (`specs/053-user-documentation` FR-009).

### Fixed

- **Coverage follow-ups from specs 056–061** (`specs/063-coverage-followups`).
  - `generate --plan` called pattern-read output complete. Endpoints and
    entities read in a language with no parser (Go, Java, Kotlin, Ruby, Rust,
    PHP, C#) reported `degraded: false` with no partial marking, and a project
    mixing JavaScript with Go was reported `degraded` and told to install
    `python3`. `surface.parserTiers` now reports `patternRead` and
    `patternLanguages` per surface and for the plan, beside `degraded`, which
    keeps its meaning (a file whose language has a parser read by the pattern
    fallback). Pattern-read sections are marked partial with a note naming the
    languages, and confidence is unchanged. Go, Rust, JPA and Rails entities
    now carry their file's tier. `generate --spec` likewise lowers confidence
    only for the pattern fallback, not for a `mixed` tier.
  - .NET build output was scanned as source. `obj/` and `_build/` (Mix, dune,
    Sphinx) are skipped everywhere, and `bin/` is skipped when the directory
    holding it has a `*.csproj`, `*.fsproj` or `*.vbproj`; a Node CLI's
    `bin/cli.js` is still read.
  - ASP.NET Core routes compared case-sensitively, so `[controller]` routes
    (`/api/Users`) documented as `/api/users` showed a false gap in guard and
    `diff`. ASP.NET Core routes now carry `caseInsensitive: true` and compare
    ignoring case; Spring, Laravel and every other framework compare exactly.
  - Express and Koa routers match ignoring case by default, but their routes
    compared exactly. Each route is now marked from its own router's options
    (`express.Router({ caseSensitive })`, Koa `new Router({ sensitive })`),
    the Express app's `case sensitive routing` setting for app routes and the
    mount prefixes the app matches, Fastify's `caseSensitive: false`, and
    NestJS's adapter (`cli/scanners/route-case.mjs`). A setting whose value is
    not a literal leaves its routes compared exactly, and `diff` names it.
  - Python route paths, prefixes and includes the reader could not resolve
    never lowered coverage. They now make the API-surface check `partial`
    with the count, the framework and the first location, as NestJS and
    Worker routes already did.
  - Angular and Svelte were in the tech-stack vocabulary with no dependency
    mapping, so a Node project documenting them always got DDF001
    "documented but not found". `@angular/core`, `svelte` and `@sveltejs/kit`
    now map to them, and the official `mongodb`, `mysql` and `postgres`
    clients to MongoDB, MySQL and PostgreSQL.
  - `diff` read `docs-canonical/API-REFERENCE.md`, `ARCHITECTURE.md`,
    `DATA-MODEL.md` and `ENVIRONMENT.md` by fixed path. It now resolves each
    with `docs.roles` and nested canonical documents, as guard does.
  - The pattern-fallback note of `generate --plan` and `generate --spec` said
    "Install python3 (or fix the parse error)" even for a TypeScript file that
    did not parse. It now names only what the affected files lack: `python3` on
    `PATH`, a Python or JavaScript/TypeScript syntax fix, or a reinstall so
    `@babel/parser` loads.

- **The non-regression budget tests no longer decide verdicts on wall-clock
  timing** (`specs/062-budget-deterministic`). "ten base-vs-base comparisons
  never fail" in `tests/budget.test.mjs` measured one sample per tree on a
  60 ms stub, so a single process delayed past the 150 ms floor failed it; it
  failed once in a full local run under CPU load. The tool was not at fault:
  the CI job takes the median of five interleaved samples, which the test had
  bypassed. `tools/budget.mjs` now exposes its interleaved sampling loop as
  `guardPair`, with the timing source injectable (`measurePair` and the CLI
  are unchanged). The tests script the samples with a seeded generator: ten
  base-vs-base comparisons with load bursts on two of five head samples pass,
  the same with a 30% slower head fail, and a one-sample comparison shows why
  a single sample is not a measurement. One test still spawns real stub trees
  and asserts only what load cannot break. The file runs in about 3 s
  instead of 15 s. `docs-canonical/CI-RECIPES.md` Recipe 3e states which
  noise the guard-time verdict absorbs.

- **False positives found by dogfooding, round 2** (`specs/061-dogfood-round-2`).
  - DDF002 read documented tests only when they were named `*.test.*` or
    `*.spec.*`, while the code side also used `testPattern`. A TEST-SPEC
    listing `test_bot.mjs` under `"testPattern": "test_*.mjs"` never matched.
    Both sides, and `diff`, now use the configured patterns; a bare name is
    compared with the pattern's last segment (#525).
  - DDF001 found technologies only in manifests, so DynamoDB called through
    a hand-signed HTTP client and Docker run from `start.sh` were always
    "documented but not found in code". It now also reads unambiguous source
    text in product files: a DynamoDB API target, endpoint or `DDB_ENDPOINT`
    setting, the DynamoDB Local image, `AWS.DynamoDB`, boto3's
    `client('dynamodb')`, the `@aws-sdk/lib-dynamodb` dependency; and
    `docker run`, `docker build` or `docker compose` in a shell script,
    Makefile or CI workflow, or a compose file anywhere. A technology found
    this way names its file in the DDF001 message, and `diff` names the file
    behind every technology (`evidence` in JSON). Tests, fixtures and
    commented lines are not evidence. Suppressing a document-level finding
    with a reason, also asked for in #526, is spec 057's.
  - DDF001 now names TypeORM and Sequelize, as it names Prisma and Drizzle.
    Mongoose still counts as MongoDB.
  - DDF001 ran only when a `package.json` existed, so Python, Go, Ruby, Rust,
    PHP, C# and Java projects had no tech-stack check. It now reads every
    manifest `generate` reads. A documented technology is reported missing
    only where a manifest could have shown it, so a Python project naming
    React or DynamoDB (through boto3) is not told they are absent;
    `docs/reference/languages.md` lists what each ecosystem proves. Node
    projects get the same results. Technology detection moved to
    `cli/scanners/tech-stack.mjs`.
  - `diff` read `docs-canonical/TEST-SPEC.md` even when `docs.roles.testSpec`
    pointed elsewhere. It now reads the mapped document, like DDF002.
  - SEC001 reported translation-catalog entries such as
    `f_password: 'Password'` as hardcoded passwords. A capitalised word for
    "password" in a common language, a short phrase containing one
    (`Confirm Password`), or the key's own words is now skipped, unless the
    key is an all-caps constant such as `DB_PASSWORD`. `password: 'password'`
    and other credentials are still reported (#527).
- **Ignore patterns read gitignore syntax correctly** (`specs/057-ignore-reasons`
  FR-010–FR-012, #420). The matcher behind `.docguardignore`, `ignore`,
  `securityIgnore`, `todoIgnore` and `documentLifecycle` passed `?`, `[`, `(`,
  `+`, `|` and the other regular-expression characters straight into a regular
  expression: `foo?` matched `fo`, `a|b` excluded unrelated files (176 in this
  repository), and an unclosed `[` made five validators fail with a
  regular-expression error. It now reads `?` as one character, `[…]` as a
  gitignore bracket expression (`[!ab]` negates), `\x` as a literal `x` and
  every other character literally. `**/fixtures/**` now also matches a
  top-level `fixtures/`, `a/**/b` matches `a/b`, and a leading `/` anchors to
  the project root instead of matching nothing. A pattern without those
  characters and without `**/` matches exactly what it did before (checked
  against every tracked file for this repository's patterns). `docguard ignore
  --format claimspec` now exports the reasoned entries that read the same in
  both syntaxes. The `documentLifecycle` array is now in the config schema and
  the configuration guide.
- **TypeORM and Sequelize models reach `generate`, `generate --plan` and
  `diff`** (`specs/056-typeorm-models`, #520). Only guard's schema check read
  them, by a pattern that missed common layouts, so a TypeORM or Sequelize
  project got an empty entity table and ER diagram. Both ORMs now go through
  the discovery Prisma, Drizzle and Mongoose use, so guard, `generate`, the
  plan, as-built specs and `diff` read the same models:
  - TypeORM: `@Entity` classes in any file that imports `typeorm`
    (`src/entity/User.ts` from `typeorm init` and NestJS's
    `src/users/user.entity.ts` included), named by class with the table name
    kept. Columns carry their type, nullability, primary key, `unique`,
    default and comment; columns declared on a base class are inherited; each
    relation is drawn once, from its owning side.
  - Sequelize: `sequelize.define('Name', …)` and `Model.init(…, { sequelize })`
    models with their declared attributes. Guard used to miss every `init`
    model. `belongsTo`, `hasMany`, `hasOne` and `belongsToMany` associations
    are drawn once.
  - An entity whose decorators come through a project barrel that
    re-exports `typeorm` (relative, tsconfig path alias or workspace package)
    is read; one whose barrel re-exports MikroORM is not.
  - A file that does not parse is read by pattern into the same entities,
    which then report the `regex-fallback` tier. Drizzle and Mongoose entities
    now report their tier too, so a pattern-read schema marks the plan's
    entity surface partial.
  - Zod schemas are the data model only when no ORM entity is found; a
    Mongoose project with Zod schemas used to report both. A Zod-only project
    listed each schema twice; it now lists each once.
  - SCH001's help names every model source guard reads.

  Guard now names a TypeORM entity by its class and accepts the class or the
  table name in DATA-MODEL.md. Knex is still read by guard only, by table name.
- **The watch reliability tests no longer depend on wall-clock timing**
  (`specs/055-watch-deterministic`, #523). `tests/watch-reliability.test.mjs`
  slept 300–600 ms around the 500 ms debounce and let the watcher print to
  stdout, which the test runner also reads its own messages from; it failed
  intermittently in full local runs on a loaded machine. The tests now drive
  the debounce with a fake clock through two new optional `runWatch` runtime
  hooks (`setTimeout`, `clearTimeout`, defaulting to the global timers),
  observe check completion by draining queued promise callbacks, and capture
  console output. They assert the coalescing at the exact window edge, and a
  new case covers a save that lands while a queued check's window is still
  open. The file runs in about 0.1 s instead of 4 s. `docguard watch` itself
  is unchanged.

- **Defects found while documenting DocGuard** (`specs/054-docs-verification-findings`).
  Running every documented flow on scratch projects turned up:
  - A Koa project was labelled Hono. It is now labelled Koa. Its routes are
    read as before, by the same method-shorthand scanner, and carry
    `source: koa`.
  - Agent files written by `init --with agents` carried no sync marker, so
    `agents --sync` skipped every one of them. They are now marked. Files
    written before this release still need one `agents --sync --force`.
  - `agents --sync` re-ran the whole `init`, Spec Kit step included. It now
    runs only the agent-file sync, like `agents --check`.
  - The config schema rejected an array `sourceRoot`, which the CLI accepts.
  - PSR002 reported a file excluded by `.docguardignore` as missing. Ignoring a
    file keeps it out of validation; pointers to it still resolve.
  - Pinned examples (the README's pre-commit `rev:`, `.pre-commit-hooks.yaml`,
    the GitLab component) said 0.29.0. They now say the current release, and
    the release sync keeps them current.
  - The MCP server's Origin check comment said it applied on loopback binds
    only. It applies on every bind.

- **Adding a test file no longer brings back baselined TRC004 findings**
  (`specs/052-baseline-stable-fingerprint`, #478). A baseline fingerprint
  hashed the whole message, including TRC004's ` — IR soft-match: …` hint,
  which names whichever test file currently matches best. A new, unrelated
  test could change the hint, so frozen findings came back as new and
  `--fail-on-warning` blocked the commit. Fingerprints now leave out advisory
  tails, declared per finding code; TRC004's hint is the only one. Every other
  fingerprint is unchanged. An existing `.docguard.baseline.json` keeps working:
  guard also accepts the old fingerprint, and `guard --update-baseline` rewrites
  it in the new form. Guard tries the exact fingerprint first: findings that
  differ only in digits and in the hint share one stable fingerprint, and trying
  that first let a hinted finding spend another finding's entry (found
  dogfooding a real repository before release, where 3 of 163 frozen findings
  came back).

### Commits

- fix: CHANGELOG checks survive the release cut; version placeholders in guides (#543)
- chore: re-verify spec 052 after FR-006; test count 3,280 (#542)
- fix: baseline lookup tries the exact fingerprint first (spec 052 FR-006) (#541)
- chore: verify specs 059 and 063; brief, PDF and README counts for v0.44.0 (#540)
- chore: verify specs 036, 055-058, 060-062 and 064; tick 059/063 verification tasks (#539)
- feat: Koa mounts, Cloudflare Pages Functions, zod-openapi; unresolved JS paths recorded, constants resolved (spec 064) (#538)
- fix: coverage follow-ups — pattern-read plans, build dirs, route case, Python limits, tech map, diff docs (spec 063) (#537)
- fix: make the budget timing tests deterministic (spec 062) (#536)
- fix: test pattern on the docs side, tech stack beyond manifests, password labels (spec 061) (#535)
- feat: routes for Sinatra, Starlette, Warp, Tide and net/http-only Go (spec 060) (#534)
- feat: read Laravel, Symfony and ASP.NET Core routes (spec 059) (#533)
- feat: read NestJS and Cloudflare Workers routes (spec 058) (#532)
- feat: suppressions carry a reason and an expiry; claimspec ignore export (spec 057) (#531)
- fix: TypeORM and Sequelize models in generate, the plan and diff (spec 056) (#530)
- feat: run the symbol-map benchmark under protocol v3; the map stays opt-in (spec 036) (#529)
- fix: make the watch reliability tests deterministic (spec 055) (#528)
- chore: verify specs 053 and 054 (#524)
- fix: defects found while documenting DocGuard (spec 054) (#522)
- docs: a documentation site with the guides a larger project ships (spec 053) (#521)
- fix: baseline fingerprints ignore TRC004's soft-match hint (spec 052) (#518)

## [0.43.1] - 2026-10-05

Automated weekly release — batches everything merged since `v0.43.0`.

### Commits

- test: add missing tests for cli command exports (#516)
- docs: link the README's brief to its rendered GitHub Pages copy (#515)
- chore(deps): bump @babel/parser (#513)

## [0.43.0] - 2026-10-01

**Upgrading from 0.42.x.** No new check fails a build: every new finding is a
warning or an escalation, so the worst case is `guard` moving from PASS to WARN
(exit 2). That still fails CI that runs with `--fail-on-warning` or treats any
non-zero exit as failure. Most likely triggers:

- **STR004:** an `AGENTS.md` instruction chain over 32 KiB. Codex stops reading
  there.
- **TDO002:** a comment that starts with a bare `TODO` or `FIXME`.
- **SPR006/SPR007:** Spec Kit projects whose checked tasks carry no
  `@implements` annotation, and as-built specs that drifted.
- **PSR001–PSR004:** agent instruction files (including a root `AGENTS.md`)
  that point at missing paths, or whose path scopes match nothing or cannot
  be read.
- **ENV003 on Go, Java, Kotlin, Ruby, Rust, PHP and C# projects:** env reads in
  those languages (and Spring `${X}` placeholders) are now found, so an
  undocumented variable is reported where it was invisible before.
- **SCH002 and ENV findings on Python projects:** SQLAlchemy models and
  pydantic `BaseSettings` fields are now read, so ones the docs do not
  mention yet are reported.

Behaviour changes:

- `docguard mcp` refuses a tool call whose `projectDir` is outside the
  directory it serves. Start it with `--root <dir>` for each other tree a
  client should reach.
- `sync`, `fix` and `generate` no longer run `specify init`. Run `docguard init`
  or `specify init` yourself.
- The Spec Kit extension requires Spec Kit 0.11.2 or later, and `docguard
  init` no longer initializes Spec Kit with an older `specify`.
- In a Claude Code project, `docguard init` installs DocGuard's skills into
  `.claude/skills/` instead of `.agent/`. An existing `.agent/` is left in place.
- The manifest key `provides.workflows` moved to `x-docguard.github_workflows`.
- A `.docguardignore` `dir/` pattern now matches that directory at any depth,
  as in `.gitignore`. This can hide findings that fired before.
- The GitHub Action installs the CLI version it was released with, not
  `@latest`. Set `docguard-version: latest` to keep following npm.
- The MCP tool `docguard_guard` returns the compact form (each fact once).
  Pass `detail: "full"` for the previous shape, with `reportable`,
  `validators[].findings`, every applicability reason and
  `checkCoverage.limitations`.
- `apiSurface` reports `partial` on Go, Java, Ruby and Rust services, and
  Environment reports `partial` when a source language has no env patterns.
  Both used to say `checked`. Partial coverage does not change the exit code;
  it lowers the badge colour and the coverage counts.

### Added

- **Reviewed asset paths for spec reconciliation**
  (`specs/039-asset-path-attribution`). Some files can't name their spec:
  digest-pinned fixtures, recorded outputs. `specs complete` reported every
  such file as unresolved (SPC006), and that blocked completion. A spec's
  `reviewed.scope.assetPaths` now lists them by hand. An entry ending in `/`
  covers a directory, any other entry one file, and wildcards are rejected.
  Reconciliation links a change under a listed path to the spec. Guard
  reports **SPR009** for an entry that covers no tracked file. Spec 036 lists
  its frozen benchmark assets, which had blocked maintenance completions of
  every living spec reviewed before it merged.

- **Agents learn when DocGuard is old, with no network call**
  (`specs/038-update-awareness`). DocGuard reads its own release date from the
  `CHANGELOG.md` it ships with. When that is more than 14 days ago, guard's
  text output, the MCP server's `initialize` instructions and the context pack
  say a newer version may exist and name `docguard upgrade`, the one command
  that checks npm. The DocGuard skills tell the agent to ask the user and
  never upgrade unasked. The note is silent when the date cannot be read for
  certain, in a source checkout, in guard's text output under `CI`, and with
  `DOCGUARD_NO_UPDATE_HINT=1`. JSON, SARIF, JUnit and MCP tool results are
  unchanged. `PRIVACY.md` now also lists `docguard upgrade`'s registry fetch,
  which it omitted.

- **Symbol map in the context pack, opt-in** (`specs/036-symbol-map`).
  `memory --pack --symbols` adds a `## Symbol map`: the source files most
  central in the static import graph (PageRank, deterministic), each with the
  names it exports, within `memory.symbolMap.maxBytes` (default 4096). It costs
  +1.2% of `memory --pack` time on this repository, because symbols are read
  only for the files that fit. Without the flag the pack is unchanged.
  Whether it becomes the default is decided by agent-context protocol v2,
  frozen before any run (`benchmarks/agent-context/manifest-v2.json`): six
  tasks, three of them navigation-bound in a new 29-module fixture. Default-on
  needs no regression and a benefit; a regression withdraws the feature. The
  54-trial matrix has not been run yet.
- **Doc ownership map** (`specs/034-doc-ownership-map`). A project can declare
  which doc section is responsible for which source paths, in an `ownership`
  block in `.docguard.json`:
  - Each tracked file has at most one owner. An exact path beats any glob, a
    longer literal directory prefix beats a shorter one, and anything else is
    a tie.
  - `trace --reverse`, `review --suggest` and the MCP tool
    `docguard_docs_for_path` now report the declared owner.
  - `trace --owners` lists the map; `trace --owners --suggest` drafts one and
    never writes it.
  - The **Doc-Ownership** validator reports unowned source directories (at
    their highest level), ties, patterns and roots that match nothing, and
    entries naming a missing doc or section (OWN001–OWN004). A broken block is
    an error (OWN007), never a pass.
  - A committed `.devin/wiki.json` is linted against Devin's documented rules
    (checked 2026-09-30): 30 pages (80 on enterprise, via
    `devinWiki.maxPages`), 100 notes counted together, 10,000 characters per
    note, required keys, unique titles (OWN005). Paths its notes name that are
    no longer in the repository are OWN006.
  - This repository maps `cli/`, `extensions/`, `tools/`, `benchmarks/` and
    `tests/`: every source file has exactly one owner, checked in 25 ms.
- **Path-scoped agent rules** (`specs/033-path-scoped-rules`). Agents load
  instructions by path, and each harness does it differently. DocGuard now
  reads them the way each one does: Codex, Claude Code, Cursor, Copilot and
  OpenHands. The formats were checked against each vendor's documentation on
  2026-09-30 and recorded in `docs/ai-integration.md`.
  - `docguard rules --for <path>` lists, per harness, the files an agent loads
    for a path, why (always, the directory chain, or the pattern that matched)
    and the bytes. Machine-local rules are included and marked.
  - The **Path-Scoped-Rules** validator reports:
    - PSR001: a scope pattern that matches no tracked file, so the rule never
      loads;
    - PSR002: a pointer to a missing path, including routing-table rows and
      Markdown links;
    - PSR003: instructions for one path over `agentInstructions.maxBytes`;
    - PSR004: a scope the harness cannot read, or reads differently than
      written, e.g. `globs:` in a Claude Code rule. Claude Code reads only
      `paths:`, so it loads that rule for every file.
  - Pointer checks skip frontmatter, patterns, `UPPER_CASE` placeholders,
    sentences saying the file may be absent, gitignored paths, and a skill's
    runtime paths. On this repository they check 12 pointers and find none
    broken; a raw check found 247 false positives in Spec Kit's generated
    skills.
  - Patterns DocGuard does not evaluate (`[...]`, `!`) are reported as not
    checked, never as matching nothing.
- **Diagrams drawn from code** (`specs/035-code-derived-diagrams`). Add an
  empty `<!-- docguard:section id=module-graph source=code -->` block to
  ARCHITECTURE, or `id=entity-diagram` to DATA-MODEL, and `sync --write` fills
  it with a mermaid diagram:
  - `module-graph`: directory modules and the static imports between them;
  - `entity-diagram`: the entities and relationships from the schema scan.

  When imports or schemas change, Generated-Staleness reports the section
  (GST002) and `sync --write` redraws it. The output is byte-identical for the
  same code. Large graphs are grouped and merged to at most
  `diagrams.moduleGraph.maxNodes` nodes (default 30) and 150 edges, and a
  caption states every reduction. A graph missing evidence on this machine
  (no Python interpreter, an unreadable file) is reported `partial`, not
  stale. `sync --write` leaves it alone unless `--allow-partial` is given.
  The import graph is now built once per run for the Architecture validator,
  `impact` and the diagram (a stat-checked cache). Adopting the diagram in
  this repository cost 0.7% of guard time.
- **MCP doc navigation tools** (`specs/032-mcp-doc-tools`). Agents can ask
  which documentation describes a file and read one section, instead of
  loading whole documents:
  - `docguard_docs_for_path` returns the doc lines that name a file (with
    their text, heading and section), agent-instruction lines,
    `@implements`/`@req` IDs, `@doc` annotations, and `covers=` sections with
    their review state;
  - `docguard_doc_structure` returns a document's outline;
  - `docguard_read_section` reads by section id, anchor, heading, or the lines
    around one reference (8 KiB default, 32 KiB cap);
  - `docguard_task_context` returns the `agent --task` packet.

  Finding and reading what describes `cli/scanners/as-built.mjs` costs 11.5%
  of reading those docs whole. The tools are deterministic and read-only,
  refuse traversal, private and symlinked paths, and none of them calls a
  model. `trace --reverse`, `impact` and the tool share one reference matcher.
  The published tool listings (MCPB manifest, Smithery, server.json, docs)
  now match `tools/list`: they had drifted to 5 and 6 of 7.

- **Doc dependency lock: know which docs to re-read when code changes**
  (`specs/030-doc-dependency-lock`, new `docguard review` command).
  - A doc section declares the code it describes, e.g.
    `covers="src/pricing.mjs#discount"` on its `docguard:section` marker.
  - `docguard review --accept <doc>#<id> --reason` records a fingerprint of
    that code in `.docguard-doc-lock.json`. JS/TS symbols use a normalized AST
    and Python symbols `ast.dump`; files use their bytes and globs their
    matching set.
  - Guard's new Doc-Dependency validator reports **DLK001** when covered code
    changes semantically, and the finding carries the `git diff` command.
    Reformatting, comments and moving the function do not trigger it; a
    same-size edit (`0.9` → `0.8`) does.
  - Also reported: DLK002 (dependency gone), DLK003 (not accepted, or
    `covers=` changed), DLK004 (orphan entry, cleared by `--prune`) and DLK005
    (unreadable lock).
  - `--suggest` proposes `covers=` values and never writes.
  - Opt-in: a project without `covers=` sees no change. The validator also runs
    in `--changed-only` pre-commit mode. This replaces the idea of tracking
    line counts or file size, which cannot see same-size edits.

- **Non-regression budgets** (`specs/031-non-regression-budgets`). A new CI
  `budget` job compares every PR with its base on the same runner. It checks:
  - guard wall time (medians of interleaved samples; ×1.15, 150 ms floor);
  - new error findings on this repository;
  - agent-facing bytes: context pack, task packets, MCP responses and llms
    bundles (+10%);
  - packed package weight;
  - runtime dependencies.

  A cost the change needs is declared as `Budget-Exempt: <metric> — <reason>`.
  `npm run budget -- --base <dir>` prints the same table locally. The first
  measurement shows the `docguard_guard` MCP response at about 130 KB per call.

- **Completion revisions survive squash merges** (`specs/028-completion-revision-anchoring`).
  - `specs complete` records the revision it reviewed. A completion committed
    on a PR branch recorded that branch's commit, which a squash merge never
    puts on `main`. Twelve recorded revisions across seven of this repository's
    specs pointed at such commits.
  - **SPR008** reports a recorded revision that does not resolve or is not on
    HEAD's history. A shallow clone reports partial coverage instead.
  - `docguard specs reanchor --id <spec-id> --write` moves the anchor to the
    first first-parent commit whose evidence files are byte-identical, and
    records `reanchoredFrom`. A revision that no longer exists needs
    `--to <revision> --reason` and is recorded as attested; so does a target
    whose evidence changed after the review, and the differing files are
    recorded.
  - Several completions can now run against one revision before a single
    commit: the registry, the active context and outcome blocks they write no
    longer count as changes. `specs complete --write` warns when HEAD is not on
    the remote default branch.

- **As-built specs: reverse-engineer a Spec Kit spec for code that has none,
  and keep it synced (#455, `specs/024-as-built-specs`).** `docguard generate
  --spec <area>` scans one directory for the facts DocGuard can establish
  without an LLM: routes (method and path), exported JS/TS symbols,
  environment variables read, and entities. It proposes one `FR-NNN`
  candidate per fact, each with a `<!-- docguard:fact … -->` marker and a
  file citation. Every requirement statement is left to the agent; DocGuard
  writes no prose.

  With `--write`, the spec lands in the next free feature directory and is
  registered as `origin: as_built` with its `sourcePaths`. Guard then reports
  **`SPR007`** for a fact that appears in the code with no requirement, and
  for a cited fact that disappears. A fact deliberately left unspecified goes
  under `## Out of Scope` with a reason. Both registry fields are serialized
  only when set, so existing registries stay byte-identical.

  The four community brownfield extensions (Brownfield Bootstrap, BrownKit,
  Blueprint Index, Time Machine) were compared first. None validates an
  as-built spec against code at the requirement level, and that is what
  DocGuard adds. It composes with their drafts and never re-runs
  `/speckit.implement` over existing code. `grepEnvUsage` gains a `within`
  scope for this. A TestGuard claim with four faults defends the sync check.

- **`docguard specs require`, a spec-first change gate (#455,
  `specs/015-spec-first-gate`).** Validators evaluate a tree, so none of them
  can notice the spec that was never written. This command evaluates a
  change: the paths touched since the merge base with `--since`, the commit
  messages in that range, and an optional `--message-file` (a PR body, read
  from a file so an untrusted body never reaches a shell).

  A change to governed paths (`.docguard.json` → `specFirst.paths`) passes if
  it does any of these:
  - names an existing `specs/<dir>` path or Spec ID;
  - edits a spec's own files;
  - declares `Spec-Exempt: <release|deps|typo|test-only> — <reason>`.

  An invented reference never passes. The result is one of `covered`,
  `exempt`, `not-governed`, `uncovered` (exit 1) or `inconclusive` (exit 2:
  unknown base, shallow history, oversized inventory). A change that cannot be
  shown to name its spec is not treated as one that does.

  The GitHub Action runs it as `command: spec-first`. This repository enforces
  it in CI for `cli/**`. Replayed over the last 40 merges on `main`, 14 of the
  19 that changed `cli/` named no spec.

- **Spec Kit artifacts are first-class documents (#455,
  `specs/016-spec-kit-artifact-coverage`).** DocGuard is a Spec Kit extension,
  yet the three places that read project documents didn't know Spec Kit
  existed:
  - **Coverage map.** It reported every `specs/**` file as "outside any tier",
    36 of 55 untiered files in this repository. That buried the genuinely
    unenrolled documents and trained adopters to ignore the line.
  - **Constitution.** It sits in `.specify/`, a dot directory every walker
    skips, so it was invisible.
  - **Consequence.** DocGuard's own constitution said "Dependencies: None.
    Zero. Ever." next to a shipped runtime dependency for six months, and
    guard stayed green.

  Now:
  - Coverage has a `specKit` tier: top-level `specs/<feature>/**/*.md` plus the
    constitution. The field is additive, and untiered files here fell from 55
    to 18.
  - Metrics-Consistency and Reference-Existence read the constitution.
  - A new **`MET004`** compares runtime-dependency claims ("zero runtime
    dependencies", "Dependencies: None", "one npm dependency") with
    `package.json`. It flags the pre-v2 constitution and nothing else here.
    Only qualified wording counts, so "no dependencies between validators" is
    never compared. It is an escalation with no mechanical fix: the manifest
    may be the side that is wrong.

- **Instruction files that agents cannot finish reading are reported (#455,
  `specs/017-agent-instruction-budget`).** Codex concatenates `AGENTS.md` from
  the repository root down to the working directory and stops reading at
  32 KiB (`project_doc_max_bytes`). It drops the rest silently, and the nested,
  most specific rules come last, so they are the ones lost.

  The Structure validator now measures every chain. `AGENTS.override.md`
  replaces `AGENTS.md` in its directory, as Codex does.
  - **`STR004`**: a chain is over `agentInstructions.maxBytes`.
  - **Existing debt**: record a per-chain `agentInstructions.allowances` entry.
    The chain may then shrink, but any growth is a reviewed configuration
    change. The finding baseline cannot serve this purpose, because it
    normalizes the digits in messages.
  - **`STR005`**: an allowance has at least 1 KiB of slack and should be
    lowered.

  This repository's chain is 13,222 bytes.

- **Colliding spec numbers are reported (`SPK012`; #462,
  `specs/017-agent-instruction-budget`).** Parallel agents each pick
  "the next number" from their own checkout, which produces `specs/016-a` and
  `specs/016-b`. After that, "spec 016" is ambiguous. open-mercato abandoned
  numbering over exactly this problem. Timestamp-numbered feature directories
  never collide.

- **The Spec Kit extension manifest now says what it needs (#455,
  `specs/018-extension-manifest-hygiene`).**
  - **Spec Kit floor.** It said `>=0.1.0` while using per-event hook lists with
    priority (Spec Kit 0.10.0), `category`/`effect` (0.10.2) and
    `after_converge` (0.11.2). An older Spec Kit would install it, and the hooks
    would then silently fail to register. The floor is now `>=0.11.2`, and a
    contract test derives it from the features the manifest uses.
  - **New fields.** It declares `category: docs` and `effect: read-write`.
  - **Explicit hook priorities.** Every hook has one. The briefing runs at 5,
    ahead of the git extension's branch creation at the default 10, so a
    blocked briefing no longer leaves an empty feature branch behind.
  - **Non-schema keys.** `requires.framework` is removed. The GitHub workflow
    starters move from `provides.workflows`, whose name collides with Spec
    Kit's own workflows, to `x-docguard.github_workflows`.
  - **Tags.** There were 9, against the publishing guide's limit of 2–5, so the
    catalog script kept its own list. The manifest now carries the 5 tags, and
    the submission reads the floor, description, category, effect and tags from
    it.
  - **Manual-install template.** `templates/extensions.yml` told adopters to
    copy it into `.specify/extensions.yml` in a shape Spec Kit doesn't write. It
    is now the exact registry that `specify extension add` produces, and a
    contract test keeps it equal to the manifest's hooks.
  - **Stale count.** `commands/guard.md` no longer promises "160+ automated
    checks".

- **This repository now obeys its validator-isolation principle, and a test
  enforces it.** `cli/validators/docs-sync.mjs` imported
  `cli/validators/api-surface.mjs`, against Constitution IV. OpenAPI discovery
  moved to `cli/shared-openapi.mjs`. `api-surface` re-exports it, so existing
  importers are unaffected. `tests/validator-isolation.test.mjs` fails on any
  validator-to-validator import.

- **`tests/repository-hygiene.test.mjs` fails the build if any of it returns.**
  `.gitignore` stops known paths; these assertions stop the *content*, which is
  what survives a rename or a newly adopted tool: no tracked file may contain a
  private project identifier (held base64-encoded so the guard is not itself the
  leak) or an absolute `/Users/<name>/` or `/home/<name>/` path, and generated or
  machine-local agent state may not be tracked. All three fail against v0.42.1.

- **Metrics-Consistency finishes the "N tests" check it has promised since
  v0.8.2 (MET003).** The validator's header listed "N tests" among the numbers
  it governs, `actuals.tests` was computed on every run, and no pattern ever
  read it — so the README's Testing section said `33 tests across 18 describe
  blocks` from 2026-03-15 through 92 releases while the suite grew past 2,000
  cases, and every self-guard was green. A dead path a passing check cannot
  see.

  The actual is now the number of test cases *declared* in the test files
  (`it`/`test` call sites via the AST tier, `def test_`, `func Test`), which is
  a lower bound of what the runner reports: cases generated in loops run more
  than once. Measured on this repository, 1,721 declared against 2,085
  reported. So MET003 flags a documented count only when it is *below* the
  declared floor — stale for certain — and passes anything at or above it,
  because a static count cannot disprove it. The true number is only known by
  running the suite, so MET003 is review-only and never carries a mechanical
  fix; a `docguard fix --write` that wrote the floor would replace a stale
  number with a wrong one. The claim is bound to the project's own suite by
  the line's vocabulary (`npm test`, `pytest`, `go test`, "suite", "passing"),
  not by the word "docguard": a number about a study's tests or a sample
  output line is out of scope. Thousands separators parse as one number
  ("1,733 tests" is 1733, not 733), and a count under a version-pinned
  heading ("Results — v0.31.0", "released in v0.40.0") is history, not a
  current assertion.

- **The DocGuard technical brief** (`docs/docguard-explained.html`, #449): an
  eight-page, print-ready explainer of what DocGuard checks, what it cannot
  know, and how its findings are calibrated.

- **Releases cut the right version, publish their own notes, and pin what they
  ship** (`specs/026-release-readiness`).
  - The weekly scheduler's bump defaults to `auto`: minor when the curated
    [Unreleased] changelog has Added, Removed or Deprecated entries, patch
    otherwise. It previously defaulted to `patch`, so an unattended Monday cut
    of this release would have published 0.42.2.
  - The changelog cut moves the curated [Unreleased] notes under the new
    version and lists merged commits under their own `### Commits` heading.
    The old splice put a raw commit list above the notes, which gave every
    automated release two `### Changed` headings.
  - The GitHub Action installs the CLI version it was released with. It ran
    `npm install -g docguard-cli@latest`, so pinning `raccioly/docguard@vX.Y.Z`
    did not pin the CLI. The new `docguard-version` input overrides it, and
    `latest` still works when asked for.
  - The Homebrew tap is published by the release workflow. The formula is
    rendered from the published npm tarball, verified against npm's
    `dist.integrity`, and pushed to `raccioly/homebrew-tap` with a deploy key
    scoped to that repository. The tap had been hand-maintained and stopped at
    0.40.0. It needs a one-time `HOMEBREW_TAP_DEPLOY_KEY` secret; until then
    the job warns and skips.
  - The top-level `--help` names `generate --spec` and `specs
    preflight|complete|require`, and the config schema declares
    `specKit.untouchedClaimCheck`, which SPK010's help already told users to
    set. Tests now fail when either drifts again.

### Changed

- **The MCP `docguard_guard` tool returns each fact once by default**
  (`specs/037-compact-guard-response`). The full guard JSON repeated every
  finding up to three times: in `findings`, in `reportable`, and in
  `validators[].findings`. It also repeated each code's evidence on every
  finding. The compact form lists each finding once and each code's evidence
  once (`evidenceByCode`), and keeps validator status, counts and legacy
  messages. A standard applicability reason is stated once
  (`applicabilityReasons`), and `checkCoverage` drops `limitations`, which
  repeated the validators' applicability. It is 50–55% smaller on the
  benchmark fixtures, and about a quarter smaller when there are no findings. A reconstruction test proves every finding field, count and
  evidence object can be read back. Agents that need the old shape pass
  `detail: "full"`. `guard --format json` is unchanged; `--compact` prints the
  new form.
- **Entity diagrams are sorted.** `generate` writes DATA-MODEL's `erDiagram`
  with entities and relationships in name order, not file-walk order, so the
  same schema always yields the same diagram.
- **An unreadable source file marks the Architecture check `partial`.** It was
  skipped silently, so its imports were missing from cycle and layer checks
  without saying so.
- **The #455 guarantees are stated as TestGuard claims and probed (TestGuard
  0.15.0).** `testguard gate --changed origin/main` reported every source file
  that #455 changed as unclaimed. `testguard.claims.json` gains ten claims with
  20 exact-anchor faults, one per requirement that matters. Each fault is
  defended by its spec's tests, and the probe kills all of them. The AGENTS.md
  commands pin `testguard-cli@0.15.0`.

  The probe also exposed a TestGuard bug: any failure message that matches
  `/timed out/` is treated as a runner timeout. That turned two real kills into
  TIMEOUT verdicts, because the assertion's own message contained the regex
  `/timed out/i`. The delegation-timeout assertion is reworded to avoid it.

- **This repository runs its own Spec Kit workflow again (#455).** It was
  initialized with Spec Kit 0.3.0 for Antigravity, in the pre-manifest layout
  that `specify integration upgrade` cannot migrate, so it had no `converge`
  command and its templates and scripts were several releases behind. It is now
  on Spec Kit 1.0.13 with the `claude` (default) and `codex` integrations. The
  legacy `.agent/commands/speckit.*` and `.agent/skills/speckit-*` copies, the
  unmanaged `update-agent-context.sh` and `agent-file-template.md` are removed,
  and `.specify/memory/constitution.md` is unchanged. The core skills under
  `.claude/skills/speckit-*` and `.agents/skills/speckit-*` are tracked, so a
  clone can run the workflow. DocGuard's own extension is registered with
  `npm run speckit:dev` rather than committed as a copy of `extensions/`.

- **Constitution v2.0.0: it now describes the project it governs (#455).**
  v1.1.0 contradicted itself and the code while `guard` passed:
  - It said both "one runtime dependency" and "Dependencies: None. Zero. Ever."
  - It required a VS Code extension API that the repository does not have.
  - It counted 19 validators and 4 skills.
  - It claimed DocGuard bundles Spec Kit's core skills, which it does not.
  - It said every workflow hook is optional, while `brief`, `preflight` and
    `guard` are mandatory by design.

  The amendment drops the counts in favour of the authoritative sources. It
  restates Spec Kit integration as delegation to `specify` that must report
  failure, and adds three principles the repository already practises:
  local-first with no telemetry, honest assurance, and spec-first development.
  The AGENTS.md hook table had the same drift (it listed three of the five
  hooks) and is corrected.

- **Canonical-Sync reads every phrasing of the command total.** Only
  `ships N commands` was matched, so `Covers all 15 CLI commands` sat in the
  README's Testing section beside a correct `ships 23 commands` for the same
  92 releases. `covers all N`, `supports N`, `all N` and the `CLI` qualifier
  now count, and CSY002 quotes the stale phrase it found instead of
  paraphrasing it as "ships N".

### Fixed

- **The release cut passes its own suite** (`specs/051-release-cut-green`).
  - The first v0.43.0 cut failed before tagging, so nothing was published.
    Nine tests checked the CHANGELOG by reading only `[Unreleased]`, which the
    cut empties. They now read the notes added since the previous release, the
    same way before and after a cut.
  - The cut did not refresh this repository's `.agent/` skill copies. The
    `ensureSkills` call it used now needs a third argument; without it the call
    failed, and JSON mode hid the error. `sync-release-version.mjs` now writes
    the `.agent/skills` and `.agent/commands` mirrors in its own fail-closed
    transaction. `ensureSkills` throws when that argument is missing.
  - The release commit also left out `commands/`, whose pins the sync
    rewrites, so the release pull request would have failed its own pin test.
    The release-candidate policy rejected the `.agent/commands` mirrors. Both
    are fixed, and a replay of the cut on main's tree passes the full suite and
    the candidate validation.
  - CI's test runtime budget rises from 240s to 360s. The end-to-end tests of
    specs 040–050 put Node 18 at 211–241s through CPU contention between
    parallel test files; `guard` itself grew about 20%. A run failed at 241.5s
    with every test passing. 360s still trips on a PR #328-class runaway.
- **Fixes found by running this release against ten real repositories**
  (`specs/050-dogfood-findings`).
  - `score` and `fix` crashed with "agentFile.some is not a function" when
    `.docguard.json` set `requiredFiles.agentFile` to a string, which the
    config schema allows. Config loading now turns it into a list.
  - Schema-Sync reported "no DATA-MODEL.md exists" for a project whose
    nested DATA-MODEL.md (`docs-canonical/03-architecture/DATA-MODEL.md`)
    was listed in its config. A document role now resolves to the one
    canonical document with its file name when the default path is missing;
    two such documents keep the default, and an explicit `docs.roles` mapping
    still wins.
  - Metrics-Consistency read `| Dependencies | 5 |` in a scoring table's
    `Max Points` column as "claims 5 runtime dependencies". A table row now
    counts only when its column header names a count.
  - Metrics-Consistency read "2 External Dependencies" in a plan template as a
    package count. A number of "external dependencies" now counts only when
    its line names software (npm, package, runtime, library, install);
    "zero external dependencies" is still checked. "No npm dependency" in the
    singular (a change that added none) is no longer read as the package count.
  - Metrics-Consistency (MET003) compared every "N tests" with the suite,
    including a commit-pinned subset ("49 frontend files (606 tests) pass on
    `9c55dac6`"), a feature's own spec research, and a dated plan. It now
    checks only claims about today's whole suite.

- **`docguard init` no longer reports a Spec Kit integration that does not
  work** (`specs/048-spec-kit-integration-honesty`, spec 048). Each defect was
  reproduced with `specify` 1.0.13.
  - With Spec Kit's `generic` integration (the default when no agent is
    detected), the mandatory hooks `speckit.docguard.brief` and
    `speckit.docguard.preflight` named commands that existed nowhere, because
    Spec Kit registers no extension command for `generic`. `init` now writes
    the `speckit.docguard.*` commands into the generic commands directory, and
    says "Workflow hooks active" only after every mandatory hook in
    `.specify/extensions.yml` resolves to a file. A missing one is named with
    its expected path.
  - A registered extension from an older DocGuard was reported as "already
    registered" forever. `init` now re-registers it when the version differs
    (keeping its priority); a disabled registration is left disabled.
    `docguard upgrade` reports out-of-date agent files and extension, and
    `upgrade --apply` refreshes them.
  - The command files ran `npx --yes docguard-cli@latest`, an unpinned
    download, and the skills ran `npx docguard-cli`. Every command and skill
    file now runs `docguard` from PATH, and otherwise
    `npx --yes docguard-cli@<version>` pinned to its release; the release
    version sync moves the pin.
  - Suggestions named commands that do not exist (`/docguard.diagnose`,
    `/docguard.verify`, `/docguard.feedback`, `/docguard.init`). They now name a
    slash command only when its file exists for the project's agent, in that
    agent's form (`/speckit-docguard-guard` in Claude Code), and print the CLI
    command otherwise. `setup` no longer offers `/speckit.constitution` only
    when Spec Kit is missing.
  - In a Claude Code project `init` wrote `.agent/skills/` and
    `.agent/commands/`, which Claude Code does not read. DocGuard's skills now
    go to `.claude/skills/` (or another skills integration's directory); `.agent/`
    is used only for `generic` or an agent DocGuard cannot place.
  - The summary said "Created: 12 files" and counted `.specify/` as one. It
    now counts DocGuard's files, the agent files and the files `specify` wrote,
    one by one.
  - One Spec Kit floor, 0.11.2: `init` read 0.10.0 while the manifest required
    0.11.2, so on 0.10.x–0.11.1 it initialized Spec Kit and then failed to
    register. `init` now checks `specify --version` first.
  - `init --help` lists `--no-spec-kit` and `--spec-kit`. The README said
    `--no-spec-kit` skips `.agent/`; it skips Spec Kit only, and DocGuard's own
    skills still install.

- **Command output is true and machine-clean** (`specs/049-output-ux`).
  - `guard --changed-only --format json` (and `sarif`, `junit`) printed its
    "N file(s) changed" note on stdout before the payload, so JSON consumers
    failed. The note now goes to stderr in machine formats.
    `memory --pack --stdout` and `llms --stdout` no longer print the banner,
    and `fix --doc <name> --format json` returns JSON.
  - `NO_COLOR` is honoured, and colour is off when stdout is not a terminal.
    `FORCE_COLOR` turns it back on (`FORCE_COLOR=0` off).
  - The sync loop ends. GST002 now suggests `docguard sync --write --force`
    for a document not marked `docguard:generated`, and that command
    refreshes it. `sync` no longer says "up to date" when it skipped a stale
    section: it names the section and the command that writes it (including
    `--allow-partial` for a partial graph). A `--force` preview suggests
    `--write --force`. `sync --since <ref>` exits 1 when git cannot resolve
    the ref, and "Prose to review" names only sections the document has.
  - `upgrade --help` describes both jobs: the npm release check and the
    schema migration, and that `--apply` installs the release globally. The
    new `--schema-only` migrates `.docguard.json` without contacting npm; the
    schema-behind note suggests it.
  - Smart-mode `init` writes the `.docguard.json` it inferred, so later
    commands stop asking for `init` and `guard` stops exiting 3. The command
    reference lists all four guard exit codes (0, 1, 2, 3).
  - Doc Sections reports under its own key, `docSections` (with
    `parent: "structure"`), instead of sharing `structure` with the Structure
    validator. Existing configs keep working: unless a config names
    `docSections`, `validators.structure`, `severity.structure` and a
    `structure` N/A marker still apply to it. STR003 findings carry
    `validator: "docSections"`.
  - Doc ownership checks source files at the root of a source directory
    (`src/pricing.mjs` beside `src/api/`) under default roots.
    `trace --owners --suggest` covers them and names only documents that
    exist. `trace --reverse` names the entries of a tie.
  - `docguard_docs_for_path` searches every agent instruction file (nested
    `AGENTS.md`, `.claude/rules`, `.cursor/rules`, `.github/instructions`),
    and each item carries the line's `text`. `rules --for` follows Claude
    Code `@path` imports (5 hops) and counts their bytes, PSR003 counts them,
    and a missing import is PSR002.
  - Smaller fixes:
    - `review --prune` with nothing to prune says so;
    - `review --suggest` without a document exits 1;
    - a `covers=` glob fingerprints tracked files only;
    - `doc_structure` no longer counts one byte too many for the last heading;
    - REF001's location is the document's project-relative path.

- **Go, Spring and Rails routes are reported at the path they are served
  under** (`specs/047-go-spring-rails-routes`). On eight reference projects the
  scanner found 6 of 80 routes and reported 43 that do not exist; it now reports
  exactly the 80. Each wrong route had been two false API findings.
  - Go: a route on a gin, echo or fiber group lost the group's prefix
    (`users.GET("/:id")` under `/api/v1/users` became `GET /:id`), and
    `GET("")` on a group was dropped. chi and fiber (`r.Get`) were not read at
    all. Prefixes now compose through blocks, functions, files, chi
    `Route`/`Mount`, gorilla `PathPrefix().Subrouter()` and
    `http.StripPrefix`. Go 1.22 patterns (`"GET /items/{id}"`) are read, and
    `_test.go` files, comments and HTTP client calls no longer count.
  - Spring: a class base written `@RequestMapping(path = …)`, `value = …` or as
    an array was ignored, so a bare `@GetMapping` became `GET /`.
    `@GetMapping(path = …)`, arrays, constants and every
    `@RequestMapping(method = …)` were missed. A mapping in a comment and a
    `@FeignClient`'s outbound mappings were reported as routes.
  - Rails: `namespace`, `scope`, `only:`, `except:` and nesting were ignored,
    so `namespace :admin do resources :users, only: [:index, :show] end` gave
    seven `/users` routes. `resource`, `member`, `collection`, `root`, `match`,
    hash-rocket routes, concerns and `draw` files are now read, and update is
    reported as `PATCH` and `PUT`, as `rails routes` lists it.
  - A route whose path or prefix is not literal is omitted, never guessed.
  - Go framework detection reads versioned module paths
    (`github.com/labstack/echo/v4`, `go-chi/chi/v5`, `gofiber/fiber/v2`), which
    left those projects' routes unscanned, and recognises gorilla/mux.

- **Read-only commands no longer install anything**
  (`specs/042-read-only-commands`).
  - Before every command, the dispatcher installed DocGuard's agent skills
    and slash commands (17 files under `.agent/`) and printed "Spec Kit is not
    initialized". It skipped only the commands on a hand-kept list.
  - Commands missing from that list scaffolded:
    - `rules --for`, documented as read-only;
    - the `generate --spec <area>` preview and the `sync` dry run;
    - `reconcile`, `upgrade` (the report), `watch` and `hooks --claude`;
    - a mistyped command name, before it failed with "Unknown command".
  - Now only `docguard init`, and the aliases that run it, install skills and
    commands. Every other command, in every mode, writes only the outputs it
    documents.
  - To refresh the installed skills after upgrading DocGuard, re-run `docguard
    init`. It keeps existing files.
- **DocGuard's `.docguard/` state no longer ends up in commits.** `guard`,
  `sync`, `generate --plan`, `ci`, `memory --pack` and others write a plan
  cache, history or context pack into `.docguard/`. Nothing ignored that
  directory in a user's project, so `git add -A` committed it, and the next
  `memory --pack` reported `dirty: true`.
  - Each writer now creates `.docguard/.gitignore` containing `*`, as pytest
    and ruff do for their caches. An existing `.gitignore` there is kept, and
    the project's own `.gitignore` is not touched.
  - `memory --pack`, `report`, `reconcile`, `specs complete` and `specs
    reanchor` no longer count files under `.docguard/` as uncommitted changes.
  - If you already committed them, `git rm -r --cached .docguard` untracks
    them.

- **A project's first spec passes the generated-spec preflight**
  (`specs/040-spec-preflight-first-spec`). The mandatory `before_tasks` hook
  runs `specs preflight --path <draft>`. With no registry it blocked on
  SPR001, and after `specs --write` it blocked on SPR004 and SPR001 while
  `specs --check` said CURRENT, so no project could get past its first spec.
  Preflight now checks the registry against every spec except the draft: the
  draft's own entry may be missing or stale. A registry stale for any other
  spec still blocks, and the briefing lists the same specs with and without
  `--path`.
- **`docguard specs approve` records approval.** Approving a spec meant
  editing `.docguard-specs.json` by hand, and SPC002 did not say so.
  `specs approve --id <id> [--delivery planned|in_progress|implemented]
  --write` sets the reviewed approval and delivery state. It refuses
  `verified` and `released`, which only `specs complete` records, and never
  moves a verified spec back. A `**Status**: Approved` line in spec prose is
  still not read. SPC002 now names the command.
- **`docguard explain SPC001` works.** The SPC codes `specs complete` and
  `specs reanchor` print had no entry, so `explain` answered "No matching
  validator". All eight are explained, in the CLI and the MCP
  `docguard_explain` tool. They are blockers, not findings, so
  `findingSeverity` still rejects them.
- **The spec-first gate no longer names DocGuard's own spec in your
  project.** The fix hint suggested `specs/015-spec-first-gate`. A Spec ID
  written after `Spec:` or `Spec ID:` that matches no spec is now listed as
  unresolved, as an unknown path already was. The docs state the exemption
  reason's 10-character minimum.
- **`specs complete` prints the real transition.** It printed
  `implemented→verified` for a planned or already verified spec.
- **`specs reanchor --to HEAD` works.** `--to` accepted only a full SHA. It
  now takes anything git resolves to a commit (a branch, tag, `HEAD` or a
  short SHA) and records the full SHA. A value starting with `-` is refused.

- **Go, Java, Kotlin, Ruby, Rust, PHP and C# projects no longer pass checks
  DocGuard could not perform** (specs/043-fallback-language-coverage).
  - **Coverage:** a language with no syntax tree (`fallback-language`) now
    makes the owning validator `partial`, naming the language and the file
    count, as the README always said. Spring, Rails, Go and Rust routes carry
    `parserTier: "fallback-language"` instead of `not-applicable`.
  - **Env vars:** found in Go (`os.Getenv`, `os.LookupEnv`), Ruby (`ENV[]`,
    `ENV.fetch`), Java and Kotlin (`System.getenv`, `@Value("${X}")`), C#,
    PHP (`getenv`, `$_ENV`, `env()`) and Rust (`env::var`), and in Spring
    `application*`/`bootstrap*` placeholders. The env scan also reads a
    root-level Go module's `cmd/` and `internal/` and a Rails app's `config/`.
    A source language with no env patterns makes Environment `partial`, and
    `diff` says which files it did not read. Before, a renamed Go env var
    produced no finding, and `diff` called a still-used one "not found in
    code".
  - **Spring's `com.example` package** is product code. A segment below
    `src/main/{java,kotlin,scala,groovy}`, or `example(s)`/`sample(s)` after
    a reverse-domain root or Go `internal`, is a package name, not an
    examples directory.
  - **Route discovery** reaches a standard Maven layout: the depth-5 limit is
    now depth 32 with a 20,000-file cap, and hitting the cap is reported.
  - **Empty surfaces are gaps:**
    - a detected Spring, Rails, Go or Rust framework whose patterns match no
      route makes `apiSurface` `partial`;
    - so do routes found only under test, fixture or example paths, naming
      `detection.includeNonProduct` (now in the config schema and
      DATA-MODEL).
  - **Symbol map and module graph:** they say which languages are not
    analysed instead of "No import edges were found" or "_No source modules
    found_".

- **Security: MCP tool calls stay inside the served project.** `docguard mcp`
  accepted any existing directory as a tool call's `projectDir`, over stdio and
  HTTP. The documentation tools return document text, so a client could read
  Markdown anywhere the server's account could read: `docguard_read_section`
  with the parent directory as `projectDir` returned a file outside the
  project. Now `projectDir` must resolve (symlinks followed, relative paths
  against the served directory) to the directory the server was started for
  (`--dir`, else its working directory) or a directory inside it. Anything
  else, existing or not, gets one `isError` result naming the served
  directories. Every tool that takes `projectDir` follows the rule. To serve
  several projects from one server, pass `--root <dir>` for each tree
  (repeatable); a `--root` that does not exist stops the server at startup.
  Calls without `projectDir` behave as before (spec 041).

- **DocGuard's generated documents pass DocGuard's own checks**
  (`specs/044-generated-docs-consistency`). On fresh Express, Next.js,
  FastAPI, Django and Go projects, `guard` and `diff` run straight after
  `generate`, `generate --plan --write`, `init`, or `init` plus
  `generate --spec --write` used to report 2–22 findings about DocGuard's own
  output. They now report none; an end-to-end test runs all 25 combinations.
  - The API reference parser counts `GET /` and the `ALL`/`ANY` methods, and
    messages keep the path as written (`/users/:id`, not `/users/{}`). Gin's
    `Any` routes are scanned.
  - `diff` reads entities from the plan's entity table, and its tech-stack
    comparison is guard's DDF001 reader, so comments and negations no longer
    count.
  - `generate --plan --write` writes an H2 heading for each section it creates
    (or places the section under a heading the document already has), so
    STR003, ENV001 and ENV002 no longer fire on scaffolded docs; TEST-SPEC gets
    a Test Categories task beside Coverage Rules. Plain `generate` writes
    "Introduction and Goals" and "Entities". Its ARCHITECTURE.md was emitting
    literal backslashes before every code fence and `\n` between table rows;
    fixed.
  - TRC003 no longer tells you to delete a document marked
    `docguard:generated true`. TRC002 counts a document as linked when it cites
    an existing source file or directory, and generated tables now cite their
    sources. The as-built spec carries SC-001 (SPR007 reports no drift) and,
    when tests exist, SC-002, so SPK003 passes.
  - `docs-canonical/`, `docs-implementation/` and a Spec Kit `specs/` are no
    longer listed as code modules or reported by DCV003, so guard no longer
    reports the component map stale (GST002) straight after `generate`. DCV003
    names a root directory as `internal/`, not `go-svc/internal/`. DCV001 skips
    `.docguard-specs.json` and DocGuard's other state files.
  - Template placeholders are not claims: the init ARCHITECTURE template keeps
    its IaC examples inside a comment (no more `Terraform`/`DynamoDB`
    "documented but not found"), the REQUIREMENTS template's example rows
    define no requirement IDs (eight TRC004s on a fresh init), and ENV004
    ignores `.env.example` named only in a comment.
  - Plain `generate` writes the handler's function name, or `inline` (not
    `res`/`async`); marks a variable read with a default as Required "No" and
    shows the default; names the JWT library in SECURITY.md (the integrations
    scanner now reports `jsonwebtoken`, `PyJWT` and similar as Auth).
  - `generate`, `generate --plan` and `diff` document and compare one set of
    environment variables: `.env.example`/`.env.template` plus the names read in
    code, now including Go's `os.Getenv`/`os.LookupEnv`. Setup steps mention
    `.env.example` only when it exists.
  - Plain `generate` reads routes, entities, tech stack, test files and source
    modules through the scanners guard checks with. Django's `tests.py`,
    pytest and Go test files are test files; entity files are cited
    project-relative instead of as absolute machine paths.
  - Re-running `generate --plan --write` no longer replaces prose an agent
    wrote in a `source=human` section with the task placeholder, and skips
    `pinned` code sections as `sync` does. A document DocGuard wrote (marked
    `docguard:generated true`, or an init template nobody edited) gets no
    `.bak` when every byte outside its code sections is preserved; your own
    documents, and any other change, keep their backup.

  **After upgrading:** projects scaffolded by an earlier `generate --plan
  --write` may see GST002 once, because the plan's tables gained a Source column
  and the environment table gained Required and Default. Run
  `docguard sync --write` to refresh them.

- **Python web projects are read accurately** (`specs/046-python-extraction`).
  Measured on a FastAPI reference project and a Django reference project, with
  and without `python3`:
  - FastAPI/Flask routes compose every prefix (`APIRouter(prefix=)`,
    `include_router`, blueprints, `mount`) across modules and under any router
    name; `/api/v1/users/{user_id}` was reported as `/{user_id}`, and two
    `GET /` routes collapsed into one as-built fact. Router-level
    authentication dependencies mark their routes.
  - Django routes follow `ROOT_URLCONF` through `include()`, `re_path` and DRF
    router registrations; an include mount is no longer reported as an
    endpoint (`ALL /api/`). `<int:pk>` compares equal to `{pk}` (path
    normalization turned it into `<int{}`).
  - SQLAlchemy 2.0 models (`Mapped`/`mapped_column`) and Django models are the
    entities; Pydantic payloads are not, unless there is no ORM. Relationships
    carry one-to-many, many-to-many or one-to-one, one edge per relationship,
    never to a missing entity or labelled `undefined`. Diagram types read
    `str`, not `Optional_str_`. Guard's schema check reads the same scanner
    as `generate`, so the two agree; it now also checks SQLAlchemy models.
  - `BaseSettings` fields (`env_prefix`, `alias`, `validation_alias`) and
    `environ.get()` after `from os import environ` are environment variables.
  - `init --skip-prompts` types a FastAPI project as `api` (it said `library`):
    one project-type detector. Plain `init` on a Django layout scans the code
    instead of prompting. A `pyproject.toml` dependency with extras no longer
    ends the dependency list.
  - Without `python3`, `generate --plan` (text and JSON) and `generate --spec`
    report the pattern tier with `low` confidence and a note, pattern-tier
    sections are partial, and SPR007 findings carry the facts' parser tier.
    The module graph says the interpreter was unavailable instead of "No
    source modules found".
  - The as-built test list no longer counts `tests/__init__.py`; the symbol
    map lists module-level names such as `app` and `settings`.

  Upgrading: guard may report new SCH002 warnings for SQLAlchemy models and
  new ENV findings for settings fields that DATA-MODEL.md or ENVIRONMENT.md
  do not document yet.

- **JS/TS extraction matches Express and Next.js projects**
  (`specs/045-js-ts-extraction`). On two scratch projects with a hand-written
  ground truth, DocGuard found 1 of 8 Express routes, 0 of 6 entities, 3 of 9
  env vars and 6 of 16 import edges. Now every count matches:
  - `router.route('/x').get().post()` chains are routes, and a router imported
    through a `tsconfig` path alias keeps its mount prefix.
  - Auth is judged per route: its own middleware or handler, an earlier
    `use(auth)`, auth middleware on the mount above it, or a Next.js
    `middleware` matcher. A `req.user` read in one handler no longer marks
    every route in the file, and each Next.js handler is judged by its own
    body.
  - Env vars read by destructuring (`const { A, B = 'x' } = process.env`) are
    found. Every read records its file, line and default on `grepEnvUsage`'s
    `sites`. Next.js `pages/`, `components/`, `hooks/`, `utils/`,
    `middleware.*` and `next.config.*` are scanned.
  - The import graph (and so the symbol map, `impact` and the module diagram)
    resolves `compilerOptions.paths` and `baseUrl` aliases, following
    `extends`.
  - Drizzle schemas are found from `drizzle.config.*` or a search of the source
    roots, each file once. Columns with options, multi-line chains and
    `.references(..., { onDelete })` are kept; types read `serial` and `enum`.
  - Mongoose `{ type, required, ref }` fields, nested objects, arrays of refs
    and `lib/models` are read.
  - Prisma enums are reported apart from entities; each relation is drawn once;
    a `@default("{}")` no longer cuts a model short.
  - The plan's tech-stack table lists ORM, UI and auth libraries (Prisma,
    Drizzle, React, NextAuth.js, …) when there are any.
  - As-built specs list a Next.js handler once, as its route. Route and env
    facts cite a file and line.
  - Guard's schema check and `generate` discover entities through one
    function, so they agree. Guard now also checks Mongoose models.

  Upgrading can change findings on JS/TS projects: SCH002 for Mongoose models
  or Drizzle tables not yet in DATA-MODEL.md, ENV003 for env vars now found,
  GST002 for tech-stack and entity-diagram sections drawn from the corrected
  facts, and fewer 🔒 routes where auth was inferred from unrelated text.

- **STR005 is informational, as spec 017 requires.** The validator asked for
  `severity: 'info'`, which the finding constructor only accepts as `error` or
  `warn`, so it became a warning: slack in an instruction allowance turned
  guard to WARN (exit 2) and failed `ci --fail-on-warning`. A code can now be
  registered as informational (`CODES.<code>.defaultLevel`); its findings
  resolve to `info` with enforcement source `code`, validator severity leaves
  them there, and `findingSeverity.<CODE>` still overrides. A finding's own
  `severity` stays `error` or `warn`. Guard's note names these codes instead
  of blaming `severity=low`, and a test rejects any other literal severity in
  a detector.
- **Traceability reads `@doc` annotations in JSDoc blocks.** The pattern
  required `//`, `/*` or `#` immediately before `@doc`, so the common form
  (`/**\n * @doc API-REFERENCE.md\n */`) linked nothing. It now shares one
  reader with the MCP doc tools, which also ignores `@doc` inside string
  literals (`specs/032-mcp-doc-tools`).

- **`sync --since` narrows the sections it says it narrows**
  (`specs/029-sync-section-scope`). The matcher table was keyed
  `endpoints-table`, `entities-table`, … while the plan emits `endpoints`,
  `entities`, …, so eight of ten generated sections refreshed on every change,
  docs-only changes included. `reconcile` listed mechanical sections by those
  non-existent names. The test for the table asserted nothing; it now fails
  whenever the table and the plan's section IDs differ.

- **The validator-isolation test catches a bare side-effect import**
  (`import './other.mjs'`). Its pattern matched only `from '...'` and dynamic
  `import('...')`, so one validator could load another unnoticed
  (Constitution IV). Six new TestGuard claims cover finding channels, feedback
  sampling, adjudication, API-contract omissions, field-warning precision and
  validator isolation; each of their 22 faults is caught.

- **`reconcile` traces a change that cites a canonical requirement**
  (`specs/027-canonical-requirement-links`). A test annotated
  `@req docs-canonical/REQUIREMENTS.md#FR-024` cites approved intent as exactly
  as a spec link, but was classified `unsupported_or_ambiguous`, which blocked
  `specs complete` for every spec whose window contained it. Only IDs declared
  in the named document count; an invented citation stays unsupported.

- **`generate --spec --write` writes the registry inside the spec's file
  transaction** (`specs/024-as-built-specs`). It used a plain
  `writeFileSync` with a hand-written rollback, outside the safe-write rule
  every other lifecycle write follows. A failed registry write still leaves
  neither the spec nor its directory, and a test now pins that.
- **Requirement IDs FR-016, FR-017 and FR-018 each named two requirements in
  `docs-canonical/REQUIREMENTS.md`.** The second set is now FR-022, FR-023
  and FR-024. The renumbering exposed that the first set was counted as
  tested only through annotations meant for the second; their tests now
  reference them by qualified ID.

- **SPK010 no longer flags a directory a task names as context when the feature
  changed files inside it** (#458, `specs/025-spk010-directory-claims`). Git
  lists files, never directories, so a task naming `src/game/` beside its
  deliverable `src/game/liveness.js` was reported as "never changed". A named
  directory now counts as touched when any path strictly under it changed in the
  feature's window. A directory with nothing changed inside is still reported. A
  sibling that shares the prefix (`src/gameplay/`) does not count, and a file
  claim still needs its own change.

- **A merged release publishes within 10 minutes, not up to an hour (#447,
  `specs/023-release-dispatch-window`).** The scheduler waits 10 minutes for
  the release PR to merge, and maintainers rarely approve its workflows that
  quickly, so publication nearly always fell through to the hourly tag sweep.
  The sweep now runs every 10 minutes and is described as the normal route.
  Its no-op path is a version check. A `workflow_run` dispatcher (option B)
  stays rejected: release PR #380 proved the listener only sees the
  approval-required completion.

- **The CI test-runtime budget no longer fails on runner noise.** It was set to
  120s when normal runs took 33–51s. The suite has since doubled, and identical
  code now runs anywhere from 64s to 122s on CI, so the gate failed at random.
  #467 went red at 121.7s with 2189/2189 tests passing. The budget is now 240s,
  which restores the original ~2× margin and still catches the PR #328
  catastrophe (+165s).

- **A sandboxed run no longer looks like a clean pass (#455,
  `specs/022-unreadable-git-metadata`).** Agent sandboxes such as ai-jail mount
  a linked worktree but hide the gitdir its `.git` file points at. Every git
  command then fails. Freshness, Diff-Suspicion and Reference-Existence treated
  that like a project with no repository and reported `no-matches` ("nothing to
  check"), which keeps the top badge grade. Reproduced on this repository: the
  run printed `PASS — All 608 checks passed` while three validators had done
  nothing.
  - Git state now has three values: readable, absent, and unreadable (a `.git`
    exists, or git is missing, and git fails).
  - With unreadable metadata, those three report `missing-prerequisite`, and
    the Spec-Kit untouched-task check reports `partial`. The reason carries
    git's own error and the sandbox remedy (ai-jail: `--worktree`).
  - A project with no `.git` at all behaves as before.
  - Freshness drops its private copy of `git rev-parse`.
  - `ENVIRONMENT.md` documents running DocGuard inside an agent sandbox.

- **Three lifecycle-evidence gaps found by building DocGuard with its own hooks
  (#455, `specs/021-lifecycle-evidence-gaps`).**
  - **`SPR006`.** Spec 014 was fully implemented, with every task checked,
    before any source file carried `@implements`. Guard said nothing.
    `reconcile` called the changed files "unsupported", and only `specs
    complete` reported the gap, after the fact. The Spec-Registry validator now
    escalates any spec with checked tasks and no implementation annotation. Its
    first run caught spec 018, whose YAML and Python changes carried none; they
    are now annotated.
  - **`specs --write` names what it did not count.** Evidence comes from
    tracked files only. A registry written before `git add` on a new test file
    reads CURRENT, then goes stale as soon as the commit lands. Untracked,
    annotated test files are now listed in the output and in
    `untrackedEvidence`.
  - **YAML annotations count.** `# @implements …` in `action.yml` and CI
    workflows is read as implementation evidence, so changes to the GitHub
    Action and to CI can be attributed to a spec.
  - **Evidence is counted once per file during a conflicted merge.** `git
    ls-files` lists an unmerged path once per stage, so a registry written
    mid-merge counted that file's evidence up to three times. This was found
    while syncing this very branch with `main`.

- **Four open field reports closed out (#438, #437, #436, #454;
  `specs/020-field-report-followups`).**
  - **#454.** In a husky, lefthook or simple-git-hooks repository, `docguard
    hooks` found the manager's dispatcher and advised "re-run with --force".
    Following that advice replaced the dispatcher and disabled every hook the
    manager runs. DocGuard now detects the manager. It never writes into the
    manager's hooks directory, even with `--force`, and prints the exact line
    to add and where it goes (for example `.husky/pre-commit: npx docguard-cli
    guard --changed-only`).
  - **#438.** The claims-unverified badge disappeared whenever the count was
    unknown, which is always under `--changed-only`, leaving the pass badge
    alone. It now reads `claims_unverified-unknown`. The two honesty lines
    ("…do not establish factual accuracy", "…configured gates passed…") and
    their place above the nudges are now covered by a regression test.
  - **#437.** The baseline line says what it hides as well as how much it
    hides, for example `3 pre-existing finding(s) suppressed — 2 error · 1
    warning`. The guard JSON carries `baselineBySeverity`.
  - **#436.** The upgrade path that clears the schema nudge now has a test:
    `upgrade --apply` migrates `.docguard.json` even when the global install
    fails, and the next guard run prints no nudge. The nudge still prints while
    the schema is behind, because it can now always be cleared by the command it
    names.

- **`.docguardignore` means the same thing to every check (#455,
  `specs/019-ignore-and-todo-parsing`).** There were two parsers. The one in
  `cli/shared-ignore.mjs` treats a gitignore-style `dir/` as the directory and
  everything under it. `cli/shared.mjs` kept a private copy that never received
  that fix, and it compiled `dir/` into a pattern that matched nothing. Guard's
  coverage map, Metrics-Consistency, Metadata-Sync, agent readability and
  semantic-claim extraction all used the broken copy, so `fixtures/` was
  honoured by some checks and silently ignored by others. This repository's
  own ignore file worked around it by listing both `Research/` and
  `Research/**`. The copy now delegates to the single implementation, and a
  parity test runs this repository's own patterns through both.

- **TODO annotations parse the way developers write them.**
  - `// TODO(ana): fix retries` used to be reported as `ana): fix retries`; the
    author is now stripped.
  - Bare `// TODO fix retries` and `// FIXME fix retries` were not recognised
    at all; now they are.
  - HACK, XXX, TEMP and WORKAROUND are ordinary words in comments ("TEMP
    directory", "no HACK needed"), so they still need a `:`, a spaced `-`, or an
    author.

  This supersedes #453 (Jules). That PR made every keyword match a bare word;
  its tests are kept, with precision negatives added. The precision benchmark
  comparison still passes.

- **`docguard init` sets up Spec Kit again, and says so when it cannot (#455,
  `specs/014-specify-init-delegation`).** Spec Kit 0.10.0 removed `--ai`,
  `--ai-skills`, `--ai-commands-dir` and `--no-git`. DocGuard kept passing them,
  so on every current Spec Kit the delegated setup exited with
  `No such option: --ai`, and the error was hidden:
  - `init` printed "had issues" with no cause unless `--debug` was passed.
  - The per-command path discarded the error entirely.
  - A success message claimed "9 skills installed" without counting anything.

  Delegation now lives in one module, `cli/spec-kit-delegation.mjs`:
  - It reads the options the installed `specify init --help` documents and
    always passes an explicit, non-interactive `--integration <key>`. Without
    one, Spec Kit silently picks Copilot.
  - It reports a CLI older than 0.10.0 with the upgrade command.
  - On failure it prints Spec Kit's own error and the exact command to run by
    hand.
  - It then registers DocGuard's extension from the directory shipped in the
    package (`specify extension add … --dev`), so the hooks run. This is
    offline and version-matched, because the catalog entry lags the release.

  Agent detection reads `.specify/integration.json` before the legacy
  `init-options.json` and applies the #190 allowlist to both. `.agents/` no
  longer implies Antigravity: Spec Kit's codex, agy, zed and muse integrations
  all install there. Each requirement carries an `@implements` annotation at
  its implementation site, so `reconcile` and `specs complete` resolve the
  changed files to the spec.

- **Only `docguard init` may initialize Spec Kit.** The Spec Kit gate ran on
  every write-capable command. Correcting the flags alone would have made
  `sync`, `fix` and `generate` run `specify init --here --force` against an
  adopter's repository. The gate now prints one hint line at most, and prints
  nothing under `--no-spec-kit`, the starter profile, `--quiet` or JSON output.
  The not-installed box also lost its unmeasured "4 skills / 13 skills" counts.

- **Stopped publishing private project identifiers and local developer state.**
  A retired bug-spec's directory name carried the slug of a private downstream
  project, and it survived the generic-references pass in #411/#413 in two
  places: the `.docguard-archive.json` tombstone for that spec, and the v0.22.0
  CHANGELOG entry that cited the spec directory. Both are redacted. The archive
  entry keeps its recoverability: `path` is documented as the *former* path and
  `restore` as a *convenience* command derived from it (DATA-MODEL.md), while the
  recovery contract is `archivedFrom` + `blob`, so the entry now restores by
  content identity — `git cat-file blob <sha> > <path>` — which was verified to
  reproduce the retired document byte for byte.

- **`assets/demo.tape` is reproducible on any machine.** It pinned an absolute
  `Env PATH` naming one developer's home directory, a since-deleted worktree and
  a since-upgraded Node version, so the recording was broken for its own author.
  It now derives the wrapper path from `$PWD` inside a `Hide`/`Show` block, which
  keeps the setup out of the frame. Record from the repository root.

- **Untracked generated and machine-local state that a `git add -A` had swept in.**
  `.specify/extensions/.cache/` is a Spec Kit HTTP cache that is re-downloaded
  from the `catalog_url` it records, so the committed copy was a frozen snapshot
  (2026-03-17) that aged while looking authoritative; it entered in 96e2dd8. All
  of `.claude/` was OpenWolf-local and unusable in a fresh clone — `settings.json`
  registered five hooks running `.wolf/hooks/*.js`, which this repository ignores,
  and `rules/openwolf.md` told agents to consult `.wolf/` files a clone does not
  have; both entered in fc73116, a validator-fix commit that also captured all of
  `.wolf/`. This is the same defect as `.codex/hooks.json` (#440) and the stray
  `*.bak` (#443). `CLAUDE.md` now states that OpenWolf is optional local tooling
  instead of instructing every agent to read files that are not there. The rest of
  `.specify/` — templates, scripts, constitution — is source and stays tracked.

- The README's Testing section: the test count, the command count, and the CI
  matrix (Node 24 has been in the matrix since the R5 release). Both stale
  numbers are the ones the two validator changes above now catch, and the
  exact sentences are their regression controls.

### Commits

- chore: verify spec 051 (#511)
- fix: the release cut passes its own suite (spec 051) (#510)
- chore: verify specs 040-050 and refresh the brief for v0.43.0 (#509)
- chore: completion evidence for specs 042-048 and approve 044 (#508)
- fix: three defects found by dogfooding real repositories (spec 050) (#507)
- fix: DocGuard's generated docs pass DocGuard's own checks (044) (#504)
- fix: honest Spec Kit integration — hooks that resolve, version refresh, pinned runner, real hints (spec 048) (#506)
- fix: truthful, machine-clean command output (spec 049) (#505)
- fix: accurate JS/TS extraction for Express and Next.js projects (spec 045) (#503)
- fix: read Python web projects accurately (FastAPI, Flask, Django; both parser tiers) (#502)
- fix: report Go, Spring and Rails routes at the path they are served under (#500)
- fix: read-only commands write nothing; .docguard/ ignores itself (#501)
- fix: let a project's first spec pass the generated-spec preflight (#499)
- fix: report partial coverage where DocGuard reads a language by pattern only (spec 043) (#498)
- fix: confine MCP tool calls to the served project directories (#497)
- chore: verify spec 039, re-verify 017, and correct the brief's test count (#496)
- test: evidence for spec 039 FR-006 (schema, docs and explain describe assetPaths) (#495)
- docs: update the technical brief for v0.43.0 and add its PDF (#494)
- feat: reviewed asset paths attribute frozen files in spec reconciliation (spec 039) (#493)
- chore: verify specs 037 and 038 at main's tip (#492)
- fix: link the evidence specs 037 and 038 need to complete (#491)
- feat: tell agents when DocGuard is old, with no network call (spec 038) (#490)
- fix: STR005 is informational, as spec 017 FR-004 requires (#489)
- docs: freshness review of the canonical docs, AGENTS.md and ROADMAP (#488)
- fix: the compact guard response states its fixed part once too (spec 037 FR-007) (#487)
- feat: compact guard response for agents — each fact once, 60% smaller (spec 037) (#486)
- feat: opt-in symbol map for the context pack, gated by a frozen v2 benchmark (spec 036) (#485)
- chore: verify specs 014–035 at main's tip (#484)
- fix: re-anchor squash-discarded reviews, reanchor --from, and link unowned test edits (#483)
- feat: doc ownership map — one responsible doc section per source path (spec 034) (#482)
- feat: path-scoped agent rules — dead scopes, broken pointers, per-path size (spec 033) (#481)
- feat: module and entity diagrams drawn from code (spec 035) (#480)
- feat: MCP doc navigation tools (spec 032) (#479)
- feat: doc dependency lock — know which docs to re-read when code changes (#477)
- fix: re-anchor can attest a target whose evidence changed after review (#475)
- feat: non-regression budgets — every PR is measured against its base (#476)
- docs: specs 030–036 — doc dependency lock, budgets, MCP doc tools, path-scoped rules, ownership map, diagrams, symbol map (#474)
- fix: sync --since narrows the sections it says it narrows (#473)
- fix: make completion revisions survive squash merges (#472)
- chore: release prep for 0.43.0 — right version, reviewed notes, pinned CLI, reviewed docs (#471)
- fix: SPK010 counts a named directory as touched when files inside it changed (#470)
- feat: reverse-engineer as-built Spec Kit specs and keep them synced (#469)
- fix: publish a merged release within 10 minutes, not up to an hour (#468)
- fix: make a sandboxed run report what it could not check (#467)
- fix: surface lifecycle-evidence gaps while the work is underway (#466)
- fix: close out four field reports (#454 hook managers, #438, #437, #436) (#465)
- fix: give .docguardignore one meaning and parse TODOs the way developers write them (#464)
- fix: make the Spec Kit extension manifest state what it needs (#463)
- feat: report instruction chains agents cannot finish reading, and colliding spec numbers (#462)
- feat: treat Spec Kit artifacts as first-class documents (#461)
- feat: add a spec-first change gate (docguard specs require) (#460)
- fix: make docguard init set up Spec Kit again, and report when it cannot (#459)
- docs: amend the constitution to v2.0.0 so it describes the project it governs (#457)
- chore: upgrade this repository's Spec Kit to 1.0.13 (claude + codex) (#456)
- Add tests for diffRoutes, diffEntities, and runDiff in cli/commands/diff.mjs (#451)
- fix: redact private project references and untrack local agent state (#450)
- docs: add the DocGuard technical brief (8-page explainer) (#449)
- fix: finish the "N tests" check Metrics-Consistency promised since v0.8.2 (#448)

## [0.42.1] - 2026-09-22

Automated weekly release — batches everything merged since `v0.42.0`.

### Changed

- fix: stop the release cut failing on its own version stamp (#445)
- chore: scan this repo with the validator it ships alongside (#444)
- fix: untrack a generated module's stale backup and ignore *.bak (#443)
- fix: carry the finding channels to every surface that reads a guard run (#442)
- fix: stop a version bump from flipping the verdict on an unchanged tree (#441)
- fix: untrack .codex/hooks.json and ignore local agent tooling (#440)
- feat: separate the three channels a finding conflates (#439)


### Added
- **Three channels on every finding, replacing one field that answered three
  questions.** `confidence` described the detector's certainty, decided whether
  a human should look, AND gated which findings the feedback loop sampled.
  Collapsed together, a certain observation read as an uncertain one, and —
  because `reportable` derived from `confidence` — the channel that would
  validate the label sampled only findings the label already doubted. On a
  repository with 17 high-confidence findings across never-benchmarked codes,
  `docguard feedback` selected zero.

  Every finding now carries `disposition` (`act` when DocGuard asserts a defect
  and names the correction, `escalate` when the judgement is the reader's),
  `evidence` (whether the reviewed corpus has measured this code, with `n` and
  a Wilson interval when it has), and `parserTier` (which analyzer produced it).
  All additive: no existing field changed meaning, and `guard --format json`,
  SARIF `properties` and feedback records carry all of them.

  Guard now prints `N to fix · M to review` under the verdict. Across fourteen
  real repositories, 671 findings split 234 act / 437 escalate — and 5 of 671
  (0.7%) carry any benchmark evidence at all.

- **`docguard feedback` samples the labels nobody has validated.** Selection is
  now "unmeasured code OR low confidence", and the command states what it left
  out (`excluded.findings`, `excluded.codes`) instead of hiding it.

- **Reviewed disagreements leave a record.** A reported false positive the
  maintainers reviewed and declined to act on previously vanished: the corpus
  could only absorb one that had already been repaired, which made "precision
  1.0" a property of the contribution pipeline rather than of the detectors.
  `buildAdjudicationRow()` produces a corpus case carrying the same opposite
  control and attestations as a measured case plus a rationale and date.
  Reported as `adjudicated: { policyDisagreements, ambiguous }` beside every
  rate and inside none of them — scoring such a case either way would let a
  disputed policy move a measurement.

- **A design constraint for any future threshold fitted from data**
  (`docguard.calibrated-finding-channels#FR-018`): it must be fitted against a
  strictly proper scoring rule (Brier or logarithmic). Accuracy, F1 and "fewest
  reported false positives" are all maximised by a detector that abstains, or
  that asserts high confidence on whatever it still emits; none of them
  penalises a confidently wrong label. Nothing tunes from data today, which is
  why the constraint is recorded now — a test pins the pointer comment at all
  six hand-set threshold sites.

- **The unverified-claims count travels with the badge.** A green
  `628/628 passed` badge printed a few lines under "9 documented claim(s) are
  unverified against code" was the last misleading surface: the two numbers were
  adjacent and unlinked, and only one of them got pasted into READMEs. Both
  `docguard badge` and the badge `guard` prints now carry a companion
  `claims_unverified` badge, amber above zero. The score and pass badges keep
  their own colour — they report structural gates that did pass, and folding
  factual verification into them would overload one number with two meanings.
  The count is rendered in three states, not two: `buildScoreAssurance` returns
  null rather than zero when claim extraction fails, and that renders as
  `unknown`, because "0 unverified" printed when DocGuard checked nothing is
  precisely the false green this tool exists to prevent.

- **An adoption baseline now reports its age and what it is still hiding.**
  `saveBaseline` had always written `generatedAt` and `loadBaseline` had always
  discarded it, so 233 frozen findings looked identical on day 1 and day 400 and
  a baseline could silently become permanent amnesty. Runs now print
  `baseline is N day(s) old; M still suppressed; K no longer occur — safe to
  drop`. Both counts fall out of the existing suppression loop at no added cost,
  and the stale count is the one that lets a baseline shrink instead of only
  ever growing. The wording stays inside what the file can prove: entries carry
  occurrence counts, not per-entry timestamps, so "still suppressed" is
  demonstrable where "never triaged" would be a guess.

- **Benchmark evidence says whether it still applies to the build that ran.**
  `explain` reported "Measured on DocGuard 0.41.7; you are running 0.42.0" —
  true, and useless: it compared version strings when the question is whether
  the measured number still describes the code that just ran. It was also a
  false alarm. The detectors shipped in 0.42.0 are byte-identical to the
  benchmarked build, so every number remained exactly as valid. Comparing git
  revisions could not answer it either, since `.npmignore` excludes `.git/` and
  `benchmarks/` is unpublished, leaving an installed user with no repository to
  diff. `benchmarks/baseline.json` now records a `detectorsDigest` over the
  detector sources the corpus was actually run against — reviewed input, never
  recomputed from the working tree, so an edited detector cannot re-stamp itself
  as calibrated — and the runtime hashes the shipped `cli/validators` and
  `cli/scanners` to compare. A release that changes only docs or the CLI shell
  now says the detectors are unchanged and the number still applies. The hash is
  only computed when the version strings already disagree, so the matching path
  costs nothing and the mismatching path costs about 1.2ms. An unreadable
  install reports `unknown` and falls back to the old wording, never to a false
  all-clear.

- **A short list of untiered files is printed instead of counted.** "3 file(s)
  in no validation tier" with the names one `--verbose` away is a nag that
  cannot be acted on from the run that printed it. At three files or fewer the
  list is the message, so it is shown inline; above that the calm count and the
  `--verbose` pointer still win, because a wall of paths every run is what
  trains users to ignore the line.

### Changed
- **The agent skills triage on `disposition`, not severity alone.** `docguard-guard`
  told agents to sort findings by severity and, for warnings, to "consider
  running `/docguard.fix` for automated remediation" — which would have an agent
  auto-fixing findings whose judgement belongs to a human. The skill now leads
  with the act/escalate split, documents all five finding channels, reports work
  as `N to fix · M to review`, and states that absence of a finding under a
  `partial` validator or a `regex-fallback` tier is weak evidence.
  `docguard-fix` now declares `act` findings its only scope and refuses to edit
  a document to silence an escalation — stamping a fresh review date to clear a
  freshness signal destroys the signal without doing the review.

  `docguard-review`, `docguard-score` and `docguard-sync` now carry the same
  channels. Each had its own way of losing them: `review` ranks findings by
  severity into a CRITICAL list, which put an unadjudicated signal at the top
  with an edit beside it; `score` promised point gains for clearing guard
  warnings, which prices an escalation and turns "reach grade A" into an
  instruction to edit documents until messages stop printing; `sync` refreshes
  code-truth sections, and a re-sync that moves a timestamp is the fastest way
  to make a freshness escalation disappear without anyone reviewing anything.

- **`diagnose`, `ci` and `report` surface the disposition split.** They consume
  the same guard run as `guard` but showed the pre-channel view, so an agent
  reading them got back the flat list the channels exist to break up.
  `diagnose` matters most — it turns guard output into AI fix prompts, and the
  prompt said `TASK: Fix N documentation issue(s)` over a list that mixed
  defects with signals. An escalation handed to an agent under that heading
  produces a document edited until the message stops printing.

  The prompt now splits `DEFECTS TO FIX` from `SIGNALS TO REVIEW`, gives each
  signal the detector's own decision text rather than the validator's fix verb,
  excludes escalations from the remediation steps and `fixCommands`, and states
  that a judged signal will still print — an agent that reads a non-zero count
  as failure otherwise keeps editing. `diagnose --format json` adds
  `dispositionCounts` and the five channels per issue, with `fixKind: 'review'`
  for escalations. `ci` reports the split beside the verdict, because an exit
  code cannot distinguish a green-and-silent run from a green-but-escalating
  one. `report` adds a disposition/confidence/evidence/parser column per code
  and a per-run summary row, so an auditor reading "3 × FRS002, severity warn"
  can tell DocGuard never asserted those documents were wrong.

- **SPK010 — a completed task that names a file the feature never changed.**
  The phantom check (SPK008) asks whether a checked task's deliverable EXISTS,
  which a task naming already-existing files satisfies immediately, whether or
  not the work happened. That hole is not hypothetical: in this repository a
  documentation task listed six contract files, was marked `[x]`, and shipped
  with one of them — a SKILL.md — unmodified, still telling agents to auto-fix
  findings a human was supposed to judge.

  SPK010 asks the other question: did this feature's history ever touch it? The
  window is the commit that introduced the spec directory through HEAD, plus
  the working tree, so uncommitted work counts. Only falsifiable slashed paths
  convict; a non-existent path stays SPK008's business, a path inside the
  spec's own directory is never its own deliverable, and the check is silent
  when git is unavailable or the spec has no introducing commit. Suppress one
  task with `<!-- docguard:ignore SPK010 — reason -->`, or disable with
  `"specKit": { "untouchedClaimCheck": false }`.

  Reported `confidence: high` and `disposition: escalate` — the git fact is
  exact, the conclusion is the reader's. Run against this branch it found eight
  tasks; seven were real gaps in this very feature, now closed.

### Fixed
- Cut a release again. The release job bumps the version, deliberately does not
  regenerate `llms.txt` / `llms-full.txt`, and then runs the full suite — which
  compared the bundles' footer against a generator run on the freshly bumped
  tree. The only difference was the stamp itself (`Generated by DocGuard
  v0.42.0` against `v0.42.1`), so every cut failed on a line that records which
  version generated the file rather than anything about the documents. The
  drift test now blanks that stamp on both sides; every other byte, including
  every non-churning section body, is still compared exactly.


- **Guard's per-finding "review" annotation never printed.** The summary counted
  `N to fix · M to review` correctly, but the line under each finding that says
  `(review — signal, not a verdict)` was unreachable: the renderer builds its
  items from `findings` and did not copy `disposition` into them, so the check
  tested `undefined` for every structured finding — which is all of them. A
  reader scanning the enumerated list, which is where the decision about a
  specific document actually gets made, saw no distinction at all.

- **API-surface checking never ran on Python, Go, Rust, Java or Ruby projects.**
  `detectFramework` read `package.json` and nothing else, so it returned an
  empty framework for every non-JS project, and `scanRoutesDeep` gates its
  Flask, FastAPI, Django, Gin, Axum, Spring and Rails walkers on that name.
  The scanners worked; nothing reached them. A Flask service reported
  `no-matches` — "no checkable inputs matched this detector" — and its entire
  API surface went unchecked. Detection now comes from `detectEcosystems`,
  which already reads pyproject/requirements/Cargo/go.mod/pom. On one real
  repository this surfaces six genuinely undocumented endpoints.

- **The analyzer tier was invisible, so degraded scans looked like clean ones.**
  Both AST tiers are optional by design (`@babel/parser`; the developer's own
  `python3`), and the regex fallback cannot see a multi-line decorator. A Flask
  route written across several lines is read by the AST tier and missed
  entirely by the pattern tier — and both produced identical-looking output.
  A validator whose inputs fell back now reports `partial` naming the cause,
  and every finding carries the tier that produced it. Findings are retained;
  only coverage is downgraded.

- **Freshness called its own arithmetic uncertain.** FRS002–FRS005 count
  commits, days and added DRIFT lines with `git log`, and the adapter labelled
  every one of them `confidence: low` — telling readers DocGuard might have
  miscounted, which was never the claim. They are now high-confidence
  escalations: the count is a fact, the inference to staleness is the reader's.
  FRS001 stays low-confidence, because it fires on the ABSENCE of a dated
  signal, which an uncommitted file or a shallow clone can produce. Across the
  sample this relabels 196 findings.

- **Five finding codes reached SARIF with no file location.** APS001, APS002,
  DSP001, REF001 and REF002 emitted `location` as an object, which rendered as
  `[object Object]` and which SARIF's location parser dropped entirely, so
  GitHub Code Scanning could not annotate them. `location` is now normalized to
  a string at construction. Verified against the pre-change build on real
  repositories: every SARIF result now resolves to a file.

- **A malformed `suggestion.kind` was silently coerced to `review`**, turning a
  typo into an escalation. It is now omitted, per
  `adoption-workflow-integrity#FR-002`.

- **The badge claimed full coverage on a partial run.** `passed/total` counts
  checks and its denominator excludes every validator that could not run, so a
  repository could print `628/628` and brightgreen while the same run reported
  a partial validator and a missing prerequisite. The colour is now capped at
  `green` in that case — green rather than yellow, because everything that ran
  did pass. `no-matches` keeps the top grade: a validator that ran and found
  nothing applicable did its job. The coverage line leads with
  `N of M validator(s) checked`.

- **A version bump no longer flips the verdict on an unchanged tree.** Upgrading
  0.41.3 -> 0.42.0 turned `PASS 1870/1870` into `WARN` with `SPR001`
  (`.docguard-specs.json` digest projection differs) with no code and no docs
  changed. Registry currency was decided by byte-equality of the serialized
  projection, which cannot tell "your registry is stale" from "my output format
  changed", so every format change reached users as project drift. Two encodings
  were already doing it: the pre-0.42 artifact digest (taken over raw bytes
  before the `docguard:last-reviewed` stamp was excluded in #410), and
  `schemaVersion: 1` — which `readSpecRegistry` explicitly accepts as supported
  while the projection reported it stale forever, a state no content edit could
  ever clear. The currency check now consults a declared table of older
  encodings. This is not a weakening: a legacy digest is accepted only when it
  equals the legacy digest OF THE CURRENT CONTENT, so edited content matches
  neither form and still reports stale. `ACCEPTED_SCHEMA_VERSIONS` is derived
  from that table, so a version cannot be accepted by the reader without the
  currency check knowing how to treat it, and a new projection encoding without
  a declared equivalence fails the suite. The older form is reported as a note
  rather than a finding, and `docguard specs --write` still migrates it, so the
  compatibility shim cannot quietly become load-bearing.
  This is the failure mode that forces teams to pin, and pinning is what keeps
  them on stale detectors.

- **`docguard upgrade --apply` migrates the config schema even when the CLI
  upgrade fails.** The global `npm install -g` ran first and exited 1 on
  failure, before the schema block — so every user installed through npx, pnpm,
  a devDependency or Docker saw a permanent "Schema vX is behind vY" nudge that
  no command could clear, because the one command that clears it aborted first.
  The schema migration is local and offline and no longer depends on it. A
  failed CLI install is still reported and still exits 1, so CI cannot read a
  partial upgrade as a complete one.

### Changed

- **The release cut no longer regenerates `llms.txt` / `llms-full.txt`.** Adding
  that step bought a footer version stamp and the spliced release header, and
  cost two outages in one evening. The paths were not in
  `RELEASE_PATH_ALLOWLIST`, which failed the v0.42.0 cut outright before it
  opened a PR; and because a wholesale-regenerated file has no line-level common
  ancestor, any pull request merged while the release PR waits for its approval
  conflicts hard and forces the release to be recut. `CHANGELOG.md` never had
  this problem — it auto-merges — so the bundles introduced a genuinely new
  conflict class rather than another instance of an old one.
  `tests/llms-bundle-drift.test.mjs` already fails any pull request that changes
  a canonical or optional document without running `npm run llms`, so every
  section except the inlined changelog body is current on `main` at all times;
  the release job was only ever covering that one exempted body.
  The allowlist now refuses the two paths again, and the release job is asserted
  neither to run the regeneration nor to stage the files, so the outage cannot
  return by someone re-admitting them to make a failing cut pass.
  Consequence, stated plainly: a published `llms-full.txt` carries its changelog
  entries under `## [Unreleased]` rather than under the version header it ships
  with. The entries are all present — only the header is not — and the footer
  now truthfully records the version that generated the bundle instead of being
  restamped by a job that regenerated nothing else.


## [0.42.0] - 2026-09-18

Automated weekly release — batches everything merged since `v0.41.7`.

### Changed

- docs: review ENVIRONMENT.md, completing the freshness pass (#431)
- fix: let the release cut include the llms bundles it regenerates (#430)
- chore: consolidate the Unreleased changelog into one section per kind (#429)
- chore: regenerate llms.txt / llms-full.txt and keep them from rotting (#424)
- docs: freshness review of the nine docs stamped 2026-09-15 (#426)
- fix: init no longer adopts a feature folder and then refuses its own config (#427)
- test(benchmark): measure ARC001 — the architecture validator's first evidence (#428)
- feat: tell the reader whether a finding's detector has ever been benchmarked (#423)
- feat: say what the benchmark measures — provenance envelope, honest wording, CI-run recipe (#422)
- test: add missing tests for shared-git.mjs functions (#421)


### Added

- `ENVIRONMENT.md` now lists `npm run llms` under Development and the shipped
  GitLab CI component under CI/CD. Both were missing: the drift test added with
  the llms bundles names `npm run llms` in its failure message, so a contributor
  who edits a canonical document meets that command with nothing in the
  environment doc to explain it, and `templates/ci/gitlab-component.yml` ships
  beside the Actions workflow but only the latter was shown.

- **The architecture validator has benchmark evidence for the first time.** A
  new `synthetic-python-layers` pair measures ARC001 on a statically analysable
  three-layer Python package: the clean control routes every call
  `routes -> services -> models`, and the defect makes the route layer import
  the model layer directly, bypassing the declared service boundary. This is
  what the static Python import-graph support added after 0.38.0 made possible;
  before it, the only architecture case in the corpus was a dynamic import the
  analyzer cannot see. `docguard explain ARC001` now reports measured evidence
  instead of `not-measured`. Its denominator is 1, below the reporting floor of
  5, so it publishes counts and a Wilson interval (20.7%-100%) and backs off to
  the whole-corpus tier rather than quoting a rate of its own.

- **Findings now say whether they have ever been benchmarked.** `guard`
  results carry a `precisionEvidence` block scoped to the finding codes that
  run emitted, `guard`'s summary reports how many of them have measured
  precision, and `docguard explain <CODE>` prints the evidence in prose.
  DocGuard defines 104 finding codes and its reviewed corpus measures 7, so for
  most codes the honest answer is "never benchmarked" — and that is now stated
  rather than left for a reader to discover. A code never inherits the measured
  precision of other codes in its validator; a measured code with fewer than
  five labelled findings behind it quotes no point estimate on its own and may
  fall back to a named coarser tier. Contract:
  `schemas/docguard-precision-evidence.schema.json`. Findings themselves are
  unchanged, so SARIF, JUnit, baselines and feedback records are unaffected.
- `npm run generate:precision-evidence` projects the reviewed baseline into
  `cli/precision-evidence-data.mjs`, which ships with the package because
  `benchmarks/` deliberately does not. A test fails on drift.

### Changed

- **`ENVIRONMENT.md` reviewed against the code, completing the freshness pass.**
  It was the one canonical document still on an older marker, and it crossed the
  10-commit review threshold. Every claim was checked against
  `cli/commands/mcp.mjs` and holds: the HTTP MCP server binds `127.0.0.1` by
  default, refuses a non-loopback host without a key, lets `--api-key` take
  precedence over `DOCGUARD_API_KEY`, and answers `401` without a matching
  `Authorization: Bearer` or `X-API-Key` header. No correction was needed, so the
  marker bump is the review record rather than a cosmetic refresh.

- **Published benchmark aggregates moved**, because two labelled cases entered
  the corpus: 12 defect/12 control pairs across 12 repository groups became
  13/13 across 13. Precision and recall stay 1.0 with zero false positives; the
  Wilson 95% lower bound on precision rises from 75.7% to 77.2% on the larger
  denominator, and the unsupported rate falls from 4.0% to 3.7%. The
  `architecture` detector and the `py-ast` parser tier move from a null
  precision (no measured cases) to 1.0 with a 20.7% lower bound. The reviewed
  baseline and `cli/precision-evidence-data.mjs` were regenerated together.
  Note that `review.limitations` already claimed seven measured finding codes
  while `byCode` carried six; it counted ARC001, which the data reported as
  `not-measured`. The count is now accurate rather than aspirational.

- **The reviewed benchmark was re-run in full on the current release.** It had
  last run on 0.38.0 while the tool was at 0.41.7, so the evidence now quoted
  at finding time would have been four releases stale. The re-run, including
  the five pinned public repositories, compares PASS with zero regressions and
  byte-identical metrics. One case moved: the Python architecture case is now
  `checked` rather than `unsupported`, because the analyzer gained Python
  import-graph support after 0.38.0. It stays classified `unsupported_syntax`
  and excluded from every ratio pending re-adjudication.

- **Canonical docs reviewed against the code, not just re-stamped.** All nine
  documents carrying a `last-reviewed 2026-09-15` marker were read against the 14
  commits that landed since, and four carried real drift:
  - `ARCHITECTURE.md` stated the project as `~24K lines across cli/`. That figure
    was written on 2026-05-29, when `cli/` held 21.7K lines; it is 39.4K today, so
    it had survived several reviews. It now states the measurement date and the
    command to reproduce it.
  - Guard's exit code `3` (errors in a project with no `.docguard.json`) shipped
    with the hook fail-open fix and was documented nowhere. `ARCHITECTURE.md` had
    `0 | 1 | 2` in two places, and `AGENTS.md` told agents `status` "matches exit
    code 0/2/1" — which silently misleads any agent branching on `1` for FAIL.
    Both now record `3`, and `CI-RECIPES.md` explains why a repo-wide hook lets an
    unadopted working tree commit.
  - `SECURITY.md`'s command-safety table gained the foreign-hook backup boundary:
    `--force` skips a foreign hook and writes no `.bak`, so overwriting one takes
    `--force` twice, not a plain re-install.
  - `DATA-MODEL.md` now describes name-based document discovery — normalised
    filenames matched against per-role aliases, a two-role minimum before a
    directory counts as canonical, and the removal of the accidental
    macOS/Linux difference that literal-path probing produced.
  - New `FR-018` records the uninitialised-project hook boundary, which shipped
    with `tests/hook-fail-open.test.mjs` but no stated requirement.

  `TEST-SPEC.md`, `REQUIREMENTS.md`, `ROADMAP.md` and `CLAUDE.md` were verified
  accurate and carry a marker bump only. Checked and found correct: every test
  file cited across the canonical set exists; the benchmark claim of "24 measured
  cases across 12 repository groups plus one explicit unsupported case" matches
  `benchmarks/baseline.json` exactly; the validator count (29) is right. The
  "15 commands" that `verify --semantic` flags in `TEST-SPEC.md` sits in a
  historical revision row from 2026-03-13 and is deliberately left alone.

- **`llms.txt` stopped claiming DocGuard is "v0.6".** The footer quoted
  `config.version` — the `.docguard.json` *schema* version — so every generated
  `llms.txt`, in every adopting project, announced the config format version as
  though it were the tool version. Both forms now stamp the real release, and
  `llms-full.txt` carries it too (it previously carried no version at all). The
  tool version is now one exported `TOOL_VERSION` in `cli/shared.mjs`, read from
  the package manifest, replacing the entrypoint's private copy — so a release
  bump cannot leave a stale literal anywhere.
- **`llms.txt` and `llms-full.txt` are regenerated, and stay that way.** Both
  bundles ship inside the npm and PyPI tarballs, so an agent reads them as this
  project's own account of itself — and neither had been regenerated since
  v0.37.0. The full form was still describing a `guard --format json` contract
  that predated `evidence`, `specs preflight`, `reconcile` and `agent --task`.
  Every inlined section was verified byte-for-byte against its source doc.
  Three things now keep them current: `npm run llms` (`tools/generate-llms.mjs`),
  a regeneration step in the weekly release workflow — run after the changelog
  splice, so a published bundle describes the version being released — and
  `tests/llms-bundle-drift.test.mjs`, which fails CI when a canonical or
  optional doc changes without the bundles being rebuilt.
  The drift test deliberately exempts the inlined `CHANGELOG.md` body: it is
  capped at 400 lines from the top and this repo requires a changelog entry on
  every commit, so gating it byte-exact would fail every pull request. Release-
  time regeneration covers that body instead.
- `generateLlmsTxt` and `generateLlmsFullTxt` now share one exported
  `llmsDocSet()` instead of duplicating doc discovery, so the index form and the
  full form cannot disagree about which docs a project has. Output is unchanged,
  byte-for-byte.

- **The benchmark now says what its numbers are.** `benchmarks/baseline.json`
  is a strict provenance envelope (`schemas/docguard-benchmark-baseline.schema.json`,
  envelope `schemaVersion` 2): `review.measures` is `benchmark-precision` and
  `review.caveat` is the sentence that must accompany any quoted ratio — both
  derived from the retained cases, and re-verified on load together with every
  metric, so a hand-edited precision figure or a stale caveat is rejected instead
  of published. Every `benchmarks/run.mjs` report carries the same
  `provenance` block whether or not it is persisted. The baseline is validated
  *before* the run starts.
- **Wording.** PHILOSOPHY, README, CONTRIBUTING, and the `diagnose` command no
  longer call the HIGH/MEDIUM/LOW labels "calibrated": they are deterministic
  strata that borrow TRACE's vocabulary. What is measured — detector precision
  on a balanced labelled corpus, with n and Wilson bounds — is now linked from
  each of those places, and VALIDATION.md quotes the numbers with their caveat.
  DocGuard deliberately does not emit a calibration document: a balanced corpus
  has no base rate to calibrate against.
- **Breaking for the benchmark tool only** (the CLI is unaffected): a baseline
  written by `--write-baseline` before this release (envelope `schemaVersion` 1)
  is refused with instructions to regenerate it after review.

### Fixed

- **The release cut was rejected by its own path allowlist.** `scheduled-release.yml`
  regenerates `llms.txt` and `llms-full.txt` inside the release job, but the
  privileged-PR allowlist in `cli/release-pr-policy.mjs` did not admit them, so
  validation failed with `paths: unexpected llms-full.txt, llms.txt` and no
  release could be cut. Both are deterministic output of the repository, like the
  other generated artifacts already on the list.

- **`init` no longer adopts a Spec Kit feature folder as the project's canonical
  root, then refuses to proceed from the config it just wrote.** A repository
  with `specs/002-some-feature/spec.md` and `data-model.md` had that single
  feature directory adopted, a two-key `.docguard.json` written, and init then
  threw from its own mapped-layout guard. Every re-run repeated it, by a second
  code path, so the project could not be initialized without editing the config
  by hand. Three things were wrong and all three are fixed:
  - A numbered feature directory (`specs/003-slug/`) is no longer an adoption
    candidate. It holds one feature's paperwork, not the project's documentation.
  - Adopting a layout no longer aborts init. The guard that forbids generating
    INTO a mapped document stays, but init now simply scaffolds the roles the
    mapping has not placed, so it neither writes into a mapped document nor
    creates a duplicate beside it. `setup`, `init --wizard` and `diagnose --auto`
    still generate whole documents and still honour the guard.
  - Adoption no longer writes `.docguard.json` itself. init owns the single
    write, so a failed run leaves nothing behind and an adopted layout gets a
    complete config with its profile, project type and validators, instead of a
    two-key fragment that short-circuited the real one.
  The guard's message now names the mapped roles and says how to leave the state.
- **A Cloudflare Worker is typed `api` again, not `library`.** `init` and `setup`
  each carried a private copy of project-type detection, and neither had learned
  about Workers, so `needsEnvVars`, `needsEnvExample`, `needsE2E` and
  `needsDatabase` were all set wrong and the validators that matter most for a
  Worker were silently disabled. All three copies are now one exported function
  (`wrangler.toml`, `wrangler.json` and `wrangler.jsonc` were already all
  recognised there), and a test fails if a private copy reappears.
- A detected Playwright or Cypress config, or an `e2e`/`tests/e2e` directory, now
  sets `needsE2E` regardless of the project type's default. A suite on disk is
  evidence; the type default is only a guess.



- The documented network-free recipe `node benchmarks/run.mjs --baseline
  benchmarks/baseline.json` failed with ten spurious `case-removed` regressions
  because the comparator did not know the run had not selected the pinned
  public cases. The runner now reports its `selection`, the comparator lists
  unselected baseline cases under `outOfSelection`, and CI runs the recipe on
  every push.

## [0.41.7] - 2026-09-18

Automated weekly release — batches everything merged since `v0.41.6`.

### Changed

- feat: detect documents by name across the codebase, not by exact path (#418)


### Added

- Find the documents a project already has, instead of assuming where they are.
  `init` now looks for canonical role filenames across the repository before
  creating anything, reports what it found, and offers to adopt that location —
  writing both `docs.roles` and a matching `requiredFiles.canonical`. Detection
  recognises real-world spellings rather than one exact filename: separators and
  case are ignored (`data_model.md`, `Data Model.md`), `.markdown` and `.mdx`
  count, and each role has known aliases (`system-design.md`, `testing.md`,
  `env.md`, `api.md`, `PRD.md`). A directory must hold at least two roles before
  it qualifies, so a lone root `SECURITY.md` — GitHub's policy file — never
  triggers relocation, and the conventional directory wins any tie.

### Fixed

- Judge the same repository the same way on every platform. Three detectors
  probed for literal filenames — `existsSync(resolve(dir, 'ROADMAP.md'))` — which
  matches `roadmap.md` on a case-insensitive filesystem (macOS) and not on a
  case-sensitive one (Linux). CI and a laptop could therefore disagree about
  whether the same TODO was tracked. Matching is now explicitly case- and
  separator-insensitive, decided by DocGuard rather than by the filesystem.
- Recognise work-tracking documents by name rather than by exact path. A TODO
  recorded in `docs/ROADMAP.md`, `PLAN.md` or `TASKS.md` was reported as
  untracked because only ten literal paths were consulted. Tracking documents
  are now found by alias across the conventional documentation directories;
  `README.md` and `NOTES.md` still do not count as work lists.
- Recognise test directories beyond four exact names. `testing/`, `e2e/`,
  `integration/`, `specs/` and `Tests/` now satisfy the same signal as `tests/`.
- Stop scaffolding a second canonical directory next to an existing one.
  A project keeping its documents in `docs/canonical/` read as empty, because
  the first-run check only walked `docs-canonical/`. `init` then reported "no
  canonical docs", offered to reverse-engineer them from code, and created a
  duplicate set beside the real documents. Reported as #326.


## [0.41.6] - 2026-09-18

Automated weekly release — batches everything merged since `v0.41.5`.

### Changed

- test: make this suite probeable by TestGuard, and close the gap it found (#415)
- fix: do not block projects that never adopted DocGuard; protect hook backups (#414)
- chore: complete the pass to generic project references (#413)


### Added

- TestGuard claim probing for this repository: `testguard.claims.json` plus
  `tools/node-test-json-reporter.mjs`, which translates `node --test` output into
  the Jest-shape JSON TestGuard reads (node:test ships no `json` reporter). The
  first claim covers `backupFile`; probing it found a real gap — one guard was
  masked by another, so its fault survived while every test stayed green — and
  the missing case is now covered.

### Changed

- Completed the pass to generic project references: the earlier sweep matched a
  narrower pattern than the one used to find them, so sixteen mentions survived
  in source comments, tests and changelog prose. Two references are deliberately
  kept: `.docguard-archive.json` records an archived spec path plus the
  `git restore` command that recovers it, and renaming that string would point
  the restore at a path that never existed.

### Fixed

- Stop blocking commits in projects that never adopted DocGuard. A Git hook
  lives in the common `.git/hooks` and governs every linked worktree, while
  `.docguard.json` is a branch-local tracked file — during adoption the two
  cannot be consistent, so a hook installed on one branch blocked commits on
  every other branch and worktree, where `guard` exited 1 for missing canonical
  docs. `guard` now exits **3** ("not initialised") instead of 1 when there is
  no `.docguard.json`, and the generated hooks skip enforcement and allow the
  operation. Exit 3 is still non-zero, so a CI gate that fails on any non-zero
  status is unchanged, and an adopted project with real findings still exits 1
  and still blocks. Existing installed hooks do not self-heal — re-run
  `docguard hooks` to pick this up.
- Stop spending the single backup slot on a no-op. Re-installing a byte-identical
  managed hook wrote a redundant `.bak`; with `--force` a second install
  overwrote the backup holding the user's own original hook, which is
  unrecoverable because a `.git/hooks` file is not in version control. Identical
  writes are now skipped, and a `.bak` DocGuard did not write is preserved
  alongside a timestamped copy rather than replaced.


## [0.41.5] - 2026-09-17

Automated weekly release — batches everything merged since `v0.41.4`.

### Changed

- fix: four tool defects from a downstream field report (#410)
- chore: use generic project references and stop tracking .wolf/ (#411)


### Changed

- Replaced named third-party project references in source comments, tests and
  changelog history with generic terms. Field-test provenance is still recorded;
  the projects are no longer identified by name. Stopped tracking `.wolf/`
  (local agent working notes, never part of the published package).

### Fixed

- Stop counting a review stamp as a content change. Adding or updating
  `<!-- docguard:last-reviewed -->` in a spec artifact changed its registry
  digest, so the review that Freshness (FRS002) asks for immediately made the
  spec registry `STALE` and demanded `specs --write` — the tool created the work
  it then reported. That marker is now excluded from the digest source;
  `docguard:version` and `docguard:status` still re-digest, because those are
  substantive lifecycle edits. Registries written by earlier releases keep their
  trust (both digest forms are accepted); a project whose specs already carry a
  review stamp needs one `docguard specs --write` to settle.
- Stop reporting a document as "review due" while it is staged in the commit
  being checked. A pre-commit hook runs `guard` against the very change being
  made, so an author updating `AGENTS.md` was told to review `AGENTS.md`. Being
  edited in this commit is now treated as the strongest freshness signal and
  outranks the repository-wide commit-count heuristic.
- Stop leaving `.docguard-specs.json.bak` behind. `specs --write` regenerates a
  Git-tracked, fully derived file, so the backup was noise that DocGuard then
  reported as an undocumented config file (DCV001). DocGuard also no longer
  raises DCV001 for any `.bak` it wrote itself.
- Report what `specs --write` actually did. It printed the pre-write differences
  under a "Differences:" heading after reporting `WRITTEN`, reading as though the
  drift were still outstanding; resolved differences are now labelled as resolved.


## [0.41.4] - 2026-09-17

Automated weekly release — batches everything merged since `v0.41.3`.

### Changed

- fix: correct the validator-surface claim and document DOCGUARD_API_KEY (#408)
- fix: harden adoption precision boundaries (#406)


### Fixed

- Document `DOCGUARD_API_KEY` in the canonical environment doc. `ENVIRONMENT.md`
  claimed DocGuard uses "no API keys" and needs no environment variables, which
  contradicted `SECURITY.md` and the HTTP MCP server, where the variable is
  required to bind a non-loopback host. Core CLI commands still need no credential.
- Enforce the published validator count in `npm test`. Canonical-Sync and
  Metrics-Consistency already detect a stale "N validators" claim, but they emit
  warnings and the CI self-scan deliberately tolerates guard's warnings-only exit,
  so a wrong count could reach `main` with every check green. The count is now
  asserted against the shipped `cli/validators/*.mjs` modules, and README explains
  why guard prints 30 result rows for 29 validators.
- Count DocGuard validator claims from one shared source of truth: the
  validator modules shipped in the installed package. A consumer's intentionally
  disabled validators and extra guard checks cannot create a false MET001 or
  CSY003 finding, or an unsafe count rewrite.
- Keep instruction-pointer basename resolution out of Git-ignored directories
  and nested Git checkouts, including linked worktree copies.
- Keep planned lifecycle registries that are new, removed from the Git index,
  or modified pending commit non-authoritative for TRC004 while explaining how
  to restore or commit the registry and current spec artifacts; the remediation
  no longer suggests adding an artificial `@req` marker.

## [0.41.3] - 2026-09-15

Automated weekly release — batches everything merged since `v0.41.2`.

### Changed

- fix: preserve hook composition and evidence gates (#404)


### Fixed

- Increased the bounded subprocess deadlines in the hook and Spec Kit helper contract suites so parallel CI load does not misreport healthy integrations as `ETIMEDOUT` failures.
- Make managed Git hook reinstall idempotent, repair nested marker pairs written
  by affected releases, and allow successful DocGuard blocks to continue into
  user-owned postlude commands.
- Make direct `verify --evidence` suitable for CI by exiting 1 for contradictions
  and invalid manifests, 2 for unresolved evidence, and 0 for verified or
  unconfigured evidence.
- Explain deterministic spec-registry drift with bounded field paths and identify
  order-only canonicalization instead of returning an unexplained `STALE` state.
- Replace the README's release-line label with version-independent wording so it
  cannot become stale on the next automated release.

## [0.41.2] - 2026-09-15

Automated weekly release — batches everything merged since `v0.41.1`.

### Changed

- Require exact packed CLI version (#402)


### Fixed

- Require the extracted npm package's `--version` output to equal its exact
  packed `package.json` version, preventing a plausible but stale semantic
  version from passing release smoke tests.

## [0.41.1] - 2026-09-15

Automated weekly release — batches everything merged since `v0.41.0`.

### Changed

- Anchor lifecycle evidence to main (#400)
- Anchor R9 lifecycle evidence to main (#399)
- Fix living spec finalization and close R9 (#398)


### Fixed

- Allow an evidence-complete living specification to finish without creating a
  stale `tasks.md` solely for lifecycle bookkeeping, while continuing to reject
  missing task ledgers for other persistence models and empty or incomplete
  ledgers wherever they are declared. Released living contracts can record later
  maintenance without downgrading their release state.
- Record the reviewed document-lifecycle maintenance outcome against its exact
  source revision and qualified implementation/test evidence.
- Close roadmap milestone R9 after independently verifying every v0.41.0
  publication target and record the adoption workflow's reviewed outcome without
  creating a stale task ledger.
- Anchor the adoption workflow's final maintenance outcome to durable main commit
  `2ff1baa` after the protected merge checks completed.
- Anchor the document-lifecycle maintenance outcome to durable main commit
  `2a47de5`, completing the post-merge evidence chain.

## [0.41.0] - 2026-09-15

Automated weekly release — batches everything merged since `v0.40.5`.

### Changed

- fix: harden packed adoption and field precision (#395)


### Added

- Add exact finding-code enforcement through `findingSeverity`, retaining both
  intrinsic and effective severity in guard JSON, SARIF, and JUnit.
- Add trusted lifecycle-aware traceability deferral for requirements that remain
  planned in a committed, clean schema-v2 specification registry.
- Add bounded static route resolution for local constants, pathless router
  mounts, import aliases, middleware lists, and multi-router modules.

### Changed

- Make reconciliation inventory independent of bounded patch text and disclose
  partial coverage instead of treating diff overflow or failure as no change.
- Resolve safe instruction pointers by exact path or one unique basename, while
  surfacing ambiguous, unsafe, symlinked, and incomplete-index cases.
- Distinguish DocGuard-managed hooks from unrelated existing hooks and preserve
  foreign commands when removing a managed block.
- Make npm README links resolve from the published package and identify the
  current v0.40 release line accurately.
- Keep API contract omissions review-only: negative route-scan evidence can no
  longer authorize endpoint deletion, including under `--force`.

### Fixed

- Prevent malformed finding suggestions from rendering `undefined` and replace
  invalid remediation commands with reviewable actions.
- Prevent chained HTTP-client calls and test-helper routes from contaminating
  Express API discovery, preserve product routes during deduplication, and
  compose static imported-router mount prefixes transitively.
- Route `init --with hooks --list` to read-only hook inspection instead of the
  interactive initialization workflow.
- Fall back to the repository directory name in watch output when project
  metadata does not provide a name.
- Classify repeated test-input password assertions as low-confidence fixture
  evidence while retaining blocking detection for ordinary credentials.
- Use the selected authoritative OpenAPI contract and normalized path parameters
  for design-sync checks, and exclude generic frontend utilities from services.
- Discover package-local environment templates in monorepos and align the
  published config schema with every runtime validator key.
- Preserve historical metric statements and accept contiguous multiline skip
  reasons instead of proposing changes that would falsify project history.

## [0.40.5] - 2026-09-15

Automated weekly release — batches everything merged since `v0.40.4`.

### Changed

- test: retry transient freshness cleanup (#393)
- fix: make Spec Kit command manifest complete (#392)


### Fixed

- Retry removal of temporary Git repositories when the operating system reports
  a transient `ENOTEMPTY`, preventing a completed freshness test from randomly
  blocking the release gate during teardown.
- Register every command shipped by the Spec Kit extension, route `fix` and
  `review` to their matching command files, keep the manifest description inside
  Spec Kit's 200-character limit, and add release-contract tests that reject
  missing, duplicate, mismatched, undeclared, or divergent metadata.
- Record the supported `git diff --check` and `gh pr diff --patch` split in the
  project learning log so release self-review does not repeat an invalid CLI call.

## [0.40.4] - 2026-09-15

Automated weekly release — batches everything merged since `v0.40.3`.

### Changed

- fix: consolidate catalog reminders (#390)
- docs: finalize durable R8 outcome (#389)
- docs: close R8 release verification (#388)


### Changed

- Reuse one open Spec Kit catalog reminder across releases and close older
  reminders as superseded, preventing the release workflow from accumulating a
  stale version-specific issue queue.
- Close the R8 living release contract with exact v0.40.3 evidence: the
  repository-token release PR armed protected native auto-merge, passed the
  approved CI and supply-chain checks, merged automatically, and triggered the
  complete npm, PyPI, GHCR, GitHub Release, extension, MCPB, and catalog flow
  through the scheduler's bounded continuation.

## [0.40.3] - 2026-09-15

Automated weekly release — batches everything merged since `v0.40.2`.

### Changed

- fix: recover tokenless release publication (#385)


### Added

- Add an hourly tag-driven release recovery sweep. Already tagged versions stop
  after detection, while a merged but unpublished package version enters the
  existing serialized test, tag, and registry publication transaction.

### Fixed

- Keep the scheduled release job alive for a bounded ten-minute approval window
  and dispatch publication once native auto-merge completes. This covers the
  normal operator flow without a persistent credential or an always-on poller.
- Stop relying on the `package.json` push from a native auto-merge armed by
  `GITHUB_TOKEN`; GitHub suppresses downstream push workflows for that merge.

## [0.40.2] - 2026-09-15

Automated weekly release — batches everything merged since `v0.40.1`.

### Changed

- fix: use protected native release auto-merge (#382)


### Changed

- Prevalidate scheduler-generated release identity, synchronized versions, and
  changed paths before push, then arm GitHub's protected native squash
  auto-merge for both new and reused release PRs.
- Keep the privileged `workflow_run` auto-merge gate scoped to Dependabot and
  Jules; release publication continues from the merged `package.json` push.

### Fixed

- Replace the missing post-approval `workflow_run` continuation discovered by
  release PR #380. GitHub executes an approved `action_required` run without
  emitting a second completion event, so the old listener could not merge an
  otherwise green release PR.

## [0.40.1] - 2026-09-15

Automated weekly release — batches everything merged since `v0.40.0`.

### Changed

- fix: expose protected release approval boundary (#379)
- fix: complete tokenless releases in trusted scheduler (#377)
- docs: complete R8 lifecycle (#375)
- docs: approve R8 evidence and stabilize Git cleanup (#374)
- docs: retain release evidence and fix Flask advisory (#373)
- ci: remove persistent release credential
- docs: close stale roadmap status text


### Added

- Add a pure release-candidate policy that verifies repository, default branch,
  bot author, branch/title/version agreement, next-version increment, missing
  tag, synchronized release surfaces, changed paths, exact pull-request CI run
  identity, and one successful Node 18/20/22/24 job before privileged merge.
- Retain a machine-checked live probe for the user-authored `workflow_dispatch`
  fallback. The four-version CI matrix passed, the trusted `workflow_run` gate
  refused the non-release candidate, and the disposable pull request was closed
  without merge. The probe does not claim repository-token provenance.

### Changed

- Scheduled releases now use only the ephemeral repository `GITHUB_TOKEN`.
  The scheduler opens or reuses a release PR and refuses orphaned same-name
  branches. A maintainer approves GitHub's held pull-request workflows; the
  metadata-only gate then validates CI, merges, and dispatches publication.
- A scheduled run now recovers an untagged current package version through the
  idempotent release workflow before considering another version increment.

### Fixed

- Correct the release contract after live PRs #376 and #378 proved that a
  repository-token dispatch neither emits the required downstream gate nor
  satisfies protected pull-request checks. The final flow exposes GitHub's one
  maintainer workflow approval instead of weakening branch protection or storing
  a personal or App credential.
- Retry bounded removal of ephemeral Git repositories in `shared-git` tests so
  Node 18 does not fail an otherwise passing matrix on a transient `.git`
  `ENOTEMPTY` cleanup race.
- Upgrade the installable Python example from the vulnerable open range
  `flask>=3.0` to exact-pinned `flask==3.1.3`, the upstream security-fix release
  for GHSA-68rp-wp8r-4726, and prevent regression to the affected fixture.
- Remove stale pre-release status text from the delivered R1, R6, and R7 living
  plans and task lists so agents see verified maintenance contracts instead of
  completed work described as held or in progress.
- Update the R8 roadmap and task ledgers with exact GitHub run evidence while
  keeping lifecycle completion open until the probe evidence has a durable
  squash-merged revision.
- Approve the complete R8 evidence set with no accepted deviations after the
  probe fixture landed at durable revision `66d5766`, making the reviewed
  lifecycle transaction ready without referencing a disposable PR commit.
- Record the R8 implementation outcome at durable approval revision `46531e4`,
  move the completed milestone out of the active roadmap, and retain its spec as
  a living release-verification contract.

## [0.40.0] - 2026-09-14

### Added

- Define the reviewed R7 task-specific agent-context contract and frozen
  evaluation protocol. Product behavior remains gated on 27 repeated hidden-test
  trials comparing task-only, existing context-pack, and targeted-packet inputs.
- Add the frozen R7 benchmark harness, strict manifest/result schemas, and three
  synthetic JavaScript/Python tasks with hidden fail-to-pass checks, pass-to-pass
  controls, reviewed reference behavior, deterministic shuffled ordering,
  resumable observations, and an immutable promotion decision. The experimental
  selector emits bounded provenance-rich evidence or an honest abstention and
  remains outside the public CLI until the recorded trial gate passes.
- Correct the R7 Codex executor invocation to use `--approve-for-me` as the
  workspace-write selector. Codex CLI rejects that flag when an equivalent
  explicit `--sandbox workspace-write` is also present; the failed zero-step
  diagnostic matrix was discarded before product observations began.
- Record all 27 frozen R7 trials and the resulting promotion decision. Every
  condition passed nine of nine runs with no requirement or changed-file policy
  violations; targeted packets reduced median steps by 50% and latency by 17%
  against context packs while increasing uncached input tokens by 80%. The
  retained report limits the claim and keeps the interface opt-in.
- Verify the complete R7 implementation with 1,784 passing tests on Node 18,
  20, 22, and 24, extracted-package execution without the optional parser,
  frozen fixture/reference replay, and the regression-free 24-case detector
  corpus plus one intentionally unsupported case.
- Close every R7 task after exact-evidence review and correct the completed R6
  task list's stale “In progress” label to its verified living-contract state.
- Complete the reviewed R7 lifecycle transaction at the exact implementation
  revision, recording the bounded selector, frozen benchmark, CLI integration,
  canonical documentation, test matrix, package smoke test, and detector corpus
  as delivery evidence with no accepted deviations.
- Add opt-in `docguard agent --task <text>` context selection after the frozen
  promotion gate passed. Existing `docguard agent` output remains unchanged;
  task mode emits bounded current evidence or an explicit abstention in aligned
  human and deterministic JSON forms.
- Define the reviewed R6 language and repository coverage contract, including
  explicit false-positive controls for Python imports, Cloudflare bindings,
  mapped document ownership, and monorepo-root guidance.
- Architecture validation now builds repository-local Python import graphs from
  the optional standard-library AST tier. It resolves regular flat and `src/`
  packages plus explicit relative imports, detects cycles and configured layer
  violations, and keeps dynamic imports, `sys.path` mutation, parse failures,
  interpreter absence, and ambiguous workspace modules visible as partial or
  unsupported coverage.
- Environment scanning now recognizes current Cloudflare module-handler `env`,
  Pages `context.env`, entrypoint-class `this.env`, and imported
  `cloudflare:workers` `env` forms with lexical alias and shadow tracking.
  Lookalike objects and imports stay excluded, and parser-absent packages expose
  the AST-only forms they could not verify.
- Mapped documentation layouts now support safe mutation. New or explicitly
  generated single-role targets permit whole-document generation; existing
  human documents permit only unique, well-formed `source=code` section updates
  through generate-plan, sync, and mechanical repair. Commands validate all
  mapped targets before writing, preserve backups and surrounding bytes, reject
  shared or malformed ownership, and never treat `--force` as authorization.
- Commands launched from an implicitly selected nested package now detect a
  governing ancestor `.docguard.json` or npm/pnpm workspace declaration and
  provide an exact repository-scope rerun. Scope never changes automatically;
  explicit selection, local configuration, exclusions, Git-only ancestry, and
  nested repositories suppress guidance. Machine stdout stays parseable while
  a typed JSON diagnostic is emitted on stderr.
- R6 verification now records 1,765 passing tests across Node 18, 20, 22, and
  24, successful packed-package and parser-absent execution, schema and syntax
  checks, and a regression-free frozen corpus. All 24 evaluable cases passed;
  the dynamic-Python control remained explicitly unsupported as designed.
- Qualified R6 traceability now covers every changed command, validator,
  writer, and neighboring control used by mapped-document and parser-capability
  behavior, allowing lifecycle completion to reject omissions deterministically.
- The R6 living specification now records its reviewed implementation revision,
  complete evidence set, verified delivery state, and zero accepted deviations.

- The active evidence-scoped verification specification defines strict,
  local-only bindings from exact Markdown statements to JSON Pointer values,
  bounded repository collections, saved oasdiff JSON, and saved Buf JSON Lines.
  Its five-state contract distinguishes scoped verification, contradiction,
  stale inputs, inconclusive evidence, and unsupported formats without
  claiming whole-document factual accuracy.
- `.docguard-evidence.json` can now bind one exact Markdown statement to a
  typed RFC 6901 JSON value, a bounded repository collection, saved oasdiff
  JSON, or saved Buf JSON Lines. `verify --evidence`, guard, score assurance,
  agent context, SARIF, and JUnit preserve scoped verified, contradicted, stale,
  inconclusive, and unsupported states; stale external reports are invalidated
  by declared input hashes and no adapter executes project or third-party code.

### Changed

- Mark all five maintained living specifications as released after their reviewed
  implementations shipped across v0.38.0, v0.39.0, and v0.40.0; the roadmap
  now records R1–R7 as delivered rather than leaving stale release-pending state.
- Document the promoted task-context contract, schema, lifecycle exclusions,
  assurance boundary, benchmark reproduction path, measured tradeoffs, and
  contribution protocol across canonical, public, and agent guidance.
- Evidence selectors support ATX and Setext Markdown headings while ignoring
  fenced examples, `verify` rejects conflicting modes with a stable JSON error,
  and every Evidence finding is reachable through `docguard explain`.
- MCP clients can call `docguard_verify_evidence` directly. The existing
  `docguard_verify_claims` tool removes a semantic task only when a unique,
  exact declaration already verified that same claim within scope.
- Roadmap and command documentation now describe the already-released R2 spec
  completion transaction as current behavior instead of future work.
- Requirement-qualified implementation and test links now cover every R5
  integration surface used by lifecycle reconciliation, including MCP.
- The R5 living specification now records its exact reviewed implementation
  revision and complete evidence set through the verified lifecycle transaction.
- The living-spec maintenance outcome records the post-review source-value
  redaction at its exact revision with no accepted deviations.

### Fixed

- The R7 harness now expands its frozen visible-test globs before spawning Node,
  preserving the same checks on Node 18, and binds retained observations to
  exact harness and selector digests for reproducibility.
- Agent-context promotion now becomes incomplete when any trial has an
  infrastructure failure. Zero-step model-service exits are classified apart
  from agent failures, and bounded diagnostics retain useful trailing errors
  after repetitive CLI startup warnings.
- R6 regression fixtures now follow the repository's single-newline EOF format,
  keeping release diff checks clean.
- Evidence results no longer expose raw JSON source values in CLI, guard, MCP,
  or agent output. Comparisons retain values only in process and bind them into
  non-reversible identities, preventing an unsafe declaration from copying a
  secret into logs.
- Scheduled release pull requests now require a repository-scoped
  `RELEASE_PR_TOKEN`, allowing ordinary pull-request CI to run and the
  fail-closed auto-merge workflow to observe the successful event. The previous
  `GITHUB_TOKEN` plus `workflow_dispatch` workaround produced green checks that
  could not activate auto-merge and forced an administrator merge for v0.39.0.
- Release, CI, bot, composite-action, supply-chain, and distributed workflow
  actions are pinned to reviewed commit SHAs. Artifact upload moved from the
  Node 20-based v4 action to v7.0.1, and the shipped Spec Kit auto-fix workflow
  now tracks the current DocGuard release instead of v0.25.0.
- Parser-fallback skipped-test detection now masks strings, templates, and
  comments before matching. Malformed test fixtures containing literal
  `test.skip()` examples no longer become false warnings when Babel is absent;
  executable unexplained skips remain visible.

- Canonical architecture, data, security, CI, test, requirements, README, agent
  instructions, Spec Kit commands, and all five distributed AI skills now
  preserve the evidence scope boundary. Agents inspect deterministic evidence
  before heuristic claims and never rewrite approved intent merely because
  current code differs.

## [0.39.0] - 2026-09-14

Automated weekly release — batches everything merged since `v0.38.0`.

### Changed

- feat: establish evidence-driven precision and feedback loop (#361)
- fix: authorize automated release pull requests (#360)


### Added

- The active precision-evidence specification defines a reproducible R3/R4
  benchmark, leakage-safe split contract, adjudication taxonomy, public-source
  safety boundary, and contribution-to-regression workflow before implementation.
- The repository benchmark now has a strict versioned manifest, safe disposable
  fixture runner, exact mutation preconditions, scoped finding identities, and
  deterministic core output separated from runtime observations. Contribution
  inputs reject private or credentialed Git endpoints, unsafe config paths,
  prototype keys, symlinked fixtures, and interactive Git authentication.
- Precision evidence now reports null-safe TP/FP/FN, precision, recall,
  false-positive density, supported-case abstention, unsupported coverage, and
  reviewed repair outcomes by repository, detector, and parser tier. Baseline
  comparison fails case-first on new misses, noise, abstention, or removed
  evidence; persisted timings stay observational until a controlled paired
  session can apply the repository's greater-than-20-percent materiality policy.
- Public-repository evidence can be persisted as a review candidate and checked
  case-first against later runs. Reports include Wilson 95% confidence bounds,
  retained cold/warm observations, config and source digests, and validator
  check coverage; Git sources are fetched once per run and copied without their
  repository metadata for paired cases.
- The evaluation split pins reviewed Express, Fastify, Flask, chi, and Changesets
  revisions. Each public repository has an unmodified SEC005 control and an
  exact-precondition synthetic defect, providing JavaScript, TypeScript
  monorepo, Python, and Go evidence without executing third-party project code.
- The first reviewed baseline records 24 measured cases across 12 independent
  repository groups: 12/12 seeded defects detected, no observed scoped false
  positives or supported-case abstentions, and one explicit unsupported case.
  Wilson 95% bounds limit the observed precision/recall lower bound to 0.757499
  and the clean-control false-positive case-rate upper bound to 0.242501, so the
  evidence cannot be misread as a universal 100% accuracy claim.
- Synthetic feedback fixtures now distinguish false positives, false negatives,
  unsupported syntax, ambiguity, and policy disagreement. Strict manifests
  require an exact expected identity, parser tier, explicit interestingness
  predicate, same-path opposite control, bounded configuration, and reviewed
  synthetic/redaction attestations.
- `docguard feedback --fixture-manifest` verifies the reproduction and control
  in isolated temporary projects. `--reduce` minimizes content deterministically;
  preview returns stable duplicate identity plus all/open/closed searches; and
  `--contribution tests/<name>.test.mjs` emits a test-only regression after
  scope and benchmark-delta evidence passes validation. Submission remains
  entirely opt-in.

### Changed

- Canonical architecture, data, test, security, CI, requirement, contribution,
  issue, PR, and roadmap guidance now describes the delivered precision and
  feedback contracts. Superseded “planned benchmark” and incomplete lifecycle
  language was removed from active AI context while living specs retain their
  current operational contract.

### Fixed

- Scheduled releases now grant the repository token the `pull-requests: write`
  and `actions: write` scopes required by their existing PR creation and CI
  dispatch steps. Their checkout and Node setup actions are pinned to reviewed
  commit SHAs, so the next automated release can complete without the manual
  recovery used for v0.38.0.
- Typed TypeScript credential assignments such as `apiKey: string = "…"` can
  no longer bypass hardcoded-secret detection. The precision corpus found and
  reproduces this false negative while preserving an opposite clean control.
- Persisted benchmark timings no longer produce performance-regression claims
  from matching platform labels alone. Controlled comparisons require at least
  five samples from the same paired session before applying the 20-percent gate,
  preventing host contention from masquerading as a tool slowdown.
- Benchmark cleanup tests now isolate their temporary parent, so concurrent
  benchmark processes cannot be mistaken for leaked directories. The runner
  rejects missing or symlinked temporary parents before materialization.
- Baseline comparison now invalidates reviewed evidence when a fixture digest,
  configuration, classification, parser tier, scope, or expected/forbidden
  label changes. Changed evidence can no longer inherit a previously reviewed
  result without explicit re-adjudication and baseline replacement.
- The reviewed baseline was re-adjudicated after adding qualified ownership to
  13 synthetic fixture cases. Only source digests changed; all labels, controls,
  scoped outcomes, confidence bounds, and the explicit unsupported case remain
  unchanged.
- Closeout passed all 1,708 tests independently on Node 18, 20, 22, and 24,
  the 24-case external baseline with zero scoped FP/FN regressions, package
  composition, and a zero-vulnerability production dependency audit. Three
  low-confidence diff-suspicion prompts were reviewed as non-contradictions;
  no detector or repository-wide suppression was added.
- The R3/R4 living specification is lifecycle-verified against the branch's
  exact merge base. Its registry outcome records the reviewed implementation
  and test evidence, and the task ledger no longer presents completed work as
  active implementation.
- Generated regression contributions now share the same finding-identity
  normalizer as feedback verification, including structured `{ file, line }`
  locations. Validators that return object locations no longer generate tests
  that compare against `[object Object]`.
- Verified living specs can now record a new `verified → verified` maintenance
  outcome. The gate requires a linked source, test, canonical-document, or
  decision delta after the prior review and rejects empty repeats caused only by
  generated registry, context, or outcome churn.
- The document-lifecycle living spec records the maintenance transition at its
  exact reviewed revision, preserving the earlier delivery outcome and current
  active-context policy.
- The precision-evidence living spec records the structured-location regression
  fix as a second reviewed outcome, linked to its implementation and focused
  tests rather than overwriting the original milestone evidence.
- The living-maintenance architecture description now states its positive
  eligibility rule directly, keeping the canonical document within its
  negation-load quality threshold.
- The document-lifecycle registry records that canonical wording review as a
  separate maintenance outcome; the generated history remains append-only.

## [0.38.0] - 2026-09-14

Automated weekly release — batches everything merged since `v0.37.1`.

### Changed

- feat: close the spec lifecycle reconciliation loop (#357)


### Added

- `docguard reconcile --since <ref>` emits a deterministic JSON review graph
  that separates mechanical facts, approved intent, decisions, unrelated
  changes, and unsupported evidence. Its write mode delegates only mechanical
  generated-section refreshes to `sync`; approved requirements remain unchanged.
- `docguard specs complete` plans and applies the reviewed
  `in_progress → implemented → verified` transaction. Completion requires a
  clean revision, checked tasks, qualified implementation or test evidence for
  every requirement, affected canonical docs, supported reconciliation, and a
  guard result without errors. It records a bounded outcome and regenerates an
  active-only context projection.
- The Spec Kit extension includes optional completion review hooks after
  implementation and convergence, using events supported by Spec Kit's current
  extension contract.

### Changed

- Spec registry schema v2 adds qualified source implementation evidence and up
  to 20 reviewed reconciliation outcomes. Version 1 remains readable for a
  fail-closed migration through `docguard specs --write`.
- Retirement and completion use one staged multi-file transaction that restores
  the prior set when mutation or post-write validation fails.
- R2 source and test ownership is explicitly qualified in the lifecycle
  registry, allowing DocGuard's own reconciliation gate to distinguish reviewed
  implementation from unsupported files.

### Fixed

- Completed tasks no longer produce a permanent retirement warning for an
  exact-path spec whose reviewed registry state is current, living, and verified
  or released. Missing, malformed, stale, and non-living registry state still
  fails closed to the review signal.
- Archive recovery validation now has an independent scanner boundary shared by
  lifecycle, registry, and traceability checks, avoiding cyclic ownership while
  preserving the same fail-closed tombstone contract.
- Staged lifecycle replacements use a cross-platform overwrite operation, so
  existing registry and Markdown targets do not rely on POSIX rename behavior.
- Lifecycle documentation now states the transaction's exact durability scope:
  staged writes and in-process rollback, without claiming crash consistency;
  the checked-in registry projection retains the resulting source coordinates.
- The R2 lifecycle spec now records its reviewed implementation outcome as
  verified while remaining an active living specification. Governing agent,
  architecture, CI, environment, requirements, security, and test documents
  were reviewed against the delivered command and authority boundaries.

## [0.37.1] - 2026-09-14

Automated weekly release — batches everything merged since `v0.37.0`.

### Changed

- fix: synchronize release version surfaces (#354)
- fix: clarify lifecycle scope and harden patch releases (#353)
- fix: enforce Spec Kit catalog form bounds (#352)
- fix: derive Spec Kit catalog inventory from manifest (#351)


### Fixed

- Spec Kit catalog submissions now derive command and hook counts from the
  extension manifest, avoid hardcoded validator totals, and enforce the form's
  description and tag bounds, preventing stale or invalid release reminders.
- Lifecycle planning now marks the merged v0.37.0 delivery complete and separates
  its released registry/retirement contract from the still-planned completion
  transaction and post-hoc reconciliation work.
- `docguard hooks --list` and non-writing `docguard fix` invocations no longer
  enter setup or refresh agent files. Automated releases now synchronize the
  checked-in `.agent` skills with the released extension before verification.
- Automated releases now update PyPI metadata, MCP registry metadata, Spec Kit
  metadata, AI skill markers, and both copyable CI pins through one fail-closed
  synchronizer before testing or opening a release pull request.

## [0.37.0] - 2026-09-14

### Added

- Mandatory Spec Kit lifecycle hooks: `before_specify` loads the committed
  prior-intent briefing and `before_tasks` gates the generated spec through the
  same deterministic `docguard specs preflight` contract used outside Spec Kit.

- `docguard retire` introduces a document-lifecycle boundary for specs, plans,
  migrations, and historical audits. Plan mode is read-only; `--check` can gate
  remaining candidates; writes require explicit clean tracked paths and a
  reason. Retired prose stays recoverable from a verified retention ref while
  `.docguard-archive.json` records source commits, blob identities, rationale,
  replacements, evidence documents, retired requirement identities, Git object
  format, and restore commands. Traceability recognizes those identities as
  tombstones, preventing historical test annotations from becoming orphans or
  silently rebinding to a later spec. Incomplete recovery entries cannot supply
  tombstones or suppress lifecycle findings.
- Guard includes a Document-Lifecycle validator with stable `DLC001`–`DLC004`
  findings. Exact terminal status is high-confidence; `Completed` maturity and a
  fully checked task list remain low-confidence review signals. Incomplete scan
  coverage and manifest/working-tree disagreement cannot produce a false clean.
  Projects outside a Git working tree report the validator as non-applicable,
  and every lifecycle result is discoverable through `docguard explain`.
- `docguard specs --check|--write` maintains a committed, byte-stable
  `.docguard-specs.json` lifecycle registry. Immutable IDs originate in spec
  metadata; a JSON Schema defines the reviewed lifecycle/lineage/scope boundary,
  derived artifact and task facts, explicitly scoped test evidence, and
  Git-backed retirement tombstones. Invalid or unknown reviewed state fails
  closed instead of being overwritten.
- `docguard specs preflight` provides the pre-specification lifecycle briefing;
  `--path <spec>` gates a generated draft on registry freshness and unique
  identity while keeping lexical overlap advisory. Guard adds `SPR001`–`SPR005`
  through the Spec-Registry validator. Generic `retire` refuses active registered
  specs so it cannot create a second lifecycle writer.

### Changed

- Spec lineage validation now rejects unknown or one-sided relationships and
  requires a superseding target to be approved and current. Empty projects can
  begin their first specification without manufacturing an empty registry.

- The roadmap now contains current intent and contribution-ready work only.
  Released specs and historical implementation documents are retired from the
  active tree so AI agents cannot interpret them as current requirements.
- The active lifecycle specification separates safe mechanical fact refreshes
  from requirement reconciliation: implementation drift never authorizes
  silently rewriting approved intent.
- The llms.txt generators now use the shared backup-before-write path, including
  when active context indexes are regenerated after archival.
- Feature completion evidence now requires document-qualified requirement
  annotations. Bare IDs remain available in the repository-wide matrix but
  cannot rebind to a different feature after retirement.
- Requirement annotations may use immutable `specId#requirementId` identities;
  path-qualified references remain compatible. Traceability and registry
  projection consume one shared evidence scanner, preserving the architecture
  boundary and preventing old bare IDs from certifying a current feature.

## [0.36.2] - 2026-09-14

### Fixed

- Requirement identities include the defining document, preventing duplicate IDs across specs from sharing test coverage. Validator and feature scores share resolution; unique bare IDs remain compatible, and qualified references target exactly one document.

- Legacy badge command tests run in disposable projects with host setup tooling excluded, preventing source-checkout mutations during the test suite.

- `agents --check` preserves the repository and never bootstraps skills or invokes Spec Kit; stale managed files still exit 2, and explicit setup remains available.
- Documentation coverage honors configured documentation directories and raw role mappings, while excluded/private/symlinked documents cannot supply evidence. Reproduced against a pinned SvelteKit checkout.
- Configuration path construction and existence checks produce low-confidence review signals instead of asserting that directories are undocumented config files. Parsed comments and example strings do not establish file usage; findings identify the scanned documentation scope.
- Schema synchronization honors file exclusions and counts each source file once across overlapping roots, preserving separate models with the same name. Verified against a pinned Django checkout.
- Feature trace scoring uses the validator's explicit test annotations and labels; fixture JSON and incidental source strings no longer inflate requirement linkage. This does not yet solve duplicate requirement identities across specs.
- Diagnosis preserves freshness as a review task instead of suggesting incomplete or automatic document rewrites, and its AI prompt no longer demands removal of every warning.

## [0.36.1] - 2026-09-11

### Fixed

- Removed stale validator counts from the Spec Kit extension installation description, README, and repair skill. Found by installing the published v0.36.0 ZIP in a disposable Spec Kit project. The validation engine is unchanged.
- The Spec Kit verbose helper reads structured score/guard JSON, preserves PASS/WARN/FAIL, and rejects malformed reports. CLI resolution prefers local installs, quotes paths safely, and requires an installed CLI instead of fetching through npx.


## [0.36.0] - 2026-09-11

### Fixed

- Catalog submission drafts leave verification checkboxes unchecked, remove unsupported exclusivity claims, and require release-specific evidence before submission.

- Enterprise precision: preserve implementation evidence when API contracts omit routes; avoid formatting-only drift, negated technology claims, explained-skip noise, and narrowly identified synthetic mock passwords. Paired true-defect controls prevent broad suppression.

- **CI scaffolding**: `init --with ci` now writes the maintained workflow instead of executing a CI check; preserves existing files and rejects unsafe paths.

- Independent review fixes bound disk-cache promotion, reject malformed cached plans, preserve unknown report states, and report feedback persistence failures explicitly.
- Memory-plan caches invalidate on relevant source/document/configuration content and scanner changes, including ordinary uncommitted edits and fresh-process reads. Partial identities bypass reuse; disk writes are atomic and cache paths avoid symlink/private targets.
- Generated Git enforcement hooks parse formatted JSON, prefer installed local tools, and block unavailable or failed runtimes. Warning policy stays explicit. The Spec Kit after-implementation hook matches its mandatory contract.
- Traceability distinguishes requirement annotations and test labels from fixture strings. Freshness covers configured/nested docs and source additions/deletions, batches history reads, and rejects future review dates. Watch mode handles asynchronous errors and cleans up resources.
- CI templates use verified action commit pins, a fixed CLI version, full history, and checked JSON/exit status. The repository CI matrix explicitly emits TAP for its runtime budget.

### Changed

- Score, diagnose, CI, and report identify the grade as structural maturity and expose unverified factual accuracy. **Machine-contract correction:** score JSON now returns null for memory.accuracy; the former proxy is memory.structuralAlignment. Category axes use structuralAlignment. Numeric score thresholds are unchanged. Consumers must preserve unknown values.
- Canonical documentation now reflects the Babel dependency, HTTP MCP security boundary, auxiliary files, current score contract, and limits of coverage claims. CI recipes refer to maintained templates; generated audit/probe artifacts have explicit analysis exclusions.

### Added

- Explicit validator applicability/check coverage, bounded Worker binding extraction, and canonical document-role mappings for existing Markdown layouts. Custom mappings support validation/read-only plans; legacy automatic writes fail closed.
- Freshness emits low-confidence review tasks; explicit historical/superseded/deprecated documents retain their recorded intent without currentness assertions.

- Feedback selection with --code or --all, including confident findings, plus --preview to skip feedback-record writes. Public issue drafts contain metadata only, and search links help contributors check open and closed issues/PRs. Test-only synthetic reproductions are documented as a contribution path.
- Stable semantic-claim identifiers and bounded snapshot evidence for agent tasks; revision/dirty metadata and explicit uncertainty in context packs. Hashes identify inputs rather than assert review or correctness.
- A research-backed trust roadmap with competitor capabilities, proposed evaluations, contribution economics, and staged acceptance criteria.

### Migration

- Regenerate installed Git hooks and update installed Spec Kit registrations to receive their new behavior. Enforcement requires an installed local DocGuard or a binary on PATH; hooks no longer fetch a package through npx. Review nullable accuracy handling in JSON consumers before upgrading automation.

## [0.35.0] - 2026-09-11

### Added

- **The MCP server image is now published to GHCR** as `ghcr.io/raccioly/docguard` (version tag + `latest`), and documented in the README for the first time. The Dockerfile already existed and worked, but was only ever built *from source* by MCP directory inspectors on every check, and had zero mentions in `README.md` or `docs/` — so it was effectively invisible. A published image means inspectors and CI users pull a prebuilt one instead.
  - **GHCR rather than GitHub's npm registry:** public GHCR images pull with no authentication, whereas `npm.pkg.github.com` requires a PAT even for public packages — mirroring the npm package there would have been strictly worse than npmjs.com and purely cosmetic.
  - The job **smoke-tests the image before pushing**: it feeds a JSON-RPC `initialize` over stdio and requires a valid response, so a container that builds but doesn't serve MCP never reaches the registry. Verified locally end to end before shipping.
  - Authenticates with `GITHUB_TOKEN` — no stored credential, consistent with npm and PyPI now both being credential-free.
  - **Nothing depends on this job**, so a Docker failure cannot block npm, PyPI, the GitHub Release, or the catalog reminder. Deliberately *not* `continue-on-error`, which would report a failed job as successful and hide a broken image behind a green run.
  - Uses the docker CLI rather than third-party actions: two separate action-pin problems bit this pipeline today, and this needs no action versions at all.

## [0.34.9] - 2026-09-11

No code changes. Fixes the PyPI publish that v0.34.8 broke, and re-syncs the registries (npm reached 0.34.8; PyPI did not).

### Fixed

- **PyPI Trusted Publishing confirmed working; `PYPI_API_TOKEN` deleted.** v0.34.9 published to PyPI with no `TWINE_USERNAME`/`TWINE_PASSWORD` anywhere in the workflow, which means the OIDC path is what authenticated. Both registries and the git tag now serve 0.34.9, and **no workflow references any stored publishing credential** — neither registry depends on something that can expire.
- **Bumped `pypa/gh-action-pypi-publish` to v1.14.2.** v0.34.8's PyPI publish failed with `InvalidDistribution: Invalid distribution metadata: '2.5' is not a valid metadata version` — the older pin (copied from `raccioly/websec-validator`) bundles a twine too old to understand `Metadata-Version: 2.5`, which current `setuptools`/`build` emits. The failure was in metadata validation, not authentication, so it says nothing either way about the Trusted Publishing migration; that still needs a green run to be confirmed. Pinned by dereferenced **commit** SHA, not the annotated tag object's own SHA — those differ, and pinning the wrong one silently fails to resolve.
  - Note for `websec-validator`: it still carries the old pin and will hit this same wall as soon as its `setuptools` moves forward.

## [0.34.8] - 2026-09-11

No code changes. Completes the credential-free release pipeline.

### Changed

- **PyPI publishing migrated from a stored API token to Trusted Publishing (OIDC)**, matching what `publish-npm` now does. `PYPI_API_TOKEN` was last rotated 2026-03-15 and was the next stored credential due to expire silently and take the pipeline down — exactly the failure that cost seven releases on the npm side (bug-256/bug-259). `publish-pypi` now runs with `environment: pypi` + `id-token: write` and publishes via `pypa/gh-action-pypi-publish`; the trusted publisher is registered on PyPI as `raccioly` / `docguard` / `release.yml` / environment `pypi`. Mirrors the working setup already in `raccioly/websec-validator`. Neither registry now depends on a credential that can expire.
- Added an OIDC precondition assert to `publish-pypi` so a missing `id-token: write` fails with a message naming the cause rather than as an opaque auth error.

## [0.34.7] - 2026-09-11

**npm publishing is fixed.** First release since v0.34.0 to reach npm, PyPI, and GitHub in sync. Seven releases were needed because three independent faults were stacked, each masking the next.

### Fixed

- **Node 24 *and* no `registry-url` together.** Tracing every prior failure showed each run had exactly one of the two blockers, never neither: v0.34.4 (Node 20 + `registry-url`) → `E404`, Node below the 22.14.0 OIDC floor so the empty `_authToken` was used; v0.34.5 (Node 20, no `registry-url`) → `ENEEDAUTH`, no token but Node still too old; v0.34.6 (Node 24 + `registry-url`) → `E404`, Node fine but the empty token `setup-node` writes took the token path. Node ≥ 22.14 clears the OIDC floor and omitting `registry-url` stops an empty `_authToken` being written; npm defaults to registry.npmjs.org regardless.
- **Added auth-state diagnostics and `--loglevel verbose` to the publish step**, so a further failure reports which auth path npm chose rather than leaving it to inference from a generic 404.
- **The final fault: the npm trusted publisher was stored with a trailing slash in its Repository field** (`docguard/`), so the saved config read `raccioly/docguard/` and never matched the OIDC claim `raccioly/docguard`. This was invisible until the first two faults were cleared, because only then did npm get far enough to attempt the exchange and say so: `POST /-/npm/v1/oidc/token/exchange/package/docguard-cli → "OIDC token exchange error - package not found"`. Fixed by adding a second trusted publisher with the exact value (additively — never deleting the only publisher on a package mid-repair). The `--loglevel verbose` added in this same release is what surfaced it.

## [0.34.6] - 2026-09-11

No code changes. The actual root cause of the npm publish failure, after five wrong diagnoses.

### Fixed

- **`publish-npm` now runs Node 24 (was Node 20).** This was the real blocker the whole time. npm Trusted Publishing requires **npm CLI >= 11.5.1 AND Node >= 22.14.0**. The job ran Node 20 for five straight releases, so npm never *attempted* the OIDC exchange — it silently fell through to token auth and failed there. That produced two convincing red herrings in sequence: `E404 "not found or you do not have permission"` while an empty `_authToken` was present, then `ENEEDAUTH` once it wasn't. Neither error names the version floor, which is what made this take so long.
- **Restored `registry-url` on `setup-node`** — v0.34.5 removed it on a wrong theory (below). npm's documented example sets it; the empty `_authToken` it writes only ever mattered *because* Node 20 had already taken OIDC off the table.
- **Dropped the `--provenance` flag.** Under Trusted Publishing npm generates and publishes provenance attestations automatically; the flag is redundant.
- **Replaced the auth-token guard with a precondition assert.** It now verifies Node >= 22.14.0, npm >= 11.5.1, and that `ACTIONS_ID_TOKEN_REQUEST_URL` is present (i.e. `id-token: write` actually took effect) — failing with a message that names the real cause instead of surfacing it as an unrelated-looking auth error three minutes later. Boundary cases verified locally: 22.13.0 blocked / 22.14.0 passes, 11.5.0 blocked / 11.5.1 passes.

## [0.34.5] - 2026-09-11

Fifth attempt at the npm publish. **The diagnosis in this entry was wrong** — see v0.34.6 for the actual cause. Tagged, GitHub-released, and on PyPI; never reached npm.

### Fixed

- **Fixed the flaky watch-mode test that was blocking releases** (`tests/commands.test.mjs`, "starts watch mode and reacts to file changes"). It waited on `'Watching 5 directories' || 'Watching for changes'` — but the real count is 4, so the first branch never matched and it always fell through to the second, which prints *before* the initial guard run and before the fs watchers are registered. The subsequent file write then landed in that gap and was missed. On a fast runner the guard run finished inside the 500ms buffer and it passed; on a loaded one it didn't — which is why it failed 2 of 3 release runs, on Node 24 and then Node 22. Now waits on `/Watching \d+ directories/`, the marker printed only once watchers are live. Verified 5x clean, plus 3x under deliberate CPU saturation to mimic a loaded runner. *(This fix was real and holds.)*
- ~~**Removed `registry-url` from the publish job's `setup-node`.**~~ **Incorrect — reverted in v0.34.6.** The theory was that it was breaking Trusted Publishing. `setup-node`'s `registry-url` writes an `.npmrc` containing `//registry.npmjs.org/:_authToken=${NODE_AUTH_TOKEN}`; with `NODE_AUTH_TOKEN` removed in v0.34.3, that expanded to an **empty** token. npm then took the token-auth path holding no token and 404'd, never attempting the OIDC exchange — which is why the log showed provenance signing succeed, no OIDC notice at all, and then `404 ... could not be found or you do not have permission`. npm defaults to `registry.npmjs.org` anyway, so nothing is lost. Verified the npm-side trusted publisher config is correct and saved (`raccioly/docguard` → `release.yml`, with both `npm publish` and `npm stage publish` permissions).
- ~~**Added a fail-loud guard asserting no `_authToken` exists.**~~ **Superseded in v0.34.6** by a precondition assert on the Node/npm version floors, which is what actually needed guarding. (Worth keeping the detail that led here: `npm config get` refuses on auth keys — "protected" — and `npm config list --json` omits them entirely, so detecting a configured token requires grepping the `.npmrc` files directly.)
- **`scheduled-release.yml` no longer pushes directly to `main`.** Two stacked blockers made that impossible once branch protection landed: `main` now requires a PR and `github-actions[bot]` has no bypass; and a PR opened with `GITHUB_TOKEN` doesn't trigger workflows, so the required `test (18/20/22/24)` checks would never report and the PR could never merge. It now pushes a `release/vX.Y.Z` branch, opens a PR, and explicitly dispatches `ci.yml` against that branch so the checks do report. `auto-merge.yml` gained a correspondingly narrow rule for these: `github-actions[bot]` PRs merge only from a `release/` branch and only when they touch nothing beyond version, changelog, and generated extension metadata.

## [0.34.4] - 2026-09-11

No code changes from v0.34.3 — v0.34.3's own npm-publish fix (below) turned out to have a bug, caught by this very release attempt: `npm install -g npm@latest` resolved to npm 12.0.2, which requires Node `^22.22.2 || ^24.15.0 || >=26.0.0` — newer than the Node 20 this job runs on, so the self-update step itself failed before publish ever ran. Same class of mistake as the `@babel/parser` major bump earlier (bug-255): an unpinned "latest" floated past what the job's Node version supports.

### Fixed

- **Pinned the npm self-update to the 11.x line (`npm@11`, not `npm@latest`).** npm 11.x declares `engines: {node: '^20.17.0 || >=22.9.0'}` — compatible with the Node 20.20.2 this job actually runs, and 11.19.1 (what it resolves to) is well past the 11.5.0 floor Trusted Publishing needs. Verified locally in an isolated prefix on Node 20.20.2 (the exact runner version from the failure log) before pushing.

### Added

- **Test-runtime budget in CI (`TEST_BUDGET_MS`, 120s).** A test that walks an unintended tree still *passes* — it just takes forever, so no correctness gate catches it. PR #328 did exactly that (a test passed `/` as a project dir): `tests/schemas.test.mjs` went 118ms → >10s and the whole suite ~25s → 190s, green the entire time. CI now fails on the duration instead. Normal runs are ~33s (Node 24) to ~51s (Node 18), so the budget catches catastrophes without tripping on runner jitter.
- **`auto-merge.yml` — hands-off merging for green bot PRs.** Fires on CI completion, independently re-verifies all four Node legs via the API, then merges. Deliberately does *not* use `gh pr merge --auto`: GitHub's native auto-merge needs repo-level `allow_auto_merge` plus **required** status checks, and without required checks configured it merges immediately without waiting for CI — worse than merging by hand. Policy: dependabot patch/minor auto-merges (majors never — a `@babel/parser` major silently dropped Node 18 and broke a release); Jules PRs auto-merge only when test-only or docs-only, with anything touching `cli/` logic, `.github/`, or `package.json` labeled and held for a human.
- **`scheduled-release.yml` — weekly batched releases.** Mondays 09:00 UTC (plus `workflow_dispatch` for on-demand, with a patch/minor choice). Bumps the version, generates a changelog entry from the commits since the last tag, re-runs the suite and `guard` before committing, then pushes — which triggers `release.yml` to do the actual tag/GitHub Release/npm/PyPI publish. No-ops when nothing releasable has landed (`.wolf/` bookkeeping alone never justifies a release), so it won't cut empty versions.

### Changed

- **`jules-triage.yml` now detects duplicates by changed-file overlap, not just normalized titles.** Title-equality was too strict: #324 ("add tests for untested shared-ignore utilities"), #325 ("add missing tests for shared-ignore functions") and #329 ("Add unit tests for shared-ignore detection utilities") were the same work, all three sat open, and two would have collided on the same import block if merged together. Still metadata-only — never checks out PR code.

## [0.34.3] - 2026-09-11

No functional code changes from v0.34.2 — this release was meant to exercise the Trusted Publishing fix end to end (a re-run of a past workflow job uses the workflow file as it existed at that run's commit, so testing a workflow-file fix requires a fresh run) but its own fix had a bug — see v0.34.4. Tag, GitHub release, and PyPI landed; npm did not.

### Fixed

- **npm publish switched from a stored `NODE_AUTH_TOKEN` to Trusted Publishing (OIDC).** The token that broke v0.34.1/v0.34.2's npm publish (see their entries below) is retired — `publish-npm` now authenticates via the `id-token: write` OIDC token exchanged directly with npm's registry, matched against a trusted-publisher connection configured on npmjs.com (raccioly/docguard, `release.yml`). Nothing here can expire the way a stored token did; a short-lived token is minted per run.
- v0.34.1 and v0.34.2 remain permanently missing from npm (tag/GitHub release/PyPI all landed for both) — not worth backfilling now that publishing works again going forward. v0.34.3 joined them for a different reason (see above); v0.34.4 is the one to actually check landed.

## [0.34.2] - 2026-09-11

### Fixed

- **`@babel/parser` 7.29.7 → 7.29.8** — the newest 7.x patch, confirmed Node-18-compatible. Supersedes dependabot's repeat proposal of the 8.0.4 major bump (already reverted once in 0.34.1 — see below) with the correct fix. (#333)
- **`docs-diff`'s `collectCodeTests` ignored `.docguardignore`/`config.ignore` during recursive test-directory scans**, so excluded test files could still count toward test-coverage validation, producing false positives on projects that explicitly excluded fixture/generated test dirs. Both recursive walkers now filter through `shouldIgnore` before collecting. (#334)
- Doc example for `generate --dir` used a non-existent absolute path (`/path/to/project`), which fails with `EACCES` if anyone actually runs it verbatim. Now a relative path. (#338)

### Changed

- Bumped the `osv-scanner-action` reusable workflows (supply-chain scanning) from v2.3.8 to v2.5.1. (#336)
- **`.github/dependabot.yml`: added an ignore rule for `@babel/parser` major-version bumps.** The 8.x line requires Node `^22.18.0 || >=24.11.0`, silently dropping Node 18 (which this project supports and CI gates on) — confirmed twice now (#331 in 0.34.1, #335 closed this release) that dependabot will keep proposing it every cycle since it can't see the `engines` mismatch. Patches/minors on the 7.x line still flow through normally.

### Tests

- Added coverage for previously-untested exports: `surfaceConfidence`, `astTierAvailable`, `parseCheckedTasks`, `compileGlob`, `isRunnerEnvVar`. (#337, #339)

### Known issue

- **npm publish is blocked on an expired `NPM_TOKEN`.** `v0.34.1`'s npm publish failed identically three times (Aug 28 ×2, Sep 11) with a `404` on the registry PUT immediately after successful provenance signing — not a registry incident (npm status green throughout, `docguard-cli` package unaffected on the registry). The token was last rotated 2026-05-22 and last worked for the 2026-08-13 (v0.34.0) publish; the failure window is consistent with npm's ~90-day Automation-token expiration. `v0.34.1` and `v0.34.2` are both tagged, GitHub-released, and on PyPI, but missing from npm until the token is rotated.

## [0.34.1] - 2026-08-28

### Fixed

- **OpenAPI schema field with no `type` crashed schema sync.** `extractOpenAPIRelationships` called `.toLowerCase()` on `field.type` unconditionally — a field with no `type` (valid OpenAPI, e.g. a bare `$ref`) threw instead of being skipped. (#328)
- **TODO-Tracking never recognized Python/Go/Ruby test-file naming.** The test-file exclusion regex only matched the dotted JS convention (`foo.test.py`), which nobody writes — real Python/Go/Ruby test files are `test_foo.py`, `foo_test.py`, `foo_test.go`, `foo_spec.rb`. TODOs inside those files' actual test functions were flagged as untracked source TODOs. Now recognizes the idiomatic naming for all three. (#328)

### Changed

- Bumped `actions/setup-node` and `actions/setup-python` to v7 in CI/release workflows. (#330)

### Reverted

- **`@babel/parser` 8.0.4 → back to 7.29.7.** Dependabot's major-bump PR (#331) tested green locally and merged, but `8.0.4` requires Node `^22.18.0 || >=24.11.0` — it silently dropped Node 18 (and, per its own `engines` field, isn't really supported on 20 either, though it happened to run there). This project declares `"engines": {"node": ">=18.0.0"}` and CI gates all four Node versions; the release pipeline itself caught it — `test (18)` failed with 20 broken AST-parsing tests while 20/22/24 passed, so nothing published (npm/PyPI publish correctly never ran). Reverted and re-verified locally across Node 18, 20, 22, and 24 before re-releasing. Lesson: a major bump of a parsing library needs the full supported-version matrix tested, not just the developer's local Node version — `engines` mismatches don't show up as install failures, they show up as silent behavioral differences.

### Tests

- Added coverage for `walkFiles`, `isNonProductDir`, and `isNonProductPath` in `shared-ignore.mjs`. (#324)

## [0.34.0] - 2026-08-13

### Fixed

- **Canonical docs in subfolders were invisible across 19 call sites (`listCanonicalDocs`).** Every consumer of `docs-canonical/` enumerated it by hand with a flat `readdirSync(...).filter(f => f.endsWith('.md'))`, so a project that groups its canonical docs — `docs-canonical/01-architecture/MODULE-MAP.md`, a common convention past a handful of files — was scanned as if those docs did not exist. Replaced all 19 with one shared recursive enumerator (`listCanonicalDocs` in `shared-ignore.mjs`, built on the existing `walkFiles`), which honors `.docguardignore` per-doc against the full relative path, skips dot-directories while keeping dot-markdown files, and returns sorted project-relative POSIX paths.

  First pass (5 sites) fixed the worst offenders: **docs-sync** reported services as undocumented while the documentation sat right there (an *unfixable* DSY002 — editing the nested doc could never clear it); `docguard:validator … n/a` **markers** in nested docs were dropped, so a validator declared N/A ran anyway; **semantic-claims** never scanned nested docs for unverified claims; **agent-readability** scored an empty set; **ALCOA** reported "all docs updated within 30 days" against zero documents, so a stale nested tree scored green.

  Second pass (14 more sites, across `impact`, `init`, `llms`, `memory`, `trace`, `hooks`, and the `api-doc-smells`/`cross-reference`/`diff-suspicion`/`doc-quality`/`docs-coverage`/`generated-staleness`/`reference-existence`/`traceability` validators) closed the rest. The standout: **generated-staleness**'s cheap pre-flight check missed a nested `docguard:section source=code` marker and concluded "nothing to do" — the *entire validator* silently never ran, disabling drift detection outright rather than just under-reporting it. Also fixed: `trace --reverse <file>` falsely reporting no canonical doc references a file documented only in a nested doc; `reference-existence` never indexing symbol references made from nested docs; `init`'s re-init detection treating an already-initialized nested-docs project as first-run; a post-commit hook nudge that couldn't find docs referencing an edited file; and orphaned-doc detection in `traceability` that was blind to strays outside the top level.

  Two behavior notes: `.md` matching is now uniformly case-insensitive (some call sites lowercased, some didn't — one tool must not hold two opinions about what a canonical doc is), and projects with nested canonical docs will see freshness, readability, and claim counts move as those documents become visible for the first time. Where a site's message or `location` text is user-visible (validator findings, CLI output), the fix preserves the exact flat-tree wording — only visibility into nested docs changed, not the format of existing output. Verified against DocGuard's own repo (flat `docs-canonical/`, so a correct fix must produce identical output): `guard`/`score` JSON byte-identical apart from timings across both passes (282/291, 0 errors, 14 warnings). 18 regression tests across `tests/canonical-docs-nested.test.mjs` and `tests/canonical-docs-nested-phase2.test.mjs`; 9 of them fail against the previous release, proving they actually catch the bug.

## [0.33.1] - 2026-07-16

### Added

- **Claude Desktop one-click extension (`.mcpb`).** Each release now attaches `docguard-v<version>.mcpb` — the official MCP Bundle format: drag into Claude Desktop → Settings → Extensions, pick the project folder, done. No npm, no JSON editing. Built by the new `build-mcpb` release job from the exact npm-pack payload (manifest template in `mcpb/`, packed with `@anthropic-ai/mcpb`). README gained one-click install badges for Cursor and VS Code (MCP deeplinks) alongside the Claude Code and registry paths.

- **npm provenance attestation.** Releases now publish with `npm publish --provenance` (OIDC + Sigstore): every tarball carries a signed statement that it was built by this repo's GitHub Actions from a specific commit. This is what "unknown package" legitimacy checks (Claude Code, socket.dev, npm's Provenance badge) verify — DocGuard installs are now cryptographically attributable.
- **PRIVACY.md** — the short, honest policy: DocGuard collects nothing, all analysis is local, no telemetry; the three explicit user-initiated outbound paths (`feedback` URL, `gh`-backed PR commands, opt-in HTTP transport) are enumerated. Ships in the npm package and unblocks Anthropic Connectors Directory submission (a missing privacy policy is an instant rejection there).
- **FAQ**: why AI agents flag DocGuard as "unknown" on first install, and how to pre-trust it (project `.mcp.json`, Always allow, managed-settings allowlist).

## [0.33.0] - 2026-07-16

### Added

- **Adoption baseline — `guard --update-baseline` + committed `.docguard.baseline.json`.** The ESLint/semgrep-style brownfield pattern: freeze a legacy repo's existing findings once, commit the file, and guard/ci gate only NEW drift from then on — no red pipeline on adoption day. Fingerprints are content-addressed (finding code + location path with line numbers stripped + message with digit-runs normalized), so they survive line churn and volatile counts ("21 commits since…") — and they carry **occurrence counts**: freezing one hardcoded-secret finding in a file suppresses exactly one; a second instance of the same class surfaces and gates (the ESLint-baseline semantics). Suppression is never silent: the summary prints "N pre-existing finding(s) suppressed", `baselineSuppressed` rides the JSON contract, and `--no-baseline` (or `"baseline": false` in `.docguard.json`) shows everything. A malformed baseline is treated as absent — corruption can never un-gate CI. Applied inside `runGuardInternal`, so guard, ci, report, SARIF/JUnit outputs, and the MCP tools all honor it uniformly. Also: DocGuard's own files (`.docguard.json`, `.docguardignore`, `.docguard.baseline.json`) are exempt from Docs-Coverage's undocumented-config check — writing the baseline no longer instantly creates a DCV001 about the baseline.

- **`guard --format junit` — JUnit XML for the rest of the CI world.** SARIF covers GitHub Code Scanning; JUnit covers GitLab (`artifacts:reports:junit`), Jenkins (`junit` step), Azure DevOps, and CircleCI. One testcase per validator: error findings render as `<failure>` (red in every CI UI), a crashed validator renders as `<error>` (also red — never a silent pass), warn-only validators pass with findings in `<system-out>`, skipped/N/A validators map to `<skipped/>`. Strict XML escaping, exit codes identical to `guard`'s json/sarif branches, banner-free stdout. GitLab and Jenkins recipes added to CI-RECIPES (Recipe 1b).

- **`docguard_report` MCP tool.** The compliance-evidence bundle is now callable by agents: same payload as `docguard report --format json` (guard verdict, findings by code, score, ALCOA+, fix history, integrity hash), read-only annotations, over both stdio and HTTP transports. MCP tool count 5 → 6.

- **Score history + `score --trend`.** Every `docguard ci` run appends one line to `.docguard/history.jsonl` ({timestamp, commit, score, grade, guard counts, status}); `docguard score --trend` renders the trajectory — sparkline, first→latest delta, and the last 10 runs with commit stamps (`--format json` for the raw series). Opt out per run with `ci --no-history`. Local-first: `.docguard/` stays gitignored; in ephemeral CI, persist the file across runs with a cache/artifact step (see CI-RECIPES). The append is silent-on-failure — recording history never fails the pipeline it records.

- **`docguard report` — compliance-evidence bundle for audits.** Runs guard + score internally and emits a deterministic evidence report: tool version, git commit/branch/dirty state, per-validator guard verdict, findings grouped by stable code, CDD score with categories, the ALCOA+ data-integrity attribute table, and the mechanical-fix history from `.docguard/fixed.json`. The bundle carries a tamper-evident `sha256` integrity hash over the git-stable sections of the payload (the generation timestamp and the ALCOA+ block are excluded — the latter's Contemporaneous attribute is mtime/wall-clock-relative — so the same commit always reproduces the same hash, including on a fresh clone). Markdown to stdout by default, `--format json` for the machine bundle, `--out <file>` to write either to a file. Report is **evidence, not a gate**: it always exits 0 — `guard` and `ci` remain the commands that fail builds, so evidence collection never self-censors. Headless in both formats (stdout is the artifact; no banner bytes). Enterprise rationale: docs platforms ship no audit logs at any tier — DocGuard now generates a documentation audit trail from the repo itself.

### Fixed

- **Pre-release adversarial review — 12 findings fixed before ship.** An independent review pass over this release's batch caught and fixed, among others: `ci` missing from the read-only command set (a bare text-mode `ci` still scaffolded skills into the workspace it gates); baseline fingerprints suppressing NEW same-class findings in the same file (now occurrence-counted); `report`/`ci` not disclosing baseline suppression (now in the payload, the markdown summary, and history entries); JUnit rendering a crashed validator as a passing testcase; `ci` gating on raw instead of severity-aware counts (it now matches `guard` exactly); threshold failures recorded as `PASS` in history; `--update-baseline --changed-only` shrinking the committed baseline to the lite validator subset (now refused); and a non-atomic history trim. Every fix ships with a regression test.

- **`docguard ci` un-deprecated and made safe for pipelines.** The v0.20 consolidation routed `ci` through `init --with ci`, which (a) scaffolded missing canonical docs INTO the CI workspace — a validate command mutating the tree it validates — and (b) printed the deprecation warning + init chrome into `--format json` stdout, corrupting it for parsers. `ci` now dispatches straight to the gate (guard + score, read-only, machine-clean) and is a first-class command again; `init --with ci` still runs the gate once after init. `runCI` also moved off `console.log + process.exit` to `stdout.write + process.exitCode` — the >8 KB pipe-truncation class fixed for `guard --format json` in v0.28.

## [0.32.0] - 2026-07-11

Graph-informed release — detection improvements and integration surfaces
adapted from patterns proven in
[graphify](https://github.com/Graphify-Labs/graphify) (MIT), rebuilt
zero-dependency and deterministic for DocGuard. The detectors were empirically
validated read-only against five real production repos before shipping: zero
false positives; the indirect-impact analysis surfaced genuine, explainable
chains on two of them. Validator count unchanged (27).

### Added
- **VALIDATION.md** — an honest benchmarks-style page documenting the
  empirical method every detector goes through before shipping enabled
  (read-only corpus runs on real production repos, keep/cut/tune, dogfooding)
  and the measured v0.31/v0.32 results, including what DocGuard does NOT
  claim. Linked from the README header.
- **PR doc-conflict analysis — `docguard impact --prs`.** Maps every open
  PR's changed files to the canonical docs they impact (same reference index
  as regular impact; a PR editing a canonical doc directly counts too) and
  reports pairs of PRs impacting the SAME doc — a merge-order risk: whichever
  lands second must re-verify the shared doc. Uses the `gh` CLI (no token
  handling in DocGuard); degrades to a clear message when `gh` is missing or
  the repo isn't on GitHub. Capped at 20 open PRs per scan. The
  graph-community version of this idea ships in graphify's `prs --conflicts`;
  this is the doc-integrity equivalent.
- **MCP Streamable HTTP transport — `docguard mcp --transport http`.** One
  shared process can now serve the DocGuard tools to a whole team: JSON-RPC
  over POST (single + batch), 202 for notification-only bodies, session id
  issued on initialize (stateless server — accepted, never required), GET
  correctly 405s (no SSE stream offered). Zero-dep (`node:http`). Security
  posture: binds `127.0.0.1` by default; binding any non-loopback host
  REFUSES to start without `--api-key`/`DOCGUARD_API_KEY`; when a key is set
  every request must carry it (`Authorization: Bearer` or `X-API-Key`);
  browser cross-site origins are rejected (DNS-rebinding guard); 4 MiB body
  cap. Flags: `--port` (default 8585), `--host`, `--api-key`, `--path`
  (default `/mcp`). The stdio transport is unchanged and remains the default;
  both share one JSON-RPC dispatcher.
- **Agent nudge hook — `docguard hooks --claude`** (graphify's always-on-hook
  distribution pattern, pointed at doc integrity). Registers a `PostToolUse`
  hook in the project's `.claude/settings.json`: after the agent edits a
  canonical/agent doc it is nudged to run `docguard guard --changed-only`;
  after it edits a code file the docs reference, it is nudged toward
  `docguard impact`. Merge-safe (only DocGuard's own entry is added/removed;
  an unparseable settings.json is never touched), idempotent, throttled (one
  nudge per file per 30 min via `.docguard/nudge-state.json`), and the
  `docguard nudge-hook` runtime is silent-on-error by contract — it can never
  break an agent session. Explicit opt-in; `init`/`ensureSkills` never install
  it. Remove with `docguard hooks --claude --remove`.
- **ADR-citation check (REF002, reference-existence)** — the code→doc direction
  of reference existence. A code comment citing a decision record (uppercase
  `ADR-` + number in a comment) is now verified against the ADR documents the
  repo actually defines (single-file `ADR.md` sections, `ADR-*.md` filenames,
  and madr-style `docs/adr/0007-*.md`). Numbers compare as integers
  (`ADR-0011` matches `ADR-11`). Citations only count inside comments — string
  literals and identifiers are ignored — and tests/fixtures are excluded
  (non-product scoping). IETF RFC citations are deliberately out of scope
  (external registry — would false-positive on every `RFC 793` comment). Soft
  (`confidence: low`), capped at 10 findings, suppressible with
  `// docguard:ignore REF002`, disable with
  `referenceExistence.adrCitations: false`.
- **Obsidian wikilink support (Cross-Reference + impact)** — `[[Doc]]`,
  `[[Doc#Heading]]`, and `[[Doc|alias]]` are now validated like inline links
  (broken target → XRF001, broken heading → XRF002), and `impact`'s doc→doc
  blast radius sees wikilink dependents. Precision-gated: wikilinks are only
  validated when the repo demonstrably uses them as FILE links (`.obsidian/`
  exists, or at least one wikilink target resolves) — repos using `[[name]]`
  as a non-file convention are skipped silently. Image embeds `![[x.png]]`
  never count. Wikilink targets resolve sibling-first, then vault-wide by
  basename across the project's doc homes.
- **Indirect impact via the import graph (`docguard impact`)** — a changed file
  with no doc references can still invalidate docs about the modules that
  IMPORT it. `impact` now walks the reverse import graph (reusing the
  Architecture validator's graph builder — one builder, not two) up to 2 hops
  and reports docs describing an importer of a changed file, with the
  explainable chain (`doc describes X, which imports changed Y`). Hub modules
  (>15 imports, e.g. a CLI dispatcher) are suppressed — their docs would flag
  on every dependency change. Docs already directly affected are not repeated.
  JSON adds `indirectDocs`; disable with `--no-indirect`. JS/TS import graphs
  only (the graph builder's scope).
- **Graphify knowledge-graph interop (Traceability)** — teams that commit
  `graphify-out/graph.json` (a tree-sitter knowledge graph) get its doc↔code
  edges counted as linkage evidence before an "unlinked doc" (TRC002) is
  raised. Trust rules: only `EXTRACTED` edges count (never the LLM-derived
  `INFERRED`/`AMBIGUOUS` tiers), at least one linked code file must still
  exist (a stale graph can't vouch), and the graph is evidence-only — it can
  turn a warning into a pass but never produces a finding. Zero-dependency:
  one JSON read; malformed graphs are silently ignored.

### Fixed
- **Cross-Reference link parsing** — query strings are stripped before target
  resolution (`./DOC.md?plain=1#anchor` now resolves to `DOC.md` instead of a
  phantom file), and CommonMark angle-bracket targets with spaces
  (`[t](<my doc.md>)`) are resolved instead of being silently skipped.
- **Semantic-claim extractor honors `.docguardignore`** — a doc the user
  explicitly excluded from validation no longer feeds the "unverified claims"
  pool (guard notice, `verify --semantic`, the ALCOA `Accurate` pillar). On
  DocGuard's own repo an ignored historical audit contributed 28 of 39
  reported claims, burying the actionable ones.

## [0.31.0] - 2026-07-07

Accuracy release — six research-backed detectors that make drift detection
change-aware and language-agnostic, built on one shared diff foundation. Every
new check was empirically tuned read-only against six real production repos
(TypeScript + Python) before shipping; all are deterministic (no LLM at
validation time) and soft (`confidence: low`, never break CI). Validator count
24 → 27.

### Added
- **`docguard impact` — doc→doc blast radius + agent-instruction files** (feat 1).
  Agent-instruction files (AGENTS.md/CLAUDE.md/GEMINI.md) are now indexed, so a
  changed code file they reference is surfaced. New: when a canonical/agent doc
  changes, the docs that reference it — including agent-instruction files — are
  flagged as a "blast radius" (`{ changedDocs, blastRadius }` in JSON). No
  verified competitor propagates doc staleness across the doc graph. Proven on a
  real repo: an ARCHITECTURE.md change flags the AGENTS.md/CLAUDE.md that cite it.
- **Diff-Suspicion validator (DSP001)** (feat 3) — change-driven. A doc that BOTH
  references a code file changed since the ref AND shares domain tokens removed
  in that diff is flagged for review. Deterministic diff-overlap rule
  (arXiv 2010.01625, F1 74.7); path/module refs + domain-token filtering +
  per-doc cap keep it quiet at PR granularity.
- **Reference-Existence validator (REF001)** (feat 2) — two-revision check. A
  compound code identifier backticked in a doc that existed when the doc was last
  updated but has ZERO matches at HEAD is flagged as outdated (arXiv 2212.01479).
  In-memory HEAD identifier set + authoritative git-grep confirmation; zero false
  positives across the corpus.
- **API-Doc-Smells validator (APS001 Bloated / APS002 Lazy)** (feat 4) —
  deterministic length signals on signature-headed doc units (F1 0.90 / 0.95).
- **IR-based traceability soft-matching** (feat 5) — `cli/shared-ir.mjs`
  (zero-dep TF-IDF + cosine). An untraced requirement now surfaces the
  TF-IDF-closest test file ("X may already cover it — add @req there"),
  reducing false "no coverage" for tests that lack the annotation.
- **`docguard verify --since <ref>` — change-aware staging** (feat 6). Attaches
  an activity-labeled (ordered replace/delete/add) structured diff to the staged
  agent-judgment tasks and flags which claims are about just-changed code —
  CARL-CCI showed the structured-diff representation drives judgment accuracy
  (arXiv 2512.19883).
- **`cli/shared-diff.mjs`** — zero-dependency unified-diff parser + identifier-
  aware tokenizer + activity-labeled diff, the shared foundation for feats 1/2/3/6.

### Fixed
- `hooks` crash from a `core.hooksPath` edge and other pre-ship bugs caught by
  dogfooding DocGuard on itself (a `walkFiles`-vs-`git grep` dot-directory
  asymmetry that fabricated reference-existence false positives; a `.map(basename)`
  index-as-suffix crash in verify).
- **Self-counting consistency** — `canonical-sync` and `metrics-consistency` now
  agree on the validator count (both 27); a default-off validator previously made
  them disagree.

### Changed
- New validators default ON except where noted; all are soft warnings.
- README, ARCHITECTURE.md, quickstart, CI-RECIPES, AGENTS.md updated to 27
  validators (historical version-log counts preserved).

## [0.30.1] - 2026-07-06

Patch release: a hooks crash fix that unblocks sandboxed CI/agent environments,
plus two portability/robustness hardenings.

### Fixed
- **`hooks` and `init --with hooks` crashed under `core.hooksPath=/dev/null`**
  (bug-200). `getHooksDir` resolved the literal `/dev/null` that
  `git rev-parse --git-path hooks` returns when hooks are disabled that way, so
  callers wrote `/dev/null/pre-commit` → `ENOTDIR: not a directory`. It now
  guards the pseudo-path and falls back to `.git/hooks`. This unblocks the
  Google Jules sandbox VM (which sets that config) and anyone who disables hooks
  via `core.hooksPath=/dev/null`. Regression test added.

### Changed
- **`score`: dropped the shell `| wc -l` pipe** in the commit-churn estimate
  (`estimateDocTax`) in favor of `execFileSync` + counting in JS — no shell,
  portable to Windows (no `wc`), matching the pattern `freshness.mjs` already
  uses.
- **`.jules-setup.sh` hardened** so Google Jules stops aborting with "Working
  tree is dirty" after setup: `npm install` → `npm ci` (never rewrites
  `package-lock.json`), and `git clean -fd` → `git reset --hard HEAD &&
  git clean -fd` (discards the tracked `.agent/skills` regeneration that
  `--version` triggers; `-fd` respects `.gitignore`, so `node_modules` survives).

## [0.30.0] - 2026-07-04

Competitive-adoption batch (from the spec-kit catalog scan — the best ideas of
45 doc/validation extensions, rebuilt on DocGuard's deterministic engine) plus
the distribution-channel expansion.

### Added
- **Spec-Kit: phantom-completion detection (SPK008/SPK009)** — tasks marked
  `[x]` in `tasks.md` whose named deliverables don't exist and carry no
  implementation evidence (repo file names, code symbols, plan/spec artifacts,
  task-ID annotations, git log) are flagged, capped at 10 per run with an
  elision note. A checked task with no artifact is memory corruption for
  agents. Precision-first: calibrated against this repo's own 57 checked tasks
  (0 false positives) — prose-only and ID-only tasks are never accused. Opt
  out via `specKit.phantomCheck: false`.
- **`verify --instructions` — agent-instruction drift audit** (MemoryLint-
  inspired). Extracts imperative rules from AGENTS.md/CLAUDE.md, flags exact
  duplicates, never-vs-always contradiction pairs, stale file pointers, and
  unknown `docguard` command references deterministically, then stages
  topically-clustered rule pairs (cross-file prioritized, capped 40) as agent
  judgment tasks — the same extraction/judgment split as `verify --semantic`.
  Mirrors generated by `agents --sync` are skipped. Dogfooded: found a real
  stale pointer in DocGuard's own AGENTS.md on first run (fixed).
- **`trace --features` — per-feature spec-adherence report** (retrospective-
  inspired). Every spec-kit feature scored individually: requirement-ID test
  coverage (40%), task completion (25%), checked-task file evidence (20%),
  artifact completeness (15%) — graded A–F, worst-first, one fix hint each;
  unmeasurable signals are neutral (weights renormalize), never punitive.
  `--format json` for CI.
- **Distribution channels** — `.pre-commit-hooks.yaml` (validated with the
  official pre-commit validator; changed-only guard per commit + full guard
  for pre-push), official MCP Registry manifest (`server.json`, 2025-12-11
  schema, ajv-validated; `mcpName` ownership proof added to package.json),
  Smithery config, GitLab CI/CD Catalog component
  (`templates/ci/gitlab-component.yml`, SARIF artifact), Homebrew formula with
  the real npm-tarball sha256 (`packaging/homebrew/`), and a full submission
  playbook (`packaging/submissions.md`). awesome-mcp-servers listing PR
  submitted upstream.

### Changed
- The spec-kit catalog submission description (next release's prefill) now
  leads with the differentiators: MCP server, SARIF output, deterministic
  zero-LLM core, 24 validators with stable finding codes.
- README: `verify --instructions` / `trace --features` / integrate-via
  pre-commit/MCP/GitLab/Homebrew rows; the long-shipped Mermaid ER-diagram
  generation is finally documented.

## [0.29.0] - 2026-07-03

Closes both gaps from LLM field report #6 (a downstream adopter reported guard
**A+ / "Accurate: 100%" while a watched doc stated a wrong count** — the one
false-negative a documentation-integrity tool must not have). Diagnosis held up:
the literal cause was a domain noun missing from a hardcoded vocabulary, and an
ALCOA pillar named "Accurate" that was computed from structure/markers, not facts.
The fix is precision-first (the tool's existing philosophy), not the report's
recall-maximizing "validate every claim in every doc" — which prior field reports
already showed floods false positives.

### Added — AI integration surface
The detection core is the moat; this batch makes the output consumable by
everything that isn't a human reading a terminal (the gap vs. Swimm/Mintlify/
Context7 identified in the platform review).

- **`docguard mcp` — Model Context Protocol server** over stdio (JSON-RPC 2.0,
  zero dependencies, `node:readline`). Five tools: `docguard_guard`,
  `docguard_score`, `docguard_explain`, `docguard_verify_claims`,
  `docguard_diagnose` — DocGuard's read-only core as native agent tools for
  Claude, Cursor, and any MCP client (`claude mcp add docguard -- npx
  docguard-cli mcp`). Config loads per call; a malformed `.docguard.json`
  becomes an `isError` tool result instead of killing the session (loadConfig's
  process.exit is defused by pre-parsing); stdout is the pure transport
  (registered in both the headless gate and READ_ONLY_COMMANDS, so no banner
  and no scaffolding side effects).
- **Action: inline PR annotations + sticky doc-impact comment** — `guard` runs
  now annotate each finding on the PR diff (`annotations` input, default on,
  capped at 50) and maintain a single sticky PR comment (`pr-comment`, default
  on) with the guard verdict, top findings, and the canonical docs impacted by
  the PR's changed files (`diff --since origin/<base>`). Purely additive steps
  gated on `always()` (feedback must appear exactly when guard fails); degrade
  gracefully on fork tokens, shallow clones, and missing permissions; existing
  outputs and exit codes untouched.
- **SARIF 2.1.0 output** — `docguard guard --format sarif` maps the structured
  findings 1:1 onto SARIF (codes → rules with title/help from the registry,
  locations → physicalLocation/region, low-confidence → property bags,
  validator crashes → synthesized `DOCGUARD-<KEY>` results, exit codes
  unchanged). Drops straight into GitHub Code Scanning and enterprise SARIF
  dashboards. `sarif` joins `json` in the machine-format gate, so stdout is the
  pure artifact — no banner.
- **`docguard llms --full`** — generates `llms-full.txt` (the Mintlify-style
  full-content companion to the `llms.txt` index): every canonical + optional
  doc inlined under one fetch, per-doc 400-line cap with truncation notes.
- **`docguard memory --pack`** — writes `.docguard/context-pack.md`, a compact
  (<200 lines) code-truth-stamped session-start context for AI agents: guard
  status, scanner-derived surface counts (modules/endpoints/entities/env
  vars/tests), canonical-doc index with last-reviewed dates, the Rules/Workflow
  sections of AGENTS.md verbatim, and known-drift summary. Everything derived
  from scanners — regenerable, hallucination-free.
- **`docguard agents --sync` / `--check`** — AGENTS.md becomes the CANONICAL
  source for the whole agent-file family (CLAUDE.md, GEMINI settings,
  `.github/copilot-instructions.md`, `.cursor/rules/`, `.clinerules`,
  `.windsurfrules`). Generated variants carry a source-hash marker; `--sync`
  regenerates marked/missing variants (never touches unmarked hand-written
  files without `--force`); `--check` is the CI gate (exit 2 on stale). Kills
  the hand-duplicated-agent-file drift class entirely.
- **Agent Readability score axis** — `docguard score` now measures how well AI
  consumers can read the repo (display-only, like ALCOA+ — the gating grade is
  untouched): agent entry file presence, entry-file token budget, section
  addressability (quotable-alone + unique headings), structured-content
  density, machine-marker presence, llms.txt, and entry-file link integrity.
  Deterministic, zero-LLM. Dogfooded: found real defects in DocGuard's own
  docs (duplicate headings, an unmarked doc) on first run.

### Added
- **Auto-detected documentation homes** — clearly-named doc folders (`docs/`,
  `doc/`, `documentation/`, `guides/`, `guide/`, `handbook/`, `manual/`, `wiki/`,
  plus `docs-canonical/`, `docs-implementation/`, `extensions/`, and Docusaurus
  `website/docs/`) are now claim-scanned and counted as "tracked" **without being
  enrolled** in `requiredFiles.canonical`. A folder literally named `documentation/`
  is unambiguously a doc home DocGuard governs; this stays distinct from the
  arbitrary-subdir walk the downstream-project scoping fix removed (a number buried
  in `security/wolf-archive/` is still never scanned). `config.docs.dirs` EXTENDS
  the set with non-standard homes (it never replaces auto-detection); use
  `.docguardignore` to exclude a conventional dir. The doc-home set is now a single
  source of truth (`resolveDocDirs`) shared by the claim scanner and the coverage
  map, so "tracked" provably means "actually scanned." New optional `docs.dirs` key
  in the schema.
- **Project collections** — `config.collections` maps a documentation noun (e.g.
  `extractors`) to a glob whose matching-file count is the source of truth.
  Metrics-Consistency now flags a documented count that disagrees ("16 extractors"
  in prose vs 19 files on disk) **deterministically, in `guard`, with no LLM** —
  catching the exact class that bit the adopter. A declared collection is the
  opt-in binding, so it does not need the `docguard`-on-the-line subject bind the
  built-in checks/validators counts use; reserved nouns (checks/validators/tests)
  keep their built-in meaning; an unresolved glob (0 matches) is skipped, never
  asserting a false "0". Complements `surfaceSync` (WHICH members drift) with a
  count check (HOW MANY). New optional key in `docguard-config.schema.json`.
- **Coverage line in `guard`** — every run now reports how many Markdown files are
  canonical / tracked / ignored / outside any tier, turning silent non-coverage
  (the "I forgot to enroll this doc" trap) into a visible count. Calm by default:
  the count shows every run; the file list is one `--verbose` away (loud-by-default
  would just train users to ignore it). Also exposed on the `guard --format json`
  contract as `coverage`.
- **Unverified-claims notice in `guard`** — the deterministic semantic-claim
  extractor (previously only reachable via `verify --semantic`) now runs in `guard`
  and reports how many documented counts/limits/enums remain unverified against
  code, so a green run states plainly that structure is sound, *not* that the
  numbers still match. Exposed as `semanticClaims` on the JSON contract.

### Changed
- **ALCOA+ "Accurate" no longer overclaims.** It gains a third, honest state —
  `unverified` (cyan 🔍) — shown when structure passes but documented factual
  claims haven't been checked against code. Previously it read ✅ "100%" purely
  from drift markers + prose quality, which is how an adopter saw "Accurate: 100%"
  over a doc that stated the wrong number. `unverified` counts as not-met for the
  ALCOA compliance percentage (so it stops overclaiming) but renders neutrally, not
  as a failure. **Display-only: the gating CDD maturity grade (`score` / `ci`
  threshold) is unchanged.**
- Extended the semantic claim-extractor vocabulary with the common
  pluggable-architecture nouns (`extractors`, `plugins`, `detectors`, `scanners`,
  `commands`, `rules`, `hooks`, `handlers`, `agents`, `skills`, …). The missing
  `extractors` was the literal root cause of the field report.

### Internal hardening (project-review batch)
- **ONE walker, ONE anchored glob compiler.** Sixteen private recursive
  directory walkers (13 validators + guard coverage + diff + generate) and three
  divergent glob→regex implementations are consolidated into
  `shared-ignore.mjs`: `walkFiles(dir, cb, {ignoreDirs, keepDot, onError})` and
  `compileGlob()` (superset: `**/`, `**`, `*`, `?`, `{a,b}`). Per-validator
  IGNORE_DIRS sets stay local **by design** — they carry intentional variance
  (drift excludes `cli/` because DocGuard's own regexes contain `DRIFT:`;
  docs-sync excludes `__tests__`), and the load-bearing dot-entry exceptions are
  preserved via `keepDot` (security must scan `.env`; traceability keeps
  `.env*`, `.gitignore`, `.github/`). The ignore-side `globToRegex` keeps its
  documented unanchored semantics — different contract, own bug history.
- **Partial-walk counts are now fail-safe.** `countGlobFiles` returns −1 when
  the walk was incomplete (permission-denied subtree), so a collection count
  can never silently under-count and "correct" a right doc number to a wrong
  one. Callers treat ≤0 as "don't assert".
- **Findings migration COMPLETE — all 24 validators.** Every validator now
  emits structured findings with stable, `explain`-able, inline-suppressible
  codes; the legacy hand-built errors/warnings strings are gone from the
  validator layer (`resultFromFindings` derives them from the same array, so
  messages are byte-identical and counts/exit codes are unchanged). The CODES
  registry grew from 8 (SEC only) to **91** across 21 prefixes: STR, CHG, MET,
  FRS (freshness, via a new guard adapter — its array contract is preserved),
  ENV, TSP, DRF, DSY, DDF, DCV, MDS, TRC, TDO, SCH, ARC, CSY, SPK (implemented
  in scanners/speckit.mjs behind the validator shim), XRF, GST, SSY, plus full
  first-time migrations of API (api-surface) and DQ (doc-quality), which turned
  out to be fully legacy rather than partial. `confidence: 'low'` is set only
  where the pre-existing message already hedged (TSP003, API003, API004's
  code-scan variant). Guard's rich rendering (`[CODE]` tags, `→ suggestion`
  lines, low-confidence markers, `docguard feedback` reporting) now covers the
  entire validator surface.
- **Docs truth pass**: SURFACE-AUDIT.md gets a "historical snapshot — findings
  resolved" banner (its v0.18.1 counts were being read as current); STANDARD.md
  §8 no longer embeds a validator table (it had drifted 16 validators behind —
  points at the machine-governed README list instead); README leads with a
  compact "Why DocGuard?" and moves "What's New" below CI/CD; ROADMAP Phase 4.5
  updated through v0.28; CONTRIBUTING gains the **surface rule** (a new
  user-facing command must retire one or justify growth) and the **findings
  rule** (new validators must emit findings); pyproject.toml no longer claims
  "zero dependencies" (now: "no Python dependencies, requires Node 18+").
- **Hygiene**: removed tracked scratch files (`test-draft.js`,
  `test-metrics.js`, `pr_description.md`) and a dead `IGNORE_DIRS` set in
  freshness.mjs.
- **`generate.mjs` split (1530 → 559 lines).** The generate command now has
  three coherent modules: `cli/writers/generate-io.mjs` (backup/safe-write/
  doc-registration/citation helpers, 142 lines) and
  `cli/writers/doc-generators.mjs` (the 7 document builders, 853 lines), with
  command flow + stack detection + project scanning staying in
  `cli/commands/generate.mjs`. Pure code motion — bodies byte-identical,
  verified by the full suite plus `generate`/`generate --plan` smoke runs.
- **CI flake fix (watch spawn tests).** The two `docguard watch` tests polled
  with a fixed 2-second cap — a hair-trigger race against CLI startup that
  intermittently failed on slow runners and passed on re-run. Replaced with a
  15-second `waitFor` deadline; assertions unchanged (a genuinely broken watch
  still fails, just not a slow-booting one).

### Remediation policy (suggest vs. auto-update)
DocGuard detects **divergence**, not which side is right — a doc claim that no
longer matches code can mean the doc is stale OR the code regressed and the doc is
the correct intent (the CDD premise: canonical docs are the spec). So:
- **Auto-fix only the provably-mechanical class** — a number bound to a code
  collection (`collections`), where the true value is known and the code is
  definitionally the source. These emit a `fix` object applied **only** via an
  explicit `docguard fix --write`, with `actualSource` provenance, fail-closed,
  and reversible via git. **Never silent.**
- **Everything semantic/prose is SUGGEST-only** — surfaced as a finding (and via
  `verify --semantic` for agent judgment), never auto-rewritten. DocGuard's
  deterministic core can't author correct prose and must not assume code is always
  the source of truth. Enrichment/rewriting is an agent task the human approves —
  not a validator silently editing docs.

## [0.28.0] - 2026-06-22

Closes the detection-gap items deferred from LLM field report #3 — the checks
regex/AST couldn't make before — plus a latent CI-correctness bug surfaced by
dogfooding.

### Added
- **`docguard verify --semantic`** (field report #5) — extracts the semantic
  claims in the canonical docs (documented numbers, limits, and enums: retention
  days, rate limits, GSI/role counts, status enums) as a structured verification
  task list with each claim's doc:line, section, and nearest cited code path. The
  highest-value bug class (a doc value drifted from code) and the one regex/AST
  can't judge — so DocGuard does the deterministic discovery and the agent does
  the comparison (the `docguard agent` division of labour). Precision-first:
  numbers count only with a recognized unit, enums only as 2+ UPPER_SNAKE values
  in a status/state context; version strings, dates, and code-fenced numbers are
  ignored.
- **`docguard sync --tests`** (field report #10) — reconciles the hand-maintained
  TEST-SPEC Source-to-Test Map from disk: drops ghost-source rows (source file
  deleted), appends newly-covered co-located source↔test pairs, and reports ghost
  test references for the human (never auto-edits a curated status/notes cell).
  Preview by default; `--write` applies.

### Fixed
- **Dynamic `import()` no longer counted as an import cycle** (field report #2) —
  the Architecture validator excludes runtime `await import()` edges from cycle
  detection (a dynamic import is the canonical way to BREAK a load-time cycle).
  Static `import`/`require` edges still count, and dynamic edges still count for
  layer-boundary checks.
- **API-Surface diffs the OpenAPI spec against the registered routes** (field
  report #4) — when a spec is the authoritative surface, the API-REFERENCE doc
  reconciles against the spec, so a spec that declares a phantom endpoint (no
  Express/Fastify route registers it) passed clean. It's now flagged. Conservative:
  only runs when code routes are actually scannable.
- **Freshness markers stamped on `init`** (field report #11) — the SECURITY,
  ENVIRONMENT, TEST-SPEC, and REQUIREMENTS templates gained the standard
  `docguard:last-reviewed` header, and `init` stamps every canonical doc with a
  today-dated marker (belt-and-suspenders for future templates). Freshness is now
  marker-based and consistent from day one — and satisfiable in a pre-commit
  review loop. `explain freshness` now documents the marker > git-mtime precedence.
- **`guard --format json` no longer truncates large reports** — replaced
  `console.log(...) + process.exit()` with `process.exitCode` + a drained write.
  A JSON payload over ~8 KB written to a pipe flushes asynchronously, so the
  immediate `process.exit()` cut it off mid-string — a CI consumer parsing stdout
  got "Unterminated string in JSON" on exactly the big reports that matter.
  (Surfaced by dogfooding this release.)

### Notes
- Tests 813 → 825 (new `tests/field-report-3-deferred.test.mjs`, each fix with a
  non-vacuous control). All field-report-3 items are now addressed.

## [0.27.0] - 2026-06-19

Acting on a third end-to-end LLM field report (a coding agent ran DocGuard on a
Vite+Vitest downstream repo). The headline is architectural: DocGuard is a
tool *for LLMs*, so every run should end with a suggested next action and every
finding it surfaces should be addressable, suppressible, and — when uncertain —
reportable. This release introduces structured **findings** (stable codes +
confidence + a built-in suggestion), wires them through `guard`/`explain`, adds a
local-first **feedback** loop, and fixes the group-A false positives the report
flagged.

### Added
- **Structured findings with stable codes** (`cli/findings.mjs`) — a validator
  can now emit `Finding[]` (code like `SEC001`, `high`/`low` confidence, and a
  machine-readable `suggestion`) via `resultFromFindings(...)`. Fully
  backward-compatible: the legacy `{errors,warnings,passed,total}` shape is
  derived from the same array, so non-migrated validators are unchanged. Security
  is the first fully-migrated validator.
- **Every guard run ends with a suggested next step** — issues render with an
  inline `→ suggestion` (fix command or suppression pragma); a clean run points
  at the next workflow step. `guard --format json` now carries a stable
  `findings` / `reportable` / `nextStep` contract for agents in hooks/CI.
- **`docguard feedback`** — collects the low-confidence findings of a guard run
  (likely false positives, and anything DocGuard flagged uncertainly), writes a
  full local record under `.docguard/feedback/`, and prints a **1-click,
  prefilled, redacted, length-capped** GitHub issue URL (zero typing; no source
  code or secret values; capped well under GitHub's ~8 KB URL limit — the failure
  mode of commit `3b600fd`).
- **`docguard explain <CODE>`** — `explain` now resolves a finding code
  (`docguard explain SEC001`) to its meaning, inline-suppression snippet, and the
  feedback path, alongside the existing validator/warning lookup.
- **Inline secret suppression** — `// docguard:ignore SEC001 — reason` (or
  `// docguard:ignore-secret`, or `docguard:ignore SEC*`) on the flagged line or
  the line above silences a single finding, instead of blinding the whole file
  via `securityIgnore`. (field report #8)
- **Read-only skills nudge** — when an agent has no `/docguard.*` commands
  installed, `guard` *suggests* `docguard init` (it never writes — scaffolding
  stays on `init`).

### Fixed
- **Natural-language values no longer flagged as hardcoded passwords** — a
  `password`-style key whose value reads like prose (a validation message / UI
  copy) is downgraded from a blocking error to a low-confidence, suppressible,
  reportable warning. Still surfaced (no false-green); a genuine single-token
  secret like `"SuperSecretPassword!"` stays a blocking error. (field report #1)
- **`score` recognises modern test-runner config** — Vitest configured inside
  `vite.config.*` (`vitest/config` import or a `test:` block), a `scripts.test`
  that runs a known runner (`vitest`/`jest`/`mocha`/`ava`/…), and runner configs
  in workspace subdirs (`backend/`, `frontend/`, …). A fully-tested Vite+Vitest
  repo is no longer docked 15 points and told to "add a test runner". (field
  report #3)
- **TODO-Tracking scans `docs-canonical/{ROADMAP,CURRENT-STATE,BACKLOG,TODO}.md`**
  — a TODO tracked in the canonical roadmap is no longer reported as untracked.
  (field report #6)
- **Env validator ignores runner/CI/SDK vars** — `VITEST`, `CI`, `GITHUB_*`,
  `RUNNER_*`, `JEST_*`, `AWS_SESSION_TOKEN`, etc. are no longer reported as
  undocumented (they're injected by the runner, not product config). `NODE_ENV`
  is deliberately still treated as app config. (field report #7)
- **Doc-Quality passive-voice has a per-doc override** — parity with
  negation-load: `<!-- docguard:quality passive-voice off — reason -->` (or a
  numeric threshold) silences the warning on legitimately passive sequence/flow
  docs. (field report #9)

### Notes
- Tests 794 → 813 (new `tests/field-report-3.test.mjs`, each fix paired with a
  non-vacuous control).
- The detection-gap items from the report (semantic number/enum drift `verify
  --semantic`, dynamic-import cycle breaks, spec-declares-but-no-route, `sync
  --tests`, freshness precedence) are deliberately deferred — each is its own
  design and would bloat this release.

## [0.26.0] - 2026-06-10

Acting on a second end-to-end LLM field report (a coding agent ran DocGuard on a
stdlib-only Python security CLI). The report verified that the v0.25.0 "all
fixed" claim was real but narrow — it patched the specific repros, not the
general class — so several issues recurred. This round fixes the *class* and
adds regression tests that assert the agent's actual scenario.

### Fixed
- **Read-only commands are strictly side-effect-free** — `guard`/`score`/`diff`/
  `impact`/`diagnose`/`trace`/`explain`/`memory`/`demo` no longer run
  `ensureSkills` (auto-init Spec Kit, spawn `specify`, write `.agent/.specify`).
  A validate command must never mutate the tree. Scaffolding stays on
  `init`/`generate`/`init --with`. (Bug #3)
- **Surface detection ignores test fixtures by default** — a stdlib CLI was
  documented as an Express/Flask/AWS web app because the manifest/route/env
  scanners ingested the tool's own `tests/fixtures/`. Non-product dirs
  (fixtures/tests/examples/testdata/samples) are now excluded from detection by
  default (no `.docguardignore` required), overridable via
  `detection.includeNonProduct`, and never applied to guard's structural checks. (Bug #1)
- **Metrics-Consistency no longer corrupts correct numbers** — it only validates
  a "N checks/validators" claim bound to DocGuard, stamps `actualSource`
  provenance on every fix, and the auto-fix applier is fail-closed: it refuses to
  overwrite a number without provenance and only rewrites DocGuard-bound lines.
  (Previously "10 checks" describing a proof harness would be "fixed" to
  DocGuard's own count.) (Bug #2)
- **Project name comes from the manifest, not the directory** — reads
  `pyproject [project].name` / `package.json` / `Cargo.toml` / `composer.json` /
  `go.mod` before falling back to the dir basename (which is an auto-generated
  slug inside a git worktree). (Bug #4)
- **`generate` respects the active profile's doc set** — a `cli`/`library`
  profile no longer proposes API-REFERENCE/INTEGRATIONS/SCREENS from an
  incidental surface; suppressed docs surface a recoverable note. (Bug #5)
- **Freshness warning states both remedies** (commit *or* a `last-reviewed`
  marker) and is suppressed for docs marked `<!-- docguard:status approved -->`
  in the same session. (Bug #6)
- **Env-var detection counts reads, not mentions** — a single-pass lexer skips
  env tokens inside comments and string literals (e.g. a detection signature
  like `r"os.environ.get('JWT_SECRET')"`) and inside test dirs, so only genuine
  runtime reads are reported. (Bug #7)

### Added
- **Pre-filled code-truth in `generate`** — the `source:"code"` sections now ship
  real extracted content instead of empty templates: an ARCHITECTURE **Component
  Map** (real source modules) and a **TEST-SPEC** doc with a pre-filled test
  inventory (files + per-file case counts). The agent annotates responsibilities
  instead of hand-grepping the structure.
- **`docguard agent`** — a one-shot, dependency-ordered agent task graph
  (`--format json` for the machine artifact). Phases `config → canonical-docs →
  verify`; each task is `code-truth` (ships pre-filled content) or
  `human-judgment` (instruction + grounding, never a committed guess), carries an
  acceptance/verify command, and propagates confidence. Collapses ~10 manual
  round-trips into one. `--profile <name>` previews a profile without running
  `init` first.

## [0.25.1] - 2026-06-09

Patch release fixing a spec-kit extension install/update failure reported in
[#229](https://github.com/raccioly/docguard/issues/229).

### Fixed
- **spec-kit extension installs again** — the `extension.yml` manifest declared
  `aliases` identical to their own command names (`guard`, `fix`, `review`,
  `score`). spec-kit registers the command name and each alias in one namespace,
  so a name-equal alias self-collided and was rejected as a duplicate command,
  breaking `specify extension add/update docguard` on v0.23.0–v0.25.0. Removed
  the four self-referential aliases. (#229)

### Changed
- **Spec Kit catalog publishing goes through the Extension Submission issue
  template** — per maintainer guidance ([github/spec-kit#2707](https://github.com/github/spec-kit/pull/2707))
  and the Extension Publishing Guide. The release pipeline no longer opens a
  direct PR against `catalog.community.json`; it builds a prefilled
  `issues/new` form link (`.github/scripts/speckit-submission.py`) and opens a
  one-click reminder issue in this repo so the submission is made through the
  form (which auto-applies labels and assigns a maintainer). Removed the
  orphaned `patch-catalog.py`.

## [0.25.0] - 2026-06-03

Field-report follow-up from dogfooding v0.24.0 on a real stdlib-only Python CLI
(websec-validator). Fixes the bugs that bit a first run and adds CLI/library
ergonomics. The headline is a silent `.docguardignore` failure: a gitignore-style
`dir/` pattern matched nothing, so "ignored" directories were still scanned.

### Fixed
- **`.docguardignore` honors `dir/` patterns** — a trailing-slash directory
  pattern (`tests/`, `base-research/`) silently matched nothing, so every
  `shouldIgnore`/`buildIgnoreFilter` consumer kept scanning the directory.
  `globToRegex` now normalizes the trailing slash so `dir`, `dir/`, and `dir/**`
  behave identically. Security-relevant: an excluded secret-bearing directory is
  now actually excluded. (B1a)
- **`project-type` framework detection honors ignore** — the manifest walk now
  skips ignored dirs, so a fixture `package.json`/`requirements.txt` under
  `tests/` no longer misclassifies the stack (e.g. a CLI reported as "Express,
  Flask"). (B1b)
- **`generate --write` no longer crashes (ENOENT)** — the `--plan --write` loop
  created only `docs-canonical/`, then crashed writing the first
  `docs-implementation/` doc. It now creates each parent directory and snapshots
  a `.bak`. (B2)
- **`init --fix` works headless** — `--fix` was documented ("auto-create missing
  files from templates") but read nowhere, so it dropped into an interactive
  prompt and failed with no TTY. It now creates missing required docs
  non-interactively. (B3)
- **`generate --plan` has no side effects** — a bare `--plan` preview triggered
  `ensureSkills`, scaffolding `.agent/` and `.specify/` into the tree. `--plan`
  is now treated as a read-only preview. (B4)
- **Generator/validator agreement** — `generate` registers the canonical docs it
  emits in `.docguard.json` `requiredFiles`, so `guard` no longer flags the
  generator's own output as an unlinked doc. (B7)

### Added
- **`pinned` section marker** — add `pinned="reason"` to a
  `<!-- docguard:section … -->` marker to exempt an intentionally hand-maintained
  `source=code` section from Generated-Staleness, and stop `sync --write` from
  reverting it. (B5)
- **Per-command help** — `docguard <command> --help` lists that command's own
  flags and examples (e.g. `generate --plan --write`, `init --skeleton`). (B6)
- **Low-confidence surface flag** — for `cli`/`library`/unknown-kind projects,
  `generate --plan` flags auto-extracted HTTP/SDK/route surface as low-confidence
  (it may be pattern-strings in a scanner/tool's own source, not real usage). It
  is flagged, never suppressed; `--plan --format json` gains `surface.confidence`. (F1)
- **`cli` and `library` profiles** — non-web-centric required-doc sets, so a CLI
  or library isn't forced into HTTP-API/database doc shape. (F3)

## [0.24.0] - 2026-05-31

Hardening pass from a full external review. Theme: make the green check *mean*
something — close the false-green paths, fix the security gaps, and stop the
tool from lying about itself. Relaxes the zero-dependency constraint to add an
exact-pinned `@babel/parser` (optional-load, regex fallback) and a `python3`
AST tier (optional, regex fallback), promoting JavaScript/TypeScript and Python
to full-support languages. Field-tested read-only against real Next.js, Express,
Python, and AWS/AppSync projects.

### Added
- **Express mount-prefix resolution** — DocGuard now follows `app.use('/api/users',
  userRoutes)` across files, so a route declared as `router.get('/:id')` in the
  mounted file is reported at its REAL URL `/api/users/:id`. Previously the
  per-file scan emitted the bare `/:id`, the documented full path never matched,
  and every mounted route double-fired (documented-but-absent AND undocumented).
  Resolution is receiver-aware: a same-file `app.use('/api', router)` prefixes
  only that router's routes, never a sibling `app.get('/health')`. A router
  mounted at several prefixes yields one path per prefix; an unmounted file keeps
  its bare path. Known limits (documented, not silently wrong): transitive
  composition (`app.use('/api', api)` → `api.use('/x', x)`) and dynamic
  (non-string-literal) prefixes are not resolved.
- **AST-based HTTP route extraction for JS/TS** (Express/Fastify/Hono/Koa-style
  `<router>.<method>('/path', …)`). Replaces the regex that only matched
  `app`/`router`/`server` receivers on a single line: the AST path matches ANY
  router identifier (`userRouter.get`, `v1.post`, …), survives multi-line calls,
  and reads template-literal paths — while a `/`-or-`*` path requirement keeps
  non-route `.get()` calls (`map.get('key')`, `headers.get(…)`) out. Regex
  remains the fallback when `@babel/parser` can't parse a file. **Fastify and
  Hono scanners now use this AST path too**, and Fastify additionally
  understands the **declarative object form** `fastify.route({ method, url })`
  (including `method: ['GET','POST']` arrays and the `path:` alias) — which the
  old regex never matched at all.
- **AST-based React Router screen extraction** (feeds `docguard generate`). The
  `<Route path element={…}>` and route-object (`{ path, element }` /
  `{ path, Component }`) forms are now parsed structurally, so a screen wrapped
  in auth guards / layouts / `Suspense` across several lines is identified
  correctly instead of by a 400-char window heuristic that could truncate or
  mis-pick. Regex window remains the fallback on parse failure.
- **Python AST parsing tier** — Python is now a full-support language, parsed by
  the developer's own `python3` (no pip/npm dependency; new
  `cli/scanners/py-ast.mjs`). One subprocess parses every `.py` file and returns
  FastAPI/APIRouter + Flask routes (multi-line decorators, `methods=[…]` arrays)
  and Pydantic/SQLAlchemy models with their full field lists, types, optional
  flags, and relationships — accuracy the line-by-line regex could not promise
  (an undercounted model is what makes a data-model validator falsely pass on a
  stale `DATA-MODEL.md`). Loads OPTIONALLY exactly like the JS tier: if `python3`
  is absent or a file won't parse, the scanners fall back to the regex (beta)
  tier per file. Never load-bearing for the CLI to run.
- **AST-accurate JS/TS parsing tier**, powered by `@babel/parser` — the project's
  first runtime dependency (exact-pinned `7.29.7`). It loads **optionally** with a
  regex fallback, so the CLI never hard-crashes if it's absent. New
  `cli/scanners/js-ast.mjs`. This fixes silent brace-truncation in Zod/Drizzle/
  Mongoose schema extraction, where a nested `{…}` truncated the object body and
  dropped fields — making the data-model validators falsely pass on stale docs.
- **Inline whole-validator N/A marker** — declare a validator intentionally
  non-applicable, visibly and in-repo:
  `<!-- docguard:validator testSpec n/a — POC, no automated tests yet -->`
  (read from canonical docs / `AGENTS.md` / `README.md`). Renders as
  `➖ [N/A] (declared N/A: …)`, not a silent skip or fake pass. Unlike the
  `validators:{k:false}` config switch, the rationale lives next to the
  declaration and travels with the repo. Key matching is case/separator-tolerant
  (`test-spec` works); a mistyped key is reported, not silently ignored. A POC
  with no tests can mark `testSpec` + `traceability` N/A in one place — so this
  also covers the "no-tests project" need without a dedicated profile.

### Fixed
- **Freshness honors a same-day review.** A `<!-- docguard:last-reviewed YYYY-MM-DD -->`
  header was compared from midnight, so a doc reviewed *today* was still flagged
  stale whenever >10 code commits also landed today — undermining the very
  explicit-review signal the validator claims to honor. A header date now means
  "reviewed on this day" and covers that day's commits (only later days count).
- **Metrics-Consistency no longer scans the whole repo for stray numbers**
  (found by field-testing against a real backend): it previously walked the
  *entire* project root recursively, so a "N validators / N checks" mention in
  any markdown anywhere — OpenWolf session archives under `security/wolf-archive/`,
  a vendored toolkit's `README.md` — was reported as the user's documentation
  drift. On one real repo that was **~39 false warnings** the author could not
  act on. It now scans only the docs DocGuard governs: root-level markdown, the
  configured `requiredFiles.canonical` (wherever they live), and the `docs/`,
  `docs-canonical/`, `extensions/` trees. Code/tooling directories are excluded.
- **Docs-Coverage no longer demands documentation for generated tool artifacts**
  (found by field-testing against a real Python project): pytest's `.coverage`
  SQLite data file (and its parallel-mode `.coverage.<host>.<pid>` siblings,
  `.eslintcache`, `.stylelintcache`, `.tsbuildinfo`) are generated, not config a
  human authors, so flagging them as "undocumented config files" was a false
  positive. Also skips `.dockerignore`, `.python-version`, `.tool-versions`,
  `.ruby-version`, `.gitkeep`/`.keep`.
- **API-Surface no longer double-flags every dynamic route** (found by field-
  testing against a real Next.js app): `normalizePath` now collapses Next.js
  `[id]`/`[...slug]`/`[[...slug]]` brackets to the same `{}` placeholder it
  already used for `:id` and `{id}`. Previously a route documented as
  `/api/jobs/[jobId]` never matched the code-scan's `/api/jobs/:jobId`, so it
  fired as BOTH "documented-but-absent" AND "undocumented" — on one real repo,
  16 of 20 API-Surface warnings were this pure noise (now 1, a genuine finding).
- **`guard` headline status now matches its exit code.** The status word was
  computed from raw counts while the exit code used severity-adjusted counts, so a
  `severity: high` validator with only warnings printed "WARN" yet exited 1 (FAIL),
  and a `low` one printed "WARN" yet exited 0.
- **`guard --changed-only` no longer silently drops a `severity: high` validator.**
  The lite set now unions in any validator the team escalated, so the gate can't
  pass on the very drift it was configured to block (e.g. a committed secret).
- **Secret scan inspects every match, not just the first** — a real hardcoded key
  below an `EXAMPLE` placeholder of the same kind is no longer missed.
- **Section parsing can't corrupt human prose** — a malformed/missing close marker
  now abandons the unclosed section instead of swallowing prose and the next
  section into one body that a later regen would overwrite.
- **Freshness: future-dated `last-reviewed` headers are ignored** (a typo'd
  `2099-…` could otherwise mark a stale doc "fresh" forever). Its git plumbing
  no longer shells out to `wc`/`grep` (not portable), and the DRIFT-comment
  detector counts only *added* lines on the current branch, not deletions/context
  across all branches.
- **Metadata-sync: the `@version` check is anchored to the package name** (a bare
  `/@\d+\.\d+\.\d+/` over-matched `node@18.2.0`, `@types/node@1.2.3`, etc.), and
  two-part versions like `1.2` no longer disable the comparison via `NaN`.
- **Next.js route scanner strips route groups** — `app/api/(admin)/users` now
  emits `/api/users`, not `/api/(admin)/users` (matching the frontend scanner),
  and optional catch-all `[[...slug]]` maps to `:slug*` instead of leaking
  brackets. Both previously caused false "undocumented endpoint" drift.
- **Cross-platform path handling** — a shared `relPosix()` helper replaces the
  `projectDir + '/'` strip that broke on Windows and on prefix-colliding sibling
  dirs (which silently disabled `--changed-only` scoping).
- **`hooks` works inside git worktrees** — resolves the hooks dir via
  `git rev-parse --git-path hooks` rather than assuming `.git/hooks` (a file, not a
  dir, in a linked worktree).
- **Honest failure on unparseable input** (the second half of the false-green
  fix): an OpenAPI spec that declares `paths:` but parses to **0 endpoints** is
  now flagged and surfaced as an API-Surface warning (it falls back to code
  scanning) instead of silently reporting "no API surface." And a malformed
  `package.json` no longer throws out of `detectDocTools` — the unguarded
  `JSON.parse` calls (TypeDoc/JSDoc/Swagger detectors) are now fail-soft, so one
  bad manifest can't abort the whole scan into empty "truth" that every
  validator then passes.
- **Scanners honor `.docguardignore` / `config.ignore`** — the route, schema,
  and frontend scanners now filter their results by the project's ignore globs,
  so a fixtures/sample dir with fake routes/schemas/components no longer pollutes
  the API surface or data model (previously only the env-var grep honored
  ignores). Their divergent local `IGNORE_DIRS` sets were also unified onto the
  shared `DEFAULT_IGNORE_DIRS`, so build/VCS dirs are skipped consistently.
- **CI hardening** — CI now runs `npm ci` (required since `@babel/parser` was
  added; the AST-tier tests need it), `node --check`s *every* `cli/**/*.mjs`
  (the lint gate that would have caught the VS Code extension's parse error),
  and smoke-imports the Python wrapper. Previously CI only exercised the JS
  entry point and the npm-pack tarball.
- **Validator false-positive polish** — (a) Traceability no longer treats prose
  like `T300`/`T1000` as spec-kit task IDs: the bare `T\d{3,4}` pattern is now
  anchored to where real task IDs live (a `- [ ] T001` checklist marker, or a
  `@req`/`@task` annotation in tests). (b) Surface-Sync's bold-table-cell scan
  only reads the name cell (first cell, or second after a numeric cell), so a
  bold status column like `| guard | **High** |` no longer pollutes the surface
  set with "High". (c) TODO-Tracking's `TEMP` keyword excludes `TEMPLATE`,
  `TEMPORARY`, `TEMPO`, `TEMPEST` (was only the first two).
- **Python wrapper prefers a pinned local install over `npx @latest`** — its
  `find_local_cli()` returned `None` whenever `npx` existed (i.e. always), so a
  project that pinned `docguard-cli` still got `npx -y docguard-cli@latest` from
  the network. It now resolves `node_modules/docguard-cli/cli/docguard.mjs`
  (walking up from cwd, cross-platform) first — offline-friendly and
  reproducible. Falls back to npx only when there's no local install.
- **Scanners skip oversized + generated files** — a new size-capped
  `readScannable()` (shared) caps reads at 1.5 MB and skips `.min.js`,
  `*.bundle/chunk.js`, `*.generated.*`, and `*.d.ts`. A checked-in bundle or
  generated client used to be read whole and run through every scanner's regex
  set (and now Babel) — a DoS-by-accident. Wired into routes/schemas/frontend
  scanners and the env-var grep.
- **Schema version is single-sourced** — `init`/`setup` now write
  `CURRENT_SCHEMA_VERSION` from `shared.mjs` instead of hardcoded `'0.5'`/`'0.4'`
  literals, so bumping the constant can't leave freshly-created configs reading
  as instantly "needs upgrade." (`config.mjs`'s `'0.2'` is documented as the
  legacy missing-version fallback, intentionally distinct.)
- **Metrics-Consistency ignores DocGuard's own installed command docs** — it no
  longer scans `commands/docguard.*.md` (DocGuard's slash-command docs, which it
  installs into the project) for count claims. A stale "N validators" baked into
  those shipped docs was being reported as the *user's* drift in every project
  that had them (field test: a downstream project, a downstream project). A user's own
  `commands/<name>.md` is unaffected.
- **Dogfooding closure** — Canonical-Sync now scans **AGENTS.md** in addition to
  README for "ships N commands"/"N validators" surface claims (it only checked
  README, which is why DocGuard's own AGENTS.md counts drifted unnoticed), and
  its command-count check inspects *all* matches rather than just the first (so
  a correct claim in one file can't mask a stale one in the other). AGENTS.md's
  own command section was regenerated to match the real `--help` surface and no
  longer hard-codes drift-prone totals.

#### Field-report hardening (two external field tests: a Python uv/pytest project and a Node/AWS POC)
- **`explain`** is now exhaustive (7 missing validator entries backfilled, pinned
  to the live registry by a test), documents Traceability's unlinked-doc check,
  resolves guard's exact casing, and gained per-validator "tune it" guidance.
- **`score`** "Top improvements" is derived from the actual failing sub-check
  (not a static per-category template); detects pytest config in
  `pyproject.toml` / `tox.ini`.
- **Doc-section heading matching is synonym- and arc42-section-number-tolerant**
  (`docHasSection`), so well-structured docs stop scoring *worse* than the blank
  skeleton. (Retires the "emit exact canonical H2" idea as moot.)
- **Trace/Traceability exclude `.md` docs from doc→code matching**, so DocGuard's
  own command docs are no longer mis-read as the project's auth modules.
- **Environment validator recognizes schema-defined env vars** (Zod / envalid /
  convict), not just `process.env.X` reads.
- **`generate --help` (and every command) shows usage** instead of executing.
- **`ensure-skills`** content-equality gate stops per-command skill-rewrite churn;
  config warns on invalid `severity` values.
- **Test-Spec guidance aligned with the 4-column table** `generate` emits.
- **Test-Spec Source-to-Test Map parsing is now column-header-aware** (#9): it
  locates the source/status/test columns by header name and verifies *every*
  test-file column — so the generated table's **Integration Test** column is
  checked too (previously only one column was), and a blank cell no longer
  shifts the column alignment (the old empty-cell filtering did).

### Security
- **GitHub Action (`action.yml`): closed a shell-injection vector.** All inputs —
  including the attacker-controllable PR `head.ref` — now flow through `env:`
  instead of being spliced into `run:`/`github-script` bodies.
- **Removed `doc-quality`'s unpinned `understanding` PATH lookup/exec** (dead,
  unwired code that was a path-hijack surface). The prose validator now has zero
  process-execution capability.

### Removed
- **Deleted the VS Code extension.** It had been shipping non-functional: a
  parse-time `await`-in-non-`async` error, every command registered under the wrong
  `specguard.*` namespace, and a shell-out to a nonexistent `specguard` npm
  package. All references scrubbed.

### Changed
- **Dependency posture: "zero dependencies" → "one pinned, vetted, optional-load
  dependency."** Updated ~14 docs and the constitution's Principle II to reflect
  `@babel/parser`. New dependencies remain governed by exact-pinning and
  supply-chain vetting (>10k downloads/wk, >1 maintainer, >30 days old).
- **`init --profile starter` is now genuinely minimal** (field report #1): it
  skips the heavy Spec Kit framework scaffold (`.specify/` templates/scripts/
  memory, ~30 files) that contradicted its "for side projects" description. It
  still installs the canonical docs and DocGuard's own lightweight agent skills
  and commands. Opt the framework back in with `docguard init --profile starter
  --spec-kit`. Other profiles are unchanged (spec-kit on by default).
- **DocGuard slash-command docs install to `.agent/commands/`, not root
  `commands/`** (field report #2, #11) — consistent with `.agent/skills/`, the
  generic spec-kit path agents already discover, and no longer polluting the
  project namespace or being mis-scanned as source. Existing root `commands/`
  is left untouched (already excluded from scans); new installs use `.agent/`.

## [0.23.0] - 2026-05-29

Validator-hardening minor release, driven by external field feedback and a full
self-audit. Theme: make the validators **fit real projects** and **tell the
truth**, rather than forcing ceremony or over-claiming. Honest fixes only — no
doc-gaming. Self-audit guard warnings went 20 → 0-of-ours (the only remaining
warning is a parallel session's untracked file).

### Added
- **Language-aware guard Traceability** (field Issue 3) — the guard-time
  Traceability validator now understands Python, Go, Rust, Java/Kotlin, Ruby,
  and PHP layouts, not just JS/TS. The multilingual `TEST_PATTERNS` + `TRACE_MAP`
  live in one shared module (`cli/shared-trace-patterns.mjs`) consumed by both
  `docguard trace` and the validator, so they can't drift apart. (The README
  previously claimed this but only the standalone `trace` command delivered it.)
- **Per-doc negation-load override** (field Issue 14) — `<!-- docguard:quality
  negation-load off — reason -->` (or a numeric threshold), plus a project-wide
  `docQuality.negationLoadThreshold` config. Security/operational/audit docs
  legitimately use "never"/"must not"/"cannot"; this stops false flags without
  weakening the check for tutorials.
- **Bugfix/lightweight spec type** — `<!-- docguard:spec-type bugfix -->` makes
  the Spec-Kit validator check a defect spec for Root Cause + Fix instead of the
  full feature template (User Scenarios + FR/SC IDs). Narrower check, not a free
  pass.
- **`docguard explain canonical-sync`** — the count-level companion validator
  was missing from the explainer (field Issue 10).

### Changed
- **`loadConfig` extracted to `cli/config.mjs`** — breaks the demo↔docguard
  import cycle the Architecture validator flagged (byte-for-byte move, no logic
  change). New modules import config from there, not the CLI entry point.
- **Docs-Diff** test-file drift now recognises the documented glob convention
  (`tests/*.test.mjs`) instead of demanding every test file be enumerated.
- **Diff loops pre-compile their regexes** (community PR) — O(N·M) → O(N) on the
  test-file comparison.
- **Test-Spec** "no mappings" note now points to the expected table format and
  `docguard explain` (field Issue 4).
- **Canonical docs refreshed** — ARCHITECTURE (config.mjs, 24 validators, 11
  scanners, shared-trace-patterns), SECURITY (real `execFileSync`+allowlist
  subprocess posture), ROADMAP (Phase 4.5 hardening). Genuine review, not
  date-stamping.

### Related (shipped separately)
- VS Code extension `DocGuard.docguard-vscode` published to the Marketplace
  (v0.4.1), including a command-injection fix in `execSpecguard` (#207).

## [0.22.1] - 2026-05-29

Self-audit + field-feedback patch. Honest fixes only — no doc-gaming. The
remaining guard warnings (Spec-Kit on bugfix specs, negation-load, docs-diff
test files, freshness lag, the demo↔docguard import cycle) are deferred to
v0.23.0 because the *correct* fix is improving the validators, not papering
over the docs. `sync --write` confirmed the freshness warnings are git-age
lag, not real code-truth drift, so they were left honest rather than date-bumped.

### Fixed
- **Stale validator counts in scaffolded files** — `extensions/spec-kit-docguard/skills/docguard-guard/SKILL.md`
  ("19-validator") and `extensions/spec-kit-docguard/commands/guard.md` ("19-validator", "20 total")
  hardcoded counts that drift every release and shipped into user projects. Reworded to be count-free,
  matching the already-fixed `templates/commands/docguard.guard.md`. (Field report, Issue 1.)
- **REQUIREMENTS.md non-functional requirements were unfilled web-service boilerplate**
  ("200ms p95", "99.9% uptime SLA") — nonsensical for a zero-dependency CLI and untraced.
  Rewrote NFR-001/002/003 to DocGuard's real, test-backed NFRs (injection-safe subprocess
  spawns, zero runtime deps, cross-process plan cache) and traced each to its regression test
  via `@req` tags. Clears the 3 Traceability warnings honestly.
- **`specs/002-fix-test-discovery/plan.md`** — added the Spec-Kit-mandated `Summary` and
  `Project Structure` sections (real content).

### Added / Improved
- **`docguard explain canonical-sync`** — the count-level companion validator was missing from
  the explainer table; added it. (Field report, Issue 10.)
- **Test-Spec validator note** now points to the expected table format and `docguard explain` when
  it finds no service-to-test mappings, instead of a dead-end message. (Field report, Issue 4.)

### Docs
- **README "What's New" no longer over-claims language-aware trace mapping for `guard`.** The
  multilingual patterns live in the standalone `docguard trace` command; the guard-time
  Traceability validator is JS/TS-first today, with language parity on the v0.23 roadmap.
  (Field report, Issue 3 — honesty fix pending the full validator port.)

## [0.22.0] - 2026-05-28

### Added — Surface-Sync validator (item-level enumerable drift)

`canonical-sync` already checks NUMERIC count claims in the README (ships
N commands, N validators, mermaid diagram counts). But running the docguard
repo through itself showed `canonical-sync` passing 3/3 while the README's
command table silently omitted `demo` — the count matched, the table was
wrong, the user hit "command not found" anyway. Count-level checks miss
item-level drift.

**Surface-Sync** is the item-level complement. For each configured surface
(commands, validators, slash commands, templates — anything enumerable), it
compares code-truth (from a glob) against the names appearing in table rows
and bullet items in target docs. Warns on items present in code but missing
from the doc, and on items listed in the doc but missing from code.

Key behaviors:

- **N/A by default.** Returns "nothing to validate" unless the project's
  `.docguard.json` declares at least one surface under `surfaceSync.surfaces`.
  Existing docguard projects upgrade safely with zero new noise.
- **Section-scoped scanning.** Each surface can specify a `section` heading;
  the validator restricts scanning to that section so a README containing
  both a Commands table and a Validators table doesn't produce cross-table
  false positives.
- **Format-aware extraction.** Recognises documented entries written as
  `` `name` ``, `**Name**`, `| `name` |`, `| N | **Name** |`, and bullet
  items. Strips leading `docguard ` / `/` prefixes and folds case so README's
  `**API-Surface**` matches file basename `api-surface.mjs`.
- **Code-block immune.** Fenced code blocks are stripped before scanning so
  shell examples don't inflate the documented set.
- **`ignore` list per surface.** Known deprecation aliases, scaffolders
  behind `init --with`, and display-name-vs-filename mismatches can be
  silenced without disabling the surface entirely.

Config shape (in `.docguard.json`):

```json
{
  "surfaceSync": {
    "surfaces": [
      {
        "name": "commands",
        "glob": "cli/commands/*.mjs",
        "extract": "basename-no-ext",
        "ignore": ["setup", "impact"],
        "docs": ["README.md"],
        "section": "Usage"
      }
    ]
  }
}
```

DocGuard's own `.docguard.json` now declares three surfaces (commands,
validators, slash-commands) so the project polices its own README on every
`guard` run. Run `docguard explain surfaceSync` for fix guidance.

### Fixed — eight field-test bugs from v0.20.0

Confirmed running v0.20.0 against two real projects (a Python codebase for
the v0.20.0 cycle and a Next.js 15 App Router codebase). All eight were
reproduced in the source, fixed surgically, and pinned with regression
tests. Specs: `specs/004-v020-env-var-false-negative/`, `specs/005-field-test-bugs/`.

- **API-Surface emits wrong path for Next.js App Router with `src/` layout**
  — `src/app/api/health/route.ts` was reported as `GET /app/api/health`
  instead of `GET /api/health`. Caused the validator to fire two false
  warnings per route (documented-missing + undocumented-in-code) on every
  `src/app/api/` file. `cli/scanners/routes.mjs`.

- **Freshness validator ignored `<!-- docguard:last-reviewed YYYY-MM-DD -->`**
  — header was generated into every template, recommended in the freshness
  fix text itself, checked by `score` for ALCOA+, but never read by
  `validateFreshness`. The reviewer's explicit "I reviewed this" signal
  had zero effect. The header now overrides the git-log fallback.
  `cli/validators/freshness.mjs`.

- **Environment-vars in pipe-table rows (no backticks) were treated as
  undocumented** — projects using `| VAR_NAME | description | required |`
  table syntax were silently flagged for every var. The doc parser only
  matched backtick-quoted names; it now also extracts the first column of
  markdown pipe-table rows. `cli/validators/environment.mjs`.

- **Docs-Diff warning was unactionable** — emitted `"N documented but not
  found in code"` with no filename. Now lists up to 5 paths inline with
  `(+N more)` for the long-tail. `cli/validators/docs-diff.mjs`.

- **Traceability ignored `// @doc` annotations AND missed Next.js App
  Router paths** — templates told users `// @doc API-REFERENCE.md` would
  link a source file to a canonical doc; the scanner never read the
  annotation. Compound: the `API-REFERENCE.md` TRACE_MAP only matched
  `routes/`, `controllers/`, `handlers/`, `openapi/swagger`, and
  `middleware/` — none of which cover `app/api/`. Added an annotation
  scanner (top-of-file, multi-language comment syntax) and an
  `(app|pages)/api/` glob. `cli/validators/traceability.mjs`.

- **`docguard upgrade --apply` silently broke Metrics-Consistency** — when
  a CLI upgrade added or removed validators, the project's hardcoded "N
  validators" counts in markdown went stale and the very next
  `docguard guard` failed Metrics-Consistency. The user did nothing wrong.
  `upgrade --apply` now prints an explicit nudge to run `fix --write`
  using the just-installed binary (the current process holds the OLD CLI's
  validator list, so it cannot apply the fix itself). `cli/commands/upgrade.mjs`.

- **Python env-vars were never scanned at all** — `grepEnvUsage` walked
  `.py` files but the regex list was JS-only (`process.env.*`,
  `import.meta.env.*`). Every documented Python env var read as "in docs,
  not in code". Added patterns for `os.environ["X"]`, `os.environ.get("X")`,
  and `os.getenv("X")`. The `explain` command's claim that Python was
  supported now actually holds. `cli/shared-source.mjs`.

- **`docguard memory` "Accuracy" overlapped `docguard score` "Accuracy"
  with different denominators** — same word, same project, wildly different
  numbers. Renamed the per-claim metric in `memory` to **"Claim match
  rate"** (matched claims / total claims) so it no longer collides with
  the score's weighted accuracy axis across all signals. JSON field name
  unchanged for backward compatibility. `cli/commands/memory.mjs`.

## [0.21.1] - 2026-05-26

**Security patch — closes issue #190.** Command injection vulnerability in
`docguard init` via the `ai` field of `.specify/init-options.json` is fixed.

### Security

- **Issue #190: command injection in `cli/commands/init.mjs` and
  `cli/ensure-skills.mjs`.** The `detectAIAgent()` helper returned the
  `ai` field from `.specify/init-options.json` without validation, and
  that value was then shell-interpolated into an `execSync` invocation:
  ```js
  const aiFlag = `--ai ${detectedAgent}`;
  execSync(`specify init ... ${aiFlag} ...`);
  ```
  A local attacker with file-system write access to a victim's repo
  could plant `{"ai": "claude; touch /tmp/pwned;"}` and trigger
  arbitrary command execution on the victim's next `docguard init`.

  **Severity:** Medium (requires local file-system access; pre-fix
  `detectAIAgent` consumed configs from any project DocGuard ran in).

  **Discovered:** 23 duplicate auto-generated draft PRs from the
  "Sentinel" AI agent flagged this during the v0.19 cleanup sweep.
  The drafts were closed as noise but the underlying finding was
  tracked in #190 — fixed properly here.

  **Fix (two layers, defense in depth):**
  1. `getDetectedAgent()` now allowlist-validates the `ai` field against
     `/^[a-zA-Z0-9_-]{1,32}$/`. Anything else (shell metacharacters,
     non-strings, oversized values) returns `null`.
  2. New `safeSpawnSpecify(args, opts)` helper uses `execFileSync` with
     args passed as an array — no shell interpolation possible. Both
     unsafe call sites (`init.mjs` and `ensure-skills.mjs`) now use
     this helper. Cross-platform (POSIX direct exec / Windows
     `cmd.exe /c specify.cmd`).

### Tests

- 596 → **610** (+14): `tests/security-init-injection.test.mjs` pins
  both defense layers. Tests every shell metacharacter (`;`, backtick,
  `$()`, `|`, `&&`, newline), oversized values, non-string types,
  malformed JSON, missing config files. Asserts the legitimate
  allowlist (claude, cursor-agent, gemini, agy, copilot, windsurf,
  codex, roo, amp, kiro-cli, tabnine, underscore-bearing future names).

### Audit

`grep -rn execSync cli/` was re-run; remaining call sites are all
hardcoded literals (no attacker-influenced interpolation): freshness
git probes, score's git probe, setup/doc-quality `which`-style
detection. Documented in commit message.

## [0.21.0] - 2026-05-26

**Time-to-value.** The funnel-unblocker release. Until v0.21, a dev shopping
for documentation tools had to install DocGuard, run `init`, write some
canonical docs, and only then could they see what the tool actually does.
v0.21 compresses that to **30 seconds, zero install**:

```bash
npx docguard-cli demo
```

Plus: `docguard init` now auto-detects existing projects and switches to
"scan and propose" mode (reverse-engineering canonical docs from your code)
instead of dumping a blank skeleton. The blank-skeleton path is still one
flag away (`--skeleton`).

### Added

- **`docguard demo`** — the marquee feature of this release. Copies a baked-in
  fixture (`templates/demo-fixture/` — a 4-service payments API with
  intentional drift) to a temp directory, git-inits it, runs guard + score
  against it, then prints a **curated narrative**: top-5 findings spanning
  multiple validators, each annotated with the real-world impact ("Your AI
  agent reads the architecture doc and gives wrong answers about how the
  system works"), the CDD maturity score, and a clear three-line CTA showing
  both `npm install -g` and `npx` paths. Temp fixture is cleaned up on exit
  (or kept via `--keep` for inspection). Total time: ~0.5s for the guard
  run; total experience: ~30s from `npx` to the install CTA.
- **`templates/demo-fixture/`** — ships with the package (already in
  `files: ["templates/"]`). 12-file pretend "acme-payments" project with
  drift across 7 validator categories: undocumented 4th service, missing
  API endpoint in reference, env var drift between `.env.example` and
  `ENVIRONMENT.md`, `CHANGELOG` missing `[Unreleased]`, README sections
  per Standard README spec missing, etc.
- **`docguard init --skeleton`** — explicit opt-in to the v0.20 blank-template
  behavior. For greenfield projects where the scan would find nothing.
- **`docguard demo --keep`** — preserves the temp fixture and reports its
  path. Useful for poking around what a real-world DocGuard-managed project
  looks like.

### Changed

- **Smart `docguard init` first-run.** When `init` runs in a directory that
  has existing source code (`cli/`, `src/`, `lib/`, `app/`, or 10+ source
  files at top level) AND no `docs-canonical/`, it automatically dispatches
  to `runGenerate` with `--plan` — the "scan and propose" path. Heuristic
  opts out for: `--skeleton`, `--wizard`, `--skip-prompts` (CI), explicit
  `--profile`, or projects that already have canonical docs (re-init case).
  Result: the 80% of adopters who arrive with an existing codebase get
  immediate value from the very first command, instead of staring at a
  blank skeleton.
- **`--help` updates.** New top section: "First-time? Try the demo (no
  install, no setup): `npx docguard-cli demo`". `demo` listed in Tools.
  `init` description updated to mention the new auto-detect behavior and
  the `--skeleton` opt-out.
- **README.** New CTA block at the top under the H1, above the Table of
  Contents: prominent `npx docguard-cli demo` callout drives the funnel.
  Validator/command counts updated by `canonical-sync` to 14 commands.

### Tests

- 582 → **596 tests** (+14):
  - `tests/demo-command.test.mjs` (6): demo exits 0; output contains banner
    + findings + score + CTA; `--quiet` suppresses banner; temp fixture is
    cleaned up by default; `--keep` preserves it; top-5 findings span 3+
    distinct validators (variety, not noise).
  - `tests/init-smart-detection.test.mjs` (8): empty dir → skeleton; dir
    with `src/` → smart mode; dir with `cli/` → smart mode; `--skeleton`
    forces skeleton even with code present; `--skip-prompts` keeps skeleton
    (CI determinism); pre-existing canonical docs skip smart mode; 10+
    top-level Python files trigger smart mode; <10 + no code dir → skeleton.

### Strategic context

This is item #2 from the v0.19 SURFACE-AUDIT's adoption-friction analysis
("no demo path — devs have to install, init, write docs, run guard just to
see what we do"). v0.20 closed friction #1 (surface sprawl); v0.21 closes
#2 (time-to-value). Next up per the 5-release arc: v0.22 — AI-native fix
loop (`docguard fix --apply` calls Claude/Codex and opens a PR with the
fix end-to-end).

## [0.20.0] - 2026-05-26

**Consolidation.** 21 user-facing commands become 13. The promise from
v0.19's SURFACE-AUDIT delivered in full — without breaking any existing
user. Eight v0.19 commands keep working with deprecation warnings; one
permanent alias (`audit → guard`) stays forever; ten cute aliases nobody
documented are removed.

This is the cleanup release. **No new functionality** — every behavior
that worked in v0.19 still works in v0.20. The win is cognitive surface:
new users see four clear sections in `--help` instead of seven muddled
ones, and the "Daily 5" framing tells them exactly what to learn first.

### Changed — surface shape

- **`docguard init --with <name>`** is the new entry point for the
  six one-shot scaffolders. Names: `agents`, `hooks`, `ci`, `badge`,
  `llms`, `publish`. Comma-separated for chaining
  (`docguard init --with agents,hooks,badge,ci`). The original six
  commands (`docguard agents`, `docguard hooks`, …) still work — they
  emit a yellow stderr deprecation warning and dispatch through
  `init --with` internally.
- **`docguard init --wizard`** replaces `docguard setup`. Same 7-step
  interactive flow; `setup` is now a deprecation alias.
- **`docguard diff --since <ref>`** replaces `docguard impact`. The
  underlying impact analyzer is the same code path. `impact` is now a
  deprecation alias.
- **`docguard --help` reorganized** into four sections: **The Daily 5**
  (init, guard, diff, sync, score), **Tools** (8 situational verbs),
  **`init --with <name>`** (the six scaffolders), and **Deprecation
  aliases** (a footnote with the v1.0 timeline). Down from seven
  alphabetically-organized sections.

### Removed — cute aliases (the ten dropped)

These were in the router but never in `--help`. None of them had
documentation. v0.20 errors with a one-line hint to the canonical
command:

  `onboard` · `gen` · `badges` · `pipeline` · `repair` · `dx` ·
  `pub` · `traceability` · `help-warning` · `update`

Try `docguard onboard` in v0.20 and you'll get:
```
Unknown command: onboard
Hint: this alias was removed in v0.20. Try docguard setup
(deprecated) — try `docguard init --wizard`.
See docs-implementation/MIGRATION-v0.20.md for the full list.
```

### Kept permanently

- **`audit → guard`** — the one alias that stays forever. Older blog
  posts, tutorials, and CI scripts reference it. No deprecation warning,
  no removal planned.

### Added

- **`docs-implementation/MIGRATION-v0.20.md`** — full migration guide.
  Before/after table for every renamed command, the deprecation
  timeline, a grep recipe to detect old usage in your repo, common
  questions, and concrete examples (CI workflow, pre-commit hook,
  fresh-project bootstrap, post-commit "what docs am I responsible
  for?").
- **`canonical-sync` validator (v0.19) now counts user-facing commands**,
  not just files in `cli/commands/`. It parses `cli/docguard.mjs` to
  find names in the Daily 5 + Tools sections, so the README's
  "ships 13 commands" claim stays accurate across renames without
  counting deprecation aliases.
- **`tests/v020-consolidation.test.mjs`** — 24 tests covering: every
  `--with` target dispatches; multi-scaffolder runs in order; unknown
  `--with` targets error; every deprecation alias still works and
  warns; `--quiet` suppresses the warning; all ten dropped aliases
  error with a hint; `audit` is silent.

### Fixed

- **Spec-Kit extension aliases now satisfy the
  `speckit.{extension}.{command}` schema** (issue #1, reported by
  `c05m1x`). `extensions/spec-kit-docguard/extension.yml` previously
  declared aliases as `docguard.guard` / `docguard.fix` /
  `docguard.review` / `docguard.score`, which spec-kit rejects with
  *"Validation Error: Invalid alias 'docguard.guard': must follow
  pattern 'speckit.{extension}.{command}'"*. All four aliases now
  match the canonical names (`speckit.docguard.guard` etc.), letting
  `specify extension add docguard` succeed cleanly. The reporter's
  secondary complaint about `--from` path-resolution is a separate
  upstream spec-kit issue and tracked there.

### Workflow hygiene

- **`workflow_dispatch:` added to `ci.yml` and `supply-chain.yml`** so
  admin-bypass pushes that don't auto-trigger workflows can be
  recovered manually. (Came out of the v0.19.0 publish incident where
  a branch-protection bypass appears to have suppressed the auto-trigger.)

### Tests

- 558 → **582 tests** (+24 from `tests/v020-consolidation.test.mjs`).
- Canonical-Sync re-runs clean (`23 validators · 13 user-facing commands`).

### Deprecation timeline

- **v0.20.x → v0.x**: deprecated commands work with yellow warning.
- **v1.0.0**: deprecated commands removed. At least 2-3 months out.
- **forever**: `audit → guard` stays.

The v0.20 migration guide is preserved through `.docguard-archive.json` and Git
history.

## [0.19.0] - 2026-05-26

**Self-aware.** The headline change: until v0.19, `guard` could not see
when the README lied about DocGuard's own surface. v0.18.1 shipped with
"ships 19 commands" while the codebase had 21, and the architecture
diagram had drifted across five releases without anyone noticing —
because no validator was checking. v0.19 closes that gap.

Triggered by a surface audit (see `docs-canonical/SURFACE-AUDIT.md`) that
found three different command counts in three different places, six
commands that exist in the router but were never surfaced in `--help`,
and 11 undocumented alias variants. This release fixes the *self-policing*
piece. The actual consolidation of the 21-command surface down to ~13
verbs is staged for v0.20 with a migration guide.

### Added

- **A — `canonical-sync` validator.** New 23rd validator that runs on
  every `guard` and asserts: (1) README "ships N commands" matches
  `cli/commands/*.mjs` file count; (2) README "N validators" matches the
  live runtime count; (3) architecture-diagram `Commands (N)` and
  `Validators (N)` mermaid labels match reality. Gated by
  `package.json` name === "docguard-cli" — returns N/A in every other
  project. Counts itself per SURFACE-AUDIT §8.5 (current claim is "23
  validators" = 22 files + 1 inlined Doc Sections, where Canonical-Sync
  is among the 22). Severity high. 9 unit tests, all green.
- **B — Six ghost commands surfaced in `--help`.** `explain`, `impact`,
  `llms`, `memory`, `upgrade` now appear under their natural sections
  (Analysis, Memory, CI/CD, Utilities). The historical `audit → guard`
  alias is documented in a new "Aliases" footnote — kept permanently for
  backwards-compat with older CI scripts.
- **P1 — `tests/npm-pack-smoke.test.mjs`.** Builds the actual tarball
  that would be published to npm, extracts it, and runs the CLI against
  a tiny fixture. Catches the class of bugs where a needed file is
  missing from `package.json`'s `files:` array. Opt-out via
  `NPM_PACK_SMOKE=0` but on by default — v0.15.0 nearly shipped with a
  missing `schemas/` directory until we added it to the files array, and
  this gate would have caught that.

### Changed

- **C — README counts corrected to reality.** "ships 19 commands" → "ships
  21 commands". Architecture diagram `Commands (19)` → `(21)`,
  `Validators (22)` → `(23)`. "any of the 22 validators" → "23 validators"
  in the What's-New section. Validators section now lists 23 with
  Canonical-Sync added between Generated-Staleness and Metrics-Consistency.
  Going forward, `canonical-sync` enforces these stay accurate.
- **D — `Spec-Kit` validator moved to `cli/validators/`.** Was previously
  exported from `cli/scanners/speckit.mjs` — architecturally backwards
  (scanners read state, validators have severity/pass-fail semantics).
  New thin file at `cli/validators/spec-kit.mjs` re-exports the function;
  scanner logic stays where it lives. Now `ls cli/validators/*.mjs \| wc -l`
  matches the validator surface (22 files + 1 for Doc Sections inlined).
- **P2 — Node-based `gh` stub for upgrade-pr e2e.** v0.18.0's shell-script
  stub passed on macOS but failed on Linux CI runners because of PATH
  interaction with the runner's `/usr/bin/gh`. v0.18.1 gated the test
  behind `E2E=1`. v0.19 rewrites the stub in Node (the runtime — present
  on every platform DocGuard supports). Net result: upgrade --pr e2e now
  runs in regular CI on every platform with no opt-in required.

### Documentation

- **`docs-canonical/SURFACE-AUDIT.md`** (new).** Full survey of the 21
  commands, 23 validators, and every count claim in every canonical doc.
  Sections cover: hard data, every drift, overlap matrix between commands,
  proposed target surface for v0.20 (~13 verbs after consolidation),
  migration plan with deprecation aliases, the canonical-sync spec, and
  open questions answered. Maintainer-facing — refresh quarterly or when
  surface changes by more than ±3 commands.

### Notes / Deferred

- The consolidation itself (folding `agents`/`badge`/`ci`/`hooks`/`llms`/
  `publish` into `init --with`; renaming `setup` → `init --wizard`;
  renaming `impact` → `diff --since`; dropping the 11 cute aliases) is
  intentionally **deferred to v0.20.0** with a migration guide. v0.19
  establishes the self-policing first so the v0.20 surface changes can't
  silently break the docs.
- P4 (Generated-Staleness depth optimization) was superseded by v0.18-P2's
  cross-process disk cache, which covers the same scenario at the
  plan-cache layer for all validators.

## [0.18.1] - 2026-05-26

Hotfix: v0.18.0 publish failed because the new `upgrade --pr` end-to-end test (which used a shell-script stub `gh`) was platform-specific — passed on macOS, failed on Linux CI runners due to interaction with the runner's existing `/usr/bin/gh`. Gated the test behind `E2E=1` (same pattern as the stress test) so the regular CI suite stays green. The production `upgrade --pr` code path is still covered by `tests/upgrade-pr.test.mjs`. v0.19 will switch to a Node-based gh stub.

All v0.18.0 features ship intact:
- P1 Generated-Staleness fast-path (30% faster guard)
- P2 cross-process plan cache (.docguard/plan.cache.json)
- P3 `score --diff` per-category drill-down
- P4 upgrade-pr battle-test (now opt-in via E2E=1)

## [0.18.0] - 2026-05-26

Performance + drill-down release. Closes the four v0.18 backlog items:
Generated-Staleness fast-path (**30% faster guard runs**), cross-process
plan cache, `score --diff` drill-down, and an end-to-end battle-test for
`upgrade --apply --pr`. **546 tests** (was 537, +9). 22 validators.

### Performance

- **P1 — Generated-Staleness fast-path.** The validator used to call `buildMemoryPlan` (~400ms) on EVERY guard run, even on projects with no `<!-- docguard:section source=code -->` markers and no `status: draft` docs (i.e. most projects today). New cheap pre-flight: scan canonical docs for either signal first; if neither is present, return N/A in <5ms. **Result on the client repo: total validator time 1431ms → 998ms — a 30% reduction.** Generated-Staleness dropped from "slowest validator at 26-33% of guard time" to "doesn't appear in the slow-list at all".
- **P2 — Cross-process plan cache (`.docguard/plan.cache.json`).** The v0.15-P1 in-process cache only helped within a single process. CI flows that run guard → sync → fix as separate processes each rebuilt the plan. v0.18 adds a disk-backed L2 cache keyed by a tree-state hash (git HEAD + manifest mtimes). Cache invalidates automatically when source files change. Disabled with `config.diskCache: false`; survives corrupt files silently; never the only cache layer — L1 (in-process) still wins for same-run flows. Cuts the typical 3-step CI flow from 3× to 1× build time.

### Added

- **P3 — `docguard score --diff` per-category drill-down.** Symmetric to v0.17's `memory --diff`. The score headline ("Architecture: 80/100") used to require source-spelunking to understand. New `--diff` mode joins the score categories to live guard validator warnings and shows the underlying errors/warnings per weak category. Cap of 5 per category + "N more" pointer. Plus an inline tip: `docguard explain "<warning>"` for full per-warning help.

### Internal

- **P4 — End-to-end battle-test for `upgrade --apply --pr`.** The v0.14-P4 PR flow shipped without ever being exercised end-to-end. New `tests/upgrade-pr-e2e.test.mjs` wires up a local bare-repo remote + a stub `gh` binary on a fresh PATH directory and asserts: branch created, migration applied, commit landed on remote, `gh pr create` invoked with `--title` + `--body`. No real GitHub credentials needed; lives in regular CI from now on.
- **3 new test files**: `tests/plan-disk-cache.test.mjs` (7), `tests/upgrade-pr-e2e.test.mjs` (2). Existing test suites already covered Generated-Staleness and score behavior. **Total: 537 → 546 tests (+9 new).**
- **New helpers** in `cli/scanners/memory-plan.mjs`: `_treeStateHash`, `_readDiskCache`, `_writeDiskCache`, `_DISK_CACHE_PATH`, `_DISK_CACHE_VERSION`.
- **New helpers** in `cli/validators/generated-staleness.mjs`: `_quickScan` (cheap marker pre-flight).
- **New helpers** in `cli/commands/score.mjs`: `_SCORE_TO_VALIDATORS` mapping, `_showScoreDiff`.
- **`buildMemoryPlan` cache strategy**: L1 (per-process Map) → L2 (per-tree disk file) → fresh build. Tree-state hash uses `git rev-parse HEAD` + manifest mtimes (package.json, pyproject.toml, Cargo.toml, etc.) for invalidation.
- **Dry-run on client repo**: env accuracy still 80/82, 672/672 PASS, validator time 1431ms → 998ms.
- No new NPM deps.

### Backlog for v0.19

- **F6** stale score cache (still low repro confidence)
- Deeper Generated-Staleness optimization for projects that DO use markers (the v0.18 fast-path only helps projects without)
- README polish — the README has aged through ~14 releases and could use a refresh
- A pre-release smoke gate that runs against multiple synthetic fixture projects before publishing

## [0.17.1] - 2026-05-26

Patch responding to a client-project feedback round: 1 real bug (B-7) and
a discoverability improvement that helps users on older versions find the
features they're asking for. **537 tests** (was 530, +7). 22 validators.

### Fixed

- **B-7: `diff` and `guard.Environment` disagreed on env-var coverage.** My v0.16-P4 `SYSTEM_ENV_VARS` denylist was over-broad: `NODE_ENV`, `CI`, `GITHUB_TOKEN`, `GITHUB_REF`, `GITHUB_SHA` are legitimately app env vars (apps read `process.env.NODE_ENV` for production/dev branching, `process.env.CI` to detect CI runs, etc.). The denylist stripped them from the doc side of `diff` only, so a project that documented `NODE_ENV` in BOTH `ENVIRONMENT.md` AND `.env.example` would correctly pass the `Environment` validator but `diff` would falsely flag it as "in code but not documented". Trimmed the denylist to truly-system-only vars (PATH, HOME, SHELL, TERM, etc. — the names no sane app would treat as runtime config). Reported by the client project running v0.16.0; their env-var accuracy went 79/82 → 80/82 with the bogus `NODE_ENV` flag gone. New `tests/b7-node-env-symmetry.test.mjs` locks in the symmetry.

### Added

- **What's-new highlights on the guard footer.** When `.docguard.json` carries a `docguardVersion` pin and the running CLI is newer, the guard footer now prints a short "New since v<pin>" list of headline features from intermediate releases. Top 5 inline, "N more in CHANGELOG.md" pointer when there's more. Closes the recurring pattern of users asking for features that shipped one or two releases ago — `sync --since`, `docguard impact`, `docguard explain`, `memory --diff`, `--quiet`, and Cross-Reference anchor hints all appear in the table.

### Note to readers asking about S-1, S-11, S-12

These three features are **already shipped** as of the listed releases. The v0.17.1 what's-new nudge surfaces them inline for any project still pinned to v0.12 or earlier. Quick recap:

- **S-1: `docguard sync --since <ref>`** — shipped in **v0.13.0** as L-1. Refreshes only canonical doc sections touched by code changes in the diff range. Run `docguard sync --write --since main` on a feature branch to skip unrelated doc churn.
- **S-11: `docguard impact --since <ref>`** — shipped in **v0.13.1**. Post-commit "changed files → affected canonical doc sections" map. Run `docguard impact --since HEAD~1` after a commit; JSON mode for CI bots.
- **S-12: Anchor "did you mean...?" hints** — shipped in **v0.13.1** + extended in **v0.14.1** so high-confidence matches (edit distance ≤ 2, single close candidate) are now `[auto-fixable]` via `docguard fix --write`.

Upgrade with `docguard upgrade --apply` or `npm i -g docguard-cli@latest` to pick them up.

### Internal

- **2 new test files**: `tests/b7-node-env-symmetry.test.mjs` (4 — diff/validator symmetry), `tests/whats-new.test.mjs` (3 — highlights surface). **Total: 530 → 537 tests (+7 new).**
- **`SYSTEM_ENV_VARS`** trimmed in both `cli/commands/diff.mjs` and `cli/validators/environment.mjs` (single source of truth would be better; deferred).
- **New highlight table** `_RELEASE_HIGHLIGHTS` in `cli/commands/guard.mjs` — add an entry per release going forward.
- **Dry-run on the client project**: env accuracy 80/82, the 2 remaining mismatches are genuine doc-only drift (not bugs in our tool). Full guard still 672/672 PASS.
- No new NPM deps.

## [0.17.0] - 2026-05-26

Feature release picking up the 4 deferred items from v0.16 — **reproducibility
(version pin), accuracy drill-down (memory --diff), self-scaffolding drift fix,
and naming flexibility (kebab + camel both accepted)**. **530 tests** (was 519,
+11). 22 validators.

### Added

- **P1: Version pin in `.docguard.json` (F8).** CDD reproducibility. Add `docguardVersion: "0.17.0"` to your config and `docguard guard` will nudge if the running CLI differs (newer or older). New `docguard guard --pin` action records the running CLI version after a passing run — opt-in, never automatic, refuses on FAIL status so you don't pin a broken state. Closes the "same project, different score across versions" surprise reported by a Python user.
- **P2: `docguard memory --diff` (F10).** The memory-accuracy headline (e.g. "Accuracy: 83%") no longer requires source-spelunking to explain. New `docguard memory` shows per-domain accuracy (Endpoints / Entities / Env vars / Tech stack); add `--diff` for the drill-down listing *which* claims don't match code in each domain. JSON mode for tooling. Reuses the existing diff helpers — no new scanning logic.
- **P3: Drift-proofed validator-count language in templates (F7).** Templates in `commands/`, `extensions/spec-kit-docguard/commands/`, `extensions/spec-kit-docguard/skills/`, and CI workflow examples no longer bake in "N validators" — replaced with "all validators" or "the full validator suite". User's own docs that legitimately quote a count are still validated by Metrics-Consistency; only DocGuard's own scaffolding (which would drift on every new validator) is detached from the number.
- **P4: Validator naming consistency (additive, N1).** `.docguard.json` now accepts both kebab-case (`"test-spec": false`) and camelCase (`testSpec: false`) for both `validators` and `severity` maps. Normalized to camelCase internally before merge. Pre-existing configs keep working unchanged; new configs can use whichever style matches their team's convention. No breaking change.

### Internal

- **2 new test files**: `tests/version-pin.test.mjs` (6 — nudge behavior + `--pin` action), `tests/validator-naming.test.mjs` (5 — both casings accepted). **Total: 519 → 530 tests (+11 new).**
- **New module**: `cli/commands/memory.mjs` (~140 lines).
- **Exported from `cli/commands/diff.mjs`**: `diffRoutes`, `diffEntities`, `diffEnvVars`, `diffTechStack` so `memory.mjs` can reuse them without duplicating logic.
- **New helpers in `cli/docguard.mjs`**: `normalizeConfig()`, `_kebabToCamel()`, `_KNOWN_VALIDATORS`.
- **New helpers in `cli/commands/guard.mjs`**: `_parseSemver`, `_semverCompare`, `_checkVersionPin`, `_updateVersionPin`.
- **Templates scrubbed** of numeric validator counts (6 files).
- Dry-run on a real client project: 99% memory accuracy, 3 specific env-var mismatches surfaced by `memory --diff`.
- No new NPM deps.

### Out of scope (deferred to v0.18)

- **F6** stale score cache — still low repro confidence; deferred until we get a reliable reproducer.
- **Bigger items**: deeper Generated-Staleness optimization (still ~26% of guard time on large repos), `upgrade --pr` battle-test against a real GitHub remote, cross-process plan cache.

## [0.16.0] - 2026-05-26

Feature release driven entirely by feedback from a real Python project running
DocGuard for the first time. **8 user-reported items shipped, 519 tests** (was
497, +22). 22 validators. The Python user's top two asks (language-aware
TRACE_MAP, hook-overwrite protection) are both in.

### Fixed

- **P1 — JSON+ANSI bleed in `score`/`trace`/`diff` `--format json`.** Critical CI bug. The v0.12 headless-mode fix only covered `guard` and (later) `diagnose`; three other commands leaked colored banners before the JSON body, breaking `jq` / `python -c "json.loads(...)"` pipelines. All five JSON-emitting commands now produce clean parseable output.
- **P4 — `docguard diff` false positive on system env vars.** Backticked mentions of `PATH`, `HOME`, `USER`, `SHELL`, etc. inside ENVIRONMENT.md prose ("the venv `PATH`") were flagged as documented-but-not-implemented user env vars. Added a `SYSTEM_ENV_VARS` denylist to both `diff` and the `Environment` validator. The 30-name list covers OS/shell/CI vars; user-app names (`DATABASE_URL`, `API_KEY`, etc.) still count as documented.

### Added

- **P2 — Language-aware `TRACE_MAP`** (top user ask). The original JS/TS-only patterns false-negatived on Python (`test_*.py`), Rust (`tests/*.rs`), Go (`*_test.go`), Java (`*Test.java`), Ruby (`*_spec.rb`), and PHP test layouts. Every `TRACE_MAP` entry — Test files, Entry points, Config files, Schemas, Env files — now matches the equivalent patterns across ecosystems. New `tests/trace-multilang.test.mjs` (16 tests) locks the cross-language matching in.
- **P3 — Hook overwrite protection** (2nd user ask). `docguard hooks --type pre-commit` previously clobbered user customizations on re-install. Now wraps DocGuard's content in `# BEGIN DOCGUARD MANAGED — do not edit between these markers` / `# END DOCGUARD MANAGED` markers and **splices only the managed block** on re-install, preserving everything around it. Legacy pre-v0.16 hooks (no markers) prompt the user to re-run with `--force` to upgrade. Third-party pre-existing hooks refuse to clobber without `--force`.
- **P5 — `--quiet` / `-q` flag.** Suppresses the banner + ensureSkills decorative line. Useful inside git hooks and CI loops where the 5-line banner becomes 30 lines of noise. Doesn't affect validator output itself.
- **P6 — `docguard explain <warning>` command** (user wishlist). Paste any warning text and get back: which validator emitted it, what triggered it, how to fix, a passing example, and the standard it references. Cuts source-spelunking time from 5-10 minutes to seconds. Covers all 16 validators. Also accepts a validator key directly (`docguard explain freshness`). JSON mode for tooling.
- **P7 — N/A markers for required doc sections.** A project that legitimately has no auth (CLI, library, internal tool) can now declare it via `<!-- docguard:section authentication n/a — CLI tool, no user accounts -->` instead of writing "Absent by design" boilerplate. The marker requires a reason (non-empty after the dash) so it can't be a silent opt-out. Doc-Sections counts the marked section as passed.
- **P8 — `--no-spec-kit` flag for `init`.** Default-on stays for discoverability, but minimalist library projects can now skip the `.specify/`, `.agent/`, `commands/` scaffolding entirely with `docguard init --no-spec-kit`.

### Internal

- **3 new test files**: `tests/trace-multilang.test.mjs` (16), `tests/section-na-markers.test.mjs` (5), plus expanded `tests/hooks.test.mjs` (+2 for managed-block). **Total: 497 → 519 tests (+22 new).**
- New top-level command: `cli/commands/explain.mjs` with a 16-validator explainer table.
- New helpers in `cli/commands/hooks.mjs`: `wrapManaged()`, `spliceManagedBlock()`, `BEGIN_MARKER`, `END_MARKER`.
- New `SYSTEM_ENV_VARS` constant exported from `cli/commands/diff.mjs` (mirrored in `cli/validators/environment.mjs`).
- Headless-mode flag check (`flags.quiet`) added to the main dispatcher.
- No new NPM deps.

### Out of scope (deferred to v0.17)

User feedback items NOT addressed in this release:

- **F6 — Score "Top improvements" cache** (low repro confidence — user cleared on the next run, may have been observer effect).
- **F7 — Validator count drift in tool's own scaffolding** (philosophical: counts ARE accurate per-run; the issue is that DocGuard's OWN docs mention the count and naturally drift as validators are added. Could compute at runtime; defer for now.)
- **F8 — Version pin in `.docguard.json`** (CDD reproducibility — record the DocGuard version that last passed). Medium effort, real value.
- **F10 — Memory accuracy drill-down** (`docguard memory --diff` to show which claims don't match code). Bigger feature.
- **N1 — Validator naming consistency** (`testSpec` JSON key / `test-spec` CLI flag / `Test-Spec` display). Breaking change; needs migration story.
- **N3 — `--tax` fold** (philosophical: `--tax` does add information, just not enough to feel different).

## [0.15.3] - 2026-05-26

Repo hygiene release — scrubbed a client-specific project name from public artifacts.
No code-behavior changes.

### Changed

- **Removed client-specific project references from public-facing artifacts**: CHANGELOG.md (29 mentions), `specs/003-v011-false-positives/*`, and source docstrings in `cli/scanners/memory-plan.mjs`, `cli/commands/upgrade.mjs`, `cli/validators/freshness.mjs`. Replaced with neutral phrasing ("an enterprise client project", "the client's stack"). The fact that v0.11.2 → v0.15 releases were driven by real-world testing on a real-world project is unchanged — the *receipts* just no longer name the specific project.
- Test files retain references for internal traceability — `// REASON:` comments and `@req` markers stay as-is. Tests are not shipped in the npm tarball, only visible in the GitHub repo source.

### Why this matters

DocGuard is a public OSS tool on npm + PyPI. Embedding a specific consulting client's project name in 29 CHANGELOG entries conflated "what the tool does" with "who the tool was tested against". This release decouples them: anyone reading the release history sees the technical decisions and the real-world validation that informed them, without coupling that narrative to a specific named project.

### Internal

- 497 tests still pass (no test logic changed).
- 22 validators unchanged.
- Self-guard unchanged.
- No new NPM deps.

## [0.15.2] - 2026-05-26

Patch release responding to a `/docguard.diagnose` self-audit run on canonical-spec-kit.
Fixes one real bug (case-sensitive applier) and 9 traceability/freshness/dedup warnings
through targeted doc + test edits. **497 tests** (unchanged). 22 validators.

### Fixed

- **`applyReplaceCount` was case-sensitive — couldn't fix capitalized labels.** Metrics-Consistency's detection regex uses `/gi` (case-insensitive), but the corresponding applier in `cli/writers/mechanical.mjs` was built with `/g` only. Result: a doc that said "21 Validators" (capitalized) showed a warning the user could see but `fix --write` would never resolve. Now the applier mirrors the validator's flags. Found by the diagnose run itself — the new ping-pong suppression suggested it as a candidate, `--force-redo` confirmed the issue. Closed-loop discovery.

### Improved

- **5 freshness counters reset** — DATA-MODEL, SECURITY, TEST-SPEC, ENVIRONMENT, ROADMAP all updated with current `<!-- docguard:last-reviewed -->` dates reflecting the v0.12-v0.15 review cycle.
- **5 traceability gaps closed** — added `@req FR-012/FR-013/FR-014/SC-006/SC-008` markers to existing tests (`tests/architecture.test.mjs`, `tests/docguardignore.test.mjs`, `tests/todo-tracking.test.mjs`, `tests/patch-0.11.2.test.mjs`) that already exercised those requirements but weren't tagged.
- **DRIFT-LOG updated** with 3 new entries covering v0.15's drift-marker usage (test fixtures, the v0.15.1 defensive `includeTestFiles` flag, and the v0.12-v0.15 release-note prose). All marked Info / by design.
- **TODO-Tracking false-positive eliminated** — the validator's own test file no longer trips itself by containing literal `test.skip(...)` in the outer scope. Fixed via string-concat token hiding, same pattern as the v0.15.1 DRIFT fixture fix.

### Internal

- Self-guard: **218/227 → 224/231** (more checks pass, fewer warnings). 10 → 4 actionable warnings remaining (down from 17 at start of diagnose).
- Remaining warnings are pre-existing: Docs-Diff test-file count (62), Doc-Quality CI-RECIPES negation density (legitimate prose), Spec-Kit plan-template sections in `specs/002-fix-test-discovery/` (historical artifact).
- No new NPM deps. No code-behavior changes outside the applier fix.

## [0.15.1] - 2026-05-26

Feature + performance release. **497 tests** (was 492, +5). 22 validators.
Headline: full `--changed-only` set now covers **5 validators in ~100ms** on
both an enterprise client project AND a synthetic 1000-file repo. New `.docguard.json`
JSON Schema for IDE autocomplete.

> **Note**: v0.15.0 was committed but never published — the CI self-guard
> failed because the new `tests/scoping-extended.test.mjs` had literal
> `// DRIFT:` strings inside JS fixture data that Drift-Comments treated as
> real drift comments. v0.15.1 includes a two-part fix: the test uses string
> concatenation so the literal marker isn't in source, AND Drift-Comments
> now skips test files by default (matching TODO-Tracking's pattern; opt in
> via `config.drift.includeTestFiles`). Everything else in this release was
> ready in v0.15.0 — see the v0.15.0-planned features below.

### Fixed (v0.15.1 hotfix)

- **Drift-Comments false-positives from test fixtures.** Test files commonly carry literal `// DRIFT:` strings inside JS string fixtures (`'// DRIFT: example\n'`). Reading the test as source treated those as real drift comments. Drift-Comments now skips test files by default — same defensive posture TODO-Tracking adopted in v0.11.2 for the same reason. New `config.drift.includeTestFiles` opt-in for projects that genuinely use DRIFT markers in test code.

### Added

- **P3: Drift-Comments + TODO-Tracking honor `config.changedFiles`.** Extending the v0.13 N-1 + v0.14-P2 lite-mode scoping. Now 5 of 22 validators scope to changed files in `--changed-only` mode (was 3). `CHANGED_ONLY_VALIDATORS` updated to include `drift` and `todoTracking`. **Result on the client: `--changed-only --since HEAD~3` runs 5 validators in 116ms** (was 78ms with 3 validators in v0.14 — adding two more validators cost only ~40ms because each is scoped). **Result on synthetic 1000-file repo: 91ms** (verified via new stress test).
- **P4: JSON Schema for `.docguard.json`.** New `schemas/docguard-config.schema.json` shipped in the npm package. `docguard init` now writes `$schema` reference into newly-created configs so VS Code / IntelliJ / any JSON-Schema-aware editor gets autocomplete + inline validation for every config field. Includes types, descriptions, enums (severity = high/medium/low; profile = starter/standard/enterprise; projectType = cli/library/webapp/api/unknown), and field-level help text. Zero runtime impact — DocGuard ignores the `$schema` field itself.
- **Q: Stress-test fixture.** New `tests/stress-test.test.mjs` builds a synthetic 1000-file monorepo (500 services + 500 routes + 1000 doc references) and asserts:
  - `--changed-only` finishes in **< 500ms** (actual: ~91ms).
  - Full guard finishes in **< 5s** (actual: ~755ms).
  Opt-in via `STRESS=1` to keep `npm test` fast. Catches regressions where any scoping path accidentally devolves to a full tree walk.

### Performance

- **P1: `buildMemoryPlan` cache.** Memoizes the memory plan per (projectDir + scanner-relevant config) within a single process. Helps cross-command flows where `guard` then `sync` would otherwise rebuild the plan twice. New `clearMemoryPlanCache()` export for tests. Single-`guard` runs see no change (only one caller per process).
- **P2: `walkDir` cache in `cli/scanners/schemas.mjs`.** `walkDir` was called 8× inside `scanSchemasDeep` for different entity types (Pydantic, Mongoose, Prisma, SQLAlchemy, Sequelize, GORM, Sqlx, Hibernate). Now caches the file list per directory; subsequent callers iterate an array instead of re-traversing. Net gain on the client's mixed Python+TS stack is modest (~3% of total validator time) but real, and helps on stacks where multiple scanners hit the same root dir.
- **Combined P1+P2+P3 result on the client**: full guard 1456ms → 1431ms (~2%). `--changed-only` covers 5/22 validators in 116ms (vs 1456ms full = **12.6× faster**).

### Internal

- **2 new test files**: `tests/scoping-extended.test.mjs` (4 tests covering P3) and `tests/stress-test.test.mjs` (2 stress tests + 1 always-passes smoke). **Total: 492 → 497 tests (+5 — stress tests opt-in via STRESS=1).**
- New helpers: `clearMemoryPlanCache()`, `clearWalkDirCache()`, `_scanTodoFile()`.
- `schemas/docguard-config.schema.json` is the first non-code file under `schemas/` — added to `package.json#files` so it ships in the npm tarball.
- `.docguard.json` now self-documents via `$schema` reference when created by `init`.
- Dry-run on the client: **672/672 PASS in 1.43s**.
- No new NPM deps.

### Out of scope (deferred to v0.16)

- **Deeper Generated-Staleness optimization** — still the slowest validator at 26% of guard time on the client. The cache helps cross-command flows but not single-guard runs. Next attack vector: stream `buildMemoryPlan` so it yields partial results as scanners complete, letting the validator early-exit on the first non-stale section.
- **`upgrade --apply --pr` battle-test** on a real GitHub repo. Logic shipped in v0.14; end-to-end PR creation hasn't been tested against a live remote with branch protections.
- **Cross-process memoization** — if guard / sync / fix runs in CI sequentially, they each rebuild the plan. A serialized cache under `.docguard/plan.cache.json` (keyed by a tree-state hash) would share across processes.
- **Tree-state hashing for plan cache invalidation** — currently the in-process cache assumes the tree doesn't change mid-run. A proper hash would let long-running `watch` mode keep a stable cache that only invalidates on actual file changes.

## [0.14.1] - 2026-05-26

Patch + small feature release responding to the an enterprise client project v0.12 feedback.
**492 tests** (was 481, +11). 22 validators.

### Fixed

- **N-1: Metrics-Consistency double-counted warnings.** When a doc mentioned the stale validator/check count multiple times (e.g. once in a heading, once in a body table), the validator emitted one warning per regex match — producing "4 warnings for 2 files" on an enterprise client project. Now dedupes by `(file, label, found-value)` so a single file contributes ONE warning per distinct drift value. The `replace-count` mechanical fix already uses replace-all semantics, so one fix per (file, label) is sufficient. **Reported by an enterprise client project.**

### Added

- **S-12+: High-confidence anchor matches now auto-fix via `fix --write`.** v0.13.1 added "did you mean #X?" hints when Cross-Reference flagged a broken anchor. v0.14.1 takes the next step: when the suggested anchor is **unambiguous** (edit distance ≤ 2 AND no other candidates within the same distance), the warning is tagged `[auto-fixable]` and the validator emits a `replace-anchor` mechanical fix. New `replace-anchor` applier in `cli/writers/mechanical.mjs` rewrites only the anchor inside markdown link form `](#X)`, leaves plain-text occurrences and link text alone, is idempotent. **Three of five the client broken-anchor cases in v0.12.0 were "heading renamed, link not updated" — those are now `fix --write`-resolvable.**

### Note to the client — the "still open" suggestions are all already shipped

The S-1, S-11, S-12 items in the v0.12 feedback letter all shipped earlier. The user just needs to upgrade:

- **S-1** (`sync --since <ref>` surgical refresh) → shipped in **v0.13.0** as L-1. Run `docguard sync --write --since main` to refresh only sections touched by code in the diff.
- **S-11** (changed-file → affected-doc map) → shipped in **v0.13.1** as the `docguard impact` command. Run `docguard impact --since HEAD~1` after a commit; JSON mode for CI bots.
- **S-12** (anchor "did you mean..." hints) → shipped in **v0.13.1**. Extended in this release (v0.14.1) so high-confidence matches are auto-fixable.

Run `docguard upgrade --apply` (or `npm i -g docguard-cli@latest`) to pick all of these up.

### Internal

- **2 new test files**: `tests/metrics-dedup.test.mjs` (4) and `tests/anchor-autofix.test.mjs` (7). **Total: 481 → 492 tests (+11).**
- **New mechanical fix type**: `replace-anchor`. The APPLIERS registry now lists 6 types.
- **New helper** in `cli/validators/cross-reference.mjs`: `isUnambiguousSuggestion()` — gates the auto-fix on edit distance ≤ 2 AND single close candidate.
- No new NPM deps.

### Out of scope (deferred to v0.15)

Same backlog as v0.14:
- Generated-Staleness perf optimization (33% of validator time).
- Shared tree walk.
- Cross-validator `config.changedFiles` opt-in.
- `upgrade --pr` battle-test.

## [0.14.0] - 2026-05-26

Feature release closing the v0.13 backlog (4 features) + 2 quality investments
(multi-fixture harness, `--timings` profiler). **481 tests** (was 448, +33).
22 validators. Headline wins: pre-commit lite went from 2s → **78ms** on
an enterprise client project, and Generated-Doc Staleness now CLOSES THE LOOP by emitting
structured fixes that `fix --write` consumes.

### Added

- **P1: Fix-history ping-pong suppression** (completes M-2). `fix --write` now skips fixes that have been applied >= N times before (default 2) — catches the "user keeps reverting, bot keeps re-applying" loop. Override with the new `--force-redo` flag. `applyCount` and `firstAppliedAt` added to each `.docguard/fixed.json` entry for an accurate audit trail.
- **P2: Environment + API-Surface honor `config.changedFiles`** (extends N-1). When `--changed-only` is set:
  - `grepEnvUsage` scans only the listed files instead of the whole source tree.
  - `validateApiSurface` returns N/A when no route/spec/controller files are in the changed set.
  - **Result on an enterprise client project: `--changed-only --since HEAD~3` runs in 78ms — a 25× speedup from v0.13.**
- **P3: Generated-Doc Staleness emits structured fixes**. M-1 (v0.13) only warned; now it ALSO produces a `fixes[]` array with new `regenerate-section` fix type that `fix --write` consumes mechanically. **Closes the loop: detect drift → fix without AI.** The applier rewrites only the named section's body, leaves surrounding prose alone, and is idempotent.
- **P4: `docguard upgrade --apply --pr`** for team-wide schema rollouts. Creates a branch, applies the migration, commits as "chore(docguard): migrate schema X → Y", pushes, opens a PR via `gh` CLI. Pre-flight checks `gh` is installed; clear error if not. Useful when `.docguard.json` is branch-protected.
- **Q1: Multi-fixture test harness** — `tests/fixture-projects.test.mjs`. Runs full guard against 5 real-world project shapes (Next.js webapp, Vite frontend, Express backend, Python CLI, Rust lib). Cross-cutting "no validator throws a developer error" assertion across every fixture. The harness that would have caught B-5 (v0.13.0 Freshness crash) before release.
- **Q2: `docguard guard --timings`** — per-validator wall-time profile, sorted slowest-first, with `data.validators[].durationMs` in JSON output. Honest delivery on the "perf pass" item: instead of speculative refactoring, ship the measurement tool. Real finding on the client: Generated-Staleness is **33% of total validator time** (~400ms) — targeted v0.15 optimization candidate.

### Changed

- **`docguard fix --write` records `applyCount`** in `.docguard/fixed.json`. Re-applying the same fix bumps the counter; suppression engages at count >= 2.
- **`docguard fix --history`** display unchanged but now reads richer entries (applyCount, firstAppliedAt).
- **`docguard guard --format json`** includes `durationMs` per validator.

### Internal

- **5 new test files**: `tests/fix-suppression.test.mjs` (9), `tests/changed-only-scoping.test.mjs` (6), `tests/regenerate-section.test.mjs` (6), `tests/upgrade-pr.test.mjs` (3), `tests/fixture-projects.test.mjs` (6), `tests/profile-flag.test.mjs` (3). **Total: 448 → 481 tests (+33 new).**
- New mechanical fix type: `regenerate-section`. APPLIERS registry now lists 5 types.
- `cli/writers/mechanical.mjs` got a top-level lazy-loaded `_shouldSuppress` and `_sectionsModule` to support the new applier without circular deps.
- `cli/commands/upgrade.mjs` got `openUpgradePR()` — gates on `gh` CLI availability.
- `cli/commands/guard.mjs` per-validator timing via `performance.now()`.
- Dry-run on an enterprise client project: **674/674 PASS in 1.48s** (full guard), **78ms** for `--changed-only --since HEAD~3` (P2 scoping in action), Generated-Staleness identified as biggest perf hog at 33% of validator time (v0.15 target).
- No new NPM deps.

### Out of scope (deferred to v0.15)

- **Generated-Staleness optimization**: 33% of validator time is the obvious target. Likely fix: memoize `buildMemoryPlan` across `--write` flows so it's not re-computed by the validator AND the writer.
- **Shared tree walk**: the original Q2 ambition. Now that we have `--timings`, future PRs can MEASURE the gain instead of speculating.
- **Cross-validator config.changedFiles**: only Docs-Sync, Environment, API-Surface opt in so far. Could extend to Drift-Comments, TODO-Tracking, Generated-Staleness for further `--changed-only` wins.
- **`upgrade --pr` polish**: dry-run on a real GitHub repo with a real bot identity. The flag is wired and gated, but the actual end-to-end PR creation hasn't been battle-tested in the wild.

## [0.13.1] - 2026-05-26

Patch + small feature release responding to the an enterprise client project v0.12/v0.13
feedback. Fixes 2 bugs (B-5, B-6), ships 3 new features (S-7, S-11, S-12),
and adds a cross-cutting "no validator throws" safety net. **22 validators,
448 tests (was 434, +14 new).** New `docguard impact` command.

### Fixed

- **B-5: Freshness validator crashed with `getLastCommitDate is not defined`.** A an enterprise client project install of v0.13.0 produced this ReferenceError despite all the imports being correct in source — we couldn't reproduce locally, but the user's report was clear. Fix: defensive dynamic import in `freshness.mjs` that falls back to the pre-v0.13 inline implementation if `../shared-git.mjs` ever fails to load. Worst-case behavior is now "rename detection silently disabled" instead of "validator crashes with useless message". Also added an inline fallback for the same defensive layering. Reported by an enterprise client project.
- **B-6: Cross-Reference didn't URL-decode link target paths.** A markdown link like `[name](../Client%20Documentation/foo.md)` (where the directory has a space) was looked up with `existsSync('../Client%20Documentation/foo.md')` literally — the filesystem stores the decoded form. Now: `resolveTarget` tries BOTH the literal path (for paths that legitimately contain `%`) and the URL-decoded form. **Effect on an enterprise client project: Cross-Reference went from 28/28 to 101/101 checks — 73 previously-broken refs now resolve correctly.** Reported by an enterprise client project.
- **Cross-cutting safety net**: new `tests/guard-no-throw.test.mjs` runs guard against a fixture repo and asserts no validator leaks a ReferenceError / TypeError / "is not defined" / "is not a function" / "Cannot read properties of undefined" pattern into user-facing output. Found a *second* lurking bug while writing the test: Structure validator threw `Cannot read properties of undefined (reading 'some')` when `config.requiredFiles.agentFile` was missing — fixed with defensive array-or-string coercion + skip-when-missing for `changelog` too. This safety net runs in CI, catching the entire class of developer-error-leaks before release.

### Added

- **S-12: Cross-Reference suggests the closest anchor on near-miss.** When the validator flags a broken anchor, it now appends `(did you mean #athena-setup-aws-only?)` when a heading in the target doc is a close match. Two-pass matcher: (1) substring containment with ≥4-char minimum and ≥50% overlap to avoid spurious matches, (2) Levenshtein edit distance within a `max(3, len/5)` budget. **Three of the five the client user-fixes in v0.12.0 were "heading renamed, link not updated" — now deterministic-fixable from the warning text.** Reported by an enterprise client project.
- **S-7: Draft-staleness check in Generated-Doc Staleness validator.** A `docguard:generated` doc with `status: draft` (either YAML frontmatter or `<!-- status: draft -->` inline marker) that hasn't been modified in `> draftStalenessDays` days (default 14) now warns. Catches forgotten skeletons that stall before the AI fills them in. Threshold configurable via `config.draftStalenessDays`. Validator returns N/A only when there's NOTHING to check (no source=code sections AND no draft docs). Reported by an enterprise client project.
- **S-11: New `docguard impact` command.** After a commit (or before a PR), runs `git diff --name-only --since=<ref>` and shows which canonical doc sections reference any of the changed code files. Three match strategies (direct path / basename / backticked module name — same as L-2 trace --reverse). Highlights orphaned files (code that changed but no doc references it) so reviewers know what's undocumented. JSON mode emits `{ since, changedFiles, ignoredFiles, affectedDocs }` for CI bots. Designed as a post-commit hook companion to K-1's auto-fix Action. Reported by an enterprise client project.

### Internal

- **+3 new test files**: `tests/guard-no-throw.test.mjs` (2 — cross-cutting safety), `tests/impact.test.mjs` (5 — S-11), plus 5 new test cases in `cross-reference.test.mjs` (S-12 + B-6) and `generated-staleness.test.mjs` (S-7). **Total: 434 → 448 tests (+14 new).**
- **New module**: `cli/commands/impact.mjs` (~140 lines).
- **Hardened**: `cli/validators/freshness.mjs` (defensive shared-git import), `cli/validators/structure.mjs` (defensive config-shape handling), `cli/validators/cross-reference.mjs` (URL-decode + anchor suggestion).
- **Dry-run on an enterprise client project before push** (read-only): 670/674 PASS in 1.8s with all 22 validators. Cross-Reference jumped from 28/28 to **101/101 checks** — B-6 fix unlocked 73 previously-broken refs.
- No new NPM deps.

### Note on the client's v0.12 feedback

Several "still open" suggestions from the an enterprise client project v0.12 feedback were already shipped:

- **S-2 (sweep-needed nudge)** → shipped in v0.12.0 as K-6.
- **S-3 (trace --reverse)** → shipped in v0.13.0 as L-2.
- **S-4 (`git log --follow`)** → shipped in v0.13.0 as L-3.
- **S-5 (.docguardignore at init)** → shipped in v0.12.0 as K-3.
- **S-6 (per-validator severity)** → shipped in v0.12.0 as K-4.
- **S-9 (pre-commit lite)** → shipped in v0.12.0 as K-5.
- **S-10 (`.docguard/fixed.json`)** → shipped in v0.13.0 as M-2.

Upgrade with `docguard upgrade --apply` (or `npm i -g docguard-cli@latest`) to get all of these. **The the client report header said v0.12.0 but the B-5 error pattern indicates an in-flight v0.13.0 install** — either way, this patch makes both versions resilient to the regression.

## [0.13.0] - 2026-05-26

Feature release — full backlog cleanup. **Phase L** (sync intelligence: 3 features), **Phase M** (bigger validators: 2 features), **Phase N** (polish: 2 fixes), and a new `shared-git.mjs` module that gives every git-touching validator rename-aware history. **22 validators total** (was 21). 434 tests, +34 from v0.12.

### Added

- **L-1 / S-1: `sync --since <ref>` surgical refresh.** `sync` now uses the git diff against the given ref to decide which code-truth doc sections actually need refreshing. Sections whose underlying source files weren't in the diff are explicitly skipped (with a `skipped` entry naming the section). When the diff contains no code files at all (e.g. PRs that touch only markdown), sync is a fast no-op. Saves wall-clock time on large monorepos.
- **L-2 / S-3: `trace --reverse <code-path>`.** Mirror of the forward trace — given a code file path, finds every canonical doc that references it. Three match strategies (direct path, basename, backticked module name) with a per-doc summary in text mode or full match list in JSON mode. Surfaces "is this file documented anywhere?" in one command.
- **L-3 / S-4: Rename detection via `git log --follow`.** New `cli/shared-git.mjs` module centralises every git-log call. All file-scoped queries now pass `--follow` so a `git mv` no longer resets the file's history. Freshness, Test-Spec, Traceability — anything that asks git "when was this file last touched?" — now answers correctly across renames.
- **M-1 / S-7: Generated-Doc Staleness validator** (22nd validator). New validator re-runs the memory-plan scanner and compares each `source=code` section's expected body against on-disk content. Flags sections where the doc and the scanner disagree — i.e. either code changed without `sync --write` running, or someone hand-edited a machine-owned section. Warning includes a "first drift at line N" hint that names the diff site.
- **M-2 / S-10: `.docguard/fixed.json` fix-history audit log.** Every mechanical fix `fix --write` applies is appended to a small JSON log under `.docguard/`. Entries are fingerprinted by `type+file+summary` and deduped (re-applying the same fix updates the timestamp instead of growing the file). Rolls over at 500 entries. New `docguard fix --history` command pretty-prints the log grouped by day. Also recorded: `appliedBy` (so K-1's `docguard-bot` auto-commits are distinguishable from human runs).
- **N-1: Per-file scoping of `--changed-only`.** The `--changed-only` lite mode now computes the actually-changed files (`git diff --name-only HEAD~1 HEAD`, configurable with `--since`) and passes them as `config.changedFiles` to validators that opt in. Docs-Sync is the first opt-in: routes and services outside the changed set are skipped entirely. On an enterprise client project the Docs-Sync check count went from 101 → 21 in `--changed-only` mode.
- **N-2: 4 broken README anchors fixed** (caught by K-7's Cross-Reference validator). `[Commands](#-commands)` → `[Usage](#usage)`. `CONTRIBUTING.md` added to the validator's standard-docs lookup list (along with CODE_OF_CONDUCT.md, SECURITY.md, PHILOSOPHY.md, STANDARD.md, COMPARISONS.md) so cross-doc refs to those resolve.

### Changed

- **22 validators total** (was 21). Auto-fix bumped 6 doc references from "21 validators" → "22 validators" during the version bump.
- **Trace command** (existing) now honors `--reverse` to switch to the new reverse mode; the forward mode is unchanged.
- **`docguard guard` JSON output** for `--format json` no longer prints the banner or `ensureSkills` line — same headless fix as v0.12, extended to `trace --reverse --format json` and other JSON-mode commands.

### Internal

- **6 new test files**: `tests/shared-git.test.mjs` (11), `tests/sync-since.test.mjs` (3), `tests/trace-reverse.test.mjs` (5), `tests/generated-staleness.test.mjs` (4), `tests/fix-memory.test.mjs` (11), plus updates to `tests/changed-only.test.mjs`. **Total: 434 tests passing (was 400, +34 new).**
- **New modules**: `cli/shared-git.mjs` (centralized git plumbing with --follow), `cli/validators/generated-staleness.mjs` (M-1), `cli/writers/fix-memory.mjs` (M-2). New helpers exported from sync.mjs: section→file matcher table for surgical refresh.
- **Action / CLI dual-fix from v0.12** is now coordinated: K-1's auto-fix Action records to `.docguard/fixed.json` via `appliedBy: 'docguard-bot'`, giving teams a permanent record of which fixes the bot applied without diving into git history.
- **Dry-run on an enterprise client project before push** (read-only): 670/674 PASS in 1.82s with all 22 validators. 4 warnings are stale "21 validators" references in the client's local docguard skill files — those auto-fix on the next `fix --write`.
- Bumped extension files via auto-fix (6 files: extension.yml + 5 SKILL.md).
- No new NPM dependencies. Still zero deps.

### Out of scope (deferred to v0.14)

- **Fix-history suppression**: M-2 currently records but doesn't suppress. v0.14 will let `fix --write` skip fixes that were applied + reverted (avoiding ping-pong loops).
- **More validators opt-into `config.changedFiles`**: N-1 only wires Docs-Sync. Environment and API-Surface could also benefit from path-level scoping.
- **`generate-staleness` per-section auto-fix**: M-1 only warns; a future enhancement could emit structured fixes that `sync --write` consumes.
- **`docguard upgrade --apply` for cross-machine teams**: currently in-place; could grow a "team-wide" mode that opens a PR.

## [0.12.0] - 2026-05-26

Feature release — Phase K (7 features). Schema bump to **0.5**. Adds the
PR-time auto-fix GitHub Action, `docguard upgrade` command + post-guard
nudge, `.docguardignore` support, per-validator severity overrides,
pre-commit-lite mode, sweep-needed nudge, and the new Cross-Reference
validator (21 validators total, up from 20). Plus 4 papercut fixes
caught during the an enterprise client project dry-run.

### Added

- **K-1: PR-time auto-fix GitHub Action.** Extended `action.yml` with `command: fix` and `command: sync`, plus new inputs `auto-commit`, `comment-on-pr`, `commit-message`, `bot-name`, `bot-email`, and new outputs `fixes-applied`, `changed-files`, `committed`. The action commits any mechanical fixes back to the PR branch as `docguard-bot` and posts a summary comment. Fork PRs are skipped (head.repo != repository). Two ready-to-copy workflow templates ship under `extensions/spec-kit-docguard/templates/github-workflows/`: `docguard-guard.yml` (mandatory CI gate) and `docguard-autofix.yml` (PR auto-fix). Full recipe matrix in the new `docs-canonical/CI-RECIPES.md`.
- **K-2: `docguard upgrade` command + post-guard schema-behind nudge.** New `docguard upgrade` checks installed CLI vs latest npm version (3-second-timeout fetch, fails open if offline) and project schema vs `CURRENT_SCHEMA_VERSION`. Flags: `--check-only` (exit 1 if behind, for CI), `--apply` (runs `npm i -g docguard-cli@latest` and migrates `.docguard.json`). `docguard guard` now appends a yellow `↑` nudge when the project's schema is behind. Aliased as `docguard update`.
- **K-3: `.docguardignore` template at init (S-5).** New gitignore-style file (`one pattern per line, # comments`) merged into `config.ignore` at config-load time so every validator honors it. `docguard init` drops a starter `.docguardignore` covering common build outputs, generated code, and lock files. Loader (`loadDocguardIgnore`) + merger (`mergeIgnoreFile`) live in `cli/shared-ignore.mjs` — missing/unreadable file is a no-op.
- **K-4: Per-validator severity overrides in `.docguard.json` (S-6).** New `severity` map: `{ severity: { todoTracking: "high", freshness: "low" } }`. `'high'` promotes that validator's warnings to fail-CI status (exit 1). `'low'` demotes them to info (no exit-code effect). `'medium'` (default) keeps existing exit-2 behavior. Display is unchanged — severity only affects CI. New `data.effectiveErrors` and `data.effectiveWarnings` fields in the JSON output reflect the severity-aware counts. The CLI prints a one-line note when overrides shifted the exit code.
- **K-5: Pre-commit lite mode (S-9).** `docguard guard --changed-only` runs only the 3 fastest, highest-signal validators: Docs-Sync + Environment + API-Surface. Designed to complete in under 2 seconds for husky/lefthook pre-commit hooks. Validator list exported as `CHANGED_ONLY_VALIDATORS` for tooling. Recipe 5 in CI-RECIPES documents the integration.
- **K-6: Sweep-needed nudge from Freshness counters (S-2).** When 2+ canonical docs are stale (10+ commits since last update), the guard footer now emits a single `↻` line recommending `docguard sync --write` to refresh all code-truth sections in one pass. Aggregates individual freshness warnings into one actionable recommendation. Suppressed in `--format json` mode.
- **K-7: Cross-Reference validator (S-8) — 21st validator.** New `Cross-Reference` validator scans canonical docs for cross-references (markdown links like `[text](./OTHER.md#section)` and intra-doc anchors `#anchor`) and warns when they don't resolve. Extracts headings and computes GFM-compatible slugs. Skips external URLs (http/https/mailto), code-fenced examples, inline backtick code, and non-markdown link targets. URL-decodes anchors before comparison so `%EF%B8%8F`-encoded variation selectors resolve. Caught **14 broken refs in our own README** during the dry-run (4 remain after slugifier fixes — those are real bugs for a future doc cleanup PR).
- **Antigravity / Kiro / Windsurf / GEMINI signal aliases (also in v0.11.2).** `cli/ensure-skills.mjs` detects these agent ecosystems via additional signal files. Doc-only mention here for visibility — code shipped in v0.11.2.

### Changed

- **Schema bumped from 0.4 → 0.5.** Migration is purely additive: `severity: {}` field appears on existing configs. Run `docguard upgrade --apply` to migrate (or hand-edit). The post-guard nudge fires until you do.
- **`docguard init` writes schema version `0.5`** with an empty `severity: {}` block and now also creates `.docguardignore`.
- **`docguard guard` JSON output** includes new fields: `effectiveErrors`, `effectiveWarnings`, and per-validator `severity`.

### Fixed

- **Docs-Coverage Check 5 silent-fail** (also in v0.11.2) — recommended README sections no longer bump `total` without emitting a message. Now a true bonus: present = +1, missing = no-op.
- **Papercut #1 — `upgrade` missed pre-0.4 schemas.** A `.docguard.json` that exists but has no `version` field (the 2024-era format used by `an enterprise client project`, with `project` instead of `projectName`) was silently treated as "no config". Now: `readProjectSchemaVersion` returns the sentinel `'0.0'` for pre-0.4 schemas, and the migration registry has a `0.0 → 0.4` recipe that renames `project → projectName` while stamping the version. The user-facing label is friendlier too ("pre-0.4 (no version field)" instead of "Schema 0.0").
- **Papercut #2 — `--format json` was unparseable.** The banner and `ensureSkills` install message wrote to stdout BEFORE the JSON body, so `JSON.parse` failed on every consumer. New `jsonMode` + `headless` detection in `main()` skips both for `--format json`, `--write`, `--check-only`, and `--changed-only`. Affects every Action recipe using `format: json` (Score-on-PR was broken).
- **Papercut #3 — auto-fix Action counted CLI side effects as "fixes".** `ensureSkills` writes to `.agent/`, `.specify/`, `commands/` on first run; the Action's `git status --porcelain` diff was treating those as mechanical fixes and committing them. Two-part fix: (1) the new headless-mode skips `ensureSkills` so the side effects don't appear, and (2) the Action's bash filter excludes `.agent/`, `.specify/`, `commands/`, `.docguard/`, `.wolf/`, `.claude/` from the changed-files detection as belt-and-suspenders.
- **Papercut #4 — slugifier didn't match GitHub's GFM.** The Cross-Reference validator's first iteration false-positived on every emoji-prefixed heading (`## ⚡ Quick Start` → GitHub produces `#-quick-start` with a leading dash, but my code produced `#quick-start`). Also collapsed `--` to `-` which GitHub keeps. Three bugs fixed; tests now lock in GFM compatibility for emoji-prefixed headings and stripped-punctuation cases.

### Internal

- 6 new test files: `tests/upgrade.test.mjs` (12 tests), `tests/docguardignore.test.mjs` (11 tests), `tests/severity.test.mjs` (9 tests), `tests/changed-only.test.mjs` (4 tests), `tests/sweep-nudge.test.mjs` (3 tests), `tests/cross-reference.test.mjs` (22 tests). **Total: 400 tests passing (was 339, +61 new).**
- Cross-Reference validator added (21 total validators, up from 20). Metrics-Consistency picked up the new count and `fix --write` auto-bumped 8 doc references from "20 validators" → "21 validators" in one pass — eating our own dogfood.
- Dry-run on `an enterprise client project` (read-only) before push surfaced the 4 papercuts above. All fixed in this release.
- New modules: `cli/commands/upgrade.mjs`, `loadDocguardIgnore` + `mergeIgnoreFile` exports in `cli/shared-ignore.mjs`, `CURRENT_SCHEMA_VERSION` + `SEVERITY_LEVELS` + `resolveSeverity` + `compareVersions` + `parseVersion` exports in `cli/shared.mjs`, `CHANGED_ONLY_VALIDATORS` + `liteValidatorsConfig` in `cli/commands/guard.mjs`.
- New docs: `docs-canonical/CI-RECIPES.md` (5 recipes + permissions cheatsheet + full action inputs/outputs reference).
- `action.yml` grew from 166 → 323 lines (+157) with the auto-commit/comment flow.
- No new NPM runtime dependencies. Still zero deps. Node 18+ for built-in `fetch` (used by `upgrade` to check the npm registry).

### Out of scope (deferred to v0.13)

- **Phase L (sync intelligence)**: S-1 `sync --since` surgical refresh (currently only reports diff as context), S-2 sweep-needed nudge from freshness counters, S-3 `trace --reverse` (code → doc-section map), S-4 rename detection via `git log --follow`.
- **Phase M (bigger validators)**: S-7 generated-doc-in-draft staleness validator, S-8 cross-reference validator (broken `§X` anchors), S-10 `.docguard/fixed.json` memory of past fixes.
- **K-5 enhancement**: scope each lite-mode validator to changed files only (currently the 3 validators run against the whole repo — fast enough but not optimal). Tracked for v0.13.

## [0.11.2] - 2026-05-25

Patch release addressing the four bugs (B-1..B-4) reported from the v0.11.1 audit of `an enterprise client project` (score 98/100, 572/575 passed, 1 warning), plus Antigravity/Kiro/Windsurf agent-routing aliases and a Docs-Coverage silent-fail fix that the new B-4 nudge itself exposed.

### Fixed
- **B-1: Vite intrinsics no longer reported as user env vars.** `grepEnvUsage` in `cli/shared-source.mjs` now skips `DEV`, `PROD`, `MODE`, `BASE_URL`, and `SSR` on `import.meta.env.*` — these are injected by Vite at build time, not user-configured. Real user vars like `VITE_API_URL` are still captured. (Reported by an enterprise client project v0.11.1 audit.)
- **B-2: `docguard diff` Data Entities now uses real exported names, not file basenames.** Previously the entity diff walked filenames and reported the stem (e.g. `models.py` → "models"), missing all the actual classes inside. Now uses `scanSchemasDeep` — the same code-side scanner the rest of DocGuard uses — which extracts real Pydantic/Dataclass/Mongoose/Prisma/Zod/Sequelize/Sqlx/SQLAlchemy/JPA entity names. (Reported by an enterprise client project v0.11.1 audit.)
- **B-3: Literal `` `VITE_` `` prefix in prose no longer captured as an env var name.** Tightened the env-var name regex across `shared-source.mjs`, `validators/environment.mjs`, and `commands/diff.mjs` from `[A-Z][A-Z0-9_]*` to `[A-Z][A-Z0-9_]*[A-Z0-9]` (must end with letter/digit, not underscore). Documentation like ``All vars start with `VITE_` (Vite convention)`` no longer triggers a "missing `VITE_`" warning. (Reported by an enterprise client project v0.11.1 audit.)
- **B-4 nudge surfaced: Docs-Coverage Check 5 (`checkReadmeSections`) silent-fail fixed.** The "recommended sections" loop bumped `total` without emitting a message when missing — exactly the anti-pattern B-4 flags. Recommended sections are now a true bonus: present = +1 to both passed/total, missing = no-op. Restores honest scoring on the README checker. (Found by the B-4 nudge running on the an enterprise client project fixture.)

### Added
- **B-4: `--show-failing` flag and validator-bug nudge.** `docguard guard --show-failing` shows warnings/errors for every non-passing validator even if the overall status would have suppressed them. New nudge fires when a validator has `passed < total` but emits no warning or error messages — points at a likely silent-fail validator bug for the user to file an issue. (Reported by an enterprise client project v0.11.1 audit.)
- **Antigravity / Kiro / Windsurf / GEMINI agent signals.** `cli/ensure-skills.mjs` now detects these agent ecosystems via additional signal files (`.agents`, `.antigravity`, `ANTIGRAVITY.md`, `.kiro`, `.windsurf`, `GEMINI.md`) so the right skills are installed for each. Antigravity was already wired via `.agents → agy`; this expands the alias surface so neither side-by-side IDEs nor Spec Kit's `.agents` convention break detection.

### Internal
- New test file: `tests/patch-0.11.2.test.mjs` with regression coverage for B-1 (Vite intrinsics skip), B-2 (Pydantic class names, not file basename), and B-3 (literal `VITE_` not captured). **Total: 339 tests passing (was 336, +3 new).**
- No new NPM dependencies. Zero schema or config-file changes. Bumped `pyproject.toml` from `0.11.0 → 0.11.2` to re-sync the PyPI publish (the previous patch released to npm but skipped PyPI version bump).

### Out of scope (deferred to v0.12)
- S-1 (`sync --since` surgical refresh), S-2 (sweep-needed nudge from freshness counters), S-3 (`trace --reverse` code→doc map), S-4 (rename detection via `git log --follow`), S-5 (`.docguardignore` template at init), S-6 (per-validator severity in `.docguard.json`), S-7 (generated-doc-in-draft staleness validator), S-8 (cross-reference validator for broken `§X` anchors), S-9 (pre-commit lite on changed files only), S-10 (`.docguard/fixed.json` memory of past fixes).

Credit: feedback from running v0.11.1 on the `an enterprise client project` enterprise monorepo (audit score 98/100, 572/575 passed).

## [0.11.1] - 2026-05-25

Patch release addressing false positives surfaced by the v0.11.0 audit of the `an enterprise client project` enterprise monorepo, generalized into a multi-tool IaC detector, plus several DocGuard self-audit improvements. Spec: `specs/003-v011-false-positives/`.

### Fixed
- **Docs-Sync no longer misclassifies frontend API clients as backend routes.** Dropped the ambiguous bare `'api'` from the route-directory convention list. `src/api/client.ts` (frontend axios) and similar are no longer scanned as Express/Next.js routes (FP-1). For Next.js App Router (`src/app/api`, `app/api`), only files matching the strict `route.{ts,tsx,js,jsx,mjs}` filename convention are counted — helper files in the same tree are skipped (FR-001, FR-002).
- **Test files are no longer flagged as undocumented services or routes.** The docs-sync route and service loops now skip paths under `__tests__/` and filenames matching `*.{test,spec}.{ts,tsx,js,jsx,mjs,py,java,go}` (FP-2, FR-003, FR-004). Eliminates ~7 spurious warnings per monorepo with co-located tests.
- **Build outputs no longer flagged as undocumented source.** Added `cdk.out`, `out`, `.nuxt`, `.claude` to the docs-coverage `IGNORE_DIRS` set (FP-3, FR-005).
- **`config.ignore` is now honored by Docs-Coverage's source-directory scan** (FP-3, FR-006 / IR-5). Closes a long-standing inconsistency where other validators respected the user's ignore but the source-dir scan did not. Patterns like `**/cdk.out/**` now match the directory itself as well as files inside it.
- **Worktree copies no longer double-counted.** `globMatch` in `cli/shared-ignore.mjs` now rejects paths under `.claude/worktrees/`, `.git/worktrees/`, and `.jj/` at any depth — same treatment as `node_modules` (FP-4, FR-007). Affects every Claude-Code project using parallel-agent worktrees.
- **Check 1 (config files) no longer flags build-cache dotdirs as undocumented configs.** Now skips directories — `.nuxt`, `.claude`, etc. are excluded by `IGNORE_DIRS` for the source-dir scan instead.
- **Check 1 (config files) now honors `config.ignore` too.** Originally fixed only for the source-directory scan; a follow-up audit reproduced the same FP-3 class with `.local` in `ignore` still being flagged. Both Docs-Coverage scans now call `shouldIgnore(entry, config) || shouldIgnore(entry + '/', config)`. Closes FR-015 (audit-confirmed gap).
- **Test-Spec validator parses multi-path Journey rows correctly.** Previously a Journey cell like `` `path/a.test.ts`, `path/b.test.ts` `` was stripped of all backticks then `existsSync()`d as one string — a 100% false-positive rate on multi-path rows. Now: split on commas outside backticks, strip backticks per segment, evaluate each independently. Row passes if ANY referenced file has evidence. Glob entries (`foo_*.test.ts`) are expanded; `(N suites)` / `(N tests)` annotations are accepted as the author's explicit coverage claim. Closes FP-6 and FR-016.
- **TODO-Tracking validator no longer false-positives on its own keyword list.** Previously the regex matched `TEMP(?!late|orar)` inside its own source. Two-part fix: (1) match restricted to text following a comment marker (`//`, `#`, `/*`, `<!--`, block `*`), (2) the validator skips its own source file (`cli/validators/todo-tracking.mjs`) since the docstring legitimately names the keywords.
- **TODO-Tracking validator no longer false-positives on test fixture strings.** Test files commonly contain `// TODO:` inside template literals (`writeFileSync(..., '// TODO:')`) that single-line heuristics can't distinguish from real comments. Test files are now skipped by default; opt back in with `config.todoTracking.includeTestFiles = true`.
- **Traceability validator's own fixtures no longer leak as orphan refs.** `tests/traceability.test.mjs` previously contained literal `REQ-001`/`REQ-002`/`REQ-003` strings that the validator scanned and reported as orphaned test references. Fixtures now build the IDs from parts so the validator's pattern doesn't match.

### Added
- **Multi-tool IaC detector + consolidated documentation reminder.** New `cli/scanners/iac.mjs` identifies projects shipping any of: **AWS CDK** (`cdk.json`), **Terraform** (`*.tf` files), **Pulumi** (`Pulumi.yaml`), **AWS SAM** (`template.yaml` with `AWS::Serverless::`), and **Serverless Framework** (`serverless.yml`). When an IaC project's ARCHITECTURE.md has no Infrastructure heading, DocGuard emits ONE actionable warning per detected tool naming the marker file location and the expected source layout — instead of multiple generic per-directory warnings (FR-009, FR-010, FR-011). The generic per-dir warnings inside IaC packages (`bin/`, `lib/`, `modules/`, `stacks/`, `constructs/`, `handlers/`, etc.) are suppressed in favor of these consolidated messages. The legacy `cli/scanners/cdk.mjs` is preserved as a thin re-export for backward compatibility.
- **`## Infrastructure (IaC)` section in `templates/ARCHITECTURE.md.template`.** New projects initialized via `docguard init` start with placeholder tables for AWS CDK, Terraform, and Pulumi/SAM/Serverless layouts plus a Deployment Pipeline subsection (FR-012). Explicitly skippable for non-IaC projects via a header comment.
- **`DEFAULT_IGNORE_DIRS`** exported from `cli/shared-ignore.mjs` — canonical shared ignore set covering build outputs (`dist`, `build`, `out`, `cdk.out`, `target`, `.gradle`), VCS internals (`.git`, `.jj`, `.hg`, `.svn`), package caches (`node_modules`, `vendor`, `.venv`, `__pycache__`), and framework synth outputs (`.next`, `.nuxt`, `.turbo`, `.vercel`, `.cache`, `.svelte-kit`) (FR-008). Added `target` (Rust/Java), `.gradle`, and `.svelte-kit` per the updated an enterprise client project audit. Available for any future validator to import; existing per-validator `IGNORE_DIRS` sets are left in place (deferred migration).

### Changed
- **DocGuard package version bumped to 0.11.1** across `package.json` and all `extensions/spec-kit-docguard/` files (extension.yml + 5 SKILL.md files were referencing stale `v0.9.9`/`v0.10.0`).
- **`docs-canonical/ARCHITECTURE.md`** updated to add `cli/writers/` and `cli/shared-*.mjs` to the Component Map and Layer Boundaries — closes a real doc gap surfaced by dogfooding (the writers/ directory has shipped for several releases without being documented).
- **`specs/003-v011-false-positives/plan.md`** restructured to match the spec-kit `plan-template.md` shape (added Summary, Technical Context, Constitution Check, Project Structure sections). `tasks.md` rewritten with the spec-kit phased T### convention.

### Internal
- New test files: `tests/cdk-detection.test.mjs` (CDK + multi-tool IaC detector tests + `globMatch` worktree rejection + `DEFAULT_IGNORE_DIRS` shape). Existing test suites extended with regression cases for FP-1..FP-5, TODO-tracking false-positive guards, and IaC-tool detection across Terraform/Pulumi/SAM/Serverless. New tests are annotated with `// @req FR-NNN` / `// @req SC-NNN` comments for traceability. **Total: 329 tests passing (was 306, +23 new).**
- **DocGuard self-audit improvements**: ran `docguard guard` on the repo as part of this release. Warnings dropped from **57 → 15** across the session by fixing real drift (stale extension versions, missing `cli/writers/` mention, traceability gaps) and reducing self-referential false positives (TODO validator scanning its own keyword list).
- **Round 2 fixes after a second audit report**: FP-3 part B (`checkConfigFiles` honoring `config.ignore`), FP-6 (Test-Spec multi-path Journey row parsing with glob and `(N suites)` annotation support), additional `DEFAULT_IGNORE_DIRS` entries for Rust/Java/SvelteKit. **Total tests passing: 336** (was 306).
- No new NPM dependencies. Zero schema or config-file changes.

### Out of scope (deferred to v0.12)
- Feature requests IR-1..IR-4, IR-6..IR-8 (per-validator severity, `--diff-only`, draft-staleness warning, `sync --section`, `.docguardignore` template at init, extended Next.js detection, `routesGlob`/`servicesGlob` overrides). IR-5 (honor ignore in source-dir scan) shipped as part of this release alongside FP-3.
- Migrating all 17 modules that define their own `IGNORE_DIRS` constant to import `DEFAULT_IGNORE_DIRS` — mechanical, large diff, tracked separately.
- Multi-line string-literal detection in TODO-Tracking — current heuristic still false-positives on `// TODO:` inside multi-line template literals. Workaround: keep test files out of TODO scanning (now default) or use `config.todoIgnore` globs.

Credit: feedback from running v0.11.0 on the `an enterprise client project` enterprise monorepo (audit score 98/100, 40 warnings).

## [0.11.0] - 2026-05-22

This release reshapes DocGuard from a documentation linter into an **AI-readable, always-current project memory builder** — for any language project, not just JS/web. The four-mode lifecycle (`generate → guard → sync → fix`) is now coherent end-to-end.

### Added — AI-powered Generate
- **`docguard generate --plan`** — the "killer feature" from the v2 vision, now real. Scans any project (JS/TS, Python, Rust, Go, Java/Kotlin, Ruby, PHP, C#; polyglot/monorepo-aware) and emits a **structured agent task manifest** + writes the code-truth skeleton inside `<!-- docguard:section -->` markers. The AI agent writes the prose grounded in scanned facts; human writing is preserved.
- **`--plan --format json`** machine-readable manifest for agent consumption.
- **`--plan --write`** scaffolds the skeleton docs (code sections filled, prose sections as agent-task placeholders).
- Language-aware doc set: a Rust CLI gets ARCHITECTURE; a webapp gets ARCHITECTURE + API-REFERENCE + SCREENS + FEATURES + INTEGRATIONS + ENVIRONMENT + docs-implementation/{KNOWN-GOTCHAS,CURRENT-STATE,RUNBOOKS}.

### Added — Always-up-to-date Sync
- **`docguard sync`** — refreshes `source=code` doc sections in place when code changes. Mechanical, idempotent, **preserves human prose**. Flags the prose sections to review when their adjacent code changed.
- `--since <ref>` adds git-diff context. `--write` applies; default is a dry-run preview. `--force` overrides the `docguard:generated` marker gate.

### Added — Section-addressable docs
- **`cli/writers/sections.mjs`** — marker format `<!-- docguard:section id=X source=code|human -->`. `parseSections` / `replaceSection` / `upsertSection` for surgical regen that never clobbers human prose. The keystone the rest of the program builds on.

### Added — Language-agnostic project intelligence
- **`cli/scanners/project-type.mjs`** detects every ecosystem from manifests: `package.json`, `pyproject.toml`/`requirements.txt`/`setup.py`/`Pipfile`, `Cargo.toml`, `go.mod`, `pom.xml`/`build.gradle`, `Gemfile`, `composer.json`, `*.csproj`. Polyglot-aware: returns each ecosystem's language, framework, kind, deps, entry points.
- **Multi-language route scanners** in `routes.mjs`: Spring Boot (Java/Kotlin, class-level base + verb annotations), Rails (verb DSL + `resources` 7-action expansion), Go (Gin/Echo/Chi/Fiber/mux), Rust (Axum, Actix, Rocket).
- **Multi-language schema/model scanners** in `schemas.mjs`: Python (SQLAlchemy + relationships + Pydantic/SQLModel), Rust Diesel `table!`, Go structs with `json`/`gorm`/`db` tags, Java/Kotlin JPA `@Entity`, Rails ActiveRecord `create_table` migrations.

### Added — Deep frontend capture
- **`cli/scanners/frontend.mjs`** captures the UI surface: screens/routes (React Router, Next App + Pages with wrapper-unwrapping), components, **state stores** (Zustand/Redux Toolkit/Jotai/MobX), **custom hooks** (incl. `export { X as useY }` aliases), **React Contexts**, **API-client→endpoint mapping** (axios/fetch/custom client), and **i18n keys** (used vs. defined in locale files, with missing-keys reported as drift).

### Added — External integrations
- **`cli/scanners/integrations.mjs`** — 30+ SDK registry covering Cloud (AWS, GCP, Azure, Cloudflare), Databases, Payments (Stripe/Braintree), Auth (Auth0/Clerk/NextAuth/Cognito), AI (OpenAI/Anthropic/LangChain), Messaging (Twilio/SendGrid/Slack/MessageBird), Observability (Sentry/Datadog/OpenTelemetry), Search, Queues, Storage. Surfaces as `INTEGRATIONS.md` in the memory plan.

### Added — Mechanical fix registry
- **`cli/writers/mechanical.mjs`** generalizes `docguard fix --write` into a deterministic, no-LLM applier covering: `remove-endpoint` (API-Surface), `replace-count` (Metrics-Consistency stale "N validators"), `replace-version` (Metadata-Sync stale refs — only in actionable contexts, never prose), `insert-changelog-unreleased`.
- Validators emit structured `fixes[]` arrays surfaced through `guard --format json`, `diagnose --format json`, and applied by `fix --write` / `diagnose --auto`. The 9 previously detect-only validators now have real `FIX_INSTRUCTIONS` routes (no more generic "Manual review needed").

### Added — Spec Kit extension parity
- New extension commands: `extensions/spec-kit-docguard/commands/fix.md`, `commands/sync.md`. `generate.md` updated to document `--plan`.
- New skill: `extensions/spec-kit-docguard/skills/docguard-sync/SKILL.md` — teaches the agent the refresh-and-review-prose loop. Extension README modernized to the memory-first vocabulary.

### Changed
- **PHILOSOPHY.md rewritten** from v1 governance-first ("not machine-generated") to the v2 memory-first reality (generate + guard + sync, bidirectional, language-agnostic). Honest about what the tool actually does.
- **`docguard score`** displays **`Memory: Completeness X% · Accuracy Y%`** derived from the existing category scores; `--format json` adds `memory.{completeness, accuracy}` and per-category `axis` field. No weight changes.
- CLI `--help` reframed around the memory lifecycle (audit/generate/guard/sync).

### Fixed
- Tightened a self-inflicted false positive (a literal `TODO` in a generate.mjs placeholder string was tripping DocGuard's own TODO-Tracking validator).
- Fixed several scanner bugs caught by new tests: React Router wrapper-component unwrapping (`<RequireAuth><XPage/>`), Next.js base-path double-append, Go single-line struct regex, Spring Boot `@RequestMapping` class-level vs method-level disambiguation, locale-dir deduplication.

### Infrastructure
- CI: bumped `actions/checkout` and `actions/setup-node` to `@v5` across all four workflows (ahead of the June 2026 Node 24 default).

### Tests
- **Tests: 175 → 285 (+110)**. New test files: `api-doc`, `api-surface`, `shared-source`, `guard-classify`, `monorepo-scanning`, `sections`, `frontend`, `frontend-deep`, `i18n`, `project-type`, `memory-plan`, `integrations`, `routes-multilang`, `schemas-multilang`, `mechanical`, `api-write`, `multi-spec`, `sync`. All green.

## [0.10.0] - 2026-05-22

### Added
- **API-Surface validator** (`cli/validators/api-surface.mjs`) — compares endpoints documented in `docs-canonical/API-REFERENCE.md` against the project's real API surface (OpenAPI spec, monorepo-aware code route scan). Flags documented-but-deleted endpoints (HIGH/error when confirmed by a spec; warning on heuristic code-scan) and present-but-undocumented endpoints (warning). Brings the validator count to **20**.
- **`N/A` result state** in `guard` — a validator that finds nothing to check now renders a neutral `➖ [N/A]` with a reason instead of a misleading green ✅. "Nothing to check" is no longer indistinguishable from "checked and clean". Exposed via `classifyResult()`; surfaced in text, `--format json`, `diagnose`, and `ci`.
- **`cli/shared-source.mjs`** — monorepo-aware source resolution honoring `config.sourceRoot`, npm `workspaces`, and `pnpm-workspace.yaml`: `resolveSourceRoots()`, `collectPackageJsons()`, `detectDocker()`, `grepEnvUsage()`.
- **`cli/scanners/api-doc.mjs`** — robust API-REFERENCE.md parser (headings + table rows) with path normalization (`:id ≡ {id}`, strips backticks/pipes/trailing slashes) and exact-match endpoint comparison.
- **`docguard fix --doc api-reference`** — generates an AI prompt to reconcile API-REFERENCE.md with the real API surface.
- **39 new tests** (api-doc, api-surface, shared-source, monorepo-scanning, guard-classify). Total: **214**.

### Changed
- **Monorepo awareness across validators** — `schema-sync`, `docs-coverage`, `docs-sync`, `test-spec`, `metadata-sync`, and test-file discovery now honor `config.sourceRoot`/workspaces instead of hardcoded root-relative paths. Previously these silently passed on monorepos whose code lives under e.g. `backend/src`.
- **Environment validator now checks code truth** — compares documented env vars against actual `process.env` / `import.meta.env` usage (`.env.example` counts as documentation), replacing the prior section-heading-presence heuristic.
- **Test-Spec verifies files, not glyphs** — a Source-to-Test/Journey row passes only if the referenced test file actually exists; the author-typed ✅ is no longer trusted as proof of coverage.
- **Changelog validator** now implements the documented staged-change check: warns when staged code files exist but `CHANGELOG.md` is not staged (git-aware; N/A otherwise).
- **`Drift` validator renamed to `Drift-Comments`** to clarify it checks `// DRIFT:` comment ↔ DRIFT-LOG.md bookkeeping, not doc/code drift. Config key (`drift`) is unchanged.
- **Doc Sections** uses anchored heading matching instead of substring (no longer satisfied by a table-of-contents link or code block).

### Fixed
- **`guard` no longer reports a confident green ✅ for checks that validated nothing** — removed hand-rolled `passed=1/total=1` auto-passes in `drift`, `architecture`, `test-spec`, and `security` (empty scan).
- **Eliminated false positives** that previously masked real drift: tech-stack/env-var "documented but not found" on monorepos, parser-garbage "data entities" (`table`, `index`, `foreign`), the greedy route regex emitting `/api/` + stray backticks, and the test-file path/basename and glob-pattern mismatches ("N documented but not found"). Documented endpoints/tests that genuinely no longer exist are now reported as real drift.
- **Security scan** anchored to a scanned-file count — an empty scan now warns ("no source files were scanned") instead of reporting a false "no secrets" pass.

## [0.9.11] - 2026-03-18

### Added
- **`globMatch()` in `shared-ignore.mjs`** — Purpose-built positive file matching with hardcoded `node_modules` exclusion at any depth. Distinct from `buildIgnoreFilter()` (which is for ignore/skip filtering).
- **6 new tests** — `globMatch` node_modules rejection (2), valid path matching (1), multi-pattern (1), CI detection (1), function load (1). Total tests: 46.

### Fixed
- **Docs-Diff no longer scans `node_modules` for test files** — `getTestFilesFromPatterns()` now uses `globMatch()` instead of repurposing `buildIgnoreFilter()`. The `**` glob no longer matches through `node_modules/` directories.
- **CI detection supports enterprise systems** — `calcTestingScore()` now recognizes `buildspec.yml`, `amplify.yml`, `Jenkinsfile`, `.circleci/config.yml`, `.gitlab-ci.yml`, `.travis.yml`, and `turbo.json` with a `"test"` task.
- **Multi-pattern test resolution works correctly** — `testPatterns` array resolves files from all patterns with proper deduplication via Set.

## [0.9.10] - 2026-03-18

### Added — Unified Ignore System & Scorer Alignment
- **`cli/shared-ignore.mjs`** — New shared ignore utility with `buildIgnoreFilter()` and `shouldIgnore()`. All validators now share consistent glob matching for `config.ignore`, `securityIgnore`, and `todoIgnore`.
- **`testPatterns` config** — New array field in `.docguard.json` for multiple test location patterns. Backward-compatible: `testPattern` (string) auto-normalizes to `testPatterns` (array).
- **7 new tests** — Shared ignore utility (4 unit tests), securityIgnore integration (1), placeholder exclusions (1), testPatterns config (1). Total tests: 40.

### Fixed
- **`securityIgnore` globs now functional** — Security validator reads and applies `securityIgnore` patterns from `.docguard.json`. Previously, all ignore config was silently discarded. (Bug #1)
- **`todoIgnore` globs now functional** — TODO-tracking validator reads and applies `todoIgnore` patterns. (Bug #2)
- **Docs-Diff no longer scans `node_modules`** — Test file discovery uses `testPatterns` config and shared ignore filter instead of unchecked recursive walk. (Bug #3)
- **Testing score reflects co-located tests** — `calcTestingScore()` now detects `__tests__/` under `backend/`, `server/`, `packages/` in addition to `src/`. Also checks `testPatterns` config. (Bug #4 & #5)
- **Security score aligns with guard** — `calcSecurityScore()` now runs `validateSecurity()` inline and deducts points for findings. 100% security score is no longer possible when guard reports secret detections. (Bug #6)
- **Placeholder/example values not flagged** — Security scanner skips AWS example keys (`AKIAIOSFODNN7EXAMPLE`), HTML `placeholder=` attributes, OpenAPI `example:` blocks, and `password123` test fixtures. (Bug #7)
- **ROADMAP.md matching improved** — TODO-tracking now matches full text + file location context instead of a 30-char substring. (Bug #8)
- **Architecture respects `ignore` array** — Architecture validator filters files through `config.ignore` before building import graph. (Bug #9)

### Changed
- **Constitution v1.0.0 → v1.1.0** — Principle IV updated: validators MAY import shared utility modules for infrastructure (file walking, ignore filtering). Commands MAY compose validator results.
- **Security scoring weights** — Redistributed from 30/20/20/15/15 to 25/15/15/10/10/25 (25 pts now from actual secret scanning).
- **Testing suggestion** — Context-aware: suggests `testPatterns` config instead of "Add tests/ directory" when co-located tests exist.
- **`findColocatedTests()`** — Source roots expanded: `backend/`, `server/` added alongside `src/`, `app/`, `lib/`, `packages/`, `modules/`.

## [0.9.9] - 2026-03-17

### Added — Extension-First Architecture & Spec-Kit Integration Gate

#### Spec-Kit Integration Gate
- **`ensureSpecKit()`** — Runs on every command. Auto-initializes spec-kit when `specify` CLI is available. Shows a prominent yellow-box reminder every time when spec-kit is not installed (persistent, no dismiss).
- **`detectAIAgent(projectDir)`** — Maps 12 filesystem signals to spec-kit `--ai` flag values: `.cursor/` → `cursor-agent`, `.claude/` or `CLAUDE.md` → `claude`, `.gemini/` → `gemini`, `.agents/` → `agy` (Antigravity), `.github/copilot-instructions.md` → `copilot`, `.windsurf/` → `windsurf`, `.codex/` → `codex`, `.roo/` → `roo`, `.amp/` → `amp`, `.kiro/` → `kiro-cli`, `.tabnine/` → `tabnine`. Falls back to `--ai generic` when no agent detected.
- **Strong init push** — `docguard init` now shows a prominent red-bordered box when spec-kit is missing, listing exactly what users miss: 9 AI skills, constitution, SDD workflow, agent detection. Provides both `uv` and `pip` install commands.
- **Guard footer reminder** — `docguard guard` shows a 1-line spec-kit install nudge after results when not initialized.
- **Skill auto-update** — `ensureSkills()` now compares installed SKILL.md `docguard:version` against package version. Automatically overwrites stale skills on DocGuard update.

#### LLM-First Output
- **`detectAgentMode(projectDir)`** — Returns `'llm'` or `'cli'` based on filesystem signals and `.specify/init-options.json`. All adaptive commands check this.
- **`diagnose.mjs`** — All `FIX_INSTRUCTIONS` now include `llmCommand` fields (e.g., `/docguard.fix --doc architecture`). Issue collection propagates `llmCommand` to output. Remediation plan, verification checklist, and debate prompts all adapt to agent mode.
- **`guard.mjs`** — "Next step" hint now shows `/docguard.diagnose` in LLM mode.
- **`init.mjs`** — Next steps show skill commands (`/docguard.guard`, `/docguard.fix`) in LLM mode, CLI commands (`docguard diagnose`) in CLI mode.
- **`setup.mjs`** — Next steps adapt to agent mode.

#### Spec-Kit Skill Chaining
- **`docguard-guard` SKILL.md** — Now chains to `/speckit.specify`, `/speckit.plan`, `/speckit.clarify`, and checks `constitution.md`.
- **`docguard-review` SKILL.md** — Offers spec-kit skills for specification-level issues.
- **`extension.yml`** — Declares `framework: spec-kit` and `specify` as optional tool.

### Fixed
- **`npx docguard guard`** → `npx docguard-cli guard` — The npm package name is `docguard-cli`, not `docguard`. Fixed in `hooks.mjs`, `setup.mjs`, `fix.mjs`, `docguard.mjs` (pre-existing bug).
- **Hardcoded `--ai agy`** → Dynamic `detectAIAgent()` — `init.mjs` and `setup.mjs` no longer hardcode Antigravity as the agent.
- **`llmCommand` never propagated** — `collectIssues()` in `diagnose.mjs` was not copying `llmCommand` from `FIX_INSTRUCTIONS` to issue objects, so LLM-first fix hints silently fell back to CLI commands.
- **Debate prompt not LLM-aware** — `outputDebatePrompt()` now receives `agentMode` and adapts verification commands.
- **Basic-tier checklist hardcoded** — Verification checklist for basic-tier agents now adapts to LLM/CLI mode.
- **Stale "Zero dependencies" doc comments** — Updated 6 files to "Zero NPM runtime dependencies" matching the constitution.
- **Platform-aware `--script`** — `specify init` now uses `--script ps` on Windows, `--script sh` on Unix.

### Changed
- **Constitution** — Principle II amended from "Zero Dependencies" to "Zero NPM Runtime Dependencies" (spec-kit is a framework convention, not a code dependency).
- **SKILL.md metadata** — All 4 skills updated from `0.9.5`/`0.9.8` to `0.9.9`. Added `docguard:version` comment for auto-update mechanism.
- **`ensure-skills.mjs`** — Full rewrite: 6 exports (`ensureSkills`, `ensureSpecKit`, `detectAgentMode`, `detectAIAgent`, `getDetectedAgent`, `isSpecKitAvailable`, `isSpecKitInitialized`).
- **22 files changed**, +567/−203 lines.

## [0.9.6] - 2026-03-14

### Added — Enterprise AI Skills Architecture

#### AI Skills (Spec Kit Extension)
- **4 enterprise-grade SKILL.md files** modeled after spec-kit's AI behavior protocol pattern:
  - `docguard-guard` (155 lines) — 6-step execution with severity triage matrix, structured reporting
  - `docguard-fix` (195 lines) — 7-step research workflow with per-document codebase research, 3-iteration validation loops
  - `docguard-review` (170 lines) — Read-only semantic cross-document analysis with 6 analysis passes
  - `docguard-score` (165 lines) — CDD maturity assessment with ROI-based improvement roadmap
- Skills differ from commands: commands tell agents **what to run**, skills tell agents **how to think, validate, and iterate**

#### Bash Orchestration Scripts
- `common.sh` — Shared utilities (root detection, CLI detection, JSON helpers)
- `docguard-check-docs.sh` — Discover project docs, return JSON inventory with metadata
- `docguard-suggest-fix.sh` — Run guard, parse results, output prioritized fixes as JSON
- `docguard-init-doc.sh` — Initialize canonical doc with metadata header and template

#### Workflow Chaining & Hooks
- All 10 commands upgraded with YAML `handoffs` for workflow chaining (guard → fix → review → score)
- 3 spec-kit workflow hooks: `after_implement` (mandatory guard), `before_tasks` (optional review), `after_tasks` (optional score)
- `extensions.yml` template for spec-kit hook registration

#### Extension Structure
- `extension.yml` updated with `skills`, `scripts`, and `hooks` sections
- Extension README rewritten with complete skills, scripts, hooks, and workflow documentation
- `extensions/` directory now included in npm package (`package.json` files array)

## [0.9.5] - 2026-03-14

### Added — Spec Kit Alignment (Mega Release)

#### Spec Kit Scanner Rewrite
- **Correct file paths**: Now checks `.specify/specs/NNN-feature/spec.md` (v3+ standard) with fallback to legacy `specs/*/spec.md`
- **Constitution detection**: Checks `.specify/memory/constitution.md` (v3+) with fallback to root `constitution.md`
- **Spec quality validation**: Validates mandatory sections (User Scenarios, Requirements, Success Criteria), FR-IDs, SC-IDs per spec-kit spec-template.md
- **Plan quality validation**: Checks for Summary, Technical Context, Project Structure sections
- **Tasks quality validation**: Verifies phased breakdown (Phase 1, 2+) and T-xxx task IDs
- **Informational warning**: Spec-Kit validator now suggests `specify init` when no spec-kit artifacts found (was silent `0/0`)

#### Traceability Enhancement
- **SC-xxx** (Success Criteria) added to requirement ID patterns — aligns with spec-kit SC-001 format
- **T-xxx** (Task IDs) added — recognizes spec-kit T001, T002 task identifiers
- Scans `.specify/specs/` path in addition to legacy `specs/`

#### Slash Commands (Spec Kit Extension)
- New `commands/` directory with 4 AI agent slash commands: `/docguard.guard`, `/docguard.review`, `/docguard.fix`, `/docguard.score`
- Shipped as part of npm package — available via `specify extension add docguard`
- Works with Claude Code, Copilot, Cursor, Gemini, Antigravity, and more

#### REQUIREMENTS.md Template
- New `REQUIREMENTS.md.template` aligned with spec-kit FR-xxx, SC-xxx, Given/When/Then standards
- Added to `docguard init` template catalog (defaultYes: true)

#### Python Support (PyPI)
- `pyproject.toml` and `docguard_cli/wrapper.py` for `pip install docguard-cli`
- Thin Python wrapper delegates to `npx docguard-cli` — requires Node.js 18+
- Python developers can now use `docguard guard`, `docguard score`, etc.

### Fixed
- `speckit.mjs` writeFileSync → safeWrite (backup safety, same as v0.9.4 pattern)

## [0.9.4] - 2026-03-13

### Fixed — Critical: Generate File Safety (Data Loss Prevention)
- **`diagnose --auto` no longer passes `--force` to `generate`**: This was the root cause of silent doc overwriting. `diagnose --auto` now only creates missing files, never overwrites existing ones.
- **`.bak` backup on `--force`**: When `generate --force` is explicitly used, all existing files are backed up as `.bak` before being overwritten. Content is never permanently lost.
- **`--force` warning banner**: Shows how many existing files will be overwritten before proceeding.
- **`safeWrite()` helper**: All 9 write operations in generate now go through a single safety wrapper.

## [0.9.3] - 2026-03-13

### Changed — Prose-Only Extraction Engine (Breaking improvement)
- **`extractProse()` replaces `stripMarkdown()`**: Instead of stripping markdown and measuring residue (where table cells became "146-word sentences"), the new engine identifies and extracts only actual prose paragraphs. Reference docs (mostly tables/code) with <50 words of prose skip readability scoring entirely.
- **Technical vocabulary normalization**: 80+ tech terms (DynamoDB, WebSocket, middleware, TypeScript, etc.) are treated as simple 2-syllable words for Flesch scoring. Known terms don't penalize readability.
- **Markdown-aware sentence detection**: File paths (`src/auth.ts`), version numbers (`v0.9.2`), URLs, and abbreviations (`e.g.`, `i.e.`) no longer cause false sentence splits.
- **Relaxed thresholds for technical docs**: Flesch 30→15, grade 16→18, sentence length 25→30, passive voice 20→25%, negation 15→20%.
- **Impact**: Doc-Quality scores improved from 81% (13/16) to 95% (38/40) on DocGuard itself. API reference docs that scored 0/100 now skip gracefully or score fairly.

## [0.9.2] - 2026-03-13

### Fixed
- **Flesch readability false positives**: Improved `stripMarkdown()` to remove mermaid diagrams, HTML tags, definition-style lines, and lines with >60% special characters. Docs with tables no longer score 0/100.
- **Flesch threshold**: Lowered from 30→20 for technical documentation — developer docs inherently score lower than prose.
- **NUL file on macOS**: `findUnderstandingCli()` used Windows `2>NUL` redirect which created a stray `NUL` file on Mac/Linux. Now uses platform-specific `which`/`where`.
- **Unused import**: Removed `mkdirSync` from `diagnose.mjs` (was imported but never used).

### Verified
- `diagnose` is read-only by default — file creation only happens with explicit `--auto` flag.
- `metrics-consistency` properly reads `.docguardignore` patterns.

## [0.9.1] - 2026-03-13

### Fixed
- **Test detection**: `calcTestingScore` now detects co-located tests in `src/`, `app/`, `lib/`, `packages/`, `modules/` — not just top-level `tests/` directories. Projects using `src/**/__tests__/` or `src/**/*.test.*` patterns now score correctly.
- **Test-spec fallback**: Validator fallback check now scans for co-located test files and checks vitest/jest config presence.
- **Vitest config support**: Score calculation now reads `vitest.config.ts`/`jest.config.ts` include patterns to detect custom test directories.

## [0.9.0] - 2026-03-13

### Added
- **Doc Quality Validator** — 8 deterministic writing quality metrics (passive voice, readability, atomicity, sentence length, negation/conditional load). Inspired by IEEE 830/ISO 29148.
- **Understanding Integration** — Optional deep scan via the [Understanding](https://github.com/Testimonial/understanding) CLI for full 31-metric doc quality analysis. Runs automatically when `understanding` CLI is installed, providing actionable insights alongside DocGuard's native 8 metrics. Credit: Testimonial/understanding project.
- **Spec Kit Integration** — Auto-detects [Spec Kit](https://github.com/github/spec-kit) projects (`.specify/`, `specs/`, `constitution.md`, `memory/`), maps Spec Kit artifacts to CDD canonical docs, and supports `docguard generate --from-speckit` for one-command conversion. Validates spec.md requirement IDs trace to tests. Credit: GitHub Spec Kit framework.
- **Requirement Traceability (V-Model)** — scans docs for requirement IDs (REQ-001, FR-001, US-001, etc.) and validates they trace to test files. Opt-in by convention: just add IDs and DocGuard auto-enforces. Inspired by [spec-kit-v-model](https://github.com/leocamello/spec-kit-v-model) and IEEE 1016.
- **TODO/FIXME Tracking** — detects untracked code annotations and skipped tests without explanation. Inspired by [spec-kit-cleanup](https://github.com/dsrednicki/spec-kit-cleanup).
- **Schema Sync Validator** — detects database models from 7 ORM frameworks (Prisma, Drizzle, TypeORM, Sequelize, Knex, Django, Rails) and validates they're documented in DATA-MODEL.md.
- **`docguard llms` command** — generates `llms.txt` from canonical docs following the [llms.txt standard](https://llmstxt.org/) (Jeremy Howard, Answer.AI, 2024).
- **ALCOA+ Compliance Scoring** — maps existing validators to the 9 FDA data integrity attributes (Attributable, Legible, Contemporaneous, Original, Accurate, Complete, Consistent, Enduring, Available). Always shown in `docguard score` output with per-attribute evidence, gaps, and fix recommendations.
- **`enterprise-ai` profile** — EU AI Act Annex IV compliance profile with stricter freshness (14-day threshold), required DATA-MODEL.md, and Risk Assessment section in SECURITY.md.
- **OpenAPI cross-check** — if route files and an OpenAPI spec exist, validates routes have matching paths in the spec. Warns to re-run spec generator if out of sync.

### Changed
- Validator count: 14 → 18 validators, 108 → 130+ automated checks
- `docguard score` now always shows ALCOA+ compliance breakdown

## [0.8.2] - 2026-03-13

### Added
- **Docs-Coverage Validator** — detects undocumented code features: config files on disk, code-referenced configs (resolve/existsSync calls), source dirs not in ARCHITECTURE.md, README section completeness per Standard README spec.
- **Metadata-Sync Validator** — cross-checks package.json version against extension.yml and markdown file references; context-aware matching (URLs, install commands, YAML only).
- **Metrics-Consistency Validator** — catches stale hardcoded numbers in docs ("92 checks" when actual is 114); requires 2+ digit numbers and negative lookbehind for ratio patterns.
- **`.docguardignore` support** — per-project file exclusions (like `.gitignore`), parsed by `loadIgnorePatterns()` in `shared.mjs`, integrated with Metrics-Consistency and Metadata-Sync validators.

### Fixed
- **Co-located test detection** — `generate` now recursively scans `src/**/__tests__/` and `*.test.*`/`*.spec.*` files; reads `vitest.config.ts`/`jest.config.ts` for custom patterns.
- **Test files as source files** — test files are now filtered out of all source lists (services, routes, models, components, middlewares) before mapping.
- **Diagnose suggest-only** — `diagnose` no longer auto-creates files by default; pass `--auto` to enable auto-fix. Shows actionable suggestions when not in auto mode.
- **Diagnose score cap** — target score in AI prompt now capped at 100 (was showing 105/100).

### Changed
- **Guard checks** — increased from 86 to 114 with 5 new validators (docs-coverage, metadata-sync, metrics-consistency, docs-diff, freshness).
- **Validators** — increased from 9 to 14.

## [0.8.0] - 2026-03-13

### Added
- **Docs-Diff Validator** — New validator checks for entity/route/field drift between code and canonical docs. Integrated into `guard` and `diagnose` runs.
- **File Existence Checks** — `test-spec` validator now verifies that source files and test files referenced in the Source-to-Test Map actually exist on disk (catches stale references).
- **Dynamic Score Suggestions** — Score output now shows specific, AI-actionable suggestions per doc (e.g., "TEST-SPEC.md: missing section: ## Coverage Rules → Run `docguard fix --doc test-spec`") instead of generic advice.
- **Recommended Test Patterns** — TEST-SPEC.md template now includes guidance on config-awareness tests, regression guards, edge cases.
- **Mermaid Diagram** — ARCHITECTURE.md now includes a visual architecture diagram.

### Fixed
- **Scoring: Config-Awareness** — `calcEnvironmentScore` and `calcSecurityScore` now respect `needsEnvExample: false` — CLI projects no longer penalized for missing `.env.example`.
- **Scoring: node:test Recognition** — `calcTestingScore` now checks `.docguard.json` `testFramework` and `package.json` scripts for `node --test`, giving full marks for built-in test runners.
- **Scoring: Fake Bonus Removed** — Removed `docguard:version` metadata bonus from `calcDocQualityScore` — it was inflating scores by awarding points for a non-existent feature.
- **Circular Dependencies** — Extracted `c` (colors) and `PROFILES` into new `cli/shared.mjs`, breaking 14 circular import cycles between `docguard.mjs` and all command files.
- **CI Workflow** — Fixed failing CI by removing deleted `audit` command steps, adding `--force` to interactive `init`, and adding `diagnose` step.

### Changed
- **`audit` command** — Now an alias for `guard` (old `audit.mjs` deleted).
- **Architecture + Security validators** — Enabled by default in `.docguard.json`.
- **Guard checks** — Increased from 52 to 86 with all validators enabled.
- **Test suite** — 30 → 33 tests, including config-awareness and regression guards.

## [0.7.3] - 2026-03-13

### Added
- **Spec-Kit Extension** — DocGuard is now available as a GitHub Spec Kit community extension. 6 commands registered (`guard`, `diagnose`, `score`, `trace`, `generate`, `init`) with `after_tasks` hook for automatic validation. Located in `extensions/spec-kit-docguard/`.

## [0.7.2] - 2026-03-13

### Added
- **Config-aware traceability** — `guard`, `diagnose`, and `trace` now respect `.docguard.json` `requiredFiles.canonical`. Excluded docs are skipped entirely.
- **Orphan detection** — Warns when files exist in `docs-canonical/` but are excluded from config, with actionable cleanup instructions: "Delete them or add to .docguard.json".

### Fixed
- Trace no longer hardcodes all 6 docs — only evaluates what the user's config requires.

## [0.7.1] - 2026-03-13

### Added
- **Traceability Validator** — New `validateTraceability` runs automatically in `guard` and `diagnose`. Checks that each canonical doc (ARCHITECTURE, DATA-MODEL, TEST-SPEC, SECURITY, ENVIRONMENT) has matching source code artifacts. Reports PARTIAL/UNLINKED/MISSING coverage.
- **DocGuard in Generated Tech Stacks** — `docguard generate` now always includes DocGuard in the Documentation Tools table of generated ARCHITECTURE.md.

### Fixed
- **Guard warnings resolved** — TEST-SPEC.md `watch.mjs` partial coverage justified with ISO 29119 §7.2; DRIFT-LOG.md populated with template-string entries.
- **Test file regex** — `.test.mjs` and `.spec.mjs` files now match in traceability and trace commands.
- **51 guard checks** (was 46) — all passing on DocGuard itself.

## [0.7.0] - 2026-03-13

### Added
- **Quality Labels in Guard** — Each validator now displays `[HIGH]`, `[MEDIUM]`, or `[LOW]` quality labels for actionable triage. Inspired by CJE quality stratification (Lopez et al., TRACE, IEEE TMLCN 2026).
- **Standards Citations in Generated Docs** — All 6 generated canonical docs now include a standards reference footer citing the governing industry standard (arc42/C4, ISO 29119, OWASP ASVS, OpenAPI 3.1, 12-Factor App). Inspired by RAG-grounded standards alignment (Lopez et al., AITPG, IEEE TSE 2026).
- **`docguard trace` Command** — New requirements traceability matrix generator. Maps canonical docs ↔ source code ↔ tests with TRACED/PARTIAL/UNLINKED/MISSING coverage signals. Supports `--format json`.
- **`docguard score --signals` Flag** — Multi-signal quality breakdown showing per-signal contribution bars with quality labels. Inspired by CJE composite scoring.
- **`docguard diagnose --debate` Flag** — Multi-perspective AI prompts using three-agent Advocate/Challenger/Synthesizer pattern. Inspired by AITPG multi-agent role specialization and TRACE adversarial debate.
- **Agent-Aware Prompt Complexity** — `diagnose` auto-detects AI agent tier from AGENTS.md and adjusts prompt verbosity (concise for advanced models, step-by-step for smaller models). Inspired by CJE equalizer effect (Lopez et al., TRACE 2026).
- **Research & Academic Credits** — Added full IEEE-style citations for AITPG and TRACE papers, ORCID, and concept attribution table to CONTRIBUTING.md. Added research credits to README.md and academic foundations to PHILOSOPHY.md.

### Changed
- **15 commands total**: added `trace` (alias: `traceability`)
- **Version bump**: 0.6.0 → 0.7.0

## [0.6.0] - 2026-03-13

### Added
- **Doc Tool Detection** — `generate` now detects 8 existing doc tools (OpenAPI, TypeDoc, JSDoc, Storybook, Docusaurus, Mintlify, Redocly, Swagger). Built-in YAML parser for OpenAPI specs (zero deps). Leverages existing tools instead of replacing them.
- **Deep Route Scanning** — Parses actual route definitions from source code across 6 frameworks: Next.js (App Router + Pages Router), Express, Fastify, Hono, Django, FastAPI. OpenAPI-first: uses spec if available, falls back to code scanning.
- **Deep Schema Scanning** — Parses schema definitions from 4 ORMs: Prisma (fields, types, relations, enums), Drizzle, Zod, Mongoose. Generates mermaid ER diagrams automatically.
- **`API-REFERENCE.md` Generator** — New canonical doc generated from deep route scanning. Groups endpoints by resource, shows auth status, handler names, and per-endpoint parameter/response tables.
- **`docguard publish --platform mintlify`** — Scaffolds Mintlify v2 docs from canonical documentation. Generates `docs.json`, `introduction.mdx`, `quickstart.mdx`, and maps all canonical docs to `.mdx` pages with proper frontmatter.
- **AGENTS.md Standard Compliance** — Enhanced AGENTS.md template with Permissions & Guardrails section, Monorepo Support, Safety Rules, and `agents.md` standard tags.
- **Scanner Modules** — New `cli/scanners/` directory with `doc-tools.mjs`, `routes.mjs`, `schemas.mjs`.

### Changed
- **ARCHITECTURE.md** — Now arc42-aligned (all 12 sections: §1-§12) with C4 Model mermaid diagrams (Level 1 Context, Level 2 Container), Runtime View sequence diagrams, Deployment View, and Glossary.
- **DATA-MODEL.md** — Enhanced with field-level detail from ORM parsing (types, required, PK/UK, defaults), relationship tables, enum sections, and auto-generated mermaid ER diagrams.
- **Dynamic Version** — Banner and `--version` now read from `package.json` (no more stale hardcoded version strings).
- **Version bump**: 0.5.2 → 0.6.0
- **14 commands total**: added `publish` (alias: `pub`)

## [0.5.0] - 2026-03-13

### Added
- **`docguard diagnose`** — The AI orchestrator. Chains guard→fix in one command. Runs all validators, maps every failure to an AI-actionable fix prompt, and outputs a complete remediation plan. Three output modes: `text` (default), `json` (for automation), `prompt` (AI-ready). Alias: `dx`.
- **`guard --format json`** — Structured JSON output for CI/CD and AI agents. Includes profile, validator results, and timestamps.
- **Compliance Profiles** — Three presets (`starter`, `standard`, `enterprise`) that adjust required docs and validators. Set via `--profile` flag on init or `"profile"` in `.docguard.json`.
- **`score --tax`** — Documentation tax estimate: tracks doc count, code churn, and outputs estimated weekly maintenance time with LOW/MEDIUM/HIGH rating.
- **`init --profile starter`** — Minimal CDD setup (just ARCHITECTURE.md + CHANGELOG) for side projects.
- **GitHub Actions CI template** — Ships in `templates/ci/github-actions.yml`, ready-to-use workflow.
- **`watch --auto-fix`** — When guard finds issues, auto-outputs AI fix prompts.
- **Init auto-populate** — After creating skeletons, outputs `docguard diagnose` prompt instead of manual instructions.
- **Guard → Diagnose hint** — Guard output now prompts `Run docguard diagnose` when issues exist.

### Changed
- **Guard refactored**: `runGuardInternal()` extracted for reuse by diagnose, CI, and watch (no subprocess needed).
- **CI rewritten**: Uses `runGuardInternal` directly instead of spawning subprocess. Includes profile and validator data in JSON.
- **Watch rewritten**: Uses `runGuardInternal` (no process.exit killing the watcher). Proper debounced re-runs.
- **Version bump**: 0.4.0 → 0.5.0
- **13 commands total**: audit, init, guard, score, diagnose, diff, agents, generate, hooks, badge, ci, fix, watch
- **30 tests** across 17 suites (up from 24/14)

## [0.4.0] - 2026-03-12

### Added
- **`docguard badge`** — Generate shields.io CDD score badges for README (score, type, guarded-by)
- **`docguard ci`** — Single command for CI/CD pipelines (guard + score, JSON output, exit codes)
- `.npmignore` for clean npm publish
- `--threshold <n>` flag for minimum CI score enforcement
- `--fail-on-warning` flag for strict CI mode
- npm publish dry-run in CI workflow on tag push

### Changed
- Score command refactored with `runScoreInternal` for reuse by badge/ci
- CI workflow now runs actual test suite + dogfoods DocGuard on itself
- 10 total commands (audit, init, guard, score, diff, agents, generate, hooks, badge, ci)

## [0.3.0] - 2026-03-12

### Added
- **`docguard hooks`** — Install pre-commit (guard), pre-push (score enforcement), and commit-msg (conventional commits) git hooks
- **GitHub Action** (`action.yml`) — Reusable marketplace action with score thresholds, PR comments, and fail-on-warning support
- **Import analysis** in architecture validator — Builds full import graph, detects circular dependencies (DFS), auto-parses layer boundaries from ARCHITECTURE.md
- **Project type intelligence** — Auto-detect cli/library/webapp/api from package.json
- `.docguard.json` with `projectTypeConfig` (needsE2E, needsEnvVars, etc.)
- 15 real tests covering all commands (node:test)

### Changed
- Architecture validator now auto-detects layer violations from ARCHITECTURE.md (no config needed)
- Validators respect projectTypeConfig — no false positives for CLI tools

### Fixed
- Environment validator no longer warns about .env.example for CLI tools
- Test-spec validator no longer warns about E2E journeys for CLI tools

## [0.2.0] - 2026-03-12

### Added
- **`docguard score`** — Weighted CDD maturity score (0-100) with bar charts, grades A+ through F
- **`docguard diff`** — Compares canonical docs against actual code (routes, entities, env vars)
- **`docguard agents`** — Auto-generates agent-specific config files for Cursor, Copilot, Cline, Windsurf, Claude Code, Gemini
- **`docguard generate`** — Reverse-engineer canonical docs from existing codebase (15+ frameworks, 8+ databases, 6 ORMs)
- **Freshness validator** — Uses git commit history to detect stale documentation
- **Full document type registry** — All 16 CDD document types with required/optional flags and descriptions
- 8 new templates: KNOWN-GOTCHAS, TROUBLESHOOTING, RUNBOOKS, VENDOR-BUGS, CURRENT-STATE, ADR, DEPLOYMENT, ROADMAP

### Fixed
- Diff command false positives — entity extraction no longer picks up table headers

## [0.1.0] - 2026-03-12

### Added
- Initial release of DocGuard CLI
- `docguard audit` — Scan project, report documentation status
- `docguard init` — Initialize CDD docs from professional templates
- `docguard guard` — Validate project against canonical documentation
- 9 validators: structure, doc-sections, docs-sync, drift, changelog, test-spec, environment, security, architecture
- 8 core templates with docguard metadata headers
- Stack-specific configs: Next.js, Fastify, Python, generic
- Zero dependencies — pure Node.js
- GitHub CI workflow (Node 18/20/22 matrix)
- MIT license

### Fixed
- Added missing tests for the `watch` CLI command to verify it runs and reacts properly.
