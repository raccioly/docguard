# Implementation Plan: Destructured Parameter Names in JSDoc

## Summary

Implements `spec.md` FR-001 and FR-002.

## Technical Context

Node.js ES modules, no new dependency. `checkJsDocParams` in `cli/scanners/code-comments.mjs` already collects each object pattern's keys and rest flag, and uses them for dotted names only.

## Project Structure

- `cli/scanners/code-comments.mjs`
- `tests/destructured-param-names.test.mjs`

## Approach

In the bare-name path, skip a tag when any object pattern holds the name as a key or has a rest element. The change can only remove findings.

Rejected: skipping every bare name on a function that has a destructured parameter. It would hide stale names that the signature does refute.
