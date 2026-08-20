# Auto R Research Workbench

Auto R is an evidence-driven closed-loop prototype for chemical reaction research. The current version uses clearly labeled simulated public sandbox data to validate this workflow:

1. Aggregate literature, successful experiments, failed experiments, and unknowns.
2. Maintain competing reaction hypotheses.
3. Generate and rank candidates for the next experiment.
4. Let researchers approve or defer experiments.
5. Ingest experimental results and update hypotheses.
6. Preserve a complete research event trail.

## Start Locally

Prerequisites: Node.js 20+ and Docker Desktop. Keep Docker Desktop running while using the workbench.

Start or restart the complete local workbench from the repository root:

```bash
./start-auto-r.sh
```

The compatibility wrapper calls `scripts/start-local.sh`, starts PostgreSQL 16 through Docker Compose, safely stops only a previously confirmed Auto R process, runs database migrations, and starts the API and web workbench on the same local server.

After startup, open `http://localhost:4173/#overview`.

The browser and API use port `4173`. PostgreSQL listens only on `127.0.0.1:54329`.
You can run `npm start` only when PostgreSQL is already available. Run automated tests with:

```bash
npm test
npm run test:integration
```

## Project Management

Open `Projects` in the left navigation to manage every workspace from one place. The top project selector contains only active projects.

- The public simulation sandbox is protected. It can be opened or reset, but not archived or deleted.
- Active private projects can be archived. Archived projects remain visible in `Projects`, become read-only, and can be restored later.
- Permanent deletion is available only for archived private projects. The confirmation dialog requires the exact project name and shows how many local records will be removed.

## Monorepo Architecture

- `apps/web`: browser interface. The static HTML entry is in `public`; browser JavaScript and CSS source are in `src`.
- `apps/api`: Node.js REST API, PostgreSQL migrations, services, and repositories.
- `apps/agent`: planned model and tool orchestration boundary. No AI agent is connected yet.
- `packages/research-core`: deterministic evidence, hypothesis, candidate, and research-cycle logic.
- `packages/chemistry`: reserved for chemistry validation, structure, and safety capabilities.
- `packages/contracts`: shared project and evidence validation contracts.
- `data/fixtures`: version-controlled simulated public seed data.
- `runtime`: ignored uploads, logs, and generated outputs. Database data lives in a local Docker volume.
- `docs`: architecture, API, and research-method documentation.
- `scripts`: local development and migration utilities.
- `tests`: cross-application integration and end-to-end tests.

See `docs/architecture.md` for ownership boundaries and the current request flow.

## Current Boundaries

- Reaction names, conditions, and results in the sandbox are simulated and do not constitute real chemical findings.
- PostgreSQL now stores private projects, lifecycle status, append-only evidence, provenance timestamps, and audit events.
- The current version does not call external models, literature services, chemistry tools, or laboratory instruments.
- Unpublished data belongs in a private project, not in the public simulation sandbox.
- The current implementation demonstrates evidence accumulation and within-project adaptation. Cross-project self-evolution has not yet been established.
- Private projects do not yet have hypothesis authoring, so deterministic candidate generation remains available only where hypotheses already exist.

## Paper Evaluation Mapping

- Historical blind evaluation: use `available_to_system_at` to control which evidence is visible during each cycle.
- Failure-learning ablation: compare the complete system with a version that hides failure evidence.
- Persistent-state ablation: compare the evidence ledger with a stateless LLM baseline.
- Prospective closed loop: recommend a previously unperformed experiment and ingest the real result.
- Cross-reaction transfer: reuse the research core and replace only the Chemistry or Project Adapter.

## Project Structure

```text
apps/
  web/                  Browser workbench
  api/                  REST API, migrations, and PostgreSQL persistence
  agent/                Planned AI agent orchestration
packages/
  research-core/        Closed-loop research domain logic
  chemistry/            Planned chemistry capabilities
  contracts/            Shared input contracts and validation
data/fixtures/          Public simulated seed data
runtime/                Ignored uploads, logs, and outputs
docs/                   Architecture and research documentation
scripts/                Local operational scripts
tests/                  Cross-module tests
```
