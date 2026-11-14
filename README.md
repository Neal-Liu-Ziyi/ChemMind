# ChemMind V3 — Chemistry Research Workspace

**Current product release: V3.0.** Chat-first research, attachments and shared project memory.

The default interface is now chat: create a project with just a name, ask chemistry
questions, attach papers/images/data, and run literature research in the background.
The sidebar contains conversations for the selected project. Files and outputs
open beside the chat, together with versioned project memory. Program and Project
selectors remain visible; internal workflow controls are under Advanced.
New projects offer skippable chat guidance that collects the question, objects,
conditions, goals and optional hypotheses into a shared research-brief draft.
Unknowns can remain open; Start literature research runs from the current brief.
Projects and custom Programs can be deleted directly with one confirmation and
restored from the recycle bin; no prior archive or typed name is required.
Research activity lists actual Project tasks, recorded stages, model requests,
sources, timing and end reasons. Existing multi-agent Runs remain in Advanced details.
See [V3 chat workspace](docs/chat-workspace.md) for behavior, limits, and deployment,
[Development roadmap](docs/development-roadmap.md) for delivery status, and
[Agent architecture](docs/agent架构.md) for the V3 design and retained V2 kernel.

ChemMind is an evidence-driven closed-loop prototype for chemical reaction research. The current version uses clearly labeled simulated public sandbox data to validate this workflow:

1. Aggregate literature, successful experiments, failed experiments, and unknowns.
2. Maintain competing reaction hypotheses.
3. Generate and rank candidates for the next experiment.
4. Let researchers approve or defer experiments.
5. Ingest experimental results and update hypotheses.
6. Preserve a complete research event trail.

## First-time Setup

Prerequisites: Node.js 20+ and Docker Engine or Docker Desktop. macOS uses Miniforge for PaddleOCR; Linux uses the system `python3-venv` package and additionally requires Bubblewrap.

Run the idempotent setup once on a new computer:

```bash
./setup-auto-r.sh
```

Use `./setup-auto-r.sh --check` for a read-only prerequisite and path check. Setup
creates a managed PaddleOCR environment under `/Users/Shared/AutoR` on macOS or `/opt/auto-r` on Linux, keeps fixed OCR models under that managed root, runs `npm ci`, starts PostgreSQL and
updates only non-secret local runtime paths in the ignored `.env`. Node, Docker,
Ollama and Keychain remain separately managed services. Installed Model, online
literature, dense retrieval, PaddleOCR and bounded Python Worker adapters are
enabled on first setup; exact held-out Sets, deployment decisions, permissions,
source review and researcher approval still gate every consequential use.

## Start Locally

Start or restart the complete local workbench from the repository root:

```bash
./start-auto-r.sh
```

The script starts PostgreSQL 16 through Docker Compose, safely restarts only a previously confirmed ChemMind process, runs database migrations, and starts the API and web workbench on the same local server.

After startup, open `http://localhost:4173/`. The server redirects to the complete
React V3 research workspace, served under the compatible `/v2/` URL prefix. The retired static V1 surface remains available only at
`http://localhost:4173/v1/` as an explicit rollback aid.

The browser and API use port `4173`. PostgreSQL listens only on `127.0.0.1:54329`.
Stop the complete local workbench with:

```bash
./stop-auto-r.sh
```

This stops every confirmed ChemMind web/API process from this workspace and the PostgreSQL container without deleting the PostgreSQL data volume or uploaded research files. The next `./start-auto-r.sh` resumes the same local data.

### Local credential-file fallback

Each researcher should use a separate key for the configured OpenAI-compatible
Provider. On macOS, Keychain remains
the preferred credential source. When the configured Keychain item is missing,
`start-auto-r.sh` can read these ignored, local-only files from the repository root:

- `openai_key.txt` for the configured OpenAI-compatible Provider key;
- `google_scholar_key.txt` for a SerpApi key used by its Google Scholar engine;
- `googla_scholar_key.txt` is accepted only as a compatibility spelling.

Each file must be a regular non-symlink file with exactly one non-empty line. The
startup script changes its permissions to `600`, loads the value only into the
server process, and never prints the value. Do not put keys in source
code, screenshots, chat, or Git. If the Provider URL or model is otherwise unset,
this fallback uses the shared ChemMind defaults `https://model-provider.invalid` and
`gpt-5.6-terra`; each researcher supplies only their own key.

The frontend Settings dialog also provides **Model API**: enter the exact HTTPS
base URL (including `/v1` only when required), model name and an optional new key.
Saving atomically updates the ignored local `.env` with owner-only permissions;
the API never returns the key. A blank key retains the current credential, while
a changed URL requires a newly entered key. Existing environment, Keychain and
`openai_key.txt` credentials remain supported. Saved settings take effect after
restarting the service; explicit inherited environment overrides still take
precedence. Connection checking sends one short `/responses` request using the
selected model and key, with a 512-token output cap and a 60-second timeout.
It refuses redirects and passes only when a completed response contains the exact
structured chat-adapter probe. The successful endpoint/model binding is recorded
in the same provider evaluation registry used by Conversation Supervisor routing.
Plain assistant text, HTTP success or a model list alone is insufficient. The UI
distinguishes chat-ready settings from unsaved or not-yet-restarted settings;
a failed verification-record write cannot report chat readiness. This check may incur
small provider usage charges and never sends research content. The settings routes require researcher
authentication and same-origin JSON writes. They configure this local workspace,
not separate per-user providers in a shared deployment.

Create the empty files, restrict them, then open them in a local text editor and
paste one key into each file:

