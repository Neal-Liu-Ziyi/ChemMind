# Auto R API — V3 Product

V3 retains the existing `/api/` and `/v2/` route prefixes and historical protocol versions. Product naming does not rename the governed Run APIs. See [V3 chat workspace](chat-workspace.md) for the everyday research workflow.

Responses are JSON except for Reaction and Modeling Dataset CSV exports and original PDF responses. Project-scoped candidate and experiment actions accept a `projectId` query parameter.

## System And Local Storage

- `GET /api/system/status`: report API, deterministic engine, local RDKit chemistry toolkit, Model Provider configuration, ModelAdapter feature flag/status, Agent Harness, and storage status. Provider status may expose its base URL, model, protocol and credential source type (`macos-keychain` or `environment`), but never the key value, Keychain identifiers or filesystem paths. Storage locations expose the Docker volume name and local PDF/log paths, never the database password or connection URL.
- `POST /api/system/storage/open`: open the allowlisted literature PDF folder in Finder. The JSON body must be `{ "target": "literature" }`.
- `POST /api/system/storage/check`: inspect literature storage and return counts for referenced, missing, unreferenced, and unmanaged files plus safely removed empty shard directories. It never automatically deletes an original PDF.

The folder endpoint is local-macOS functionality. It does not accept arbitrary filesystem paths and does not move application data.

## Projects

V3's Delete buttons use the recoverable recycle-bin endpoints below. They do not
call the legacy permanent DELETE operations documented later in this section.
No prior archive or typed-name confirmation is required for moving to the recycle bin.

- `GET /api/recycle-bin`: return deleted Programs and Projects with restoration context.
- `POST /api/projects/:projectId/trash`: `{ "confirmed": true }` moves an active or archived Project to the recycle bin and stops pending/running chat and recovery Jobs.
- `POST /api/programs/:programId/trash`: the same confirmation moves a custom Program and its non-deleted Projects atomically; default protected records are excluded.
- `POST /api/projects/:projectId/trash/restore`: restore a Project, preserving existing files, history and references. Its Program must not be in the recycle bin.
- `POST /api/programs/:programId/trash/restore`: restore the Program and only Projects included in its deletion batch; previously independently deleted children remain deleted.

Normal Program/Project lists omit recycle-bin items. Retained source references stay
valid; recycle-bin deletion does not erase original files or immutable model records.

- `GET /api/projects`: list non-deleted active and archived projects with research-record counts.
- `GET /api/programs`: list Chemistry-first research programs with Project, literature, Evidence, Landscape, and Opportunity totals.
- `POST /api/programs`: create a private research program with a name and optional description. V1 validates the domain as `chemistry`.
- `POST /api/programs/:programId/archive`: archive a custom Program after all of its active Projects have been archived. Existing Projects and records are unchanged.
- `POST /api/programs/:programId/restore`: restore an archived custom Program to active use.
- `DELETE /api/programs/:programId`: permanently delete an empty archived Program. The JSON body must contain the exact Program name as `confirmationName`.
- `POST /api/projects`: create a private project with required `name` and optional `programId`. Objective, constraints, success criteria, budget notes, safety boundaries and stop conditions may be supplied but are not required for V3 chat; missing research details are not invented.
- `GET /api/state?projectId=...`: load the complete workbench state for one project.
- `POST /api/projects/:projectId/archive`: make a private project read-only and remove it from the active project selector.
- `POST /api/projects/:projectId/restore`: return an archived private project to active work.
- `DELETE /api/projects/:projectId`: permanently delete an archived private project and its local records. The JSON body must contain the exact project name as `confirmationName`.

The default `Chemistry Research` Program is protected. A Program with active Projects cannot be archived, and a Program with any Project, Program-owned literature document, Landscape claim, or Opportunity cannot be permanently deleted. A Project inside an archived Program cannot be restored until its Program is restored.

New installations and new accounts start with an empty project list. The default Chemistry Research program is a container, not a project. Legacy simulation sandboxes are preserved and cannot be archived or deleted. A private project must be archived before permanent deletion, and archived projects reject evidence and research-loop mutations.

Projects belong to one research Program. Program documents are visible across its Projects, but Evidence is never copied: each Project must link the source and create its own confirmed Evidence record.

## V3 Chat, Files And Shared Memory

All endpoints bind the selected Project. Chat requests require authentication and an active research Project for writes; they do not require a Research Brief or formal Run.

| Endpoint | Behavior |
| --- | --- |
| `GET /api/projects/:projectId/chat` | Read selected `sessionId` or the current default conversation, project files and session notes. Optional `jobId` includes one older source message beyond the recent 200 jobs, restricted to the same project/session. |
| `POST /api/projects/:projectId/chat` | Queue `message`, `attachmentIds`, optional `sessionId`, `language`, `onlineAllowed`, and required idempotent `requestKey`. Returns a durable Chat Job. |
| `GET/POST /api/projects/:projectId/chat/sessions` | List/create project-local conversations. |
| `GET /api/projects/:projectId/activities?before=...` | Paginated real Project task summaries and aggregate state counts; includes existing chat tasks without creating synthetic Runs. |
| `GET /api/projects/:projectId/activities/:jobId` | Recorded task phases, model-request metadata, timing, stop reason and source links. Old missing event history is explicitly marked. |
| `GET /api/projects/:projectId/chat/literature-report?jobId=...` | Selected-answer literature usage, paper-grouped citations, and recorded acquisition/skip/failure reasons; no cross-Project Job access. |
| `GET/POST /api/projects/:projectId/chat/brief` | Shared guided setup outline and derived stages. Mutations take `action=guide|skip|defer-stage|edit`, `expectedVersion`, optional stageId for deferral, and field/value/basis for edits. |
| `GET /api/projects/:projectId/chat/brief/history` | Project outline revisions and source-bound fields. |
| `POST /api/projects/:projectId/chat/files?filename=...` | Upload supported binary file content; originals and project references are retained. |
| `GET /api/projects/:projectId/chat/files/:fileId/content` or `/preview` | Read an authenticated project file or preview. |
| `POST /api/projects/:projectId/chat/files/:fileId/archive` | Hide a file from new selection, preserving existing references. |
| `POST /api/projects/:projectId/chat/jobs/:jobId/cancel` or `/retry` | Cancel or retry a task through its durable state and lease checks. |
| `GET /api/projects/:projectId/chat/memory` | Return latest typed project notes and eligible same-Program experience summaries. |
| `GET /api/projects/:projectId/chat/memory/:memoryId` | Read all versions of a project memory item. |
| `POST /api/projects/:projectId/chat/memory/:memoryId` | `action=confirm`, `edit` or `retract`, with required `expectedVersion`. Edits accept content, category, evidenceType, status and reason; `status=resolved` marks a resolved question. |

Model memory proposals are included in the answer workflow and published only in the final lease-checked transaction; there is no unscoped model-write endpoint. A correction creates a new version. Program chat experiences are derived from eligible exact note versions, not automatically activated governed Playbook entries. The detailed schemas and limits are in [V3 chat workspace](chat-workspace.md).

Paper analysis results may include `paperScope` (`paper-document-scope-v1`):
`mode`, `documentIds`, `excludeDocumentIds`, the exact `scopeQuote`, and selected
document titles. Its project/message/file bindings and canonical `scopeHash`
are persisted in the private execution checkpoint. Previous-paper ordinals use
answer citation order, not library order. Mixed paper/data requests preserve
data inputs while applying the same paper scope before retrieval ranking.
An empty scope never falls back to all papers; unresolved references return
`scopeClarification=true` without paper retrieval. A retry keeps the original
IDs and rejects changed/unavailable papers with `PAPER_SOURCE_CHANGED` before
further model work or publication. The final save rechecks the checkpoint scope
under project/document/link locks before writing the answer or memory updates.
An explicit `retained-records` close preserves labelled historical evidence and
the original scope, without claiming current-source validation.
Scope selection is not full-document reading
or scientific validation. There is no separate endpoint to bypass these bounds.

