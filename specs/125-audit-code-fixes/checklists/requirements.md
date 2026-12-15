# Requirements Checklist: Code Fixes From the 0.54 Audit

- [x] Every audit item was reproduced on main, or recorded as not reproduced (decision 6).
- [x] Each FR is testable and names the file it changes.
- [x] Exit code changes are listed: `ci --threshold` (FR-003), the GitLab component (FR-005), the pre-commit hooks (FR-006).
- [x] No finding message changes (decision 4).
- [x] Out of scope: markdown under `docs/` and `docs-canonical/`, root markdown, `llms*.txt`, the `[0.54.0]` CHANGELOG section.
