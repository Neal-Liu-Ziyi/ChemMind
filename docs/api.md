# Auto R API

Responses are JSON except for Reaction and Modeling Dataset CSV exports and original PDF responses. Project-scoped candidate and experiment actions accept a `projectId` query parameter.

## System And Local Storage

- `GET /api/system/status`: report API, deterministic engine, local RDKit chemistry toolkit, Model Provider configuration, ModelAdapter feature flag/status, Agent Harness, and storage status. Provider status may expose its base URL, model, protocol and credential source type (`macos-keychain` or `environment`), but never the key value, Keychain identifiers or filesystem paths. Storage locations expose the Docker volume name and local PDF/log paths, never the database password or connection URL.
- `POST /api/system/storage/open`: open the allowlisted literature PDF folder in Finder. The JSON body must be `{ "target": "literature" }`.
- `POST /api/system/storage/check`: inspect literature storage and return counts for referenced, missing, unreferenced, and unmanaged files plus safely removed empty shard directories. It never automatically deletes an original PDF.

The folder endpoint is local-macOS functionality. It does not accept arbitrary filesystem paths and does not move application data.

## Projects

- `GET /api/projects`: list active and archived projects with research-record counts.
- `GET /api/programs`: list Chemistry-first research programs with Project, literature, Evidence, Landscape, and Opportunity totals.
- `POST /api/programs`: create a private research program with a name and optional description. V1 validates the domain as `chemistry`.
- `POST /api/programs/:programId/archive`: archive a custom Program after all of its active Projects have been archived. Existing Projects and records are unchanged.
- `POST /api/programs/:programId/restore`: restore an archived custom Program to active use.
- `DELETE /api/programs/:programId`: permanently delete an empty archived Program. The JSON body must contain the exact Program name as `confirmationName`.
- `POST /api/projects`: create a private project with objective, constraints, success criteria, budget notes, safety boundaries, stop conditions, and an optional `programId`.
- `GET /api/state?projectId=...`: load the complete workbench state for one project.
- `POST /api/projects/:projectId/archive`: make a private project read-only and remove it from the active project selector.
- `POST /api/projects/:projectId/restore`: return an archived private project to active work.
- `DELETE /api/projects/:projectId`: permanently delete an archived private project and its local records. The JSON body must contain the exact project name as `confirmationName`.

The default `Chemistry Research` Program is protected. A Program with active Projects cannot be archived, and a Program with any Project, Program-owned literature document, Landscape claim, or Opportunity cannot be permanently deleted. A Project inside an archived Program cannot be restored until its Program is restored.

The public simulation sandbox cannot be archived or deleted. A private project must be archived before permanent deletion, and archived projects reject evidence and research-loop mutations.

Projects belong to one research Program. Program documents are visible across its Projects, but Evidence is never copied: each Project must link the source and create its own confirmed Evidence record.

## V2 Research Brief

`GET /api/projects/:projectId/research-brief` returns the selected Project boundary, the current Brief or `null`, and every immutable Brief version in descending order.

`POST /api/projects/:projectId/research-brief` creates or revises the single current Brief and appends an immutable version plus a Research Replay event. The payload contains:

```json
{
  "title": "Ligand screen for higher yield",
  "researchMode": "reaction-optimization",
  "objective": "Increase isolated yield while preserving selectivity.",
  "scope": ["Aryl bromide substrates", "Nickel catalysis"],
  "exclusions": ["No scale-up"],
  "successCriteria": ["At least one condition reaches 80% yield"],
  "resourceLimits": {
    "maxLiteratureSources": 30,
    "maxAgentSteps": 60,
    "maxToolCalls": 120,
    "maxRuntimeMinutes": 90
  },
  "budgetNotes": "Use the local literature library first.",
  "safetyBoundaries": ["Researcher approval before every experiment"],
  "approvedSources": ["project-library", "program-library"],
  "requestedOutputs": ["literature-review", "experiment-proposals"],
  "informationCutoff": "2026-08-25T00:00:00.000Z",
  "approvalPolicy": "researcher-gated",
  "status": "ready-for-review",
  "changeReason": "Initial V2 research mission.",
  "researcherConfirmed": false
}
```

Valid research modes are `reaction-optimization`, `reaction-discovery`, and `mechanism`. An `approved` Brief requires `researcherConfirmed: true`. Archived Projects and the public simulation sandbox are read-only.

`GET /api/system/status` reports `modelProvider` independently from `agent`. Provider status checks Keychain/environment configuration without returning the credential or its identifiers; `reachable: null` means no live provider request was made. Agent status reports the ModelAdapter feature flag without claiming that a model request ran.

## Agent Runtime Foundation