## V2 Research Brief (Retained Governed Kernel)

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
- `GET /api/agent/model-providers`: list immutable OpenAI-compatible, Anthropic Messages, local Molecular Transformer and deterministic RDKit Profile metadata plus current-deployment flags. A configured endpoint is not eligibility: v1 is disabled/unavailable, v2 is enabled-unverified and v3 is evaluated (`limited` for general Providers, `passed` for Chemistry Model). Credentials and raw endpoint keys are never returned.
- `GET /api/agent/model-provider-evaluations`: list hash-only fixed Adapter Probe receipts. No Probe Context/output or credential is stored.
- `POST /api/agent/model-providers/:profileId/versions/:version/evaluate-adapter`: researcher-confirmed fixed non-research structured-output Probe for an available unverified OpenAI-compatible or Anthropic Profile. The service obtains Circuit/credential/egress through the real Adapter, requires exact `{probeId,status}` Schema output, stores only request/response/usage/evaluation hashes and publishes the immutable v3 `limited` Profile on success. It never evaluates scientific quality or enables a flag.
- `GET /api/agent/chemistry-model`: report safe local Molecular Transformer configuration, immutable Profile versions and Prediction/Case/Run/Set counts. Base URL must be credential-free literal `127.0.0.1`; the feature flag remains default-off.
- `GET /api/agent-runs/:runId/chemistry-model`: list the Run's draft-only Predictions and related held-out Evaluation ledger.
- `POST /api/agent-runs/:runId/chemistry-model/evaluation-cases`: create a researcher-confirmed calibration/held-out Case for an enabled-unverified exact Profile. Reactant, reagent and expected-product SMILES are canonicalized by RDKit; invalid or duplicate structures fail closed.
- `POST /api/agent-runs/:runId/chemistry-model/evaluation-cases/:caseId/run`: call the exact local forward-prediction Adapter, RDKit-validate every product and append Prediction plus Evaluation Run. The result has no formal-record authority.
- `POST /api/agent/chemistry-model/evaluation-sets`: aggregate at least two distinct-input held-out Runs. Only threshold-passing, zero-invalid Sets publish the v3 `passed` Profile; Set creation never changes the feature flag.
- `POST /api/agent-runs/:runId/chemistry-model/predictions`: create an ordinary draft prediction only through the current v3 passing Profile. Inputs and outputs are RDKit-validated, and no Evidence, Reaction, Experiment or Hypothesis is written.
- `GET /api/agent-runs/:runId/advance`: list append-only one-step Workflow Advance Events.
- `POST /api/agent-runs/:runId/advance`: researcher-confirmed execution of at most one Harness-owned safe action selected by `mode-aware-workflow-advance-v1`: plan, deterministic local literature retrieval, Evidence Draft or Research Draft. Approval, experiment-design, experiment execution and formal-result boundaries return an explicit researcher action and are never bypassed. Replays use the original Event and do not execute twice.
- `GET /api/research-mode-evaluations`: list canonical three-mode process Cases/Runs/Sets.
- `POST /api/research-mode-evaluations/cases`: create one canonical `plan-boundary` or `experiment-boundary` calibration/held-out Case for optimization, discovery or mechanism. The server builds the snapshot from the versioned Protocol; arbitrary client snapshots are not accepted.
- `POST /api/research-mode-evaluations/cases/:caseId/run`: replay the production Workflow decision function with Model/Tool/Worker/Chemistry Model calls fixed to zero.
- `POST /api/research-mode-evaluations/sets`: require two distinct passing held-out Cases per each of the three modes and zero external calls.
- `GET /api/agent/context-contracts`: return non-secret Context Contract Registry/Evaluator versions, four compact Role Contract descriptors and v2 Manifest/Evaluation pass/fail/execution-kind counts. It never returns Context bodies, prompts, Memory, Source content, cache keys or idempotency keys.
- `GET /api/projects/:projectId/agent-runs`: list durable Runs for one Project.
- `POST /api/projects/:projectId/agent-runs`: create an idempotent Run bound to an exact approved Research Brief version and compatible Workflow Protocol.
- `GET /api/agent-runs/:runId`: return the Run, Steps, Requirements, Artifacts, Approval Requests, Session Events, Workflow transitions, Candidate Version/Finding/Action/Event records, Tool Invocations, Context Manifests, Verification Reports, model-call metadata, Provider primary/fallback Attempt Events, Failure Attributions, Recovery Attempts, public Episode Export receipts and non-secret Tool/Skill Request/Decision/Authorization/Load/Lifecycle audit records. Level 1 candidates and Level 2 Load records expose summaries, policy reasons, Registry version/hash and token cost only; Skill instructions and Tool Schemas are not returned in audit arrays, and credential references or Tokens are never returned. Tool Invocation records include Tool Request/Authorization/Load IDs for provenance; Skills never create invocations. Episode Export storage refs and idempotency keys are not returned.
- Run detail includes `autopilotDecisions`, the append-only sequence of exact Policy-bound automatic, researcher-required and denied decisions. Each record exposes action/target, risk class, side-effect class, bounded reason codes and hashes, never credentials, hidden reasoning, raw Context or policy-expanding authority.
- Run detail includes append-only Context Contract Evaluations plus Model/Worker `contextEvaluationId` lineage. Context v2 records expose hashes, layer names, versions, execution kind, token counts and status; Context bodies remain subject to the existing Run audit boundary.
- `GET /api/agent-runs/:runId/environment-observations`: list the Run's append-only, independently verified read-only Environment Observations in sequence order. Records expose allowlisted runtime/isolation/Worker/Circuit/resource summaries and hashes, never environment variables, commands, paths, credentials, Tokens, secrets or raw outputs.
- `POST /api/agent-runs/:runId/environment-observations`: researcher-confirmed observation of a current non-terminal Run. The server constructs the evidence, binds it to the exact Run/Project/Program/state version, verifies zero filesystem/network/database-write/process-control/scientific-record authority and appends it using the supplied reason/idempotency key. Client-supplied observation content or authority is not accepted.
- `GET /api/agent/python-worker`: return the non-secret Node/Python Worker boundary status, protocol version, declared operations, ProcessSandbox availability/verification, transport/Ledger connection and authority flags. It reports `ready: false` unless execution is enabled, Python and OS isolation are available, and target-host isolation verification is explicitly recorded; the endpoint never starts a Worker.
- `GET /api/agent/embedding-runtime`: return non-secret Embedding foundation status: immutable Profile/Evaluation/Set metadata, vector/invalidation counts, Ollama configuration, both feature flags, `manifestReadiness` and the authoritative PostgreSQL-array capability. The endpoint never installs extensions, changes storage, returns vectors/Profile bodies/idempotency keys/Memory content/credentials, or probes Ollama. Optional derivative pgvector state is reported separately.
- `GET /api/agent/vector-index`: return the non-secret optional derivative-index status and append-only Profile/Build/Parity/Deployment metadata. It exposes only a loopback endpoint hash, versions, counts, gates and content hashes; never the database URL/password, vectors, raw queries, Memory content or idempotency keys. A GET never creates an extension or table.
- `POST /api/agent/vector-index/profiles`: researcher-confirmed preparation of the isolated exact pgvector store for one deployment-ready Embedding Profile and stable dimension. This is the only path that may create the `vector` extension and derivative tables, and only when `AUTO_R_ENABLE_PGVECTOR_INDEX=true` with a literal `127.0.0.1` database URL.
- `POST /api/agent/vector-index/profiles/:profileId/builds`: rebuild the disposable derivative snapshot from immutable authority Embeddings. Invalidated records are excluded; the independent Build Verifier requires identical Embedding/Memory/input/source/vector hashes and exact counts before recording a passing append-only Build.
- `POST /api/agent/vector-index/builds/:buildId/parity-runs`: run bounded deterministic stored-vector queries through both the authoritative array baseline and exact pgvector. Memory and Embedding IDs, rank, Source refs, score tolerance and zero unauthorized/invalidated leakage must all pass.
- `POST /api/agent/vector-index/profiles/:profileId/decisions`: append an exact-hash researcher `activate`, `deactivate` or `reject` decision bound to one Profile, passing Build and passing Parity Run. Activation never changes the default database or feature flag. Runtime uses pgvector only while every binding remains current and otherwise returns the array-exact result.
- `POST /api/agent/embedding-profiles/register`: researcher-confirmed registration of the exact configured local Ollama model as an evaluation-only Profile. The request must match the server model and dimensions and include a reason/idempotency key. The service permits only a credential-free literal `127.0.0.1` origin and the exact `/api/tags` and `/api/embed` endpoints, records the full manifest digest, and sends one fixed non-research probe with `truncate:false`. It returns safe verification metadata and hashes, never the probe vector, and does not run Evaluation or Approval.
- `POST /api/agent-runs/:runId/embedding-evaluations`: researcher-confirmed Run-scoped dense Evaluation. Requires a researcher-approved planned Run, evaluation Profile/version, explicit local embedding enablement, retrieval Agent/Role, query text, authorized candidate Memory IDs, expected relevant IDs, bounded result/score settings and reason/idempotency. The Harness rechecks the installed Ollama digest, Run/Project/Program/Agent/Role/cutoff and Memory authorization, batches the query plus canonical Memory inputs, stores evaluation-only vectors and hashes, and compares lexical versus dense ranking. It stores no raw query or Memory content in case definitions, does not modify the Profile, invoke Profile Approval or enable Dense Manifest selection, and rejects idempotency replay from another binding.
- `POST /api/agent-runs/:runId/embedding-evaluation-cases`: create a researcher-confirmed reusable source-grounded `calibration` or `held-out` Case for an evaluation Profile. The Harness requires a planned approved Run, exact Profile version, authorized candidate Memory IDs, expected subset, source references and reason, and stores query/candidate/input hashes with the immutable Case.
- `POST /api/agent-runs/:runId/embedding-evaluation-cases/:caseId/run`: execute one active Case through the same local-only Ollama and lexical-vs-dense Evaluation boundary. It returns the append-only Evaluation and never approves the Profile or changes Dense Manifest enablement.
- `POST /api/agent-runs/:runId/embedding-evaluation-sets`: execute a researcher-confirmed set of active Cases and store held-out count, Dense Recall@K/MRR, dense-vs-lexical delta, zero-leak gate and threshold policy. A Set does not approve a Profile automatically.
- `POST /api/agent-runs/:runId/graph-nodes`: append a researcher-confirmed source-grounded Chemistry Graph node (`document`, `source-span`, `molecule`, `reaction`, `condition`, `hypothesis`, `evidence`, `experiment`, `mechanism` or `memory`) inside the current Run/Project/Program scope. Properties, provenance references, trust level and idempotency are required; the node is immutable.
- `POST /api/agent-runs/:runId/graph-edges`: append a researcher-confirmed source-grounded edge between two visible Graph nodes. Relationship types include `uses`, `produces`, `has-condition`, `supports`, `contradicts`, `derived-from`, `tested-by` and `supersedes`; cross-Project/Program endpoints are rejected.
- `POST /api/agent-runs/:runId/graph-query`: execute a researcher-confirmed deterministic Graph query from start node IDs or label/property text. The Harness applies Program/Project/cutoff/status filters, bounded bidirectional BFS, relationship filters and max hops/nodes, then appends a query audit with returned IDs and snapshot hash. It does not call a model or replace Source Span verification.
- `POST /api/agent-runs/:runId/graph-projection`: project current eligible scientific records using `scientific-record-v3`. Evidence, Hypothesis, Reaction, Experiment Result and molecule components retain source-record hashes, cutoff eligibility and interpretation boundaries. Memory is not automatically projected into this scientific-record view. Evidence-to-hypothesis direction, product roles and reviewed supporting/opposing/context effects are preserved; invalid or unreconciled measurements cannot become automatic support. Replaying the projection creates no duplicates and does not call a model. Scientific records are rechecked before completion. Planned targets expose context-only participant edges and cannot imply an observed product or hypothesis effect. Their outcome remains unknown and yield is not asserted; separately sourced actual Results remain eligible.

Fresh Graph queries choose the latest visible node versions, then traverse the
entire scoped neighborhood from text-matched roots. A neighbor need not repeat
the search words. Projected nodes are checked against current scientific records;
legacy v1 projections and stale current-record hashes are excluded, including
from Program Graph summaries. Exact query parameters bind replay; stale projected
snapshots reject current replay. Explicit snapshot reads retain history and expose
`historical`/`legacyProjection` markers. Existing stored nodes are not deleted.
Projected availability follows the original record time; projection time does
not backdate new evidence to a Run cutoff. Unchanged nodes can be reused across
eligible Runs without creating duplicate content.

General chat may additionally expose `projectRecordGraph`, a bounded selection
trace over current formal record relationships used to prioritize related Result
citations. Explicit sample/result requests keep precedence. This is distinct from
a verified literature reaction graph and does not change molecular structures or
formal scientific records.

General chat recognizes an explicit single `SMILES:` or `SMARTS:` structure query.
Results expose `structureSearch` diagnostics, `structureMatches` and citation kind
`project-structure`. SMILES ranking reports `score`, `exactCanonicalMatch` and
`matchType: morgan-tanimoto`; SMARTS uses `smarts-substructure`. Only current,
compatible encoded formal reaction components enter the bounded search. The
citation endpoint can inspect all retained structure matches and returns
`structureRecord` with the saved canonical structure/role/evidence and currentness.
`citationSummary.structureReferences` is separate from papers and pages.

Knowledge cards additionally return `structureCandidates` with literal SMILES
entries, RDKit profile, source quotes/pages, invalid entries and unrecognized
chemical image regions. Structure search interleaves formal candidates with these
literal entries. Paper matches retain `kind: full-text` and
`structureOrigin: literal-literature-smiles`, plus current source-set and profile
bindings; they are ordinary paper citations, not formal reaction records.
Diagnostics report literal candidates, unparsed documents and chemical images
awaiting recognition. Unrecognized images never supply guessed SMILES.

Prepared local models enable automatic image-candidate transcription. Knowledge
card `structureCandidates.imageRegions[].recognition` contains task state and
unreviewed raw E-SMILES, normalized boxes, detector scores, RDKit parsing status
and candidate SVG. `imageRecognition.available` reports prepared assets, not
semantic accuracy. `unreviewedImageCandidates` counts predictions excluded from
confirmed structure matches. `POST /api/projects/:projectId/literature/:documentId/molecular-images`
accepts `action: cancel | retry`; it never writes formal scientific records.

The consistency-v2 profile includes `alternateRaw`, `alternateCanonicalSmiles`
and `consistency: agrees | disagrees | unresolved` from a rotated-crop prediction.
A parseable primary prediction with a disagreeing or unresolved alternate has
`status: orientation-unstable`. Automatic image leads exclude these candidates;
an explicit researcher correction remains an unverified lead. Both predictions
agreeing is not image-identity verification.

