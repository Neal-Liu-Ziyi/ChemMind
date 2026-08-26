# Auto R Development Roadmap

This document is the living implementation order for Auto R. Update it in the same commit as every milestone that changes a module status, dependency, or capability boundary.

**Last updated:** 2026-08-26
**Current milestone:** V1 complete; V2 foundation planned across three tracks: Agent collaboration, knowledge retrieval, and a React + TypeScript + Vite Command Center
**Next delivery gate:** Freeze the V2 Research Brief, Agent Run, Task/Artifact, Capability Request/Registry, retrieval, review-item, Memory scope/lifecycle, Context Playbook/Delta, per-Agent Context Contract, Context Manifest, Harness-owned Context Controller, branch/fold, adaptive compression, and typed frontend contracts; establish the React + TypeScript + Vite shell in `apps/web`; then deliver one end-to-end reaction-optimization slice without allowing dynamically discovered tools, Context Deltas, unverified Memory, Agent preference, or lossy compression to bypass authorization and researcher confirmation.
**Current capability boundary:** Local deterministic RDKit encoding, immutable leakage-aware datasets, transparent local ridge/logistic baselines, and researcher-confirmed experiment feedback are connected. V2 Agent collaboration, active Tool/Skill discovery, private and shared Agent memory, Project/Program long-term memory, RAG/Graph RAG/Agentic RAG, Context Engineering, Agentic Context Playbooks, forced Context Management, Subagent Context Folding, ACON-inspired adaptive compression, a React + TypeScript + Vite frontend, structured extraction, SMARTS support, and optional chemistry-model providers are planned; no external model, semantic retrieval, dynamic Tool Registry/Router, managed Agent memory, Context Compiler, Context Playbook adaptation, Context Management Controller, branch/fold runtime, adaptive compressor, OCR, automatic experiment ranking, safety engine, reaction atom mapper, AI Agent, laboratory adapter, or equipment control is connected.

## Status Rules

| Status | Meaning |
| --- | --- |
| Complete | Database, API, UI, tests, and user documentation required by the milestone are implemented and verified. |
| In progress | The milestone is the active development focus. Its incomplete behavior must not be described as available. |
| Planned | Scope and dependencies are known, but implementation has not started. |
| Deferred | Intentionally postponed until a named prerequisite or evaluation gate is satisfied. |

## Implementation Order

