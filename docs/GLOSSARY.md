---
title: Glossary
parent: Reference
nav_order: 10
---

# Glossary

<!-- One row per concept. Use is the term to write. Avoid lists other names for
the same concept, separated by commas; DocGuard reports them in prose (GLS001).
Code, links, quotes and the headings DocGuard requires are not checked. -->

| Use | Avoid | Meaning |
|---|---|---|
| canonical docs | canonical documents, canonical documentation | The documents under `docs-canonical/`, or the ones `docs.roles` maps, that state the design. |
| finding | | One result of a check, with a stable code such as `GLS001`. |
| validator | | A group of checks that reads one part of the project, for example Doc-Quality. |
| check | | One test that a validator runs. `guard` counts checks as passed or not. |
| agent | | An AI coding agent, such as Claude Code or Codex, that reads the docs and changes the code. |
| spec | | A feature description under `specs/`, written with Spec Kit. |
| finding baseline | | `.docguard/baseline.json` (legacy name `.docguard.baseline.json`), written by `guard --update-baseline`: the known findings, each hidden so that only a new one fails. |
| ratchet file | | `.docguard/ratchet.json` (legacy name `.docguard-ratchet.json`), written by `ratchet --update`: totals (score, blocking findings, failures per validator) that `ci --ratchet` does not let get worse. |
| person | | Someone who reviews and approves work, as opposed to an agent. A lifecycle record without an approver means a person. |
| approver | | Who recorded a spec's approval or completion: a person or an agent, with a role. `specs.approvers` decides which kinds each step accepts. |
| Spec Kit | | GitHub's spec-driven workflow. DocGuard is one of its extensions. |
| guard | | The command that runs every validator and sets the exit code. |
| strict | | The default enforcement mode: a validator that applies and checked nothing fails the run. |
| glossary | | This file: one term for each concept, read by the Glossary validator. |
| state file | | One of the nine files DocGuard keeps in the repository to remember a decision, such as the spec registry or the finding baseline. See the State files table in `docs/configuration.md`. |
| canonical name | | The path of a state file inside `.docguard/`, for example `.docguard/specs.json`. |
| legacy name | | The older root path of a state file, for example `.docguard-specs.json`. DocGuard still reads it when the canonical name is absent. |
