# ChemMind Architecture

ChemMind combines research chat with versioned shared project memory. The governed research kernel remains a separate execution path. Existing URLs and protocol/package identifiers are retained for compatibility.

Auto R is organized as a single repository with independently owned applications and shared packages. Directory boundaries are established now; process and deployment boundaries can remain simple until real usage requires them.

## Current Request Flow

```mermaid
flowchart TD
    Web["React research chat / Program / Project"] --> Routes["API routes"]
    Routes --> Queue["Durable research_chat_jobs"]
    Queue --> Context["Shared project notes + session context + relevant history/files"]
    Context --> Chat["research-chat-service: plan, read, synthesize"]
    Chat --> Adapters["Model provider / literature / selected image and data inputs"]
    Adapters --> Check["Answer schema, citations and memory source quotes"]
    Check --> Commit["Lease-checked answer + memory transaction"]
    Commit --> DB[(PostgreSQL)]
    DB --> Context
    Routes --> Advanced["Advanced governed research services"]
    Advanced --> Kernel["Harness / Role / Run / Step / Context / Tool / Worker"]
    Kernel --> Formal["Verified drafts and researcher-confirmed formal records"]
    Formal --> DB
```

The React + TypeScript application is served under the existing `/v2/` prefix. `/` redirects there; `/v2/` and `/v2/workspace` show the primary chat. `/v2/workflow` and `/v2/conversation` redirect to that chat. The dashboard and formal research controls are under Advanced. The retired static interface remains at `/v1/` for explicit rollback inspection and has no independent data authority.

Chat orchestration is a server-side coordinator, not a new set of registered Agent Roles. A normal message does not create a Research Brief, Run, Step or Context Manifest. The two concurrent chat workers are queue consumers; model calls may perform planning/reading selection/synthesis without creating two collaborating Agent instances. Formal workflow handoff and full reuse of the older four-channel Agentic/Memory Manifest/Playbook path are not complete in chat.

## Context And Shared Memory

The planned multimodal literature source model is specified in
[Literature storage and citation model](literature-document-model.md).
It separates immutable files and extraction snapshots, typed content blocks,
derived annotations, document links, retrieval chunks and version-bound citations.
This is a design baseline for the next RAG integration milestone, not a description
of tables or retrieval behavior already deployed.

Migration 121 adds a project-scoped conversational intake. `project-intake-policy.mjs`
defines source-bound field patches and guided/question/research routing;
`project-intake-repository.mjs` owns setup state, versions and atomic synchronization.
The chat and Brief route render the same outline. Once sufficiently specified, it
projects to the existing canonical Research Brief as a harness-authored draft and
updates Project objective and linked shared notes. Manual memory corrections update
the outline in the same transaction. Formal approval/active-Run/version conflicts
preserve the outline with a notice rather than overwriting the frozen Brief. Guided
messages do not search online; explicit research requests use the existing chat queue.

`research-chat-service.mjs` assembles current message, response language, a compact formal Project state, session history/rolling notes, shared project notes, related earlier chat and selected attachments. `research-project-memory-repository.mjs` selects same-project notes/history/file matches and conditional same-Program experiences. `research-memory-policy.mjs` defines typed updates, source-quote checks, simulated-data classification and bounded relevance selection.

- **Project notes:** goals, constraints, experiments, failures, open questions and decisions; each version carries evidence type, source quotes/URLs, reason, author, prior-version reference and optional source Job. Model output cannot self-confirm a reported observation.
- **Conversation continuity:** messages remain session-scoped. The coordinator retrieves relevant other sessions and legacy messages without concatenating all conversations. Old source links can request one anchored Job beyond the most recent 200-message list.
- **Selection limits:** up to 35 project notes / 14,000 serialized characters; up to 8 relevant historical turns; up to 4 related Program experiences. Recent session history is limited to 24 rounds / 18,000 content characters, rolling notes to 8,000 characters. Retraction markers keep selected inactive notes from being silently recreated.
- **File and literature context:** file selection uses names, new data files' first 24,000 characters and conversation attachment references. Literature uses keyword retrieval plus eligible Dense Literature, at most 20 pages per round; model source excerpts have 3,000-character per-source and 38,000-character aggregate caps. The chat path does not invoke the older Graph/structure executor or dense Memory Manifest selection.
- **Publication:** `finishChatJob` checks the live lease and cancellation state, locks the Project memory stream and commits the answer and memory updates together. `expectedVersion` and source-job ordering prevent stale/older jobs from replacing newer corrections. Manual edits create a successor version; deactivation preserves history.
- **Program experience:** eligible literature-backed or researcher-confirmed experimental lessons carry generalized summary, applicability, non-applicability and counterexamples. Other projects receive summaries and literature references, not source-project raw chats/files. Superseded/retracted origins no longer contribute. These records do not activate or inherit evaluation from the governed Program Playbook.

