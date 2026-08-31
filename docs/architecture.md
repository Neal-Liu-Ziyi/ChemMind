# Auto R Architecture

Auto R is organized as a single repository with independently owned applications and shared packages. Directory boundaries are established now; process and deployment boundaries can remain simple until real usage requires them.

## Current Request Flow

```text
Browser -> apps/web -> apps/api/routes -> apps/api/services
        -> apps/agent/HarnessRuntime -> SessionStore adapter
        -> packages/contracts -> apps/api/repositories -> PostgreSQL
        -> packages/research-core -> apps/api/repositories -> PostgreSQL
        -> packages/chemistry -> apps/api/repositories -> PostgreSQL
        -> packages/modeling -> apps/api/repositories -> PostgreSQL
```

The complete React + TypeScript V2 workbench is built under `/v2/`, and `/` redirects to it as the default product surface. The retired static V1 workbench is available only at `/v1/` for explicit rollback inspection. Both use the same REST API and PostgreSQL source of truth; V1 is not an independent authority.

## Ownership Boundaries

- `apps/web` owns browser rendering and user interaction. It does not read persistence directly.
- `apps/api/src/routes` owns HTTP parsing and response status codes.
- `apps/api/src/services` coordinates use cases and domain operations.
- `apps/api/src/repositories` owns PostgreSQL access, migrations, and transaction boundaries.
- `apps/agent` owns short versioned Role Contracts, Prompt linting, Workflow Protocol definitions, provider-neutral Model/Tool/Worker adapters, Context and Memory assembly, retrieval orchestration, independent Verification, and the governed Harness Runtime. External execution stays behind explicit evaluation, permission, Sandbox, budget, and researcher gates.
- `packages/research-core` owns deterministic research-domain behavior, including Opportunity transitions, Project-origin snapshot construction, and Project relationship normalization, and has no HTTP or storage dependency.
- `packages/chemistry` owns deterministic RDKit parsing, canonical structure encoding, molecular descriptors, and Morgan fingerprints. Chemistry safety checks remain planned.
- `packages/modeling` owns immutable dataset construction, deterministic baseline feature reconstruction, readiness gates, transparent algorithms, metrics, and uncertainty calculations. It has no HTTP or storage dependency.
- `packages/contracts` owns shared project, Research Brief, evidence, hypothesis, reaction, literature, modeling-dataset, and baseline-run input contracts.
- `runtime` contains local uploads, logs, and generated outputs and must not be committed.

## PostgreSQL Source Of Truth

