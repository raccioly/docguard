---
description: "Review implementation evidence and plan the spec completion transaction"
allowed-tools: Bash, Read
---

# DocGuard Spec Completion Review

Run after implementation or convergence. This hook plans the lifecycle gate; it
does not mark the feature verified without a reviewed rationale.

1. Resolve the current feature `spec.md` and read its `Spec ID` metadata.
2. Run `docguard guard --format json`. Stop on errors.
3. Refresh deterministic evidence with `docguard specs --write`, then review and
   commit that projection with the implementation.
4. Select the Git baseline that covers the implementation changes. Prefer the
   registry's prior reconciliation revision; otherwise use the feature branch's
   merge base with its configured default branch.
5. Run:

```bash
docguard specs complete --id <spec-id> --since <ref> --format json
```

   If SPC002 reports that the spec is not approved or its delivery is
   `planned`, ask the maintainer to approve it. You are an agent: never run
   `specs approve` or `specs complete` as if you were a person. Do it yourself
   only when `specs.approvers` in `.docguard.json` accepts `agent` for that
   step (`docguard specs approve --all --plan` and `specs complete --all --plan`
   print what each step accepts), and then always add
   `--as agent --role <your role> --model <your model>`. Otherwise the
   maintainer runs it:

```bash
docguard specs approve --id <spec-id> --delivery implemented --write
```

6. Review every reconciliation classification. Unsupported or ambiguous changes
   block completion. A possible implementation regression requires deciding
   whether to fix code, amend approved intent, or record an accepted deviation.
7. When the evidence is complete, present the exact reviewed write command to
   the maintainer. Apply it only when the maintainer supplies the rationale,
   and add `--as agent --role <your role> --model <your model>` when you run
   it yourself (SPC009 blocks it when the project does not accept agents):

```bash
docguard specs complete --id <spec-id> --since <ref> --canonical-doc <doc> --write --reason "<reviewed outcome>"
```

   `--canonical-doc <path>` (repeatable) and `--persistence living|flow_forward|flow_back`
   record the reviewed scope; never edit `.docguard/specs.json` (or the legacy
   `.docguard-specs.json`) by hand. Check off the last task and run
   `docguard specs --write` first, then commit the checked-off task, the registry
   and the outcome together.

The write records the outcome, advances delivery through `implemented` to
`verified`, and regenerates `.docguard/current-context.json` as one staged,
post-validated set. In-process write or validation failures roll the set back;
the command does not claim a durable journal across power loss or forced
termination.


## Running DocGuard

Run `docguard` from PATH when it is installed. Otherwise run
`npx --yes docguard-cli@0.54.0`, the release these instructions ship with, in its
place. Every `docguard …` command below means one of the two.