Memory is context, not formal scientific Evidence. Matching a quote establishes source binding, not semantic entailment of the generated note. Current history matching uses PostgreSQL text search, literal words and Chinese bigrams; it does not use a new vector index. Context budgets still rely on character/token estimates, not validated semantic compression. Old conversations are retrieved on demand rather than bulk promoted at upgrade. See [Research chat workspace](chat-workspace.md) for APIs and operational limits, and [Agent architecture](agent架构.md) for the Chinese architecture specification.

## Ownership Boundaries

- `apps/web` owns browser rendering and user interaction. It does not read persistence directly.
- `apps/api/src/routes` owns HTTP parsing and response status codes.
- `apps/api/src/services` coordinates use cases and domain operations, including the research chat queue coordinator, file interpretation, memory proposal validation and existing adapter calls.
- `apps/api/src/repositories` owns PostgreSQL access, migrations, and transaction boundaries.
- `apps/agent` owns the governed kernel's Role Contracts, Prompt linting, Workflow Protocols, Context/Memory assembly, retrieval orchestration and verification, plus shared provider-neutral Model/Tool/Worker adapters. The research chat coordinator reuses specific adapters; it does not implicitly execute every kernel Role or Manifest pipeline.
- `packages/research-core` owns deterministic research-domain behavior, including Opportunity transitions, Project-origin snapshot construction, and Project relationship normalization, and has no HTTP or storage dependency.
- `packages/chemistry` owns deterministic RDKit parsing, canonical structure encoding, molecular descriptors, and Morgan fingerprints. Chemistry safety checks remain planned.
- `packages/modeling` owns immutable dataset construction, deterministic baseline feature reconstruction, readiness gates, transparent algorithms, metrics, and uncertainty calculations. It has no HTTP or storage dependency.
- `packages/contracts` owns shared project, Research Brief, evidence, hypothesis, reaction, literature, modeling-dataset, and baseline-run input contracts.
- `runtime` contains local uploads, logs, and generated outputs and must not be committed.

## PostgreSQL Source Of Truth

- `research_programs` stores Chemistry-first research directions that can contain multiple related projects.
- Migration 122 adds recycle-bin timestamps, deletion-batch identity and prior lifecycle state to Programs/Projects. `recycle-bin-repository.mjs` coordinates reversible removal/restoration, list filtering and chat/recovery Job cancellation. Daily UI deletion preserves immutable ledgers and shared file/reference identity; it does not call permanent cascading deletion or disable triggers.
- `projects` stores project objectives and frozen research boundaries, and belongs to one active or archived research program.
- `research_chat_sessions` stores Project-bound conversation identity and the legacy-history association (migration 119).
- `research_project_intakes` and `research_project_intake_versions` store project-level setup progress, typed/source-bound fields and revisions (121); `research_chat_jobs.chat_purpose` preserves explicit question/intake/research intent.
- `research_chat_jobs` stores durable chat requests, results, citations, session notes, progress, leases and cancellation (118–119). Operational rows are mutable; they are not the immutable Agent Run ledger.
- `research_chat_activity_events` records task lifecycle, phase changes, model-call metadata and report checkpoints (123). The Project Research activity service exposes these events alongside historical job summaries; it never manufactures Agent Roles or Runs for chat work. The UI retains governed multi-agent Runs inside Advanced details.
- `research_chat_files` stores Project-bound file identity, original/preview references, PDF document links, archive state and bounded data search text (118/120). Originals remain in ignored managed file storage.
- `research_project_memory_versions` stores successive typed shared notes with source references, prior version, provenance and lifecycle status (120). API updates append versions; this is separate from the governed `agent_memory_items` ledger and its triggers.
- `research_program_chat_experiences` stores eligible conditional summaries tied to exact Project-memory versions; runtime excludes superseded, retracted and inactive origins (120).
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

## Accounts and private research workspaces

The `/api/auth/` gateway supports registration, login/logout, profile editing, password changes and administrator account management. Usernames are unique without regard to case. New passwords use independent random salts with scrypt; only token hashes are persisted for browser sessions. Password changes, administrator password resets, role changes and account disablement revoke existing sessions. A reset requires the researcher to replace the temporary password. The last active administrator cannot be disabled or demoted, including under concurrent updates. Auth writes enforce browser origin checks and database-backed attempt limits. New registration requires email verification before account creation. Verified emails are unique and support one-time password recovery; existing contact emails remain unverified until confirmed. Email changes require the current password and destination-email verification. Administrator recovery remains available. See `docs/account-email.md` for mail setup and migration behavior.