```bash
touch openai_key.txt google_scholar_key.txt
chmod 600 openai_key.txt google_scholar_key.txt
open -e openai_key.txt
open -e google_scholar_key.txt
```

Google Scholar access in ChemMind is supplied by the third-party SerpApi
`google_scholar` engine, not by an official Google Scholar API. After first startup,
Research Workspace still requires the one-time evaluated Provider and enhanced
scholarly-search activation before ordinary research use.

You can run `npm start` only when PostgreSQL is already available. Run automated tests with:

```bash
npm test
npm run test:integration
npm run test:pgvector
```

## Optional Exact pgvector Index

The normal `./start-auto-r.sh` path continues to use `postgres:16-alpine` on port 54329 and the immutable `DOUBLE PRECISION[]` Embedding ledger. pgvector is an optional local derivative store, not a database migration or replacement.

Start and stop its separate container on `127.0.0.1:54330` with:

```bash
npm run vector-db:start
npm run vector-db:stop
```

Copy the pgvector settings from `.env.example` into the ignored local `.env` only when evaluating the adapter. Agent Team then exposes separate researcher-confirmed Prepare, Build, Parity and Activate/Deactivate actions. The adapter stores no Memory content or credentials, accepts only a literal loopback PostgreSQL URL, and falls back to the authoritative array-exact ranking whenever Profile, Build, Parity, ACL, invalidation or snapshot bindings drift.

## Governed Online Literature

Online literature discovery is enabled after first-time setup. It queries ChemRxiv, Crossref and
OpenAlex for DOI-bound scholarly metadata and can resolve legal open-access
locations through Unpaywall when an email reference is configured in the local
Keychain Vault. ChemRxiv records are explicitly labelled as preprints that have
not undergone peer review. ChemMind records their item licence and uses an exact
official PDF asset only when the provider exposes one.
The researcher confirms the public-query boundary once for each new Research
Plan. After that necessary privacy gate, the Project Autopilot Policy can run
bounded scholarly discovery without asking the researcher to select providers,
RAG channels or each individual low-risk step. Private or unpublished chemistry
is rejected at this boundary.

Agent Team requires two distinct passing held-out Cases and an exact-hash
researcher deployment decision for both the Tool and its Skill before the
network action becomes available. Search results are metadata Candidates, not
Evidence and not proof that full text was read. A selected Candidate can be
acquired automatically only when it exposes an exact HTTPS PDF with an approved
open licence such as CC BY. The PDF is then hashed and processed through the
existing Program Literature ingestion; Source Span extraction, Citation review
and scientific approval remain separate later gates.

The v2 scholarly Adapter retries bounded `429`/`5xx` failures and records each
Provider independently. A rate-limited Provider cannot erase results returned by
another selected source, while held-out deployment evaluation still fails when a
required Provider is missing.

Set only the feature flag in the ignored `.env` when evaluating this path:

```text
AUTO_R_ENABLE_ONLINE_LITERATURE=true
```

Optional OpenAlex API keys and the Unpaywall contact email are stored under the
Keychain service named by `AUTO_R_TOOL_VAULT_KEYCHAIN_SERVICE`. `.env` contains
only opaque `vault://namespace/account` references. A Model Provider credential
does not grant journal subscription or publisher full-text rights.

## Backend Worker Boundary

ChemMind uses a Node.js control plane and isolated Python computation Workers.
React calls only the Node REST API. Run state, permissions, Capability Tokens,
Context, Memory, verification, approval and PostgreSQL writes remain in Node.
Python Workers receive bounded `worker-protocol-v1` envelopes and return
structured draft results without database, network or formal-record authority.

The first `services/chemistry-worker` slice supports only health and Reaction
input auditing. It does not yet provide Python RDKit or model inference. The
Python ProcessSandbox transport and Invocation ledger are implemented, but
runtime remains disabled until the target host passes `./verify-python-worker-sandbox.sh`
and produces a current source/runtime-bound attestation.

The first connected Worker action is Reaction Input Audit in the V2 Agent Team.
It checks whether researcher-supplied Reactant/Product inputs contain the
required structural fields, then returns a Review Draft. It does not run Python
RDKit, validate chemical meaning, or write a Reaction record. The Python Worker
feature flag remains off by default.

Agent Role Prompts are short versioned contracts rather than application state.
The Prompt Linter checks required sections, duplicate instructions, copied Tool
Schema or credential-like content, Action syntax and allowed/forbidden conflicts.
Fixed Role Evaluations bind the complete Prompt plus permission contract hash.
Rollout and rollback are append-only researcher decisions; new Runs pin the
effective Role versions while existing Runs never drift.

Scoped Memory uses immutable items plus append-only lifecycle Events. Researcher
actions can expire, archive or revoke a Memory without deleting its history.
Configured expiration is recorded automatically, and terminal Memory is removed
from future grants, retrieval and Context assembly. Promotion creates one active
successor and marks the Candidate superseded; scientific records remain the
authority.

Agentic RAG can run up to three bounded retrieval rounds. After every round, the Harness records Fusion and independent Verification, evaluates evidence/source/channel coverage and cumulative budgets, and either completes, stops, or applies a deterministic query revision under the same Plan and verification criteria. No-progress, unsafe, repeated-query, budget and maximum-round conditions stop automatically; each Round remains visible in Agent Team.

Every new Model or Worker execution uses `context-manifest-v2`. Four Role Context Contracts fix layer order, Memory/source scope, cutoff, trust/taint, token limits, output binding and cache identity. Model Context is rechecked before Provider routing or credentials; Python and Agentic Workers receive typed Handoffs and passing Context Evaluations before execution. Agent Team reports Contract/Evaluation counts and per-Run hashes without exposing credentials or hidden reasoning.

