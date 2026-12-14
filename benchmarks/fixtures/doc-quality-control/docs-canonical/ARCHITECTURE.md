# Architecture

## System Overview

The billing service processes incoming payment events in small deterministic batches throughout each minute. Workers read pending messages from the durable queue and verify every signature carefully. Validation handlers normalize schemas, check idempotency keys, and persist clean ledger records cleanly. Monitoring exporters publish clear latency gauges and alert operators when retries climb upward.