- `research_programs` stores Chemistry-first research directions that can contain multiple related projects.
- `projects` stores project objectives and frozen research boundaries, and belongs to one active or archived research program.
- `research_briefs` stores the current Project mission, research mode, scope, exclusions, success criteria, resource limits, safety/source/output boundaries, information cutoff, approval policy and current version.
- `research_brief_versions` stores every immutable Research Brief revision, status, researcher confirmation and change reason.
- `agent_role_definitions` stores immutable Prompt-governed Role versions and lint/hash metadata synchronized from `apps/agent`.
- `workflow_protocols` stores immutable versioned state transitions, role bindings, verification requirements, approval points and retry/timeout budgets.
- `agent_runs` stores Harness-owned current Run state, exact Brief/Workflow bindings, budgets, component versions, proposed state and independently verified state.
- `agent_steps` stores typed Task Envelopes and current Step lifecycle state.
- `agent_requirements` maps Brief success, safety, requested-output and Workflow requirements to future verification evidence.
- `agent_artifacts` stores Artifact identity and review state; `agent_artifact_versions` stores immutable content versions.
- `agent_approval_requests` stores researcher-gated Plan and future scientific/high-risk decisions.
- `agent_session_events` and `agent_workflow_transition_events` store append-only execution and state-transition traces.
- `agent_role_permission_policies` stores immutable role-to-Tool/scope/side-effect/filesystem policies.
- `agent_network_egress_policies` stores immutable explicit HTTPS allowlist entries; the active Registry is empty by default.
- `agent_sandboxes` stores opaque Sandbox identity, Role/Run/Project binding, provider type, relative root reference, quotas and freeze/destroy lifecycle.
- `agent_capability_tokens` stores only Token hashes and bounded Role/Agent/Run/Project/Tool/scope/resource/expiry metadata; raw Token values are never persisted.
- `agent_security_events` stores append-only allow/deny/revoke/freeze decisions without credentials or raw Tokens.
- Program ownership is explicit rather than inferred from folder names. Related Projects share Program-owned PDF identity and extracted pages while keeping Project links, approvals, and Evidence separate.
- Program archive and restore update lifecycle metadata and append `research_program_events`; neither action cascades to Projects. The default Chemistry Program is protected, active Projects block Program archive, and any Project blocks permanent Program deletion. Restoring a Project also requires its Program to be active.
- `evidence_records` stores normalized evidence with source, basis, provenance, three distinct timestamps, and controlled deletion only for unused accidental records.
- `hypotheses` stores the current hypothesis snapshot used by the research loop.
- `hypothesis_versions` stores every immutable hypothesis revision with its reason and source.
- `hypothesis_evidence_links` stores append-only supporting and opposing relationships with researcher rationale.
- `reaction_records` stores reaction-level outcomes, conditions, source Evidence relationships, and temporal provenance.
- `reaction_components` stores normalized component roles, names, raw SMILES, quantities, and validation status.
- `component_structure_encodings` stores append-only canonical SMILES, selected descriptors, Morgan fingerprints, validation errors, encoding profile, and exact toolkit version without changing the source component.
- `reaction_structure_encodings` stores append-only validated or invalid reaction-level encoding status and the deterministic canonical reaction representation.
- `modeling_dataset_snapshots` stores an immutable Project-scoped target, information cutoff, feature profile, grouped temporal split contract, row counts, and evaluation-readiness status.
- `modeling_dataset_rows` stores each included or excluded Reaction revision, fixed source Evidence and encoding provenance, eligibility reasons, partition, target, and feature payload exactly as frozen.
- `baseline_model_runs` stores each immutable local model evaluation, including the source snapshot, target, feature and evaluation profiles, algorithm version, parameters, seed, readiness evidence, metrics, uncertainty, diagnostics, model artifact, and row-level predictions.
- `experiment_result_records` stores one immutable, idempotent receipt per approved experiment and links its candidate, target hypothesis, generated Evidence, structured Reaction, information cutoff, optional modeling snapshot and model run, researcher confirmation, and separate reaction and hypothesis outcomes.
- `literature_documents` stores one Program-owned file identity, local storage path, parser version, processing state, and Program-wide active or archived lifecycle state.
- `project_literature_links` records which Projects have adopted a Program document without copying the PDF or its extracted pages.
- `literature_pages` stores Program-owned append-only page text and compact text-item coordinates for lexical retrieval.
- `literature_evidence_spans` identifies the Program, Project, shared document, page, quotation, and one Project Evidence record. It is immutable while retained and is removed only with a verified unused-Evidence deletion.
- `landscape_claims` stores the current Program-level themes, known results, competing approaches, conflicts, gaps, and constraints.
- `landscape_claim_versions` stores append-only Claim content versions and researcher change reasons.
- `landscape_claim_evidence_links` stores append-only supporting or opposing relationships to private Evidence in the same Program.
- `research_opportunities` stores the current researcher-reviewed backlog state plus a creation-time source-Claim snapshot.
- `research_opportunity_versions` stores append-only Opportunity content versions and researcher change reasons.
- `opportunity_evidence_links` preserves the source gap's Evidence relationships by reference rather than copying Evidence.
- `opportunity_status_events` stores the append-only review history.
- `opportunity_project_promotions` stores one immutable Project-origin snapshot after confirmed promotion.
- `project_relations` stores same-Program directional or parallel relationships and their active-to-ended lifecycle.
- `project_inherited_records` stores researcher-selected Evidence, fixed Hypothesis versions, and Reaction records by immutable reference from one related Project to another.
- `program_knowledge_returns` stores researcher-confirmed observed results returned from a Project to its Program and the optional Landscape or Opportunity status action.
- `audit_events` stores the append-only research replay.
- `research_program_events` stores Program lifecycle, Landscape, Opportunity, revision, retirement, and guarded-deletion history. Project Research Replay reads these as separately labelled `PROGRAM` events without copying them into each Project ledger.
- `research_workspaces` temporarily retains a compatibility copy of hypotheses and stores candidates and experiments as JSONB while those later contracts are being designed.
- Database triggers reject updates and deletes to evidence, hypothesis versions, evidence relationships, reaction records, reaction components, structure encodings, modeling snapshots and rows, baseline model runs, experiment result receipts, literature pages, literature Evidence spans, inherited references, knowledge returns, and audit rows. Project relationship identity is immutable and its only lifecycle transition is active to ended. Ledger deletion exceptions are limited to an explicit project cascade deletion, public-sandbox reset, or the guarded removal of one Evidence record and its Literature span after every downstream-reference count is verified as zero.
- Database triggers also keep Research Brief versions append-only. The current Brief is a mutable pointer-backed snapshot; every save first appends a complete version and Audit event, and approval requires explicit researcher confirmation.
- Agent Role/Workflow versions, Artifact versions, Session Events, and Workflow Transition Events are append-only. Current Run, Step, Requirement, Artifact review, and Approval states are mutable only through bounded Harness/Researcher service operations. No REST endpoint accepts an arbitrary Run status.
- Role Permission and Network Egress policy versions plus Security Events are append-only. Capability Token and Sandbox current status can change only through expiry, revocation, freeze and destroy service operations.