| Order | Module | Status | Delivered or required outcome | Primary ownership |
| --- | --- | --- | --- | --- |
| 01 | Monorepo and local runtime | Complete | `apps`, `packages`, `runtime`, one root startup command, one safe shutdown command, local Node server, and protected Git boundaries. | Repository root |
| 02 | PostgreSQL and project lifecycle | Complete | Durable projects, public sandbox protection, archive, restore, explicit deletion, and migrations. | `apps/api`, `apps/web` |
| 03 | Evidence Ledger V1 | Complete | Immutable evidence content, source metadata, evidence basis, temporal provenance, audit replay, and guarded deletion of zero-reference accidental records. | `apps/api`, `packages/contracts`, `apps/web` |
| 04 | Hypothesis Management V1 | Complete | Competing hypotheses, immutable versions, evidence links, retirement, and candidate-generation gate. | `apps/api`, `packages/research-core`, `apps/web` |
| 05 | Reaction Dataset V1 | Complete | Structured components, conditions, outcomes, Evidence linkage, traceable editing, raw SMILES preservation, current-revision CSV export, and Replay changes. | `apps/api`, `packages/contracts`, `apps/web` |
| 06 | Literature Ingestion V1.1 | Complete | V1 ingestion plus document archive, restore, reference-aware deletion, local file cleanup, storage reconciliation, and lifecycle audit events. | `apps/api`, `apps/web`, `runtime/uploads` |
| 07 | Research Program Management V1 | Complete | Global Program -> Project context, dedicated Program management, explicit project ownership, counts, archive, restore, protected deletion, and lifecycle audit events. | `apps/api`, `apps/web`, PostgreSQL |
| 08 | Program Shared Literature and Cross-project Evidence V1 | Complete | Store one Program-owned source file, link it to multiple projects, and preserve project-specific Evidence with source-level provenance and reference-aware deletion. | `apps/api`, `apps/web`, `packages/contracts` |
| 09 | Research Landscape and Opportunity Backlog V1 | Complete | Capture themes, known results, conflicts, gaps, and constraints; convert evidence-grounded gaps into reviewed opportunities that can be promoted to projects. | `packages/research-core`, `apps/api`, `apps/web` |
| 10 | Project Relations, Selective Inheritance, and Knowledge Return V1 | Complete | Model parent, child, follow-up, and parallel projects; inherit selected records by reference; return approved results to the Program without copying provenance. | `apps/api`, `packages/research-core`, `apps/web` |
| 11 | Chemistry Encoding V1 | Complete | Validate and canonicalize SMILES and reaction structures, record explicit failures, and derive deterministic descriptors and Morgan fingerprints with RDKit-version provenance. | `packages/chemistry`, `apps/api`, `apps/web` |
| 12 | Modeling Dataset V1 | Complete | Produce immutable leakage-aware feature/target snapshots from validated reactions with explicit exclusions, reproducible cutoffs, grouped temporal splits, review UI, and exact CSV export. | `packages/modeling`, `apps/api`, `apps/web` |
| 13 | Baseline ML V1 | Complete | Train and evaluate snapshot-pinned ridge-regression and multinomial-logistic baselines with readiness gates, held-out comparators, uncertainty, immutable artifacts, and researcher review. | `packages/modeling`, `apps/api`, `apps/web` |
| 14 | Experiment Feedback Loop V1 | Complete | Atomically convert one researcher-confirmed approved-experiment result into immutable Evidence, a structured RDKit-encoded Reaction, and an idempotent result receipt with decision-cutoff provenance. Dataset snapshots and retraining remain explicit later actions. | `apps/api`, `packages/research-core`, `apps/web` |
| 15 | Hybrid Retrieval V1 | Deferred | Reframed into the V2 RAG Knowledge Base and Hybrid Retrieval track so lexical, dense, structure, graph, and Agentic retrieval share one source-span and evaluation contract. | `apps/api`, PostgreSQL |
| 16 | RAG and Literature Assistant V1 | Deferred | Reframed into the V2 retrieval, structured extraction, and review workflow; model output remains a source-grounded draft requiring researcher confirmation. | `apps/agent` |
| 17 | Research Brief and Run Specification V1 | Deferred | Reframed as the V2 Research Brief foundation so the mission, research mode, run instruction, information cutoff, and approval policy are versioned before Agent work begins. | `apps/api`, `apps/web`, `packages/contracts` |
| 18 | Agent Orchestration V1 | Deferred | Reframed as the V2 Agent workflow, which adds a visible Command Center, persisted runs, structured proposals, tool permissions, budgets, trace logs, and researcher review. | `apps/agent` |
| 19 | Laboratory and ELN Adapters | Deferred | Import instrument or ELN records with immutable provenance; no autonomous wet-lab execution in the initial scope. | Future adapters |
| 20 | V2 Research Brief and Research Modes | Planned | Capture one versioned mission with `optimization`, `discovery`, or `mechanism` mode, objective, scope, constraints, success criteria, safety boundaries, approved sources, and requested outputs. | `apps/api`, `apps/web`, `packages/contracts` |
| 21 | V2 React + TypeScript + Vite Web Foundation | Planned | Incrementally migrate the current `apps/web` static HTML/CSS/JavaScript implementation to React components and TypeScript, built by Vite, while preserving the existing REST API, URL workspaces, PostgreSQL contracts, public-sandbox behavior, and accessibility/visual regression coverage. Use React Router for workspace navigation and TanStack Query for server state; do not introduce Next.js unless a later deployment requirement justifies server rendering. | `apps/web`, `apps/api`, `tests` |
| 22 | V2 React Command Center | Planned | Build the first new V2 workspace on the React foundation, covering researcher conversation, mission summary, Agent Team status, run progress, source citations, generated artifacts, approvals, failures, and Research Replay. | `apps/web`, `apps/api` |
| 23 | V2 Agent Runtime and Run State | Planned | Persist conversations, messages, runs, ordered steps, tool calls, artifacts, retries, errors, approvals, model/tool versions, and budgets; connect the Responses/Agents runtime through a provider-neutral harness. | `apps/agent`, `apps/api`, PostgreSQL |
| 24 | V2 Multi-Agent Collaboration | Planned | Implement Supervisor/Manager, parallel Workers, typed Task/Findings/Review artifacts, deterministic handoffs, isolated per-agent state, explicit shared-memory access, and a Verifier/Citation Agent. | `apps/agent`, `apps/api`, `packages/contracts` |
| 25 | V2 Active Tool and Skill Discovery | Planned | Keep only minimal bootstrap capabilities in Agent context. Let an Agent emit a typed Capability Request when it identifies a gap; route first across trusted server/permission domains and then across Tool/Skill candidates; separate discovery, policy eligibility, authorization, schema loading, invocation, and unloading. Version a Tool Capability Registry with descriptions, examples, schemas, side effects, scopes, privacy, trust, cost/latency, health, and compatibility; support iterative toolchain extension without granting arbitrary installation or execution authority. | `apps/agent`, `apps/api`, `packages/contracts`, PostgreSQL |
| 26 | V2 RAG Knowledge Base and Hybrid Retrieval | Planned | Introduce provider-neutral literature search, source-span contracts, lexical plus dense retrieval, metadata filters, reranking, structure search, and evaluation against the existing PostgreSQL lexical baseline. | `apps/agent`, `apps/api`, `packages/contracts`, PostgreSQL |
| 27 | V2 Graph RAG and Chemistry Knowledge Graph | Planned | Build source-grounded entities and relations for documents, molecules, reactions, conditions, hypotheses, experiments, and mechanisms; support local, project-history, and global landscape queries with temporal provenance. | `apps/agent`, `apps/api`, `packages/chemistry`, PostgreSQL |
| 28 | V2 Agentic RAG | Planned | Let the Supervisor plan, fan out, reformulate, inspect, verify, and stop retrieval across lexical, vector, structure, and graph tools under explicit call, token, time, and evidence-coverage budgets. | `apps/agent`, `apps/api`, `tests` |
| 29 | V2 Agent Memory and State Management | Planned | Give each Agent private short-term working memory, provide typed Run-shared memory, expose permission-filtered Project/Program long-term memory, and version System procedural memory. Add Memory Candidate promotion, verification, provenance, supersession, expiration, retrieval, and cross-project isolation; confirmed scientific records remain authoritative rather than being copied into an uncontrolled memory store. | `apps/agent`, `apps/api`, `packages/contracts`, PostgreSQL |
| 30 | V2 Context Engineering and Prompt Assembly | Planned | Implement a Context Compiler that combines policy, Agent role, dynamically loaded tools/skills, Research Brief, Run state, scoped Memory, retrieved Source Spans, active Artifacts, Context Playbook items, recent interactions, trust labels, and output contracts under per-Agent Context Contracts. Persist a Context Manifest with source IDs, versions, information cutoff, token allocation, cache metadata, loaded capabilities, handoff inputs, and provenance for every model call. | `apps/agent`, `apps/api`, `packages/contracts`, PostgreSQL |
| 31 | V2 Agentic Context Playbook and Adaptation | Planned | Add Generator, Reflector, and Curator roles around execution feedback. Represent reusable strategies, failure modes, tool guidance, extraction rules, and guardrails as itemized Playbook entries with IDs, scope, provenance, helpful/harmful counters, confidence, status, supersession, and evaluation evidence. Apply localized Context Delta proposals and deterministic merge/deduplication instead of monolithic rewrites; keep Run-local deltas temporary and require validation/approval before Project, Program, or System promotion. | `apps/agent`, `apps/api`, `packages/contracts`, `tests`, PostgreSQL |
| 32 | V2 Context Management Controller and Context Folding | Planned | Make context management a Harness-owned policy rather than an optional Agent behavior. Classify every event and force one of `keep`, `filter`, `externalize`, `branch`, `fold`, `compress`, or `split`; prioritize deterministic Observation masking/externalization, enforce per-role soft/hard thresholds, move token-heavy independent work into bounded Subagent branches, validate typed Return Artifacts, fold completed branch trajectories while retaining Durable Session events, and stop out-of-scope or looping branches. | `apps/agent`, `apps/api`, `packages/contracts`, `tests`, PostgreSQL |
| 33 | V2 Adaptive Context Optimization, Compression, and Recovery | Planned | Add separate history and latest-observation compressors with versioned profiles and task-specific preservation contracts. Use ACON-inspired offline failure analysis to compare compressed trajectories with successful baselines, optimize natural-language compression guidelines, validate scientific/execution/auth/guardrail invariants, preserve credential references rather than secret values, tune thresholds, detect drift, checkpoint, and recover after restart. Evaluate process quality including main-thread growth, Observation share, branch scope, Return completeness, failed tools, repeated exploration, unnecessary compression, Playbook context collapse, and harmful deltas rather than rewarding only final-answer correctness. | `apps/agent`, `apps/api`, `tests`, PostgreSQL |
| 34 | V2 Structured Chemistry Extraction and Review | Planned | Extract source-grounded Reaction and Mechanism records, generate Evidence/Hypothesis drafts, preserve reported/observed/inferred/unknown status, validate citations, and publish only after researcher confirmation. | `apps/agent`, `packages/contracts`, `packages/chemistry`, `apps/web` |
| 35 | V2 Experiment Loop, Chemistry Models, and Evaluation | Planned | Produce reviewed Experiment Proposals, analyze confirmed results, add versioned SMARTS and optional Chemistry Model Providers such as MolTransformer, and validate optimization before discovery and mechanism modes. | `apps/agent`, `apps/api`, `apps/web`, `packages/chemistry`, `packages/modeling`, `tests` |