Context Playbook adaptation is held-out and reversible. Run-end Reflector lessons remain candidate Deltas; conflict/Context-Collapse checks and at least two held-out evaluations must pass before researcher-confirmed application. Harmful negative transfer can isolate and roll back an Item without deleting history, and new Context cache identities automatically exclude deprecated Items. Agent Team exposes the full Case, Set, Apply and Rollback audit.

Program Experience applies the same standard across Projects. Programs requires a de-identification/generalization audit and passing evaluation on at least two non-source Projects before activation. Later negative transfer can deprecate and roll back the Item without rewriting past Context or scientific records. Program Experience stores reusable process guidance only; chemistry facts remain in Evidence, Reactions, Knowledge Returns and Landscape.

Entropy governance runs at Workflow approval and Completion boundaries. ChemMind
rebuilds current residue from Capability/Skill, Sandbox, Token, Team branch,
Recovery Job and Security Event ledgers, while preserving unresolved manual
findings. Agent Team shows the exact Audit and requires researcher confirmation
before a category-allowed release, revoke, destroy, cancel or non-destructive
isolation action. Every cleanup has an append-only idempotent receipt and a
follow-up Audit; Completion cannot pass while the latest Audit still requires
review. Avoidable Human Intervention gaps create evaluated candidate Context
Deltas only and never change the Playbook or scientific records automatically.

Completed Runs can be exported from Agent Team as thirteen deterministic
Episode JSON/JSONL files. ChemMind rebuilds them from immutable ledgers, excludes
Prompt, credentials, raw Tool/Model/Worker payloads, Memory/Context bodies and
hidden reasoning, enforces a 50 MB limit, and verifies every file hash again on
download. Export receipts are append-only; browser responses never expose the
local storage path or idempotency key.

Model Provider fallback remains deny-by-default. It is available only inside a
durable Recovery Scheduler execution for the latest researcher-accepted
`retry-provider` Attempt, and only between evaluated compatible Profiles in the
same fallback group. Every Profile gets an independent Circuit permit and
append-only started/terminal Attempt Events. Context, Schema, Tools and token
budget cannot change between attempts, and non-transient Model/Harness failures
never switch Provider. The current local configuration has one general Model
Profile, so no real fallback occurs until another evaluated adapter is added.

OpenAI-compatible Responses and Anthropic Messages use independent default-off
Adapters and credential sources. A fixed non-research structured-output Probe
stores only hashes and usage, promoting an enabled unverified Profile only to
`limited`; it does not establish scientific quality. Profile state changes are
immutable versions: v1 disabled, v2 enabled/unverified, v3 evaluated.

An optional local Molecular Transformer Adapter supports forward product
prediction only. It accepts canonical reactants/reagents at a credential-free
literal `127.0.0.1` endpoint, revalidates every predicted product with RDKit,
and remains draft-only. Two distinct held-out Cases with zero invalid products
must pass before ordinary predictions are available. Explicit reaction SMARTS
can match both reaction sides, but ChemMind performs no atom mapping or inferred
reaction-center/causal claim.

The mode-aware Workflow controller advances at most one safe step per confirmed
request at the low-level API. Conversation uses the bounded multi-step wrapper to
continue consecutive plan, local literature retrieval, Evidence Draft and
Research Draft actions until the next approval, experiment-design,
experiment-execution, formal-result, blocked or terminal boundary. It never
approves a Draft or crosses researcher authority. Replay-only held-out process
evaluation requires two passing zero-call Cases for each of reaction
optimization, reaction discovery and mechanism before the three-mode Set passes.

Migration 108 adds a model-assisted Experiment Design Generator behind a
separate six-Case held-out gate: two Cases each for optimization, discovery and
mechanism. Its strict Schema requires one changed variable, baseline/test values,
fixed variables, controls, measurement, expected and falsifying outcomes,
rationale, exact approved Source Spans, safety boundaries, stop conditions,
mode-specific discrimination, explicit unknowns and `researcher-only`
execution. Independent Verification rejects source drift, missing controls,
structure inference or authority claims. A passing output becomes the existing
`experiment-proposal` Candidate and still requires researcher approval. After a
researcher records the real experiment result, ChemMind may immediately create a
deterministic Result Analysis Candidate and pauses for its review.

Before authorized Memory enters model Context, ChemMind now creates a replayable
Memory Manifest. A soft Memory budget estimates additional model API input
tokens. Overflow is not silently truncated: the researcher can accept the
bounded selection, increase the soft budget within the hard Context limit,
include named Memory items, or cancel. No model call or API token consumption
occurs before that decision. Absolute Context and safety reserves remain hard
limits.

Memory relationships are stored in a separate append-only ledger. Researchers
can confirm source-grounded support, contradiction and derivation edges, while
versioned promotion creates supersession lineage automatically. Memory Manifest
v3 pins lexical/dense ranking provenance before that graph and must carry required opposing or superseded context with a
selected Memory. Relationship soft-budget overflow pauses before model use; if
the required context cannot fit the hard limit, the request can only be
cancelled and split into a smaller Context.

Dense Memory retrieval now has an evaluation-only foundation. Immutable
Embedding Profiles, vectors, lifecycle invalidations and evaluation results are
stored in PostgreSQL with exact content and vector hashes. The setup-enabled Ollama
Adapter follows `POST /api/embed`, sends `truncate: false`, and rejects
secret-like or malformed input/output. Memory Manifest v3 always records a
hash-only lexical ranking when a retrieval query is available. Dense candidates
can join RRF only when both local feature flags are enabled, one exact
model/dimension Profile has researcher approval, and the same Profile has a
passing Set built from at least two distinct held-out queries.
The current PostgreSQL array storage is bounded; pgvector indexing is a later
migration after the target Profile dimension is stable. Runtime performs a
read-only extension capability check and reports `postgresql-array-exact` until
pgvector is available, installed and passes exact ranking/ACL/invalidation
parity; it never installs the extension or changes the Docker image.