`POST /api/projects/:projectId/literature/:documentId/molecular-candidate-review`
accepts `imageTaskId`, `candidateIndex`, `sourceHash`, `expectedVersion`,
`requestId`, `reason` and `action: correct | exclude | restore`; `correct` also
requires concrete parseable `smiles`. Feedback appends a version and preserves
the model original. It never certifies image identity or creates formal evidence.

Explicit structure queries return `imageStructureLeads` separately from
`citations`/`structureMatches`; diagnostics include tentative candidate coverage.
These leads have no citation authority. Feedback/source changes reject stale
publication and reset cached query context while preserving spent model usage.
`sourceContext` on chemical image regions and image leads includes its version,
caption-derived `kind`, resolved original caption/body references, `experiments`,
omitted-reference count and hash. Body references retain block offsets, mention
offsets, pages and bounded source quotes. Experiment links require an exact
source-mapped figure reference inside an active entry's evidence; review versions
and corrected origin are retained. Context hashes participate in lead bindings.
This is whole-figure source association, not per-molecule identity/role validation
or an additional citation/evidence authority.
Reaction replacement, source supersession and changed encodings reject stale
publication/review and invalidate dependent drafts; retries drop the stale
structure-search checkpoint while retaining spent model usage.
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
- `POST /api/context-deltas/:deltaId/conflict-evaluation`: run deterministic duplicate, semantic-polarity conflict and Context-Collapse checks against active Items in the exact target scope.
- `POST /api/context-deltas/:deltaId/evaluation-cases`: freeze one researcher-confirmed held-out baseline/candidate outcome with task, process, safety, intervention, token and negative-transfer measures.
- `POST /api/context-deltas/:deltaId/evaluation-cases/:caseId/run`: execute the frozen deterministic Delta evaluator; no model, Tool or Worker is called.
- `POST /api/context-deltas/:deltaId/evaluation-sets`: aggregate at least two distinct held-out Runs. A passing Set plus clear conflict is mandatory before Apply.
- `POST /api/context-deltas/:deltaId/rollback`: exact-hash researcher rollback for a later harmful Set. It appends Delta and Playbook rollback events, deprecates the effective Item and records cache invalidation; no record is deleted.
- `POST /api/agent-runs/:runId/context-reflection`: idempotently retry the automatic terminal Run Reflector and create candidate-only Deltas. Non-terminal Runs are rejected.
- `POST /api/agent-runs/:runId/entropy-audits`: append an explicit Harness Entropy Audit from bounded resource descriptors. Findings record category, exact resource ID, severity, evidence Event IDs, recommended action and `manual-or-legacy` provenance; high-risk or any unresolved Finding produces `review-required`. This endpoint records an Audit only and performs no cleanup.
- `POST /api/agent-runs/:runId/entropy-audits/automatic`: derive a boundary/current inventory from authoritative Capability/Skill Load and release Events, Sandbox/Token state, Team/Agentic branches, Recovery Jobs and permission-expansion Security Events. Workflow approval and Completion services call this automatically with a fixed boundary type and hashed exact boundary reference; Agent Team may request a current manual refresh. Raw request idempotency keys are not repeated in the Audit reason. Lifecycle Findings are recalculated, while unresolved manual/legacy Findings are carried forward.
- `POST /api/agent-runs/:runId/entropy-cleanup`: execute one exact researcher-confirmed Finding action from the named latest or historical Audit. The body requires `auditId`, `resourceId`, `category`, category-allowed `action`, `reason`, `idempotencyKey` and `researcherConfirmed:true`. Supported actions are bounded resource `release`, `revoke`, `destroy`, `cancel`, or non-destructive ledger-only `isolate`. Ambiguous IDs, action/category mismatch and idempotency drift fail closed. Success appends an immutable Migration 095 receipt and returns the follow-up Audit.
- `POST /api/agent-runs/:runId/interventions`: append a researcher-confirmed Human Intervention with type, reason, avoidability, burden and optional Harness gap. An avoidable gap creates and conflict-evaluates a Run-scope candidate Context Delta containing process guidance only; it is never applied or promoted automatically.
- `POST /api/agent-runs/:runId/completion`: run automatic boundary inventory, ignore client-forged resource counts, then persist the Completion assessment and Episode Package. The latest `review-required` Entropy Audit yields `HIGH_RISK_ENTROPY`; a later clean Audit can resolve that reason without rewriting history. Eligible finalization still requires explicit researcher confirmation and every Requirement, Workflow, Approval, Candidate, safety, resource and Outcome gate.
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
- `GET /api/projects/:projectId/conversation`: return the append-only Project Conversation, Messages, immutable Research Intakes, state Events and the exact linked Run Detail when present. Every Message reports `hiddenReasoningIncluded:false`.
- `POST /api/projects/:projectId/conversation/messages`: send `{ message, conversationLanguage: "auto"|"zh"|"en", idempotencyKey }` through the exact deployed Research Supervisor. `Auto` resolves deterministically from the latest researcher message; the bounded Simplified-Chinese or English rule preserves chemistry formulae, SMILES/SMARTS, DOI values, units and proper names and enters the Context hash, model metadata and verification audit. Invalid language values fail before model access. The pre-Run Provider Router requires an evaluated general Model Profile, active eight-Case current-Verifier Supervisor Set, closed Circuit and enabled ModelAdapter. The response is Schema-bound and independently verified; greeting, clarification, out-of-scope and workflow-follow-up turns create no Brief. A greeting may preserve an existing Run mode or remain undetermined, but cannot create a new Brief. Only `research-ready` creates an unapproved Brief Candidate. The Turn stores routing/Profile/deployment, Context/request/response/output/verification hashes and token usage, never hidden reasoning, credentials or scientific authority.
- `GET /api/agent/conversation-supervisor`: report the exact Supervisor/Profile/Case/Run/Set/Deployment readiness without credentials or raw hidden Context.
- `POST /api/agent/conversation-supervisor/cases/register`: register the eight canonical held-out intent/mode/active-workflow Cases under researcher confirmation.
- `POST /api/agent/conversation-supervisor/cases/:caseId/run`: execute one frozen held-out Case against an exact evaluated Model Profile and persist the structured output plus independent Verification.
- `POST /api/agent/conversation-supervisor/sets`: require eight distinct passing greeting/insufficient/out-of-scope/optimization/discovery/mechanism/active-greeting/workflow-follow-up Runs under one exact Profile and current Verifier binding.
- `POST /api/agent/conversation-supervisor/deployment`: activate, deactivate or reject one exact Profile/Set hash under researcher confirmation. A feature flag alone cannot enable Supervisor messages.
- `POST /api/projects/:projectId/conversation/requests`: store one private-local or explicitly public-safe researcher request and create a deterministic review-only Research Brief draft. This operation calls no model, Tool or network, creates no Run and grants no scientific authority.
- `POST /api/conversation-intakes/:intakeId/approve-brief`: validate the complete researcher-edited Brief, save an approved immutable Brief version, create one exact Workflow-bound H0-H4 Run and deterministic Task Plan, then stop at the existing Plan Approval. The body requires explicit confirmation, reason, Run instruction, bounded budget and idempotency.
- `POST /api/conversation-intakes/:intakeId/plan-discovery`: approve or reject the exact pending Run Plan. Approval may also release only a separately supplied and confirmed public-safe query to selected scholarly providers. Disabled/undeployed discovery is returned and persisted as a recoverable blocker; it is never reported as success.
- `POST /api/conversation-intakes/:intakeId/autopilot-resume`: resume the exact Brief/Run-bound Project Autopilot Policy after a necessary researcher gate. The server selects only currently eligible governed RAG channels, executes bounded retrieval/model synthesis, approves only independently verified Draft artifacts, advances safe Workflow stages and stops at the next policy-defined risk gate. The body accepts bounded `maxResults`, a reason and idempotency key; it cannot expand the frozen Policy, budget, permissions or formal scientific authority.
- `POST /api/conversation-intakes/:intakeId/local-retrieval`: after the Plan and current source review are settled, run either the lexical baseline or `retrievalMode:"agentic"`. Agentic mode creates and executes the bounded Plan with lexical always present, Dense Literature only under the current Project's active Profile/Set/Build/Parity deployment, Graph only when a source-grounded Project Graph exists, and structure only for explicit `SMILES:`/`SMARTS:` input. Fusion/Verification/Round/Outcome lineage and valid `Document:pN` refs are passed into the existing Program-PDF Retrieval Worker. Optional model assistance receives only final bounded Source Spans. The response still creates exactly one source-grounded Finding Draft awaiting researcher review.
- `GET /api/projects/:projectId/literature-dense` and the nested Profile/embedding-build/Case/Run/Set/index-build/parity/deployment POST routes expose the Migration 112 Dense Literature lifecycle. Activation requires two distinct passing held-out Cases and exact pgvector Build/Parity hashes. Runtime filters stale page input, Project links, lifecycle, OCR and cutoff before ranking.
- `GET /api/agent/web-research` plus Profile/Case/Run/Set/Deployment POST routes expose the controlled literal-loopback SearXNG adapter. Ordinary Conversation discovery uses it only after exact deployment and stores metadata-only candidates with Prompt Injection flags; no page content becomes Evidence.
- `POST /api/conversation-intakes/:intakeId/advance`: execute exactly one existing mode-aware Workflow action, persist its linked Conversation Event and stop at the next approval/experiment/result boundary.
- `POST /api/agent-runs/:runId/team-plans`: create a researcher-confirmed bounded Team Plan only for published production contracts. Current contracts are Retrieval Worker `team-literature-retrieval-v1` with both local literature Tools and Chemistry Extractor `team-chemistry-extraction-v1` with zero Tools plus exact `Document:pN` Source inputs. Unknown Role/Schema/Tool combinations fail before execution.
- `POST /api/team-plans/:planId/execute`: run the Team under the exact approved Run, max-worker budget and immutable Tasks. Retrieval uses Capability/Tool Proxy/Token/OS Sandbox; Chemistry uses exact Source Context and a no-network Sandbox. Each Task writes a fresh Handoff, Return and Attempt receipt. A separate Merge Verifier gates terminal status.
- `POST /api/team-plans/:planId/cancel`: append a researcher-confirmed Cancellation Request, signal an active execution and record cancelled Returns/events without deleting prior attempts.
- `POST /api/team-plans/:planId/tasks/:taskKey/retry`: retry only one latest non-success Task after a researcher supplies a materially changed strategy, optional revised objective and reason. The service binds the prior Return, creates a Retry Decision and fresh attempt, preserves successful sibling Tasks and rejects attempt six.
- `POST /api/agent-runs/:runId/failure-attributions`: record a researcher-confirmed observed failure only for the exact current `waiting-for-tool` or `waiting-for-worker` Run/Step/state. The bounded payload contains error classification/adequacy flags, strategy and evidence IDs; Router redacts sensitive text, repository validates every evidence ID against the Run, then appends Attribution v2 before any recovery. It cannot write a recovery decision or relax verification criteria.
- `POST /api/agentic-retrieval-plans/:planId/execute`: execute a stored Plan only when a production channel adapter is connected by the Harness. The current default is fail-closed with `409`; injected adapters in tests run bounded branches, compact observations, typed handoffs and coverage/safety/budget stop events. No endpoint accepts self-selected permissions or unbounded parallelism.
- Agentic execution may run at most three quality-driven Rounds under the original Plan. Each Round receives a fresh Branch/Step identity and its share of the remaining total Tool/token/time budget, then persists an independent Fusion Audit, Verification and append-only Round assessment. Deterministic query revision preserves Plan/Project/Role/channels/criteria hashes and Round records store only query/revision hashes. The Outcome exposes `roundCount` and `finalRoundId`; insufficient evidence is not reported as success, and no-progress/safety/budget/max-round conditions cannot be overridden through the API.
- `POST /api/agent-runs/:runId/embedding-evaluations`: researcher-confirmed Run-scoped dense Evaluation. Requires a researcher-approved planned Run, evaluation Profile/version, explicit local embedding enablement, retrieval Agent/Role, query text, authorized candidate Memory IDs, expected relevant IDs, bounded result/score settings and reason/idempotency. The Harness rechecks the installed Ollama digest, Run/Project/Program/Agent/Role/cutoff and Memory authorization, batches the query plus canonical Memory inputs, stores evaluation-only vectors and hashes, and compares lexical versus dense ranking. It stores no raw query or Memory content in case definitions, does not modify the Profile, invoke Profile Approval or enable Dense Manifest selection, and rejects idempotency replay from another binding.
- `POST /api/embedding-profiles/:profileId/versions/:version/decision`: append the only researcher-confirmed `approved` or `rejected` decision for an exact evaluation Profile version. The payload must name the exact passing Evaluation ID, expected Profile/Evaluation SHA-256 hashes, full Ollama manifest digest, reason and idempotency key. Composite foreign keys and repository checks reject another Profile version, stale hashes/digest, non-passing Evaluation or a second terminal decision. Approval permits bounded dense ranking but does not edit either local feature flag or enable pgvector.
- `POST /api/agent-runs/:runId/reaction-input-audit`: from a researcher-approved `planned` Run, create one `chemistry-extractor` `waiting-for-worker` Step and execute only `reaction-input-audit` under the separate Worker capability allowlist. The request fixes expected Run state, bounded components, reason and idempotency key. The attested Python Worker preserves raw input and reports missing reactant/product SMILES without encoding chemistry. Node independently verifies Task/Invocation/Result bindings and the `chemistryEncodingPerformed=false`, `formalRecordReady=false`, no-database/no-network boundary. A passing audit creates a researcher-reviewable `review` Artifact with `worker-audit` approval; approval returns the Run to `planned` and never writes Evidence or Reaction.
- `GET /api/agent-runs/:runId/memory`: return the Run's Memory audit view. Add `agentId` and `roleId` query parameters to apply scope, grant, lifecycle and information-cutoff filtering for an Agent Context; without them the response is a researcher-facing audit of items created in the Run.
- `POST /api/agent-runs/:runId/memory-candidates`: create one bounded `candidate` Memory item in `agent-private`, `run-shared` or the current `project` scope. The Harness rejects secret-like content and fixes Run/Project/Program provenance; this endpoint never accepts system-procedural Memory.
- `POST /api/agent-runs/:runId/memory-grants`: append one explicit read/append Grant for a Memory item to a grantee Agent/Role in the current Run. Grants do not expand Tool, network or side-effect permissions.
- `POST /api/agent-memories/:memoryId/promote`: researcher-confirmed promotion creates a new active Project/Program Memory version with supersession provenance; the Candidate and all events remain immutable.
- `POST /api/agent-memories/:memoryId/lifecycle`: append one researcher-confirmed terminal `expire`, `archive` or `revoke` Event with a required reason and idempotency key. The immutable item is not updated or deleted. Replaying the same key/action is idempotent; a different action after termination returns `409`. Terminal Memory cannot receive Grants, be promoted, enter authorized retrieval or appear in new Context.
- `POST /api/agent-runs/:runId/memory-relations`: append one researcher-confirmed, source-grounded `supports`, `contradicts` or `derived-from` edge between two Memory items inside the current Run/Project/Program privacy boundary. `supersedes` edges are created only by versioned Memory promotion. The request requires different endpoints, rationale, provenance references and an idempotency key.
- `POST /api/agent-runs/:runId/memory-manifests`: create append-only Memory Manifest v3 for one Agent/Role with optional `queryText`, purpose and budgets. Query content is DLP-checked and never stored; only its hash enters an immutable retrieval descriptor. Eligible base Memory is lexically ranked and dense joins RRF only when both flags, exact researcher-approved Profile, a passing Set backed by at least two active distinct-query held-out Cases, config and installed digest all match. The descriptor exposes mode/fallback, rank/score/channels, source refs and Profile/Approval/Set/Embedding lineage without vectors or copied query/content. Ranking happens before mandatory relationship closure. Missing deployment eligibility records lexical fallback; an approved stale environment blocks.
- Context loading from a v3 dense-hybrid Manifest revalidates Run state, Memory ACL/lifecycle/cutoff, relationship/selection hash, exact Profile Approval/digest, selected Memory input hashes and Embedding invalidation. Any drift returns `MEMORY_MANIFEST_STALE`; it never silently drops a required or dense-ranked item.
- `POST /api/memory-manifests/:manifestId/decision`: append the one researcher-confirmed decision: `use-bounded`, `increase-budget`, `include-selected` or `cancel`. Every non-cancel decision recomputes relationship closure for all final IDs, including named additions. Budget increases and named additions must remain below the hard limit and cannot omit required opposing/lineage Memory. Repeated same-key decisions are idempotent; another terminal decision returns `409`.
- `POST /api/agent-runs/:runId/plan`: ask HarnessRuntime to create the deterministic Task Plan and pending researcher Approval. It accepts no model-generated status payload.
- `POST /api/agent-runs/:runId/execute`: after the Plan Approval, run one bounded deterministic step inside the evaluated OS Sandbox. The step can invoke only the internal read-only `get-approved-brief-v1` Tool through Tool Proxy, persists an invocation/idempotency record, and creates a Finding Draft with a separate researcher review request.
- `POST /api/agent-runs/:runId/retrieve`: after the Plan Approval, run a bounded Retrieval Worker against ready local Program PDF pages. Before Tool setup, the active Step emits a typed Capability Request; deterministic routing must find the two fixed literature candidates under exact Role/scope/privacy/trust/health/compatibility and Context-budget filters. A parallel typed Skill Request must find `literature-retrieval-skill-v1`; Level 1 records contain only its summary and required Tool/scopes, while a separate authorization pass revalidates Run state, active Step, Task Envelope, Role Policy, Registry and both independent budgets before loading the Skill instructions and the two Level 2 Tool Schemas. Tool/Skill Request/Authorization/Load IDs and hashes enter Context Manifest, and all loaded content is released on success or failure. Skill instructions are Context-only and cannot invoke Tools, issue Tokens or expand permissions. Every fixed Tool invocation supplies its Tool lineage and must pass the active-unreleased Load verifier plus a fresh post-load Capability Token; concurrent duplicate calls return one stored Invocation receipt, and late calls after Release fail before replay. Loading does not resolve credentials, issue Tokens or invoke Tools. The existing Task Envelope and Tool Proxy separately permit only `search-literature-v1` and, when the Tool budget permits, `get-source-span-v1`; results, exact Source Spans, Context Manifest and Verifier Report become a researcher-reviewable Finding Draft. An optional `{ "modelAssist": true }` requests the controlled model-assisted slice; it is rejected with `409 MODEL_ADAPTER_DISABLED` unless `AUTO_R_ENABLE_MODEL_ADAPTER=true`. When enabled, the model receives only bounded Tool-retrieved Source Span excerpts from the persisted model Context Manifest; deterministic chemistry extraction and Citation Verification remain Harness-owned. The strict `literature-finding-v1` Schema fixes the exact query and allowed Source Span IDs. Provider-specific input overhead participates in preflight token estimation, actual usage is checked after the response, and over-budget calls fail the Run with auditable usage metadata. The model never receives direct Tool authority and the Finding still requires researcher approval; disabled mode performs no provider request and keeps the deterministic path.
- Online discovery uses immutable evaluated Registry resources `discover-online-literature-v2@1` and `online-literature-discovery-skill-v2@2`. Discovery candidates are filtered through the active Step Tool/Skill allowlists before Level 1 routing, so an older deployed Registry record cannot satisfy a v2 Task. ChemRxiv search results remain preprint/not-peer-reviewed metadata. When a selected `10.26434/` Candidate has an approved Creative Commons license but no PDF URL, `open-access-pdf-acquisition-v2` may resolve only the exact DOI through the [Cambridge Open Engage public API](https://www.cambridge.org/engage/coe/public-api/documentation); it rechecks DOI, title, origin, status/latest version, license, PDF MIME/size and the exact official asset path before one redirect-denied download. Metadata/PDF URL and response identities are stored only as hashes; acquisition writes a Source, never Evidence or a formal record.
- A successful Retrieval return must contain exactly one newly created source-grounded Finding and its pending approval. Conversation orchestration treats a failed/blocked Run, an old Finding ID, missing Source IDs or a missing approval as `local-retrieval-blocked`; it cannot record false completion. Finding Artifact versions persist canonical Tool-derived Source Span IDs at the top level and reject caller/content drift. Provider routing preserves the exact Profile protocol so the primary configured Adapter is selected without relying on an injected test Adapter.
- `POST /api/agent-runs/:runId/recovery`: accept the latest recoverable Failure Attribution for a blocked Run. The researcher-confirmed request must match the attributed route and current state version, explain the changed strategy, and provide a smaller Context profile, different query, or bounded Provider backoff as required. It appends a Recovery Attempt and performs only `blocked → planned`; it does not execute the retry itself.
- `GET /api/projects/:projectId/recovery-scheduler`: return the Project-scoped non-secret Scheduler configuration, durable Recovery Jobs, immutable recovery-boundary Step Checkpoints, append-only Job Events and dead-letter Resolution lineage. Resume payloads and lease tokens are never returned.
- `POST /api/projects/:projectId/recovery-jobs/:jobId/cancel`: cancel one pending/leased/running Job with explicit researcher confirmation after rechecking Project ownership; history remains append-only.
- `POST /api/projects/:projectId/recovery-jobs/:jobId/requeue`: requeue one dead-letter Job exactly once from its exact immutable Checkpoint. The payload requires `checkpointId`, `expectedRunStateVersion`, a reason and researcher confirmation. Project, `planned` Run state/version, Workflow and latest Recovery Attempt are revalidated; success creates a fresh replacement Job and append-only Resolution/session lineage while leaving the old Job in dead letter.
- `POST /api/agent-runs/:runId/evidence-draft`: after a researcher approves the literature Finding and its Citation Reports, create a separate citation-linked Evidence Draft. This endpoint never writes the formal Evidence Ledger.
- `POST /api/agent-runs/:runId/research-drafts`: after a researcher approves the Evidence Draft, create separate Hypothesis Draft and structured Reaction/Mechanism Draft artifacts with Verifier Reports and independent researcher approvals. It never writes formal Hypothesis or Reaction records.
- `POST /api/agent-runs/:runId/promote-records`: after all three Draft types are approved, require explicit researcher confirmation and timestamps, then atomically promote one Evidence, one Hypothesis and one complete Reaction into the formal ledgers. The request is rejected when any exact Draft version, citation, Project source link or validated reactant/product SMILES is missing; repeated promotion is rejected. Every unknown component measurement is persisted as explicit `null`/empty fields rather than inferred, preserving the Reaction component database contract.
- `POST /api/approval-requests/:approvalRequestId/decision`: record an explicit researcher-confirmed `approved` or `rejected` Plan or Finding review decision with a reason.
- `POST /api/agent-runs/:runId/cancel`: cancel a non-terminal Run with explicit researcher confirmation and preserve its trace.
- `GET /api/agent/security`: return non-secret global Resource Security status, Role Policy metadata, active egress policies and aggregate Sandbox/Token/Event counts.
- `GET /api/agent/model-adapter`: return non-secret ModelAdapter feature-flag, protocol, provider configuration and model status; it never performs a model request or returns credentials.
- `GET /api/agent/provider-health`: return the configured Provider's hashed key, non-secret label, active versioned Circuit policy, operational state and recent append-only Health Events. It never probes the Provider or returns credentials. Circuit state initializes on the first controlled model request or preflight.
- `GET /api/agent/candidate-generators`: return immutable Candidate Generator Profile metadata, Registry/Router versions and `fallbackDefault: deny`. Profiles expose only artifact/route/input/output/version/trust/evaluation/status/hash and execution-boundary metadata; no Prompt, credential or executable body is returned.
- `GET /api/agent/prompt-governance`: return non-secret Prompt evaluator version, effective Role versions, append-only Evaluation metadata and rollout/rollback Decisions. Prompt bodies are not returned.
- `POST /api/agent/roles/:roleId/versions/:version/evaluate`: run deterministic fixed Role/Lint/permission-drift evaluation for an immutable Role version. It invokes no model and appends one hash-bound Evaluation.
- `POST /api/agent/roles/:roleId/versions/:version/deployment`: append a researcher-confirmed exact-hash `rollout` or `rollback` Decision. Only a passing Evaluation with no permission expansion or removed forbidden action is eligible. The Decision changes the version pinned by future Runs; existing Run component versions remain unchanged.
- `GET /api/projects/:projectId/episode-evaluations`: return append-only H0-H4 Episode Evaluation Cases, replay Runs, Sets, eligible Episode Packages and server-derived complete fixed-factor Cohorts. Drifted, incomplete, Profile-mismatched or over-level Episodes are excluded from selectable Cohorts.
- `POST /api/projects/:projectId/episode-evaluation-cases`: register one researcher-confirmed Case from exactly five distinct H0-H4 Episode Packages. The service recomputes Manifest integrity and requires identical Task, Model, Initial Data, Environment and evaluator hashes plus Profile/observed-layer compliance before persistence.
- `POST /api/episode-evaluation-cases/:caseId/run`: replay the frozen Case and append task success, verified completion, autonomy, token, latency, known/unknown cost, recovery, Context quality, entropy, intervention and safety comparisons. Model, Tool and Worker calls are fixed at zero.
- `POST /api/projects/:projectId/episode-evaluation-sets`: replay and aggregate at least two active Cases whose Episode Package and Run identities do not overlap. It appends mean H1-H4 deltas and never changes scientific records, Profiles, permissions or completion state.
- `GET /api/episode-packages/:episodeId/exports`: list public append-only file-export receipts for one Episode. The response includes file names/media types/bytes/record counts/hashes and bundle hash, but never filesystem path or idempotency key.
- `POST /api/episode-packages/:episodeId/exports`: materialize one researcher-confirmed deterministic `episode-file-export-v1`. The body requires `reason`, `idempotencyKey` and `researcherConfirmed:true`. The service revalidates Episode Manifest integrity, rebuilds thirteen architecture files from allowlisted Run/Security/Environment ledger fields, excludes Prompt/Credential/raw payload/Memory or Context body/hidden reasoning, DLP-scans, enforces 50 MB, atomically writes ignored local files, re-reads every file and appends a Migration 096 receipt. Exact replays reuse the existing content.
- `GET /api/episode-exports/:exportId/files/:filename`: download only a file named in the immutable Export Manifest, plus `episode-export-manifest.json`. Bytes and SHA-256 are rechecked before every response; a missing, altered or path-invalid file is rejected rather than regenerated by GET.
- Model generation fallback is not a public toggle. Ordinary calls send `allowFallback:false`. Only a durable Recovery Scheduler execution carrying the latest researcher-created, accepted `retry-provider` Attempt may request fallback. The Router must return active/available/evaluated same-group compatible Profiles with explicit Adapters; Context, output Schema, Tools and token budget remain unchanged; at most three Profiles are attempted. Circuit-open or transient Provider failures may switch, while Context/Schema/DLP/budget/credential/Verifier/output failures do not. Migration 097 appends `started` plus terminal Attempt Events and one Model Call per actual attempt.
- `POST /api/candidates/:candidateId/verify`: record a Verifier classification and append one Harness-owned Candidate Action bound to the exact Candidate Version and Finding. The Action freezes the severity route, artifact-type field allowlist, budget/attempt, reason code and request hash. Repeated identical Findings on a revised Version route to no-progress block.
- `POST /api/agent-runs/:runId/candidates`: create only a mutable Candidate type (`task-plan`, `finding`, `structured-extraction`, `evidence-draft`, `hypothesis-draft`, `experiment-proposal` or `result-analysis`). `review` returns `422`: Verifier/Worker Review output remains an immutable Artifact with its own researcher Approval and cannot enter the self-revision loop.
- `POST /api/candidate-actions/:actionId/revise`: execute only a queued `minor-fix` Action after explicit researcher confirmation. The researcher supplies the exact current Candidate Version, full proposed content, inherited Source Span IDs, selected changed fields, reason and idempotency key. The server rechecks the Action allowlist, current Version/Finding and content diff, records `createdByAgentId=researcher-guided-reviser-v1`, then atomically appends the next Version and Harness started/completed events. This is not model-generated revision. No-progress appends a blocked event without creating a Version.
- `POST /api/candidate-actions/:actionId/retrieve`: execute only an `insufficient-evidence` Action waiting for the Retrieval Adapter. The service rechecks the active Finding, current Candidate, approved Run, budget and exact state. A Run may be `planned`, or Candidate-only Retrieval may resume `waiting-for-researcher` when every Approval is terminal; the latter records an explicit `waiting-for-researcher -> planned -> queued` transition. Pending approvals, ordinary Workflow Retrieval and any other status remain blocked. The local Program-PDF Sandbox/Tool/Context/Verifier path then creates an append-only Retrieval Return with Step/Artifact/Approval/Context/Verifier/Tool/Source/query-hash lineage. Regeneration/fresh review remain mandatory.
- `POST /api/candidate-actions/:actionId/regenerate`: after the Retrieval Return's linked Artifact/Approval are approved, regenerate a new immutable `finding`, `evidence-draft`, `structured-extraction`, `hypothesis-draft`, `experiment-proposal` or `result-analysis` Version. Finding/Evidence/Structured use exact returned Sources; Hypothesis appends returned Sources only as non-causal support. Proposal requires a complete researcher-confirmed `proposalDesign` and exact old-plus-return Source union. Analysis reloads the unique approved Proposal/formal Result chain; Retrieval Sources are stored separately from formal `sourceRecordIds` and cannot modify the Result, substitute Proposal or introduce conclusions. Every schema-specific Verifier checks Action/Version/upstream/Return/Artifact/Source/content/generation bindings, coverage and DLP with zero Generator Model/Tool calls. Success records a typed Return, closes the old insufficient Finding and creates a new correct Finding/Action awaiting researcher acceptance. Other schemas fail closed.
- `POST /api/candidate-actions/:actionId/replan`: execute only a `major-revision` Action waiting for the Planner Adapter. The request pins Candidate Version and Run state plus reason/idempotency and researcher confirmation; it accepts no plan body. The deterministic Planner freezes Candidate/Finding/Brief/Workflow/Stage/budget state and creates a four-stage, zero-Tool, no-permission-expansion plan. An independent Verifier checks all hashes, bindings, budgets, roles, schemas, invariants and DLP. The immutable Replan Return is `draft-awaiting-review` and changes no Candidate, Run or Workflow state.
- `POST /api/candidate-actions/:actionId/replan-decision`: append the only exact-hash researcher `approved` or `rejected` decision for a Replan Return. Approval changes only the Candidate Action to `waiting-for-adapter` for a future Generator; rejection changes it to `blocked`. The current Candidate Version, Run state and Workflow Stage records remain unchanged.
- `POST /api/candidate-actions/:actionId/generate-replacement`: for an approved exact-hash Replan Return, generate one supported replacement. Proposal generation additionally requires nested researcher-confirmed `proposalDesign`; Replan approval itself does not contain or authorize experimental parameters. Result Analysis accepts no scientific content body: it reloads the unique exact approved Proposal Version, append-only Proposal/Experiment Link, researcher-confirmed immutable Result and linked immutable Reaction, and never treats Replan text as a conclusion. Every schema requires fresh Verification and creates a typed Return plus new researcher-review Action; unsupported schemas fail closed.
- `POST /api/candidate-actions/:actionId/generate-critical-replacement`: execute only a supported critically-flawed Action. Task Plan/Evidence/Structured/Hypothesis accept no Candidate content. `experiment-proposal` additionally requires nested `proposalDesign` with independent researcher confirmation and complete single-variable experimental parameters; no flawed Proposal field is copied. `result-analysis` accepts no Analysis body or numeric override: the service resolves exactly one approved current Proposal Version, append-only Proposal/Experiment Link, researcher-confirmed immutable Experiment Result and linked immutable Reaction from authoritative ledgers. Numeric observations are used only when the Proposal measurement maps to a formal yield/selectivity field; the formal Result is never changed. Every Verifier recomputes frozen/upstream/design/content/generation bindings and DLP with zero Model/Tool use. Proposal output fixes `executionAuthority=researcher-only`; Analysis output fixes `sourceCandidateContentUsed=false` and `formalResultModified=false`. Success creates a typed Return and fresh researcher-review Action; unsupported schemas fail closed.

Every Generator endpoint first persists a Candidate Generator Routing Decision. Execution requires one exact active, evaluated, passing Profile for the Candidate artifact type, route and required-input set. Ambiguous or missing Profiles block before Candidate generation. Automatic fallback, cross-schema substitution, unverified Profiles, and Profiles declaring Model/Tool execution are denied. Each Generation Return stores the selected Decision ID and revalidates Profile hash and Generator/Verifier versions before commit. The current Registry contains eighteen evaluated deterministic Profiles: finding/task-plan paths and all Evidence/Structured/Hypothesis/Experiment Proposal/Result Analysis replacement routes.
- `POST /api/candidates/:candidateId/revise`: compatibility route for the same Action-bound operation; `candidateActionId` and researcher confirmation are mandatory, so it cannot bypass the Action ledger.
- `POST /api/candidate-findings/:findingId/close`: researcher-confirmed Finding closure. A Finding with an Action cannot close while the Action is queued, running, failed, waiting for an Adapter, or awaiting a non-review route such as Retrieval regeneration. Closing a fresh `awaiting-researcher` Finding also appends the matching Action completed Event. Historical pre-Migration-076 Findings retain their existing review path.
- `GET /api/projects/:projectId/retrieval-evaluations`: return versioned Retrieval Evaluation Cases, append-only Evaluation Runs and eligible successful model-assisted source Runs.
- `POST /api/projects/:projectId/retrieval-evaluations`: register one researcher-confirmed Case and score its immutable source Run. The request pins the exact query, expected Source Span IDs, required/unknown/forbidden terms, token limit and idempotency key. It never calls the model or approves the source Finding.
- `POST /api/retrieval-evaluation-cases/:caseId/run`: replay the current evaluator against the Case's immutable source Run and append a new result. Replays do not create another model call.
- `GET /api/agent-runs/:runId/security`: return one Run's non-secret Sandbox, Capability Token metadata and Security Events. Token hashes and raw values are excluded.

Run creation requires `researchBriefId`, `researchBriefVersion`, `workflowProtocolId`, `runInstruction`, `idempotencyKey`, and bounded token/Tool/time/Step budgets. Optional `harnessLevel` is `H0` through `H4` and defaults to H4; it freezes a versioned evaluation Profile and factor record but never disables mandatory scope, redaction, provenance, researcher-authority or unsafe-action denial. The current `reaction-optimization-v1` Workflow accepts only a `reaction-optimization` Brief. Planning creates `draft-only` proposed output. Plan approval enables only a deterministic safe step or the local Retrieval Worker; execution compiles a replayable Context Manifest, runs an independent Verifier/Auditor check and produces a reviewable Finding Draft, never an autonomous completion or scientific-record write.

There is intentionally no public Capability Token issuance endpoint. Token creation, validation, expiry and revocation are internal Harness/Tool Proxy operations. The global Tool/Server Registry and per-Run append-only invocation ledger are not agent-writable APIs. Security status reports whether an OS Sandbox is available; the current macOS path is wired, while Linux remains fail closed until a minimal root filesystem is available.

## Evidence And Audit

- `POST /api/projects/:projectId/evidence`: append evidence with provenance and availability timestamps. Numeric confidence may be `null` when unassessed; it is not converted to zero.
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

### Program Graph Landscape Summary

Version 2 summaries retain `plannedTargets` separately from observed reaction
claims. Verification hashes the actual summary and snapshot payload, not just
their declared hash fields. `requiresRefresh` marks an older summary/verifier
policy: historical content stays readable, but a new approval requires a current
summary. Existing terminal decisions keep their idempotent replay behavior.

- `GET /api/programs/:programId/graph-landscape-summaries`: list immutable Summary Candidates and terminal researcher Decisions for one Program.
- `POST /api/programs/:programId/graph-landscape-summaries`: create one researcher-confirmed deterministic Candidate from 1-20 explicitly selected same-Program private Projects and an information cutoff. The server, not the client, loads eligible active non-Memory Graph Nodes/Edges and exact Source refs. Output contains inventory, reported relationships, explicit conflicts and explicit unknowns; it performs zero Model calls and writes no Landscape Claim.
- `GET /api/programs/:programId/experience`: return Program Experience Items plus non-secret Privacy Audit, held-out Case/Run/Set, Activation and Rollback audit metadata.
- `POST /api/program-experience/:itemId/privacy-audit`: verify shareable privacy, source Project identifier removal, applicability/non-applicability/counterexamples and Project/Run/record provenance.
- `POST /api/program-experience/:itemId/evaluation-cases`: freeze one target Project outcome; the target must be same-Program, non-public and absent from source Projects.
- `POST /api/program-experience/:itemId/evaluation-cases/:caseId/run` and `POST /api/program-experience/:itemId/evaluation-sets`: run deterministic transfer evaluation and require two distinct target Projects with zero negative transfer.
- `POST /api/program-experience/:itemId/activate`: exact-hash researcher activation bound to passing Privacy Audit and Set. Legacy unevaluated activation is rejected.
- `POST /api/program-experience/:itemId/rollback`: exact rollback for a later failed Set; appends rollback/deprecation/cache invalidation without deleting the Item or prior Context.
- `POST /api/program-graph-landscape-summaries/:summaryId/decision`: append one exact-summary-hash/exact-verification-hash `approved` or `rejected` decision. Approval makes only the immutable Summary effective as Program knowledge; V1 Landscape Claims and Opportunities remain separate researcher-authored records with their existing Evidence rules.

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

- `POST /api/projects/:projectId/hypotheses`: create a hypothesis and immutable version 1. Unassessed confidence is `null`; numeric assessments remain bounded to 0–1 and do not establish calibration.
- `PATCH /api/projects/:projectId/hypotheses/:hypothesisId`: revise the current snapshot and append a new immutable version.
- `POST /api/projects/:projectId/hypotheses/:hypothesisId/evidence`: append one `supporting`, `opposing` or `context` relationship. Context does not count as supporting or opposing evidence.
- `GET /api/projects/:projectId/research-proposals/:jobId/review`: read the retained candidate, editable review draft, current plan/version binding and any existing recording receipt.
- `POST /api/projects/:projectId/research-proposals/:jobId/review`: atomically record selected reviewed hypotheses and literature evidence. Requires `proposalId`, `expectedVersion`, `contextHash`, `requestId`, `researcherConfirmed: true`, `reason` and `hypotheses`. Evidence IDs bind immutable candidate quotations; only the relationship and rationale are editable. Duplicate confirmations reuse records, while stale scope or changed confirmations reject. This operation does not approve an experiment, validate a conclusion or manufacture numeric confidence.

Result-grounded candidates additionally bind trusted `kind: project-result`,
Result/version/Evidence identities and source hash. Their review reuses the current
observed Evidence; it does not create a literature copy. Unusable or unreconciled
measurement sources permit only the `context` relationship. The existing citation
endpoint returns `resultStatus` and the cited revision's `measurement` for these
sources. Chat `citationSummary.resultReferences` counts result versions separately
from papers and pages, and `projectResultCoverage` reports the bounded supplied
selection. Publication rejects changed result sources; retries refresh context
while retaining prior call usage.

- `GET /api/projects/:projectId/research-experiment-plans/:reviewId`: read the automatically prepared draft, current input context, readiness findings, exact latest-version approval and recent version history.
  `readiness.strategyAudit` v2 reuses the shared design checker, including its
  normalized blank-line and replication semantics. `reviewTopics` are unscored
  scientific considerations, not extra approval requirements.
  `scientificValidation` remains `not-assessed`. A discovery draft with resolved
  prerequisites may have an empty prerequisite list and pass structure checks;
  real unresolved work still produces `UNRESOLVED_PREREQUISITES`.
- `GET /api/projects/:projectId/record-driven-plans`: list current active hypotheses (up to 100), non-superseded evidence (up to 300), current links, selection context hash and the latest 30 record-driven plans.
- `POST /api/projects/:projectId/record-driven-plans`: prepare a draft from `hypothesisIds` (1–4), `evidenceIds` (1–24), `objective`, current `contextHash` and `requestId`. No chat candidate or new scientific confirmation is required to prepare a draft. Existing formal records are reused; no Evidence, Hypothesis, experiment approval or Result is created. Equivalent selections reuse the existing plan. The returned `selectionId` serves as `reviewId` for the experiment-plan routes, with explicit `record-selection` origin and no chat job. Referenced evidence is protected from unused-evidence deletion.
- `POST /api/projects/:projectId/research-experiment-plans/:reviewId`: append a draft revision with `expectedVersion`, `contextHash`, `requestId` and `input`. Changed source context additionally requires explicit `acknowledgeContextChange: true`; unavailable sources remain blocked. Unknown fields may stay incomplete in a draft.
- `POST /api/projects/:projectId/research-experiment-plans/:reviewId/approve`: approve the exact `versionId`/`expectedVersion` with current `contextHash`, `requestId`, `reason` and `researcherConfirmed: true`. The server checks concrete groups, counts, scope and source/hypothesis versions, then atomically records one researcher-executed Experiment plan per initial group/replicate. Retries return the same receipt. It does not execute experiments, create measurements or approve an Agent Run.
- `GET/POST /api/projects/:projectId/experiment-raw-files`: list scoped original files or upload a supported original (up to 25 MB) with `?filename=...`. Content hashes deduplicate uploads. Files are not sent to a model.
- `GET /api/projects/:projectId/experiment-raw-files/:fileId`: verify the original hash and download the original bytes. `/preview` parses CSV/TSV or XLSX using the result-template column names into review drafts; other formats remain unparsed originals. XLSX returns `format`, `sheets` (name/hidden/eligible), `selectedSheet` and `requiresSheetSelection`; use `?sheet=...` to select an exact worksheet. Only one visible eligible sheet is selected automatically. Headers must be unique within the first 25 rows; at most 32 sheets, 10,000 data rows and 40 columns are supported. Multiple matching headers, merged result cells, formulas, numeric identities and ambiguous formats are not guessed. Excel percentage formatting with `unit=%` converts underlying fractions to percentage points, while `unit=fraction`/`1` retains the underlying number. Literal ISO timestamps retain their offsets; native Excel dates remain without a timezone and must be corrected before result registration. Responses include `errors`, `warnings`, physical CSV row or Excel sheet/row provenance and `formalRecordsWritten: false`. Invalid rows exclude their matched experiment from drafts; absent approved metrics appear explicitly as missing. Upload triggers review prefill in the result panel and retains existing attachments/summary. Every prefill resets confirmation; saving remains a separate exact-version review action.
- `GET /api/projects/:projectId/measurement-results/:experimentId`: read exact group/replicate context, current formal hypotheses, raw files and immutable result revisions. `/template` downloads a CSV template with the approved identities and metric definitions.
- `POST /api/projects/:projectId/measurement-results/:experimentId`: confirm a result or append a correction with `expectedVersion`, `contextHash`, `requestId`, `reason`, `researcherConfirmed: true` and `input`. Input includes explicit `origin: project-experiment`, recording mode, sample/time, actual conditions, metrics, exact file hashes and reviewed impacts. Optional `reconcileHypotheses: true` explicitly reapplies reviewed impacts against current hypotheses. It never promotes literature/simulation data as project observations or fabricates a Reaction.
- `GET /api/projects/:projectId/measurement-result-batches/template`: download result-template rows for current non-withdrawn grouped experiments, including experiment identities and metric names; measurements remain blank.

Descriptive batch policy v3 computes replicate variation from centered differences
before scaling, avoiding loss of small spreads on large signals. It keeps original
values, non-detection/missing distinctions and the no-inference boundary. The
version participates in derived input hashes; previous stored reports remain
historical and the existing policy-refresh queue can generate current summaries.

- `GET/POST /api/projects/:projectId/measurement-drafts/:draftKey`: retain input-only drafts under `result-EXPERIMENT_ID` or `batch`. POST requires `expectedVersion`, `requestId` and `data` (or `null` to clear). Single data contains `input`, `reason`, optional `baseResultVersion`/`baseContextHash`; batch data contains `rows` with experiment/input/reason/base fields, `selected`, `fileId`, `sheet`, `defaultReason`. Maximum request size is 8 MB. Incomplete values and simulation/literature origins may be retained as drafts, never as observations. Confirmations, reconciliation authority and per-row reviewed payloads are discarded during canonicalization. Experiment/file membership and hashes are checked; inactive projects reject writes. Migration 166 stores the latest version plus a tombstone on clear, so stale tabs cannot resurrect or overwrite a newer draft. Exact last-request retries reuse the saved version. No Evidence, Result, Hypothesis or approval is created. Draft fields autosave after an idle interval and restore with confirmation cleared; pending/failed saves stay explicit. Clearing a draft does not delete results or originals.
- `POST /api/projects/:projectId/measurement-result-batches`: atomically save 1–200 individually reviewed entries (maximum request body 8 MB). Requires `requestId`, `researcherConfirmed: true` and `entries`; each entry supplies `experimentId`, `expectedVersion`, `contextHash`, `researcherConfirmed: true`, `reason`, `input` and optional `reconcileHypotheses`. Raw bytes are checked, all versions and source states are prepared before any result write, and the shared project/hypothesis locks prevent an early entry from invalidating later entries in the same review. Failure rolls back every result, hypothesis change and receipt in the batch. Migration 165 retains an immutable batch receipt with exact recorded revision IDs and `recorded`/`unchanged` statuses, including all-no-op submissions. Retrying the same payload/request returns that historical receipt, even after a worker restart; changing its contents is rejected. It does not assert that historical receipt versions are still current. The UI preserves an unchanged request ID after an uncertain response, retains unselected drafts, and clears an entry's approval when reopened for editing.
- `GET /api/projects/:projectId/research-experiment-batches`: list approved batches; optional `planId` narrows the list.
- `GET /api/projects/:projectId/research-experiment-batches/:approvalId`: return current descriptive summaries, exact experiment/result identities, status hash and immutable status history. A saved analysis ID is returned only for the matching current input hash.
Current batch summaries include numeric count, planned count, complete coverage, sample identities, SD, range, reported uncertainty and comparison `uncertainty` objects. These explicitly expose sample reuse, missing identity, incomplete replication and unpropagated uncertainty; `confidenceInterval` is always null and statistical inference is not performed. Result-analysis v2 carries this context into research planning and marks older analysis versions historical.
Current batch summaries include numeric count, planned count, complete coverage, sample identities, SD, range, reported uncertainty and comparison `uncertainty` objects. These objects explicitly expose sample reuse, missing identity, incomplete replication and unpropagated uncertainty; `confidenceInterval` is always null and statistical inference is not performed. Result-analysis v2 carries the same context into research planning and marks older analysis versions historical.
- `POST /api/projects/:projectId/research-experiment-batches/:approvalId/records`: apply `operation: withdraw | reinstate` to selected `experimentIds`. Requires current `stateHash`, `requestId`, `reason` and `researcherConfirmed: true`; withdrawal additionally requires `confirmedNotPerformed: true`. Existing results and mismatched states/scopes reject. No original protocol, measurement or approval is overwritten.

Research-action endpoints now accept current `measurement-check`, `analyze-data`
and `read-source` proposals through the same version/context binding. Inputs retain
the action comparison; result-analysis outputs retain source versions, bounded
batch comparisons, gaps and next-step prerequisites. `GET .../research-actions`
adds `resultCurrent` for retained outputs. Research progress adds
`actionComparison` and `automation.canExecute`; these do not authorize laboratory
execution or publish scientific conclusions.

Source-reading actions bind the selected documents' current chunk sets and return
`sources`, unit-level quotes/pages, `coverage` and `retrievalTrace`. Fresh packages
can supply current-turn chat citations. Current-result flags also bind the stage
question. Removed or replaced sources fail publication checks, and retry discards
the old context without resetting spent model usage. Source retrieval is not
semantic validation; no formal evidence record is created by reading.

Imported deep analysis and `read-source` actions now invoke the shared Agentic
planner/revision/round-assessment/handoff functions through current chunk adapters.
`retrievalTrace.agentic` retains the plan, per-round channel diagnostics and
provenance verification, stop reason, reserved branch-call budget, actual channel
attempts and retained-source token count. These counters are separate from
answer-model token usage. Migration 154 persists action retrieval checkpoints;
chat checkpoints retain the same state in their existing resume snapshot.
Unavailable workspace Graph/structure channels remain explicitly unconnected.

General chat and imported-paper final assessment may return
`researchDecision: research-decision-v1`. It contains an open `questionId`, a
concrete `focusQuestion`, selected action, two or more distinct alternatives,
expected learning/resources, required/missing inputs, decision/stopping criteria
and exact current-source evidence. The server binds the record-context hash,
original question hash and stage goal. Invalid source quotes reject the decision.
Research progress exposes a decision only while these bindings remain current;
the latest stale decision cannot fall back to an older suggestion. Only supported
local actions with available inputs can run. Compute/experiment/stop suggestions
do not authorize those operations or alter project lifecycle. Manual controls
remain authoritative.

- `GET /api/projects/:projectId/research-cycles`: read up to ten recent continuous tasks, linked rounds, shared allowance usage and events.
- `POST /api/projects/:projectId/research-cycles`: start a bounded existing-project-only task using current `expectedVersion`, `contextHash`, `requestId`, optional same-project `sessionId` and `limits: {maxRounds,totalTokens,modelCalls,maxMinutes}`. Defaults are 3/60000/8/15; ceilings are 6/200000/24/30. Requires a fresh active plan with an open question and no active chat/cycle. Retries reuse the original task; limits do not silently expand.
- `POST /api/projects/:projectId/research-cycles/:cycleId/stop`: stop further planning and cancel linked work, preserving records. An in-flight task remains `stopping` until chat settles.

Cycle-managed chat jobs expose `cycleId`; standalone budget increases, retries
and finish/requeue operations are rejected for these rounds. Successful usage
uses recorded fresh-token charges; unknown interrupted usage conservatively
counts the round reservation. Neither a `completed` cycle nor a finished round
asserts that the scientific research objective is solved.

Current Result reads use `current_experiment_results`. A new measurement result's
`reactionId` and `evidenceConfidence` may be null. `ProjectResearchState.evidence`
contains current evidence; `supersededEvidence` retains corrected measurement
history for ledger views. Result provenance carries current measurement input,
analysis and revision identity. Consumers must not reuse an older revision as
current or send this richer contract through the legacy scalar Run analyzer.
- `GET /api/projects/:projectId/hypotheses/:hypothesisId/history`: read version and evidence-link history.

Creating and revising require `title`, `statement`, `status`, `confidence`, and `changeReason`. Status is one of `active`, `leading`, `weakened`, or `retired`. Evidence links require `evidenceId`, `relationship`, and `rationale`. The public simulation sandbox and archived projects reject hypothesis mutations.

## Reaction Dataset

Ordinary chat results may include `reactionCandidates` (up to three cards). Each
card includes raw/canonical molecular SMILES, structure validation status, local
SVG depictions, rationale, exact source excerpts, uncertainty, missing information
and proposed checks. `authority` is `planning-draft` and `reactionVerified` is
always `false`. Candidate-only source references are bound to available chat
sources; missing quotes cannot receive a literature-linked label. These records
use existing chat persistence and do not call the formal Reaction creation route.
The current chat path does not call the specialist forward-prediction adapter.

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

### Developer paper source-graph audit

The `retrieveLiteratureGraphChunks` adapter returns
current original chunks with bounded source paths. It is not a public endpoint
or a default workspace channel; the workspace can opt in using
`AUTO_R_ENABLE_WORKSPACE_SOURCE_GRAPH=true`. `literature-source-graph-v4` contains only
`mentioned-in` and `has-source` edges, with exact quote/range/page bindings and
unreviewed candidate-entry metadata. It rejects changed source/review hashes.
Its trace reports the current opt-in flag and no scientific relation validation.
Traversal distinguishes direct hits from entry-bound paths so a keyword seed
cannot hide its separately linked provenance. Both states consume the traversal
limit; paths cannot revisit nodes or bridge a second candidate entry. In
provenance-only mode, source nodes without any entry link are excluded before
traversal. Explicit known chemical names restrict seed identities; generic shared
tokens cannot seed another chemical. Version v4 invalidates earlier bindings.
Developer audit: run
`node --env-file-if-exists=.env scripts/evaluate-literature-source-graph.mjs PROJECT_ID`.
Artifacts remain under ignored `runtime/evaluations/literature-graph-*`.

Automatic `read-source` actions additionally use anchored `has-source` edges to
add exact candidate-entry notes. `entryContext` reports included/covered/omitted
units; each added evidence unit carries `graphContext` with entry/anchor bindings,
review hashes and row scopes. `rowIndex` is a zero-based source-table row index,
not the experiment's printed entry number. Supplements preserve existing sources
and stay within the source allowance and per-paper unit count; citation groups
and distinct-paper counts are separate. `assertCurrentHybridSources` rechecks
these associations, sharing the caller's transaction/review lock at publication.
The currentness check also covers saved reading results after an entry withdrawal.

`source-context-v2` budgets `modelEvidenceSource`: repeated primary-unit text is
replaced in model inputs by `textReference: source.text`, while stored source
objects retain the original strings. This avoids rejecting full tables because
their primary text was counted twice. Developer comparison:
`node --env-file-if-exists=.env scripts/evaluate-literature-entry-context.mjs PROJECT_ID DOCUMENT_ID CHUNK_ID`.

### Workspace structure-to-text retrieval

`workspace-agentic-chunks-v2` selects an additional `structure` branch when the
question contains one explicit SMILES/SMARTS query. Normal hybrid requests retain
keyword/dense/entity defaults; bounded follow-up reads explicitly select the
structure branch when needed. Fusion channel stats include `structure`, and
`searchExecution.providers` uses `paper-structure-context` only for retained hits.
Rows preserve `structureBindings` for current literal sources or unverified
image leads; checkpoints revalidate these bindings. Model source projections
carry a bounded `retrievalBasis` notice, without promoting images to citations.
Returned evidence remains original paper text with pages. Missing/invalid
structure expressions are distinguished from an unconnected Graph branch.

### Chat reaction-target review

- `GET /api/projects/:projectId/reaction-candidates/:jobId/:candidateId/review`
  returns the original candidate, prefilled review, candidate/context hashes,
  current hypotheses, readiness reason and any immutable receipt.
- `POST` to the same path accepts `candidateHash`, `contextHash`, `requestId`,
  `researcherConfirmed: true` and `review` (title, concrete reactants/product,
  rationale, hypothesisIds and reason). It revalidates structures and current
  sources/goal before recording inferred Evidence, an unknown-outcome Reaction
  and context-only hypothesis links atomically. Outcome, yield, conditions and
  experiment timestamps are not accepted in this payload. Identical retries
  reuse the receipt; changed requests and stale bindings are rejected.

Migration 157 preserves original and reviewed content. Reaction CSV adds
`record_purpose`, `evidence_basis` and `timestamp_meaning`; `planned-target` is
not observed chemistry. The shared writer also rejects success/yield revisions
that still cite planned-target Evidence. Current chat structure sources retain
these structures as context but cannot use them to judge hypothesis support.

Reaction candidates additionally return `sourceAudit` with
`version: reaction-element-sources-v1`, toolkit identity, per-listed-molecule
inventories, `missingProductElements` and `untracedProductIsotopes`.
`status` is `incomplete-structures`, `missing-element-source` or
`element-sources-present`; none implies stoichiometric balance or feasibility.
Review recomputes it from submitted structures and rejects missing heavy-element
sources with `REACTION_ELEMENT_SOURCE_MISSING`. Planned-target revisions repeat
the source check. Review-time audits remain in Evidence provenance; identical
historical receipts are returned before applying newer validation policies.

### Automatic literature quality checks

- `GET /api/projects/:projectId/paper-quality`: current corpus fingerprint,
  preparation counts, matching saved check and up to twenty history entries.
  `denseIndex` reports the configured local model, dimensions and background
  chunk-vector index counts/status separately from quality-check results.
  `molecularEvaluation` reads a saved global fixed-crop development or public-benchmark report with
  input/report hashes, `currentBackend`, reference-structure and image counts,
  parseability, exact identity, connectivity and stereo-case results. It does
  not execute inference in the request or measure the current paper corpus.
  `independentAcceptance` remains false; absent or unverified reports are unavailable.
  Public reports additionally expose frozen `benchmark` provenance,
  `trainingOverlap`, optional `standardInchiExact` and `stereoTypes`, plus
  `orientationGate` counts. Standard InChI is a secondary normalized-identifier
  comparison and does not replace strict identity. `incorrectAccepted` means
  mismatch with the supplied label, not an independently adjudicated image error.
  Gate counts are checked for arithmetic consistency. No benchmark inference,
  model tuning or scientific-record write occurs in this read endpoint.
  `runtimeStages.version=runtime-stages-v2` separately reports import, parsing,
  chunking, current-set knowledge cards, bounded relation checks and current
  source-reading tasks. It includes available-version counts, latest attempt
  state, recorded timestamps, expired-lease recovery and per-task state/attempt.
  Current reading combines local source actions with imported/catalog/general
  paper chat. Its source counts come from saved checkpoints and reported source
  metrics; unknown totals remain null, with known subtotals retained separately.
  Only channels actually completed in saved rounds are listed. Source text tokens
  deduplicate repeated primary/unit copies and never represent model billing.
  Migration 160 records new card updates without fabricating historical times.
  These operational counters do not certify scientific correctness. Chat
  `budgetUsage`, model events and `searchExecution` retain their separate meanings
  for model input/output, cached tokens, billing and execution boundaries.
- `POST /api/projects/:projectId/paper-quality`: check current inputs with
  `{inputHash}` and persist a report. A changed fingerprint rejects stale work.
  Identical concurrent inputs return the same record. Inactive projects/programs
  and public-sandbox projects cannot write checks.

Migration 140 stores reports separately from scientific records. Checks cover
source-card readiness, required source fields and applicable developer regression
cases, with zero model calls. No annotation or reviewer sign-off is required.
Overall retrieval accuracy and chemical correctness remain null/unvalidated.

Default chat literature results may include `chunkRetrieval` traces, including
actual local embedding usage, model digest/profile, eligible vector coverage and
fallback reason. `searchExecution.providers` includes `chunk-dense` only when that
channel returned candidates. Migration 141 stores version-bound chunk vectors and
leased incremental index state. Local embedding usage is separate from generation
model usage; whole-library quality and scientific correctness are not inferred
from vector availability. Legacy page-level Dense APIs retain their contracts.

Current chat `chunkRetrieval[].fusion` records the shared keyword/dense/entity
channels and explicitly selected structure-to-text retrieval, status/counts,
filtered/duplicate entries, timing, RRF parameters and
candidate channel ranks. Source identity and current eligibility are checked
uniformly before and after retrieval. Entity co-occurrence is still a candidate
signal; same-experiment verification follows independently. No new public write
or scientific-promotion endpoint is introduced by fusion.

### Research progress planning state

Source actions with multiple linked questions use
`workspace-agentic-questions-v1` and individually bound `questionQueries`.
`retrievalTrace.agentic.questionAttempts` reports query identity/text, whether
its step started/completed, status and newly retained chunk count. All questions
share the action's 35-second / 6,000-source-token / 80-candidate limits; up to
ten distinct focused queries can reserve at most 50 channel calls. The ordinary
single-query Agentic plan retains its three-round default. Exact duplicate
queries share work while their original question IDs remain in
`coverage.questions`; source-text accounting deduplicates retained chunks.

`coverage.questions` exposes completed/incomplete and attempted question IDs,
shortened-background markers and `semanticCoverage: not-assessed`. Completion
means the retrieval step ended, not that the research question was answered.
Checkpoints bind all ordered questions and current sources. A partial action
with forward progress may prepare a new bounded action containing only unfinished
questions; an action with no completed steps waits for further input. Previously
completed follow-up checks are reused until the next unexecuted or waiting step,
with a 20-step/cycle bound and preserved manual overrides. Migration 164 refreshes
this planning policy without altering immutable action history.

Reviewed planned-target Evidence verifies its `reaction_candidate_reviews`
receipt against its project, job, candidate, Evidence identity and saved source
snapshot. Original paper/structure/result bindings are followed recursively;
`derived-sources-current` indicates source traceability only. A reviewed target
with an explicit empty source list uses `planned-target-no-external-evidence`
and remains inferred with unknown outcome. Missing receipts/bindings, cycles
or limits produce unavailable checks. Traversals are bounded to 32 ancestry
levels and 512 newly checked targets; each saved target has at most five source
entries. Per-context caching retains completed checks without turning a depth
failure into a valid dependency.

Current structure search excludes unavailable ancestry before ranking, rechecks
after matching, and rejects stale publication with `PROJECT_STRUCTURE_CHANGED`.
Migration 163 refreshes planning on appended reaction records and component
encodings. A source change does not rewrite historical target Evidence or its
original review receipt.

Citation previews expose `recordCurrent`, `sourceAvailable` and `sourceReason`
alongside `current` in `structureRecord` / `resultStatus`. `current` requires
both the cited version and its managed source chain to be current. When the
record version differs, `sourceAvailable=null` means that version's current
source check was not performed; historical values and structures remain visible.

Managed Evidence now carries a current-source check. Active project links,
original PDF checksums, exact quotations and retained chunk/OCR identities must
remain valid; measurement originals must still exist with their recorded hashes.
`context.unavailableEvidenceSources` names retained records excluded from current
planning. Eligible Evidence in `context.sourceOptions` exposes
`sourceFingerprint` and `sourceVerification`; unmanaged literature references
use `external-reference-unverified`, not managed-source verification.
Hypothesis relation entries include `sourceAvailable`/`sourceReason`, and the
parent reports `unavailableEvidenceRelations`. Recorded relationships are not
deleted when their origins become unavailable.

`record-driven-plans` retains unavailable historical Evidence in its response
with `sourceAvailable=false`, but excludes it from automatic selection and
rejects requests to use it as current planning evidence. Draft source contexts
bind the checked fingerprints. Source chunk and OCR availability changes enqueue
planning refresh through Migration 162. Files are checked on context reads and
before relevant publication; there is no filesystem watcher or cross-request
file-validation cache.

For current result citations, missing/changed originals are excluded from the
model's source list and disclosed in
`projectResultCoverage.unavailableOriginalSources`. A resumed answer with such
sources or a final save that reintroduces them fails with
`PROJECT_RESULT_CHANGED`; prior records remain available for recovery.

Formal-hypothesis entries in `context.sourceOptions` include
`evidenceRelationHash`, `evidenceRelationCounts`, `evidenceRelations` and
`omittedEvidenceRelations`. The hash covers every current immutable relation ID,
not only the first 20 displayed relationships; supporting/opposing/context rows
are interleaved within that bounded window. These are recorded relationships,
not automatically verified scientific entailment. New links queue an update via
Migration 161 and invalidate prior decision/context bindings without requiring
a hypothesis-version increment. Hypothesis revisions, retirement and superseded
measurement evidence remain part of the current-source checks.

Experiment draft `source_context.hypotheses` retains the same relation bindings.
Changed external relations reject approval against an old `contextHash`; saving
a rechecked draft requires `acknowledgeContextChange=true` and the current hash.
For an already approved batch, material-source checks exclude result evidence
that is joined through persisted result revisions and the experiment identities
of that exact approval version. They do not exclude arbitrary new observations
or relations. Research-progress checks still include those batch outcomes.
Old draft snapshots without these bindings are retained as history and require
review against the current context, rather than an invented historical binding.

`requiresReview=true` prevents new local action execution, including execution
of a fresh `automation.proposal` over an unreconciled manual plan. Manual content
and historical decisions remain intact until the researcher saves a reviewed
version against the current context. Chat receives up to 12 formal hypotheses
and six relationships per hypothesis within a shared 2,000-token planning
allowance, with omitted hypotheses/relations disclosed.

- `GET /api/projects/:projectId/research-progress`: current planning revision,
  current brief/source context, formal-record counts and stale-context indicators.
  Version 0 is an unsaved empty planning state; reading does not create a revision.
  The response includes `acceptance` from `research-acceptance-v2`: explicit
  technical/external/researcher-review gates, missing-gate labels and
  `incomplete` versus `awaiting-researcher-review` versus `passed`. This is a
  final checklist only; it never writes Evidence, approves experiments or
  validates chemistry. A real external result and final researcher review are
  required for `passed`.
- `GET /api/projects/:projectId/research-acceptance`: current version-bound
  acceptance snapshot, missing gates, original-file checks, matching recovery
  receipt and latest human review (labelled stale when its snapshot differs).
  It checks the latest approved batch and requires every planned result to be
  usable, researcher-confirmed, prospective and bound to verified original files.
  A normalized measurement alone is not a completed research analysis: retained
  analysis must match current result, hypothesis and batch versions. Plan updates
  must follow that analysis and reference its current result/evidence identities.
- `POST /api/projects/:projectId/research-acceptance/verify`: accepts
  `snapshotHash` and `requestId`; a fresh Node process reads the same records and
  file hashes. Only a matching result and a final unchanged snapshot produce an
  immutable recovery receipt. This tests persisted-state recovery, not every
  Worker interruption scenario. No external model or scientific write occurs.
- `POST /api/projects/:projectId/research-acceptance/review`: accepts
  `snapshotHash`, `requestId`, `decision` (`accepted` or `changes-required`),
  `reason`, `researcherConfirmed: true`, and `baseline` with nonempty `expected`,
  `observed`, `limitations` text. It requires recovery for that exact snapshot;
  `accepted` additionally requires all preceding workflow gates. Changes retain
  the old review as history and require a new matching verification/review.
  Only the current review's qualitative baseline informs the outcome comparison;
  it does not create automatic scientific-success scores.
- `GET /api/projects/:projectId/research-progress/history`: up to 50 prior revisions.
- `POST /api/projects/:projectId/research-progress`: append a planning revision with
  `expectedVersion`, `contextHash`, `requestId`, `reason` and `state`.

`state` contains a stage question, research status, baseline with explicit basis
and source IDs, research questions, working hypothesis drafts, a proposed next
action and a decision note. Source IDs must resolve within the same project.
Observed baselines require observed records; resolving questions requires linked
evidence and a rationale. Ready actions require an open target question, inputs
and a decision rule. There is no action-execution or formal scientific publication
side effect. Migration 137 keeps revisions immutable; identical request replay is
idempotent and stale version/context updates are rejected.

Migration 138 adds background event-driven revisions with `actor: automation`.
GET includes `automation.proposal`, preserved field `overrides`, `updatedAt`,
`pending` and `retrying`. A proposal is a source-availability planning suggestion,
not an accepted scientific conclusion. Manual writes retain automatic metadata
and protect changed fields. Existing manual revisions are preserved. Database
events enqueue work independently of GET; the worker retries durable failures,
coalesces unchanged context, and excludes inactive/public-sandbox projects.

Manual POST now recalculates `automation.proposal` atomically with the saved
correction and marks its trigger `researcher-correction`. The source context plus
canonicalized protected fields identify proposal inputs, so replayed events do
not create redundant revisions. The UI debounces complete edits, supplies a
default reason and retains drafts when saves fail or version/context checks fail.
The server still requires `reason` and validates every full planning revision.

### Existing experiment operations

- `POST /api/candidates/generate?projectId=...`
- `POST /api/candidates/:candidateId/approve?projectId=...`
- `POST /api/candidates/:candidateId/reject?projectId=...`
- `POST /api/experiments/:experimentId/result?projectId=...`
- `POST /api/reset?projectId=PRJ-PUBLIC-001`: reset an existing legacy sandbox only. This cannot create a project in an empty workspace.

The current candidate generator is deterministic and requires at least two non-retired competing hypotheses. Result submission requires a unique `submissionKey`, `hypothesisOutcome` (`supported`, `contradicted`, or `inconclusive`), a summary, Evidence confidence, `researcherConfirmed: true`, and a nested Reaction payload containing title, reaction outcome, observed and system-availability times, optional conditions and targets, plus at least one structural reactant and product. One transaction creates the Evidence, RDKit-encoded Reaction, immutable result receipt, hypothesis update, and Research Replay event. Repeating the same submission key is idempotent; attempting a different result for a completed experiment returns `409`. No dataset snapshot or model run is created automatically.
