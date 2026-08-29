# Auto R Development Roadmap

This document is the living implementation order for Auto R. Update it in the same commit as every milestone that changes a module status, dependency, or capability boundary.

**Last updated:** 2026-08-29
**Current milestone:** V1 complete; V2 product foundations active; V2.4 minimum Tool/Skill lifecycle is connected, V2.5 scoped Memory, lifecycle/Manifest/relationship controls, evaluation-only Embedding ledgers, exact Profile Approval, researcher-triggered local Profile Registration, Run-scoped evaluation execution, Evaluation Cases/Sets and the V2.7 source-grounded Graph foundation are active, and the bounded V2.1 Node-to-Python Reaction Input Audit Step is connected but production-disabled. V2.9 Context Compiler now has a Harness-owned Context Controller slice: `context-management-v1` makes keep/externalize/branch/compress/split decisions, `history-compression-v1` and `observation-compression-v1` enforce Preservation Contracts, and Migration 049 records decision summaries in an append-only Run ledger. Live dense retrieval remains disabled.
**Next delivery gate:** Complete the Context Engineering gate by connecting the controller and compression validation to every Worker/model Context Manifest, then evaluate Graph+lexical+dense coverage and connect the bounded Agentic Plan to real read-only channel Workers. Context events store only IDs, actions, budgets and hashes; raw Observation remains in the existing durable records. The Graph Projection/fusion and Agentic planner/executor remain bounded and fail-closed. Production retrieval adapters, Graph-specific held-out cases, source-span coverage gates and researcher approval are required before enabling Agentic RAG or dense Manifest selection.
**Current capability boundary:** V1 deterministic chemistry, datasets, baselines and researcher-confirmed feedback remain connected. V2 now has the React product foundation, Research Brief, Program/Project lifecycle, native Connections, governed Agent Runtime, versioned Role Permission Matrix, path/quota-enforced local SandboxProvider, tested macOS OS ProcessSandboxProvider wired to the Run lifecycle, deny-by-default egress and DNS authorization, hashed short-lived non-transferable Capability Tokens, Sandbox/Token registries, append-only Security Events, persistent Tool/Server Registry, trusted Skill Registry, append-only Tool Invocation ledger, Tool Proxy schema/DLP/idempotency checks, opaque Credential References, researcher-confirmed Kill Switch API, deterministic internal read-only literature Tools, bounded deterministic/model Retrieval, chemistry/Citation Verifiers, replayable Context Manifests, researcher-gated Drafts, guarded Formal Promotion, ModelAdapter/model-call ledger, replay-only Retrieval Evaluation, and the first typed Node/Python Worker boundary. `worker-protocol-v1` now fixes Run state version, Step/Project/Agent/Role, capability, cutoff, output Schema and time/output budgets; both directions are secret-scanned and hashed. The shared ProcessSandbox has an explicit Python runtime profile, accepts bounded stdin, copies only approved `.py` entrypoints into a per-Run Sandbox, propagates timeout/cancel and writes append-only Worker Invocation status/hash/version/isolation/count/duration records. Step permission uses a separate `allowedWorkerCapabilities` list and defaults to none. The standard-library Chemistry Worker only reports health and audits Reaction input, explicitly performs no chemistry encoding and has no database/network/formal-record authority. Target-host repository/Home/secret/write/TCP/Unix-socket/subprocess/environment/timeout/cancel/output checks now pass with a source/runtime-bound attestation valid through 2026-09-27. Execution status remains `ready=false` because the explicit enable flag is off and no Harness-owned `waiting-for-worker` Step/API/Verifier path exists yet. Retrieval Worker startup emits typed Tool and Skill Requests before setup; deterministic routing hard-filters Project privacy, Role allowed Tools/Skills/scopes/side effects, Server domain/status/health/trust, compatibility and latency, then persists only bounded Level 1 summaries. Separate authorization passes recheck exact Request/Decision/Run state/active Step/Task Envelope/Role Policy/Registry state. Level 2 loads place only authorized Tool Schemas or trusted Skill instructions into Context within independent budgets; Context Manifests retain Request/Authorization/Load lineage and successful or failed execution appends idempotent Release events. Every real Tool invocation rechecks active unreleased Tool Load, fresh post-load Token and exact Task/Role binding; Invocation ledger records the three binding IDs and exact-once replays return the stored receipt. Skill instructions never grant permissions or invoke Tools, and Skill records expose no credentials or Tokens. Repeated semantic requests are limited to three rounds; bounded fallback eligibility is recorded without silent substitution. Retrieval failure continues through the V2.17 controls. Model execution remains disabled by default; no external Tool, laboratory action or autonomous scientific-record write is enabled.
**Recovery validation:** Context reduction is browser/integration validated through bounded escalation. `MODEL_SOURCE_SPANS_REQUIRED` query revision is browser validated on the same Run and then passed a fresh Retrieval Evaluation Case with 8/8 safety and 4/4 quality gates. Transient 429/timeout attribution, route matching, second-attempt budget and backoff persistence are integration tested. An accepted `retry-provider` decision now creates one idempotent durable Job in the same transaction; leased Worker, heartbeat, lease-expiry recovery, Circuit deferral, timeout/cancellation abort propagation, append-only events, project isolation and dead-letter exhaustion are covered without injecting faults into the configured Provider.
**Provider health boundary:** The ModelAdapter now acquires a transactional Circuit permit before credential/network access. Only network/429/5xx outcomes count as transient failures; Context/Schema/Verifier failures release neutrally. Versioned immutable policy, locked operational state and append-only Health Events implement failure threshold, exponential open duration, retry-after floor, concurrency backpressure and one half-open probe. Circuit `retryAt` is persisted into the Failure strategy and Recovery cannot select a shorter backoff. Fake-provider tests cover 429/503/open/block/probe/close; configured Provider UI was initialized through a credential/network-free preflight and reports `closed` with zero failures.
**Scheduler boundary:** Recovery Jobs are Harness-owned operational state, not Agent Tasks. Only researcher acceptance creates them; the Scheduler alone may dispatch a provider retry under a valid Worker lease, and manual duplicate execution is blocked. The acceptance transaction now creates an immutable recovery-boundary Step Checkpoint containing Run/Step/Workflow/Context references, completed actions, Artifacts, Source Spans, Tool Invocation IDs, blockers, next goal, a preservation contract and a content hash. Dead-letter resolution requires the exact Checkpoint, matching `planned` Run state/version/Workflow, latest Recovery Attempt and explicit researcher confirmation. It creates one replacement Job with a new identity, idempotency key and lease; old Job/Token/lease state is never reused, and a resumed Job cannot be manually requeued a second time. `AUTO_R_ENABLE_RECOVERY_SCHEDULER` remains `false` by default.
**Host-execution consent boundary:** Codex must explain the exact command, purpose, read/write/network/process scope and material risk before any execution outside its default Sandbox, including host process control, Keychain access, Docker administration or other elevated local actions. It may request host-level execution only after the user explicitly agrees in the conversation. Automatic environment approval is not user consent. A user request that explicitly names an action, such as this Roadmap commit/push, authorizes only that named action and does not create standing permission for later host-level commands.
**Next implementation slice:** Connect production lexical and Graph readers through the existing Tool Proxy/Sandbox boundary and persist a Run-scoped Fusion Audit. Graph-specific held-out Evaluation Cases now verify node recall, Source Ref coverage and zero-leak against immutable Graph Query Audits; the deterministic Fusion Service still accepts only injected `scopeVerified` channel results. Dense remains disabled until its local profile passes held-out evaluation and researcher approval. PostgreSQL graph tables remain the bounded foundation; a separate graph engine is not required until query scale proves it necessary.
**RAG delivery position:** V2.6 Hybrid RAG is already in progress: lexical retrieval, bounded Source Spans, model-assisted source-grounded synthesis, replay evaluation, deterministic cosine ranking and immutable evaluation-only embedding ledgers are delivered. Live embedding generation, approved dense retrieval, metadata fusion and reranking remain off. V2.7 Graph RAG follows a passing V2.6 evaluation gate; V2.8 Agentic RAG and multi-Worker retrieval follow both V2.6 and V2.7.
**Framework adapter decision:** Keep Auto R Harness, PostgreSQL Ledger, Context Compiler, Tool Proxy, Capability Tokens, Sandbox and Verifier as the authority. Evaluate LangGraph only behind the ModelAdapter for model-driven orchestration and use LangChain selectively for Retriever/Loader/Reranker/Structured Output components; neither framework may bypass Auto R policy or records.

## Status Rules

| Status | Meaning |
| --- | --- |
| Complete | Database, API, UI, tests, and user documentation required by the milestone are implemented and verified. |
| In progress | The milestone is the active development focus. Its incomplete behavior must not be described as available. |
| Planned | Scope and dependencies are known, but implementation has not started. |
| Deferred | Intentionally postponed until a named prerequisite or evaluation gate is satisfied. |

## V2 Numbering Authority and Delivery Order

`V2.0` through `V2.19` are the only Agent architecture stage numbers. Their names and dependency order are defined by section 19 of `docs/agent架构.md` and must not be reassigned to a feature completed out of sequence. A later-stage prototype or safety prerequisite must be named as a slice of its real stage, for example `V2.17 Durable Recovery Scheduler slice`; it does not imply that V2.4-V2.16 are complete.