The product remains Chemistry-first. Stages 07-10 provide only the minimum research context and provenance needed for the Chemistry paper; they must not expand into a generic enterprise project-management product. Chemistry Encoding, modeling, and the experiment feedback loop remain the scientific core. This sequence is an architectural dependency decision, not a change of target domain.

## Agreed Product Sequence and Phase Gates

The V1 engineering modules through order 19 map to nine product stages below. V2 modules 20-35 follow the three coordinated tracks defined later in this document. A later stage or track must not be described as active until the named completion gate of its prerequisite has passed.

### Stage 1: Research Program Management V1

**Goal:** establish one consistent Chemistry Program -> Project context throughout the workbench.

**Delivered:** Program persistence and creation, explicit project ownership, Program-scoped selectors and filtering, a dedicated management view, lifecycle counts, archive and restore events, default-Program protection, and exact-name deletion for empty archived Programs.

**Completion gate:**

- Global Program -> Project selectors are consistent across every workspace.
- Programs have a dedicated management view with create, archive, restore, and protected permanent deletion.
- A Program with projects or dependent research records cannot be permanently deleted.
- Creating a project explicitly assigns the current Program, and switching Program never silently moves an existing project.
- PostgreSQL, API, UI, integration tests, and user documentation agree on Program lifecycle behavior.

### Stage 2: Program Shared Literature and Cross-project Evidence V1

**Goal:** let related Chemistry projects reuse a source without duplicating its bytes or losing project provenance.

**Delivered:** Program-owned SHA-256 document identity, automatic migration of existing Project documents, explicit Project links, Program-wide discovery and lexical access, separate Project Evidence spans, protected unlink and deletion rules, and shared-file preservation when a Project is deleted.

**Completion gate:**

- A distinct PDF is stored once at Program scope and deduplicated by SHA-256.
- Projects link to Program documents instead of copying document records or files.
- Multiple projects can create separate Evidence records from different spans of one Program document.
- Every Evidence record identifies its creating project, source document, page, quotation, and Program.
- Deleting a project removes its links only; a shared PDF remains while any project or Evidence reference depends on it.
- Existing project-owned documents migrate safely into the default Chemistry Program with rollback and verification.

### Stage 3: Research Landscape and Opportunity Backlog V1

**Goal:** turn Program-level evidence into a reviewable map of what is known and what may be worth testing next.

`Research Landscape` and `Opportunity Backlog` are two submodules of the same stage, not separate roadmap priorities. Landscape records themes, known results, competing approaches, conflicts, gaps, and constraints. Opportunity items reference those gaps and move through `draft -> under-review -> prioritized -> promoted-to-project`; the researcher may instead close an item before promotion.

**Delivered:** Program-level Landscape and Backlog workspace, claim/Evidence contracts, same-Program and private-Evidence guards, gap-derived Opportunities, deterministic review transitions, versioned Claim and Opportunity correction, source-Claim snapshots, guarded deletion or retirement based on downstream use, Program changes in Research Replay, append-only status history, researcher-confirmed Project creation, immutable origin snapshots, and reference-aware Project/Program deletion protection.

**Completion gate:** every Landscape claim and Opportunity has traceable supporting or opposing Evidence; promoting an Opportunity creates a project with an immutable origin snapshot and requires researcher confirmation.

### Stage 4: Project Relations, Selective Inheritance, and Knowledge Return V1

**Goal:** connect follow-up research without copying or obscuring history.

**Delivered:** same-Program parent, child, follow-up, and parallel Project relationships; directional-cycle and duplicate-active-link guards; researcher-selected Evidence, fixed Hypothesis versions, and Reaction records inherited by immutable reference; explicit relationship ending with retained provenance; researcher-confirmed return of observed non-literature Evidence to the Program; optional Landscape retirement or Opportunity closure; deletion protection, audit events, API coverage, and responsive UI.

**Completion gate:** projects can declare parent, child, follow-up, or parallel relationships; a new project inherits only researcher-selected Evidence, hypotheses, or dataset snapshots by reference; approved project results return to the Program and can update Landscape or Opportunity status without rewriting original records.

### Stage 5: Chemistry Encoding V1

**Goal:** establish the deterministic Chemistry layer required by the paper and by all later modeling.

**Delivered:** official RDKit JavaScript/WebAssembly integration, source-preserving molecule and reaction canonicalization, selected descriptors, Morgan radius-2 2048-bit fingerprints, exact toolkit and profile provenance, automatic encoding for new Reaction records, batch encoding for existing records, explicit invalid status and error details, enriched CSV export, append-only derived tables, and responsive Reaction Dataset review UI.

**Completion gate:** RDKit-backed parsing, source-preserving canonical SMILES, reaction structure handling, explicit validation failures, descriptors and fingerprints, and tool-version provenance are implemented and tested. Invalid structures never receive a canonical reaction representation or become silent modeling inputs. Chemistry-changing cleanup such as salt removal, neutralization, or tautomer selection remains outside this profile and must be introduced only as a separately versioned scientific decision.

### Stage 6: Modeling Dataset and Baseline ML V1

**Goal:** create reproducible chemistry training data and measurable non-agentic baselines.

**Delivered: Modeling Dataset V1 and Baseline ML V1**

Versioned feature/target contracts, explicit yield or outcome targets, information-cutoff eligibility, visible exclusion reasons, canonical-reaction grouped temporal splitting, immutable PostgreSQL snapshots and rows, Evidence reference protection, researcher-reviewed preview and freeze controls, frozen inspection, exact CSV export, Research Replay events, project isolation, and restart persistence are complete. Snapshot-pinned readiness checks, deterministic ridge regression and multinomial logistic regression, fixed chemistry features, training-only comparators, held-out metrics, deterministic bootstrap uncertainty, failure diagnostics, immutable artifacts and predictions, API/UI review, and responsive browser verification are also complete.

**Delivered Baseline ML safeguards:**

1. Training is blocked without an immutable snapshot, a held-out test partition, at least 8 training and 3 test rows, consistent finite features, and target-specific coverage.
2. Yield and outcome use transparent algorithms appropriate to their target rather than one opaque general model.
3. Every run is pinned to one snapshot, feature profile, algorithm version, parameter set, random seed, and evaluation protocol.
4. Train and held-out results are separated, compared with a training-only reference, and reported with uncertainty and diagnostics.
5. Model output remains researcher-reviewed analysis. It does not rank experiments, authorize work, or alter the Evidence Ledger.

