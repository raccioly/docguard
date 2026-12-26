---
title: Commands
parent: Reference
nav_order: 1
---

# Commands Reference

DocGuard CLI — one pinned runtime dependency (`@babel/parser`, optional-load); Node.js 18+. See `package.json` for the current version.

`docguard --help` lists all 29 commands in four sections. The sections are the Daily 5 (`init`, `guard`, `diff`, `sync`, `score`), Everyday Fix & AI Tools, AI Navigation & Diagnostics, and Enterprise Governance & Lifecycle. `docguard <command> --help` prints the page for that command. The legacy forms `agents`, `hooks`, `badge`, `llms`, `publish`, `setup` and `impact` still run with a deprecation warning (see [Deprecated forms](#deprecated-forms)). Exit codes are in [Exit codes](#exit-codes).

## The AI Loop

```
diagnose (identify + fix)  →  AI executes  →  guard (verify)
```

`diagnose` is the primary command. `guard` is the CI gate. Repeat the loop until `guard` exits 0. (The `dx` alias was removed in v0.20.)

---

## Primary Commands

### `docguard diagnose`

**The AI orchestrator.** Runs all validators, maps every failure to an AI fix prompt, outputs a remediation plan.

```bash
npx docguard-cli diagnose                # Human-readable remediation plan
npx docguard-cli diagnose --format json  # Structured for automation
npx docguard-cli diagnose --format prompt # Raw AI prompt (all issues combined)
```

**JSON output includes:**
- `issues[]` — severity, validator, message, fix command
- `fixCommands[]` — unique commands to run
- `score` — current CDD maturity score
- `grade` — letter grade (A+ to F)

### `docguard guard`

**Identify issues.** Validate project against canonical docs. Use for CI gates and pre-commit hooks.

```bash
npx docguard-cli guard                   # Text output
npx docguard-cli guard --format json     # Structured JSON (the stable agent contract)
npx docguard-cli guard --format json --compact   # Each fact once (what the MCP tool returns by default)
npx docguard-cli guard --format sarif    # SARIF 2.1.0 for GitHub Code Scanning
npx docguard-cli guard --format junit    # JUnit XML for GitLab/Jenkins/Azure DevOps
npx docguard-cli guard --update-baseline # Freeze current findings (brownfield adoption)
npx docguard-cli guard --no-baseline     # Ignore the committed baseline this run
npx docguard-cli guard --fail-on-inconclusive  # Exit 4 when a check could not decide
npx docguard-cli guard --fail-on-warning       # Exit 1 when there is any warning
npx docguard-cli guard --warnings-exit-zero    # Exit 0 instead of 2 on advisory warnings
```

**Enforcement mode (spec 097).** The default is `strict`. The first line of the summary states the mode (`strict` or `standard`) and whether it came from `"enforcement"` in `.docguard.json` or from the default. Under `strict`, a validator that applies to the project and examined nothing, for a reason the project can resolve, exits 4. This is the default for a project that has not chosen a mode. `"enforcement": "standard"` restores the earlier exit codes. The **Adopt** block (printed with `--quiet` too) lists each one with its cause and fix. It also gives the baseline command, the waiver form and the key for the lower mode. DocGuard lists a partial result and a layout it does not read after it, under "DocGuard could not read". They leave the exit code alone. Under `strict`, a possible secret in product code (SEC001 to SEC006) fails by default. Set `"enforcement": { "mode": "strict", "productSecrets": "warn" }` to make those warnings. Under `strict`, a `"validators": { "<key>": false }` entry does not switch a validator off: use a reasoned waiver or `"enforcement": "standard"`. See [Configuration](configuration.md#enforcement-mode) and [Upgrading to Strict](upgrading-to-strict.md).

**Adoption baseline:** on a legacy repo, `--update-baseline` writes
`.docguard.baseline.json` (commit it; after `upgrade --consolidate-state` it is `.docguard/baseline.json`, see [State files](configuration.md#state-files)). From then on guard/ci suppress those
frozen findings — visibly — and gate only new drift. Fingerprints are stable
across line-number churn and volatile counts, so the baseline doesn't rot.

```bash
npx docguard-cli guard --verbose         # Show all check details
npx docguard-cli guard --changed-only    # Pre-commit lite mode (fast subset)
```

**Exit codes:** `0` pass, `1` errors, `2` warnings only, `3` errors with no `.docguard.json`, `4` strict.

| Code | Meaning |
|------|---------|
| `0` | Pass. Also warnings only, when `--warnings-exit-zero` (or `enforcement.warningsExitZero`) is set. |
| `1` | Errors. Also any warning with `--fail-on-warning`, and an invalid flag combination such as `--update-baseline --changed-only`. |
| `2` | Warnings only. |
| `3` | Errors in a project with no `.docguard.json`: DocGuard is not adopted there, so a Git hook can tell "not initialized" from "failed". Run `docguard init`. |
| `4` | Under `strict`, a check that applies examined nothing. Also a check that could not decide, with `--fail-on-inconclusive` or `requiredChecks`. It outranks warnings, so a pipeline that tolerates `2` still stops. |

Errors win over every other code. Smart-mode `init` on an existing codebase writes the `.docguard.json` it inferred. `docguard ci` exits only `0`, `1` or `2` (see [`docguard ci`](#docguard-ci)). The same table is under [Exit codes](#exit-codes).

With `--format json|sarif|junit`, stdout is only the artifact. The
`--changed-only` note ("N file(s) changed since HEAD~1") goes to stderr in those
formats.

**What `--changed-only` compares.** With `--since <ref>`, it compares `<ref>` with
`HEAD`. Without it, when a tracked file differs from `HEAD` (staged or not), it
compares `HEAD` with the working tree, so a pre-commit hook checks the commit you
are making. When no tracked file differs, it compares `HEAD~1` with `HEAD`. In CI,
pass `--since`: a build step that changes a tracked file would otherwise change
the range.

When issues are found, guard outputs: `Run docguard diagnose to get AI fix prompts.`

**JSON output includes:**
```json
{
  "project": "my-app",
  "profile": "standard",
  "status": "WARN",
  "exitCode": 2,
  "outcome": "warnings",
  "blockedBy": [],
  "enforcement": { "mode": "strict", "asOf": null, "source": "default" },
  "passed": 37,
  "total": 40,
  "findings": [
    { "code": "ENV003", "severity": "warn", "message": "…", "location": "docs-canonical/ENVIRONMENT.md", "suggestion": { "kind": "fix", "text": "…" } }
  ],
  "nextStep": "docguard diagnose",
  "coverage": { "canonical": 5, "tracked": 40, "ignored": 10, "unclassified": [] },
  "checkCoverage": { "counts": { "checked": 30, "not-applicable": 8 }, "limitations": [] },
  "semanticClaims": { "count": 12 },
  "validators": [
    { "name": "Structure", "status": "pass", "passed": 8, "total": 8, "errors": [], "warnings": [] }
  ],
  "precisionEvidence": {
    "measures": "benchmark-precision",
    "caveat": "Benchmark precision on a deliberately balanced corpus …",
    "minN": 5,
    "source": { "toolVersion": "0.41.7", "runningVersion": "0.41.7", "matchesRunningVersion": true, "reviewStatus": "reviewed", "reviewedAt": "2026-09-18" },
    "coverage": { "codesInRun": 3, "measured": 1, "notMeasured": 2, "quotable": 1 },
    "codes": {
      "SEC005": { "status": "measured", "precision": 1, "precisionDenominator": 5, "precisionInterval": [0.565509, 1], "quotable": true },
      "ENV003": { "status": "not-measured", "reason": "No benchmark case exercises this finding code, …" }
    }
  }
}
```

Gate on `exitCode` and `outcome` (`pass`, `warnings`, `errors`, `not-initialized`, `unexamined`, `undecided`), not on `status` or raw counts. `blockedBy` lists every cause that blocks the run. `enforcement` names the mode and where it came from. `checkCoverage` counts how many checks ran, did not apply or could not run. Most codes report `not-measured`. DocGuard defines far more finding codes than its corpus measures. A code never inherits another code's precision just because they share a validator. `docguard explain <CODE>` prints the same evidence in prose.

Every finding carries a stable code — `docguard explain <CODE>` for its
contract, `// docguard:ignore <CODE>` to suppress a false positive at the site.

### `docguard score`

**CDD maturity score** (0-100) with category breakdown.

```bash
npx docguard-cli score                   # Visual bar chart
npx docguard-cli score --format json     # Structured JSON
npx docguard-cli score --tax             # Documentation tax estimate
npx docguard-cli score --dora            # DORA documentation-quality and AI-capability evidence
npx docguard-cli score --alcoa           # Full ALCOA+ data integrity table
```

By default `score` prints a one-line ALCOA+ summary. `--alcoa` (or `"profile": "enterprise"`) prints the full table. The `alcoa` fields stay in the `--format json` output, in `report` and in the MCP score tool.

**`--dora`** maps facts DocGuard already computes onto [DORA's documentation
quality capability](https://dora.dev/capabilities/documentation-quality/) and
its AI Capabilities Model (spec 092). The view is display-only, like ALCOA+,
and never changes the CDD score, the grade or the exit code. DORA measures
these with a survey; this is the repository evidence beside that survey, not a
replacement for it.

Each of DORA's eight documentation items gets a 0–100 score, or `n/a` with a
reason. Each is labeled by how it is measured:

- `deterministic`: read from code and docs.
- `proxy`: a stand-in. Understandability uses Doc Quality; incident use is
  whether a runbook exists.
- `survey-only`: not observable in a repository.

The AI capabilities cover four things a repository can show:

- **A clear AI stance**: agent rules in `AGENTS.md`.
- **AI-accessible data**: Agent Readability and fact accuracy, an MCP server,
  and agent instructions that point at superseded docs.
- **Strong version control**: code, configuration and build scripts tracked
  in git.
- **Small batches**: in the last 90 days, the median files per commit and the
  share of commits over 20 files.

Three capabilities are `survey-only`: user-centric focus, a healthy data
ecosystem and a quality internal platform. With `--format json` the view is the
`dora` key, described by `schemas/docguard-dora.schema.json`. Without `--dora`
the key is absent.

**`--tax` output:**
```
📋 Documentation Tax Estimate
─────────────────────────────────
Tracked docs:        7 files
Active profile:      standard
Est. maintenance:    ~5 min/week
Tax-to-value ratio:  LOW
```

**Grades:** A+ (95+), A (80+), B (65+), C (50+), D (30+), F (<30)

---

## Setup Commands

### `docguard init`

**Initialize CDD documentation** from templates.

```bash
npx docguard-cli init                           # Full CDD (standard profile)
npx docguard-cli init --profile starter         # Minimal: ARCHITECTURE + CHANGELOG
npx docguard-cli init --profile enterprise      # Everything + strict validators
npx docguard-cli init --dir /path/to/project    # Specify directory
npx docguard-cli init --skip-prompts            # No AI prompt output
npx docguard-cli init --enforcement standard    # Write the lower mode into .docguard.json
npx docguard-cli init --write                   # Smart scan: write the canonical docs it found
npx docguard-cli init --write --baseline        # ...and freeze today's findings into a baseline
npx docguard-cli init --yes                     # No prompts (alias: -y, --skip-prompts)
npx docguard-cli init --with ci                 # Add one scaffolder
```

- `--yes` (`-y`) is an alias of `--skip-prompts`. It creates the profile defaults and asks nothing.
- With the smart scan, `--write` writes the scanned canonical docs plus a starter `CHANGELOG.md` and `DRIFT-LOG.md` on day one.
- `--baseline` freezes the findings that already exist, so only new drift fails. It writes nothing when a check could not read part of the project (a coverage gap), because findings would be missing from the baseline. Run `docguard guard --update-baseline` once the run is healthy. An existing baseline is kept unless you pass `--force`.
- `--with <name>` adds one optional scaffolder: `agents`, `hooks`, `ci`, `badge`, `llms`, `publish` or `glossary`. `--with glossary` writes a starter `docs/GLOSSARY.md`, and `init` writes one anyway when the project has none. It never overwrites an existing glossary.
- New projects write the root state file names (`.docguard-specs.json` and the others). `docguard upgrade --consolidate-state` moves them into `.docguard/`. See [State files](configuration.md#state-files).

`init` writes no `enforcement` key by default, which means the strict default.
`--enforcement strict|standard` writes the key; the interactive setup asks once
and writes it only for the non-default answer. The closing text states the mode.
Init never writes configuration that switches a validator off.

**Language.** Each heading `init` writes that the label registry knows carries its id marker on the next line (`<!-- docguard:heading tech-stack -->`). Suppose `.docguard.json` already sets `docs.language` to `pt` or `es`. Then the heading text is the first built-in alias (`## Stack tecnológica`, `## Stack tecnológico`), and the new `CHANGELOG.md` starts with `## [Não lançado]` or `## [Sin publicar]`. Any other language keeps the English heading and the marker. `init` skips a document that already exists and never rewrites it. See [Documents in other languages](languages.md).

**Profiles:**

| Profile | Docs Created | Validators |
|---------|-------------|------------|
| `starter` | ARCHITECTURE, CHANGELOG, AGENTS, DRIFT-LOG | structure, docsSync, changelog |
| `standard` | All 5 canonical + tracking | Most validators (default) |
| `cli` | ARCHITECTURE, TEST-SPEC, SECURITY, ENVIRONMENT (no HTTP API or database docs) | The standard set |
| `library` | ARCHITECTURE, API-REFERENCE, TEST-SPEC (no HTTP or database docs) | The standard set |
| `enterprise` | All docs | All validators + freshness |

Under the default `strict` enforcement every registered validator runs, whatever the profile says. See [Profiles](profiles.md).

**Spec Kit** (`specify` ≥ 0.11.2 on PATH):

```bash
npx docguard-cli init --no-spec-kit             # Skip Spec Kit: no specify call, no .specify/
npx docguard-cli init --profile starter --spec-kit   # Starter skips Spec Kit unless asked
```

- `init` initializes Spec Kit for the detected agent, registers the packaged
  extension, and re-registers it (`specify extension add <dir> --dev --force`)
  when the registered version differs from this CLI's. A disabled registration
  is left disabled.
- For Spec Kit's `generic` integration, which registers no extension
  commands, `init` writes the `speckit.docguard.*` commands into the generic
  commands directory.
- DocGuard prints "Workflow hooks active" only after every mandatory hook in `.specify/extensions.yml` resolves to a command file. Otherwise it lists each missing hook and its expected path.
- DocGuard's own skills go to the agent's skills directory (`.claude/skills/` for Claude Code). They go to `.agent/` for `generic` or an unknown agent, and nowhere for a commands-only integration. `--no-spec-kit` still installs them.
- The summary counts DocGuard's files, the agent files it installed, and the
  files `specify` wrote, each one by one.

### `docguard demo`

**A 30 second tour with no setup.** It copies a small sample project (a payments API with planned documentation drift) to a temporary directory, runs `guard` and `score` on it, explains each finding, and deletes the copy. It does not touch your project.

```bash
npx docguard-cli demo
```

### `docguard upgrade`

**Check the CLI, the `.docguard.json` schema and the installed agent files.** It does three jobs: it checks npm for a newer DocGuard release, it checks whether the `.docguard.json` schema is behind the CLI, and it moves legacy state files into `.docguard/`.

```bash
npx docguard-cli upgrade                          # Report only; writes nothing; contacts npm
npx docguard-cli upgrade --check-only             # Same, exit 1 when the CLI or the schema is behind (CI)
npx docguard-cli upgrade --apply --schema-only    # Migrate .docguard.json only: offline, installs nothing
npx docguard-cli upgrade --apply                  # npm install -g docguard-cli@latest if newer, migrate, refresh agent files
npx docguard-cli upgrade --apply --pr             # Open a team-wide PR with the schema migration
npx docguard-cli upgrade --consolidate-state          # Dry run: list the state files it would move
npx docguard-cli upgrade --consolidate-state --write  # Move them into .docguard/
```

`--apply` alone installs the newer release globally. Guard's "schema is behind" note suggests `--apply --schema-only`, which never contacts npm.

The report also states what the `strict` default changes for this project. It lists the validators that now fail because they apply and examined nothing (cause and fix). It lists the findings that fail the build by code. It also lists the items DocGuard could not read (reported, not failing). Last, it gives the three ways forward in order: fix or declare, waive with a reason, an owner and an expiry, or set `"enforcement": "standard"`. That part is read-only and runs offline. See [Upgrading to Strict](upgrading-to-strict.md).

`upgrade --apply` refreshes agent files the way `init` installs them. It replaces DocGuard's skills and commands that differ from this CLI's copies, and a Spec Kit extension registered at another version. Suppose the same run installs a newer CLI globally. The running process still holds the old files, so it skips the refresh and asks you to run `docguard upgrade --apply` (or `docguard init`) again.

**`--consolidate-state`** moves the legacy root files (`.docguard-specs.json`, `.docguard.baseline.json` and the others in the [State files table](configuration.md#state-files)) into `.docguard/`. Without `--write` it is a dry run. It skips a file that is a symlink and a file whose `.docguard/` target already exists, and it says why. With `--write` it also un-ignores the moved files in `.docguard/.gitignore` and changes the `merge=union` rule of the anchor lock in `.gitattributes`. Readers prefer the `.docguard/` name and fall back to the root name, so a project works before and after the move. Commit the moved files.

### `docguard generate`

**Reverse-engineer docs from existing code.** Scans your codebase and creates pre-filled documentation.

```bash
npx docguard-cli generate
npx docguard-cli generate --dir ./my-project
npx docguard-cli generate --doc security    # one document only
```

`--doc <name>` generates only that document: `architecture`, `api-reference`, `data-model`, `environment`, `test-spec` or `security`. An unknown name exits 1 and lists the names.

**Detects:** Next.js, React, Vue, Angular, Express, Fastify, Hono, Koa, NestJS, Cloudflare Workers, Cloudflare Pages, Django, FastAPI, SvelteKit, and more.

The same scanners that `guard` and `diff` use read back what `generate` writes. So running them straight after `generate` reports nothing about DocGuard's own output:

- Routes, entities, the tech stack, test files, source modules and environment
  variables come from the checks' own scanners. Environment variables are one
  set: `.env.example`/`.env.template` plus the names read in code. A variable
  read with a default is Required "No" and shows the default. Setup steps
  mention `.env.example` only when it exists.
- Each generated table cites the source file behind each row, which is what
  links the doc to code for TRC002.
- `generate` writes the id marker under each required heading of the documents it creates. It uses the language of `docs.language` when it has a built-in set (see [Documents in other languages](languages.md)). A document that exists is left alone unless `--force` is given. `generate --plan --write` and `generate --spec` do the same for the headings they write.
- `generate --plan --write` writes an H2 heading for each section it creates. If the document already has a heading for it (the init template's `## Tech Stack`), it puts the section under that heading. The structure checks then find their sections.
- Re-running `generate --plan --write` only inserts missing sections and refreshes unpinned code sections. It never replaces prose in a `source=human` section and skips `pinned` sections. A document that DocGuard wrote (marked `docguard:generated true`, or an init template nobody edited) gets no `.bak` when every byte outside its code sections is unchanged. Your own documents, and any other change, keep their `.bak`. A later write adds a timestamped copy (`<file>.<timestamp>.bak`) only when it would replace content that neither `HEAD` nor another copy holds. DocGuard never deletes a backup.

#### What the JS/TS scanners read

- **Routes**:
  - `app.get('/x', …)` and `router.route('/x').get(…).post(…)` chains. Paths can be built from `const` strings in the same file, or imported from another project file (`import { USERS_PATH }`, `const { PREFIX } = require(…)`, `cfg.PREFIX` from `module.exports = { PREFIX: '/api' }`);
  - mount prefixes from `app.use('/api', router)`, including routers imported through a `tsconfig`/`jsconfig` path alias (`@/routes`). It also reads prefixes built from `const` strings in the same file or imported from another (`app.use(API_PREFIX + '/users', users)`). A prefix that cannot be read (`config.apiPrefix`, `process.env.BASE`) is reported as partial coverage. The routes below it are left out, not shown at the root;
  - the Next.js App and Pages routers;
  - Koa routers with their `prefix` (option or `router.prefix()`). They can be nested with `router.use('/users', users.routes())` and mounted on applications with `app.use(router.routes())` or koa-mount's `mount('/admin', admin)`. DocGuard follows them across files through `import` and `require`. It reads `redirect('/from', to)` as `ALL /from`;
  - Cloudflare Pages Functions: each `onRequest*` export of a file under `functions/`, at the path the file serves (`functions/api/users/[id].ts` is `/api/users/:id`). A `_middleware` file's auth check covers its directory. DocGuard keeps a route only where `_routes.json` lets requests reach Functions. In advanced mode the `_worker.js` replaces `functions/` and is read as a Worker `fetch` entry;
  - `@hono/zod-openapi` routes, `app.openapi(createRoute({ method, path }), h)`,
    with the definition inline or imported, `{id}` read as `:id`, under the
    app's `basePath()` and `route()` mounts.
- **Auth** is judged per route:
  - the route's own middleware (`requireAuth`, `passport.authenticate(...)`);
  - an auth check in its own handler;
  - an earlier `use(auth)` on its router, or auth middleware on a mount above
    it (`apiRouter.use('/orders', requireAuth, ordersRouter)`);
  - for Next.js, the exported handler's body and a `middleware` file whose
    `matcher` covers the path.

  A `req.user` read elsewhere in the file does not mark a route.
- **Environment variables**:
  - `process.env.X`, `process.env['X']` and `import.meta.env.X`;
  - destructuring: `const { A, B = 'x', C: c } = process.env`.

  Each read site records its file, line and any default (`B = 'x'`,
  `?? 'x'`, `|| 'x'`). In a Next.js project, `pages/`, `components/`,
  `hooks/`, `utils/`, `middleware.*`, `instrumentation.*` and `next.config.*`
  are scanned too.
- **Entities**:
  - Prisma models, with enums reported apart and each relation drawn once;
  - Drizzle tables, from `drizzle.config.*` `schema` first, else a search of
    the source roots;
  - Mongoose schemas (nested `{ type, ref }` fields, arrays of refs, the
    `model('Name', schema)` name), anywhere under the source roots, including
    `lib/models`;
  - TypeORM `@Entity` classes whose decorators come from `typeorm`, directly or through a project barrel that re-exports it. DocGuard reads columns with their type, nullability, primary key, `unique` and default. It reads columns inherited from a base class. It draws each relation once from its owning side (`@ManyToOne`, the `@JoinColumn` or `@JoinTable` side);
  - Sequelize models from `sequelize.define('Name', …)` and
    `Model.init(…, { sequelize })`, with their declared attributes and
    `belongsTo`, `hasMany`, `hasOne` and `belongsToMany` associations.

  Guard's schema check reads these through the same discovery, so it and
  `generate` name the same entities. Zod object schemas are the data model
  only when none of these is found. An entity read by pattern, because its
  file does not parse, marks the plan's entity surface partial.

#### How routes are read

Guard's API-surface check, `diff` and `generate` take routes from one scanner.
It reads JavaScript, TypeScript and Python with a syntax tree. Go, Java, Kotlin,
Ruby, Rust, PHP and C# are read by pattern (`fallback-language`), following each
framework's routing rules:

- **Go** (gin, echo, chi, fiber, gorilla/mux, net/http): route groups and
  sub-routers carry their prefix (`r.Group`, chi `Route` and `Mount`, gorilla
  `PathPrefix().Subrouter()`, `http.StripPrefix`). This holds when the group is
  passed to a function in another file, or a function returns the router. Go
  1.22 patterns (`"GET /items/{id}"`) are read; `HandleFunc` with no method is
  `ANY`. `_test.go` files and HTTP client calls are not routes. A module that
  serves HTTP with `net/http` alone, with no router in `go.mod`, is read too.
- **Spring** (Java, Kotlin): the class-level `@RequestMapping` base, in any
  form (`path =`, `value =`, arrays, constants), joins every method mapping.
  `@RequestMapping(method = …)` names the method, `ANY` when it names none.
  `@FeignClient` interfaces are skipped.
- **Rails** (`config/routes.rb` and its `draw` files): `namespace` and `scope`
  prefixes, `resources`/`resource` with `only:`/`except:`, nesting, `shallow`,
  `member`/`collection`, `match … via:`, `root` and concerns, as `rails routes`
  lists them. Update is both `PATCH` and `PUT`.
- **Sinatra**: classic and modular apps (a class inheriting from `Sinatra::Base`, also through another project class). It reads nested `namespace` prefixes, `register`ed extensions, and the prefix `config.ru` maps an app under (`map`, `Rack::URLMap`).
- **Warp**: filter chains are evaluated through `and`/`or`, `let` bindings and
  functions in other files, from what `warp::serve` runs. `path!("todos" / u64)`
  is `/todos/{u64}`; a filter with no method filter is `ANY`.
- **Tide**: `app.at("/posts")` and nested `.at("/:id")`, `nest()` of another
  server, and functions that receive the server.
- **Laravel** (the route files the app loads: `routes/web.php`, and `routes/api.php` under `/api`, or what `bootstrap/app.php`'s `withRouting` or `RouteServiceProvider` maps). It reads `Route::get` and the other verbs, `prefix`, `middleware` and `group` chains, and `resource`/`apiResource`/`singleton` expanded as `php artisan route:list` lists them. An `auth` or `can:` middleware is auth evidence.
- **Symfony**: `#[Route]` attributes and `@Route` annotations joined to the
  class-level route, and `config/routes.yaml` routes and imports, whose
  `prefix` applies to an imported controller directory.
- **ASP.NET Core**: controllers (`[Route("api/[controller]")]` joined to `[HttpGet("{id}")]` and the other verb attributes, with token replacement and `[Authorize]`/`[AllowAnonymous]`). It also reads minimal APIs: `MapGet` and the other `Map*` calls under `MapGroup` prefixes. This works when the group is passed to an extension method in another file too.

A route is omitted when its path or prefix is not literal text or a constant it can resolve. Examples are an environment variable and a `${…}` placeholder (in Express and Fastify too, which used to report it as `:param`). Other examples are a Ruby or PHP interpolation, a C# interpolated string, and a call it cannot pin to one function. It is never reported at a guessed path. Every pattern reader counts what it omits. Guard's API-surface check reports that count and the first locations as partial coverage.

**Python projects.** Routes carry their full paths:

- Starlette: `Route` entries in `Starlette(routes=)`, `Router(routes=)` and
  `Mount(routes=)` lists, `Mount(app=)`, `add_route` and `@app.route`, across
  modules. Methods come from `methods=`, an `HTTPEndpoint` class's handlers, or
  `GET`.
- FastAPI and Flask: `APIRouter(prefix=)`, `include_router(..., prefix=)`,
  `Blueprint(url_prefix=)`, `register_blueprint()` and `mount()`, across
  modules and under any router name. A prefix read from a constant or a
  settings default (`settings.API_V1_STR`) is evaluated; one that cannot be is
  flagged, not dropped. A route is marked authenticated when an
  authentication dependency (`Depends(get_current_user)`, `Security(...)`)
  applies to it, its router, its include or the app.
- Django: the URL configuration from `ROOT_URLCONF` (`path`, `re_path`,
  `include()`), DRF `DefaultRouter`/`SimpleRouter` registrations expanded into
  list, detail and `@action` routes, and the methods views declare. `<int:pk>`
  is written `{pk}` and compares equal to it. An include of a module outside
  the project is reported, never invented as an endpoint.

The data model is the ORM model (SQLAlchemy `Column` and `Mapped`/`mapped_column`, Django models, SQLModel `table=True`), with one-to-many, many-to-many and one-to-one relationships. Pydantic classes are the data model only when there is no ORM. Environment variables include pydantic `BaseSettings` fields (`env_prefix`, `alias`, `validation_alias`).

Without `python3`, the pattern fallback reads the same facts from standard layouts, and `generate --plan` says so. `surface.parserTiers` names the tier of the endpoints and entities and sets `degraded: true`. `surface.confidence` is `low`, a note explains why, and those code sections are marked partial.

Endpoints and entities in a language DocGuard has no parser for (Go, Java, Kotlin, Ruby, Rust, PHP, C#) are read by pattern too. The reason is different: there is nothing to install. `surface.parserTiers` reports `patternRead: true` with `patternLanguages` (for example `["Go"]`) per surface and for the plan. It leaves `degraded` false and the confidence unchanged. It marks the endpoint, entity and diagram sections partial, and adds a note naming the languages. The text output says which surfaces were read by pattern.

#### As-built specs: `docguard generate --spec <area>`

For code that has no spec (a refactor, a migration, onboarding), DocGuard proposes a Spec Kit spec for **one** directory. It scans the facts it can establish without an LLM (routes, exported JS/TS symbols, environment variables read, and data entities). It writes one `FR-NNN` candidate per fact. Each candidate carries a `<!-- docguard:fact <kind> <key> -->` marker and a file citation: the file and line of the route registration, export, or first env read. A Next.js route handler is one fact, its route. Its `GET`/`POST` export is not listed again. DocGuard writes no requirement prose. Every statement is an agent task.

```bash
npx docguard-cli generate --spec src/billing                # preview the candidates
npx docguard-cli generate --spec src/billing --write        # create specs/NNN-as-built-src-billing/spec.md
npx docguard-cli generate --spec src/billing --id acme.billing --write --format json
```

The JSON result carries `parserTier` and `confidence`. The confidence is `low` when routes or entities in a language with a parser were read by the pattern fallback, `regex-fallback`. Facts in a pattern-only language such as Go make the tier `fallback-language` or `mixed`, and they do not lower it. SPR007 findings carry the tier of the facts they concern. Its note, like `generate --plan`'s, names what the affected files lack: `python3` on `PATH`, a Python or JavaScript/TypeScript syntax fix, or a reinstall so `@babel/parser` loads.

`--write` creates the spec in the next free feature directory (honoring Spec
Kit's `feature_numbering`) and registers it with `origin: as_built` and its
`sourcePaths`, in one transaction. From then on **SPR007** reports facts under
those paths that the spec neither marks nor lists under `## Out of Scope`, and
cited facts that no longer exist. An as-built spec needs no `tasks.md`.

### `docguard audit`

**A permanent alias of `docguard guard`.** It runs the same checks, takes the same flags and sets the same exit code. It prints no deprecation warning, and no removal is planned, because older CI scripts use it. Write `docguard guard` in new work.

```bash
npx docguard-cli audit
```

---

## Specification Lifecycle Commands

### `docguard specs`

**Maintain the committed spec lifecycle registry.** The registry keeps reviewed facts separate from observed facts. Reviewed facts are approval, delivery, context, lineage, and canonical-document scope. Observed facts are deterministically observed artifacts, task counts, and requirement-scoped test evidence.

```bash
npx docguard-cli specs --check                 # CI: registry must match the repository
npx docguard-cli specs --write                 # Refresh observations; preserve reviewed fields
npx docguard-cli specs preflight               # Brief prior intent before specification
npx docguard-cli specs preflight --path specs/007-feature/spec.md
npx docguard-cli specs approve --id acme.feature --delivery implemented # plan the approval
npx docguard-cli specs approve --id acme.feature --delivery implemented --write
npx docguard-cli specs approve --all --plan      # every draft or planned spec: the approval its evidence supports
npx docguard-cli specs complete --id acme.feature --as agent --role reviewer --model <model> --evidence reviews/feature.md --reason "Reviewed" --write  # only where specs.approvers.complete accepts agent
npx docguard-cli specs complete --all --plan     # every approved open spec: READY, or what blocks it
npx docguard-cli specs complete --id acme.feature --since main          # plan the completion
npx docguard-cli specs complete --id acme.feature --canonical-doc docs-canonical/ARCHITECTURE.md --persistence living --write --reason "..." # apply it, one commit with the task tick
npx docguard-cli specs require --since origin/main --message-file pr.txt # spec-first gate
npx docguard-cli specs reanchor --id acme.feature --write               # move a squash-discarded revision
```

`specs require` is the spec-first gate. A change to a governed path (see [`specFirst`](configuration.md#spec-first-gate--specfirst)) must name its spec in the commit messages or the message file. It names the spec as a `specs/<dir>` path or a Spec ID. Or it must declare `Spec-Exempt: <kind> — <reason>`. The reason must be at least 10 characters, and DocGuard lists a shorter one as an invalid exemption. A Spec ID written after `Spec:` or `Spec ID:` that matches no spec is listed as an unresolved reference and covers nothing. Exit 1 means an uncovered change. Exit 2 means the check could not decide (for example, the base ref is missing). The GitHub Action runs it with `command: spec-first`. `specFirst.references` can require other kinds as well, such as a work item, each with its own exemption line; an optional `existsCommand` checks that a cited id exists. `--format json` adds `trace`: the Spec IDs and requirement IDs cited, the work items, and the tests that carry `@req` for them (`specs/114-required-references`, schema `schemas/docguard-spec-first-result.schema.json`).

Every active spec needs a stable project-scoped metadata identity such as
`Spec ID: acme.billing-export` near the top of the authoritative spec. Completion evidence uses
`specId#requirementId`; bare `FR-001` references remain navigation hints because
the same local ID commonly appears in several specs.

The generated-spec preflight blocks missing or duplicate identity, stale registry state, unsafe paths, and broken lifecycle lineage. Text similarity is low-confidence review context and never blocks by itself. It checks the registry against every spec except the draft. So the draft's own entry may be missing (not yet written) or stale (the draft is still changing). A project's first spec therefore passes with no registry at all, and again after `specs --write` has registered it.

`specs approve --all --plan` and `specs complete --all --plan` are read-only and refuse `--write`. The first lists every current spec still `draft` or `planned` with the delivery its evidence supports (`implemented` when its status line says done or every task is checked, `in_progress` when some tasks are) and the command that records it. The second runs the completion plan for every approved spec that is not yet verified, with one guard run, and lists its SPC blockers. `specs --check` ends with a lifecycle summary ("43 specs: 0 approved, 0 delivered"), and guard reports SPR012 for a spec whose text says done while the registry says draft or planned (`specs/110-lifecycle-visibility`). `specs approve`, `specs complete` and an attested `specs reanchor` take `--as person|agent`, `--role`, `--model` and `--evidence <path>`. They record who did it as `approvedBy`; a run without them is a person and records nothing new. `specs.approvers` in `.docguard.json` decides which kinds each step accepts. The default is a person only, and anything else blocks with SPC009 (`specs/111-agent-approvals`). Both `--all --plan` forms list the kinds their step accepts. `specs approve` records the approval in the registry's reviewed lifecycle, and with `--delivery` the state `planned`, `in_progress` or `implemented`. Without `--write` it prints the transition and writes nothing. It needs a current registry and a current spec. It refuses `verified` and `released`, which only `specs complete` records after checking evidence. It never moves a verified spec back. DocGuard never reads approval from the spec's prose (a `**Status**: Approved` line). Prose is generated and observed. Whoever runs the command attests the reviewed fields, and the pull request that commits the registry reviews them. `docguard explain SPC001` … `SPC009` explains each blocker that `specs approve`, `specs complete` and `specs reanchor` print. `specs approve` and `specs complete` take `--persistence living|flow_forward|flow_back` and a repeatable `--canonical-doc <path>`. Each path must exist. DocGuard stores the paths sorted and deduplicated, and they replace the recorded list. So nobody edits either field by hand in the spec registry (`.docguard/specs.json`, or the legacy `.docguard-specs.json`). `specs complete` treats the completing spec's own `tasks.md` as a lifecycle file. Ticking boxes in it does not block, so the tick, the registry record and the outcome land in one commit. Any other change to it, and any change to another spec's, still blocks with SPC001. `specs complete` verifies exact-revision implementation evidence, canonical outcomes, and context regeneration before it marks a spec verified. `--write` requires a reviewed reason. It performs the registry, spec outcome, and current-context writes as one rollback-safe transaction. Several completions can run back to back against the same revision before one commit, because the files completion writes do not count as changes. Repeat `--deviation <text>` to record accepted deviations, in any order. The registry and the spec's outcome line list them deduplicated and sorted.

Completion traces every changed source or test file to a spec: through that
spec's recorded evidence, or through a requirement identity in the changed
text. A file that can name neither, such as a digest-pinned fixture or a
recorded output, is listed by hand under its owner's
`reviewed.scope.assetPaths` in the spec registry (`.docguard/specs.json`, or the legacy `.docguard-specs.json`). An entry ending in `/`
covers a directory, and any other entry covers exactly one file; wildcards are
rejected. Guard reports **SPR009** for an entry that covers no tracked file.

Each outcome `specs complete --write` records also carries the git blob of every evidence file (the `Blobs:` segment of its line in the spec's outcome block). So a squash merge or a rebase does not strand it. A recorded revision that is not an ancestor of `HEAD` is anchored when the commit that landed the record has those blobs. The next `complete` then takes that commit as its diff base. Guard reports **SPR010** for a current spec that is `verified` or `released` with no recorded outcome, and `specs --check` lists such specs.

Guard reports **SPR011** (a warning, which a strict gate fails on) for some `verified` or `released` specs. The spec's latest outcome must record blobs. Its implementation or test files must be different at `HEAD`, or gone (`specs/103-completion-upkeep`). SPR008 cannot see this on a pull request's merge ref. The commit that landed the record is the main branch's squash commit, whose files match. SPR011 does not compare the spec's canonical docs (Freshness and requirement anchors cover them). It does not compare a hub file that four or more closed specs list as evidence either. Guard JSON lists them under `files.completionHubs`, and the anchor lock keeps watching their linked code. It does not judge a record written before blobs existed. `docguard specs complete --stale --reason "<text>" --write` closes every flagged spec again in one transaction. Each is a maintenance completion that keeps its canonical docs and persistence. It plans all of them against one guard run and one reconciliation per distinct base. It writes the registry, the active context and every spec together. When one spec is blocked, it writes nothing and lists each blocker with its spec. It takes no `--id`, `--since`, `--canonical-doc`, `--persistence` or `--successor`, and reports CURRENT when nothing drifted. `complete` (with `--id` or `--stale`) takes uncommitted edits of the spec's evidence files and records their working-tree blobs. So the code change and its completion are one commit, and a gate on every commit passes at each one. A tick of the last task of a spec in the batch does not block it. A branch that merged the base branch needs no `--since` for `complete` or `--stale`. DocGuard finds the commit that carries the reviewed files through the merge's second parent.

`specs complete --write` prints what it wrote (the registry fields, the outcome line, how many evidence blobs it recorded). It moves the spec's `**Status**:` header from a draft value to `Active`. Completion writes both lines, so neither blocks the next run. Uncommitted edits that only add `@implements` or `@req` tags for the completing spec's own requirements do not block either. The blobs recorded for those files are their working-tree content, so tagging and closing land in one commit. A requirement with no code target (a documentation requirement, a one-time measurement) takes its evidence from a test that checks the result. Use the form of `describes()` and `recorded()` in `tests/program-verification.test.mjs`. An unknown `--id` lists the closest recorded IDs. When SPC006 lists unresolved changed files, it also names the newest commit that touched any of them.

`specs reanchor` repairs a recorded revision that a squash merge discarded and whose blobs were not recorded, or whose evidence changed (guard reports it as **SPR008**). It finds the first commit on HEAD's first-parent history whose evidence files are byte-identical to the reviewed ones. It moves the anchor there, recording `reanchoredFrom`. Suppose the old revision no longer exists anywhere, or no commit carries the reviewed bytes (the PR kept changing after its completion). Then `--to <revision> --reason "<why>"` records an attested anchor instead, listing the evidence files that differ. `--to` takes anything git resolves to a commit on HEAD's history: a SHA (full or short), a branch, a tag or `HEAD`. DocGuard records the full SHA. When one spec has dangling revisions from different merges, add `--from <revision>` to attest them one at a time. The others are left as they are.

Completion reconciles from the spec's recorded revision. A range whose patch exceeds the 5 MB per-call budget, or times out, is read again in batches of changed paths. Each batch stays under the same budget. So a spec reviewed long ago still gets complete coverage. `reconcile --format json` reports the reads as `range.batches`. Sometimes even batches cannot read it. In that case one of these is true. One file's patch alone is over the budget. The total is more than 64 MB. There are more than 5,000 changed files. Or the read takes over two minutes. Completion is blocked, and `--since <ref>` may name a newer commit between the recorded revision and `HEAD`. The outcome then records `narrowedFrom`: the recorded revision, the ref, how many commits were not reconciled and the budget that forced it. The spec's outcome line says `Not reconciled: <revision>..<ref>`. DocGuard refuses a newer `--since` while the recorded range can be reconciled, and it refuses a ref unrelated to the recorded revision. An older one widens the review and records nothing extra (`specs/028-completion-revision-anchoring`).

### `docguard review`

**Know which docs to re-read when code changes.** A doc section declares the code it describes on its marker. A review records what that code looked like:

```markdown
<!-- docguard:section id=pricing source=human covers="src/pricing.mjs#discount" -->
Orders over 100 get a 10% discount.
<!-- /docguard:section -->
```

```bash
npx docguard-cli review                                   # status of every covered section
npx docguard-cli review --accept docs-canonical/ARCHITECTURE.md#pricing --reason "Checked the discount rule"
npx docguard-cli review --prune                           # drop entries whose section is gone
npx docguard-cli review --suggest docs-canonical/ARCHITECTURE.md   # propose covers= (low confidence)
```

`review --accept` takes several paths (`--accept AGENTS.md CLAUDE.md --reason …`) and records every one in one transaction. If any path cannot be accepted, it writes nothing, names that path and exits 1.

`review --suggest` needs a document. Without one it exits 1. A glob in `covers=` fingerprints tracked files only (the working tree outside git). So an untracked scratch file inside the glob does not change the fingerprint until it is added.

Guard then reports **DLK001** when a covered symbol's code changes semantically. Reformatting, comments and moving the function do not count. A same-size edit such as `0.9` → `0.8` does. The finding carries the `git diff` command for the change. **DLK002** reports a dependency that no longer resolves. **DLK003** reports a section never accepted or whose `covers=` changed. **DLK004** reports a lock entry without a section, and **DLK005** an unreadable lock. Only `review --accept` and `--prune` write the doc lock (`.docguard/doc-lock.json`, or the legacy `.docguard-doc-lock.json`). `sync`, `fix` and agents never do.

### `docguard anchors`

**Which code each requirement tag points at.** A tag anchors to the code
directly below it, not to the whole file. Files under `.specify/extensions/`
are not read: they are other projects' packages that `specify extension add`
installed, and their tags cite those projects' specs.

```js
/** @implements acme.billing#FR-002 */
export function applyDiscount(total, coupon) {
  // @implements acme.billing#FR-003
  const rate = coupon ? 0.1 : 0;
  ...
}
```

```bash
npx docguard-cli anchors                                  # every link, grouped by file
npx docguard-cli anchors --spec acme.billing --format json
npx docguard-cli anchors --file src/pricing.mjs
```

Each tag anchors as follows:

| Where the tag sits | What it anchors to |
|---|---|
| The file's leading comment block, followed by imports | the whole file |
| Directly above a function, class, method or top-level variable (decorators may sit between, no blank line) | that symbol, by qualified path (`Cart.total`) |
| Inside a function body, or above another top-level statement | that statement |
| Above a route registration DocGuard recognizes (JS/TS) | the route (`route:POST /login`) |
| Inside a Python docstring | the docstring's owner |

Add `{scope=file|symbol|statement|route}` after the requirement to say which
scope you mean.

A leading header directly above a declaration stays at file scope and is
reported ambiguous (**ANC006**). A tag inside a string, template, regex or
quoted YAML value is not a tag.

Every link names the tier that placed it:
- `babel@7` for JS/TS;
- `python-ast@3.12` for Python, from the machine's `python3` in one run;
- `pattern@1` for Go, Rust, Java, Kotlin, C#, PHP, Ruby, Swift, C and C++. It uses a string-aware lexer that falls back to file scope when it cannot balance a file;
- `treesitter@<hash>` when the opt-in tree-sitter tier is configured;
- `file` for YAML and shell.

**The tree-sitter tier.** With `anchors.treeSitter.artifacts` set, tree-sitter
refines each symbol the pattern tier finds in Go, Rust, Java, C#, PHP, Ruby, C
or C++.
- **What changes.** The span and the exact fingerprint come from tree-sitter.
  The anchor name, the key and the floor fingerprint stay the pattern tier's,
  so links compare across machines with and without it.
- **What loads.** Only files whose sha256 matches
  `schemas/docguard-anchor-treesitter.manifest.json`. DocGuard stages them
  under `.docguard/ts/` and parses in one child process with no environment.
  It never searches `node_modules`.
- **Kotlin and Swift.** They have no tier: their grammars fail the dependency
  vetting.
- **Measurement.** A CI job uses the same grammars to measure the pattern tier. It fails when a high-confidence language disagrees with tree-sitter on more than 1% of declarations (`tools/anchor-oracle`).

Only files git tracks are scanned, the same files the spec registry reads; a
new file's tags appear once it is added. Outside git, the working tree is
scanned.

The listing works in any project. Guard reports on anchors only after you opt
in, with a committed anchor lock (`.docguard/anchor-lock.jsonl`, or the legacy `.docguard-anchor-lock.jsonl`) or `anchors.enabled: true`.
It then reports **ANC007** for a tag that cites a requirement nobody declares
and **ANC010** for files read below their exact tier.

The per-file cache lives in `.docguard/anchors.cache.json`, keyed by each
file's bytes. It is off in CI and with `--no-cache`, and it is ignored and
reported when git tracks anything under `.docguard/`.

**Reviewing links.** `docguard anchors accept` records that someone read the
code against the requirement:

```bash
npx docguard-cli anchors accept --baseline --bulk --gitattributes --reason "adopt requirement anchors"   # once
npx docguard-cli anchors --state suspect                    # what changed since its review
npx docguard-cli anchors accept --link '<key>' --reason "rounding fix keeps FR-003"
npx docguard-cli anchors accept --spec acme.billing --bulk --reason "re-read billing after the rewrite"
npx docguard-cli anchors accept --remove '<key>' --reason "implementation moved to the ledger service"
```

Rules for an accept:
- It is bound to the fingerprints it saw, so a later change flags the link
  again.
- It refuses in three cases. A file changed during the run. More than one link is selected without `--bulk`. The reason is shorter than 10 characters.
- `--baseline` stamps links as baselined, never as reviewed.

**Merging the lock.** Declare the lock `merge=union` in `.gitattributes` (`accept --gitattributes` adds the line). Two branches that review the same link then merge without a conflict and leave two lines for it. DocGuard reads the line whose recorded fingerprints match the code and the requirement as they are now. It ignores the others. A link needs review (ANC001 or ANC002, with its `accept` command) only when none matches. Any `accept` writes one line per link. To collapse the lines without accepting anything, or to resolve a lock that carries git conflict markers (a project without `merge=union`):

```bash
npx docguard-cli anchors merge --check    # exit 2 when the lock is not one line per link, in order
npx docguard-cli anchors merge --write    # normalize it; lists each link that still needs review
```

Resolve conflicts in code and specs first: the command resolves only the lock.

**Renaming and moving.** The fingerprint leaves out a symbol's own name, so a
function renamed or moved with an unchanged body is reported **moved**. Its
review carries over, and the next accept rewrites its key. The carry-over
needs exactly one new link for the same requirement with the same
fingerprint; two identical bodies, or none, leave the old link **lost**.

A tag that ends up as the first thing in a new file is read as that file's
header. Put an import above it, or write `{scope=symbol}`.

**Release-managed values.** A version string that your release tool rewrites
would turn every link over its file suspect on every release. Mark the line
with a `docguard:volatile` comment:

```yaml
# @implements acme.ci#FR-010
env:
  RELEASED_VERSION: '1.4.2' # docguard:volatile
```

- Whatever lies wholly on a marked line is fingerprinted as one placeholder,
  at every tier. The value can change; the link stays current.
- A construct that crosses onto another line (a multi-line string or call) is
  fingerprinted as before.
- Adding or removing the marker is itself a change. A reviewed link over that line turns suspect once, so the marker gets reviewed like any other edit.
- The marker counts only in a real comment, never inside a string, and only on
  its own line. A file with no marker fingerprints exactly as it did before.
- An anchor whose every line is marked can never turn suspect. `docguard
  anchors` lists it as **ANC011** (info); guard does not report it.
- The doc lock (`covers=` in doc sections) does not read the marker.

**Ripple.** When an anchored function's code changes, `docguard anchors` also lists the anchored links in files that might be affected. They appear as `↳ may affect` lines, and as `ripple[]` in JSON:
- **One hop:** files that import the changed file and use the changed name
  (named import, default, or `ns.name`).
- **Two hops:** files one import further, at low confidence.
- **Excluded:** hub modules, those with more than 15 imports.
- **Collapsed:** more than `anchors.fanOutLimit` files (default 10) become
  one count.

Ripple uses the same reverse-import walk as `diff --since`. It covers JS/TS
and Python, and it is advisory: it never adds a guard finding.

**Tests of a changed requirement.** Under each link whose code changed, the listing names every test that cites the requirement. A test cites it with `@req`, `@covers`, or the ID in a test name. They appear as `⊢ test` lines, and as `tests[]` in JSON. Each test is **needs re-verification** until saved TestGuard evidence proves otherwise. A test is **re-verified at `<revision>`** only when all of these hold:
- the evidence revision exists here and carried the anchored code with
  today's fingerprint;
- a TestGuard claim names the requirement as
  `"source": { "kind": "spec", "ref": "req:acme.billing#FR-002" }`;
- the test is among the defenders TestGuard recorded for that claim;
- every fault of the claim was killed, and the claim, its faults, its targets
  and its defenders are unchanged since the probe.
- when the evidence records the import closure of its targets and defenders (`dependencyHashes` with `dependencyClosure: "complete"`), every module in it is unchanged too. An `indeterminate` closure is inconclusive (`closure-indeterminate`): freshness cannot be established. These fields come from a TestGuard evidence schema that is not yet released. Evidence without them keeps its verdicts, but the result lists `dependency-closure` under `notChecked`.

A `re-verified` test that rested on something DocGuard did not check carries a `notChecked` list in `--format json` and prints in yellow with `not checked: …`. Suppose the evidence says its claims were supplied from outside the repository (`run.claimsSource.external`), and `anchors.testguard.claims` is not set. Then DocGuard reads no claims file, not even the default, because that file is not the one that was probed. The test is `re-verified` with reason `claims-not-compared`, and `notChecked` lists `claim-changed` and `fault-unprobed`. Every other check still applies. Setting `anchors.testguard.claims` to a copy of the claims file restores the full comparison against that file.

Evidence that cannot be trusted is **inconclusive**, with the reason. That
covers an unreadable or provisional report, a revision this clone lacks, or a
file or claim edited since the probe. A claim that names the requirement by
file path instead gets the `req:` form to write. DocGuard reads
`anchors.testguard.evidence` (default `.testguard/evidence.json`) and
`anchors.testguard.claims` (default `testguard.claims.json`). It never runs a
test or TestGuard, and guard never reads the chain.

**StrictDoc and OpenFastTrace tags.** With `anchors.import`, a project that
already tags code for StrictDoc or OpenFastTrace keeps its tags:

```json
"anchors": {
  "import": ["strictdoc", "openfasttrace"],
  "importMap": {
    "strictdoc:REQ-1": "acme.billing#FR-001",
    "oft:dsn~refund": { "requirement": "acme.billing#FR-002", "revision": 2 }
  }
}
```

How imported tags are read:
- **Placement.** `@relation(REQ-1, scope=function)` and `[impl->dsn~refund~2]`
  anchor by position like native tags. StrictDoc's `scope=file`, `class`,
  `function` and `line` choose file, symbol or statement scope; `range_start`
  anchors the statement after it, and `range_end` is ignored.
- **Unmapped IDs.** An ID with no `importMap` entry is **ANC007**.
- **Mixed tagging.** A symbol tagged natively and through an importer for
  different requirements is **ANC006**.
- **Outdated tags.** An OpenFastTrace tag behind the mapped revision is
  reported **outdated**: a code-side suspect, ANC001 with
  `cause: "oft-outdated"`.

Fingerprints, reviews and the test chain then work as for native tags.
DocGuard never writes foreign tags.

**Code without a requirement.** `docguard anchors --orphans` lists each exported or top-level unit that no tag anchors. It lists each unit once, ordered by file and line: functions, classes, structs, enums and top-level methods. Type-only declarations, plain constants and private names are not listed. Private names are a name starting with `_` in Python, a lowercase name in Go, Rust without `pub`, and `static` in C. A file-scope tag covers every symbol in its file, and a tagged method covers its class.

It looks under `anchors.orphanPaths`, else under the `scope.sourcePaths` of
current specs; `--spec <id>` narrows it to one spec. It is a report: it exits
0 and guard never reads it. For each symbol, either tag it with the
requirement it implements or record why none applies:

```bash
npx docguard-cli anchors --orphans --format json
npx docguard-cli anchors disposition --symbol src/log.mjs#format --kind infrastructure --reason "log formatting, no product requirement"
npx docguard-cli anchors disposition --file src/legacy.mjs --kind dead --bulk --reason "legacy export path, removed next release"
npx docguard-cli anchors disposition --remove src/log.mjs#format --reason "now tagged with the audit requirement"
```

The kinds are:
- `derived`: implements a requirement nobody has written down yet;
- `dead`;
- `infrastructure`.

Dispositions live in the anchor lock, so they are reviewed through CODEOWNERS
like links. A disposition whose symbol was tagged, renamed or removed is
listed as stale. DocGuard proposes no requirement text and calls no model;
agents read the JSON.

`score` and `trace` show how many links sit at each scope and tier, as
information that never changes the score.

With the lock committed, guard reports:
- **ANC001**: a link whose code changed;
- **ANC002**: a link whose requirement changed;
- **ANC003**: a reviewed link whose tag is gone;
- **ANC005**: an unreadable lock, or one that still holds git conflict markers (an error; `docguard anchors merge --write` resolves the markers);
- **ANC008**: a tag citing a retired requirement;

DocGuard authenticates nobody. Require review of the lock through CODEOWNERS
([CI recipe 3f](../docs-canonical/CI-RECIPES.md)).

### `docguard rules`

**Which instructions an agent loads for a path.** Each harness finds its instructions its own way (nested `AGENTS.md`, `CLAUDE.md`, `.claude/rules`, `.cursor/rules/*.mdc`, `.github/instructions`, skills). `rules --for` answers three questions per harness. Which files apply to a path? Why do they apply (always, the directory chain, or the pattern that matched)? How many bytes do they add up to? Example:

```bash
npx docguard-cli rules --for src/api/users.ts
npx docguard-cli rules --for src/api/users.ts --harness cursor --format json
```

The path need not exist yet. It must be project-relative: an absolute path,
`..`, or a symlink leaving the project is refused. Machine-local rules (untracked
or gitignored) are listed and marked `local`. Skills and rules that load by
description or keyword are counted as not path-scoped. Read-only.

For Claude Code, `rules --for` follows `@path` imports the way Claude Code does. It resolves them relative to the importing file, up to 5 hops, and never inside a code span or fenced block. Each imported file is listed (`imported by CLAUDE.md`) and its bytes count toward the total and toward PSR003. Only a token ending in a file extension is an import, so `@babel/parser` in prose is not one.

Guard's **Path-Scoped-Rules** validator checks the same files, tracked ones
only:
- **PSR001**: a scope pattern matches no tracked file (the rule never loads);
- **PSR002**: an instruction file points at a path that does not exist,
  including routing-table rows, Markdown links and a Claude Code `@path`
  import;
- **PSR003**: the instructions one harness loads for some path exceed
  `agentInstructions.maxBytes`;
- **PSR004**: a scope the harness cannot read, or reads differently than
  written (for example `globs:` in a Claude Code rule, which reads only
  `paths:`).

### `docguard sensor --aidlc`

**DocGuard as an AWS AI-DLC sensor** (spec 090). Prints one JSON line in AI-DLC's sensor contract. `pass` is false when guard has a blocking finding, a validator that could not run, or an undecided required check. It is also false when there is a finding the HEAD commit did not have (drift the work in progress introduced). Cached per tree state. The `docguard` AI-DLC plugin runs it; see the AI-DLC guide.

```bash
npx docguard-cli sensor --aidlc --stage code-generation
```

### `docguard memory --export aidlc` / `--consolidate aidlc`

**Govern AWS AI-DLC's agent memory** (spec 091). `--export aidlc` builds a digest of the facts DocGuard verified against code (only comparisons that matched). With `--write`, it writes the digest to `aidlc/spaces/<space>/knowledge/docguard/canonical-memory.md`. It prints the `aidlc engine knowledge onboard` command that indexes it and never runs it. `--consolidate aidlc` groups repeated stage-diary entries across intents and flags those naming paths that are gone. It writes nothing. Guard's AI-DLC validator reports learned rules and CodeKB files that name deleted paths or unused env vars (MEM001, MEM002). DocGuard never edits AI-DLC memory layers.

```bash
npx docguard-cli memory --export aidlc            # dry run
npx docguard-cli memory --export aidlc --write --space default
npx docguard-cli memory --consolidate aidlc --format json
```

### `docguard policy`

**The enforcement ladder, with evidence from this project's CI history.** For every finding code it shows three things. First, what `.docguard.json` sets (`findingSeverity`, the validator's `severity`, or the code's default). Second, the level the code last had when it fired. Third, how many of the last `--window` usable `ci` runs (default 5) saw it. A code is **ready to promote** when its last level was advisory and this project has exercised it at least once. It must also have stayed silent for the whole window. The report prints the `findingSeverity` line that promotes it. A blocking code that fired in at least half the window is listed as **noisy**. Runs with observation gaps (spec 081) and runs recorded before per-code evidence are not counted. Keep `.docguard/history.jsonl` between CI runs (CI-RECIPES) or there is no evidence. Read-only.

```bash
npx docguard-cli policy
npx docguard-cli policy --window 10 --format json
```

### `docguard ignore`

**Every suppression in the project, and why.** Lists each way the project tells DocGuard not to look. Each entry shows its scope, reason (or `no reason`), expiry, state and source location. The ways are `.docguardignore` entries, the `.docguard.json` arrays (`ignore`, `securityIgnore`, `todoIgnore`), inline `docguard:ignore` pragmas, validator and section N/A markers, and the baseline's frozen fingerprints. Each entry carries its `owner` (or `null`). `--owner <owner>` lists only that owner's suppressions (spec 084). Read-only.

```bash
npx docguard-cli ignore
npx docguard-cli ignore --format json
npx docguard-cli ignore --format claimspec > ignore.claimspec.json
```

The text listing shows the first 20 inline pragmas. `--format json` lists every one, plus the export report below. DocGuard finds inline pragmas by text match, so a line in your docs that quotes `docguard:ignore` is listed too. Guard would honor it on that line in the same way.

`--format claimspec` writes a [claimspec](https://github.com/raccioly/testguard/tree/main/spec)
v1 `ignore` document to stdout and, on stderr, everything it left out. It
exports a `.docguardignore` entry only when all of this survives exactly:

- a reason of 8 to 2000 characters (nothing is padded or truncated);
- an expiry DocGuard can read, or none. `expires:2026-12-31` becomes
  `"expires": "2027-01-01T00:00:00Z"`, the first instant the entry no longer
  applies. Expired entries are exported with their date, so a consumer can warn;
- a pattern gitignore syntax states with the same scope. DocGuard matches a pattern with a slash in the middle below any directory. So `src/legacy/**` is written `**/src/legacy/**`, and `build/` is written `build`. Each rewrite is listed. A pattern is left out when the two syntaxes disagree on it. This happens with a leading `!` (negation in gitignore, a literal character to DocGuard). It also happens with a `**` inside a path segment (`a**`), an unclosed `[`, or a POSIX class such as `[[:alpha:]]`.

Nothing else is exported. `.docguard.json` arrays cannot carry a reason. A validator-scoped pattern written as a claimspec `path` would apply to every tool. Pragmas, N/A markers and baseline fingerprints have no claimspec kind that fits. stderr counts each group and says whether the document is the complete policy. DocGuard checks the document against the claimspec schema vendored in `schemas/claimspec/v1/` before it prints it. If the check fails, nothing is printed and the exit code is 1.

### `docguard trace`

**Which docs describe which code.** Without flags, a requirements traceability
matrix from each canonical doc to the source files it usually covers.

```bash
npx docguard-cli trace                         # doc → code matrix
npx docguard-cli trace --reverse src/api/x.ts  # code → doc: the declared owner, then text mentions
npx docguard-cli trace --features              # per-feature Spec Kit adherence
npx docguard-cli trace --owners                # the ownership map: files per entry, unowned code, ties
npx docguard-cli trace --owners --suggest      # a draft ownership block; never writes
npx docguard-cli trace --matrix                # requirement → anchor → test, as CSV
npx docguard-cli trace --matrix --format reqif --out trace.reqif   # ReqIF 1.2 for DOORS or Polarion
```

**The trace matrix.** `trace --matrix` exports every requirement → anchor →
test path from the requirement anchors. The CSV columns are:

```text
requirement,requirement_fp,spec_state,file,anchor,scope,tier,confidence,link_state,suspect_side,code_fp,reviewed_revision,reviewed_date,test_file,test_line,test_status
```

Rows:
- **One per link and test.** A link with no test has empty test columns.
- **Missing links.** A requirement with no link has `link_state: missing`:
  one row per test that cites it, or a single row.
- **`test_status`.** It is `linked`, or, for a link whose code changed, the
  test chain's `needs-reverification`, `re-verified` or `inconclusive`.
- **Order.** Rows sort by requirement, file, anchor and test (UTF-8 byte
  order), so two runs give the same bytes.
- **Cells.** Quoted per RFC 4180. A cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets a `'` prefix. So a spreadsheet does not run it as a formula.

`--format reqif` writes ReqIF 1.2:
- requirements, anchors and tests are spec objects;
- `implements` (anchor → requirement) and `verifies` (test → requirement) are
  spec relations;
- identifiers are a hash of each key, so they are stable;
- the creation time is fixed at the epoch, so the file only changes when the
  matrix does.

`--format json` gives the same rows. `--spec <id>` keeps one spec. `--out`
(or `--output`) writes the file through DocGuard's safe write, which backs up
an existing file first; otherwise the export is the whole of stdout.

`--owners` reads the `ownership` block in `.docguard.json` ([configuration](configuration.md#doc-ownership--ownership)). `--suggest` builds a draft from the top-level source modules and the source files directly beside them (`src/pricing.mjs` next to `src/api/`). It also uses their `@doc` annotations and the built-in doc patterns. It assigns paths only to documents that exist (falling back to `ARCHITECTURE.md`), and leaves every `purpose` as a placeholder for a person. Without declared `roots`, the validator checks those root-level files too. With a map, `trace --reverse` prints the owner first, labeled `declared`. When two entries are equally specific, it prints `Owner: none` and names them (`ownerReason` and `tie` in JSON).

The text mentions after the owner are each canonical doc line that names the file. The line can name it by its path, its basename or its backticked module name (`` `users` ``). A path or basename counts only as a whole file name: `src/b.mjs` is not named
by `hub.mjs` or `b.mjs.bak`, and `config.js` is not named by `config.json`. `diff --since` and the `docguard_docs_for_path` MCP tool use the same matcher.

Guard's **Doc-Ownership** validator reports:
- **OWN001**: an unowned source directory;
- **OWN002**: two equally specific owners;
- **OWN003**: a pattern or root that matches nothing;
- **OWN004**: an entry naming a missing doc or section;
- **OWN005 / OWN006**: a committed `.devin/wiki.json` over Devin's limits, or
  naming a path that is gone;
- **OWN007**: an unreadable map or wiki file.

### `docguard reconcile`

**Classify what changed since a Git ref before you change intent.** `reconcile` compares the implementation facts, the approved specs and the recorded decisions between a base ref and now. It labels each changed file with a disposition and a confidence. It reads the project and writes nothing unless you pass `--write`.

```bash
npx docguard-cli reconcile --since main                 # Text plan
npx docguard-cli reconcile --since main --format json   # Nodes, edges, classifications, write plan
npx docguard-cli reconcile --since HEAD~1 --check       # Exit 2 while reviewed reconciliation remains
npx docguard-cli reconcile --since HEAD~1 --write       # Apply only deterministic generated-section refreshes
```

`--since <ref>` is required. The status is `READY` (nothing to review), `REVIEW` (a person reviews the listed changes), `BLOCKED` (the spec registry is not valid) or `UNSUPPORTED` (the ref or HEAD cannot be resolved, or the evidence is incomplete). `--check` and `--write` cannot be combined. `--write` refuses to run on an `UNSUPPORTED` or `BLOCKED` plan. Exit codes: `0` normally, `2` with `--check` when the status is not `READY`, `1` on an error such as `--check` with `--write`.

### `docguard retire`

**Remove reviewed stale documents from active AI context while preserving exact recovery metadata in Git.** Planning and checking are read-only. Writing requires explicit paths and a reason.

```bash
npx docguard-cli retire --plan
npx docguard-cli retire --check --format json
npx docguard-cli retire --write --path docs/old-plan.md --reason "Superseded by current architecture"
npx docguard-cli retire --write --path docs/old-plan.md --superseded-by docs-canonical/ARCHITECTURE.md --reason "Replaced by the architecture doc"
```

`--superseded-by <document>` names the current document that replaces the
retired material.

Retirement fails closed for dirty, untracked, required, symlinked, private, or
out-of-project content. Generic retirement also refuses active registered specs;
their lifecycle must move through the dedicated `specs` control plane.

---

## AI Integration Commands

### `docguard fix`

**Find issues and generate AI fix instructions.**

```bash
npx docguard-cli fix                    # Human-readable issue list
npx docguard-cli fix --format json      # Machine-readable for VS Code/CI
npx docguard-cli fix --format prompt    # AI-ready prompt
npx docguard-cli fix --auto             # Create missing skeleton files
```

### `docguard fix --doc <name>`

**Generate a deep AI research prompt** for a specific document.

```bash
npx docguard-cli fix --doc architecture
npx docguard-cli fix --doc data-model
npx docguard-cli fix --doc security
npx docguard-cli fix --doc test-spec
npx docguard-cli fix --doc environment
```

**Output includes:** TASK, PURPOSE, RESEARCH STEPS (what to grep/read), WRITE THE DOCUMENT (expected sections). With `--format json` the prompt comes back as `{ doc, action, projectType, prompt }`.

### `docguard agent`

**Build an agent task graph or select bounded evidence for one task.** Existing
task-graph behavior is unchanged when `--task` is absent.

```bash
npx docguard-cli agent
npx docguard-cli agent --format json
npx docguard-cli agent --task "Implement acme.payments#FR-003 in src/payments.mjs"
npx docguard-cli agent --task "Fix SEC001 in src/config.mjs" --format json
```

Task mode reads only configured canonical docs, approved current specs,
project rules, and exact linked source/test pointers. It excludes retired,
unapproved, digest-stale, private, unsafe, and symlinked material. JSON output
uses `schemas/docguard-task-context.schema.json`, contains a task digest instead
of raw task text, and reports retrieval-only assurance. When no excerpt reaches
the frozen relevance threshold, it returns `selection.status: "abstained"` with
a navigation map rather than weak context.

### `docguard agents` (deprecated)

**Generate agent-specific config files** from AGENTS.md. Deprecated since v0.20: new work uses `docguard init --with agents`. The legacy form keeps working until v1.0 and prints a warning.

```bash
npx docguard-cli agents            # one-shot scaffold (skips existing files)
npx docguard-cli agents --sync     # AGENTS.md → CLAUDE.md/Copilot/Cursor/… (hash-marked, repeatable)
npx docguard-cli agents --check    # CI gate: exit 2 if any synced variant is stale
```

New work uses `docguard init --with agents --sync` and `docguard init --with agents --check`. They run only the sync, with no scaffolding.

`--sync` treats AGENTS.md as the canonical source. Generated variants carry a source-hash marker and are regenerated on change. Files you wrote by hand are never touched without `--force`.

### `docguard mcp`

**MCP server over stdio** (or `--transport http`, loopback by default). DocGuard's read-only core becomes native agent tools (`docguard_guard`, `docguard_score`, `docguard_explain`, `docguard_verify_evidence`, `docguard_verify_claims`, `docguard_report`, `docguard_docs_for_path`, `docguard_doc_structure`, `docguard_read_section`, `docguard_task_context`, `docguard_anchors`, `docguard_diagnose`, `docguard_search_docs`, `docguard_requirement`). `docguard_guard` returns each fact once by default. Pass `detail: "full"` for the complete contract. The four navigation tools answer "which docs describe this file?" and read one bounded section at a time. So an agent does not load whole documents, and none of them calls a model.

```bash
claude mcp add docguard -- npx -y docguard-cli mcp   # stdio
npx -y docguard-cli mcp --transport http --port 8585  # HTTP on loopback
npx -y docguard-cli mcp --help                         # this command's own page
```

Options:

| Flag | Meaning |
|------|---------|
| `--transport stdio\|http` | `stdio` (default) or Streamable HTTP |
| `--host <addr>` | Bind address for HTTP (default `127.0.0.1`). A non loopback address needs `--api-key`. |
| `--port <n>` | HTTP port (default `8585`; `0` picks a free port) |
| `--path <path>` | HTTP mount path (default `/mcp`) |
| `--api-key <key>` | Bearer or `X-API-Key` secret (or `DOCGUARD_API_KEY`) |
| `--allowed-hosts <csv>` | Host header allowlist (or `DOCGUARD_ALLOWED_HOSTS`) |
| `--root <dir>` | Another served project root (repeatable) |

The HTTP transport rejects a request whose `Host` header is not allowed with `403`. With no allowlist, a loopback bind accepts loopback names only, and any other bind accepts its own address. Behind a proxy, set `--allowed-hosts` (for example `--allowed-hosts proxy.example`). See [MCP reference](reference/mcp.md).

A tool call's optional `projectDir` must be the served directory (`--dir`, or the directory the server was started in) or inside it. Relative paths resolve against the served directory, and symlinks are followed before the check. Anything else gets an `isError` result naming the served directories. `--root <dir>` (repeatable) serves another tree. A `--root` that does not exist stops the server at startup.

### `docguard verify --semantic`

**Extract documented claims** (counts, limits, enums) as a verification task
list with cited code paths — the agent checks each value against the code.

### `docguard verify --evidence`

**Evaluate exact declared evidence** from `.docguard/evidence.json` (or the legacy `.docguard-evidence.json`; see [State files](configuration.md#state-files)). Supported
sources are typed RFC 6901 JSON values, bounded repository collections, saved
oasdiff JSON, and saved Buf JSON Lines. Output preserves
`verified-within-scope`, `contradicted`, `stale`, `inconclusive`, and
`unsupported`; a pass applies only to its selected Markdown statement.

### `docguard verify --instructions`

**Audit `AGENTS.md` and `CLAUDE.md` for rules that clash.** It reports, deterministically, duplicate rules, directly contradictory rules, pointers to paths that do not exist, and mentions of a `docguard` command that does not exist. It also lists pairs of rules that share terms, as tasks for an agent to judge. DocGuard cannot judge whether two rules contradict in practice.

```bash
npx docguard-cli verify --instructions
npx docguard-cli verify --instructions --format json   # findings plus the task list for an agent
```

### `docguard feedback`

**Report a likely false positive, locally first.** By default it selects findings DocGuard is not sure about. `--code <CODE>` selects one code whatever its confidence, and `--all` selects every active finding. Nothing is sent. Each selected finding gets a local record in `.docguard/feedback/` (it can hold private details, so keep it out of public issues), and a prefilled issue link and duplicate search links that carry only the finding identity and tool metadata, never paths or source text.

```bash
npx docguard-cli feedback                               # Review uncertain findings
npx docguard-cli feedback --code TRC005 --preview       # No local write; contribution text inline
npx docguard-cli feedback --code SEC001 --classification false_positive
npx docguard-cli feedback --fixture-manifest feedback.json --reduce --preview --format json
```

`--classification` is one of `false_positive`, `false_negative`, `unsupported_syntax`, `ambiguous` or `policy_disagreement`. `--fixture-manifest <path>` validates a reviewed synthetic fixture with its opposite control, `--reduce` shrinks a reproducing fixture deterministically, and `--contribution <path>` writes a test only contribution when the evidence is complete. You review and send any issue yourself.

### `docguard explain <CODE>`

**Explain any finding code** (`STR001`, `ENV003`, …): what it means, how to fix
it, how to suppress a false positive at the finding site.

### `docguard llms` (deprecated) / `docguard memory --pack`

**Context surfaces for LLMs reading the repo.** `docguard llms` is deprecated since v0.20: new work uses `docguard init --with llms`. `memory --pack` is current.

```bash
npx docguard-cli llms              # llms.txt (link index)
npx docguard-cli llms --full       # llms-full.txt (full doc bodies inlined)
npx docguard-cli memory --pack     # .docguard/context-pack.md (session-start context)
npx docguard-cli memory --pack --symbols   # …plus a symbol map (opt-in)
```

`--symbols` adds a `## Symbol map`. It lists the source files most central in the static import graph (PageRank), each with the names it exports. It cuts the list to `memory.symbolMap.maxBytes` (default 4096) at a whole line. It is byte-identical for the same tree and names what it left out. It stays opt-in. The frozen agent-context benchmark (protocol v3, 54 trials, 2026-10-10) found no regression, but none of the gains the protocol required in advance. So the extra bytes are not added to every session (`benchmarks/agent-context/results/README-v3.md`).

---

## DevOps Commands

### `docguard report`

**Compliance-evidence bundle for audits.** It holds the guard verdict, CDD score, ALCOA+ data-integrity attributes, findings grouped by code, and fix history. It is stamped with the git commit and a tamper-evident sha256 integrity hash. Evidence, not a gate: always exits 0 (`guard`/`ci` fail builds).

```bash
npx docguard-cli report                          # markdown to stdout
npx docguard-cli report --format json            # machine bundle
npx docguard-cli report --out evidence.md        # write to a file
```

### `docguard ci`

**Single command for CI/CD pipelines.** Runs guard + score internally (no
subprocess). Read-only and machine-clean: it never scaffolds or mutates the
workspace it validates. Each run appends one line to `.docguard/history.jsonl`
so `docguard score --trend` can show the trajectory (opt out: `--no-history`).

```bash
npx docguard-cli ci                              # Basic check
npx docguard-cli ci --threshold 70               # Fail below score 70
npx docguard-cli ci --threshold 80 --fail-on-warning  # Also fail on warnings
npx docguard-cli ci --warnings-exit-zero         # Exit 0 when only warnings remain (hooks)
npx docguard-cli ci --format json                # JSON for GitHub Actions
npx docguard-cli score --trend                   # Score history from past ci runs
npx docguard-cli ratchet --update                # Write the ratchet file (totals); commit it
npx docguard-cli ci --ratchet --base origin/main # Pull request: exit 1 when any total got worse
npx docguard-cli ci --ratchet --base HEAD~1      # On a push: compare with the committed file before it
```

**Exit codes.** `ci` exits only `0`, `1` or `2`:

| Code | Meaning |
|------|---------|
| `0` | Pass: no error, the score meets `--threshold`, no strict block. |
| `1` | Blocked. The causes are guard errors, a score under `--threshold`, any warning with `--fail-on-warning`, and a strict block (an unexamined check, or an undecided one with `--fail-on-inconclusive`). A bad `--threshold` value also blocks. The value must be a non-negative integer, such as `80`. `80%` and `85.5` are refused. |
| `2` | Warnings only. |

`ci` never exits `3` or `4`: a strict block is reported as blocked and exits `1`. With `--format json` the result carries `exitCode` and `outcome` (`pass`, `warnings` or `blocked`).

`--ratchet [file]` compares this run's totals (score, blocking findings, and each validator's failures) with the ratchet file (default `.docguard/ratchet.json`, or the legacy `.docguard-ratchet.json`; specs/115-ratchet-gate). The exit code is then 0 (nothing got worse), 1 (worse) or 2 (no file, an unknown `--base`, a malformed exceptions file, or a ratchet from another DocGuard version). `--base <ref>` reads the file as committed at that ref, and `--base-baseline <file>` another file; with either, a lowered ratchet file fails. Clock- and commit-dependent validators (each marked `volatile` in the JSON) are reported but not gated unless `ratchet.gate` lists them. `.docguard/ratchet-exceptions.json` or the legacy `.docguard-ratchet-exceptions.json` (or `--exceptions <file>`) holds `{ target, accept, reason }`; each one used is printed. `docguard ratchet` compares the same way without the rest of `ci`. In CI always pass `--base`: without it the run compares with the ratchet file in the checkout, which the change itself can lower, and it prints a note saying so. A validator the ratchet records that no longer runs (turned off, or skipped) is worse unless an exception names it. `--ratchet` cannot be combined with `--threshold`, `--fail-on-warning` or `--fail-on-inconclusive` (exit 2, a usage error): it is a gate on its own. `--base` must not start with `-`, and the ratchet, base and exceptions files must be inside the project. The finding baseline (`.docguard.baseline.json`, or `.docguard/baseline.json` after consolidation) is a different file: it hides each known finding.

### `docguard ratchet`

**Write or check the totals that may not get worse.** The ratchet file records the score, the blocking findings and the failures of each validator. `ratchet` runs no second analysis: it reads the data `ci` computes. It is the same gate as `ci --ratchet`, without the rest of `ci`.

```bash
npx docguard-cli ratchet --update                       # Write the current totals; commit the file
npx docguard-cli ratchet                                # Compare with the file in the checkout
npx docguard-cli ratchet --base origin/main             # Compare with the file as committed at a ref
npx docguard-cli ratchet --base-baseline other.json     # Compare with another ratchet file
npx docguard-cli ratchet --exceptions exceptions.json   # Accepted values, each with a reason
```

The default file is `.docguard/ratchet.json`, or the legacy `.docguard-ratchet.json` (see [State files](configuration.md#state-files)). Exit codes: `0` nothing got worse, `1` a total got worse, `2` an input could not be read or compared. It differs from the finding baseline, which hides each known finding and fails on new ones.

### `docguard hooks` (deprecated)

**Install git hooks** for automatic validation. Deprecated since v0.20: new work uses `docguard init --with hooks`. The legacy form keeps working until v1.0 and prints a warning (`hooks --claude` is not deprecated).

```bash
npx docguard-cli hooks              # Install all hooks
npx docguard-cli hooks --list       # Show installed hooks
npx docguard-cli hooks --remove     # Remove hooks
```

**Hooks installed:**
- `pre-commit` → runs `docguard guard`
- `pre-push` → runs `docguard score` with threshold
- `commit-msg` → validates conventional commit format

Hooks go into the folder Git runs them from. That is `.git/hooks` (shared by the repository's linked worktrees). Or it is a `core.hooksPath` set in the repository's own configuration that points inside the repository (for example `.githooks`). DocGuard never writes, replaces or removes hooks in a folder other repositories use. Such a folder is a `core.hooksPath` from your global or system Git config, the command line, or one pointing outside the repository. There, `hooks` (with or without `--force`, `--auto-fix` or `--remove`) changes nothing and exits `1`. It prints the line to add to the shared hooks yourself, or how to give the repository its own folder. `--list` still works and says the folder is shared.

### `docguard watch`

**Live watch mode** — re-runs guard on file changes.

```bash
npx docguard-cli watch              # Watch and re-run guard
npx docguard-cli watch --auto-fix   # Also output AI fix prompts on failure
```

### `docguard badge` (deprecated)

**Generate shields.io badges** for README. Deprecated since v0.20: new work uses `docguard init --with badge`.

```bash
npx docguard-cli badge
npx docguard-cli badge --format json
```

### `docguard sync`

**Refresh code-truth sections** (`source=code`) from the scanners. A dry run by
default; `--write` applies. Only documents marked `<!-- docguard:generated true
-->` (or mapped through `docs.roles`) are written unless `--force` is given, and
a section drawn from partial evidence needs `--allow-partial`.

```bash
npx docguard-cli sync                         # preview
npx docguard-cli sync --write                 # apply
npx docguard-cli sync --write --force         # also documents not marked generated
npx docguard-cli sync --since main            # only sections whose sources changed
npx docguard-cli sync --tests                 # preview the TEST-SPEC Source-to-Test Map refresh
npx docguard-cli sync --tests --write         # apply it
```

`--tests` reconciles the TEST-SPEC Source-to-Test Map from disk. It drops
rows whose source file is gone, adds source and test pairs that now exist, and
reports tests whose source is gone. Like the other forms, it is a preview until
you add `--write`.

Sync never says "up to date" when it skipped a stale section: it names each
skipped section and the exact command that writes it. GST002 suggests the same
command (`--force` for an unmarked document). "Prose to review" names only the
prose sections a document has, or the document itself. `--since <ref>` exits 1
when git cannot resolve the ref; outside a git repository it notes "git
unavailable" and syncs everything.

### `docguard diff`

**Show gaps** between documentation and actual codebase.

```bash
npx docguard-cli diff
```

Each section lists what the docs name but the code lacks, and the reverse
(`--verbose` also lists the matches). The tech stack names the file behind
each detected technology, for example `+ Docker  (start.sh: docker run)`, and
`--format json` adds it as `evidence`. Documented tests are read the way guard's
DDF002 reads them, from the test-spec document `docs.roles` maps (by
default `docs-canonical/TEST-SPEC.md`), including names that match
`testPatterns`.

Every section reads the document guard reads for it. These are the API reference (falling back to the architecture document when there is none), the data model and the environment document. Each comes from its `docs.roles` mapping. When the default path is missing, it comes from the one canonical document with that file name in a subfolder (`docs-canonical/04-api/API-REFERENCE.md`). Routes compare as guard compares them. They compare case-insensitively only where the framework matches that way (ASP.NET Core; Express and Koa routers unless configured otherwise; see [case-sensitive route matching](reference/languages.md#case-sensitive-route-matching)). A case setting DocGuard cannot read is listed under API Routes with its file and line, and those routes compare exactly.

---

## Exit codes

| Command | `0` | `1` | `2` | `3` | `4` |
|---------|-----|-----|-----|-----|-----|
| `guard` | Pass | Errors; any warning with `--fail-on-warning` | Warnings only (`0` with `--warnings-exit-zero`) | Errors, no `.docguard.json` | Strict: a check examined nothing, or could not decide |
| `ci` | Pass | Blocked: errors, score under `--threshold`, `--fail-on-warning`, strict block, bad `--threshold` | Warnings only | not used | not used |
| `ratchet`, `ci --ratchet` | Nothing got worse | A total got worse | An input could not be read or compared | not used | not used |

Errors win over every other code. An unknown option, a `--format` value that the command does not support, or a `--dir` that does not exist exits `1` with a message (JSON with `--format json`), for every command. Ratchet refusals, such as an input that cannot be read or compared, stay `2`. `--format json` carries `exitCode` and `outcome` for `guard` and `ci`: gate on those two fields. See [Exit codes in CI](guides/ci.md) for pipeline examples.

## Deprecated forms

These commands still run until v1.0. They print a warning that names the replacement.

| Legacy form | Use instead |
|-------------|-------------|
| `docguard setup` | `docguard init --wizard` |
| `docguard agents` | `docguard init --with agents` |
| `docguard agents --sync` / `--check` | `docguard init --with agents --sync` / `--check` |
| `docguard hooks` | `docguard init --with hooks` |
| `docguard badge` | `docguard init --with badge` |
| `docguard llms` | `docguard init --with llms` |
| `docguard publish` | `docguard init --with publish` |
| `docguard impact` | `docguard diff --since <ref>` |

`docguard audit` is not deprecated: it is a permanent alias of `docguard guard`. The aliases `dx`, `gen`, `repair`, `update`, `traceability` and others were removed in v0.20.

## Global Flags

| Flag | Description |
|------|-------------|
| `--dir <path>` | Project directory (default: current directory); explicit selection suppresses ancestor-root guidance |
| `--format <type>` | Output format: `text` (default), `json`, `prompt` |
| `--verbose` | Show detailed output |
| `--profile <name>` | Profile: `starter`, `standard`, `cli`, `library`, `enterprise`, `enterprise-ai` (with `init`) |
| `--tax` | Show documentation tax estimate (with `score`) |
| `--alcoa` | Show the full ALCOA+ data integrity table (with `score`) |
| `--yes`, `-y` | Skip prompts (with `init`; alias of `--skip-prompts`) |
| `--auto-fix` | Output AI fix prompts on failure (with `watch`) |
| `--skip-prompts` | Suppress AI prompts after init |
| `--auto` | Auto-fix issues (with `fix` command) |
| `--doc <name>` | Target specific document (with `fix` command) |
| `--threshold <n>` | Minimum score for CI pass (with `ci` command) |
| `--fail-on-warning` | Fail on warnings with exit `1` (with `guard` or `ci`) |
| `--warnings-exit-zero` | Exit `0` instead of `2` on advisory warnings (with `guard` or `ci`) |
| `--consolidate-state` | Move legacy root state files into `.docguard/` (with `upgrade`; add `--write`) |
| `--fail-on-inconclusive` | Fail when a check could not decide: `guard` exits 4, `ci` blocks (`CI_INCONCLUSIVE_BLOCKED`) |
| `--force` | Overwrite existing files |
| `--help` | Show help |
| `--version` | Show version |

**Color.** DocGuard prints ANSI color only when stdout is a terminal. A non-empty `NO_COLOR` ([no-color.org](https://no-color.org)) turns it off. `FORCE_COLOR` turns it on even in a pipe (`FORCE_COLOR=0` turns it off). It wins over `NO_COLOR`, as in Node. `--stdout` (`memory --pack`, `llms`) prints the artifact with no banner.

Without `--dir`, a command remains scoped to the current directory. DocGuard
reads only bounded ancestors for an owning `.docguard.json`, npm `workspaces`, or
pnpm `packages` declaration. When one includes the selected package, human
stderr prints an exact `--dir` rerun; JSON/SARIF/JUnit runs receive a typed JSON
diagnostic on stderr. Stdout and the selected scan scope do not change. A nested
Git root prevents a suggestion from crossing into an outer repository.