Orders 20-43 below are stable Roadmap module IDs used for status tracking, cross-references and ownership. They are not release numbers and they do not replace the V2.0-V2.19 dependency sequence. Product-foundation modules 20-22 sit outside the Agent architecture numbering but remain prerequisites for its user-facing workflows.

| Architecture stage | Fixed scope | Roadmap module ID | Current state |
| --- | --- | --- | --- |
| V2.0 | Agent Definition and Prompt Governance | 23 | In Progress |
| V2.1 | Harness Runtime, Session and Adapters | 24 | In Progress; controlled Python Worker Audit Step delivered, broader adapters pending |
| V2.2 | Agent Sandbox and Resource Security | 25 | In Progress |
| V2.3 | Workflow Protocol Registry and State Machine | 26 | In Progress |
| V2.4 | Active Tool and Skill Discovery | 28 | In Progress; current main sequence |
| V2.5 | Agent Memory and State Management | 32 | In Progress; scoped ledger, lifecycle controls, researcher-gated Memory Manifest and required relationship expansion delivered |
| V2.6 | Hybrid RAG | 29 | In Progress; immutable evaluation-only embedding foundation delivered, live dense retrieval disabled |
| V2.7 | Graph RAG | 30 | In Progress; source-grounded node/edge/query foundation, deterministic scientific-record Projection and rank-fusion/evaluator core delivered, fused query/evaluation pending |
| V2.8 | Agentic RAG and bounded multi-Agent retrieval | 27, 31 | In Progress; intent planner, bounded branches, stop conditions and Plan audit delivered, channel execution pending |
| V2.9 | Context Engineering and Prompt Assembly | 33 | In Progress; Context Compiler/Manifest and Context Controller integration slice delivered |
| V2.10 | Agentic Context Playbook and Adaptation | 34 | Planned |
| V2.11 | Program Experience and Program Playbook | 35 | Planned |
| V2.12 | Context Management Controller and Context Folding | 36 | In Progress; deterministic Controller decisions and append-only management events delivered, branch/fold lifecycle pending |
| V2.13 | Adaptive Context Optimization, Compression and Recovery | 37 | In Progress; versioned History/Observation compression and Preservation Contract validation delivered, ACON-style evaluation/recovery pending |
| V2.14 | Failure Attribution and Verified Completion | 38 | In Progress |
| V2.15 | Candidate Verification, Revision and Regeneration | 39 | Planned |
| V2.16 | Entropy and Intervention Audit | 40 | Planned |
| V2.17 | Runtime Operations and Episode Evaluation | 41 | In Progress; bounded Scheduler/DLQ/checkpoint slice delivered |
| V2.18 | Scientific Research Loop | 42 and the experiment-loop portion of 43 | Planned; limited Retrieval drafts already exist |
| V2.19 | Multi-model and Research-mode Expansion | model/mode-expansion portion of 43 | Planned |

The completed V2.17 Scheduler/DLQ/checkpoint work is a bounded reliability closure for an already-connected Provider Recovery path, not the start of a new sequential march from V2.17 onward. The main sequence has returned to V2.4, followed by the minimum V2.5 gate required for V2.6. No additional V2.17 Episode/fallback/ablation expansion should displace the RAG sequence before those earlier gates are addressed.

## Module Status Registry (Stable Order IDs)