- `GET /api/agent/registry`: list active versioned Role Contract and Workflow Protocol metadata without returning credentials.
- `GET /api/projects/:projectId/agent-runs`: list durable Runs for one Project.
- `POST /api/projects/:projectId/agent-runs`: create an idempotent Run bound to an exact approved Research Brief version and compatible Workflow Protocol.
- `GET /api/agent-runs/:runId`: return the Run, Steps, Requirements, Artifacts, Approval Requests, Session Events, Workflow transitions, Candidate Version/Finding/Action/Event records, Tool Invocations, Context Manifests, Verification Reports, model-call metadata, Failure Attributions, Recovery Attempts and non-secret Tool/Skill Request/Decision/Authorization/Load/Lifecycle audit records. Level 1 candidates and Level 2 Load records expose summaries, policy reasons, Registry version/hash and token cost only; Skill instructions and Tool Schemas are not returned in audit arrays, and credential references or Tokens are never returned. Tool Invocation records include Tool Request/Authorization/Load IDs for provenance; Skills never create invocations.
- `GET /api/agent/python-worker`: return the non-secret Node/Python Worker boundary status, protocol version, declared operations, ProcessSandbox availability/verification, transport/Ledger connection and authority flags. It reports `ready: false` unless execution is enabled, Python and OS isolation are available, and target-host isolation verification is explicitly recorded; the endpoint never starts a Worker.
- `GET /api/agent/embedding-runtime`: return non-secret Embedding foundation status: immutable Profile/Evaluation metadata, vector/invalidation counts, storage type, Ollama model/dimension configuration, Adapter flag, vector-index state and dense-Manifest enablement. It never returns vectors, Profile configuration bodies, idempotency keys, Memory content or credentials, and it never probes or starts Ollama.
- `POST /api/agent/embedding-profiles/register`: researcher-confirmed registration of the exact configured local Ollama model as an evaluation-only Profile. The request must match the server model and dimensions and include a reason/idempotency key. The service permits only a credential-free literal `127.0.0.1` origin and the exact `/api/tags` and `/api/embed` endpoints, records the full manifest digest, and sends one fixed non-research probe with `truncate:false`. It returns safe verification metadata and hashes, never the probe vector, and does not run Evaluation or Approval.
- `POST /api/agent-runs/:runId/embedding-evaluations`: researcher-confirmed Run-scoped dense Evaluation. Requires a researcher-approved planned Run, evaluation Profile/version, explicit local embedding enablement, retrieval Agent/Role, query text, authorized candidate Memory IDs, expected relevant IDs, bounded result/score settings and reason/idempotency. The Harness rechecks the installed Ollama digest, Run/Project/Program/Agent/Role/cutoff and Memory authorization, batches the query plus canonical Memory inputs, stores evaluation-only vectors and hashes, and compares lexical versus dense ranking. It stores no raw query or Memory content in case definitions, does not modify the Profile, invoke Profile Approval or enable Dense Manifest selection, and rejects idempotency replay from another binding.
- `POST /api/agent-runs/:runId/embedding-evaluation-cases`: create a researcher-confirmed reusable source-grounded `calibration` or `held-out` Case for an evaluation Profile. The Harness requires a planned approved Run, exact Profile version, authorized candidate Memory IDs, expected subset, source references and reason, and stores query/candidate/input hashes with the immutable Case.
- `POST /api/agent-runs/:runId/embedding-evaluation-cases/:caseId/run`: execute one active Case through the same local-only Ollama and lexical-vs-dense Evaluation boundary. It returns the append-only Evaluation and never approves the Profile or changes Dense Manifest enablement.
- `POST /api/agent-runs/:runId/embedding-evaluation-sets`: execute a researcher-confirmed set of active Cases and store held-out count, Dense Recall@K/MRR, dense-vs-lexical delta, zero-leak gate and threshold policy. A Set does not approve a Profile automatically.
- `POST /api/agent-runs/:runId/graph-nodes`: append a researcher-confirmed source-grounded Chemistry Graph node (`document`, `source-span`, `molecule`, `reaction`, `condition`, `hypothesis`, `evidence`, `experiment`, `mechanism` or `memory`) inside the current Run/Project/Program scope. Properties, provenance references, trust level and idempotency are required; the node is immutable.
- `POST /api/agent-runs/:runId/graph-edges`: append a researcher-confirmed source-grounded edge between two visible Graph nodes. Relationship types include `uses`, `produces`, `has-condition`, `supports`, `contradicts`, `derived-from`, `tested-by` and `supersedes`; cross-Project/Program endpoints are rejected.
- `POST /api/agent-runs/:runId/graph-query`: execute a researcher-confirmed deterministic Graph query from start node IDs or label/property text. The Harness applies Program/Project/cutoff/status filters, bounded bidirectional BFS, relationship filters and max hops/nodes, then appends a query audit with returned IDs and snapshot hash. It does not call a model or replace Source Span verification.
- `POST /api/agent-runs/:runId/graph-projection`: project eligible source-grounded Project/Run records into immutable Graph nodes and edges. Evidence, Hypothesis, Reaction, Experiment Result, molecule components and provenance-bearing Memory relations use stable content/idempotency keys; records without source refs are skipped. Replaying the projection creates no duplicates and does not call a model.
- `POST /api/agent-runs/:runId/agentic-retrieval/plans`: create a researcher-confirmed bounded Agentic Retrieval Plan. The Harness classifies query intent, selects lexical/dense/graph/structure branches, fixes per-branch read-only role/tool/budget bindings and persists Plan/Branch/stop-condition hashes. This endpoint creates no Worker, Tool, model or external-network execution.
- `POST /api/agent-runs/:runId/context-branches`: create one researcher-confirmed single-level read-only Context Branch only for an item that the persisted Context Controller actually classified as `branch`. Source Span, Artifact and Memory references must be subsets of the parent Manifest; independent token/Tool/time budgets and no-permission-expansion are fixed in the Task hash.
- `POST /api/context-branches/:branchId/return`: record a bounded typed Return whose IDs remain within the Branch allowlist. Secret-like content, budget overflow and scope expansion fail closed.
- `POST /api/context-branches/:branchId/fold`: verify one completed/limited Return and append an immutable `rawObservationIncluded=false` Fold snapshot/hash for later Context Manifests.
- `POST /api/agent-runs/:runId/context-checkpoints`: append a raw-free Context Checkpoint bound to exact Run/Workflow state, Manifest/Fold/reference/Preservation/token hashes and next goal.
- `POST /api/context-checkpoints/:checkpointId/resume`: revalidate the Checkpoint against current immutable records and append a Resume receipt. Old Capability/Skill Loads, Tokens and Sandboxes are explicitly non-reusable.
- `POST /api/agent-runs/:runId/context-process-evaluation-cases`: register one researcher-confirmed immutable `held-out` Case that freezes baseline/evaluated Manifest hashes, Checkpoint hash, required/allowed IDs and Source Refs, expected Fold IDs, Masking requirement and quality thresholds.
- `POST /api/agent-runs/:runId/context-process-evaluation-cases/:caseId/run`: execute `context-process-evaluator-v1` over stored records only. It appends required-ID/source recall, cross-scope leakage, Fold completeness, Masking safety, Checkpoint replay and token-reduction gates plus a stable hash. Execution mode is always `replay-only`; Model, Tool and Worker call counts are fixed at zero and Profile/permission/scientific state is unchanged.
- `GET /api/agent/compression-runtime`: return non-secret V2.13 Compression Profile/Record counts and immutable Profile metadata. The current boundary reports `productionProfileEnabled=false`; guidelines and status never grant Tool, model or data permissions.
- `POST /api/agent/compression-profiles`: register one researcher-confirmed evaluation-only History or Observation Profile version. The payload fixes a short kebab-case Profile ID, Agent Role, optional Observation type, bounded natural-language guidelines, invariant/removed-category lists, Preservation Contract version, exact parent version, reason and idempotency key. It cannot request `eligible` or production status.
- `POST /api/agent-runs/:runId/context-compressions`: append an audit Record for a Harness-produced compression snapshot already inside one persisted Manifest. The service rejects client-supplied output/token claims and rechecks exact Profile version, Role/type, Preservation Contract version/hash, DLP, input/output hashes and token ledger. Deterministic v1 records report zero Model/Tool/Worker calls and contain no raw Observation body.
- `POST /api/agent-runs/:runId/compression-evaluation-cases`: register an immutable researcher-confirmed `calibration` or `held-out` Case for one exact passing Compression Record/Profile/Manifest and stable benchmark key. Ground truth must cover IDs, Source Refs, numeric-unit pairs, negative evidence, opaque credential refs, scopes/login, guardrails and allowed compressed scalar values; baseline/compressed outcome labels require at least two current-Run Artifact/Verification/Completion/Episode/Context evidence refs.
- `POST /api/agent-runs/:runId/compression-evaluation-cases/:caseId/run`: replay one frozen Case through `compression-profile-evaluator-v1`. It appends invariant recall, secret/unsupported fact, task/process/conclusion drift and token-reduction metrics without invoking a model, Tool or Worker.
- `POST /api/agent/compression-profiles/:profileId/versions/:version/evaluation-sets`: execute and aggregate distinct Cases for one Profile. At least two different held-out Compression Records must pass; calibration Cases do not satisfy held-out coverage. The Set remains evaluation evidence and never changes Profile status.
- `POST /api/agent/compression-profiles/:profileId/versions/:version/decision`: append the one terminal `eligible` or `rejected` researcher decision for an exact Profile content hash and Evaluation Set hash. `eligible` requires a passing Set but does not activate production compression; rejected Profile versions cannot add Records/Cases. Concurrent decisions are serialized and all decision records are append-only.
- `POST /api/compression-evaluation-runs/:evaluationRunId/divergence`: for one failed/limited Compression Evaluation, append the prioritized first divergence and at most three deterministic bounded guideline candidates. Passing Runs are rejected. Divergence and candidates preserve Evaluation/Profile/outcome-evidence hashes, pass DLP and explicitly forbid automatic application.
- `POST /api/compression-guideline-candidates/:candidateId/decision`: record an exact-hash researcher `selected` or `rejected` decision. Selection atomically appends one guideline to the latest parent and creates the next Profile version in `evaluation`; it cannot inherit eligibility or activate production. A Divergence can select only one Candidate, stale parent/hash and concurrent second selection fail closed.
- `POST /api/agent/compression-profiles/:profileId/versions/:version/drift-evaluations`: compare a child Profile Set with its parent Set over identical held-out benchmark keys. The replay-only evaluator records recall/token/process/task/conclusion/safety deltas and marks any harmful regression as failed. Candidate eligibility for v2+ requires this exact passing Drift ID/hash.
- `POST /api/agent/compression-profiles/:profileId/versions/:version/rollback`: roll back a harmful candidate to an older eligible Profile using exact current/target/Drift/Checkpoint hashes. The named Checkpoint must be raw-free and include the candidate Profile ref. The service appends a standard Checkpoint Resume before the Rollback receipt; fresh compression, Capability/Skill Loads, Tokens and Sandbox are required, and production activation is unchanged.
- `POST /api/agent-runs/:runId/research-state-snapshots`: rebuild an immutable bounded Research State from the exact Brief version and authoritative Run/Workflow/Requirement/approval/Artifact/Candidate/Verifier/Failure/Recovery/Memory/scientific/provenance ledgers under one raw-free Context Checkpoint. The request supplies only Checkpoint, reason and idempotency; raw payload, hidden reasoning and copied scientific authority are excluded.
- `POST /api/agent-runs/:runId/conversation-compactions`: record a continuation-only provider compaction receipt bound to exact Research State/Checkpoint/Context hashes and a current active Responses Provider. Raw provider references are secret-scanned then stored only as hashes; summary content is never accepted or stored. The receipt is non-authoritative, grants no scientific/approval authority and cannot reuse old Loads, Tokens or Sandbox.
- `POST /api/agent-runs/:runId/failure-attributions`: record a researcher-confirmed observed failure only for the exact current `waiting-for-tool` or `waiting-for-worker` Run/Step/state. The bounded payload contains error classification/adequacy flags, strategy and evidence IDs; Router redacts sensitive text, repository validates every evidence ID against the Run, then appends Attribution v2 before any recovery. It cannot write a recovery decision or relax verification criteria.
- `POST /api/agentic-retrieval-plans/:planId/execute`: execute a stored Plan only when a production channel adapter is connected by the Harness. The current default is fail-closed with `409`; injected adapters in tests run bounded branches, compact observations, typed handoffs and coverage/safety/budget stop events. No endpoint accepts self-selected permissions or unbounded parallelism.
- `POST /api/agent-runs/:runId/embedding-evaluations`: researcher-confirmed Run-scoped dense Evaluation. Requires a researcher-approved planned Run, evaluation Profile/version, explicit local embedding enablement, retrieval Agent/Role, query text, authorized candidate Memory IDs, expected relevant IDs, bounded result/score settings and reason/idempotency. The Harness rechecks the installed Ollama digest, Run/Project/Program/Agent/Role/cutoff and Memory authorization, batches the query plus canonical Memory inputs, stores evaluation-only vectors and hashes, and compares lexical versus dense ranking. It stores no raw query or Memory content in case definitions, does not modify the Profile, invoke Profile Approval or enable Dense Manifest selection, and rejects idempotency replay from another binding.
- `POST /api/embedding-profiles/:profileId/versions/:version/decision`: append the only researcher-confirmed `approved` or `rejected` decision for an exact evaluation Profile version. The payload must name the exact passing Evaluation ID, expected Profile/Evaluation SHA-256 hashes, full Ollama manifest digest, reason and idempotency key. Composite foreign keys and repository checks reject another Profile version, stale hashes/digest, non-passing Evaluation or a second terminal decision. Approval permits bounded dense ranking only; it does not enable Ollama, pgvector or Memory Manifest dense selection.
- `POST /api/agent-runs/:runId/reaction-input-audit`: from a researcher-approved `planned` Run, create one `chemistry-extractor` `waiting-for-worker` Step and execute only `reaction-input-audit` under the separate Worker capability allowlist. The request fixes expected Run state, bounded components, reason and idempotency key. The attested Python Worker preserves raw input and reports missing reactant/product SMILES without encoding chemistry. Node independently verifies Task/Invocation/Result bindings and the `chemistryEncodingPerformed=false`, `formalRecordReady=false`, no-database/no-network boundary. A passing audit creates a researcher-reviewable `review` Artifact with `worker-audit` approval; approval returns the Run to `planned` and never writes Evidence or Reaction.
- `GET /api/agent-runs/:runId/memory`: return the Run's Memory audit view. Add `agentId` and `roleId` query parameters to apply scope, grant, lifecycle and information-cutoff filtering for an Agent Context; without them the response is a researcher-facing audit of items created in the Run.
- `POST /api/agent-runs/:runId/memory-candidates`: create one bounded `candidate` Memory item in `agent-private`, `run-shared` or the current `project` scope. The Harness rejects secret-like content and fixes Run/Project/Program provenance; this endpoint never accepts system-procedural Memory.
- `POST /api/agent-runs/:runId/memory-grants`: append one explicit read/append Grant for a Memory item to a grantee Agent/Role in the current Run. Grants do not expand Tool, network or side-effect permissions.
- `POST /api/agent-memories/:memoryId/promote`: researcher-confirmed promotion creates a new active Project/Program Memory version with supersession provenance; the Candidate and all events remain immutable.
- `POST /api/agent-memories/:memoryId/lifecycle`: append one researcher-confirmed terminal `expire`, `archive` or `revoke` Event with a required reason and idempotency key. The immutable item is not updated or deleted. Replaying the same key/action is idempotent; a different action after termination returns `409`. Terminal Memory cannot receive Grants, be promoted, enter authorized retrieval or appear in new Context.
- `POST /api/agent-runs/:runId/memory-relations`: append one researcher-confirmed, source-grounded `supports`, `contradicts` or `derived-from` edge between two Memory items inside the current Run/Project/Program privacy boundary. `supersedes` edges are created only by versioned Memory promotion. The request requires different endpoints, rationale, provenance references and an idempotency key.
- `POST /api/agent-runs/:runId/memory-manifests`: create append-only Memory Manifest v2 for one Agent/Role with purpose, soft model-input budget, separate relationship soft budget, non-overridable hard Context limit, item limit and idempotency key. The response pins base and relationship-only candidates, relation edges/hash, required/relationship-overflow IDs, exclusions/reasons and token estimates. `contradicts`/`supersedes` expand bidirectionally and `derived-from` loads its source. Soft overflow returns `awaiting-researcher`; hard relationship overflow is cancel-only and no model call is made.
- `POST /api/memory-manifests/:manifestId/decision`: append the one researcher-confirmed decision: `use-bounded`, `increase-budget`, `include-selected` or `cancel`. Every non-cancel decision recomputes relationship closure for all final IDs, including named additions. Budget increases and named additions must remain below the hard limit and cannot omit required opposing/lineage Memory. Repeated same-key decisions are idempotent; another terminal decision returns `409`.
- `POST /api/agent-runs/:runId/plan`: ask HarnessRuntime to create the deterministic Task Plan and pending researcher Approval. It accepts no model-generated status payload.
- `POST /api/agent-runs/:runId/execute`: after the Plan Approval, run one bounded deterministic step inside the evaluated OS Sandbox. The step can invoke only the internal read-only `get-approved-brief-v1` Tool through Tool Proxy, persists an invocation/idempotency record, and creates a Finding Draft with a separate researcher review request.
- `POST /api/agent-runs/:runId/retrieve`: after the Plan Approval, run a bounded Retrieval Worker against ready local Program PDF pages. Before Tool setup, the active Step emits a typed Capability Request; deterministic routing must find the two fixed literature candidates under exact Role/scope/privacy/trust/health/compatibility and Context-budget filters. A parallel typed Skill Request must find `literature-retrieval-skill-v1`; Level 1 records contain only its summary and required Tool/scopes, while a separate authorization pass revalidates Run state, active Step, Task Envelope, Role Policy, Registry and both independent budgets before loading the Skill instructions and the two Level 2 Tool Schemas. Tool/Skill Request/Authorization/Load IDs and hashes enter Context Manifest, and all loaded content is released on success or failure. Skill instructions are Context-only and cannot invoke Tools, issue Tokens or expand permissions. Every fixed Tool invocation supplies its Tool lineage and must pass the active-unreleased Load verifier plus a fresh post-load Capability Token; concurrent duplicate calls return one stored Invocation receipt, and late calls after Release fail before replay. Loading does not resolve credentials, issue Tokens or invoke Tools. The existing Task Envelope and Tool Proxy separately permit only `search-literature-v1` and, when the Tool budget permits, `get-source-span-v1`; results, exact Source Spans, Context Manifest and Verifier Report become a researcher-reviewable Finding Draft. An optional `{ "modelAssist": true }` requests the controlled model-assisted slice; it is rejected with `409 MODEL_ADAPTER_DISABLED` unless `AUTO_R_ENABLE_MODEL_ADAPTER=true`. When enabled, the model receives only bounded Tool-retrieved Source Span excerpts from the persisted model Context Manifest; deterministic chemistry extraction and Citation Verification remain Harness-owned. The strict `literature-finding-v1` Schema fixes the exact query and allowed Source Span IDs. Provider-specific input overhead participates in preflight token estimation, actual usage is checked after the response, and over-budget calls fail the Run with auditable usage metadata. The model never receives direct Tool authority and the Finding still requires researcher approval; disabled mode performs no provider request and keeps the deterministic path.
- `POST /api/agent-runs/:runId/recovery`: accept the latest recoverable Failure Attribution for a blocked Run. The researcher-confirmed request must match the attributed route and current state version, explain the changed strategy, and provide a smaller Context profile, different query, or bounded Provider backoff as required. It appends a Recovery Attempt and performs only `blocked → planned`; it does not execute the retry itself.
- `GET /api/projects/:projectId/recovery-scheduler`: return the Project-scoped non-secret Scheduler configuration, durable Recovery Jobs, immutable recovery-boundary Step Checkpoints, append-only Job Events and dead-letter Resolution lineage. Resume payloads and lease tokens are never returned.
- `POST /api/projects/:projectId/recovery-jobs/:jobId/cancel`: cancel one pending/leased/running Job with explicit researcher confirmation after rechecking Project ownership; history remains append-only.
- `POST /api/projects/:projectId/recovery-jobs/:jobId/requeue`: requeue one dead-letter Job exactly once from its exact immutable Checkpoint. The payload requires `checkpointId`, `expectedRunStateVersion`, a reason and researcher confirmation. Project, `planned` Run state/version, Workflow and latest Recovery Attempt are revalidated; success creates a fresh replacement Job and append-only Resolution/session lineage while leaving the old Job in dead letter.
- `POST /api/agent-runs/:runId/evidence-draft`: after a researcher approves the literature Finding and its Citation Reports, create a separate citation-linked Evidence Draft. This endpoint never writes the formal Evidence Ledger.
- `POST /api/agent-runs/:runId/research-drafts`: after a researcher approves the Evidence Draft, create separate Hypothesis Draft and structured Reaction/Mechanism Draft artifacts with Verifier Reports and independent researcher approvals. It never writes formal Hypothesis or Reaction records.
- `POST /api/agent-runs/:runId/promote-records`: after all three Draft types are approved, require explicit researcher confirmation and timestamps, then atomically promote one Evidence, one Hypothesis and one complete Reaction into the formal ledgers. The request is rejected when any exact Draft version, citation, Project source link or validated reactant/product SMILES is missing; repeated promotion is rejected.
- `POST /api/approval-requests/:approvalRequestId/decision`: record an explicit researcher-confirmed `approved` or `rejected` Plan or Finding review decision with a reason.
- `POST /api/agent-runs/:runId/cancel`: cancel a non-terminal Run with explicit researcher confirmation and preserve its trace.
- `GET /api/agent/security`: return non-secret global Resource Security status, Role Policy metadata, active egress policies and aggregate Sandbox/Token/Event counts.
- `GET /api/agent/model-adapter`: return non-secret ModelAdapter feature-flag, protocol, provider configuration and model status; it never performs a model request or returns credentials.
- `GET /api/agent/provider-health`: return the configured Provider's hashed key, non-secret label, active versioned Circuit policy, operational state and recent append-only Health Events. It never probes the Provider or returns credentials. Circuit state initializes on the first controlled model request or preflight.
- `GET /api/projects/:projectId/episode-evaluations`: return append-only H0-H4 Episode Evaluation Cases, replay Runs, Sets, eligible Episode Packages and server-derived complete fixed-factor Cohorts. Drifted, incomplete, Profile-mismatched or over-level Episodes are excluded from selectable Cohorts.
- `POST /api/projects/:projectId/episode-evaluation-cases`: register one researcher-confirmed Case from exactly five distinct H0-H4 Episode Packages. The service recomputes Manifest integrity and requires identical Task, Model, Initial Data, Environment and evaluator hashes plus Profile/observed-layer compliance before persistence.
- `POST /api/episode-evaluation-cases/:caseId/run`: replay the frozen Case and append task success, verified completion, autonomy, token, latency, known/unknown cost, recovery, Context quality, entropy, intervention and safety comparisons. Model, Tool and Worker calls are fixed at zero.
- `POST /api/projects/:projectId/episode-evaluation-sets`: replay and aggregate at least two active Cases whose Episode Package and Run identities do not overlap. It appends mean H1-H4 deltas and never changes scientific records, Profiles, permissions or completion state.
- `POST /api/candidates/:candidateId/verify`: record a Verifier classification and append one Harness-owned Candidate Action bound to the exact Candidate Version and Finding. The Action freezes the severity route, artifact-type field allowlist, budget/attempt, reason code and request hash. Repeated identical Findings on a revised Version route to no-progress block.
- `POST /api/candidate-actions/:actionId/revise`: execute only a queued `minor-fix` Action after explicit researcher confirmation. The researcher supplies the exact current Candidate Version, full proposed content, inherited Source Span IDs, selected changed fields, reason and idempotency key. The server rechecks the Action allowlist, current Version/Finding and content diff, records `createdByAgentId=researcher-guided-reviser-v1`, then atomically appends the next Version and Harness started/completed events. This is not model-generated revision. No-progress appends a blocked event without creating a Version.
- `POST /api/candidates/:candidateId/revise`: compatibility route for the same Action-bound operation; `candidateActionId` and researcher confirmation are mandatory, so it cannot bypass the Action ledger.
- `POST /api/candidate-findings/:findingId/close`: researcher-confirmed Finding closure. A Finding with an Action cannot close while the Action is queued, running, failed or waiting for an Adapter; historical pre-Migration-076 Findings retain their existing review path.
- `GET /api/projects/:projectId/retrieval-evaluations`: return versioned Retrieval Evaluation Cases, append-only Evaluation Runs and eligible successful model-assisted source Runs.
- `POST /api/projects/:projectId/retrieval-evaluations`: register one researcher-confirmed Case and score its immutable source Run. The request pins the exact query, expected Source Span IDs, required/unknown/forbidden terms, token limit and idempotency key. It never calls the model or approves the source Finding.
- `POST /api/retrieval-evaluation-cases/:caseId/run`: replay the current evaluator against the Case's immutable source Run and append a new result. Replays do not create another model call.
- `GET /api/agent-runs/:runId/security`: return one Run's non-secret Sandbox, Capability Token metadata and Security Events. Token hashes and raw values are excluded.