**V1 boundary:** local predictive baselines are implemented, but experiment ranking and laboratory recommendation are not. A run is descriptive evaluation of one frozen dataset, not prospective validation and not an autonomous decision.

**Modeling Dataset V1 completion gate:** immutable dataset snapshots retain source Evidence, exact reaction revisions, encoding provenance, explicit eligibility decisions, and temporal cutoffs; deterministic train/test construction prevents record and grouped-chemistry leakage.

**Baseline ML V1 completion gate:** baseline models record their dataset snapshot, features, labels, parameters, metrics, and model versions; model outputs remain researcher-reviewed analyses rather than autonomous experiment orders.

### Stage 7: Experiment Feedback Loop V1

**Goal:** demonstrate that approved recommendations can produce structured success, failure, or inconclusive feedback for the next research cycle.

**Delivered:**

1. Add one explicit result-capture action from an approved experiment and preserve its candidate, decision, and information-cutoff provenance, plus model-run and snapshot provenance when a later candidate flow supplies them.
2. Create the result Evidence and structured Reaction atomically so one laboratory observation is never entered twice through separate forms.
3. Preserve separate observed and available-to-system times, raw structures, conditions, outcome, and researcher confirmation.
4. Make repeated submission idempotent and show the completed handoff in Research Replay.
5. Keep dataset snapshot creation and baseline retraining explicit researcher actions; a result must never rewrite an existing snapshot or model run.

```text
Researcher-approved experiment
  -> researcher performs or coordinates the experiment outside Auto R
  -> confirmed result
  -> atomic Evidence + Reaction + result receipt
  -> explicit researcher-reviewed dataset snapshot
  -> explicit reproducible retraining
```

**Completion gate passed:** one confirmed result is recorded once, preserves candidate, experiment, hypothesis, decision cutoff, and any applicable model provenance, enters both the research record and modeling pipeline, survives restart, and can be replayed from the information available at that time. The result does not authorize equipment, freeze a dataset, or retrain a model automatically.

### Stage 8: Semantic Retrieval, RAG, and Literature Assistant (reframed into V2)

**Goal:** improve discovery only after lexical and ML baselines can measure the improvement. This previously planned V1 stage now belongs to the V2 Knowledge and Retrieval track so Hybrid RAG, Graph RAG, Agentic RAG, structure retrieval, Context Engineering, Observation filtering, Subagent Context Folding, and adaptive context compression use one evaluation and provenance boundary.

**Completion gate:** an evaluation set compares lexical, semantic, and hybrid retrieval; every answer carries source spans; model output remains a proposal; no generated statement enters the Evidence Ledger without researcher confirmation.

### Stage 9: Research Brief and Agent Orchestration (V2 plan)

**Goal:** provide one explicit research mission and orchestrate already-validated capabilities rather than use an Agent to substitute for missing domain logic.

The V2 entry point is a structured `Research Brief`, not an unconstrained chat prompt. The previously planned V1 Research Brief and Agent entries are intentionally reframed into the V2 sequence above. Existing Program and Project fields will be consolidated rather than duplicated:

- Program direction defines the continuing Chemistry research area shared by related Projects.
- Project Brief defines the research question, objective, scope and exclusions, success criteria, resource limits, safety requirements, approved data sources, and requested outputs.
- Run Instruction defines the bounded task for one cycle, such as literature review, gap analysis, hypothesis revision, model evaluation, or candidate-experiment generation.
- Every run is pinned to the exact Brief version, run instruction, input-data cutoff, tool versions, and approval policy used at launch.

The Command Center becomes both the Research Mission summary and the run monitor. Retrieval, extraction, Evidence candidates, Landscape and Hypothesis drafts, modeling analyses, candidate experiments, and reports may be generated automatically into a review queue. Evidence confirmation, research conclusions, Opportunity promotion, hazardous experiment approval, wet-lab execution, and real result entry remain researcher-controlled actions.

**Research Brief completion gate:** a researcher can review and version one consolidated Project Brief without losing the existing Program and Project provenance; every proposed run has an explicit scope, expected outputs, budget, safety policy, and information cutoff.

**Agent completion gate:** tool permissions, budgets, versioned prompts, trace logs, failure handling, review queues, and human approval gates are enforced. Agent runs are evaluated against the deterministic retrieval, chemistry, modeling, and feedback baselines delivered in earlier stages.

## V2 Product Plan: Command Center and Research Workflow Agent

V2 turns the existing Chemistry-first workbench into a visible, researcher-controlled research workflow. The primary entry point is a Command Center with a conversation panel, a versioned Research Brief, a live run timeline, source citations, structured research artifacts, and explicit review actions. The conversation is an instruction surface; it is not a replacement for the Evidence Ledger, Hypothesis history, Reaction Dataset, or Research Replay.

### V2 Three Development Tracks

V2 is organized into three major tracks that share contracts but can progress in parallel:

| Track | Focus | Main deliverables | Dependency rule |
| --- | --- | --- | --- |
| A. Agent Platform | Supervisor, specialist Workers, multi-Agent collaboration, active Tool/Skill discovery, tool permissions, Run state, scoped Memory, Context Playbooks, Context Engineering, approvals, tracing, and recovery. | `apps/agent`, Agent Run tables, Task/Findings/Review/Capability Request/Context Delta contracts, Tool Capability Registry and hierarchical Router, private working memory, Run-shared memory, Project/Program memory access, procedural memory, Generator/Reflector/Curator, per-Agent Context Contracts, Context Compiler/Manifest, and a provider-neutral model harness. | Must use the existing Evidence, Hypothesis, Reaction, and Experiment APIs; discovery never grants authorization, Agents never install or invoke unapproved capabilities, silently promote working memory/Playbook deltas into scientific truth, or receive context outside their role and scope. |
| B. Knowledge and Retrieval | Lexical RAG, dense vector retrieval, Graph RAG, structure retrieval, Agentic RAG, source grounding, long-term memory retrieval, context selection, forced Context Management, Context Folding, and adaptive compression. | Passage/embedding indexes, Chemistry Knowledge Graph, retrieval router, reranker, verifier, scoped Memory retrieval, trust/freshness labels, Context Manifest inputs, Observation masking/externalization, branch/fold controller, ACON-inspired compression profiles, invariant validation, durable Research State, and reversible context construction. | Must preserve the current lexical retrieval as a measurable baseline, enforce Project/Program scope and information cutoffs, keep all derived indexes rebuildable, prevent the Agent from opting out of required context management, and evaluate filtering/folding/compression against unmodified trajectories before promotion. |
| C. React Product Surface | Incremental migration of the current `apps/web` frontend from static HTML/CSS/JavaScript to React + TypeScript, using Vite for development and production builds. | Typed React shell, React Router navigation, TanStack Query server state, route-compatible workspaces, conversation UI, Agent Team timeline, artifact review, approvals, citations, and Replay. | Must remain in this repository, reuse the existing REST API, preserve public-sandbox protections and URL behavior, and keep old workspaces usable until each replacement passes functional, responsive, accessibility, and visual regression gates. |