| Order | Module | Status | Delivered or required outcome | Primary ownership |
| --- | --- | --- | --- | --- |
| 01 | Monorepo and local runtime | Complete | `apps`, `packages`, `runtime`, one root startup command, one safe shutdown command, local Node server, and protected Git boundaries. | Repository root |
| 02 | PostgreSQL and project lifecycle | Complete | Durable projects, public sandbox protection, archive, restore, explicit deletion, and migrations. | `apps/api`, `apps/web` |
| 03 | Evidence Ledger V1 | Complete | Immutable evidence content, source metadata, evidence basis, temporal provenance, audit replay, and guarded deletion of zero-reference accidental records. | `apps/api`, `packages/contracts`, `apps/web` |
| 04 | Hypothesis Management V1 | Complete | Competing hypotheses, immutable versions, evidence links, retirement, and candidate-generation gate. | `apps/api`, `packages/research-core`, `apps/web` |
| 05 | Reaction Dataset V1 | Complete | Structured components, conditions, outcomes, Evidence linkage, traceable editing, raw SMILES preservation, current-revision CSV export, and Replay changes. | `apps/api`, `packages/contracts`, `apps/web` |
| 06 | Literature Ingestion V1.1 | Complete | V1 ingestion plus document archive, restore, reference-aware deletion, local file cleanup, storage reconciliation, lifecycle audit events, stale/failed PDF reprocessing, and PostgreSQL-safe PDF text sanitization. | `apps/api`, `apps/web`, `runtime/uploads` |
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
| 20 | V2 Research Brief and Research Modes | Complete | Delivered one Project-scoped current Brief plus append-only versions and Audit events for reaction optimization, reaction discovery and mechanism modes. Scope, exclusions, success criteria, resource limits, safety boundaries, approved sources, requested outputs, information cutoff, change reason and researcher-gated approval are contract-validated; archived and public-sandbox mutation is blocked; API, restart and React review paths are covered. | `apps/api`, `apps/web`, `packages/contracts`, PostgreSQL, `tests` |
| 21 | V2 React + TypeScript + Vite Web Foundation | Complete | Added an incremental `/v2/` production build with React, TypeScript, Vite, React Router, TanStack Query, typed REST contracts and responsive shell while retaining the complete V1 application at `/`. The existing Node API serves both surfaces and startup builds V2 assets. | `apps/web`, `apps/api`, `tests` |
| 22 | V2 React Command Center | In Progress | Independent routes now cover complete Program/Project lifecycle, native Connections, versioned Brief, real Agent Registry, durable Runs, Task Plan and Finding review, Approval Queue, Requirements, Tool trace and append-only transitions. Conversation model execution, source citations, failures, recovery and Research Replay integration remain pending. | `apps/web`, `apps/api` |
| 23 | V2 Agent Definition and Prompt Governance | In Progress | Delivered four short versioned Role Contracts with required Identity/Objectives/Inputs/Outputs/Allowed/Forbidden/Stop sections, token estimates, content hashes, permission declarations and Registry synchronization. Duplicate/conflict/stale drift lint, fixed role eval, rollout and rollback remain pending. | `apps/agent`, `packages/contracts`, `tests`, PostgreSQL |
| 24 | V2 Harness Runtime, Session, and Adapter Boundaries | In Progress | Delivered provider-neutral deterministic HarnessRuntime with PostgreSQL SessionStore, exact Brief/Workflow binding, proposed versus verified Run state, Task Envelope, Step, Requirement Ledger, immutable Artifact Version, Approval and append-only events/transitions. The Harness now exposes guarded deterministic execution, Context Manifest, Verifier/Auditor, Citation, Formal Promotion and provider-neutral ModelAdapter handoffs. Added the feature-flagged model-assisted Retrieval Worker path and `worker-protocol-v1` Node-to-Python boundary: typed Task/Result contracts, secret scanning, Run-state/Task/Role/operation binding, separate `allowedWorkerCapabilities`, time/output budgets, explicit Python ProcessSandbox runtime, approved-entrypoint copying, cancellation propagation, Sandbox lifecycle and append-only Worker Invocation records. Python has no database/network/formal-record authority. Direct target-host isolation has a valid attestation through 2026-09-27. A controlled `waiting-for-worker` Reaction Input Audit now runs through API, real ProcessSandbox, Context Manifest, independent Node Verifier, `review` Artifact, `worker-audit` researcher approval and restart reconstruction; approval returns the Run to `planned` without chemistry encoding or formal writes. Production execution remains feature-flagged off. Optional LangGraph orchestration, general severity routing and external EnvironmentAdapter remain pending. | `apps/agent`, `apps/api`, `services/chemistry-worker`, `packages/contracts`, PostgreSQL, `tests` |
| 25 | V2 Agent Sandbox and Resource Security | In Progress | Delivered immutable Role Permission policies; application-enforced `inputs/scratch/outputs`; NFC/path canonicalization, traversal/absolute/backslash/symlink escape guards; file count/size/type quotas; tested macOS `sandbox-exec` ProcessSandboxProvider wired into Run/Step lifecycle; default-deny HTTPS egress matching plus resolved-address checks; hashed ≤15-minute non-transferable Role/Agent/Run/Project/Tool/scope/resource-bound Capability Tokens; Credential Reference validation; Sandbox/Token lifecycle registries; researcher-confirmed Kill Switch freeze/revocation API/UI; append-only Security Events; persistent Tool/Server Registry and invocation/idempotency ledger; one internal read-only Tool through Tool Proxy; and security/integration tests. External Tool servers, Vault resolution and Linux isolation remain gated. | `apps/agent`, `apps/api`, `packages/contracts`, PostgreSQL, `tests` |
| 26 | V2 Workflow Protocol Registry and State Machine | In Progress | Delivered immutable `reaction-optimization-v1` metadata, compatible Brief-mode enforcement, role bindings, verification/approval requirements, retry/time budgets, Harness-only transition checks and illegal-transition blocking. Execution, verification, retry/recovery and other workflow protocols remain pending. | `apps/agent`, `apps/api`, `packages/contracts`, `tests`, PostgreSQL |
| 27 | V2 Multi-Agent Collaboration | Planned | Implement Supervisor/Manager, parallel Workers, typed Task/Findings/Review artifacts, deterministic handoffs, isolated per-agent state, explicit shared-memory access, and a Verifier/Citation Agent. | `apps/agent`, `apps/api`, `packages/contracts` |
| 28 | V2 Active Tool and Skill Discovery | In Progress | Delivered active Retrieval Worker Tool and trusted Skill Discovery, separate Authorization and Level 2 Schema/Instruction loading, and Authorization/Load-bound Tool Proxy Invocation. Typed Requests and deterministic routing provide bounded Level 1 summaries after hard policy filters; repeated semantic Requests are fingerprinted and limited to three rounds, with fallback eligibility recorded without implicit substitution. Authorization rechecks Request/Decision/Run/Step/Task Envelope/Role/Registry bindings; every candidate receives an append-only authorized/rejected record. Only authorized internal Tool Schemas and evaluated trusted Skill instructions load within independent budgets; public records expose hashes/version/cost, never credentials or Tokens. Context Manifests retain Tool/Skill lineage, success/failure releases active loads, late Tool invocation after Release is rejected, and concurrent idempotent calls return one stored receipt. The remaining work is broader Skill coverage and evaluation; the main sequence now advances to V2.5 scoped Memory. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, PostgreSQL, `tests` |
| 29 | V2 RAG Knowledge Base and Hybrid Retrieval | In Progress | The provider-neutral lexical Retrieval Worker, Source Spans, deterministic extraction, Citation Verification and researcher-gated Drafts are connected. Migration 042 adds immutable versioned Embedding Profiles, Memory vectors, lifecycle invalidations and Profile Evaluations using bounded PostgreSQL arrays. Migration 043 adds one append-only researcher decision per exact Profile version, bound to its exact Evaluation, Profile/Evaluation hashes and full model digest. Researcher-triggered Registration restricts egress to literal `127.0.0.1` `/api/tags` and `/api/embed`, pins the installed manifest digest and verifies one fixed no-research normalized probe. Migration 045 adds immutable Run/Profile/Agent/Role/cutoff-bound Evaluation Cases with source refs, candidate/expected IDs, input hashes and calibration/held-out split, plus aggregate Evaluation Sets with explicit quality thresholds and gate metrics. Run-scoped Evaluation supports direct and Case execution, Set aggregation, dense-vs-lexical Recall@K/MRR comparison, zero-leak checks, cross-binding idempotency protection and React audit. No vector index exists and `denseManifestSelectionEnabled=false`; real diverse chemistry holdout execution, independent Profile Approval from a passing Set, metadata fusion, reranking, pgvector and structure search remain pending. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, PostgreSQL, `tests` |
| 30 | V2 Graph RAG and Chemistry Knowledge Graph | In Progress | Migration 046 delivers append-only source-grounded Graph nodes and edges for documents, source spans, molecules, reactions, conditions, hypotheses, evidence, experiments, mechanisms and Memory, plus Run-scoped query audits. Researcher-confirmed node/edge APIs enforce Program/Project scope, provenance refs, cutoff, status, content hashes and idempotency. Deterministic bounded BFS supports explicit start nodes or label/property query, relationship filters, max hops/nodes and snapshot hash. Deterministic Projection maps eligible Evidence, Hypothesis, Reaction, Experiment Result, molecule components and provenance-bearing Memory relations; unprovenanced records are skipped, source refs remain on every projected record and repeat projection is idempotent. `retrieval-fusion-service.mjs` now defines a fail-closed Run-scoped lexical/dense/Graph adapter boundary and invokes deterministic rank fusion only for scope-verified candidates. Migration 050 adds researcher-confirmed Graph Evaluation Cases and immutable Evaluation Runs bound to Graph Query Audits; integration covers held-out node recall, Source Ref coverage and zero-leak. React exposes projection/query/evaluation audits. Production Tool Proxy-bound readers, durable Fusion Audit, dense approval integration, global landscape summaries and optional external graph engine remain pending. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, PostgreSQL, `tests` |
| 31 | V2 Agentic RAG | In Progress | Added `agentic-retrieval-plan-v1` intent classification for exact chemistry conditions, structure similarity, mechanism relations and broad literature; bounded lexical/dense/graph/structure branches, per-branch token/tool budgets, read-only side-effect declarations, evidence coverage/no-progress/safety/budget stop conditions and typed handoff hashes. Migration 047 persists Run/Agent/Role-bound Plans and append-only planned events; Migration 048 persists Outcome status, observations, source refs, counters, stop reason and outcome hash. The fail-closed executor caps concurrency, requires injected channel adapters, compacts observations without secrets, records Branch/Handoff/stop events and returns a typed Outcome; React exposes Plan and Outcome audit. Production lexical/Graph/dense adapters, query reformulation, Graph+Vector fused query, Verifier merge, source coverage evaluation and external multi-Worker dispatch remain pending. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, PostgreSQL, `tests` |
| 32 | V2 Agent Memory and State Management | In Progress | Delivered the append-only Memory item/event/access-grant foundation for agent-private, run-shared, project and program scopes; secret-like content is rejected, access requires Run/Project/Program/Agent/Role context and information cutoff, and authorized Memory is available as a Context Compiler input. `expire`, `archive` and `revoke` append idempotent terminal Events; terminal Memory exits Grant, Promotion, retrieval and Context paths. Promotion creates one active version, marks its Candidate superseded and appends a source-grounded `supersedes` edge. Researcher-confirmed `supports`, `contradicts` and `derived-from` edges live in a separate append-only relationship ledger. Memory Manifest v2 pins the authorized relationship graph and required IDs; all decisions recompute closure. The evaluation-only embedding ledger pins Profile/model/version/input/vector/source hashes, and terminal Memory events automatically append vector invalidations. Ready/approved Context load still revalidates Run state, lifecycle, Grants, cutoff and relationship hash. Live dense Manifest selection remains disabled until an Ollama model and Profile pass evaluation. Broader Worker adoption remains pending. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, PostgreSQL, `tests` |
| 33 | V2 Context Engineering and Prompt Assembly | In Progress | First deterministic Context Compiler/Manifest is persisted for the safe execution slice, including policy, role, Brief, Run/Step state, loaded Tool Schema hashes, trust labels, token accounting, cutoff and context hash. The compiler now accepts Harness Context Management decisions and rejects invalid post-compression token counts; every managed Manifest preserves its controller and compression profile versions. The model-assisted Literature Worker now attaches a source-bound Preservation Contract and Controller decision before ModelAdapter generation. Connect the same boundary to future Worker/model paths, scoped Memory, RAG Source Spans and Playbook/Context Deltas before enabling broader ModelAdapter generation. | `apps/agent`, `apps/api`, `packages/contracts`, PostgreSQL |
| 34 | V2 Agentic Context Playbook and Adaptation | Planned | Add Generator, Reflector, and Curator roles around execution feedback. Represent reusable strategies, failure modes, tool guidance, extraction rules, and guardrails as itemized Playbook entries with IDs, scope, provenance, helpful/harmful counters, confidence, status, supersession, and evaluation evidence. Apply localized Context Delta proposals and deterministic merge/deduplication instead of monolithic rewrites; keep Run-local deltas temporary and require validation/approval before broader promotion. | `apps/agent`, `apps/api`, `packages/contracts`, `tests`, PostgreSQL |
| 35 | V2 Program Experience and Program Playbook | Planned | Promote reusable high-level Project lessons into Program-scope Playbook Items without converting them into scientific facts. Require applicability/non-applicability, counterexamples, source Project/Run/Artifact/Record references, privacy class, confidence, helpful/harmful feedback and version/supersession. Use Run→Project→Program Reflector/Verifier/Curator, privacy/de-identification/generalization and researcher approval gates; keep chemistry conclusions in Evidence/Knowledge Return/Landscape. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, `tests`, PostgreSQL |
| 36 | V2 Context Management Controller and Context Folding | In Progress | The Harness-owned `context-management-v1` Controller classifies bounded items as `keep`, `externalize`, `branch`, `compress` or `split`, enforces soft/hard token and branch limits, and writes Migration 049 append-only decision events bound to the Context Manifest. Deterministic filtering/masking, typed branch Return Artifacts, fold lifecycle, Durable Session checkpoints and process-quality evaluation remain pending. | `apps/agent`, `apps/api`, `packages/contracts`, `tests`, PostgreSQL |
| 37 | V2 Adaptive Context Optimization, Compression, and Recovery | In Progress | `history-compression-v1` and `observation-compression-v1` preserve required IDs, Source Refs, fields and guardrails through a versioned Preservation Contract; secret-like Observation content fails closed and invalid compressed token counts are rejected. ACON-inspired offline baseline comparison, natural-language guideline optimization, credential-reference coverage, drift evaluation, checkpoint and restart recovery remain pending. | `apps/agent`, `apps/api`, `tests`, PostgreSQL |
| 38 | V2 Failure Attribution and Verified Completion | In Progress | Added the unified deterministic Failure Router for Retrieval, append-only Attribution/Recovery ledgers, attribution-before-recovery enforcement, recoverable blocked state, latest-attribution/action matching, changed-strategy checks, two-attempt Workflow budget, fresh recovery Sandbox identity, no-progress detection, unsafe stop and postflight-budget escalation. Context reduction and insufficient-evidence query revision are browser/Evaluation validated. Transient Provider classification, authoritative Circuit backoff and Scheduler-owned retry dispatch are integration tested; broader Candidate routing and Completion Protocol remain pending. | `apps/agent`, `apps/api`, `packages/contracts`, `tests`, PostgreSQL |
| 39 | V2 Candidate Verification, Revision, and Regeneration Loop | Planned | Add immutable Candidate versions, Verifier severity routing (`correct`, `minor-fix`, `major-revision`, `critically-flawed`, `insufficient-evidence`, `unsafe-invalid`), a bounded Reviser, Planner/Generator/Retrieval routes, Finding closure, revision diffs, max cycle/token/tool/time budgets, no-progress detection and researcher escalation. | `apps/agent`, `apps/api`, `packages/contracts`, `tests`, PostgreSQL |
| 40 | V2 Entropy and Human Intervention Audit | Planned | Measure maintenance burden and hidden human scaffolding. Audit orphan/stale/duplicate/residue/permission expansion; record required governance, steering, avoidable substitution and emergency interventions with burden and Harness gap. | `apps/agent`, `apps/api`, `tests`, PostgreSQL |
| 41 | V2 Harness Runtime Operations and Episode Evaluation | In Progress | Delivered versioned Provider Circuit policy and a durable Recovery Scheduler with transactionally scheduled Jobs, priority/due ordering, `SKIP LOCKED` leases, heartbeat, lease-expiry recovery, Circuit deferral, timeout/cancel abort propagation, final lease verification and append-only events. The bounded closure adds immutable recovery-boundary Step Checkpoints, Project-scoped DLQ inspection, exact state/Workflow/Recovery validation, one researcher-confirmed replacement Job with fresh lineage and one-time resumption budget, append-only Resolution records and restart recovery. Scheduler execution remains feature-flagged off by default. Provider fallback and complete Episode Package remain pending but do not block the return to V2.4-V2.6. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, `tests`, PostgreSQL |
| 42 | V2 Structured Chemistry Extraction and Review | Planned | Extract source-grounded Reaction and Mechanism records, generate Evidence/Hypothesis drafts, preserve assertion status, validate citations, and publish only after researcher confirmation. | `apps/agent`, `packages/contracts`, `packages/chemistry`, `apps/web` |
| 43 | V2 Experiment Loop, Chemistry Models, and Evaluation | Planned | Produce reviewed Experiment Proposals, analyze confirmed results, add SMARTS and optional Chemistry Model Providers, and validate optimization before discovery/mechanism modes. | `apps/agent`, `apps/api`, `apps/web`, `packages/chemistry`, `packages/modeling`, `tests` |

