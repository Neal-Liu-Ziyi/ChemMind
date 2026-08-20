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
- `packages/chemistry` will own deterministic chemistry validation, molecular feature generation, and safety checks.
- `packages/contracts` owns shared project, evidence, hypothesis, and reaction input contracts.
- `runtime` contains local uploads, logs, and generated outputs and must not be committed.

## PostgreSQL Source Of Truth

- `projects` stores project objectives and frozen research boundaries.
- `evidence_records` stores normalized evidence with source, basis, provenance, and three distinct timestamps.
- `hypotheses` stores the current hypothesis snapshot used by the research loop.
- `hypothesis_versions` stores every immutable hypothesis revision with its reason and source.
- `hypothesis_evidence_links` stores append-only supporting and opposing relationships with researcher rationale.
- `reaction_records` stores reaction-level outcomes, conditions, source Evidence relationships, and temporal provenance.
- `reaction_components` stores normalized component roles, names, raw SMILES, quantities, and validation status.
- `audit_events` stores the append-only research replay.
- `research_workspaces` temporarily retains a compatibility copy of hypotheses and stores candidates and experiments as JSONB while those later contracts are being designed.
- Database triggers reject updates and deletes to evidence, hypothesis versions, evidence relationships, reaction records, reaction components, and audit rows. The only exception is an explicit project cascade deletion or public-sandbox reset transaction.

Files remain in `runtime/uploads` for now; only their future metadata and provenance belong in PostgreSQL. Semantic retrieval, `pgvector`, GraphRAG, and agent orchestration are not implemented in this milestone.

## Reaction Data Boundary

Reaction Dataset V1 converts a researcher-confirmed result or literature example into a structured row without interpreting its chemistry. The source link is:

```text
Literature or experiment -> Evidence Ledger record -> Reaction record -> Components and conditions
```

CSV export flattens those normalized tables for feature engineering. The planned `packages/chemistry` stage will validate and canonicalize structures and derive descriptors or fingerprints before an ML training service consumes the data. No RDKit process or predictive model is connected in V1.

## Growth Decisions

The web app and API currently share one server and port. They should become separate deployment processes only when independent scaling, frontend build tooling, or remote deployment makes that separation useful. Agent execution should become a worker process when long-running tool calls are implemented.