Embedding Profile approval is a separate append-only researcher decision bound
to the exact Profile version, passing Evaluation ID, Profile/Evaluation hashes
and full model manifest digest. A previous evaluation cannot approve a changed
model or dimension, and one Profile version cannot receive a second terminal
decision. Local Ollama configuration remains in ignored `.env`; both
`AUTO_R_ENABLE_OLLAMA_EMBEDDINGS` and
`AUTO_R_ENABLE_DENSE_MANIFEST_SELECTION` default to `true` after setup. Dense
results still require an exact approved Profile and passing held-out Set;
otherwise the authoritative lexical/array-exact path remains in use.

The Agent Team can register the configured loopback Ollama model as an
evaluation-only Profile. Registration pins the installed manifest digest and
verifies one fixed non-research probe; it cannot accept an external host, embed
Project content, approve the Profile, or enable dense retrieval. Evaluation is
a separate next action.

For a real comparison, a researcher can later run a bounded Evaluation from an
approved Run. The Harness rechecks Memory authorization and cutoff, batches the
query with canonical Memory inputs through the pinned local Ollama Profile, and
records only vector/input hashes, IDs, rankings and metrics. It compares the
lexical baseline with dense cosine retrieval, but never approves the Profile or
changes either production feature flag.

Researchers can define reusable calibration or held-out embedding cases and
run an immutable Evaluation Set. The Set records quality thresholds and
dense-versus-lexical metrics, but Profile Approval remains a separate explicit
decision. When production selection is explicitly enabled, the Manifest stores
only query/fusion hashes and rank/channel/Profile/Approval/Embedding references,
never raw query text, vectors or duplicated Memory content. Context load
revalidates authorization, lifecycle, cutoff, relationships, Profile approval
and Embedding invalidation.

The V2 Graph foundation stores source-grounded chemistry nodes and relations in
PostgreSQL and exposes bounded Run-scoped neighborhood queries. Graph records
are immutable, researcher-confirmed and tied to Program/Project/cutoff and
provenance references. Query audits retain returned node/edge IDs and a snapshot
hash. Deterministic Projection now maps provenance-bearing Evidence, Reaction,
Hypothesis, Experiment Result, molecule and Memory records; records without
source refs are skipped and replay is idempotent. Graph+Vector fusion remains a
later gate; Graph data never grants permissions or overrides scientific
verification.
See `docs/worker-protocol.md`.

## Appearance And Local Data

Use the gear button at the upper right to open `Settings`. The V3 shell offers English and Simplified Chinese and a separate conversation-language preference: `Auto` follows the latest researcher message, while `中文` and `English` force one reply language. Online literature discovery remains global and English-only. Project names, recorded messages, paper titles, quotations, chemical notation and units retain their original form. Some retained Advanced panels still include technical English. `Standard`, `Comfortable`, and `Large` text apply immediately and are remembered by the browser; `Comfortable` is the default. Settings also reports storage/service status and provides local storage maintenance tools.

## V3 Research Chat And Project Memory

V3 uses the existing `/v2/` prefix for compatibility. `/` redirects there; `/v2/` and `/v2/workspace` open the primary chat. `/v2/conversation` and `/v2/workflow` redirect to that same chat. `/v2/dashboard` contains Command Center; `/v2/overview` redirects to the default chat. The sidebar shows only the current Project's conversations. The top bar always exposes Program → Project selection, including on small screens. Advanced contains the existing research-management routes; there is no second Research Workspace conversation entry.

Create a Project with just its name, then ask a question or attach PDF, image or data files. Ordinary Q&A needs no Research Brief. Literature research uses configured discovery providers, eligible project literature retrieval and bounded reading; reports distinguish metadata, full-text excerpts, user data and hypotheses. Project memory records goals, constraints, experiments, failures, open questions and decisions across conversations, with source links and revision history. The Memory panel supports confirmation, correction, resolution and deactivation. Program-level reuse carries conditional summaries rather than another project's raw conversation.

The chat coordinator and its shared notes are separate from the existing governed Agent Memory/Context Manifest/Playbook path. Chat does not automatically invoke every Graph/structure/Agentic channel, perform a physical experiment or promote a report to formal scientific Evidence. See [the V3 implementation guide](docs/chat-workspace.md) for current limits and [the roadmap](docs/development-roadmap.md) for local acceptance versus target-server rollout.

### Retained V2 Research Kernel And Historical Workflow

The following describes the Brief/Run-oriented kernel and its historical Workspace design, not prerequisites for ordinary V3 chat. Its versioned records remain available through Advanced; the former three-pane chat UI has been superseded. Automatic handoff from the new chat into every formal workflow action is not yet complete.

Research Conversation is a persistent multi-turn Research Supervisor surface. Its exact Schema distinguishes greeting, insufficient information, research-ready, out-of-scope and active-workflow follow-up. Each message carries a validated `auto|zh|en` conversation-language preference. `Auto` resolves deterministically from the latest researcher message, and the resolved rule enters the Supervisor Context hash, model metadata and verification audit. The configured model may ask bounded clarification questions; only a verified `research-ready` output creates an editable Brief Candidate, never a formal Brief or Run. The exact Supervisor Profile and eight-Case held-out Set, including Chinese and English turns, active-context greeting and workflow follow-up, require researcher activation. Brief approval creates the exact Brief-bound Run and deterministic Task Plan; a later gate reviews the Plan and a separate public-safe scholarly query. Conversation messages, Supervisor turns, routing/model hashes, verification and state transitions are append-only and never store hidden reasoning or grant scientific authority. While a Conversation Brief Candidate is active, Research Workspace is the single editing source; the standalone Research Brief page shows that same boundary and links back instead of creating a competing draft. Before Run creation, a researcher may reclassify the Supervisor's suggested mode with an explicit reason; the selected mode, old mode and reason are recorded in the approval event and bind the Workflow.

