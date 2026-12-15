---
title: Compliance Profiles
parent: Guides
nav_order: 8
---

# Compliance Profiles

DocGuard has six profiles: `starter`, `standard`, `cli`, `library`, `enterprise` and `enterprise-ai`. Choose the one that fits your project. A profile says what kind of project this is and which documents it needs. It does not choose how strictly `guard` judges: that is the [enforcement mode](configuration.md#enforcement-mode), and the default is `strict` for every profile.

## The Problem: Document Tax

Requiring all 5 canonical docs for a weekend side project is too much. Requiring only ARCHITECTURE.md for a regulated enterprise app is too little, and it is risky. Profiles solve this.

## Profiles

### `starter` — For side projects and prototypes

```bash
npx docguard-cli init --profile starter
```

**Creates:** ARCHITECTURE.md, CHANGELOG.md, AGENTS.md, DRIFT-LOG.md

**Validators enabled:** structure, docsSync, changelog

**Validators disabled:** drift, architecture, testSpec, security, environment, freshness

**Use when:** Solo projects, hackathons, learning projects, and any project where some docs are better than none.

### `standard` — For team projects (default)

```bash
npx docguard-cli init                    # default profile
npx docguard-cli init --profile standard # explicit
```

**Creates:** All 5 canonical docs + AGENTS.md + CHANGELOG.md + DRIFT-LOG.md

**Validators enabled:** structure, docsSync, drift, changelog, testSpec, environment, freshness

**Validators disabled:** architecture (deep import analysis), security (secrets scanning). Under the default `strict` enforcement every registered validator runs anyway, and the errors of these two become warnings.

**Use when:** Active team projects, repos with 3 or more contributors, and any project that will last longer than a sprint.

### `cli` — For command line tools

```bash
npx docguard-cli init --profile cli
```

**Creates:** ARCHITECTURE.md, TEST-SPEC.md, SECURITY.md, ENVIRONMENT.md, plus AGENTS.md, CHANGELOG.md and DRIFT-LOG.md. It asks for no API reference and no data model, because a command line tool has no HTTP API or database.

**Validators enabled:** the same set as `standard`.

**Use when:** The project is a command line tool or script collection with no HTTP server and no database.

### `library` — For packages and libraries

```bash
npx docguard-cli init --profile library
```

**Creates:** ARCHITECTURE.md, API-REFERENCE.md, TEST-SPEC.md, plus AGENTS.md, CHANGELOG.md and DRIFT-LOG.md. API-REFERENCE.md is the reference for the public module API.

**Validators enabled:** the same set as `standard`.

**Use when:** The project is a package other code imports, and its public API matters more than a server or a database.

### `enterprise` — For regulated and critical projects

```bash
npx docguard-cli init --profile enterprise
```

**Creates:** All 5 canonical docs + all tracking files

**Validators enabled:** ALL, including architecture (import graph), security (secrets) and freshness

**Use when:** Regulated industries, SOC2/HIPAA compliance, critical production systems and enterprise monorepos.

The `enterprise-ai` profile is for projects under the EU AI Act. It adds Annex IV documentation, ALCOA+ alignment and strict freshness. Set it with `init --profile enterprise-ai` or in `.docguard.json`; both `init --help` and the config schema list it.

## Setting a Profile

### At init time

```bash
npx docguard-cli init --profile starter
```

### In `.docguard.json`

```json
{
  "profile": "enterprise"
}
```

### Overriding specific validators

A profile sets defaults. You can override any of them. This works under `"enforcement": "standard"`. Under the default `strict`, a `"validators": { "<key>": false }` entry does not switch a validator off. Use a reasoned waiver instead, or `"enforcement": "standard"`. See [Configuration](configuration.md#enforcement-mode).

```json
{
  "profile": "starter",
  "validators": {
    "freshness": true
  }
}
```

This uses the starter baseline and turns on the freshness checks. (Under `strict` every validator runs, so the override changes nothing there.)

## Graduating Between Profiles

As your project grows, move up one profile at a time:

```
starter  →  standard  →  enterprise
```

1. Start with `starter`: only ARCHITECTURE and CHANGELOG.
2. When your team grows, switch to `standard` to add all 5 docs.
3. When you need compliance, switch to `enterprise` to enable all validators.

Change the `"profile"` field in `.docguard.json`. Then run `docguard diagnose` to see what is missing.

## Measuring the Cost

```bash
npx docguard-cli score --tax
```

This shows the estimated weekly maintenance time. If the tax is HIGH, consider a lighter profile. If it is LOW, a stricter profile may help you.