Run creation requires `researchBriefId`, `researchBriefVersion`, `workflowProtocolId`, `runInstruction`, `idempotencyKey`, and bounded token/Tool/time/Step budgets. Optional `harnessLevel` is `H0` through `H4` and defaults to H4; it freezes a versioned evaluation Profile and factor record but never disables mandatory scope, redaction, provenance, researcher-authority or unsafe-action denial. The current `reaction-optimization-v1` Workflow accepts only a `reaction-optimization` Brief. Planning creates `draft-only` proposed output. Plan approval enables only a deterministic safe step or the local Retrieval Worker; execution compiles a replayable Context Manifest, runs an independent Verifier/Auditor check and produces a reviewable Finding Draft, never an autonomous completion or scientific-record write.

There is intentionally no public Capability Token issuance endpoint. Token creation, validation, expiry and revocation are internal Harness/Tool Proxy operations. The global Tool/Server Registry and per-Run append-only invocation ledger are not agent-writable APIs. Security status reports whether an OS Sandbox is available; the current macOS path is wired, while Linux remains fail closed until a minimal root filesystem is available.

## Evidence And Audit

- `POST /api/projects/:projectId/evidence`: append evidence with provenance and availability timestamps.
- `DELETE /api/projects/:projectId/evidence/:evidenceId`: permanently delete one unused accidental Evidence record. The JSON body must contain `{ "confirmed": true }`.
- `GET /api/projects/:projectId/audit`: list append-only audit events.