Brief approval also freezes `research-query-plan-v2` and `project-autopilot-policy-v1`. The evaluated Query Planner Model proposes three bounded public queries (direct prior art, analog expansion and negative evidence); an independent Verifier checks explicit chemistry-term preservation, distinctness, DLP and zero invented structures, with deterministic fallback on any failure. One public-query privacy gate releases all three through one v3 Tool invocation, which deduplicates DOI/title candidates while preserving per-query provider provenance. Autopilot then chooses every currently eligible governed retrieval channel: lexical is always present; Dense Literature requires the Project Profile/two-Case Set/Build/Parity deployment; Graph RAG requires source-grounded Project nodes; structure retrieval requires explicit `SMILES:`/`SMARTS:` input. It performs bounded Agentic rounds, Fusion/independent Verification, exact `Document:pN` Source binding, Source Span-only `gpt-5.6-terra` synthesis, deterministic extraction, verified Draft approval and safe Workflow advance without additional clicks. Clearly open PDFs with an allowlisted licence may be acquired automatically; ambiguous access remains a gate. Literature embeddings use a separate append-only authority and pgvector namespace; scoped Memory embeddings are never presented as document embeddings.

Autopilot stops only at a policy-defined risk boundary: public-query release, ambiguous privacy or licence, credential/provider deployment, budget expansion, formal Evidence/Hypothesis/Reaction promotion, Experiment Proposal approval, laboratory execution, real Result entry, unsafe recovery, explicit researcher stop or terminal completion. Experiment Design may be generated and independently verified automatically, but execution authority stays `researcher-only`. Every automatic or blocked action is written to the append-only decision ledger and appears in Research Progress; low-level retrieval switches and deployment controls are available only under Advanced controls.

Research Workspace shows a live operation indicator immediately after ChemMindesearch starts, including the current provider-search or RAG/verification phase. A zero-candidate scholarly search does not expose an impossible source-acceptance action: the empty review is closed with append-only lineage, the Run returns to its approved planned state, and Harness automatically retries once with compact chemistry keywords from the same approved query. Only if the retry is also empty can the researcher revise the public-safe query for one bounded retry.

`compose.web-research.yaml` provides an optional literal-loopback SearXNG instance for `controlled-web-research-adapter-v1`. Put `SEARXNG_SECRET_KEY` only in ignored `.env`, then use `npm run web-search:start`. The committed settings enable JSON search and bind Docker only to `127.0.0.1:8888`. ChemMind returns metadata-only URL/title/snippet candidates, marks Prompt Injection patterns as tainted, performs no login/cookie/paywall operation, and requires two passing distinct-query held-out Runs plus exact researcher deployment before ordinary Conversation discovery can use the channel.

Google Scholar is available through the optional third-party SerpApi `google_scholar` engine in `discover-online-literature-v3`. Store the SerpApi key in macOS Keychain under the Tool Vault service and set only an opaque `SCHOLARLY_GOOGLE_SCHOLAR_CREDENTIAL_REF=vault://namespace/account` reference in ignored `.env`; the literal key must never enter `.env`, Context, logs or browser state. v3 has its own Tool/Skill evaluation and deployment and returns metadata candidates only. Scholar links, snippets, citation counts and apparent PDF resources do not establish open licence or Evidence authority.

Programs also exposes governed Graph RAG landscape summaries. The researcher selects the private Projects and information cutoff; ChemMind freezes only eligible source-grounded Graph Nodes/Edges, preserves explicit conflicts and unknowns, independently verifies the deterministic inventory, and then requests an exact-hash approval or rejection. Approved summaries do not create or edit Landscape Claims or Opportunities.

Research Brief versions record scope, exclusions, success criteria, resource limits, safety boundaries, approved sources, requested outputs, an information cutoff, status, and change reason. Approval requires explicit researcher confirmation. The configured Model Provider is reported separately from the Agent Harness: a provider may be ready while Agent execution remains unavailable.

Local provider settings belong in the ignored `.env` file. On macOS, OpenAI-compatible and Anthropic keys use separate login Keychain service/account identifiers; `MODELING_AI_API_KEY` and `ANTHROPIC_AI_API_KEY` remain optional process-environment fallbacks for non-macOS deployments. Neither API status nor React receives credential values or Keychain identifiers. The optional Chemistry Model endpoint is credential-free, literal `127.0.0.1`, separately feature-gated and held-out evaluated.

## Agent Runtime Foundation V2

V2 stores short versioned Role Contracts for Research Supervisor, Retrieval Worker, Chemistry Extractor, and Verifier/Auditor. A Prompt Linter checks required sections, token estimates, and permission declarations before Registry synchronization. The first active Workflow is `reaction-optimization-v1`.

An Agent Run can be created only from an exact approved, researcher-confirmed Research Brief version in an active private Project and Program. The deterministic Harness creates a typed planning Step, immutable Task Plan Artifact version, Requirement Ledger, pending Approval Request, Session Events, and append-only Workflow transitions. A researcher may approve or reject the Plan or cancel the Run; there is no generic status-write endpoint.

