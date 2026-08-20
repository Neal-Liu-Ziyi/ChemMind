# Auto R Research Workbench

Auto R is an evidence-driven closed-loop prototype for chemical reaction research. The current version uses clearly labeled simulated public sandbox data to validate this workflow:

1. Aggregate literature, successful experiments, failed experiments, and unknowns.
2. Maintain competing reaction hypotheses.
3. Generate and rank candidates for the next experiment.
4. Let researchers approve or defer experiments.
5. Ingest experimental results and update hypotheses.
6. Preserve a complete research event trail.

## Start Locally

Start or restart the complete local workbench from the repository root:

```bash
./start-auto-r.sh
```

The compatibility wrapper calls `scripts/start-local.sh`, safely stops only a previously confirmed Auto R process, and starts the API and web workbench on the same local server.

After startup, open `http://localhost:4173/#overview`.

You can also run `npm start`. Run all automated tests with:

```bash
npm test
```

## Monorepo Architecture

- `apps/web`: browser interface. The static HTML entry is in `public`; browser JavaScript and CSS source are in `src`.
- `apps/api`: Node.js REST API, separated into routes, services, and repositories.
- `apps/agent`: planned model and tool orchestration boundary. No AI agent is connected yet.
- `packages/research-core`: deterministic evidence, hypothesis, candidate, and research-cycle logic.
- `packages/chemistry`: reserved for chemistry validation, structure, and safety capabilities.
- `packages/contracts`: reserved for shared API and research-state schemas.
- `data/fixtures`: version-controlled simulated public seed data.
- `runtime`: ignored local state, uploads, logs, and generated outputs.
- `docs`: architecture, API, and research-method documentation.
- `scripts`: local development and migration utilities.
- `tests`: cross-application integration and end-to-end tests.

See `docs/architecture.md` for ownership boundaries and the current request flow.

## Current Boundaries

- Reaction names, conditions, and results in the sandbox are simulated and do not constitute real chemical findings.
- The current version does not call external models, databases, or laboratory instruments.
- Unpublished reactions should not be entered into the public sandbox. A private Project Adapter is planned for later.
- The current implementation demonstrates evidence accumulation and within-project adaptation. Cross-project self-evolution has not yet been established.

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
  api/                  REST API and local persistence boundary
  agent/                Planned AI agent orchestration
packages/
  research-core/        Closed-loop research domain logic
  chemistry/            Planned chemistry capabilities
  contracts/            Planned shared schemas
data/fixtures/          Public simulated seed data
runtime/                Ignored local state, uploads, and outputs
docs/                   Architecture and research documentation
scripts/                Local operational scripts
tests/                  Cross-module tests
```