Evidence requires `type`, `title`, `summary`, `sourceType`, `sourceTitle`, `evidenceBasis`, `confidence`, `observedAt`, and `availableToSystemAt`. Availability cannot precede observation.

Evidence content cannot be edited. `GET /api/state` exposes `referenceUsage` for every Evidence record across Hypotheses, Reactions, Landscape claims, Opportunities, Project inheritance, Program knowledge returns, deterministic experiment candidates, and frozen Modeling Dataset rows. Deletion is rejected with `409` when any count is nonzero, and the server repeats this check inside the deletion transaction. A successful deletion removes an attached `literature_evidence_spans` row but keeps the Program PDF and extracted pages, then appends an `evidence-deleted` Audit event recording researcher confirmation. Public sandbox Evidence and Evidence in archived Projects cannot be deleted.

## Research Landscape And Opportunity Backlog

- `GET /api/programs/:programId/landscape`: return Program claims, their Evidence relationships, Opportunities, status history, promotion targets, available private Evidence, and summary metrics.
- `POST /api/programs/:programId/landscape/claims`: append one Evidence-grounded Landscape claim.
- `PATCH /api/programs/:programId/landscape/claims/:claimId`: append a new Claim version while keeping its Evidence relationships unchanged.
- `POST /api/programs/:programId/landscape/claims/:claimId/retire`: retire a referenced Claim without removing provenance.
- `DELETE /api/programs/:programId/landscape/claims/:claimId`: permanently delete only a Claim with no Opportunity or Program knowledge-return dependency.
- `POST /api/programs/:programId/opportunities`: create a draft Opportunity from an active `gap` claim and inherit its Evidence links by reference.
- `PATCH /api/programs/:programId/opportunities/:opportunityId`: append corrected Opportunity content. Editing an `under-review` item returns it to `draft`.
- `DELETE /api/programs/:programId/opportunities/:opportunityId`: permanently delete only a dependency-free Draft Opportunity.
- `POST /api/programs/:programId/opportunities/:opportunityId/status`: move an Opportunity through a permitted researcher-review transition.
- `POST /api/programs/:programId/opportunities/:opportunityId/promote`: create a Project from a prioritized Opportunity and preserve an immutable origin snapshot.

