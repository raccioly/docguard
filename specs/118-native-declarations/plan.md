# Implementation Plan: Declarations from C, C++, Swift and Objective-C++ (Design)

**Spec**: [spec.md](spec.md) (`docguard.native-declarations`)

## Summary

A design only. No code lands until the Open Decisions in the spec are answered.

## Technical Context

Node.js ESM CLI. The tree-sitter tier (spec 070) already loads vetted, sha256-pinned grammar files for C and C++, staged under `.docguard/ts/`. No new dependency is needed for C and C++; Swift and Objective-C would add two vetted grammar artifacts.

## Project Structure (proposed)

New: `cli/scanners/native-declarations.mjs` (readers per language, on the tree-sitter tier), a validator for FR-002, tests with the reporter's fixture. Changed: `cli/shared-languages.mjs` (`structure: true` for each language a reader covers, so `unanalyzed` stops naming it), `cli/evidence/manifest.mjs` (FR-004).

## Steps (proposed)

1. C and C++ declaration reader on the tree-sitter tier, with the reporter's fixture.
2. The documented-symbol check (FR-002), warn and `escalate`.
3. Measure precision on DocGuard and local projects; label 30 cases.
4. Follow-ups: the evidence adapter (FR-004), then plug-in parameters (FR-005), and Swift or Objective-C per decision 1.