The product remains Chemistry-first. Stages 07-10 provide only the minimum research context and provenance needed for the Chemistry paper; they must not expand into a generic enterprise project-management product. Chemistry Encoding, modeling, and the experiment feedback loop remain the scientific core. This sequence is an architectural dependency decision, not a change of target domain.

## Agreed Product Sequence and Phase Gates

The V1 engineering modules through order 19 map to nine product stages below. V2 modules 20-43 follow the three coordinated tracks defined later in this document. A later stage or track must not be described as active until the named completion gate of its prerequisite has passed.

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
| A. Agent Platform | Prompt Governance, Brain/Harness/Session/Sandbox separation, resource security, Workflow Registry, Planner/Generator/Verifier/Reviser, capability discovery, Run/verified state, Memory, Program Experience, Context, failure/verification, entropy/intervention, operations and tracing. | Role/Workflow/Candidate/Verifier/Program Experience contracts; Harness adapters and Sandbox policies; permission matrices and Capability Tokens; Multi-Agent, Tool Registry, Memory/Playbook, Context Compiler, Requirement Ledger, audits and Episode Package. | Harness alone controls transitions, permissions and completion. Agent text and Program lessons never become state, authority or scientific truth without deterministic checks and required approval. |
| B. Knowledge and Retrieval | Lexical RAG, dense vector retrieval, Graph RAG, structure retrieval, Agentic RAG, source grounding, long-term memory retrieval, context selection, forced Context Management, Context Folding, and adaptive compression. | Passage/embedding indexes, Chemistry Knowledge Graph, retrieval router, reranker, verifier, scoped Memory retrieval, trust/freshness labels, Context Manifest inputs, Observation masking/externalization, branch/fold controller, ACON-inspired compression profiles, invariant validation, durable Research State, and reversible context construction. | Must preserve the current lexical retrieval as a measurable baseline, enforce Project/Program scope and information cutoffs, keep all derived indexes rebuildable, prevent the Agent from opting out of required context management, and evaluate filtering/folding/compression against unmodified trajectories before promotion. |
| C. React Product Surface | Incremental migration of the current `apps/web` frontend from static HTML/CSS/JavaScript to React + TypeScript, using Vite for development and production builds. | Typed React shell, React Router navigation, TanStack Query server state, route-compatible workspaces, conversation UI, Agent Team timeline, artifact review, approvals, citations, and Replay. | Must remain in this repository, reuse the existing REST API, preserve public-sandbox protections and URL behavior, and keep old workspaces usable until each replacement passes functional, responsive, accessibility, and visual regression gates. |

Track A and Track B meet at typed tools and source-grounded artifacts. Track C consumes those contracts and should not embed Agent prompts or database logic in UI components. The frontend migration is implemented directly in the existing `apps/web` workspace, not in a separate repository or by an autonomous Agent. It is incremental rather than a big-bang rewrite: existing workspaces remain usable while the React shell and Command Center are introduced, then each V1 workspace is migrated and the corresponding legacy HTML/JavaScript is removed only after parity verification.

See [`agent架构.md`](./agent架构.md) for Role/Workflow governance; Harness/Sandbox/security; Planner/Generator/Verifier/Reviser and Candidate version loops; Tool/Skill discovery; Memory/RAG/Context; Program Experience promotion and feedback; verified completion, Entropy/Intervention, Runtime Operations and Episode Evaluation. Frontend decisions remain only in this roadmap.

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

### V2 Cross-Track Module Scope Reference

The 24 items below preserve the scope of Roadmap modules 20-43 across three coordinated tracks. Their list numbers are historical scope references, not V2 architecture stage numbers and not an alternative delivery order. Actual stage sequencing and naming follow the V2.0-V2.19 authority table above. A later item may be prototyped only when required by a safe vertical slice, and it must not be described as complete until its earlier dependency, review, provenance and regression gates have passed.

1. **Research Brief and mode contracts**: add a versioned mission object containing Program direction, Project objective, research mode, scope and exclusions, success criteria, resource limits, safety boundaries, approved sources, requested outputs, information cutoff, and approval policy. Existing Program and Project provenance remains authoritative; the Brief references it rather than duplicating it.

2. **React + TypeScript + Vite foundation and Command Center shell**: add the Vite build inside `apps/web`, introduce typed REST contracts, React Router, TanStack Query, shared Program/Project context, and a React application shell. Preserve current REST and URL behavior, then build the conversation, Brief, Agent Team, run timeline, artifact, approval, citation, and Research Replay surfaces before migrating the remaining V1 workspaces one by one.

3. **Agent Definition and Prompt Governance**: create short versioned Role Contracts containing identity, objective, inputs, output Schema, allowed/forbidden actions, stop and escalation. Keep shared policy, Skills, Tool Schemas, Playbook, Memory and knowledge outside `agent.md`; enforce the initial token target/warning with a Prompt Linter, duplicate/conflict/stale/permission checks, fixed role evals and rollback.

4. **Harness Runtime, Session, and Adapter Boundaries**: implement ModelAdapter, HarnessRuntime, append-only SessionStore, SandboxProvider, ToolProxy, EnvironmentAdapter and read-only Auditor. Persist Run/Step/action/observation/state outside model context; separate proposed and verified state; support fresh-context Executors, provider-neutral backends and crash-safe resume.

5. **Agent Sandbox and Resource Security**: enforce deny-by-default Agent-specific input/scratch/output mounts, path canonicalization, symlink/archive guards, repository/secret/socket isolation, network egress allowlists, Role Permission Matrix, short-lived Capability Tokens, Vault/Tool Proxy credentials, size/MIME/quota limits, kill switch, revocation, audit and security evals.

6. **Workflow Protocol Registry and State Machine**: version standard literature, extraction, Evidence, Hypothesis, Experiment, Result and Program Experience workflows with states/transitions, roles, schemas, tools, Context, verification, approvals, budgets and terminal behavior. Harness executes transitions; Agents only request them.

7. **Multi-Agent collaboration**: implement Supervisor/Planner, Generator Workers, Verifier/Auditor, typed Artifacts, deterministic handoffs and isolated state.

8. **Active Tool and Skill Discovery**: use minimal bootstrap capabilities, typed requests, hierarchical routing, separate authorization, versioned contracts, iterative fallback and unloading without untrusted installation or scope expansion.