Landscape claim types are `theme`, `known-result`, `competing-approach`, `conflict`, `gap`, and `constraint`. A claim requires `title`, `statement`, and at least one `evidenceLinks` entry containing `evidenceId`, `relationship` (`supporting` or `opposing`), and `rationale`. Evidence must come from a private Project in the same Program; public simulation Evidence cannot ground a private Program Landscape.

Opportunity creation requires `sourceClaimId`, `title`, `researchQuestion`, and `rationale`. Permitted state transitions are `draft -> under-review|closed`, `under-review -> prioritized|closed`, and `prioritized -> closed`; promotion is a separate confirmed operation that moves `prioritized -> promoted-to-project`. Promotion requires the normal Project boundary fields plus `confirmationTitle` matching the exact Opportunity title. The created Project, Opportunity, source gap, Evidence references, and Project boundary are recorded atomically.

Claim and Opportunity revision payloads require `changeReason`. Their current views expose only the latest version, while PostgreSQL retains append-only version rows and Research Replay includes field-level Program changes. An Opportunity stores the source Claim title and statement as a creation-time snapshot, so later Claim clarification cannot rewrite its historical origin.

An archived Program rejects Landscape and Opportunity mutations. A Project cannot be permanently deleted while its Evidence grounds a Landscape claim or while its immutable Opportunity origin is retained.