Track A and Track B meet at typed tools and source-grounded artifacts. Track C consumes those contracts and should not embed Agent prompts or database logic in UI components. The frontend migration is implemented directly in the existing `apps/web` workspace, not in a separate repository or by an autonomous Agent. It is incremental rather than a big-bang rewrite: existing workspaces remain usable while the React shell and Command Center are introduced, then each V1 workspace is migrated and the corresponding legacy HTML/JavaScript is removed only after parity verification.

See [`agent架构.md`](./agent架构.md) for the detailed multi-Agent roles, Task/Findings/Review protocol, active Tool/Skill discovery and authorization, private/shared/long-term Memory, Generator/Reflector/Curator Context Playbooks, Context Delta promotion, RAG routing, Chemistry Knowledge Graph, Context Compiler/Manifest, forced Context Management, Observation filtering, Subagent Context Folding, adaptive history/observation compression, recovery, permissions, and evaluation design. Frontend technology and migration decisions remain in this development roadmap rather than the Agent architecture document.

### V2 Frontend Stack and Migration Boundary

The V2 frontend stack is explicitly:

```text
React
  + TypeScript
  + Vite
  + React Router
  + TanStack Query
```

- React owns components, workspaces, dialogs, timelines, review surfaces, and local interaction state.
- TypeScript owns compile-time contracts for API responses, Research Briefs, Agent Runs, steps, artifacts, citations, approvals, and errors.
- Vite owns the local development server and production asset build; the resulting static assets continue to be served by the existing Node API process unless independent frontend deployment becomes necessary.
- React Router owns route-compatible workspace navigation and must preserve or explicitly migrate the current hash-based deep links.
- TanStack Query owns REST server state, request status, cache invalidation, retries, and background refresh. PostgreSQL and the API remain the source of truth.
- Next.js is not part of the V2 baseline because the current local research workbench does not require server-side rendering, SEO, or a second application server. It may be reconsidered only if a documented remote-deployment requirement justifies the additional runtime boundary.

The migration sequence is:

```text
existing apps/web HTML/CSS/JavaScript remains operational
  -> add the Vite + React + TypeScript build foundation in apps/web
  -> introduce the typed API client and shared Program/Project context
  -> migrate the application shell, navigation, settings, and routing
  -> build Command Center as the first V2 React workspace
  -> migrate Literature, Evidence, Hypotheses, Reactions, Modeling, and Replay incrementally
  -> remove each legacy implementation only after behavior and visual parity checks
  -> remove the final legacy entry after every workspace is migrated
```

This migration changes the frontend implementation, not the scientific ownership model. Existing REST contracts, PostgreSQL transactions, append-only records, researcher confirmation, public-sandbox protection, and Research Replay remain authoritative throughout the transition.

### V2 Objective

V2 must let a researcher describe a Chemistry research need in natural language and follow the complete path from question to reviewed next experiment:

```text
Researcher request
  -> versioned Research Brief
  -> literature search and source review
  -> structured chemistry extraction
  -> Evidence and Hypothesis drafts
  -> explicit Experiment Proposal
  -> researcher approval
  -> researcher-performed experiment
  -> confirmed result analysis
  -> next information-gaining experiment
```

The first end-to-end slice is Reaction Optimization because yield, selectivity, and condition changes provide measurable success criteria. The same contracts must then support New Reaction Discovery and Mechanism Study without creating three unrelated Agent implementations.

### V2 Research Modes

Every Research Brief declares one mode while sharing the same provenance and review workflow:

- `optimization`: improve yield, selectivity, conversion, or another explicit performance target while controlling the permitted condition variables.
- `discovery`: investigate a previously unreported transformation, reaction class, bond construction, or substrate scope with explicit novelty and evidence boundaries.
- `mechanism`: compare competing mechanistic explanations and design observations or controls that discriminate between them.

The mode changes the objective schema, success criteria, expected evidence, and experiment-planning prompts. It must not change the underlying rules for provenance, immutable history, researcher confirmation, or audit replay.

### V2 Sixteen-Step Delivery Sequence

The steps below are the V2 implementation order across three coordinated tracks. A later step may be prototyped, but it must not be described as available until its review, provenance, and regression gates have passed.

1. **Research Brief and mode contracts**: add a versioned mission object containing Program direction, Project objective, research mode, scope and exclusions, success criteria, resource limits, safety boundaries, approved sources, requested outputs, information cutoff, and approval policy. Existing Program and Project provenance remains authoritative; the Brief references it rather than duplicating it.

2. **React + TypeScript + Vite foundation and Command Center shell**: add the Vite build inside `apps/web`, introduce typed REST contracts, React Router, TanStack Query, shared Program/Project context, and a React application shell. Preserve current REST and URL behavior, then build the conversation, Brief, Agent Team, run timeline, artifact, approval, citation, and Research Replay surfaces before migrating the remaining V1 workspaces one by one.

3. **Agent Runtime and Run state**: persist conversations, messages, runs, ordered steps, tool calls, artifacts, retries, errors, approvals, model/tool versions, and budgets. The harness, session log, and execution environment must be independently restartable.

4. **Multi-Agent collaboration protocol**: implement Supervisor/Manager, parallel Workers, typed Task/Findings/Review artifacts, deterministic handoffs, isolated per-agent state, explicit shared-memory access, and a Verifier/Citation Agent. Agent-to-agent free-form transcript sharing is not the source of truth.

5. **Active Tool and Skill Discovery**: keep only minimal bootstrap capabilities in context. Let Agents emit typed Capability Requests that describe platform/permission domain, operation, target, expected input/output, side-effect level, privacy, and required scopes. Use hierarchical server/category then Tool/Skill routing, inject only selected versioned schemas/instructions, re-check authorization before invocation, support iterative discovery when capabilities are insufficient, and unload no-longer-needed definitions. Discovery must never auto-install untrusted MCP servers, grant new scopes, or expose credentials.

6. **RAG knowledge base and hybrid retrieval**: define provider-neutral search, document, page, passage, and source-span contracts; add lexical plus dense retrieval, metadata filters, reranking, structure search, and evaluation against the existing PostgreSQL lexical baseline.

7. **Graph RAG and Chemistry Knowledge Graph**: build source-grounded entities and relations for documents, molecules, reactions, conditions, hypotheses, experiments, and mechanisms. Support local entity queries, project-history queries, and global landscape queries with temporal provenance and source-span edges.