Agent Team supports bounded production parallelism after Plan approval. The current registry exposes only a local Retrieval Worker using the governed literature Tool Proxy/Sandbox and a Chemistry Extractor using reviewed Source Spans under a no-network Sandbox. Every attempt records Context, Return and resource lineage; an independent Merge Verifier checks source provenance, schemas, conflicts, permissions and DLP. Researchers can cancel active Workers or retry one failed Task with a changed strategy, but successful siblings are not rerun and no Team output writes a formal scientific record.

Run planning does not call the configured model, provision execution resources, load Tools, retrieve literature, publish scientific records, or control equipment. The Agent Team and Review Queue pages expose the real persisted state and label model execution as disconnected.

The runtime security layer includes four versioned Role Permission policies, a path-enforced local SandboxProvider, `inputs/scratch/outputs` boundaries, file count/size/type quotas, traversal and symlink guards, deny-by-default network egress, hashed short-lived non-transferable Capability Tokens and a tested macOS ProcessSandbox boundary. PostgreSQL stores Sandbox/Token metadata and append-only Security Events without raw Tokens or credentials. Production Worker/Tool execution remains explicitly feature-gated.

Agent Team can record a researcher-triggered read-only Environment Observation for a current Run. The server collects only bounded runtime, isolation, Python Worker, Provider Circuit and active-resource summaries, independently verifies exact Run-state binding and zero operational/scientific authority, then appends the result to PostgreSQL. Environment variables, commands, paths, credentials, Tokens, secrets and raw outputs are never accepted as observation input or returned to the browser.

The same dialog shows the Docker-managed PostgreSQL volume, original literature PDF folder, and local service log path. The PDF path can be copied or opened in Finder on macOS. These locations are read-only in the current version because moving the database and source files requires a verified migration rather than a live path edit.

## Project Management

Use the top `Active program` selector first, then choose an active project belonging to that Program. Switching Program changes the available Project choices but never moves an existing Project. If a Program has no active Project, project-level modules stay unavailable until a Project is created or restored.

Open `Programs` to create and manage Chemistry research directions. Open `Projects` to manage workspaces within the current Program.

- The default `Chemistry Research` Program is protected and cannot be archived or deleted.
- A custom Program can be archived only after every active Project in it has been archived. Archiving a Program never changes its Projects or research records.
- Restore the Program before restoring one of its archived Projects.
- Permanent Program deletion is available only when the Program is archived and contains no Projects, Program documents, Landscape claims, or Opportunities. Exact-name confirmation is required.

- The public simulation sandbox is protected. It can be opened or reset, but not archived or deleted.
- Active private projects can be archived. Archived projects remain visible in `Projects`, become read-only, and can be restored later.
- Permanent deletion is available only for archived private projects. The confirmation dialog requires the exact project name and shows how many local records will be removed.

Projects are organized under a Chemistry-first Research Program. The initial `Chemistry Research` Program is created by the database migration, and every new Project is explicitly assigned to the current active Program. PDFs are owned and deduplicated at Program scope; Projects link to those sources without copying bytes or Evidence records.

### Storage Maintenance

The API checks the managed literature folder at startup and exposes `Check Storage Now` in Settings. The check reports unreferenced managed files but preserves every original PDF; it removes only shard folders that are already empty. If PostgreSQL is unavailable or a database-referenced PDF is missing, the check reports failure without deleting anything. A PDF is removed only when the researcher explicitly deletes that exact unreferenced document through its confirmation flow. The Settings dialog shows the latest reference check, preserved unreferenced files, confirmed file cleanup, reclaimed bytes, and any safety error.

## Hypothesis Management V1

Open `Hypotheses` inside an active private project to create testable competing explanations. Every hypothesis starts with an explicit confidence, status, and change reason.

- Revising a hypothesis creates a new immutable version instead of overwriting its history.
- Evidence can be linked once as supporting or opposing, with a required rationale. These relationships are append-only.
- `Retired` hypotheses remain visible in history but do not participate in candidate generation.
- Candidate generation becomes available after the project has at least two non-retired competing hypotheses.
- The public simulation sandbox remains read-only for hypothesis management, but its existing history can be inspected.

## Program Shared Literature V1

Open `Literature` inside an active private Project. The list contains every PDF in the active Program and labels each source as either used by the current Project or available from the Program.

1. `Upload PDF` stores a distinct original once at Program scope and links it to the current Project. SHA-256 reuses an existing Program file instead of copying it.
2. The server extracts reliable text layers with PDF.js and labels the document `Searchable`, `OCR Required`, or `Failed`. A setup-enabled, locally installed PaddleOCR Worker handles only approved `OCR Required` scans after exact Profile evaluation and researcher deployment.
3. Search results show the extracted PDF page and nearby source context.
4. `Open Page` renders the preserved PDF at that page number and highlights the current lexical search phrase using PDF.js text coordinates. Page navigation and zoom remain available; `Open in new tab` opens the unchanged original.
5. `Use in Project` creates an explicit source link. `Create Evidence` then appends a Project-owned Evidence record and a durable Program/PDF/page source span.
6. `Remove from Project` removes only that Project link and is blocked when the Project already has Evidence from the source.
7. `Active` and `Archived` are Program-wide source states. An archived PDF remains searchable and openable, but cannot create new Evidence until it is restored.

The original PDF remains the source of truth. Page text and coordinates are derived records, while confirmed source spans and Evidence content remain immutable. An accidental Evidence record can be permanently deleted only while it has zero downstream references and the researcher explicitly confirms the deletion; the Audit Log retains the event and the Program PDF remains unchanged. Permanent PDF deletion requires zero Project links, zero Evidence references, and exact-title confirmation. Deleting a Project removes its link and Project-owned Evidence but never deletes a Program PDF still used elsewhere. The public simulation sandbox, archived Projects, and archived Programs remain read-only mutation boundaries.