## Project Connections And Knowledge Return

- `GET /api/projects/:projectId/connections`: return relationships, inherited references, eligible same-Program Projects and source records, unreturned result Evidence, Program targets, and summary metrics.
- `POST /api/projects/:projectId/connections`: create one parent, child, follow-up, or parallel relationship and optionally inherit selected records by reference.
- `POST /api/projects/:projectId/connections/:relationId/end`: end an active relationship with a required reason while retaining its history and inherited references.
- `POST /api/projects/:projectId/knowledge-returns`: return one observed non-literature Evidence record to the Program after researcher confirmation.

Connection creation requires `relatedProjectId`, `relationshipType`, and an optional `inheritedRecords` array containing `recordType` (`evidence`, `hypothesis`, or `reaction`) and `recordId`. When any record is selected, `inheritanceRationale` is required. The current Project is always the inheritance target; selected records must belong to the related Project. Hypotheses are pinned to their current immutable version at connection time.

Knowledge return requires `evidenceId`, `title`, `summary`, `targetType`, `action`, and `researcherConfirmed: true`. A Program return uses `targetType: program` with `action: none`. A Landscape target may use `none` or `retire-claim`; an Opportunity target may use `none` or `close-opportunity`. One Evidence record can be returned only once. Public sandbox data, archived Projects, archived Programs, and cross-Program relationships are rejected.