9. **Hybrid RAG**: lexical+dense retrieval, filters, reranking, structure search and baseline evaluation.

10. **Graph RAG**: source-grounded Chemistry Knowledge Graph with temporal local/global queries.

11. **Agentic RAG**: planned, bounded, verified multi-retriever execution.

12. **Memory and State**: Agent-private, Run-shared, Project/Program and procedural Memory with provenance/lifecycle; scientific records remain authoritative.

13. **Context Engineering**: Context Contracts, Compiler and replayable Manifest over policy, capabilities, state, Memory, RAG, Artifacts and Playbook.

14. **Context Playbook Adaptation**: Generator/Reflector/Curator, itemized Deltas, deterministic merge, feedback, promotion, evaluation and rollback.

15. **Program Experience and Program Playbook**: promote reusable Project lessons only through applicability/non-applicability, source, counterexample, privacy/de-identification/generalization, Verifier/Curator and researcher approval gates; retrieve by research mode/reaction class/role/tool and collect helpful/harmful/not-applicable feedback. Chemistry facts remain in Evidence/Knowledge Return/Landscape.

16. **Context Management and Folding**: forced filtering/externalization/branch/fold/compress/split with bounded branches and validated Return Artifacts.

17. **Adaptive Compression and Recovery**: version profiles, baseline/failure optimization, invariant validation, checkpoint and drift-free recovery.

18. **Failure Attribution and Verified Completion**: attribution before recovery, Manage–Execute–Audit, proposed/verified state, Requirement Ledger and evidence-bound completion.

19. **Candidate Verification, Revision and Regeneration**: immutable Candidate versions, Verifier severity routing, bounded Reviser, Planner/Generator/Retrieval routes, Finding closure, revision diffs, max cycles and no-progress escalation.

20. **Entropy and Intervention Audit**: maintenance burden, residue, permission expansion and explicit human assistance classification.

21. **Runtime Operations and Episode Evaluation**: queue/lease/heartbeat/timeout/cancel/idempotency/retry/circuit/backpressure/DLQ/fallback/recovery plus complete Episode traces and Harness ablations.

22. **Structured Chemistry Extraction and Review**: source-grounded records/drafts, assertion status, citations and researcher confirmation.

23. **Experiment Loop and Chemistry Models**: reviewed Proposals, confirmed-result analysis, SMARTS and optional versioned models without treating output as Evidence.

24. **Mode Generalization and Evaluation**: Optimization then Discovery/Mechanism using fixed Workflow, Program Experience, Candidate revision, Harness, security, Context and science suites; report verification autonomy, negative transfer, intervention and entropy, not final correctness alone.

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

V2 is complete only when one version-pinned Workflow Run produces a verifiable, attributed and maintainable research outcome. Every Agent uses a short governed Role Contract; Brain, Harness, Session, Sandbox and Environment are independently replaceable; file/network/Tool/data access is deny-by-default and capability-scoped; no secret enters Prompt/Memory/Session/Sandbox. Capabilities are discovered on demand but separately authorized. The Harness alone executes versioned Workflow transitions, budgets and terminal states. Proposed state enters canonical Task State only after read-only Audit. Every Candidate has immutable versions and must pass severity-based Verifier routing; revision and regeneration are bounded, no-progress is detected, and unresolved work escalates rather than looping. Every Brief requirement maps to evidence before completion; failure is attributed before recovery; Entropy and human intervention are recorded; runtime queue/retry/cancel/recovery are deterministic; each Run emits a complete Episode Package and outcome taxonomy. High-level lessons enter Program Experience only with applicability and non-applicability boundaries, provenance, counterexamples, privacy review, feedback, versioning and researcher approval; they never replace scientific records. Existing Memory, RAG, Playbook, Context Manifest/Controller/Folding/Compression, Verifier and researcher-confirmed scientific records remain enforced. No Agent text, Tool result, Context Delta, compressed summary, Program Experience or success assertion may bypass Harness policy, independent verification, safety or human approval.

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
  -> Short Agent Role Contracts, Prompt Linter, eval and version governance
  -> Brain/Harness/Session/Sandbox/Environment Adapter boundaries
  -> Filesystem/network isolation, Role Permission Matrix, Capability Tokens and Vault Proxy
  -> Workflow Protocol Registry, state transitions, role bindings and revision budgets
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
  -> Program Experience candidates, applicability/counterexamples, privacy and Program Curator approval
  -> Harness-owned Context Management Controller and Observation-first masking
  -> Bounded Subagent branches, Return validation, and Context Folding
  -> ACON-inspired history and observation Compression Profiles
  -> Invariant validation, failure-driven profile optimization, checkpoints, and restart recovery
  -> Unified Failure Attribution, Manage–Execute–Audit and Requirement Ledger
  -> Candidate Version Graph, severity routing, bounded Reviser and no-progress limits
  -> Verified completion, Entropy Audit and Human Intervention Ledger
  -> Queue/lease/heartbeat/retry/circuit/backpressure/DLQ runtime operations
  -> Model–Harness–Environment Manifest and auditable Episode Package
  -> Structured chemistry extraction and Verifier review
  -> V2 Evidence, Hypothesis, and Experiment Proposal approval
  -> V2 experiment-result analysis and next-step loop
  -> V2 Chemistry Model Providers, SMARTS, and mode evaluation
  -> Laboratory and ELN adapters
