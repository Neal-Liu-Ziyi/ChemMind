# Auto R Research Workbench

Auto R is an evidence-driven closed-loop prototype for chemical reaction research. The current version uses clearly labeled simulated public sandbox data to validate this workflow:

1. Aggregate literature, successful experiments, failed experiments, and unknowns.
2. Maintain competing reaction hypotheses.
3. Generate and rank candidates for the next experiment.
4. Let researchers approve, defer, or modify experiments.
5. Ingest experimental results and update hypotheses.
6. Preserve a complete, append-only research event trail.

## One-Command Start or Restart

If the script is not executable, run this once:

```bash
chmod +x start-auto-r.sh
```

Start or restart the service with:

```bash
./start-auto-r.sh
```

The script safely identifies and stops the previous Auto R service before launching a new instance. It only stops a process when its working directory matches this project and its command includes `server.mjs`, which protects unrelated programs.

After startup, open `http://localhost:4173/#overview`.

You can also run `npm start`, but that command does not stop a previous service automatically.

Run automated tests with:

```bash
npm test
```

## Current Architecture

- Frontend: a desktop workspace built with HTML, CSS, and browser JavaScript.
- Backend: a Node.js REST API in `server.mjs`.
- Research engine: deterministic candidate scoring and hypothesis updates in `lib/research-engine.mjs`.
- Storage: a local append-oriented JSON research ledger in `data/runtime-state.json`.
- AI agent: not connected. The interface reports this explicitly and does not present the rule engine as an LLM agent.

The navigation is module-based. Selecting an item in the left sidebar replaces the active workspace; modules are not presented as one continuous scrolling page.

## Current Boundaries

- Reaction names, conditions, and results in the sandbox are simulated and do not constitute real chemical findings.
- The current version does not call external models, databases, or laboratory instruments.
- Unpublished reactions should not be entered into the public sandbox. A separate private Project Adapter will support them later.
- The current implementation demonstrates evidence accumulation and within-project adaptation. Cross-project self-evolution has not yet been established.

## Paper Evaluation Mapping

- Historical blind evaluation: use `available_to_system_at` to control which evidence is visible during each cycle.
- Failure-learning ablation: compare the complete system with a version that hides failure evidence.
- Persistent-state ablation: compare the evidence ledger with a stateless LLM baseline.
- Prospective closed loop: after deployment, let the platform recommend a previously unperformed experiment and ingest the real result.
- Cross-reaction transfer: reuse the core engine and replace only the Chemistry or Project Adapter.

## Project Structure

```text
server.mjs                 Local service and API
lib/research-engine.mjs    Closed-loop state, candidate scoring, and hypothesis updates
data/seed.json             Initial simulated public sandbox state
public/                    Research workbench interface
test/                      Core closed-loop tests
```