8. **Agentic RAG orchestration**: let the Supervisor plan, fan out, reformulate, inspect, verify, and stop retrieval across lexical, vector, structure, and graph tools under explicit call, token, time, and evidence-coverage budgets.

9. **Agent Memory and State Management**: give every Agent isolated short-term working memory, expose typed Run-shared memory, retrieve Project/Program long-term memory through explicit scope and permission filters, and version System procedural memory. Memory Candidates require provenance, verification, promotion, supersession, expiration, and deletion rules; confirmed Evidence, Hypotheses, Reactions, Experiments, and audit records remain the authoritative long-term scientific memory.

10. **Context Engineering and Prompt Assembly**: implement per-Agent Context Contracts and a Context Compiler that selects, filters, orders, budgets, trust-labels, and serializes system policy, role instructions, dynamically loaded capability schemas, Research Brief constraints, Run state, scoped Memory, retrieved Source Spans, active Artifacts, Context Playbook entries, recent interactions, and output contracts. Persist a replayable Context Manifest for every model call, including prompt/tool/skill/schema versions, information cutoff, source IDs, token allocation, cache metadata, loaded capabilities, and handoff inputs.

11. **Agentic Context Playbook and Adaptation**: treat reusable context as itemized Playbook entries rather than a monolithic prompt. A Generator produces trajectories and marks useful/misleading entries; a Reflector extracts concrete lessons from successes, failures, tool errors, compression drift, and verification outcomes; a Curator proposes localized Context Deltas. Deterministic merge/deduplication updates only targeted entries, tracks helpful/harmful counters, confidence, provenance, scope, supersession, expiry, and evaluation evidence, and prevents brevity bias/context collapse. Run-local deltas may remain temporary; Project/Program/System promotion requires policy checks, held-out evaluation, and approval.

12. **Context Management Controller and Context Folding**: make context management mandatory and Harness-owned. On every Tool/Agent event, choose `keep`, `filter`, `externalize`, `branch`, `fold`, `compress`, or `split` using per-role soft/hard thresholds and task boundaries. Filter or mask irrelevant Observation fields first, externalize complete payloads behind recoverable IDs, branch token-heavy independent subtasks into isolated Subagent contexts, disallow nested branches in the initial version, validate scope and typed Return Artifacts, fold only completed branches, retain all branch events in the Durable Session, and force checkpoint/compression/task split when the main thread reaches its hard threshold.

13. **Adaptive Context Optimization, Compression, and Recovery**: use separate history and observation compressors with versioned profiles. Compare uncompressed successful trajectories with compressed failures, identify the first divergence and missing/distorted state, update natural-language compression guidelines offline, evaluate candidates on held-out tasks, and promote only approved profiles. Preserve scientific values, execution variables, credential references, authorization requirements, tool preconditions, guardrails, negative evidence, Source Spans, checkpoints, and restart state; never place raw secrets in model context. Evaluate Observation/main-thread token distribution, branch scope, Return completeness, failed tool calls, repeated exploration, unnecessary branches, Playbook context collapse, harmful deltas, and compression decisions in addition to final task correctness.

14. **Structured chemistry extraction and review**: extract source-grounded Reaction and Mechanism records, generate Evidence/Hypothesis drafts, preserve reported/observed/inferred/unknown status, validate citations, and publish only after researcher confirmation.

15. **Experiment loop and Chemistry Model Providers**: produce reviewed Experiment Proposals, analyze confirmed results, add versioned SMARTS and optional Chemistry Model Providers such as MolTransformer, and keep model output as a provenance-bearing proposal rather than Evidence truth.

16. **Mode generalization and evaluation**: validate the complete workflow on Reaction Optimization first, then extend it to New Reaction Discovery and Mechanism Study. Each mode requires fixed Tool Discovery, retrieval, Context Playbook, source-grounding, extraction, human-review, isolation, Memory, Context Manifest, filtering/folding, compression and recovery evaluation sets; compare static versus on-demand tools, full versus incremental Context rewrites, raw/mask/summary/folding strategies, main-thread/total tokens, branch scope, Return completeness, context collapse, harmful deltas, and deterministic baselines.

### V2 Approval and Safety Boundary

The Agent may search, read, compare, extract, calculate, and draft. It may not silently publish scientific records or perform consequential actions. The following actions remain researcher-controlled:

- publishing Evidence or Hypothesis drafts;
- approving an Experiment Proposal;
- freezing a Modeling Dataset;
- starting a Baseline Model Run;
- resolving a Landscape Claim or Opportunity;
- entering or correcting a real experimental result;
- approving any hazardous or regulated laboratory activity.

All generated artifacts must retain source references, model/tool versions, input cutoff, confidence, and a clear draft or confirmed status. The Agent must prefer `unknown` or `insufficient information` over inventing a missing condition, structure, mechanism, or safety conclusion.

### V2 First Vertical Slice

The first V2 delivery is deliberately narrow:

```text
Researcher describes a yield-optimization problem
  -> Command Center creates a Research Brief
  -> Agent searches approved literature sources
  -> Agent extracts structured reaction conditions
  -> Researcher reviews Evidence drafts
  -> Agent proposes competing Hypotheses
  -> Researcher reviews an explicit Experiment Proposal
  -> Existing feedback flow records the result
  -> Agent analyzes the result and proposes the next experiment
```

This slice must work without automatically publishing model output, without requiring a laboratory adapter, and without making external literature access a hidden dependency. After it passes, the same workflow can be parameterized for discovery and mechanism studies.

### V2 Completion Gate

V2 is complete only when a researcher can start one version-pinned run from Command Center, observe every step, inspect source-grounded structured extraction, review and confirm Evidence/Hypothesis/Experiment artifacts, record a result through the existing immutable feedback loop, and receive a traceable next-step analysis. The run must survive restart, preserve all provenance, expose failures and retries, and remain separate from autonomous laboratory control. Agents must request capabilities on demand through a versioned Registry and hierarchical Router; discovery never implies authorization, only minimal approved Tool/Skill contracts enter context, and unavailable/revoked capabilities have explicit fallback. Agent memory must preserve private versus shared scope and confirmed scientific truth. Context Playbooks must update through Generator/Reflector/Curator deltas and deterministic merge rather than full rewrites, preserve provenance/conflicts, prevent harmful promotion and context collapse, and support rollback. Every model call must have a replayable Context Manifest. The Harness must force required filtering, externalization, branching, folding, compression, or task splitting. Full tool and branch events remain recoverable; folded Return Artifacts preserve scope, sources, conflicts, unknowns, errors, variables, and dependencies. Approved capability, Playbook, and context policies must not introduce privilege expansion, secret leakage, unsupported claims, API misuse, out-of-scope work, repeated exploration, missing negative evidence, or regression relative to their baselines.