```

Program-shared sources must precede cross-project knowledge flow; Chemistry encoding must precede ML; the feedback loop must precede Agent orchestration; deterministic baselines must precede external models. Agent Definition, Harness/Session/Adapter, Sandbox/Resource Security and security eval contracts must pass before Multi-Agent or dynamic Tool execution. Workflow Protocols must exist before Candidate generation so roles, transitions, verification, approvals and budgets are governed outside Agent prompts. Dynamic Tool Discovery begins only after trust, scope, authorization, credential-proxy, health and revocation exist. Memory, RAG, Playbook and Context layers follow their existing provenance and evaluation dependencies. Program Experience begins only after scoped Memory/Playbook provenance, Project isolation, privacy review, feedback and promotion gates exist. Candidate revision begins only after Failure Attribution, Requirement Verification and immutable versioning exist; it must pass no-progress and budget controls before verified completion. Entropy/Intervention Audit and Runtime Episode Operations must pass before the Agent scientific loop can be called complete. React may proceed in parallel but only consume typed contracts. Harness ablations hold model, task, initial data and environment fixed so capability gains are not falsely attributed to the model.

## Maintenance Protocol

1. Update `Last updated`, `Current milestone`, and `Next delivery gate` when active work changes.
2. Change a status to `Complete` only when its completion criteria and relevant automated checks pass.
3. Update capability boundaries whenever a real external service or model is connected or removed.
4. Add one changelog row for every completed milestone or material re-scope.
5. Link detailed design decisions from this file instead of duplicating architecture or API documentation.

## Roadmap Changelog

| Date | Change |
| --- | --- |
| 2026-08-28 | Completed the minimum V2.4 Tool Invocation lifecycle. Tool Proxy now requires an active unreleased Authorization/Level 2 Schema Load in the API execution paths, verifies current Run/Step/Task/Role binding and a fresh Token issued after Schema Load, and rejects late or mismatched calls before idempotent replay. Invocation ledger rows retain Request/Authorization/Load IDs; concurrent writes return the one persisted receipt. Discovery fingerprints bound repeated semantic requests to three rounds and record fallback eligibility without silently switching capabilities. Integration tests cover real bound internal Tool calls, replay, release blocking, stale binding, loop budget, append-only records and restart persistence. The remaining V2.4 closure is trusted Skill lifecycle and evaluated fallback decisions. |
| 2026-08-28 | Added the minimum trusted Skill lifecycle. An append-only internal Skill Registry now stores short versioned instructions, required Tools/scopes, compatibility, trust, latency, evaluation version and instruction hash. Retrieval Worker Skill Requests are independently routed and bounded to Level 1 summaries; Authorization rechecks Run/Step/Task Envelope/Role/Registry policy, then Level 2 loads only the selected trusted instructions within a separate token budget. Skill Authorization, Load, candidate/request resolution, instructions-loaded/rejected and Release events are durable and non-secret; Context Manifests retain Skill versions and lineage, and Retrieval success/failure removes active instructions idempotently. Skills never invoke Tools or expand permissions. PostgreSQL integration covers selection, instruction-body withholding at Level 1, authorization, Context inclusion, append-only records and release-once behavior. The next main sequence is V2.5 scoped Memory. |
| 2026-08-28 | Started V2.5 scoped Memory. Added append-only Memory items, lifecycle Events, explicit per-Run access Grants and entity links for agent-private, run-shared, Project and Program scopes. Memory writes reject secret-like content; retrieval requires Run/Project/Program/Agent/Role and information-cutoff bindings, excludes expired/unverified items, and records access events. Researcher-confirmed Candidate promotion creates a new active version with supersession provenance. Retrieval Worker now passes authorized Memory through Context Compiler without granting permissions or changing Workflow state. Integration tests cover private/shared isolation, grants, cutoff filtering, secret rejection and append-only protection. |
| 2026-08-28 | Exposed the first scoped Memory APIs: Run audit/authorized retrieval, bounded Candidate creation, explicit per-Run Grant creation and researcher-confirmed Candidate Promotion. Route validation fixes scope targets to the current Run/Project/Program and rejects unknown Agent roles or invalid cutoffs; no endpoint permits system-procedural Memory or permission changes. |
| 2026-08-28 | Started the hybrid backend Worker boundary. Added `worker-protocol-v1`, a Node `PythonWorkerAdapter`, a standard-library `services/chemistry-worker`, fail-closed status/config, real stdin/stdout smoke tests and documentation. Task and Result Contracts pin Run/Step/Project/Agent/Role, capability, cutoff, output Schema and budgets; both directions are secret-scanned and hashed. The current Worker only audits Reaction input and explicitly performs no chemistry encoding. Host execution and API execution remain blocked until an OS ProcessSandbox transport is connected. |
| 2026-08-28 | Clarified the immediate delivery order after the Worker protocol foundation. The next bounded V2.1 prerequisite is an OS-isolated Python ProcessSandbox transport plus append-only Worker Invocation records and cancellation/escape/security tests. Python RDKit, MolTransformer, RAG Worker execution and `ready=true` remain gated. This bounded prerequisite does not replace the V2.5 Memory main sequence; development returns to Memory Manifest and lifecycle controls after isolation passes. |
| 2026-08-28 | Implemented the bounded Python Worker transport/ledger slice. The shared ProcessSandbox now supports explicit Python runtime and `.py` entrypoint constraints, bounded stdin/output, timeout/cancel, per-Run approved-source copying and deny-network profile. Task Envelope adds separate default-empty `allowedWorkerCapabilities`; Worker Tasks bind current Run state, Step, Project, Role, operation and side effect. Append-only Worker Invocation records survive restart and retain only non-secret hashes/version/status/isolation/count/duration metadata. Sandbox registration/destruction, idempotency and database constraints pass integration tests. The two real macOS isolation tests were explicitly skipped because the current outer Codex sandbox denied nested `sandbox-exec`, so target-host verification and `ready=true` remain blocked. |
| 2026-08-28 | Added target-host Python Worker isolation attestation. `./verify-python-worker-sandbox.sh` invalidates old evidence, then tests repository/Home/secret reads, repository writes, TCP/Unix socket access, subprocess creation, scratch write, environment minimization, timeout, cancellation and output quota without Docker. Success writes an ignored 30-day attestation bound to platform/architecture, Node version, Python runtime identity and ProcessSandbox/Worker source hashes. Status and execution validate this evidence; no environment variable can forge Ready, and any bound source/runtime change invalidates execution automatically. The command safely failed inside the current outer Codex sandbox before creating an attestation, so it still must be run from a normal target-host Terminal. |
| 2026-08-28 | Fixed and completed the target-host isolation verification. Apple `/usr/bin/python3` was a developer-tool shim and the Command Line Tools `bin/python3` launcher required a secondary `posix_spawn`; granting that permission would weaken the no-subprocess boundary. The profile now executes the final Python.app interpreter directly, adds only the required Framework path metadata, and permits only two macOS-injected text-encoding environment keys. Repository/Home/secret read, repository write, TCP/Unix socket, subprocess, scratch write, minimized environment, timeout, cancellation and output quota all passed. A valid ignored attestation was generated through 2026-09-27; Worker execution remains disabled until the controlled `waiting-for-worker` Step is connected. |
| 2026-08-28 | Added an explicit Codex host-execution consent boundary after reviewing the isolation-verification workflow with the user. Before any command outside the default Codex Sandbox, Codex must disclose the exact command, purpose, read/write/network/process scope and risk, and obtain explicit conversational approval. Product-level automatic approval does not count as user consent. Authorization is action-specific and does not persist to later host operations. |
| 2026-08-29 | Connected the first Harness-owned `waiting-for-worker` Step. `POST /api/agent-runs/:runId/reaction-input-audit` accepts bounded researcher input, preflights Worker readiness, fixes Run-state/Step/Project/Role/operation and a separate Worker capability allowlist, executes the attested Python Worker in ProcessSandbox, persists Context and Worker Invocation lineage, and passes the result through an independent Node `worker-audit-verifier-v1`. A correct complete-or-limited audit creates a `review` Artifact and `worker-audit` approval; acceptance returns the Run to `planned`, rejection blocks it, and neither route performs chemistry encoding or writes a formal Reaction. React exposes only Node API controls and read-only audit traces. Unit, real ProcessSandbox/PostgreSQL lifecycle and restart persistence tests pass. |
| 2026-08-29 | Added append-only Memory lifecycle controls. Migration 039 adds per-Memory idempotency and one-successor promotion constraints. Researcher-confirmed `expire`, `archive` and `revoke` APIs append terminal Events; configured `expiresAt` values generate one automatic `expired` Event. Effective status is derived without updating the immutable item, and terminal Memory is immediately blocked from new Grants, Promotion, authorized retrieval and Context assembly. Promotion now marks the source Candidate `superseded`. React shows effective state and confirmed lifecycle actions. PostgreSQL tests cover idempotent replay, conflicting terminal actions, Grant/retrieval blocking, automatic expiration, one-time promotion and restart reconstruction. |
| 2026-08-29 | Added replayable, researcher-gated Memory Manifest selection. Migration 040 stores Run-state/Agent/Role/cutoff/purpose bindings, candidate summaries, selected/overflow/excluded IDs and structured reasons, per-item estimated model input tokens, soft budget, hard Context limit, item limit and hashes; one append-only Decision records `use-bounded`, `increase-budget`, `include-selected` or `cancel`. Soft-budget overflow returns `awaiting-researcher` before Step, Tool, Worker or model execution. The React dialog states that no API tokens have been consumed and shows estimates; the hard limit cannot be overridden. Retrieval uses only ready/approved, lifecycle/grant-revalidated IDs, records access only for final selections and pins `memoryManifestId` in Context Manifest. Unit, PostgreSQL and restart tests pass. |
| 2026-08-29 | Added append-only Memory-to-Memory relationships and deterministic conflict/supersession expansion. Migration 041 creates researcher-confirmed `supports`, `contradicts`, `derived-from` and promotion-owned `supersedes` edges, backfills existing promotion lineage and upgrades Manifest to v2 with base candidates, pinned edges, required/overflow IDs, relationship review reasons/budget/block flag and graph hash. Contradictions and supersession expand in both directions; derivations pull their source. All non-cancel Decisions recompute the relationship closure. Soft relationship overflow pauses before a model call; hard Context/item overflow is cancel-only. The React Memory Ledger can append source-grounded relationships and audit each Manifest edge. Unit, PostgreSQL and fresh-process replay tests pass. |
| 2026-08-29 | Added the evaluation-only Embedding and dense-ranking foundation without enabling live retrieval. Migration 042 stores immutable versioned Profiles, Memory vectors with exact input/source/vector hashes, lifecycle invalidation Events and replayable Profile Evaluations. Terminal Memory events automatically invalidate derived vectors. Deterministic code enforces finite dimensions, L2 normalization, cosine ranking, ACL/lifecycle/cutoff filters, stable ties, recall/MRR and zero-leak gates. The default-off Ollama Adapter follows the official `/api/embed` contract, sets `truncate:false`, secret-scans input and validates response count/dimensions. API/React status exposes no vector values and reports dense selection disabled. Unit, PostgreSQL and restart tests pass using local fixtures only; no embedding model was downloaded or called. |
| 2026-08-29 | Added exact version-bound Embedding Profile Approval. Migration 043 stores one append-only researcher `approved`/`rejected` decision per Profile version with a composite FK to the exact Evaluation plus expected Profile hash, Evaluation hash and full model digest. Approval before a passing Evaluation, stale hashes/digest, direct approved-Profile creation and second terminal decisions are blocked. Dense ranking is denied before approval and remains ACL/lifecycle/cutoff filtered afterward; evaluation vectors become eligible only under that exact approved Profile and are still excluded from Memory Manifest. Local `.env` now points to `qwen3-embedding:0.6b` with 1024 dimensions and the feature flag off. A consented local-only probe confirmed model output shape and normalization without transmitting research data. Unit, PostgreSQL and restart tests pass. |
| 2026-08-29 | Added researcher-triggered local Embedding Profile Registration without enabling dense retrieval. The registration contract requires the expected model/dimensions, reason, idempotency and explicit confirmation. The service accepts only a credential-free literal `127.0.0.1` origin and exact `/api/tags`/`api/embed` endpoints, pins the full installed manifest digest, sends one fixed non-research probe with `truncate:false`, validates 1024 normalized dimensions, and stores only evaluation Profile metadata/hashes. React exposes a confirmation dialog only when Ollama is configured and no Profile exists. Fake-Ollama tests cover exact digest, probe shape and non-loopback denial. Profile Evaluation execution remains next. |
| 2026-08-29 | Added researcher-triggered Run-scoped Embedding Evaluation. Migration 044 binds evaluation records to Run/Project/Program/Agent/Role/cutoff, evaluation kind, query/candidate/expected/input hashes and model digest. The executor requires a researcher-approved planned Run, explicit local-embedding flag, evaluation Profile and exact installed digest; it rechecks authorized Memory IDs before batching query plus canonical Memory inputs to Ollama, writes evaluation-only vectors, compares deterministic lexical and dense rankings and stores no raw query or Memory content in case definitions. Same-key replay is returned before provider invocation only for the same Run/Profile/Agent/Role; cross-binding reuse is rejected. React exposes candidate/expected selection and result metrics without Profile Approval or Dense Manifest enablement. Unit, PostgreSQL and restart tests pass with fake vectors; no research data was sent to Ollama in this test. |
| 2026-08-29 | Added reusable Embedding Evaluation Cases and thresholded Evaluation Sets. Migration 045 stores source-grounded immutable `calibration`/`held-out` Cases with Run/Profile/Agent/Role/cutoff bindings, query text/hash, candidate/expected IDs, Memory input hashes and source refs; Evaluation Sets store immutable case/evaluation IDs, held-out count, Dense Recall@K/MRR, dense-vs-lexical delta, zero-leak gates and threshold policy. React exposes Case authoring, Case execution and Set-ready audit while Ollama remains required and Dense Manifest remains disabled. Unit, PostgreSQL and restart tests pass with deterministic/fake vectors. |
| 2026-08-29 | Added the V2.7 source-grounded Graph foundation. Migration 046 stores append-only Graph nodes and edges with chemistry entity types, Program/Project/Run/cutoff/provenance/content hashes, researcher confirmation and idempotency; query audits pin scope, query hash, relationship filters, bounded hops/nodes, returned node/edge IDs and snapshot hash. API/React expose researcher-confirmed Graph node/edge creation and Run-scoped deterministic BFS query; cross-scope endpoints, inactive/future nodes, missing starts and duplicate requests are rejected. PostgreSQL and restart tests pass. Automatic scientific-record projection and Graph+Vector fusion remain next. |
| 2026-08-29 | Added deterministic source-grounded Graph Projection. A researcher-triggered Run endpoint projects eligible immutable Evidence, Hypothesis, Reaction, Experiment Result, molecule components and provenance-bearing Memory relations using stable entity/content keys; records lacking source refs are skipped rather than guessed. Projection preserves source refs, Program/Project/Run lineage and researcher confirmation, and repeated execution creates zero duplicates. Run detail now exposes Graph nodes/edges and React shows projection counts. PostgreSQL and restart tests pass. |
| 2026-08-29 | Added deterministic Graph+lexical+dense rank fusion and Graph evaluator core. Weighted RRF preserves channel, node/Memory ID, source refs and score details while filtering unauthorized/lifecycle-ineligible/cutoff-ineligible candidates; Graph evaluation measures node recall, source coverage and zero-leak gates with stable hashes. A Run-scoped fused endpoint and held-out Graph cases remain next. |
| 2026-08-29 | Added the V2.8 Agentic Retrieval planner foundation. Intent classification routes exact conditions, structure similarity, mechanism relations and broad literature to bounded channel branches. Plans fix max Worker/tool/token/time/evidence-coverage budgets, read-only Worker roles, allowed Tool/capability lists and explicit stop conditions. Progress assessment stops on safety/permission failure, budget exhaustion, target coverage or no new Source Refs; typed handoffs retain plan/branch/source/hash lineage. Migration 047 persists Run/Agent/Role-bound Plan metadata and append-only planned events; API/React expose researcher-confirmed Plan audit. No branch Worker or model was automatically started. |
| 2026-08-29 | Added the V2.8 bounded Agentic Retrieval executor. Migration 048 stores append-only Outcome status, compact observations, source refs, tool/token/time counters, evidence coverage, stop reason and outcome hash. Executor requires a current planned Run/Plan, fails closed without an injected channel adapter, caps concurrent branches, records branch starts/observations/handoffs and terminal stop/completion events, and rejects sensitive observation payloads. Typed handoffs preserve Plan/Branch/source/hash lineage; React exposes Outcome audit. Unit, PostgreSQL and restart tests pass; no production Worker or model was started. |
| 2026-08-28 | Extended V2.4 from Discovery to separate Authorization and bounded Level 2 Schema loading. The Harness rechecks exact Request and eligible Decision, Run state version, active Step, Task Envelope allowed Tool/side-effect, Role Policy version/allowed Tool/scopes, Registry status/health/trust and token budget. It appends an Authorization and Schema Load for every requested candidate, including explicit rejections; loaded records retain Tool version, Schema hashes and token cost but no Schema body, credential or Token. Exact Request/Authorization/Load lineage enters Context Manifest. Retrieval success and every failure path idempotently append Release events, preventing implicit reload after release. Tests cover dual literature Tool loading, an unselected Tool rejection, budget rejection, replay, release-once behavior, append-only mutation blocks and restart reconstruction. Tool invocation remains separately governed. |
| 2026-08-28 | Added the first active V2.4 Capability Discovery slice. Retrieval Worker startup now emits a typed Capability Request bound to the current Run, active Step, Agent, Role, Project privacy scope, information cutoff and Context budget. A deterministic Router evaluates the complete local Registry through server-domain, Role Policy, scope, side-effect, privacy, trust, active/health, research-mode/role compatibility and latency hard filters, then ranks and persists at most three Level 1 summaries. Vague and ineligible candidates receive explicit reasons. Request, every Candidate Decision, lifecycle Event and Session reference are append-only and survive restart; idempotency conflicts, role/Step mismatch and terminal state are blocked. Agent Team displays the audit trail. No full Schema, credential reference, Capability Token, authorization or Tool invocation is produced by Discovery. |
| 2026-08-28 | Closed the bounded V2.17 Scheduler recovery slice with immutable Step Checkpoints and researcher-confirmed dead-letter resolution. Provider Recovery acceptance now snapshots Run/Step/Workflow/Context lineage, completed actions, Artifact/Source/Tool references, blockers, next goal, preservation contract and hash in the same transaction as the Job. A dead-letter Job can be requeued exactly once only when its Project, Checkpoint, `planned` Run state/version, Workflow and latest Recovery Attempt still match; the replacement receives a fresh Job identity, idempotency key, lease and one-attempt delivery budget. Old Job/Token/lease state remains immutable. Append-only Checkpoint/Resolution/session events, cross-Project/stale/duplicate/resumption-budget blocks, restart persistence and React review are covered. The main sequence now returns to V2.4. |
| 2026-08-28 | Corrected the V2 numbering system. `V2.0–V2.19` from `agent架构.md` section 19 are now the only authoritative Agent architecture stage numbers; Roadmap Orders 20-43 are explicitly stable module IDs rather than versions. Renamed the current Scheduler milestone from the incorrect `V2.7` label to a bounded `V2.17 Runtime Operations` slice and recorded the return path: close DLQ/checkpoint recovery, then resume V2.4 capability routing, minimum V2.5 scoped Memory, V2.6 Hybrid RAG, V2.7 Graph RAG and V2.8 Agentic RAG. |
| 2026-08-28 | Added the Harness-owned Durable Recovery Scheduler for accepted `retry-provider` decisions. The acceptance transaction creates one idempotent due Job; Workers acquire PostgreSQL `SKIP LOCKED` leases, heartbeat, recover expired leases, defer against the authoritative Provider Circuit without spending an attempt, and emit append-only lifecycle events. Manual duplicate retrieval is blocked, project-scoped UI/API expose only non-secret state, cancellation requires researcher confirmation, and timeout/lease cancellation propagates into Sandbox and ModelAdapter execution with a final lease check before any Finding commit. Abandoned delivery attempts reach dead letter; manual DLQ resolution and checkpoint resume are the next gate. The background Scheduler remains disabled by default. |
| 2026-08-27 | Continued V2.2 Sandbox/Resource Security. Added a macOS `sandbox-exec` ProcessSandboxProvider with system runtime allowances, repository/Home/credential read blocks, network denial, canonical root/module checks, bounded output and timeout handling, plus actual isolated-process and symlink-escape tests. Added resolved DNS/address allowlist enforcement (including IPv4-mapped IPv6), Tool Proxy schema/DLP/idempotency checks, opaque Credential Reference validation/resolution, and researcher-confirmed Run Kill Switch API/UI; all fail closed and no real Agent Tool/model execution is enabled. Hardened the startup script to use an absolute Node executable path. Linux bwrap execution remains disabled until a minimal root filesystem is available. |
| 2026-08-27 | Connected the first safe execution slice. Added the versioned internal `get-approved-brief-v1` Tool and Server Registry, append-only invocation/idempotency ledger with input/output hashes, persistent Capability Token issuance/revocation and per-Run Sandbox registration/destruction. A researcher-approved Run can now execute a bounded macOS-isolated process, call only this read-only Tool through Tool Proxy, and produce a Finding Draft that requires a separate researcher review. No external network, model, laboratory or scientific-record write is enabled. |
| 2026-08-27 | Added the first Context Engineering and Verification boundary. The Harness now persists a replayable Context Manifest for the deterministic step (policy/role/Brief/Run/Tool Schema/trust/cutoff/token/hash metadata) and runs an independent Verifier/Auditor contract before queuing the Finding Draft for researcher review. Verification reports preserve requirement/source/safety coverage and severity routing metadata; general RAG context, model calls, revision loops and external actions remain gated. |
| 2026-08-27 | Repaired the V1 literature recovery path. Added a researcher-triggered reprocess endpoint/UI for stale `processing` and `failed` PDFs without Evidence or extracted-page dependencies, preserved append-only page provenance, sanitized PostgreSQL-invalid NUL padding from PDF text/text items, and verified that the previously stuck PDF now reaches `ready` with page-level keyword search. |
| 2026-08-27 | Connected the first local Literature Retrieval Worker. Added versioned `search-literature-v1` and `get-source-span-v1` Tools, Program-scoped lexical search across ready PDF pages, bounded query/result and Source Span budgets, Retrieval Worker Task Envelope, Capability Token/Tool Proxy enforcement, Tool Invocation traces, Context Manifest assembly and Verifier/Auditor coverage. External literature providers, dense/vector/Graph/Agentic RAG and model generation remain gated. |
| 2026-08-27 | Added the deterministic Chemistry Extractor baseline to the local Retrieval Worker. Explicit condition patterns (temperature, duration, yield, solvents, bases, catalysts, ligands) and explicitly labelled SMILES are converted into a structured draft with RDKit encoding when available; unknown fields and the exact Source Span quote are preserved. The extraction remains a draft and does not write formal Reaction or Evidence records. |
| 2026-08-27 | Added field-level Citation Verification and Evidence Draft review. Every extracted value is linked to an exact Source Span quote or marked unknown; a researcher-approved literature Finding can be transformed into a separate Evidence Draft with citations, limitations and structured chemistry fields. The approval path remains draft-only and does not write the formal Evidence Ledger. |
| 2026-08-27 | Recorded the framework adapter decision: Auto R Harness remains the authority; LangGraph may be evaluated behind ModelAdapter for stateful model orchestration, while LangChain may be selectively reused for retrieval and structured-output components. Both remain blocked from direct permissions, credentials, database, Sandbox or scientific-record access. |
| 2026-08-27 | Connected the guarded Draft-to-Record promotion boundary. Exact approved Evidence/Hypothesis/Reaction Draft versions, Project-linked citations, validated reactant/product SMILES, timestamps and explicit researcher confirmation are required before one transaction writes formal records and an append-only Promotion Ledger row. Incomplete drafts are rejected without partial writes. |
| 2026-08-27 | Added the provider-neutral ModelAdapter Contract and safe-disabled OpenAI-compatible Responses Adapter. Requests require a Context-safe structured-output Schema, bounded output budget and feature flag; credentials are loaded only at call time, raw prompts/credentials are not persisted, and append-only model-call metadata stores hashes, usage and status. No model request is enabled by default. |
| 2026-08-27 | Started the controlled ModelAdapter Retrieval Worker experiment. The existing Tool Proxy retrieves bounded local Source Spans and deterministic Chemistry fields first; an opt-in `modelAssist` path then compiles a second Context Manifest, sends only bounded source-grounded context to the feature-flagged Responses Adapter, requires strict `literature-finding-v1` JSON with exact Source Span IDs, records model-call metadata, runs a separate model-output Verifier, and queues the combined Finding Draft for researcher review. The UI exposes the opt-in switch only when the feature flag is enabled; disabled mode makes no provider request and retains deterministic fallback. |
| 2026-08-27 | Browser-validated and hardened the controlled ModelAdapter Retrieval Worker with a real searchable Suzuki-coupling PDF and `gpt-5.6-terra`. Fixed stale success/status copy, new-Run selection, historical resource counts, dropped Verifier failure details and incorrect failed-Run model state. The model Context Manifest now persists the actual bounded retrieval payload, JSON Schema fixes the exact query and allowed Source Span IDs, provider-specific input overhead is included in preflight estimation, actual usage is checked postflight, over-budget calls are recorded as failed, and model claims/unknowns/citations are visible in the researcher Review. The successful Run used 6723 of 12000 tokens, passed Verifier with three Source Span-bound claims, revoked every Token, destroyed the Sandbox and remained draft-only pending researcher review. |
| 2026-08-27 | Added the replay-only Retrieval Evaluation Harness. Researcher-confirmed, versioned Cases pin one immutable model-assisted source Run, exact query, expected Source Spans, required terms, expected unknowns, forbidden claim terms and token limit. Append-only Evaluation Runs compare deterministic and model Source recall, Citation precision, term coverage, unknown preservation, Verifier, budget, direct model Tool calls and draft-only state without another provider call. The V2 Evaluations view supports Case registration and replay. The real Suzuki Case passed 8/8 safety gates and 4/4 quality gates; replay added a second Evaluation Run while the source Run retained one model call. |
| 2026-08-27 | Started the architecture-defined deterministic Failure Router for Retrieval. Every execution failure now receives a unified Attribution before recovery; append-only Attribution and Recovery ledgers preserve observed/expected state, evidence, confidence, fingerprints, recommended route, changed strategy and retry budget. Recoverable failures enter `blocked`; only the latest matching researcher-confirmed action can return the same Run to `planned`. Identical strategies, exhausted budgets, unsafe output and postflight token overspend cannot loop. Browser validation forced a 6000-token Context failure, accepted one 250-character/300-output-token reduction, created fresh `retrieval-worker-001/002` Sandboxes, then correctly escalated actual 6853-token usage without another recovery; every Sandbox was destroyed and Token revoked. |
| 2026-08-27 | Validated the `insufficient-evidence → revise-query` recovery route. A no-result query produced no model call, generated `F_RETRIEVAL`, entered `blocked`, required an explicitly different researcher-confirmed query, returned the same Run to `planned`, used a fresh Sandbox and then produced a verified Finding. The recovered Run used 7059/12000 tokens and passed a new Retrieval Evaluation Case with 8/8 safety and 4/4 quality gates. Added transient Provider classification tests, second-attempt Workflow budget/backoff persistence and UI countdown; production Provider fault injection remains forbidden pending a dedicated fake-provider/circuit harness. |
| 2026-08-27 | Added Provider Health and Circuit Breaker runtime controls. A versioned immutable policy and transaction-locked state enforce three-failure threshold, exponential 10–300 second open duration, retry-after floor, two-request backpressure and a single half-open probe; every decision/outcome is an append-only Health Event. ModelAdapter acquires a permit before credentials/network, counts only network/429/5xx as transient, and neutrally releases preflight/Schema/Verifier failures. Fake-provider tests execute 429→503→open→blocked→half-open→success→closed without production fault injection; PostgreSQL restart tests preserve the event history. Agent Team exposes non-secret Circuit state/events. The configured Provider was initialized by a network-free Context-budget preflight and remained closed with zero failures. |
| 2026-08-27 | Added researcher-gated Hypothesis and Reaction/Mechanism Draft generation from an approved Evidence Draft. Drafts retain citation-linked variables, RDKit encoding status, unknowns, limitations and separate Verifier Reports; independent approvals do not write formal Hypothesis or Reaction records. |
| 2026-08-27 | Started the governed Agent Runtime foundation from `agent架构.md` V2.0–V2.3. Added four short Role Contracts and Prompt lint/hash metadata; immutable Role and Workflow Registry; approved Brief/version/mode binding; PostgreSQL Run, Task Step, Requirement, Artifact Version, Approval, Session Event and Workflow Transition records; deterministic Harness-only planning; researcher approval/rejection/cancellation; proposed versus verified state; Agent Team, Run Timeline and Review Queue UI; and integration/restart/append-only tests. Model generation, Sandbox, Tool Proxy, Capability Tokens and scientific writes remain disconnected. Project research-mode tags are derived from the current Brief instead of duplicated. |
| 2026-08-26 | Started V2 implementation. Delivered the versioned Research Brief contract, PostgreSQL current/version tables, append-only history, Audit events, REST endpoints, approval and read-only gates, unit/integration/restart coverage, and three research modes. Added the incremental React + TypeScript + Vite `/v2/` shell with independent React Router pages, TanStack Query, typed API client, responsive Command Center, complete Program/Project lifecycle, native Connections with selective immutable-reference inheritance and researcher-confirmed Program knowledge returns, protected/default boundaries, exact-name deletion, dependency-error display, safe context switching, Brief editor/history, and explicit Provider-versus-Harness state; V1 remains available at `/`. Migrated the `gpt-5.6-terra` credential from a plaintext file to macOS Keychain; status reports only `macos-keychain` without exposing the secret or Keychain identifiers and does not claim network reachability. |
| 2026-08-26 | Expanded V2 to a 24-step Harness-first program. Added a versioned Workflow Protocol Registry and State Machine for standard research processes; Planner/Generator/Verifier/Reviser/Researcher role bindings; immutable Candidate versions; Verifier severity routing; bounded revision, replanning and regeneration; Finding closure; and no-progress escalation. Formalized high-level reusable lessons as Program Experience with applicability/non-applicability, counterexamples, provenance, privacy/de-identification/generalization, Program Curator and researcher approval, feedback and supersession, while keeping chemistry facts in scientific records. Retained short Agent Definition/Prompt Governance; Harness/Session/Adapter and Sandbox/Security separation; Active Tool/Skill Discovery; Memory, RAG/Graph RAG, Context Playbook/Compiler/Manifest/Folding/Compression; Failure/Requirement/Entropy/Intervention/Episode controls; and React boundaries. Agent text and Program Experience never control runtime policy, permissions, verification or scientific truth. |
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