Migration 187 adopts the existing login as an administrator, retaining the original `public` research schema, original file paths and valid existing sessions. First startup requires an explicitly configured administrator. A legacy account still marked as using the old default must rotate its credential before startup. Once changed through the account interface, the legacy environment credential no longer overwrites that account's password. Existing projects, literature and recycle-bin records are not transferred or deleted.

Each registered account receives an empty `workspace_<uuid>` PostgreSQL schema with its own program, projects, literature, histories, job queues, recommendations and reports. Research queries resolve only against that schema, without a `public` fallback. A supervised local backend process per workspace separates the existing in-memory caches and background workers as well as SQL access. The authenticated gateway selects the destination; requests to backend ports require a private per-process key. On restart, active accounts resume their durable queues. Disabling an account stops its backend, rejects browser and MCP access and preserves its data. Administrative account access does not grant cross-account research access.

Workspace uploads, parsed documents, raw results, exports and logs live under `AUTO_R_ACCOUNTS_ROOT/<workspace_schema>`; by default the account root is an `accounts` sibling of the original upload directory. Worker scratch sandboxes use account-specific subdirectories under the configured external sandbox root, outside the repository and user Home. Shared read-only model assets remain shared. The original workspace continues to use its existing storage root. Backups must include every workspace schema, the global account/session directory and both original and account file roots. This process-based design has resource overhead per active account and does not provide OS isolation between trusted backend processes running as the same service user. The pre-existing optional external pgvector derivative remains limited to the original workspace; private accounts use their own exact-vector retrieval and cannot read or overwrite that shared derivative.

Only administrators may edit shared model-provider settings or trigger host-level settings operations. Private accounts share only the host provider readiness boolean and host provider revocations; evaluation contents, run histories and sources are never copied or returned across accounts. Provider configuration still takes effect on service restart, as shown in Settings. Authenticated MCP management grants ownership inside the selected research workspace, not platform-administrator authority. New account clients use `/mcp/workspaces/<account-id>` and a token issued in that account's tool panel. The original `/mcp` endpoint remains bound to the original account. Disabled accounts cannot use either endpoint. No global login token or workspace schema is accepted from browser input.

## Shared Provider And Governed Kernel Boundaries

The React application reads typed REST responses only. It does not contain provider credentials, database queries or Workflow transition authority. The research chat path uses `generateWithConversationSupervisorModel` for evaluated provider selection, Circuit handling and bounded generation, with `operation=research-chat`; that name does not mean it applies the legacy five-intent Conversation Supervisor or its Run Context Manifest contract.

`MODELING_AI_BASE_URL`, `MODELING_AI_MODEL`, `MODELING_AI_KEYCHAIN_SERVICE`, and `MODELING_AI_KEYCHAIN_ACCOUNT` define the initial OpenAI-compatible Model Provider configuration on macOS. The secret is stored in the login Keychain; `MODELING_AI_API_KEY` is an optional process-environment fallback for other deployments. System status may report provider name, model, protocol and credential source type, but never the credential, Keychain identifiers or filesystem paths.

A configured Provider alone does not establish readiness. First-time setup enables several installed adapters, while applicable profile/evaluation and deployment checks still determine use. The governed path retains Role/Workflow, Context/Memory Manifest, Tool Proxy, Worker Sandbox, recovery and scientific-record contracts. Chat has its own request/output/source validation and budgets; ordinary Q&A is not blocked on Brief approval or Source Span availability when no literature claim is required. Model analysis, chat notes and Program summaries are not automatically promoted into formal research records.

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

Research Landscape and Opportunity Backlog adds a deterministic, researcher-controlled Program synthesis flow:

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

Project Connections keeps Project ledgers separate while adding an explicit provenance layer:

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

Reaction Dataset converts a researcher-confirmed result or literature example into a structured source row. Chemistry Encoding then derives a deterministic machine-readable representation while retaining the original record:

```text
Literature or experiment -> Evidence Ledger record -> immutable Reaction + raw components
  -> local RDKit parsing
  -> append-only canonical structures + descriptors + Morgan fingerprints + tool provenance
```

New reactions are encoded automatically; older unvalidated reactions use the same explicit batch action. Parsing failures are stored as invalid derived records, omit the canonical reaction representation, and remain visible for researcher correction. The encoding profile preserves charge, isotope, stereochemistry, and fragments and does not silently remove salts, neutralize structures, normalize tautomers, infer structures, or atom-map reactions. CSV export includes the raw source, derived encoding, descriptors, fingerprint, Evidence ID, and RDKit version for later snapshot construction. Reaction entry never triggers prediction or model training.

## Modeling Data Boundary

Modeling Dataset turns validated Project Reactions into a frozen, reviewable training-data contract. Baseline ML trains only from that immutable contract:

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