Relationships can transition only from active to ended. Ended relationships, inherited references, and knowledge returns are retained as provenance. Permanent Project deletion is blocked while active relationships, inherited references, or approved knowledge returns depend on it.

## Hypotheses

- `POST /api/projects/:projectId/hypotheses`: create a hypothesis and immutable version 1.
- `PATCH /api/projects/:projectId/hypotheses/:hypothesisId`: revise the current snapshot and append a new immutable version.
- `POST /api/projects/:projectId/hypotheses/:hypothesisId/evidence`: append one supporting or opposing evidence relationship.
- `GET /api/projects/:projectId/hypotheses/:hypothesisId/history`: read version and evidence-link history.

Creating and revising require `title`, `statement`, `status`, `confidence`, and `changeReason`. Status is one of `active`, `leading`, `weakened`, or `retired`. Evidence links require `evidenceId`, `relationship`, and `rationale`. The public simulation sandbox and archived projects reject hypothesis mutations.

## Reaction Dataset

- `POST /api/projects/:projectId/reactions`: append a structured reaction and its components, then derive an RDKit encoding in the same PostgreSQL transaction.
- `PATCH /api/projects/:projectId/reactions/:reactionId`: save corrected Reaction input as the next immutable revision and append a field-level change summary to Research Replay.
- `POST /api/projects/:projectId/reactions/encode`: append deterministic encodings for existing unvalidated Reaction records without changing their source SMILES.
- `GET /api/projects/:projectId/reactions/export.csv`: download one flattened row per reaction as UTF-8 CSV, including raw structures, canonical structures, descriptors, Morgan fingerprints, source Evidence, and encoding provenance.

A reaction requires `title`, `outcome`, `sourceEvidenceId`, `observedAt`, `availableToSystemAt`, and a `components` array. The Evidence record must belong to the same project. Every reaction requires at least one `reactant` and one `product`, and those roles require SMILES. Optional numeric fields are `temperatureC`, `durationHours`, `yieldPercent`, and `selectivityPercent`.

Component roles are `reactant`, `product`, `reagent`, `catalyst`, `ligand`, `base`, `additive`, and `solvent`. Source SMILES remain append-only. Encoded components expose `structureStatus` as `validated`, `invalid`, `unvalidated`, or `not_provided`, plus canonical SMILES, selected descriptors, Morgan fingerprint metadata, and an explicit error when parsing fails. Reaction records expose `encodingStatus`, `canonicalReactionSmiles`, `encodingToolkitVersion`, `encodingProfile`, and `encodedAt`.

The edit endpoint accepts the same body as creation. It rejects stale or unchanged submissions, re-runs RDKit encoding, and returns only the latest revision in project state and CSV export. The superseded source remains internal provenance; the user-facing change record appears in Research Replay with before/after values. The public simulation sandbox and archived Projects reject edits.

The encoding profile uses local RDKit, Morgan radius 2, and 2048 bits. It preserves charge, isotope, stereochemistry, and fragments; it does not silently remove salts, neutralize charges, normalize tautomers, infer missing structures, atom-map reactions, or run a predictive model. Invalid inputs never receive a canonical reaction representation. The public simulation sandbox and archived projects reject encoding mutations.

## Modeling Dataset

- `POST /api/projects/:projectId/modeling-datasets/preview`: deterministically preview included and excluded Reaction revisions for one target and information cutoff without writing state.
- `GET /api/projects/:projectId/modeling-datasets`: list immutable snapshots for the Project without their row payloads.
- `POST /api/projects/:projectId/modeling-datasets`: freeze a researcher-confirmed immutable snapshot and append a Research Replay event.
- `GET /api/projects/:projectId/modeling-datasets/:snapshotId`: inspect the exact stored rows, features, targets, split assignments, and provenance.
- `GET /api/projects/:projectId/modeling-datasets/:snapshotId/export.csv`: export included and excluded rows from the frozen snapshot as UTF-8 CSV.
- `GET /api/projects/:projectId/modeling-datasets/:snapshotId/baseline-readiness`: evaluate the immutable snapshot against every Baseline ML training gate without writing state.
- `GET /api/projects/:projectId/baseline-model-runs`: list immutable Baseline ML runs for the Project without their full artifact and predictions.
- `POST /api/projects/:projectId/baseline-model-runs`: train and persist one researcher-confirmed baseline against an eligible frozen snapshot.
- `GET /api/projects/:projectId/baseline-model-runs/:runId`: inspect the exact readiness evidence, parameters, metrics, uncertainty, diagnostics, artifact, and row-level predictions.

Preview requires `target` (`yield-percent` or `outcome`), `informationCutoff`, `splitStrategy: temporal-grouped`, and `testFraction` from 0.1 to 0.5. Creation additionally requires `name` and `confirmed: true`. The cutoff cannot be in the future.

Eligibility is evaluated only from Project-owned Reaction revisions, source Evidence, and structure encodings available at the cutoff. Invalid chemistry, missing targets, future records, and superseded revisions remain in the preview and frozen snapshot with stable exclusion codes. Excluded rows do not retain feature or target payloads. Included rows carry canonical reaction SMILES, conditions, component encodings, descriptors, fingerprints, and source provenance; outcome fields never enter features.

The temporal grouped split orders chemistry groups by system availability and keeps one canonical reaction identity in one partition. A snapshot with only one eligible group is retained as `insufficient-split` with training rows and no test rows. Snapshot and row updates or deletes are blocked by PostgreSQL append-only triggers. The public sandbox and archived Projects may be inspected but cannot freeze snapshots.

Baseline run creation requires `name`, `snapshotId`, the target-compatible `algorithm` (`ridge-regression` for yield or `multinomial-logistic-regression` for outcome), `regularization` from 0.0001 to 100, an integer `randomSeed`, and `confirmed: true`. Training returns `409` when readiness fails. V1 requires an immutable ready split, at least 8 training rows and 3 held-out rows, finite consistent features, target variation, and classification class coverage where applicable.