## Completed Milestone: Literature Ingestion and Document Lifecycle V1.1

### Delivery Sequence

1. **Document identity and storage**: stream PDFs into ignored local runtime storage; persist SHA-256, filename, size, project ownership, and parse status in PostgreSQL.
2. **Page extraction**: extract text page by page while retaining PDF page number, text-item position, parser version, and failure details.
3. **Lexical retrieval**: index extracted text with PostgreSQL full-text search and return page-scoped matches with short context.
4. **Review workspace**: list Program documents with current-Project link state, show processing status, search within one document, and open the matching PDF page.
5. **Evidence confirmation**: create one atomic Evidence record from a selected passage and preserve its document, page, quotation, and locator relationship.
6. **Document lifecycle**: separate active and archived sources, preserve read and search access after archive, restore sources, and permanently delete only unreferenced PDFs after exact-title confirmation.
7. **Reliability gate**: verify deduplication, project isolation, reference-aware deletion, local file cleanup, archived/public write protection, restart persistence, and responsive behavior.

### V1 Scope

- Text-based PDF files stored locally under `runtime/uploads/literature`.
- One immutable document version per distinct file hash.
- Page-level text and location metadata.
- Keyword and phrase retrieval; no semantic interpretation.
- Researcher review before Evidence Ledger insertion.
- Evidence defaults to `Literature` and `Reported by source` when created from a quoted passage.
- Original PDF remains the source of truth; extracted text or Markdown is derived data only.
- Referenced PDFs cannot be permanently deleted; archive preserves their Evidence provenance and restore returns them to active use.

### Explicitly Not In V1

- OCR for scanned PDFs.
- Reliable automatic extraction of complex tables, schemes, or molecular structure images.
- Embeddings, semantic search, RAG, GraphRAG, or Agentic RAG.
- Model-written summaries automatically entering the Evidence Ledger.
- Automatic conversion of literature passages into validated Reaction Dataset records.

### Storage Maintenance Safety

- At API startup and on demand from Settings, the server checks managed PDF files against database references without automatically deleting original PDFs.
- Files matching the managed `literature/<two-hex-shard>/LIT-<uuid>.pdf` layout but lacking a database reference are reported and preserved; unrelated entries are also preserved.
- If PostgreSQL is unavailable, or any database-referenced PDF is missing, the check reports failure without deleting anything. This prevents an incomplete or alternate database view from being mistaken for permission to remove files.
- Deleting an unreferenced document or project removes its exact PDF and then removes the shard directory only when it is empty. Referenced documents remain protected; archive is the safe alternative.

### Completion Criteria

- A researcher can upload a text-based PDF into an active private project.
- The system records processing, ready, OCR-required, or failed state without losing the original file.
- Search results identify the correct PDF page and display matching context.
- A confirmed result creates an immutable Evidence record with a durable source span; only a zero-reference accidental record can be deleted with explicit confirmation and a retained Audit event.
- Duplicate uploads in the same Program reuse one document by file hash and create only the missing Project link.
- Unreferenced PDFs can be deleted with exact-title confirmation, including their local files and derived pages, while referenced PDFs are protected.
- The feature passes contract, repository, API, restart-persistence, project-isolation, and responsive UI checks.
- README, architecture, API documentation, and this roadmap reflect the delivered behavior and remaining boundaries.

## Dependency Rationale

```text
Projects, PostgreSQL, Evidence, hypotheses, reactions, and literature spans
  -> Program context and lifecycle
  -> Program-shared literature and cross-project Evidence
  -> Research Landscape and Opportunity Backlog
  -> Project relations, selective inheritance, and knowledge return
  -> Chemistry validation and encoding
  -> Leakage-aware modeling dataset snapshots
  -> Baseline ML analyses
  -> Experiment-result feedback and reproducible retraining
  -> V2 Research Brief, Agent Run, and shared Artifact contracts
  -> V2 React + TypeScript + Vite foundation in apps/web
  -> Typed REST client, React Router, TanStack Query, and visible Command Center
  -> Tool/Skill Capability Registry, active requests, hierarchical routing, and authorization
  -> Evaluated lexical, dense, hybrid, and structure retrieval
  -> Chemistry Knowledge Graph and Graph RAG
  -> Agentic RAG and bounded parallel Workers
  -> Agent-private, Run-shared, Project/Program, and procedural Memory
  -> Memory Candidate verification, promotion, supersession, and expiration
  -> Per-Agent Context Contracts, Context Compiler, and Context Manifest
  -> Context trust/freshness filtering, budgeting, caching, and typed handoffs
  -> Generator, Reflector, Curator, Context Delta, and versioned Playbook
  -> Grow-and-Refine, deterministic merge, promotion gates, and collapse rollback
  -> Harness-owned Context Management Controller and Observation-first masking
  -> Bounded Subagent branches, Return validation, and Context Folding
  -> ACON-inspired history and observation Compression Profiles
  -> Invariant validation, failure-driven profile optimization, checkpoints, and restart recovery
  -> Structured chemistry extraction and Verifier review
  -> V2 Evidence, Hypothesis, and Experiment Proposal approval
  -> V2 experiment-result analysis and next-step loop
  -> V2 Chemistry Model Providers, SMARTS, and mode evaluation
  -> Laboratory and ELN adapters
```

Program-shared sources must precede Landscape and cross-project knowledge flow so later claims retain one resolvable provenance chain. Chemistry encoding must precede chemistry ML so invalid structures do not become silent inputs. The feedback loop must precede V2 Agent orchestration. Baseline retrieval and ML evaluation must precede external-model behavior. Research Brief, Run, Task, Artifact, Capability Request/Registry, source-span, Memory scope/lifecycle, Context Playbook/Delta, Context Contract/Manifest, Context Controller, branch/fold, and adaptive-compression contracts must be frozen before broad Agent behavior. The React shell can proceed in parallel but only consume these contracts. Dynamic Tool/Skill Discovery begins only after trust, scope, side-effect, authorization, credential-proxy, version, health and event-log rules exist; discovery never loads arbitrary external code. Agentic RAG begins only after retrieval can be evaluated independently. Long-term Memory begins only after scientific-record and promotion rules exist. Context Playbook adaptation begins only after Generator/Reflector/Curator roles, deterministic merge, Run-local isolation, held-out evaluation and rollback exist. Context Engineering begins only after roles, dynamically loaded capabilities, Memory, Playbook, retrieval and Artifact contracts are typed. Context Folding begins only after branch scope and Return rules; adaptive compression begins only after Manifest replay, unmodified baselines, invariant validation and recovery checkpoints exist.

## Maintenance Protocol

