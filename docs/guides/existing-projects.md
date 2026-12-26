---
title: Existing Projects
parent: Guides
nav_order: 1
---

# Adopting DocGuard in an Existing Project

You do not need complete documentation before DocGuard is useful. Adopt it in
place. Let it read the code, freeze the findings that already exist, gate new
drift in CI, and fix the old findings at your own pace.

This guide takes an existing repository from a clean branch to a first pull
request with the gate on. Each step says what to run, what it writes, and why
the step comes in that order.

> **Do not start with "document everything".** If your first goal is complete,
> accurate documentation for the whole system, adoption becomes a long project
> that blocks the gate. Get a baseline and a passing gate first. Then improve
> the documents that matter for your next change.

## 1. Start from a reviewable baseline

Commit or stash your work and create a branch for the adoption:

```bash
git status            # should be clean
git switch -c adopt-docguard
```

Adoption writes several files at once. On a branch, every file shows up in a
normal code review, and you can drop the branch if you change your mind.

By the end of this guide, you have these files:

| Path | Written by | Commit it? |
|---|---|---|
| `.docguard.json` | `init` | Yes |
| `docs-canonical/`, `docs-implementation/` | `generate --plan --write`, `init` | Yes |
| `AGENTS.md`, `CHANGELOG.md`, `DRIFT-LOG.md` | `init --fix` (skipped when they exist) | Yes |
| `.docguardignore` | `init` (skeleton path) or `init --fix` | Yes |
| `.docguard.baseline.json` (or `.docguard/baseline.json` after `upgrade --consolidate-state`) | `guard --update-baseline`, or `init --baseline` | Yes |
| Agent skills and commands (`.claude/skills/`, `.agent/`, …) | `init` | Yes, if your team shares agent setup |
| `.specify/` | `init`, when the Spec Kit CLI is installed | Yes, if you use Spec Kit |
| `.github/workflows/docguard.yml` | `init --with ci` | Yes |
| `.docguard/` | Most commands (local state: plan cache, score history, fix memory) | No. Its own `.gitignore` ignores everything in it, except the state files that `upgrade --consolidate-state` moves in (see [State files](../configuration.md#state-files)) |

> **Note:** Avoid `--force` on the first run. It overwrites existing files
> (keeping a `.bak` copy). Without it, DocGuard skips files that already exist.

## 2. Install DocGuard

DocGuard needs Node.js 18 or later. Git is optional, but the history-based
checks (freshness, diff suspicion, reference existence) need it. `python3` is
optional. It gives syntax-tree accuracy on Python code.

For a team, pin the version as a dev dependency. Everyone and CI then run the
same release:

```bash
npm install --save-dev docguard-cli
npx docguard-cli --version
```

Or install it globally with `npm i -g docguard-cli`.
[Installation](../installation.md) covers the other channels (PyPI, Homebrew,
Docker, the Spec Kit extension). The rest of this guide writes `docguard`. Use
`npx docguard-cli` if you installed it as a dev dependency.

## 3. Run `init` on the existing code

```bash
docguard init
```

On an existing repository, `init` does three things before it writes anything:

1. **Looks for documents you already have.** If two or more canonical
   docs (architecture, data model, security, and so on) sit together in a
   directory other than `docs-canonical/`, `init` offers to use that directory.
   It records the mapping as `docs.roles` in `.docguard.json`. In a
   non-interactive run it adopts the directory. It never adopts a Spec Kit
   feature folder such as `specs/003-feature/`.
2. **Detects the project type** (`api`, `webapp`, `cli` or `library`) from the
   manifest at the root (`package.json`, `pyproject.toml`, `Cargo.toml`,
   `go.mod`, …). The type decides whether checks such as environment variables
   and database documentation apply. [Configuration](../configuration.md) has
   the detection table, under "Project Type Detection".
3. **Chooses smart mode or the template path.** If the repository has code but
   no canonical docs, `init` switches to smart mode.

### Smart mode (the default for existing code)

Smart mode starts when there are no canonical docs and the repository looks
like it has code: a `cli/`, `src/`, `lib/` or `app/` directory, a
Django `manage.py`, a Python web framework, or ten or more source files at the
top level.

It runs the same scan as `docguard generate --plan` and prints the plan. It
writes **only** `.docguard.json`, with the `standard` profile and the detected
type. It writes no documents. Example output on a small Express service:

```text
🔍 DocGuard Init — Smart Mode
   Detected existing project with code but no canonical docs.
...
  Code-truth surface: 1 modules · 0 test files (0 cases) · 2 endpoints · 0 entities · 0 screens · 2 env vars

  Documents to build (7):
    docs-canonical/ARCHITECTURE.md (3 code section(s), 2 agent task(s))
    docs-canonical/API-REFERENCE.md (1 code section(s), 1 agent task(s))
    ...
  ✅ Created: .docguard.json (profile: standard, type: api, 4 canonical doc(s) from the plan)
```

Any of these flags turns smart mode off and uses the template path:
`--skeleton`, `--profile <p>`, `--skip-prompts`, `--wizard`, `--fix`.

### The template path

The template path writes blank document templates for a profile, plus
`AGENTS.md`, `CHANGELOG.md`, `DRIFT-LOG.md`, `.docguardignore` and
`.docguard.json`. Existing files are skipped.

| Command | Use it when |
|---|---|
| `docguard init` | You want DocGuard to scan first and propose (smart mode) |
| `docguard init --profile cli --skip-prompts` | You already know the profile, and want templates without prompts |
| `docguard init --skeleton` | You want blank templates and no scan |
| `docguard init --wizard` | You want guided, interactive setup |
| `docguard init --fix` | You want any missing required files created from templates, headless |

Smart mode does not create the tracking files or install agent skills. After
step 4, run `docguard init --fix` once. It adds `AGENTS.md`, `CHANGELOG.md`,
`DRIFT-LOG.md`, `.docguardignore` and any missing profile templates. It also
installs DocGuard's skills for your coding agent.

### Spec Kit and scaffolders

If the `specify` CLI (Spec Kit 0.11.2 or later) is on your `PATH`, the template
path also initializes Spec Kit for your coding agent and registers the DocGuard
extension. Pass `--no-spec-kit` to skip that. DocGuard's own agent skills
still install. The `starter` profile skips Spec Kit unless you pass
`--spec-kit`.

`--with <name>` adds optional scaffolders after `init` finishes. Separate names
with commas: `agents`, `hooks`, `ci`, `badge`, `llms`, `publish`. Steps 8 and 9
use `ci` and `hooks`.

## 4. Generate the canonical docs from the code

Preview first:

```bash
docguard generate --plan
```

The plan lists the languages and frameworks it found, the code-truth surface
(modules, test files, endpoints, entities, environment variables), the
documents it would build, and the prose tasks an agent must write. Add
`--format json` for the machine-readable manifest, or `--profile <p>` to
preview the document set of another profile.

Then write the skeleton:

```bash
docguard generate --plan --write
```

Each document is split into marked sections:

```markdown
<!-- docguard:generated true -->

## Environment Variables

<!-- docguard:section id=env-vars source=code -->
| Variable | Required | Default | Source | Description |
| --- | --- | --- | --- | --- |
| `DATABASE_URL` | Yes | — | `src/server.js` | <!-- describe --> |
| `PORT` | No | `3000` | `src/server.js` | <!-- describe --> |
<!-- /docguard:section -->

## Setup Steps

<!-- docguard:section id=setup source=human -->
> **AI task:** Write the Prerequisites and Setup Steps (clone → install → run) for this stack.
<!-- docguard:pending agent writes this section -->
<!-- /docguard:section -->
```

- **`source=code` sections** come from the same scanners `guard` uses: routes,
  entities, environment variables, modules, test files. Each row cites its
  source file. If you run `guard` right after `generate`, it reports nothing
  about DocGuard's own output.
- **`source=human` sections** are prose that needs judgment: what the system
  is for, why the layers exist, how to set it up. DocGuard writes no prose. It
  leaves an AI task in each section. Have your agent write them, and review the
  result like any other change. `docguard diagnose` prints fix prompts for
  every open finding, and `docguard fix --doc <name>` prints the prompt for one
  document. See [AI Integration](../ai-integration.md).

Why this split: a tool refreshes the facts that it can read from code (step 11),
so they stay correct. DocGuard marks the sentences that need a human. It does
not guess them.

`generate --plan --write` also adds the documents it creates to
`requiredFiles.canonical` in `.docguard.json`. You can run it again safely. It
inserts missing sections and refreshes unpinned code sections. It never
replaces prose in a `source=human` section, and it keeps a `.bak` of any
document you edited.

> **Note:** `guard` does not report a `docguard:pending` placeholder. To list
> the prose still owed, search for the marker:
> `grep -rn "docguard:pending" docs-canonical docs-implementation`.

> **Note:** If your documents live somewhere else and you mapped them with
> `docs.roles`, DocGuard writes into a mapped document only inside one
> `source=code` section you added to it. The rules are in
> [Configuration](../configuration.md), under "Existing documentation layouts".

Plain `docguard generate` (without `--plan`) also exists. It writes pre-filled
documents in one step, and `--force` overwrites existing ones with a `.bak`
copy. This guide uses `--plan` because you see the plan before DocGuard writes
anything.

How much DocGuard can read depends on the language. DocGuard reads JavaScript,
TypeScript and Python with a syntax tree. It reads Go, Java, Kotlin, Ruby,
Rust, PHP and C# by pattern, and reports the result as partial.
[Languages](../reference/languages.md) has the detail for each language.

## 5. Run `guard` and read the findings

```bash
docguard guard
```

Guard prints one line per validator, then each finding with its code, message
and suggested fix:

```text
  ⚠️  Traceability [MEDIUM]  3/4 checks passed
     ⚠ [TRC002] TEST-SPEC.md — exists but no matching source code found (unlinked doc)
       → Link a source file explicitly with a header annotation if the code lives in a non-standard location
         // @doc TEST-SPEC.md
  ...
  ❌ FAIL — 29/37 passed, 3 blocking issue(s), 6 warning(s)
  8 to fix · 1 to review (fix = DocGuard names the correction; review = the judgment is yours)
  Check coverage: 12 of 31 validator(s) checked · 2 disabled · 19 no matches
```

How to work through a first run:

1. **Fix the structural errors first.** Missing required files (STR001,
   STR002) block the gate, and the fix is mechanical. `docguard init --fix`
   creates them from templates.
2. **Then the "to fix" findings.** DocGuard names the correction.
   `docguard diagnose` turns them into prompts for your agent.
3. **Then judge the "to review" findings.** These are signals, such as a
   document that many commits have passed since its last review. The right
   answer can be "checked, still correct".
4. **Look up any code you do not recognize** with `docguard explain <CODE>`, or
   in the [finding reference](../reference/findings.md).

The "Check coverage" line says how many validators checked something. A
validator with "no matches" found nothing to check. That is not the same as
passing.

Guard exits `0` on pass, `1` on blocking errors, `2` on warnings only, `3` on
errors when the project has no `.docguard.json`, and `4` when a check that
applies to the project examined nothing (strict). [Troubleshooting](troubleshooting.md)
explains every exit code and the five fields on each finding. The
[Commands Reference](../commands.md) lists every command and flag.

You do not need to fix everything now. Fix what is cheap, then freeze the rest.

## 6. Freeze the existing findings with a baseline

```bash
docguard guard --update-baseline
git add .docguard.baseline.json
```

This writes `.docguard.baseline.json` at the repository root. (On a new
project, `docguard init --baseline` does the same step right after setup. It
writes nothing when a check failed to run, and tells you to run
`guard --update-baseline` once the project is healthy. Run
[`docguard upgrade --consolidate-state --write`](../commands.md#docguard-upgrade)
to move the file to `.docguard/baseline.json`.) From then on,
`guard`, `ci` and `report` suppress the frozen findings and gate only new ones.
The baseline covers errors and warnings alike.

Why now: the gate you turn on in step 8 should block new drift from the first
day. It should not fail every pull request on findings that predate the
adoption.

DocGuard fingerprints each finding by these parts:

- its code;
- its file path, without the line number;
- its message, with every number masked.

Line changes and changing counts ("13 commits since…") therefore do not break
the match. Each fingerprint also stores how many times the finding occurred.
Freezing one instance suppresses one. DocGuard reports a second instance of the
same finding in the same file.

DocGuard always shows the suppression:

```text
  📋 8 pre-existing finding(s) suppressed by .docguard.baseline.json — 8 warning (--no-baseline to show)
     baseline is 0 day(s) old; 8 still suppressed.
```

`guard --format json` carries the same facts in `baselineSuppressed`,
`baselineBySeverity`, `baselineStillFiring`, `baselineStale` and
`baselineAgeDays`.

| To | Run |
|---|---|
| See everything, ignoring the baseline once | `docguard guard --no-baseline` |
| Ignore the baseline permanently | Set `"baseline": false` in `.docguard.json` |
| Drop entries for findings you fixed | `docguard guard --update-baseline` |

> **Note:** Re-freezing captures everything that fires at that moment,
> including new findings. Run `docguard guard --no-baseline` and read the list
> before you re-freeze.

> **Note:** `--update-baseline` cannot be combined with `--changed-only`, and
> exits `1` if you try. The baseline must freeze the full validator set.

The baseline does not change `docguard score`. [Configuration](../configuration.md)
has more detail, under "Adoption baseline".

## 7. Choose a profile and plan when to graduate

A profile sets which documents are required and which validators run.

| Profile | Required canonical docs | Use it for |
|---|---|---|
| `starter` | `ARCHITECTURE.md` | Side projects and prototypes. Turns off drift, architecture, test-spec, security, environment and freshness checks |
| `standard` (default) | `ARCHITECTURE.md`, `DATA-MODEL.md`, `SECURITY.md`, `TEST-SPEC.md`, `ENVIRONMENT.md` | Team projects. Architecture (import graph) and security (secrets) checks are off |
| `cli` | `ARCHITECTURE.md`, `TEST-SPEC.md`, `SECURITY.md`, `ENVIRONMENT.md` | Command-line tools: no HTTP API or database assumed |
| `library` | `ARCHITECTURE.md`, `API-REFERENCE.md`, `TEST-SPEC.md` | Packages with a public API and no server or database |
| `enterprise` | The `standard` set | Regulated or critical systems. Every validator on, including architecture and security |

Every profile also requires an agent file (`AGENTS.md` or `CLAUDE.md`),
`CHANGELOG.md` and `DRIFT-LOG.md`.

Smart mode writes `standard`. To choose another profile at the start, run
`docguard init --profile <p> --skip-prompts` instead of plain `init`, then
step 4. `generate --plan --write` fills the code sections into the templates of
the profile.

> **Note:** Settings in `.docguard.json` override the profile. `init` writes an
> explicit `validators` block and a `requiredFiles.canonical` list, so changing
> `"profile"` alone does not change what those keys already set. When you
> graduate (for example from `standard` to `enterprise`), edit `validators` and
> `requiredFiles.canonical` as well. Then run `docguard guard` to see the
> effect.

When a validator does not apply to your project, declare that. Do not switch it
off. For example, add this line to a canonical document or to `AGENTS.md`:

```markdown
<!-- docguard:validator testSpec n/a — POC, no automated tests yet -->
```

The validator then shows as `N/A` with your reason, in the repository. It does
not disappear silently. To soften one noisy finding code without turning off
its validator, set `"findingSeverity": { "<CODE>": "low" }`. The finding stays
visible but never fails the build.

`docguard score --tax` estimates the weekly maintenance cost of the current
profile. See [Profiles](../profiles.md) and [Configuration](../configuration.md).

## 8. Turn on CI

Pick one of the two options below. Both need the full git history for the
history-based checks.

**Option A: the GitHub Action.**

> Replace `X.Y.Z` with the release you pin; [Installation](../installation.md) shows how to find the latest.

```yaml
name: DocGuard
on: [pull_request, push]
permissions: { contents: read, pull-requests: write }
jobs:
  docguard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - uses: raccioly/docguard@vX.Y.Z
        with:
          command: guard
```

The action installs the `docguard-cli` version it was released with. Pinning the
action therefore pins the CLI. On warnings it prints a `::warning` and passes.
Set `fail-on-warning: 'true'` to fail instead. On pull requests it adds inline
annotations and a sticky comment by default (the comment needs
`pull-requests: write`).

**Option B: a generated workflow.**

```bash
docguard init --with ci --skip-prompts
```

This writes `.github/workflows/docguard.yml`. The workflow installs a pinned CLI
and runs `docguard ci --format json --threshold 70 --no-history`. The job exits
with the exit code of `ci`, so warnings (exit `2`) fail it, and so do errors.

> **Note:** `--threshold` compares the score from `docguard score`, which the
> baseline does not change. Run `docguard score` first and set the threshold at
> or below today's number, or the first run fails.

Start lenient: block on errors only, and treat warnings as information. Once
the baseline has shrunk, add `fail-on-warning` (Action) or
`--fail-on-warning` (`docguard ci`). [CI](ci.md) covers GitLab, Jenkins, Azure
DevOps and other CI systems.

## 9. Add local Git hooks (optional)

Hooks catch drift before it reaches a pull request.

```bash
docguard init --with hooks --skip-prompts                    # all three hooks
docguard init --with hooks --type pre-commit --skip-prompts  # one hook
```

| Hook | What it runs | Blocks when |
|---|---|---|
| `pre-commit` | `docguard guard` | Guard exits `1`. Warnings (`2`) and a project with no `.docguard.json` (`3`) are allowed through |
| `pre-push` | `docguard score --format json` | The score is under 60, or the command fails |
| `commit-msg` | A conventional-commit format check | The message does not match |

`--skip-prompts` matters on an adopted project. Without it, `init` asks the
document questions again before it installs the hook. Skip a hook for one
commit with `git commit --no-verify`.

If your repository uses husky, lefthook or simple-git-hooks, DocGuard does not
overwrite the dispatcher of the manager. It prints where to add the command
instead: `npx docguard-cli guard --changed-only --warnings-exit-zero` for
pre-commit and `npx docguard-cli ci --warnings-exit-zero` for pre-push.
`--changed-only` runs a smaller, fast validator set on the changes you are about
to commit, on the last commit when nothing is pending, or on the files changed
since `--since <ref>`. `--warnings-exit-zero` makes warnings exit 0, so
they do not block. Without it, a hook treats exit 2 as a failure. Both `guard`
and `ci` accept the flag.

The [pre-commit](https://pre-commit.com) framework is also supported, with the
`docguard-guard` (changed-only) and `docguard-guard-full` (pre-push) hook IDs:

```yaml
repos:
  - repo: https://github.com/raccioly/docguard
    rev: vX.Y.Z
    hooks: [{ id: docguard-guard }]
```

## 10. If you use Spec Kit

The advice of Spec Kit for existing projects applies here too: write a spec for
the next bounded change, not for the whole system. DocGuard adds two things for
existing code.

**As-built specs for areas that have none.** For one directory, DocGuard
proposes a spec built from facts it can read without a model: routes,
exported JavaScript and TypeScript symbols, environment variables read, and
data entities.

```bash
docguard generate --spec src/billing            # preview the candidates
docguard generate --spec src/billing --write    # create and register the spec
```

Each fact becomes one `FR-NNN` candidate, with a `docguard:fact` marker and the
file and line it came from. DocGuard writes no requirement prose. Every
statement is a task for your agent. `--write` creates the spec in the next free
feature directory (`specs/NNN-as-built-src-billing/spec.md`) and registers it
in `.docguard-specs.json` with origin `as_built`. From then on, guard's SPR007
reports facts under that path that the spec neither covers nor lists as out of
scope.

Do this for an area you are about to change. Do not do it for every directory up
front.

**The spec registry.** `docguard specs --write` refreshes the observed
evidence in `.docguard-specs.json` and keeps your reviewed fields. Add
`docguard specs --check` to CI. It exits `2` when the committed registry is
missing, stale or inconsistent.

[Spec Kit](spec-kit.md) covers the extension hooks, the lifecycle commands
(`specs approve`, `specs complete`) and the spec-first gate.

## 11. Decide how the documentation will age

After the first pull request, agree on how each kind of document stays current.

| Kind of content | Keeps current through | Commands |
|---|---|---|
| Code-truth sections (`source=code`) | Regenerated from the scanners | `docguard sync` previews; `docguard sync --write` applies; `--since <ref>` limits it to sections whose sources changed |
| Prose that describes specific code | A recorded review, re-opened when that code changes | Add `covers="src/pricing.mjs#discount"` to the section marker, then `docguard review --accept <doc>#<id> --reason "<what you checked>"`. Guard reports DLK001 when the covered code changes |
| Other prose | Freshness review signals (FRS findings) | Review the document, then record the date with `<!-- docguard:last-reviewed YYYY-MM-DD -->` under its first heading |
| Records of past decisions | Marked historical, so currentness checks skip them | `<!-- docguard:status historical -->` |
| Documents nobody should load anymore | Retired from active agent context, recoverable from git | `docguard retire --plan`, then `docguard retire --write --path <doc> --reason "<why>"` |

`docguard review --suggest <doc>` proposes `covers=` values from the paths a
document already mentions. Its suggestions have low confidence, and it never
writes. [Doc Sections](../doc-sections.md) shows the section-marker syntax.

Finally, schedule the baseline burn-down. The guard output reports how many
baselined findings no longer occur. When that count is not zero, review with
`--no-baseline` and re-freeze.

## What the first pull request contains

- `.docguard.json` with the profile and validators you chose.
- The canonical docs, with code-truth sections filled and prose written by your
  agent and reviewed by you (or still marked `docguard:pending`, if you chose
  to merge the skeleton first).
- `AGENTS.md`, `CHANGELOG.md`, `DRIFT-LOG.md`, `.docguardignore`.
- `.docguard.baseline.json`.
- The CI workflow, and optionally hooks configuration and agent skills.

`docguard guard` passes on the branch, and new drift fails the gate from the
next pull request on.

## Next steps

- [CI](ci.md): other CI systems, SARIF and JUnit output.
- [Spec Kit](spec-kit.md): the full spec lifecycle.
- [Monorepos](monorepo.md): several packages in one repository.
- [Troubleshooting](troubleshooting.md): exit codes, false positives, partial
  coverage.