Yield runs report train and held-out MAE, RMSE, and R-squared with a training-mean comparator. Outcome runs report accuracy, macro F1, log loss, per-class metrics, and a confusion matrix with a training-majority comparator. Both record deterministic 95% bootstrap intervals, diagnostics, feature names, fitted artifact, and exact row predictions. Completed runs are append-only and emit a `baseline-model-run-completed` Research Replay event. They do not rank candidates or authorize experiments.

## Program Shared Literature

- `GET /api/projects/:projectId/literature`: list every PDF in the Project's Program, including `linkedToProject`, Project/global Evidence counts, and linked-Project count.
- `POST /api/projects/:projectId/literature?title=...&doi=...&filename=...`: upload one PDF as the raw `application/pdf` request body. A matching Program SHA-256 reuses the stored document and links it to the Project.
- `GET /api/projects/:projectId/literature/:documentId`: read document metadata and processing state.
- `GET /api/projects/:projectId/literature/:documentId/file`: return the preserved original as `application/pdf`.
- `GET /api/projects/:projectId/literature/:documentId/pages/:pageNumber`: read extracted text and text-item coordinates for one page.
- `GET /api/projects/:projectId/literature/:documentId/search?q=...`: run page-scoped PostgreSQL lexical search.
- `POST /api/projects/:projectId/literature/:documentId/evidence`: append a researcher-confirmed source passage to the Evidence Ledger.
- `POST /api/projects/:projectId/literature/:documentId/link`: link an active Program document to the current Project.
- `DELETE /api/projects/:projectId/literature/:documentId/link`: remove the current Project link. The operation is blocked while that Project has Evidence from the source.
- `POST /api/projects/:projectId/literature/:documentId/archive`: make a Program document read-only while retaining its file, extracted pages, search access, Project links, and Evidence links.
- `POST /api/projects/:projectId/literature/:documentId/restore`: return an archived Program document to active use.
- `POST /api/projects/:projectId/literature/:documentId/reprocess`: retry a `processing` (older than one minute) or `failed` PDF when it has no Evidence and no extracted pages. The original file is preserved; successful extraction moves the document to `ready` and restores page search.
- `DELETE /api/projects/:projectId/literature/:documentId`: permanently delete an unused Program document. The JSON body must contain the exact document title as `confirmationTitle`.

Uploads must use a `.pdf` filename, contain a PDF header, and be no larger than 25 MB. SHA-256 detects duplicate files within one Program. The original file is stored under ignored local runtime storage; PostgreSQL stores its Program identity, parser version, state, page text, Project links, and provenance. Parse state is `processing`, `ready`, `ocr-required`, or `failed`. A long-running `processing` record is not searchable; the reprocess endpoint resets only stale/failed records and records the retry in Audit. PDF text and extracted text items remove PostgreSQL-invalid NUL padding while preserving the remaining source wording.

Search accepts 2 to 200 characters and matches extracted words or phrases. It is not semantic search or question answering. The API reports `fileAvailable` for each document. If the original PDF is missing, extracted page search remains available for recovery, but the source-file endpoint returns `410`, and new Literature Evidence is rejected until the PDF is restored. Evidence creation requires `pageNumber`, an exact `quote` from that extracted page, `title`, `summary`, `evidenceBasis`, `confidence`, `observedAt`, and `availableToSystemAt`. Literature-derived basis is limited to `reported` or `inferred`; `observed` is not valid for a quoted paper passage.

The Retrieval Worker searches across all `ready` Program PDFs visible to the Run's Project. It never searches another Program, bypasses Project links, or sends the query to an external provider. A retrieval query is 2–200 characters and `maxResults` is bounded to 20; Source Span expansion is further bounded by the Run's Tool budget. The Harness then applies the deterministic Chemistry Extractor baseline to the selected spans, preserving explicit condition fields, labelled SMILES/encoding results, unknown fields and the exact source quote. Citation Verification binds every non-unknown field to a page-level quote. After the Finding is researcher-approved, `evidence-draft` creates a separate reviewable artifact with citations and limitations; a second researcher approval is required before any future formal Evidence write. External literature access remains a future allowlisted Tool/Provider integration.

Formal promotion payloads must include the exact current Artifact IDs and versions for the approved Evidence, Hypothesis and Structured Drafts, plus researcher-entered Evidence title, summary, confidence, observed/available timestamps, `reason`, and `researcherConfirmed: true`. Promotion validates all three approval states again inside one transaction and records an append-only Promotion Ledger row.

All Projects in the same Program can read, open, and search the Program library. Evidence creation additionally requires an explicit Project link and an active Project, Program, and document. Each Project creates its own Evidence record even when the source PDF and page are shared. A document with any Project link or Literature Evidence span cannot be permanently deleted. Successful deletion removes the original local PDF and derived page records and appends a deletion audit event. Project deletion removes only that Project's links and records; it does not remove the Program-owned PDF. The public simulation sandbox and archived Projects reject mutations. Scanned PDFs are preserved as `ocr-required`; OCR is not implemented in V1.

At startup and on demand, storage reconciliation compares the managed PDF layout with database references. It reports and preserves unreferenced managed PDFs, removes a shard directory only when it is already empty, and reports failure if PostgreSQL is unavailable or any referenced PDF is missing. Original PDF deletion occurs only through the confirmed deletion endpoint for that specific unreferenced document.

## Existing Research Loop

- `POST /api/candidates/generate?projectId=...`
- `POST /api/candidates/:candidateId/approve?projectId=...`
- `POST /api/candidates/:candidateId/reject?projectId=...`
- `POST /api/experiments/:experimentId/result?projectId=...`
- `POST /api/reset?projectId=PRJ-PUBLIC-001`

The current candidate generator is deterministic and requires at least two non-retired competing hypotheses. Result submission requires a unique `submissionKey`, `hypothesisOutcome` (`supported`, `contradicted`, or `inconclusive`), a summary, Evidence confidence, `researcherConfirmed: true`, and a nested Reaction payload containing title, reaction outcome, observed and system-availability times, optional conditions and targets, plus at least one structural reactant and product. One transaction creates the Evidence, RDKit-encoded Reaction, immutable result receipt, hypothesis update, and Research Replay event. Repeating the same submission key is idempotent; attempting a different result for a completed experiment returns `409`. No dataset snapshot or model run is created automatically.
