/**
 * GENERATED FILE — do not edit.
 * Regenerate with: npm run generate:precision-evidence
 * Source: benchmarks/baseline.json (reviewed precision benchmark).
 *
 * Every ratio here is benchmark precision on labeled, deliberately balanced
 * cases. It is not the probability that a finding in a user's repository is
 * real, and a code absent from `byCode` has no benchmark evidence at all.
 *
 * @implements docguard.precision-evidence-loop#FR-019
 */

export const PRECISION_EVIDENCE = Object.freeze({
  "$schema": "https://raccioly.github.io/docguard/schemas/docguard-precision-evidence.schema.json",
  "schemaVersion": 1,
  "measures": "benchmark-precision",
  "caveat": "Benchmark precision on a deliberately balanced corpus of 32 defect and 32 clean-control cases across 32 repository groups and 32 causal families. This is DocGuard's precision on labelled cases, not the probability that a finding in your repository is real; quote every ratio with its n and Wilson 95% bound.",
  "minN": 5,
  "source": {
    "manifestDigest": "sha256:80723982eca1b8cd1cd0681e6f667d2652b9b2738bca4c9f1def0255cb34130c",
    "toolVersion": "0.55.0",
    "toolRevision": "355ff2afc03411f2a9dfa3f29e7864f589c26e77",
    "detectorsDigest": "sha256:82147e31cb2aff256e2834383be9449be996e3ec55c21e174e1e31ddb2f5b611",
    "reviewStatus": "reviewed",
    "reviewedAt": "2026-12-19",
    "reviewer": "DocGuard maintainers",
    "limitations": "Finite scoped cases do not establish exhaustive detector correctness. ARC001, PSR006-008, STR004/008/009, the ten Phase 4 validators (API005, CHG001, DQ009, DRF002, ENV003, GST002, SCH002, TRC004, TSP003, XRF001), and CMT001/CMT002 are each measured by one synthetic single-pair fixture (below minN=5, backing off to aggregate tier). PSR008 has no real-repo positive. Synthetic pairs raising the Wilson bound do not mean stronger real-repo evidence."
  },
  "aggregate": {
    "cases": 64,
    "repositoryGroups": 32,
    "causalFamilies": 32,
    "truePositives": 33,
    "falsePositives": 0,
    "falseNegatives": 0,
    "cleanControls": 32,
    "cleanControlsWithFindings": 0,
    "precisionDenominator": 33,
    "precision": 1,
    "precisionInterval": [
      0.895727,
      1
    ],
    "recall": 1,
    "recallInterval": [
      0.895727,
      1
    ],
    "quotable": true,
    "notQuotableReason": null
  },
  "adjudicated": {
    "policyDisagreements": 0,
    "ambiguous": 0
  },
  "byValidator": {
    "apiSurface": {
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5."
    },
    "architecture": {
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5."
    },
    "changelog": {
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5."
    },
    "codeComments": {
      "cases": 4,
      "repositoryGroups": 2,
      "causalFamilies": 2,
      "truePositives": 2,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 2,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 2,
      "precision": 1,
      "precisionInterval": [
        0.342372,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.342372,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 2 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5."
    },
    "crossReference": {
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5."
    },
    "docQuality": {
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5."
    },
    "docSections": {
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5."
    },
    "drift": {
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5."
    },
    "environment": {
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5."
    },
    "generatedStaleness": {
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5."
    },
    "pathScopedRules": {
      "cases": 8,
      "repositoryGroups": 4,
      "causalFamilies": 4,
      "truePositives": 5,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 4,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 5,
      "precision": 1,
      "precisionInterval": [
        0.565509,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.565509,
        1
      ],
      "quotable": true,
      "notQuotableReason": null
    },
    "schemaSync": {
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5."
    },
    "security": {
      "cases": 20,
      "repositoryGroups": 10,
      "causalFamilies": 10,
      "truePositives": 10,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 10,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 10,
      "precision": 1,
      "precisionInterval": [
        0.72246,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.72246,
        1
      ],
      "quotable": true,
      "notQuotableReason": null
    },
    "structure": {
      "cases": 6,
      "repositoryGroups": 3,
      "causalFamilies": 3,
      "truePositives": 3,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 3,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 3,
      "precision": 1,
      "precisionInterval": [
        0.438494,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.438494,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 3 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5."
    },
    "testSpec": {
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5."
    },
    "todoTracking": {
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5."
    },
    "traceability": {
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5."
    }
  },
  "byCode": {
    "API005": {
      "status": "measured",
      "validators": [
        "apiSurface"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "ARC001": {
      "status": "measured",
      "validators": [
        "architecture"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "CHG001": {
      "status": "measured",
      "validators": [
        "changelog"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "CMT001": {
      "status": "measured",
      "validators": [
        "codeComments"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "CMT002": {
      "status": "measured",
      "validators": [
        "codeComments"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "DQ009": {
      "status": "measured",
      "validators": [
        "docQuality"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "DRF002": {
      "status": "measured",
      "validators": [
        "drift"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "ENV003": {
      "status": "measured",
      "validators": [
        "environment"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "GST002": {
      "status": "measured",
      "validators": [
        "generatedStaleness"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "PSR005": {
      "status": "measured",
      "validators": [
        "pathScopedRules"
      ],
      "cases": 4,
      "repositoryGroups": 2,
      "causalFamilies": 2,
      "truePositives": 2,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 2,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 2,
      "precision": 1,
      "precisionInterval": [
        0.342372,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.342372,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 2 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "validator",
        "key": "pathScopedRules",
        "cases": 8,
        "repositoryGroups": 4,
        "causalFamilies": 4,
        "truePositives": 5,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 4,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 5,
        "precision": 1,
        "precisionInterval": [
          0.565509,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.565509,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "PSR006": {
      "status": "measured",
      "validators": [
        "pathScopedRules"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "validator",
        "key": "pathScopedRules",
        "cases": 8,
        "repositoryGroups": 4,
        "causalFamilies": 4,
        "truePositives": 5,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 4,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 5,
        "precision": 1,
        "precisionInterval": [
          0.565509,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.565509,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "PSR007": {
      "status": "measured",
      "validators": [
        "pathScopedRules"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "validator",
        "key": "pathScopedRules",
        "cases": 8,
        "repositoryGroups": 4,
        "causalFamilies": 4,
        "truePositives": 5,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 4,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 5,
        "precision": 1,
        "precisionInterval": [
          0.565509,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.565509,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "PSR008": {
      "status": "measured",
      "validators": [
        "pathScopedRules"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "validator",
        "key": "pathScopedRules",
        "cases": 8,
        "repositoryGroups": 4,
        "causalFamilies": 4,
        "truePositives": 5,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 4,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 5,
        "precision": 1,
        "precisionInterval": [
          0.565509,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.565509,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "SCH002": {
      "status": "measured",
      "validators": [
        "schemaSync"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "SEC001": {
      "status": "measured",
      "validators": [
        "security"
      ],
      "cases": 4,
      "repositoryGroups": 2,
      "causalFamilies": 2,
      "truePositives": 2,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 2,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 2,
      "precision": 1,
      "precisionInterval": [
        0.342372,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.342372,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 2 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "validator",
        "key": "security",
        "cases": 20,
        "repositoryGroups": 10,
        "causalFamilies": 10,
        "truePositives": 10,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 10,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 10,
        "precision": 1,
        "precisionInterval": [
          0.72246,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.72246,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "SEC002": {
      "status": "measured",
      "validators": [
        "security"
      ],
      "cases": 4,
      "repositoryGroups": 2,
      "causalFamilies": 2,
      "truePositives": 2,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 2,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 2,
      "precision": 1,
      "precisionInterval": [
        0.342372,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.342372,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 2 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "validator",
        "key": "security",
        "cases": 20,
        "repositoryGroups": 10,
        "causalFamilies": 10,
        "truePositives": 10,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 10,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 10,
        "precision": 1,
        "precisionInterval": [
          0.72246,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.72246,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "SEC003": {
      "status": "measured",
      "validators": [
        "security"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "validator",
        "key": "security",
        "cases": 20,
        "repositoryGroups": 10,
        "causalFamilies": 10,
        "truePositives": 10,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 10,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 10,
        "precision": 1,
        "precisionInterval": [
          0.72246,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.72246,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "SEC005": {
      "status": "measured",
      "validators": [
        "security"
      ],
      "cases": 10,
      "repositoryGroups": 5,
      "causalFamilies": 5,
      "truePositives": 5,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 5,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 5,
      "precision": 1,
      "precisionInterval": [
        0.565509,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.565509,
        1
      ],
      "quotable": true,
      "notQuotableReason": null,
      "backoff": null,
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "STR001": {
      "status": "measured",
      "validators": [
        "structure"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "STR004": {
      "status": "measured",
      "validators": [
        "structure"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "STR008": {
      "status": "measured",
      "validators": [
        "structure"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "STR009": {
      "status": "measured",
      "validators": [
        "docSections"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "TDO002": {
      "status": "measured",
      "validators": [
        "todoTracking"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "TRC004": {
      "status": "measured",
      "validators": [
        "traceability"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "TSP003": {
      "status": "measured",
      "validators": [
        "testSpec"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    },
    "XRF001": {
      "status": "measured",
      "validators": [
        "crossReference"
      ],
      "cases": 2,
      "repositoryGroups": 1,
      "causalFamilies": 1,
      "truePositives": 1,
      "falsePositives": 0,
      "falseNegatives": 0,
      "cleanControls": 1,
      "cleanControlsWithFindings": 0,
      "precisionDenominator": 1,
      "precision": 1,
      "precisionInterval": [
        0.206543,
        1
      ],
      "recall": 1,
      "recallInterval": [
        0.206543,
        1
      ],
      "quotable": false,
      "notQuotableReason": "Only 1 labeled finding(s) behind this rate; DocGuard does not quote a point estimate below 5.",
      "backoff": {
        "tier": "aggregate",
        "key": "all-measured-codes",
        "cases": 64,
        "repositoryGroups": 32,
        "causalFamilies": 32,
        "truePositives": 33,
        "falsePositives": 0,
        "falseNegatives": 0,
        "cleanControls": 32,
        "cleanControlsWithFindings": 0,
        "precisionDenominator": 33,
        "precision": 1,
        "precisionInterval": [
          0.895727,
          1
        ],
        "recall": 1,
        "recallInterval": [
          0.895727,
          1
        ],
        "quotable": true,
        "notQuotableReason": null
      },
      "adjudicated": {
        "policyDisagreements": 0,
        "ambiguous": 0
      }
    }
  }
});