The V2 Literature route keeps lexical PostgreSQL search and immutable PDF/page provenance, and also connects evaluated Hybrid/Graph/Agentic RAG through governed Agent workflows. Scanned PDFs remain `OCR Required` until an exact deployed PaddleOCR Profile produces a passing Run and the researcher approves that Run as a source. OCR text retains page image hashes, coordinates and confidence. Complex document structure may later use a separately evaluated Docling Worker; low-confidence visual interpretation may later use a VLM fallback; molecular structure images require a dedicated OCSR Adapter. None can directly write Evidence, Reaction or SMILES. If the original PDF is missing while derived pages remain, search is retained for recovery but Open Page and new Evidence remain blocked.

## Research Landscape And Opportunity Backlog V1

Open `Landscape` to work at Program scope even when no Project is currently active. Landscape claims record a `Theme`, `Known Result`, `Competing Approach`, `Conflict`, `Gap`, or `Constraint`. Every claim requires at least one supporting or opposing private Evidence record from a Project in the same Program; public simulation Evidence is excluded.

Only an active `Gap` can create an Opportunity. The Opportunity inherits the gap's Evidence relationships by reference and follows the researcher-controlled flow:

```text
Draft -> Under Review -> Prioritized -> Project Created
  \---------- researcher may close before promotion
```

`Create Project` is available only after prioritization. The researcher must define the objective, constraints, success criteria, safety boundaries, stop conditions, and confirm the exact Opportunity title. PostgreSQL then creates the Project and preserves an immutable snapshot of the Opportunity, source gap, Evidence references, and approved Project boundary. No model writes Landscape claims, assigns priority, or creates Projects automatically.

Claims can be corrected through versioned edits. If a Claim already has an Opportunity, its type is fixed and permanent deletion is replaced by retirement; the Opportunity continues to show the source-gap snapshot captured at creation. Draft and Under Review Opportunities can be edited, with Under Review edits returning to Draft. Only unused Claims and dependency-free Draft Opportunities expose permanent deletion. Current cards show the latest content, while field-level changes and confirmed deletions appear as `PROGRAM` records in Research Replay.

Evidence choices use page, summary, and a short Evidence identifier, for example `Page 4 | residual water increased yield | EVD bcbe8f2e`, so records from the same paper and page remain distinguishable without scanning repeated paper titles.

Projects whose Evidence grounds a Program Landscape claim cannot be permanently deleted, and Projects created from an Opportunity retain their origin provenance. Archive remains available as the safe lifecycle action.

## Project Connections

Open `Connections` in V1 or V2 inside an active private Project to preserve continuity across related work in the same Chemistry Program.

- Relationships can be parent, child, follow-up, or parallel. Only active private Projects in the same Program can be connected.
- A researcher may select Evidence, a fixed Hypothesis version, or a Reaction record from the related Project. The target Project stores an immutable reference and rationale; the source record is not copied or rewritten.
- Ending a relationship removes its active status but preserves the relationship history and every inherited reference.
- Observed non-literature Evidence can be returned to the Program after explicit researcher confirmation. A return may also retire a resolved Landscape claim or close an eligible Opportunity.
- Active relationships, inherited provenance, and approved knowledge returns protect dependent Projects from permanent deletion.

The Connections workspace does not merge Projects or automatically inherit all records. Selection and Program-level interpretation remain researcher decisions.

## Reaction Dataset And Chemistry Encoding V1

Open `Reaction Dataset` inside an active private project to append structured reaction records. Each record must reference an existing Evidence Ledger entry from the same project, so a row used for later modeling retains its scientific source.

Use `Edit` on a Reaction card to correct accidental input. The Dataset and CSV show only the corrected current record, while Research Replay records which fields changed; the database retains the superseded source internally for reproducibility.

- Components are stored by role: reactant, product, reagent, catalyst, ligand, base, additive, or solvent.
- At least one reactant and one product are required, and both require a SMILES value.
- Conditions and outcomes include temperature, duration, yield, selectivity, and success, failure, inconclusive, or unknown status.
- Reaction records and their components are append-only and retain separate observation and system-availability timestamps.
- New reactions are parsed locally with RDKit. The original SMILES remains immutable; canonical SMILES, selected molecular descriptors, a Morgan radius-2 2048-bit fingerprint, validation status, encoding profile, and exact RDKit version are stored as separate append-only derived records.
- `Encode Existing` applies the same deterministic profile to older unvalidated Reaction records. An invalid SMILES is retained with an explicit error and never receives a canonical reaction representation.
- `Export CSV` creates one modeling-oriented row per reaction with raw and canonical reaction SMILES, source Evidence, encoding provenance, descriptors, and fingerprints.
- V1 preserves charge, isotope, stereochemistry, and multi-fragment structures. It does not silently remove salts, neutralize charges, normalize tautomers, infer missing structures, atom-map reactions, or run safety checks. Reaction entry itself never triggers model training.

## Experiment Feedback Loop V1

After a researcher approves a candidate, `Experiment Decisions` exposes `Record Result`. The confirmation form records separately whether the Reaction succeeded and whether the observation supports, contradicts, or is inconclusive for the target Hypothesis. It also captures structures, conditions, yield/selectivity, observed and system-availability times, summary, and Evidence confidence.

