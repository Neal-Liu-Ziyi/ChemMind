# Auto R Architecture

Auto R is organized as a single repository with independently owned applications and shared packages. Directory boundaries are established now; process and deployment boundaries can remain simple until real usage requires them.

## Current Request Flow

```text
Browser -> apps/web -> apps/api/routes -> apps/api/services
        -> packages/contracts -> apps/api/repositories -> PostgreSQL
        -> packages/research-core -> apps/api/repositories -> PostgreSQL
```

## Ownership Boundaries

- `apps/web` owns browser rendering and user interaction. It does not read persistence directly.
- `apps/api/src/routes` owns HTTP parsing and response status codes.
- `apps/api/src/services` coordinates use cases and domain operations.
- `apps/api/src/repositories` owns PostgreSQL access, migrations, and transaction boundaries.
- `apps/agent` will own model orchestration and tool execution. It is currently a planned boundary only.
- `packages/research-core` owns deterministic research-domain behavior and has no HTTP or storage dependency.
- `packages/chemistry` will own deterministic chemistry validation and safety checks.
- `packages/contracts` owns shared project and evidence input contracts.
- `runtime` contains local uploads, logs, and generated outputs and must not be committed.

## PostgreSQL Source Of Truth

- `projects` stores project objectives and frozen research boundaries.
- `evidence_records` stores normalized evidence with source, basis, provenance, and three distinct timestamps.
- `audit_events` stores the append-only research replay.
- `research_workspaces` temporarily stores hypotheses, candidates, and experiments as JSONB while those next-stage contracts are being designed.
- Database triggers reject updates and deletes to evidence and audit rows. The only exception is the explicit public-sandbox reset transaction.

Files remain in `runtime/uploads` for now; only their future metadata and provenance belong in PostgreSQL. Semantic retrieval, `pgvector`, GraphRAG, and agent orchestration are not implemented in this milestone.

## Growth Decisions

The web app and API currently share one server and port. They should become separate deployment processes only when independent scaling, frontend build tooling, or remote deployment makes that separation useful. Agent execution should become a worker process when long-running tool calls are implemented.