## V2 Product And Model Provider Boundary

The V2 React application reads typed REST responses only. It does not contain Agent prompts, database queries, provider credentials, or Workflow transition authority. All V1 workspaces now have native React parity; `/` and `/v2/` are the product surface, while `/v1/` is retained only for rollback inspection.

`MODELING_AI_BASE_URL`, `MODELING_AI_MODEL`, `MODELING_AI_KEYCHAIN_SERVICE`, and `MODELING_AI_KEYCHAIN_ACCOUNT` define the initial OpenAI-compatible Model Provider configuration on macOS. The secret is stored in the login Keychain; `MODELING_AI_API_KEY` is an optional process-environment fallback for other deployments. System status may report provider name, model, protocol and credential source type, but never the credential, Keychain identifiers or filesystem paths.

A configured Provider is not authorization to execute it. The Role/Workflow Registry, HarnessRuntime, PostgreSQL SessionStore, ModelAdapter, Context Compiler, Memory, Hybrid/Graph/Agentic retrieval, independent Verifiers, Tool Proxy, ProcessSandbox, recovery, scientific loop, approvals and append-only ledgers are connected. Each production adapter remains default-off until its exact Profile passes held-out evaluation and receives the required Project or Program decision; model or Worker output remains a Candidate until the applicable researcher gate is satisfied.

The resource-security layer enforces application path/quota policy and OS isolation for real Node and Python Worker Steps. Local Sandbox paths are rooted outside the repository and user Home; callers receive only opaque references. Inputs are read-only, scratch/output writes are extension and quota limited, and path resolution rejects absolute paths, traversal, backslashes, Unicode ambiguity, symlinks and escape targets. The OS profile blocks repository/Home/credential reads and network access. Network egress is denied unless an explicit HTTPS origin/path/method/data-class policy matches and resolved addresses are public. Tool execution also requires schema, DLP, idempotency, active Load, fresh Capability Token and exact Run/Step/Task/Role binding. Linux bwrap remains fail-closed until its minimal root filesystem is explicitly deployed and attested.

Unused-Evidence deletion is a narrow correction boundary rather than general ledger mutation. The transaction locks the owning active private Project and Evidence row, requires explicit researcher confirmation, and checks Hypothesis, Reaction, Landscape, Opportunity, Project-inheritance, Program-return, experiment-candidate, and modeling-dataset references. Any reference blocks deletion. A successful deletion preserves the source PDF and derived pages and appends an Audit event containing the deleted identity and confirmation.

Original PDF bytes remain in ignored `runtime/uploads/literature`; their Program identity, status, extracted pages, Project links, and provenance belong in PostgreSQL. Document archive and restore mutate only Program-level lifecycle metadata and append a Project audit event. Document deletion is allowed only when no Project link and no `literature_evidence_spans` reference exists and the researcher confirms the exact title. Permanent Project deletion cascades only its links and Project-owned records; the shared file remains while another Project or Evidence record depends on it.

The storage maintenance job runs at API startup and can be triggered from Settings. It first loads every database-referenced literature path, then reports failure without deleting if PostgreSQL is unavailable or any referenced file is missing. Unreferenced managed PDFs are reported and preserved, because an alternate or incomplete database must never be treated as deletion authority. A source file is removed only after the researcher confirms deletion of that exact unreferenced document; its shard directory is then removed only if empty. Hybrid retrieval, the evaluated optional `pgvector` derivative, Graph RAG and bounded Agentic RAG reuse the same Project ACL, immutable Source Span and independent Verification boundaries.

