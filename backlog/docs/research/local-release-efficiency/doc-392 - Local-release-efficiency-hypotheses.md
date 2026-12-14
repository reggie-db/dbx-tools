---
id: doc-392
title: Local release efficiency - hypotheses
type: other
created_date: '2026-12-14T21:00:30Z'
updated_date: '2026-12-14T21:00:47Z'
---
# Hypotheses

| ID | Falsifiable claim | Support/refutation test | Final state |
| --- | --- | --- | --- |
| H1 | Current npm and Python local publication is sequential. | Await npm before spawning Python would support it; start both handles before Promise.all refutes it. | Refuted by [current source](sources/doc-389%20-%20Local-release-efficiency-current-source-snapshot.md); saved output is consistent. |
| H2 | The previous compiler fan-out was faster overall. | Equivalent source/package set, cold/warm cache, hardware and side-effect-free workloads with phase time and memory measurements would decide. | Unknown: [history](sources/doc-390%20-%20Local-release-efficiency-historical-source-transitions.md) establishes more parallel compiler processes, not a speed result. |
| H3 | Current packing uses overlapping subprocesses. | Asynchronous process handles would support it; a synchronous callback/spawnSync refutes it. | Refuted by [packing and worker-pool source](sources/doc-389%20-%20Local-release-efficiency-current-source-snapshot.md). |
| H4 | Earlier local publication could reuse SHA-verified archives. | Candidate identity validation followed by archive-only upload supports it; rebuilding inside the local uploader refutes it. | Supported for the pre-October-4 design in [historical source](sources/doc-390%20-%20Local-release-efficiency-historical-source-transitions.md). Its end-to-end speed advantage is unknown. |
| H5 | Default local publication repeats compilation already performed by release validation. | A root compile inside the configured validation task would support it. | Refuted for the configured normal root test gate; optional earlier user builds and later demo vendoring are separate cases. See [current owners](sources/doc-389%20-%20Local-release-efficiency-current-source-snapshot.md). |