1. Update `Last updated`, `Current milestone`, and `Next delivery gate` when active work changes.
2. Change a status to `Complete` only when its completion criteria and relevant automated checks pass.
3. Update capability boundaries whenever a real external service or model is connected or removed.
4. Add one changelog row for every completed milestone or material re-scope.
5. Link detailed design decisions from this file instead of duplicating architecture or API documentation.

## Roadmap Changelog

| Date | Change |
| --- | --- |
| 2026-08-26 | Expanded V2 into three coordinated tracks and 16 delivery steps. Added MCP-Zero-inspired Active Tool/Skill Discovery with minimal bootstrap capabilities, typed Capability Requests, a versioned Capability Registry, server/category then Tool/Skill routing, staged schema loading, iterative capability extension, explicit discovery/authorization/invocation separation, trust/privacy/side-effect/version/health filtering, Tool Proxy credentials, unloading, fallback and evaluation. Added ACE-inspired Agentic Context Playbooks with Generator/Reflector/Curator, itemized strategy/failure entries, helpful/harmful feedback, localized Context Deltas, deterministic merge, Grow-and-Refine, scope-specific promotion, held-out evaluation, context-collapse detection and rollback; full Prompt/Playbook rewrites are prohibited. Retained Agent Memory, RAG/Graph RAG, Context Compiler/Manifest, forced Context Management/Folding, ACON compression, and React + TypeScript + Vite migration boundaries. `docs/agent架构.md` remains Agent-only; dynamically discovered capabilities and Context Deltas never bypass authorization, scientific records, researcher confirmation or safety policy. |
| 2026-08-23 | Completed Experiment Feedback Loop V1 with one atomic researcher-confirmed Evidence, structured RDKit Reaction, and immutable result receipt; separate reaction and hypothesis outcomes; decision-cutoff and optional model provenance; idempotent retry and conflict protection; restart persistence; Research Replay; and desktop/narrow-screen UI verification. Dataset freezing and retraining remain explicit actions. Startup and Settings storage checks were also tightened to preserve every original PDF unless the researcher confirms deletion of that specific unreferenced document. Hybrid Retrieval V1 is next. |
| 2026-08-22 | Completed post-delivery Modeling Dataset usability corrections: Inspect now identifies and scrolls to the selected frozen snapshot, and shared workspace notifications render above Settings and other modal dialogs with responsive viewport bounds. |
| 2026-08-22 | Completed Baseline ML V1 with snapshot readiness gates, deterministic ridge regression and multinomial logistic regression, fixed chemistry features, held-out comparator metrics, bootstrap uncertainty, immutable PostgreSQL artifacts and predictions, API and restart coverage, Research Replay, and responsive browser verification. Experiment Feedback Loop V1 is next. |
| 2026-08-22 | Defined the future automated entry point as a versioned Research Brief plus bounded Run Instruction, with the Command Center serving as mission summary and run monitor. Automatic outputs remain reviewable proposals; Evidence confirmation, consequential decisions, hazardous actions, and real experimental results remain researcher-controlled. Baseline ML V1 remains the immediate next milestone. |
| 2026-08-22 | Completed Modeling Dataset V1 with explicit targets and cutoffs, deterministic eligibility and exclusions, grouped temporal train/test construction, immutable PostgreSQL snapshots, Evidence protection, exact CSV export, Replay events, API and restart coverage, responsive UI verification, and refresh-context correction. Baseline ML V1 is next. |
| 2026-08-22 | Consolidated local startup into root `start-auto-r.sh`, added `stop-auto-r.sh` to close every confirmed workspace service and stop PostgreSQL without deleting data, and defined the next Modeling Dataset V1 implementation slice and its non-ML boundary. |
| 2026-08-22 | Added versioned Claim and Opportunity correction, creation-time source-Claim snapshots, Draft reset after Under Review edits, guarded unused-Claim and Draft-Opportunity deletion, referenced-Claim retirement, field-level Program entries in Research Replay, and concise page-summary-short-ID Evidence labels. |
| 2026-08-22 | Added guarded deletion for unused accidental Evidence with complete downstream-reference counts, transactional rechecking, one-step researcher confirmation, Literature-span cleanup without PDF deletion, and retained Audit history. Referenced Evidence remains immutable and protected. |
| 2026-08-22 | Completed Chemistry Encoding V1 with local RDKit parsing, append-only canonical structures, explicit invalid results, molecular descriptors, Morgan fingerprints, toolkit-version provenance, automatic and batch encoding flows, enriched CSV export, PostgreSQL immutability coverage, and responsive browser verification. Modeling Dataset V1 is next. |
| 2026-08-22 | Completed Project Relations, Selective Inheritance, and Knowledge Return V1 with same-Program relationship controls, reference-only Evidence/Hypothesis/Reaction inheritance, immutable ended-history, researcher-confirmed Program returns, optional Landscape/Opportunity resolution, deletion protection, PostgreSQL integration coverage, and responsive browser verification. Chemistry Encoding V1 is next. |
| 2026-08-21 | Completed Research Landscape and Opportunity Backlog V1 with Evidence-grounded Program claims, gap-derived Opportunities, controlled review states, researcher-confirmed Project promotion, immutable origin snapshots, lifecycle protection, PostgreSQL integration coverage, and responsive browser verification. No model-generated claims are in scope. |
| 2026-08-20 | Completed Program Shared Literature and Cross-project Evidence V1 with one Program-owned PDF, explicit Project links, cross-project discovery and search, Project-specific Evidence provenance, SHA-256 reuse, safe migration, and reference-aware deletion. |
| 2026-08-20 | Completed Research Program Management V1 with global Program -> Project context, an independent Programs view, safe archive and restore rules, protected permanent deletion, lifecycle persistence, integration tests, and responsive browser verification. |
| 2026-08-20 | Agreed the nine-stage Chemistry-first product sequence, reclassified Research Program Management V1 as in progress until global context and lifecycle gates pass, and moved the experiment feedback loop before semantic retrieval, RAG, and Agent orchestration. |
| 2026-08-20 | Delivered the Research Program Management core for the Chemistry-first hierarchy; moved shared literature, Landscape, and cross-project lineage ahead of Chemistry Encoding. Added guarded automatic literature-storage reconciliation and empty-shard cleanup. |
| 2026-08-20 | Added responsive Appearance settings, transparent local-storage locations, safe Finder access, and PDF.js page rendering with lexical-query highlighting. |
| 2026-08-20 | Completed Literature Document Lifecycle V1.1 with active and archived views, restore, reference-aware deletion, exact-title confirmation, local file cleanup, and lifecycle audit events. |
| 2026-08-20 | Completed Literature Ingestion V1 after contract, PostgreSQL, restart-persistence, HTTP, deletion-cleanup, and responsive browser verification. Research Program Management became the next organizing layer. |
| 2026-08-20 | Created the living roadmap after Hypothesis Management V1 and Reaction Dataset V1; started Literature Ingestion V1. |