## Experiment Feedback Boundary

An approved experiment is a researcher decision record, not an instruction sent to laboratory equipment. The result handoff is:

```text
approved candidate + fixed information cutoff
  -> experiment performed or coordinated outside Auto R
  -> researcher-confirmed result payload
  -> one PostgreSQL transaction
       -> immutable experiment result receipt
       -> Evidence record
       -> structured Reaction + RDKit encoding
       -> hypothesis relationship/status update
       -> Research Replay event
```

The receipt preserves a submission key so network retries cannot duplicate a result. Reaction success or failure is recorded separately from whether the observation supports or contradicts the target hypothesis. Optional modeling snapshot and model-run identifiers are accepted only when they match the provenance frozen into the approved experiment. The handoff never freezes a Modeling Dataset, retrains a model, controls equipment, or executes a wet-lab protocol automatically.

## Program Insight Boundary

Research Landscape and Opportunity Backlog V1 adds a deterministic, researcher-controlled Program synthesis flow:

```text
Private Project Evidence
  -> supporting/opposing Landscape claim
  -> active gap
  -> draft Opportunity with inherited Evidence references
  -> researcher review
  -> prioritized Opportunity
  -> confirmed Project boundary + immutable origin snapshot
```

The API transaction verifies that Evidence belongs to the Program, excludes public simulation Evidence, and requires an active Program. Status events, Evidence relationships, and content versions are append-only. Claim edits preserve existing Evidence relationships; Opportunities pin the source Claim text that existed when they were created. Only unused Claims and dependency-free Draft Opportunities can be permanently deleted, and those deletions retain a Program event. Promotion creates the Project, workspace, Project audit event, Program event, status transition, and origin snapshot in one PostgreSQL transaction. A referenced Evidence-owning Project and a promoted Project are protected from permanent deletion so Program provenance cannot be orphaned.

## Cross-project Continuity Boundary

Project Connections V1 keeps Project ledgers separate while adding an explicit provenance layer:

```text
Related private Projects in one Program
  -> researcher-declared relationship
  -> selected Evidence / fixed Hypothesis version / Reaction reference
  -> target Project context without source-record copying
  -> researcher-approved observed result
  -> Program knowledge return
  -> optional Landscape retirement or Opportunity closure
```

Directional parent-child and follow-up edges reject active cycles; parallel edges are symmetric. Only records owned by the selected related Project can be inherited, and every selection requires a rationale. Ending a relationship retains its history and inherited references. Knowledge return accepts observed non-literature Evidence only, records the Program interpretation separately, and never mutates the source Evidence. Active relations and retained provenance protect Projects from permanent deletion.

## Local Settings Boundary

Appearance is a browser preference, not research data. The selected text-size tier is stored in browser-local preference storage and changes only typography tokens. The Settings dialog reads allowlisted display paths from `/api/system/status`; it never receives PostgreSQL credentials. Opening the literature folder uses a fixed local target, while changing the data home remains deferred until database backup, file migration, verification, and rollback can be performed as one controlled workflow.

The in-app PDF reviewer loads the unchanged original through the existing file endpoint and uses the installed PDF.js library to render one page. Search highlighting is a transient visual overlay derived from PDF text coordinates and the current lexical query; it does not alter the PDF, extracted page record, or Evidence provenance.

## Literature Data Boundary

Program Shared Literature treats the original PDF as the source of truth and extracted text as derived, reproducible data:

```text
Original PDF + SHA-256
  -> Program document + explicit Project links
  -> page text and coordinates
  -> lexical page result
  -> researcher confirmation
  -> Project Evidence record + Program/PDF/page source span
  -> protected source (active or archived, never document-deleted)
```

PDF.js first extracts deterministic text and coordinates. Text-based PDFs become searchable; insufficient extractable text is labeled `ocr-required`, while malformed or unsupported files retain a `failed` record and the original bytes. If a database document remains but its original PDF is missing, derived page text is retained and clearly marked as recoverable search data; opening the source returns a recoverable missing-source error and new Evidence is blocked until the original is restored. Archived documents retain read and search access but cannot create new Evidence until restored. The system does not use a language model to invent or rewrite source evidence.