One PostgreSQL transaction creates the Evidence record, structured RDKit-encoded Reaction, immutable result receipt, hypothesis update, and Research Replay event. Submission keys make retries idempotent, and a completed experiment rejects a conflicting second result. The receipt preserves the candidate, approved experiment, target hypothesis, decision information cutoff, and any applicable frozen snapshot or model-run provenance.

Approval and feedback do not control laboratory equipment. The researcher performs or coordinates the experiment outside ChemMind and confirms the observation. Dataset snapshots and Baseline ML retraining remain separate explicit actions; new results never rewrite or automatically retrain an existing model.

## Modeling Dataset V1

Open `Modeling Dataset` after validating structured Reactions. Choose an explicit prediction target (`Yield (%)` or `Outcome class`), an information cutoff, and a held-out test fraction. `Preview` shows every source revision, whether it is included or excluded, the reason for every exclusion, and its train/test assignment before anything is saved.

- Only Reaction revisions, source Evidence, and RDKit encodings available at the selected cutoff can enter the feature rows.
- Invalid or missing structures, missing targets, future information, and already superseded revisions remain visible as explicit exclusions.
- Identical canonical reactions stay in one partition. The newest chemistry groups become the test partition; one-group datasets remain train-only and are clearly marked as insufficient for evaluation.
- `Freeze Snapshot` requires researcher confirmation and stores immutable snapshot metadata, rows, targets, features, split assignments, and provenance in PostgreSQL. Later Reaction corrections do not rewrite a frozen snapshot.
- `Inspect` reloads the exact frozen rows, and `Export CSV` exports that version rather than rebuilding from current state.

Modeling Dataset V1 prepares auditable training data only. It does not train a model, calculate predictive metrics, rank experiments, or recommend laboratory work.

## Baseline ML V1

The `Baseline Model Runs` section appears below Modeling Dataset. Select one frozen snapshot and run `Check Readiness` before training. The gate requires an immutable snapshot, a real held-out partition, at least 8 training rows and 3 test rows, consistent finite features, and adequate target coverage.

- Yield snapshots use deterministic ridge regression and report MAE, RMSE, and R-squared against a training-mean comparator.
- Outcome snapshots use deterministic multinomial logistic regression and report accuracy, macro F1, and log loss against a training-majority comparator.
- Every completed run is immutable and records the exact snapshot, feature and evaluation profiles, algorithm version, parameters, random seed, readiness checks, train/test metrics, deterministic bootstrap uncertainty, diagnostics, model artifact, and row-level predictions.
- PostgreSQL and Research Replay retain the completed run. A later source correction, snapshot, parameter change, or retraining request creates a new record rather than rewriting the old one.

Baseline ML is a transparent local evaluation tool. It does not rank candidate experiments, authorize laboratory work, create Evidence, or act as an AI Agent. Small or unsuitable datasets are blocked rather than producing a misleading model.

## Monorepo Architecture

- `apps/web`: browser interface. The static HTML entry is in `public`; browser JavaScript and CSS source are in `src`.
- `apps/api`: Node.js REST API, PostgreSQL migrations, services, and repositories.
- `apps/agent`: planned model and tool orchestration boundary. No AI agent is connected yet.
- `packages/research-core`: deterministic evidence, hypothesis, candidate, Opportunity transition, origin-snapshot, and research-cycle logic.
- `packages/chemistry`: deterministic RDKit parsing, canonical structure encoding, descriptors, and fingerprints. Safety rules remain planned.
- `packages/modeling`: deterministic, leakage-aware feature/target snapshots plus transparent ridge-regression and multinomial-logistic baselines.
- `packages/contracts`: shared project, evidence, hypothesis, reaction, literature, modeling-snapshot, and baseline-run validation contracts.
- `data/fixtures`: version-controlled simulated public seed data.
- `runtime`: ignored uploads, logs, generated outputs, and hash-verified Episode exports. Database data lives in a local Docker volume.
- `docs`: architecture, API, and research-method documentation.
- `scripts`: local development and migration utilities.
- `tests`: cross-application integration and end-to-end tests.

See `docs/architecture.md` for ownership boundaries and the current request flow. See `docs/development-roadmap.md` for the live module order, current milestone, completion gates, and planned capability boundaries.

## Current Boundaries

- Reaction names, conditions, and results in the sandbox are simulated and do not constitute real chemical findings.
- PostgreSQL now stores private projects, lifecycle status, immutable Evidence content with guarded zero-reference mistake deletion, versioned hypotheses, structured reaction records, immutable experiment result receipts, immutable modeling dataset snapshots, immutable baseline model runs, Program literature, Landscape claims, Opportunity review history, immutable promotion snapshots, Project relationships, inherited record references, approved knowledge returns, provenance timestamps, and audit events.
- V3 chat can call the configured evaluated Model Provider, scholarly metadata/PDF adapters and eligible literature retrieval. The retained governed kernel has its own Project Autopilot Policy and formal workflow contracts. Neither path controls laboratory equipment or creates a real observation from a model prediction. Chat notes and reports remain distinct from formal Evidence.
- Unpublished data belongs in a private project, not in the public simulation sandbox.
- Cross-project inheritance is explicit and reference-only; the platform does not merge Project ledgers or silently propagate later source changes. Hypothesis inheritance is pinned to the selected version.
- The candidate generator is deterministic and requires at least two non-retired hypotheses; it is not an AI agent.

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
  chemistry/            RDKit validation and molecular feature generation
  modeling/             Immutable dataset snapshots and transparent baseline ML
  contracts/            Shared input contracts and validation
data/fixtures/          Public simulated seed data
runtime/                Ignored uploads, logs, outputs, and Episode exports
docs/                   Architecture and research documentation
scripts/                Local operational scripts
tests/                  Cross-module tests
```