## Document Processing Boundary

Document processing uses a governed escalation ladder:

```text
PDF.js text and coordinates
  -> default-off PaddleOCR for approved image-only pages
  -> future evaluated Docling structure extraction
  -> future page-scoped VLM fallback for low-confidence visual interpretation
  -> dedicated OCSR adapter for molecular structure images
```

The installed PaddleOCR Worker has no network, database, repository, Home, formal-record or molecular-structure authority. An exact fixed Profile must pass two distinct held-out Cases and an Evaluation Set, then receive a deployment decision. Ordinary OCR output requires a separate researcher source approval before it becomes searchable or eligible for Evidence; provenance retains the source PDF hash, page image hash, text coordinates, confidence, Worker/runtime/model hashes and OCR Run. Docling is a future structure adapter rather than a replacement authority. Any future VLM output must remain page-scoped and `inferred`; it cannot write Evidence, Reaction, Mechanism or SMILES. Structure images require a separately evaluated OCSR Profile plus chemical validation and researcher confirmation.

## Reaction Data Boundary

Reaction Dataset V1 converts a researcher-confirmed result or literature example into a structured source row. Chemistry Encoding V1 then derives a deterministic machine-readable representation while retaining the original record:

```text
Literature or experiment -> Evidence Ledger record -> immutable Reaction + raw components
  -> local RDKit parsing
  -> append-only canonical structures + descriptors + Morgan fingerprints + tool provenance
```

New reactions are encoded automatically; older unvalidated reactions use the same explicit batch action. Parsing failures are stored as invalid derived records, omit the canonical reaction representation, and remain visible for researcher correction. The encoding profile preserves charge, isotope, stereochemistry, and fragments and does not silently remove salts, neutralize structures, normalize tautomers, infer structures, or atom-map reactions. CSV export includes the raw source, derived encoding, descriptors, fingerprint, Evidence ID, and RDKit version for later snapshot construction. Reaction entry never triggers prediction or model training.

## Modeling Data Boundary

Modeling Dataset V1 turns validated Project Reactions into a frozen, reviewable training-data contract. Baseline ML V1 trains only from that immutable contract:

```text
Project Reaction revision + source Evidence + RDKit encoding
  -> explicit target and information cutoff
  -> deterministic eligibility and exclusion reasons
  -> canonical-reaction grouped temporal split
  -> researcher confirmation
  -> immutable PostgreSQL snapshot + exact CSV export
  -> readiness gate
  -> deterministic ridge regression or multinomial logistic regression
  -> held-out comparison + bootstrap uncertainty
  -> immutable PostgreSQL model run for researcher review
```

The dataset builder evaluates every Reaction revision against only the information available at the cutoff. A later revision excludes its superseded predecessor only after the later revision becomes available. Included rows retain structure features and conditions but never include the selected outcome as a feature. Excluded rows retain source and decision provenance without feature or target payloads. A single chemistry group remains train-only and is explicitly insufficient for held-out evaluation. Frozen snapshots cannot be regenerated or edited in place; a different cutoff, target, source correction, or feature profile requires a new snapshot.

The baseline layer reconstructs a fixed feature vector from frozen conditions, component roles, RDKit descriptors, and Morgan fingerprint summaries. Training is blocked without at least 8 training rows, 3 held-out rows, a valid split, consistent finite features, and target-specific coverage. Yield uses deterministic ridge regression; outcome uses deterministic multinomial logistic regression. Every run compares held-out metrics with a simple training-only reference, reports deterministic bootstrap intervals, and stores the complete artifact and predictions append-only. Model output is analysis only: it does not rank experiments, authorize wet-lab work, create Evidence, or call an external model.

The current development sequence is deliberately Chemistry-first at the product level: Research Program Management -> program-shared literature and Evidence -> landscape/opportunity backlog -> project relations and knowledge return -> Chemistry Encoding -> Modeling Dataset and baseline ML -> experiment feedback -> semantic retrieval and RAG -> Agent. The first four stages establish the research context and provenance needed for a chemistry paper; later domain and AI capabilities build on that context instead of replacing it.

## Growth Decisions

The web app and API currently share one server and port. They should become separate deployment processes only when independent scaling, frontend build tooling, or remote deployment makes that separation useful. Agent execution should become a worker process when long-running tool calls are implemented.
