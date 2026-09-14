# V3 Chat Workspace

**Product release:** V3.0 · **Updated:** 2026-09-08. The existing `/v2/` URL prefix remains compatible; product and internal protocol versions are independent. See [Agent architecture](agent架构.md) and [Development roadmap](development-roadmap.md) for the execution boundaries and current delivery status.

The default workspace is now a research conversation. Create a project with a
name, then describe the research question in chat. No research brief is required
for ordinary Q&A. The header always shows the current Program and Project,
including on small screens. Changing Program updates the available Projects and
clears the previous conversation selection. The sidebar shows only
conversations belonging to the selected project. New conversations share project
files while keeping their message histories separate. Existing conversation
messages remain visible without opening a disclosure panel.
The former `/workflow` conversation route redirects to the main chat; Advanced
no longer offers a second Research Workspace chat entry.

Requests such as “只看上一条回答的第二篇” now resolve the paper from that
answer's citation order and retain its identity for retries. The answer shows
“本轮文献范围” with selected titles and exclusions. New imports do not expand a
saved scope, and unavailable papers are not replaced with another paper.
Unresolved references ask for clarification; an explicitly empty scope performs
no paper retrieval. When papers and CSV/data/images are used together, data
inputs remain available for comparison while only the selected papers enter
literature retrieval. Earlier data attachments also pass through intent/file
selection instead of being silently dropped by the paper-only shortcut.
Neither selecting a paper nor reading a few excerpts means its full text has
been read, and user data are not automatically registered as project measurements.

## Guided project setup

A new project's first chat shows a skippable setup card. Researchers describe the
question and desired outcome, then supply objects, conditions, prior work, constraints,
success criteria and optional hypotheses conversationally. Guided replies acknowledge
what changed and ask at most two useful unanswered questions; an explicit unknown
does not require an invented value. Several fields can be supplied in one message.
Model hypotheses and research-mode classification are labelled suggestions.

Guidance now explicitly progresses through research question/goal, objects,
conditions plus prior work/results, and optional hypotheses/constraints/evaluation,
then brief review. The card shows the current step and which sections are already
organized. Supplied values and explicit “none yet” or “not yet known” answers count
as addressed for initial setup; the assistant does not keep asking more detailed
parameters from those same fields before proceeding. Bulk messages skip covered
fields. A question can still be clarified over several messages, and users can
revise an earlier value without resetting the whole outline.

Default guided replies proactively ask concrete missing questions instead of
simply stating that information is missing and recommending research. A summary-only
reply receives a deterministic next-step question fallback. After actual persistence,
the reply displays a save receipt naming the fields written to the draft and the
next stage. “Not yet known — next” sets only the current stage's missing fields to
unknown, preserving provided values, and stores a new outline/memory version.
“Continue setup” resumes the interview; “Start research directly” remains available
once a question/goal is known. Describing language or search-scope constraints does
not itself dispatch research. Explicit research commands still bypass setup.
Natural requests such as “我们继续完善简报”, “接着填简报” and “先把简报弄完”
resume setup even after it was paused or a prior research task completed. Brief-work
intent takes priority over historical research context; planner-proposed search
queries are cleared in guided mode and cannot dispatch online discovery. Negated
brief work followed by an explicit research command still starts research.

The initial model call now performs semantic intent classification as well as
planning. It returns brief setup, ordinary answer, material/data analysis, task
status or literature research, plus a none/project/online retrieval scope and an
exact supporting quote from the latest message. Project brief, shared memory and
recent conversation resolve references such as “this project” or “continue”. A
guided project is a default context, not a rule that prevents a new research request.
Explicit UI modes, deferred/no-search instructions and the Web toggle still constrain
execution. No separate model request is added just for intent classification.
The function catalog describes each supported action and its required context. The
planner first fills those requirements from existing project information; missing
research topics or analysis materials produce a focused clarification before execution.
Optional experimental parameters do not become mandatory search parameters.

This follows the client-tool round trip described in the [Claude tool-use overview](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview): model selection,
application execution, then an answer grounded in the returned result. Auto R uses
its provider-neutral structured planner and existing handlers; this change does not
switch providers or introduce a general-purpose native tool-calling loop.

Every new answer stores a workflow-owned search receipt: actual online attempts and
successful rounds, project lookups, queries/providers and pages read. Planned queries
do not count as completed searches. The receipt supplies the answer's visible search
status and each model call's execution facts. Unsupported search/full-text claims
receive one source-bound prose repair; repeated detectable claims are removed while
the useful answer is retained. Search failures and local-only research are stated
explicitly. Historical answers without receipts are not retroactively relabelled.

Setup state belongs to the Project, not the conversation. “Chat freely” pauses it;
“Continue setup in chat” resumes it. Existing projects with messages or formal briefs
are not forced through onboarding on upgrade. Ordinary questions can still be answered,
and an explicit research request or “Start literature research” starts a real durable
research Job. A question or objective is enough to start; incomplete lab conditions
do not block literature exploration. The Web toggle still controls external discovery.

The chat Brief panel and the Research Brief route use the same project outline and
field editing/history API. Migration 121 persists its state, fields, sources, revisions
and chat purpose. Once an objective/question and classified mode are known, supplied
fields are also projected transactionally into the existing `research_briefs` and
`research_brief_versions` as an unapproved, harness-authored draft, and the Project
objective is updated. Unknown success criteria, laboratory boundaries and approved
sources are not fabricated. Operational draft resource defaults are system values,
not user-supplied experimental conditions. No formal Run is created or approved by
the Start research button.

Linked project-memory entries synchronize with brief corrections in both directions.
Version checks and the final Job lease prevent stale/cancelled turns from overwriting
new input. Approved, externally revised or active-Run-bound formal briefs remain fixed;
the evolving outline is retained with a visible synchronization notice in that case.
The current source binding checks quotes from user text, supplied data or PDF pages;
it does not establish scientific truth or automatically validate structures in images.

## Delete and restore

Programs and Projects now offer Delete directly in both active and archived lists.
One confirmation moves the selected item to the recycle bin; typing its name and
archiving it first are not required. Deleting a custom Program also moves its
non-deleted Projects in one transaction. The default Chemistry Program and public
simulation Project remain protected.

The recycle bin is available near the top of both management pages. Restore returns
items to their previous active/archived state; a Program restores only Projects
included in that same deletion batch. A Project removed independently beforehand
stays in the recycle bin. Restore the parent Program before restoring its children.
Chat and queued recovery tasks are cancelled, and restoring does not restart them.

Migration 122 records deletion metadata and prior lifecycle state. Normal selectors
exclude recycled items. Original files, model-call ledgers, memory versions and
scientific references are retained, so daily deletion does not invoke append-only
cascade triggers or remove evidence used elsewhere. This is recoverable deletion,
not disk erasure; no automatic recycle-bin purge is enabled. Legacy permanent DELETE
API contracts remain separate and are no longer used by the V3 Delete buttons.

The composer accepts PDF, PNG, JPEG, WebP, TXT, Markdown, CSV and TSV files through
the attachment button, drag and drop, or pasted images. Originals are retained;
image previews are decoded, normalized and resized before model use. PDFs reuse
the existing Program library with an explicit Project link. Files are available
in the Project files panel and can be attached again in later messages. Archive
hides a file from new selections while preserving earlier message references.
PDF citations open the exact page in the built-in PDF viewer.

Literature progress now separates candidates, acquired full-text PDFs and read pages.
Reports show unique cited papers and distinct cited pages; repeated pages in one
paper are not additional papers. Expand citations to see one group per paper and
open its individual cited pages. Abstract/metadata references are counted separately.
Page reading still uses bounded excerpts, not a claim to have read every word.

“View literature for this answer” opens Sources with the exact answer selected.
That page can switch between research answers; PDF badges distinguish cited papers,
PDFs acquired for that answer but not cited, and other uncited project documents.
Acquisition/selection details for new tasks record per-round selected, acquired,
reused, skipped or failed outcomes and bounded reason codes. Raw provider error
messages are not exposed. Reasons distinguish not selected, selection/acquisition
limits, unavailable open access, licence/URL issues, invalid/oversized PDFs and
provider/acquisition failures. A skipped paper is not automatically deemed irrelevant.
Original task records remain unchanged: old answers derive grouping from persisted
citations and acquisition receipts and explicitly report missing detailed reasons.

Auto R answers general questions, interprets supported images, reads project
papers, analyzes supplied data and conducts bounded literature research. Web
search uses global English queries and existing configured scholarly providers.
Relevant public PDFs are selected for reading; metadata, abstract text,
page excerpts, model hypotheses and user-supplied observations remain distinct.
The Web checkbox controls search for the message. It does not disable the
configured language-model provider. Files selected for analysis are sent to that
provider as bounded text or images.

V3 full-text acquisition preserves alternative PDF/landing locations when merging
providers and query rounds, keeping each location's licence and version together.
Selected papers get an exact DOI lookup for repository copies; failed links can
trigger a bounded title lookup. Public PDFs indexed by scholarly services may be
read without a Creative Commons label: the receipt records public access separately
from reuse rights and never invents a licence. The governed acquisition adapter's
default licence policy remains unchanged; the chat opts into public reading.
Downloads omit credentials, validate HTTPS/network destinations on every redirect,
limit redirects and streamed bytes, and verify PDF content. Repository landing pages
must match the paper DOI/title before their PDF metadata is followed. Legacy EPrints
file paths have a bounded canonical-path fallback without guessing reuse rights or
version. Failed retrievals keep explicit reasons and located full-text links; old
answers retain their original acquisition history. Abstract popups explicitly label
the evidence level and can open a matching full text subsequently added to the project.
The V3 public-reading path uses the system curl client (required on the API host),
with curlrc disabled, no automatic redirects and bounded transfers. HTTP 429 enters
a per-host cooldown for the current task; other hosts can still be tried.

Research requests run in a PostgreSQL-backed queue, independently of the browser
connection. Progress and answers survive reloads. Two workers may run at once,
so a question in another conversation can run while a research task is active.
While the current conversation has a queued/running reply, the composer's lower-right
send arrow becomes a filled-square Stop generating button. It cancels active tasks
in that conversation only, shows stopping feedback, then returns to Send. Draft text
and attachments are preserved; Enter does not queue another message during generation.
Failed/stopped tasks can be retried; leases prevent stale workers from publishing answers.
The default task allowance is 48,000 input/output tokens per model request, 85,000
cumulative tokens and eight model calls. Migration 124 adds a durable budget decision:
on exhaustion, the task pauses with a reviewable proposed increase, preserves completed
model outputs and retrieval observations, and stops automatic execution. The researcher
can increase only that task's budget (within supported ceilings) or finish with existing
results. No approval means no additional model request. Resumption reuses saved planning,
search, acquisition and page-read results. Validated provider output that exceeded the
post-call accounting limit is used immediately, with the actual usage disclosed;
already-generated answers do not require retroactive approval. Only a further paid
step can pause for a budget increase. Checkpoints are private to the worker and never
returned in chat APIs. Older saved continuations retain their legacy execution path.
Old budget failures expose the same choice but have no model checkpoint to recover;
existing downloaded files remain available when the work restarts. Duplicate/stale
approvals, project mismatches and recycled projects cannot resume work.

The task also has a 20-minute execution window, up to eight adaptive research batches,
and up to twelve acquired PDFs. Limits are implementation defaults, not a claim
of exhaustive literature coverage. Model requests and returned source labels
are validated. Chemistry correctness still requires substantive review.

Research notes and reports are saved automatically. Reports can be copied or
downloaded with their source list. They are Agent outputs, not researcher-signed
experimental records. Existing formal records, research runs and administration
remain under Advanced; the chat does not claim to perform physical experiments.

## Project research state and adaptive reading

The chat header includes a **Functions** panel with five large, always-visible
actions: analyze imported papers, search for additional literature, compile current
results, downloads/imports, and complete the brief. Unavailable actions explain
why they are disabled. File inspection stays in **Files**; acquisition and the
download-folder inbox are under **Functions → Downloads and imports**.

Analyze imported papers persists `source_mode=imported` on the job (migration 127)
and forces network access off independently of the chat Web toggle. It includes
readable project-library documents even if they have no chat attachment record.
It reuses prior evidence, reads missing sections, and reports gaps without
launching online discovery, full-text acquisition or citation trails.

Search convergence now counts new full-text source windows, not growth in metadata
candidates. Two rounds without new full-text evidence stop expansion; coverage
completion, eight research rounds, and exhausted executable actions also end the
phase. Stop reasons are visible beside the report. Before new screening/coverage
calls, the workflow preserves one model call and up to 12,000 tokens (15% of the
total allowance when smaller) for closing work. If expansion would consume that
reserve, it pauses for the researcher's decision.

The budget dialog's **Finish and compile report** action has its own durable job
path, distinct from cancellation. It does not replay discovery, screening or
downloads. When remaining recorded budget permits, one compact synthesis uses
retained excerpts. Otherwise a deterministic report includes saved findings,
reading excerpts, unresolved questions, document links and the full acquisition
record link. It never requests a budget increase during closing. Stopped/failed
research also exposes **Compile retained results** for older jobs whose cancel
action left no report. Unknown historical model usage prevents an extra model
call. A restarted closing attempt falls back to records instead of spending the
same allowance twice. This is a phase report, not a claim of exhaustive research.

Failed selected-paper downloads now continue through a durable three-tier acquisition
queue: automatic retrieval, isolated public browser retrieval, then a researcher
download list and identity-checked upload. The queue is available on Sources and in
the chat files panel. See [three-tier acquisition](literature-acquisition.md) for
runtime setup, manual import, resume behavior and access limitations.

Discovery queries now come from structured concept plans: normally two core concepts
for a broad first pass, with a third added for a specific evidence gap. Complete
chemical names are retained; the system does not truncate a query at an arbitrary
word count. Full titles/DOIs remain valid for known-paper lookup. Both initial planning
and later coverage-driven queries follow the same policy, and reversed duplicate
concept plans are deduplicated within a batch. Scholar resources retain HTML landing
links and PDF-looking URLs even when their format label is HTML. The exact Scholar
cluster ID can resolve matching alternate versions without adding a text query.

New tasks share a Project research notebook across conversations through persisted
job progress/results. It tracks normalized completed queries, DOI/title identities,
screening decisions and reasons, acquisition outcomes and retry-after times, sections
and excerpts already read, evidence coverage and short review notes. The loader merges
the latest 50 task snapshots with a bound of 1,000 papers and 500 queries. Legacy tasks
contribute known query/acquisition facts, but absent screening/section decisions remain
unknown. Raw cached passages are omitted from public chat polling; the UI shows compact
counts, screening reuse and coverage. Scope is tied to the research question, objects
and constraints; corrections or explicit refresh/change-focus invalidate reused decisions.

The planning model chooses extend, change-focus, refresh, retry-access, summarize or
status semantically. Summary uses existing evidence without new searches, status answers
from records, and retry-access handles failed sources without launching broad discovery.
Normal extensions skip completed queries and reuse same-scope screening and readings.
Unavailable sources remain distinct from irrelevant papers and carry a retry cooldown.

Screening receives abstracts, titles, the brief and project memory, and returns relevance
categories, short reasons and a ranked reading queue with reserves. Up to 24 acquisition
attempts per batch can fill the existing 12-new-PDF allowance. Overview reading targets
recognizable abstract/introduction/conclusion headings; evidence review requests methods,
results or deeper excerpts only when needed. The section locator is a text-heading
heuristic over at most 200 stored pages, not a full layout parser. Missing headings are
labelled as query-centred excerpts, with original page and character offsets, rather than
invented section labels. Whole-paper reading is not claimed. Cross-page tables and
scanned/complex layouts still need stronger extraction work.

Each batch updates coverage as missing, abstract-only, full-text-supported or conflicting.
Reported supporting source IDs must exist; an abstract cannot be promoted to full-text
support. This checks provenance level, not scientific entailment. The model may request
new queries or actual OpenAlex reference/citing-work expansion (bounded per seed). Known
trails are reused. Stop reasons distinguish coverage satisfied, evidence gaps with no next
action, repeated lack of new information, a batch ceiling and an explicit summary request.
Only after the research phase ends is a full report generated. Budget pauses during
research preserve the evidence notebook rather than generating an early polished report.
Execution timing sums attempts and excludes time waiting for a budget decision.

## Research activity

Each chat response now includes an inline, collapsible activity panel. It opens
automatically during execution and collapses on completion unless the researcher
has chosen its open/closed state. Recorded stages, actual search queries, model
request outcomes, literature counts and elapsed time appear in a bounded scroll
area. New events follow the bottom only while the researcher is already there;
scrolling back keeps earlier steps in view. Closed historical panels load details
on demand, and a link still opens the full Research activity page for that task.
The panel uses persisted execution events, not generated reasoning text. Missing
historical activity is labelled explicitly, and a detail-loading error does not
interrupt the task or hide its answer.

The former Agent Team entry now opens Research activity at the compatible `/v2/team`
route. It lists all real chat/research/setup tasks in the current Project, including
queued, running, completed, failed and stopped tasks, with paginated history. Links
from chat progress and answers select the exact activity. Each activity links back
to its conversation and answer-specific literature report.

Migration 123 records queue/start/phase/checkpoint/stop/retry/end events and model
request start/completion/failure metadata. New tasks expose timestamps, attempts,
actual queries, model names, token usage where returned, call durations, source
counts and explicit end reasons. Model metadata contains no prompt, response body
or credentials. Task execution duration is separate from the legacy fallback of
creation-to-last-update elapsed time, which includes queue time. Old tasks show
their stored results and call summaries; missing detailed phases/timestamps are
not invented or inferred from call counts.

The old multi-agent Run UI remains in an expandable Advanced details area. A chat
task does not create a synthetic governed Run or Agent instance to populate it.
Research activity is an observation layer and does not change the scientific-record
or Agent authorization boundaries. Recycle-bin removal records cancellation; stale
or cancelled workers cannot append new activity/model events.

## Shared project memory

Every answer can now propose structured project notes alongside the response,
without an additional model request. Notes cover goals, constraints, experiments,
failures, open questions and decisions. The shared Memory panel is independent of
the selected conversation; the existing rolling research notes remain session-scoped.
Each note distinguishes user-reported observations, researcher-confirmed facts,
full-text literature findings, model hypotheses and simulated data. Source quotes
must match material supplied to that model request. Quote binding checks provenance,
not whether a paraphrase is scientifically entailed; users can correct classifications.
Model-generated notes cannot mark themselves researcher-confirmed.

Notes and the completed answer publish in one lease-checked database transaction.
Corrections create a new version with a reason and source references. Concurrent
or stale edits cannot overwrite a newer version; retracted notes stay available in
version history. Cancelling a task prevents it from publishing shared memory.
The panel supports confirmation, correction, resolution, deactivation and source
links. A corrected or retracted origin also removes its older Program experience
from future retrieval. Memory does not create a formal experimental record.

Before planning each answer, chat selects project notes (goals and constraints
first, then relevance and recency; up to 35 notes / 14,000 serialized characters),
up to eight relevant earlier turns across the same project including legacy chat,
and matching attachment names/text. Message retrieval uses PostgreSQL text search
plus literal word matching and Chinese bigrams, not a new embedding index. Newly
uploaded data files index the first 24,000 characters; older attachments remain
discoverable by name and their conversation references. Retrieved files are read
only when the planner selects them. Older chats are retrieved on demand; there is
no bulk model rereading of every old conversation at upgrade time.

Program reuse carries a generalized summary, applicability, non-applicability and
counterexamples. Full-text findings can contribute automatically; user-reported
experimental lessons wait for confirmation of the source observation. The panel
shows the proposed reusable summary before confirmation. Goals, personal constraints,
model hypotheses and simulated results do not become Program experiences. Related
projects receive only the experience summary and public literature references,
not raw conversations or experimental files. This is conditional experience, not
an independently validated universal chemical rule, and it does not activate the
older governed Program Playbook. Up to four relevant same-Program experiences enter
an answer. Extraction/generalization still needs researcher feedback when wrong.

Migration 120 stores append-by-version project notes and Program experience summaries.
It does not rewrite prior research records or automatically merge their facts.

## API

- `GET /api/projects/:projectId/activities?before=...`: project task summaries,
  aggregate state counts, a cursor for earlier tasks and the legacy Run count.
- `GET /api/projects/:projectId/activities/:jobId`: recorded stages/model requests,
  timing, stop reason, warning summary and grouped citations for the exact task.

- `GET /api/recycle-bin`: list deleted Programs and Projects.
- `POST /api/projects/:projectId/trash` and `POST /api/programs/:programId/trash`:
  move an item to the recycle bin with `confirmed:true`.
- `POST /api/projects/:projectId/trash/restore` and the equivalent Program path:
  restore an item or its deletion batch.

- `GET/POST /api/projects/:projectId/chat`: read a conversation or enqueue a message.
  GET accepts `sessionId` and optional `jobId` to include one older source message;
  POST accepts `message`, `attachmentIds`, `sessionId`,
  `language`, `onlineAllowed`, and a stable `requestKey` for retries.
- `GET/POST /api/projects/:projectId/chat/sessions`: list or create conversations.
- `GET /api/projects/:projectId/chat/literature-report?jobId=...`: select a project
  answer and return document usage, citation groups and recorded acquisition outcomes;
  defaults to the latest research answer and rejects another project's Job ID.
- `GET/POST /api/projects/:projectId/chat/brief`: read/update shared setup state;
  updates use `action=guide|skip|defer-stage|edit`, `expectedVersion`, optional `stageId`
  for stage deferral and field/value/basis for edits. GET includes derived step guidance.
- `GET /api/projects/:projectId/chat/brief/history`: read outline revisions.
- `GET /api/projects/:projectId/chat/memory`: project notes and scoped Program summaries.
- `GET /api/projects/:projectId/chat/memory/:memoryId`: version history.
- `POST /api/projects/:projectId/chat/memory/:memoryId`: confirm, edit or retract,
  with `expectedVersion` to prevent overwriting a concurrent correction.
- `POST /api/projects/:projectId/chat/files?filename=...`: upload a binary file
  with its actual Content-Type (25 MB maximum; UTF-8 data files 1 MB maximum).
- `GET /api/projects/:projectId/chat/files/:fileId/content` or `/preview`:
  retrieve an authenticated project file or derived preview.
- `POST /api/projects/:projectId/chat/files/:fileId/archive`: hide from new selections.
- `POST /api/projects/:projectId/chat/jobs/:jobId/cancel` or `/retry`: control a task.

Migrations 118–121 add project files, durable chat jobs, conversations, shared memory
and guided research-brief setup. Chat POST optionally accepts `purpose=auto|question|intake|research`.
All file and session lookups bind the project. Existing data and old workflow
routes remain available. Restart the API after pulling changes to apply the
migrations; install dependencies and rebuild the web application.

Run `npm test`, `npm run build:web:clean` and `npm run test:chat-integration`.
The chat integration suite uses a unique disposable database and temporary files,
and exercises project creation, attachment scope, retry identity, cancellation,
lease recovery and conversation isolation.

## Conversation context management

The active chat workflow uses `extractive-context-v2` (migration 134), independently
of the model provider. No extra model request is made to compact history.

- Recent messages: whole messages selected backwards within 3,500 tokens and eight
  messages. An oversized message stays in the original transcript and can be
  retrieved rather than silently presenting a chopped prefix as the full message.
- Older history: up to 12 complete-sentence excerpts selected by relevance/recency,
  within 1,800 tokens, with source-message IDs, role and task status.
- Constraints/corrections: source-linked user sentences recognized conservatively
  in Chinese/English, exact duplicates merged, order retained. They remain scoped
  to their original request. Explicit replacement targets or a matching bounded
  setting may supersede an earlier statement; generic shared words cannot.
  Group/repetition labels, cleaning versus reaction-solvent scope, hard bounds,
  hypothetical proposals and temporary search permissions stay separate. A
  compound statement can be partly superseded: only its exact listed clauses
  change, and the rest remains. Unsupported co-reference remains visible.
  More than 4,500 tokens of these statements causes an explicit request to
  consolidate the brief, rather than silently discarding them.
- The question, objects, objective, constraints and success criteria in the formal
  project brief remain intact. Source excerpts and assistant summaries never gain
  scientific authority merely by entering context memory.
- The database stores a project/session-scoped rolling index when older entries
  exist. It retains bounded excerpts from the last 80 indexed entries and explicit
  constraints; complete messages stay in the original job ledger. Older history
  outside the current recent-message window remains eligible for lexical retrieval.
- Interrupted or queued/running requests have a separate bounded index (20 items,
  1,200 tokens) with original source IDs and explicit omissions. Cancelled requests
  require a new user request; the index does not grant retry permission. When a
  summary is loaded, old unfinished job states are rechecked in the same project
  and session. Completed retries disappear from the pending index. Constraints at
  the end of a long interrupted request survive separately from its short excerpt.
- A job checkpoint retains its assembled context for reproducible retry. Native
  provider compaction is not enabled. Prefix caching still depends on the provider
  and is independent of these input-selection rules.

`chat-context-evaluation-v2` scores individual source-sentence pairs, so two
constraints in one message cannot hide one another. Missing expected statements,
wrong correction states, duplicated scenarios and forbidden protected sources
cannot yield a passing eligibility result. The fixed development cases are in
`tests/fixtures/chat-context-regression.json`. A configured-provider smoke test
is available as `scripts/evaluate-chat-context-provider.mjs PROJECT_ID`; it sends
only synthetic cases with compiled memory intentionally visible and stores its
report in ignored runtime evaluations. These checks do not certify independent
semantic accuracy on real researcher conversations.

Limitations: extractive summaries do not interpret decisions or resolve conflicts
semantically; a heuristic may miss an implicitly stated preference. Follow-up work
is evaluated semantic summarization, contradiction tests, optional provider-native
compaction, and researcher-visible summary revision. Compression must preserve
user corrections, unresolved tasks and source IDs before optimizing size further.

## Persistent login

Login sessions are stored in PostgreSQL's `login_sessions` table (migration 126)
and survive service restarts. The database stores only SHA-256 hashes of random
session tokens. Browsers send tokens in HttpOnly, SameSite=Strict cookies; HTTPS
also enables Secure.

Cookies and sessions expire after 365 days. Authentication checks and protected
API requests renew them when at least 24 hours have passed since the last renewal.
Normal use therefore maintains the session through browser closure, page refresh
and service updates. Logout deletes the session, and changes to the configured
username or password invalidate old sessions. Clearing browser cookies or remaining
inactive for a year still requires authentication again.

The first upgrade from the old in-memory login implementation requires one new
login because the old process's sessions cannot be recovered. Subsequent sessions
persist. Temporary database unavailability returns 503 rather than treating the
user as logged out or clearing cookies; the login check offers a reconnect action.

Validation covers login/cookie attributes, reuse across instances and processes,
daily renewal, inactivity expiry, logout, credential changes, and concurrent
logout/renewal not recreating a revoked session.

## Paper lookup routing and recovery

Research Progress now reads current source-bound literature entries directly,
without requiring a prior chat answer to cite them. Candidate selection uses the
brief's question/objects and explicit entity/term matching, with at most twenty
entries and normally two per paper; already selected current references may exceed
the per-paper cap. This is a relevance heuristic, not confirmation that an entry
matches the project's experimental system or constraints.

Only active, current-source entries with valid excerpt/page bindings enter the
planning source list. Retractions, conflicts, stale sets and changed source quotes
are excluded. Source IDs include the entry fingerprint and review version, so a
changed interpretation cannot silently satisfy an old plan dependency. Migration
144 queues automatic reassessment after card updates and entry-review changes;
existing document lifecycle and link changes also trigger refresh. Manual plans
remain visible and stale references prompt review rather than disappearing.

For measurement-related goals with relevant entries, the automatic proposal asks
for metric/measurement comparability checks (isolated yield, analytical yield,
conversion, units, reference basis and applicability). Formal experimental results
still take priority for analysis. The baseline stays unknown until actual observed
evidence exists; no hypothesis is resolved or experiment executed by this rule.
The panel reports included candidate counts and marks their applicability as
unverified. Further action selection and digital execution remain roadmap work.

The paper content view shows knowledge cards and source-mapped chunks. Selecting
a chunk's source opens its saved parser text directly below that chunk's source
buttons, with the used range highlighted. Loading and failures appear in the same
place. The duplicated raw-block list and verbose parser issue/link diagnostics are
not displayed here; underlying records remain available for source mapping and
reprocessing. Chunk-level quality flags and original PDF links remain visible.
Knowledge cards now include **Conditions, measurements and methods**, with filters
for conditions, measurement bases, methods and tables. Records expand in place to
show exact source text, raw quantities, unresolved study origin and PDF links. The
initial twelve-record preview can be expanded. Prediction/report mixtures and
unassigned values are explicit; these cards do not write formal experimental data.

Within a knowledge card, **Literature experiment entries** groups fields from one
table row or one explicit statement. Optional **Correct / retract** lets an editable
project adjust field classifications and study origin with a reason; raw source
values remain unchanged. Saved changes show a version history. Retracted entries
are hidden by default and can be shown/restored. A changed source version shows
the earlier review history without applying it to the new entry. These are
literature candidates, not project experimental results or required annotations.

`POST /api/projects/:projectId/literature/:documentId/experiment-review` accepts
`setId`, `entryId`, `sourceFingerprint`, `expectedVersion`, `requestId`, `action`
and `reason`; `correct` additionally requires `origin` and `fieldRoles` for every
existing field. Raw values cannot be submitted as corrections. Source/access and
version conflicts fail rather than overwriting changes. The knowledge-card GET
returns effective entries plus automatic fields, review history and stale-review
summary. Existing raw-source retrieval is separate from these derived entry edits.

Experiment entries expose **Applicable source footnotes**, showing whether each
explicit alphabetic marker applies to a column, row, cell or the whole table.
Source note text/pages remain available. Unambiguous yield notes refine the
measurement basis; scoped cited-work and reuse notes do not affect unmarked rows.
Conflicts remain visible and raw numeric values are unchanged. All such automatic
interpretations remain unreviewed and can be corrected through the existing flow.

For supported native numeric row markers, **Applicable source footnotes** also
shows the integer row identifier and its superscript marker, explicitly citing
native text position/size as the basis. **Supporting source** includes the original
table excerpt and the separately located note; PDF links cover both sources.
The note is not applied to neighboring rows and no original number is rewritten.

Knowledge cards also display **Compound number references**: a linked reference
shows both its own original text and the name/number definition with PDF links.
Conflicting definitions, cited scope and missing definitions are shown as
unresolved. This display does not generate SMILES or assign reaction roles.
Experiment entries with **Explicit sentence reference** expand both supporting
sentences separately; no synthesized cross-sentence quotation is created.

Source-mapped chunks now include **Figures and tables referenced here**. A body
mention expands its linked original image, caption and PDF-page link at the current
chunk. Subfigure letters are preserved, with an explicit full-figure notice.
Ambiguous or missing associations show no guessed image. This view exposes source
relationships rather than image interpretation: curve values, molecular structures
and scientific conclusions remain unverified unless separately established.

Accepted local table repairs appear as an actual row/column table within the
source-mapped chunk. The message states recovered row count and how many numeric
data cells were cross-checked against the image; names, headers, notes and science
are explicitly unreviewed. The original image, source buttons, caption/footnotes
and retrieval-text disclosure remain available. **Local table recovery** in the
document detail also shows cases retained for review or unavailable locally.
Researchers are not required to re-enter or label table values for this background
recovery. Only the narrow native-grid/image-consensus path can publish a repair.
Figure-contained ticks and labels are displayed in a collapsed disclosure under
their source image. They retain source mappings but are not separate body evidence
or embedding inputs. Ambiguous figure ownership is explicitly withheld.

Literature queries now share one keyword/dense/entity retrieval interface. Channels
run in parallel under the same document selection and current-source checks. The
existing RRF calculation is reused with equal weights and rank constant 60. A source
gets at most one vote per channel; original/effective ranks, scores and source IDs
are retained. Missing entities make that channel inapplicable, not failed.

Topic lookup applies exact query-term coverage ordering to the first 100 fused
chunks, with fusion rank as its fallback. Ties use document/source position rather
than regenerated chunk hashes. This is a bounded rule-based ranking policy, not a
learned reranker. An exact keyword passage is retained when it is in the authorized
candidate pool. Up to three separately identified units per paper can include an
adjacent paragraph, intact table context or a contrary passage. Selection remains
within 1,400 estimated tokens per paper and 5,500 total, with at most twelve papers;
these limits remain provisional pending held-out evaluation. Chemical-pair lookup
expands current candidate documents for independent entity/role and same-experiment
verification. Whole-library analysis keeps its explicit body-coverage fallback
outside RRF votes. Failed, malformed or timed-out channels leave healthy channels
available, and cancellation propagates. Source scope is rechecked after channel
completion and cached selections are revalidated before model review.

The topic reviewer must quote one source unit. A unique quote match determines
the cited chunk, and saved source segments determine its page where available.
Cross-unit quote concatenation or ambiguous quote ownership remains unconfirmed.
Cached confirmations retain this binding. Reading counts cover the supplied units,
and batch cache keys use ordered value tuples so database JSON key ordering cannot
cause already completed reviews to repeat after a restart.

Replies expose **Retrieval channels and fusion**, including valid candidate counts,
unavailable channels and filtered entries. This is rank fusion, not the learned
reranker still pending in T05. Topic selection diagnostics separately record its
rule-based ranking policy and context-unit limits. The Advanced Run dispatcher
retains its own contracts.

Topic lookup also has an optional offline model reranker. Set
`AUTO_R_LOCAL_RERANKER_MODE` to `disabled` (default), `shadow` (score for comparison
while retaining baseline selection), or `enabled` (apply the model order).
`AUTO_R_RERANK_CANDIDATES` defaults to 24 and accepts 4–100;
`AUTO_R_RERANK_TIMEOUT_MS` defaults to 45,000 and includes cold startup. Baseline
primary passages enter the bounded model pool before remaining fused hits. The
model orders candidates but cannot change source text, source scope or chemical
relationship status. Original keyword evidence remains available as context.

The local worker scores one request at a time. Busy, missing-model, malformed,
oversized or timed-out requests retain the whole baseline selection. Overlong
inputs are reported rather than silently truncated; user cancellation terminates
inference. A successful worker is retained for 60 idle seconds, then released.
Saved chat selections retain the scoring receipt and are reused after restart.
Source freshness is checked before the answer reviewer sees selected evidence.
Local scoring tokens/time are recorded in `chunkRetrieval[].reranker`, separately
from remote language-model billing. New answers distinguish applied model order,
shadow comparison and fallback. Historical answers are not rewritten.

The 24/48-candidate local comparison on three existing topic seeds preserved all
known top-five evidence but did not improve that metric over rules. It added about
2–6 seconds of warm scoring and about 8 seconds for the first request including
loading. The default therefore remains disabled; broader independently validated
evaluation is still required before a default switch.

A subsequent frozen comparison used ten new questions from seven families,
including isolated-yield basis, mixing/transport, water inhibition and drying
counterexamples, catalyst-loading plateaus, side products, predicted versus
measured yields, and activity-based kinetics. Rules retained known evidence in
the top five for all ten; model pools of 24 and 48 retained nine. The drying
counterexample was scored but fell from document rank one to six. Median local
scoring/selection times were 0.15, 2.87 and 4.96 seconds respectively, excluding
shared retrieval and answer generation. Keep the current default. These are
partial source-backed judgments, not full-corpus accuracy or independent human
review; this frozen input is separate from the earlier development seeds.

Answers expose `chunkRetrieval` traces and add `chunk-dense` to actual executed
providers only when results were returned. Local embedding calls/tokens are reported
separately from language-model generation. The Evaluations page shows model,
dimensions, indexed/eligible counts and background build state. Index readiness
does not establish chemical correctness or whole-library retrieval accuracy.

The sidebar **Evaluations → Literature quality checks** now opens automatic
project-scoped checks rather than an annotation form. Active projects run a local
check on first opening or a changed literature fingerprint; while open the page
polls every fifteen seconds. Unchanged inputs reuse an immutable stored report.
The view shows preparation counts, missing/duplicate source fields, applicable
development regression cases and history. It makes no model call and does not
ask researchers to label papers. The legacy workflow evaluations remain in the
**Research workflow evaluations** tab.

Source-field checks and known cases do not establish whole-library retrieval
accuracy, correct extraction or chemical truth. Those broader measures remain
unvalidated. Independent reference curation is internal development QA; optional
researcher corrections during normal use are not a corpus-annotation obligation.

Short explicit chemical-pair queries retain entity-alias recall and independent
same-experiment checks. Other paper-identification questions first distinguish a
reaction-pair request from a topic request. Measurements, deactivation, reuse and
method questions use topic-relevant keyword excerpts and are not forced into the
reaction-participant schema. References such as “those papers” stay in the
conversation-aware path instead of losing their antecedents in a local lookup.

Topic and overview review runs in batches of at most four sources. Oversized
context splits before a model request; a single unfit source remains pending.
Timeouts or allowance exhaustion preserve earlier source-checked findings and
label the remaining candidates unreviewed. Reading counts include only cached or
completed review work. An empty retrieval is incomplete, not proof of absence.
The Advanced page-Dense, Graph and Agentic deployments retain their separate readiness checks.

Imported-paper follow-ups also carry the latest four bounded conversation entries
and up to twelve current-project previously cited paper identities. Old citation
labels are removed from this navigation context, and current user corrections
take precedence. Historical assistant text cannot become source evidence.

Controlled acceptance covers paraphrases/source choices, follow-up corrections,
fresh citation binding, internal context splitting, timeout preservation and
failure/cancellation followed by retry in a new process. The latter is included
in `npm run test:chat-integration` and checks that completed model batches are not
called again. These tests use deterministic provider responses, not a guarantee
of real-model semantic accuracy on unseen user conversations.

## Reaction candidate cards

Ordinary product-SMILES, substrate-recommendation and reaction-proposal requests
can return up to three structured candidate cards in the existing answer call.
Cards contain up to four proposed substrates, one product, rationale, source
excerpts, alternatives, missing information and proposed verification observations.
Local RDKit validates concrete SMILES, provides canonical forms and draws molecular
structures. Missing or invalid structures remain explicit. The UI supports copying
product SMILES, exporting a labelled reaction SVG and exporting the candidate with
its source metadata as JSON. Cards persist in chat results; the latest completed
set supplies a bounded structure-only planning context for follow-up corrections.

Cards are planning hypotheses, never observed reactions or formal experiment
records. `literature-linked` means an exact excerpt was found in a supplied source;
it does not assert that the excerpt proves this reaction or product. Missing or
mismatched excerpts downgrade the card to a hypothesis. RDKit parsing does not
verify atom conservation, atom mapping, selectivity, feasibility or a mechanism.
The exported diagram retains this boundary. The specialist chemistry-model
prediction service is not invoked by this first chat integration. Proposal
promotion, experiment-design handoff and chemical-quality evaluation remain open.

## Research progression: phase-one foundation

Experiment plan readiness and its mode audit share one normalized design checker.
The prerequisite field contains unresolved work; clear an item when resolved,
including in discovery mode. Precedent scope, product identity, feasibility and
controls remain scientific review topics alongside the plan rationale, without
extra mandatory checkboxes. Repeated baseline runs or separate one-repeat runs
of the same combination use the same replication rules. "Structure checks
passed" does not mean scientific suitability or feasibility was assessed.

Open **Research progress** in the chat header to maintain a versioned planning
state: stage question, baseline, key unknowns, competing working hypotheses and a
next-action proposal. The project brief and existing formal-record counts are
shown separately. These working hypotheses and actions are planning drafts; saving
does not publish formal scientific records, invoke the experiment designer or
perform a physical experiment. Executable local measurement checks can now be
queued automatically as described below.

Baseline basis is explicit: unknown, literature, observed or simulated. Observed
requires an existing observed evidence/result reference; a literature quote cannot
be relabelled as an observation. Resolving a question requires an explanation and
source reference. A ready action needs an open target question, rationale, required
inputs and a rule describing how results would affect the decision. Broader action
execution and semantic result-to-hypothesis updates remain in development.

Migration 138 adds default-on automatic planning refresh. Committed brief/intake,
evidence, hypothesis, result, completed-chat and literature-link/lifecycle changes
enqueue a durable per-project refresh. A worker polls every five seconds without
requiring an open panel, coalesces events, skips unchanged inputs and appends an
`automation` revision. Failed items remain queued with a retry delay; archived and
public-sandbox projects are excluded. The panel polls for updates and displays
pending/retry status without discarding an in-progress manual edit.

This first automatic policy uses available source records to propose source
reading, result analysis or a request for missing inputs. It carries exact source
references, mirrors formal hypothesis state, and leaves baseline adequacy and
scientific question resolution unconfirmed. It makes no model/network request.
Existing manually created plans and later field corrections are preserved; a
separate automatic recommendation continues updating beside them. New automatic
plans update unmodified fields, keeping question/action dependencies together.
Automatic recommendations also enter the bounded chat planning context. Semantic
result-to-hypothesis reasoning and additional action executors remain future work.

Migration 145 adds durable `measurement-check` runs. A five-second background loop
queues fresh ready/proposed actions with open questions and 1–20 available source
references, including at least one literature entry. It checks the retained metric
roles and unresolved origin/footnote flags locally; it does not reread the PDF,
infer reaction effectiveness, or write formal evidence/results. A source/plan
snapshot hash deduplicates work; waiting, stopped, blocked, archived and public
projects do not execute. Old proposals wait for the source-driven plan refresh.
Cancellation is retained until an explicit retry. One-minute leases allow a fresh
process to recover interrupted work, bounded to three attempts per retry cycle.
Expired/cancelled workers cannot publish outcomes, and changed inputs discard the
old result. Completion enqueues planning refresh. Automatic plans can request
missing project inputs instead of repeating the check; manual corrections remain.

The **Research action results** section inside **Research progress** shows retained
checks, unresolved issues, source links and required inputs, with cancellation and
explicit retry controls. Checks describe their source snapshot, not a verified
current scientific conclusion. Only results matching the current source context
enter the bounded chat planning context. The API exposes project-scoped
`GET/POST /api/projects/:projectId/research-actions` and
`POST /api/projects/:projectId/research-actions/:actionId/cancel`; submission uses
the current `expectedVersion` and `contextHash`. No cloud provider or experiment
runner is invoked by this executor.

For a research-progression or discriminating-experiment request, the conversation
model can now return `research-proposal-v1`: two to four competing explanations
with predictions, alternatives, missing observations and proposed evidence
relationships, plus a linked experimental draft with controls, measurements,
decision criteria, prerequisites and stopping conditions. Simple paper lookups
and overviews request no proposal. Main chat uses its existing generation call;
imported analysis extends the final assessment schema and retains the underlying
paper evidence while displaying the candidate instead of repeating the report.
Local shape checks reject duplicate hypotheses and incomplete decision bindings;
unmatched quotes are excluded without upgrading unsupported ideas into facts.
Neither these checks nor a matched quote establishes scientific entailment.

Candidates are retained with the completed chat result. The server binds them to
the generation-time brief and stage goal; these are not model-controlled fields.
Current project sources are checked again before adoption: a cited chunk must
belong to the current extraction/set and retain the quote and physical pages;
page-based quotes require currently linked, active source pages. Only a current,
source-linked candidate enters the existing versioned research-progress contract.
Changed goals, archived/unlinked sources and newer chunk versions prevent stale
automatic adoption. Manual corrections and stop/wait remain authoritative, and
formal experiment results retain the analysis-first path. Historical candidates
remain visible in their original chat. Unsupported proposals remain visible
planning drafts but do not automatically become the active plan.

The main chat and **Current competing explanations and experiment draft** inside
Research progress show the same retained candidate. Working hypotheses remain
editable through the existing plan editor. **Review and record hypotheses** opens
the source-bound formal handoff added by Migration 146. Researchers select and
revise statements, predictions, alternatives and missing observations, review
each quotation and its supporting/opposing/context relationship, then explicitly
confirm the selected content and reason. One transaction uses the existing
Evidence/Hypothesis, immutable-version, relationship and audit writers and stores
an append-only review receipt. It creates no Reaction, approved Experiment or
Result. Replays return the same records; changed confirmations require a new
formal version instead of silently overwriting the initial handoff.

The review checks project activity, current goal/brief, current source versions and
the opened plan revision. It cannot record another project's candidate. Formal
literature entries retain `reported` basis and complete source provenance. Their
timestamp is explicitly the source-review time; reported experiment time remains
unknown. Numeric confidence stays null, not 0% or 50%; API/history and both record
interfaces preserve this state. Legacy confidence-ranked experiment templates do
not accept unassessed hypotheses. Recording a hypothesis is not scientific
validation. Automatic planning links the reviewed formal hypotheses and requests
reconciliation of the experiment draft; later formal revisions/retirement remain
authoritative. Validated Reaction promotion and scientific acceptance still
require the remaining T16 handoff.

Migration 147 adds the workspace experiment-plan path. After hypothesis review,
the retained candidate automatically produces a draft; an idempotent background
pass prepares missing historical drafts. The conversation may supply concrete
factor levels, groups, repeats and metrics when justified by its inputs; otherwise
these fields remain missing. This preparation makes no additional model call.
The **Experiment plan** control below the review receipt opens a compact group
table, current hypothesis/source references, project constraints and editable
design details. Edits autosave after 1.2 seconds and append immutable versions.
Concurrent changes and changed source context retain the local edits for explicit
review instead of silently overwriting/rebasing them. JSON key order does not
create false conflicts.

The shared design contract checks single-factor comparisons, complete declared
factorial combinations, bounded adaptive rules and repeated observations. It
requires explicit metric basis/unit/method/calibration, fixed conditions, controls,
randomization/blocking explanations, decision criteria and stopping boundaries.
These are structural/resource checks, not validation of chemical feasibility,
statistical power, causal interpretation or all prose constraints. Unknown
prerequisites prevent approval. Current project/Brief constraints and resource
notes are displayed; an approved Brief's information cutoff is enforced against
source-record availability. Formal hypothesis versions, document/chunk scope and
literature-entry review history participate in the saved context binding.

Explicit approval binds one immutable version and reuses the existing
experiment-registration core. It creates a separate awaiting-result record for
each listed initial group and replicate. Scores remain unassigned; no Evidence,
Reaction or Result is fabricated and no equipment is controlled. Future adaptive
groups and next-batch versions need their own approval, and older approved
protocols remain intact. Approval receipts deduplicate retries and record all
group/replicate identities. Research progress waits for results and flags changed
input dependencies. Withdrawal/reconciliation of unperformed groups and general
result-backed plan creation remain T17 work. The existing
Agent Run flow retains its own approved-stage requirements and v1 generator; this
project-level path does not create fake Run or Stage approvals.

Migration 148 adds measurement feedback for these exact workspace experiment
identities. **Record result** and **View/correct result** on the experiment page
open original files, metric fields, declared validity and review history. Each
submission binds the sample, observation time, actual-condition declaration,
measurement method/calibration/processing version, raw units, uncertainty and
file hashes. Original bytes are verified before submission and on download.
CSV/TSV templates can prefill records without writing them; ambiguous/duplicate
rows do not silently choose one value. Other supported file extensions are stored
as opaque originals, not claimed to have been parsed. Text files must be UTF-8
without credential-like content; archives are never automatically extracted.

Only explicitly confirmed project observations enter this Result path. Historical
replay is labelled and cannot be described as a new prospective experiment;
literature and simulation data stay reference files here. Measured zero, missing,
and non-detection are distinct. Non-detection needs a detection limit before it can
support a reviewed inference. Declared invalid/suspect measurements, missing
methods/calibration, incompatible units and implausible percentages prevent
supporting/contradicting hypothesis effects from those fields. Fraction/percent
conversion preserves raw values and units. These checks do not independently
validate an instrument calibration or scientific interpretation.

Results use the existing formal Result identity, with immutable measurement
revisions and file links. A correction reuses the experiment/result identities,
creates fresh evidence and exposes the latest revision through
`current_experiment_results`. Superseded measurement evidence remains available
as history, but leaves current research-state and hypothesis consumers. New
measurement Results do not invent reaction structures or chemical success.
Reviewer-selected qualitative effects create hypothesis versions without changing
numeric confidence. A correction can reverse its own uninterrupted effect;
intervening human/other-result revisions are retained until explicit reconciliation.
Unknown results also leave legacy confidence/status unchanged. The old scalar
Agent Run analyzer does not accept the new measurement contract.

Current structured measurements and their validity limits enter the bounded chat
planning context separately from researcher prose. Planning requests measurement
checks for invalid data, reconciliation for changed judgments and remaining
feedback for approved groups. This is a first result-feedback bridge; full
statistical interpretation, batch review of imported files, arbitrary instrument
parsing and independent science validation are not claimed complete.

Migration 149 adds **Batch results and experiment status** to the experiment and
workspace-plan pages. An event-driven local worker persists descriptive summaries
after approval, measurement revisions and status changes. A read computes the
current summary and only identifies a cached snapshot as current when its input
hash matches; an older mean cannot silently survive a correction. Snapshots retain
the contributing Result/revision identities and perform no model call or scientific
record promotion. Recent bounded summaries also enter chat/planning context.

Groups are stratified by metric basis/unit, method, calibration, processing version,
recording mode and actual-condition declaration. Numeric means/sample SD exclude
ND/missing/invalid values; n=1 has no estimated sample SD. ND is never zero-filled.
Groups containing non-numeric/invalid records do not enter automatic baseline
differences. Percentage differences are percentage points. Repeated sample IDs,
missing processing versions, changed conditions and withdrawn coverage are
reported as limitations. Descriptive spread does not propagate separately supplied
measurement uncertainty or establish independent replication, significance or
causality.

Researchers may explicitly confirm that selected awaiting-result trials were not
performed and withdraw them. The original protocol/approval and status history
remain intact; existing results cannot be removed this way. Restoring a withdrawn
identity permits result entry against its original protocol, without creating a
new trial or executing anything. The result path rejects withdrawn records until
restored. Status hashes reject races with new results. Planning no longer waits
for withdrawn trials and does not interpret their missing measurements as negative
results.

Migration 150 adds **Plan from existing records** to Hypotheses and Experiment
Decisions. Select existing active hypotheses, current evidence and the question
for the next cycle. Preparing the draft requires no literature chat or separate
scientific approval; it creates no new Evidence/Hypothesis records. Identical
selections reuse an existing plan. The same experiment-plan editor, autosave,
source rebasing and exact-version approval apply. Unknown design details remain
incomplete; this entry does not automatically generate a scientifically validated
design or execute a trial.

Source selections retain their original observed/reported/inferred basis, with
historical replay and invalid-measurement notices. Current managed document
quotations are rechecked. Corrected result evidence is excluded from new selections
and invalidates dependent old drafts. Confirmed internal experiment outputs may
inform later cycles beyond the original external-source cutoff; external records
still obey that cutoff. Only usable measurement methods/calibration prefill the
next draft. Draft changes trigger automatic progress refresh; unresolved
measurement/condition/reconciliation issues and manual choices keep priority.

Formal literature references check quote occurrences against source-page mappings.
Chunk references use segment locations where available; a wider supplied page
range is narrowed to matching quote pages, while repeated occurrences retain all
matching locations within that range. Page-text/OCR references preserve their
extraction and approval bindings, locate the quote after whitespace normalization,
and reject a quote assembled across nonadjacent requested pages. Normalized page
links identify the matching source locations rather than the first page in a
larger envelope. This validates source location, not the scientific claim.

General research chat now supplies up to six current structured measurement
records as `project-result` citation sources, prioritizing mentioned result,
experiment and sample identities before recency. Coverage is explicit; this is
bounded selection, not exhaustive result retrieval. A 30,000-character source
budget omits whole oversized records rather than cutting their numeric context.
The explicit imported-paper
workflow retains its paper scope. Result sources preserve raw/normalized readings,
units, validity, historical replay, group/replicate identities, declared versus
actual conditions, methods/calibration and current revision identities. They do not
increase literature/page counts. Citation previews show the cited historical
measurement, methods, calibration and original files, plus whether a newer
revision exists. These are rendered structured records, not verbatim instrument
file excerpts.

Result-grounded model proposals use the existing hypothesis review and experiment
draft handoff. Review reuses original observed Evidence rather than manufacturing
a reported literature record. Invalid, unknown-condition or unreconciled results
can supply context only. Formal support/opposition still requires researcher
review, and record traceability is not a scientific-entailment check. Publication
rechecks all supplied result versions under the same project lock used for result
revisions, before applying memory/brief effects. If a result changes, retry drops
the stale context and model outputs but retains their budget charges and call
history. Pre-feature checkpoints preserve their old citation namespace.
Synthetic dispatcher, database and browser tests verify these mechanisms;
real-model scientific interpretation and research-cycle acceptance remain open.

Migration 151 extends the durable local action worker to `analyze-data`. When the
current plan proposes analysis and has current structured results, it gathers the
associated current batch summaries, compatible descriptive differences, replication
limits, missing coverage and measurement issues. It makes no model call, scientific
conclusion or formal-record write. Invalid observations retain their status; ND is
not zero. Completed work supplies a bounded summary to subsequent chat/planning and
advances to measurement review, awaiting remaining results, preparing a draft or
clarifying missing hypotheses. Identical inputs reuse the completed action.

**Why this next action?** compares measurement checking, result analysis, source
reading, experiment drafting, waiting and clarification by prerequisites, potential
learning and resource implications. This is an operational comparison, not a
calibrated information-gain/success score. Manual choices remain authoritative.
Executed local actions retain the comparison in their immutable input snapshot;
presentation-only wording does not force duplicate execution. Current availability
comes from the server, and changed inputs label older outputs as historical.
Publication rechecks current inputs under the result-writer project lock.

Migration 152 adds bounded `read-source` execution over documents referenced by
the current plan. It reuses keyword/entity/local-vector fusion, retains matching
anchors and adjacent/contrary context, and caps the evidence package at 5,500
tokens with at most three units per paper. Oversized indivisible objects remain
omitted with coverage gaps. Sources bind the current chunk set; unavailable sets
do not fall back to old versions. Channel diagnostics distinguish actual dense
use from fallback. This retrieves original excerpts; it does not perform semantic
or same-experiment chemical validation and makes no answer-model call.

Fresh reading packages enter subsequent general chat with newly bound citation
IDs, preserving each unit's own page and chunk identity. Explicit imported-paper
requests keep their existing workflow. Publication rechecks current sources, and
retry drops obsolete context while retaining spent model usage. Older checkpoints
keep their citation namespace. Changing the stage goal excludes older action
packages from the current planning context. Cancellation reaches in-flight local
retrieval, and action outputs expose the original excerpts and page links in
Research progress. Adaptive multi-step reading and broader computational execution
remain open work.

Model-based action proposals now enter through the existing general chat or
imported-paper final assessment call. For a next-step request, `researchDecision`
compares at least two distinct actions and identifies a focused question within an
existing open research question. Evidence must quote current source text exactly;
the server supplies source identities, stage/question hashes and formal-record
version bindings. The next progress refresh rechecks those bindings and may
select a supported local action. A focused reading question preserves the original
open question and becomes the target of actual source retrieval. Rephrasing only
the rationale does not create a new focused-question identity.

The recommendation card shows rationale, alternatives, expected learning,
resource implications, missing inputs and stopping conditions. It is an advisory
plan with traceable evidence, not a calibrated scientific-value score. Changed
questions, hypotheses/results or sources invalidate old decisions. Legacy manual
plans and explicit edits/wait/stop controls take precedence; invalid measurements
cannot be bypassed by proposing data interpretation or another experiment.
Unknown inputs keep the proposed action waiting. Compute and project-stop choices
remain proposals; experiment execution still requires its existing exact-version
approval. Completed actions retain the model comparison with their inputs and
feed the next bounded step without repeatedly executing the same decision.
The decision handoff is tested with synthetic model outputs; real scientific
action quality and full Agentic RAG acceptance remain pending. The bounded
continuous-planning layer is described below.

Migration 153 adds **Continuous research** in Research progress. Starting one
bounded task authorizes alternating model planning and supported local actions
over existing project sources; online discovery/download remains disabled. The
default is three planning rounds, 60,000 uncached-input/output tokens, eight model
calls and 15 minutes. Each round receives only the remaining shared allowance,
with a 32,000-token per-call ceiling and at most four calls for that round. A task
may be configured within six rounds, 200,000 tokens, 24 calls and 30 minutes.
Calls that fail with unknown usage conservatively consume their reserved round
allowance; this is a budget bound, not a claim about actual billing. Unstarted
cancelled rounds consume no model allowance.

Durable cycle/round/event records link the ordinary chat job, model decision and
local action. Enqueue and association are transactional, so restart cannot create
a duplicate round. The scheduler can adopt already queued/completed matching
local work. After new work completes, it queues the next model planning round.
Repeated decisions/work, exhausted limits, missing inputs, manual decisions,
failures or stale inputs stop further planning. New user messages, changed
research records/manual controls, inactive projects and the deadline interrupt
continuation. Stop cancels owned chat/action work and waits for in-flight chat to
settle; terminal cycle decisions cannot create new actions. Individual cycle
rounds cannot bypass the shared allowance through standalone retry/increase.
Use a new explicitly bounded task after reviewing a stopped task.

This loop uses current workspace decisions and local action implementations.
The loop does not execute laboratory work, approve scientific records or demonstrate real scientific
decision quality. Synthetic two-round, restart, repeated-work, allowance, failure,
stop, deadline and new-message tests verify scheduling and scope boundaries.

Migration 154 connects the existing shared Agentic planner, query revision,
round assessor, fusion verifier and handoff functions to imported deep analysis
and local source-reading actions. The workspace adapters execute current chunk
keyword/vector/entity retrieval; no legacy Run or approval is fabricated. Exact
paper-pair lookup keeps its existing short path. The selected channels share the
same source scope and immutable corpus fingerprint. The v2 workspace bridge
additionally selects structure-to-text retrieval for one explicit SMILES/SMARTS
query. Literal structure matches locate their source chunks; unverified image
matches locate original body references to the whole figure. Pools are filtered
to current document/set/unread scope before ranking. Saved structure bindings
are rechecked on resume; source projections retain their unverified-image origin.
Deep analysis preserves the structure expression separately from keyword queries.
The paper Graph branch remains unconnected; a missing valid structure expression
has its own explanation rather than being reported as an unavailable backend.

The retrieval plan permits up to three rounds, 6,000 retained source-text tokens,
three calls per selected channel and 35 seconds. Revisions preserve the original
question and add the shared intent-specific limitation/counterevidence terms;
previously retained chunks are excluded. Provenance is independently checked,
but semantic question coverage is left unassessed rather than being inferred
from quote matching. Rounds stop on no progress or resource boundaries. This is
retrieval orchestration; final source-grounded model analysis is still responsible
for interpreting the evidence. It is not a full scientific-quality acceptance.

Checkpoints preserve completed rounds and pending-call reservations. New-process
recovery revalidates the entire scoped corpus, reuses completed rounds and retains
uncertain branch-call charges. Retrieval deadlines return completed evidence;
user cancellation interrupts. The UI shows rounds, actual/unavailable channels,
stop reasons, restored rounds and distinct retrieval-versus-answer-model counters.
The real local two-document check ran two rounds with dense participation and
retained four source units (1,297 assembled-context tokens), stopping at the
internal retrieval budget. No formal scientific record or answer-model call was
created by that diagnostic. Graph/structure adapters, scientific coverage
evaluation and end-to-end independent research acceptance remain open.

Planned reaction targets remain derived context in Graph queries: their proposed
participants do not become `uses`/`produces` facts, and target notes cannot judge
hypothesis support. Separately sourced experimental Results can still test a
target. Cross-project summaries display planned-target counts, and historical
summary policies require regeneration before a new approval. Existing records,
historical snapshots and completed decisions remain preserved.

Ordinary chat and its light planning context also retain planned-target purpose
and inferred Evidence basis. They do not expose a target's stored yield as an
observation. Record counts come from the full current state; the compact reaction
directory is bounded separately, and result context retains its recording mode.

The `scientific-record-v3` projection fixes the older Graph assumption that every
Result supported its linked hypothesis. Reviewed effects now preserve support,
opposition and context. Measurement effects additionally require the applied
current hypothesis version and valid named metrics; invalid/unreconciled data
remain context. Evidence points to the hypothesis it supports/opposes, products
use `produces`, and molecular validation is explicitly syntax/structure-only.
Hypotheses remain testable claims and record projection does not certify science.

Current Graph queries exclude outdated/legacy scientific projections using
record hashes and choose the latest visible node version before text search.
Text identifies traversal roots, while bounded traversal can reach neighbors that
do not repeat the same words. Historical snapshots remain explicit history and
cannot silently replay as current evidence. General chat reuses these formal
record relationships to find related Result records, for example a hypothesis
linked through evidence to an older measurement. Explicit sample/result identity
requests remain stronger than this graph-based ranking. Availability depends on
current formal records; this path does not create a paper reaction graph.
Paper-level semantic graph construction remains open work.

Result selection v2 matches complete sample/result/experiment identities and
declared group labels, explicit repetitions (for example `R1 / 2` or
`R1 重复 2`) and known approval-version identifiers. A request for R1 does not
match R10, and S1 does not match S10 or the citation marker `[S1]`. Requested
groups and approval versions share the bounded slots, instead of letting the
newest group occupy every slot. Missing requested identities are reported;
unrelated recent records are not substituted. Same-named groups across approval
versions remain ambiguous until the scope is clarified.

Each reply retains the requested scope, matched/included counts, unavailable
originals and omitted records. The reader checks up to 60 ranked candidates to
fill at most six whole records within 30,000 characters; it never truncates
numeric context. Original checks are shared across files and fresh candidates
can backfill only within the matching scope. These are literal retrieval rules,
not complete natural-language filter interpretation or scientific validation.
New checkpoints freeze selection v2; resumed legacy v1 calls keep their prior
ordering and citation IDs. Retained originals are rechecked, and corrected
versions still invalidate current publication through the existing result guards.
Retry validates these frozen sources and their originals before reusing calls;
changed selected results reset the context while retaining charged usage. It
does not use the older newest-first selector to decide whether a v2 task is stale.

Result follow-ups resolve explicit previous citation labels, singular references
and supported ordinal phrases against the latest cited completed answer in the
same project/session. Ordinals follow citation appearance in that answer, not
array order or newest-record order; paper references do not become measurements.
Explicit sample labels such as `样品 S1` remain sample identities, while
`刚才 S1` and `[S1]` refer to the prior answer's source label. Missing/ambiguous
references retain a clarification status and do not fall back to recent results.
The retained selection maps the prior label/version to its result identity and
the new turn's citation ID. If that result was corrected, current evidence uses
the current version with an explicit notice; old numeric values are not inferred
from a version number. The original answer's citation still opens its exact
historical values. These literal reference forms are bounded navigation support,
not a claim of unrestricted natural-language coreference or historical comparison.

V3 Program chat lessons now retain current source checks before being offered
to another project. Literature references preserve document/page and available
chunk/OCR identities; newly written reusable literature notes also bind the
verified source fingerprint. Legacy page references can be rechecked against
their current quotation, but do not thereby gain retrospective version proof.
Managed originals are hashed and their project/lifecycle/quote bindings are
rechecked; file-derived confirmed notes require the original file to remain
available. Unavailable lessons remain visible with a source warning and are
excluded from new chat context. Confirmed user statements remain recorded
confirmation only, not independently validated observations.

Ordinary chat's light planning context includes each selected lesson's summary,
applicability, non-applicability and counterexamples. Retrieval considers terms
in limits/counterexamples too, and marks lexical selection as not establishing
applicability. Current project constraints take precedence, and no Program
lesson can be promoted into this project's observed memory just by retrieval.
Selected lesson versions/fingerprints are retained with the task and rechecked
before publishing. A retracted memory, archived source or missing original
invalidates a pending answer; retry refreshes the shared context and retains
previous model usage. Legacy task experiences without current source bindings
also require refresh. These checks do not replace independent evaluation of
cross-project scientific generalization or the governed V2 Playbook gates.

Program lesson recall includes a finite bilingual topic dictionary for common
metals, solvents and measurement concepts. This addresses Chinese queries
against English lessons while preserving the original text. Topic hits are
navigation only: they do not equate salts/oxidation states or interpret negation,
water presence, atmosphere or scientific applicability. Positive and limitation
topic hits are recorded separately. The configured-provider development
application check is available through
`scripts/evaluate-program-experience-provider.mjs`; its frozen cases and expected
retrieval counts remain separate from the model input, and saved reports support
offline replay. Passing its explicit synthetic choices is not a real-project
negative-transfer evaluation.

Active project goals and constraints are retained verbatim through both shared
memory selection and ordinary light planning. The 14,000-character/35-note
selection budget and eight-note/500-character planning limits apply only to
optional notes, not these active requirements. Optional excerpts are labelled
partial. Light planning can exceed its soft target when protected requirements
alone are larger; the existing actual model-call preflight then pauses for the
required allowance rather than silently dropping a constraint. This preserves
wording and evidence type; it does not promote a hypothetical note's authority.

New tasks bind the full current goal/constraint set by version and content. The
set is rechecked before generation and under the memory lock before publication.
A manual correction, new active requirement or deactivation invalidates a
pending answer; retry refreshes memory while retaining charged usage. Older
checkpoints that retained protected project notes without this binding also
require refresh. This protects saved project memory in addition to the separate
extractive conversation-history constraint policy.

Imported-paper deep analysis and catalog lookup use the same complete saved
goal/constraint set, in addition to conversation-history constraints and the
brief. A retained set is checked before new model work, at completion and by
the normal publication guard. Changed requirements or legacy paper checkpoints
without a binding require a fresh analysis; prior usage remains charged.
Topic-assessment cache keys include the requirement binding so a project-specific
assessment cannot be silently reused under changed requirements. Constraints
govern recommendations and applicability, not whether a contrary paper exists:
original quotations, chemical identities and separately selected document scope
remain unchanged by a project preference.

Citation validation parses Markdown text nodes so old labels shown in code
spans/blocks or existing links are not treated as new current-evidence references.
Unknown bracket citations in normal prose and explicit `citationIds` still fail
validation. Direct answers now get one bounded citation-only repair using the
current source IDs, then must pass the same validation. Repair cannot silently
approve a hypothesis or add a source, and its model usage counts toward the task
budget. `scripts/evaluate-result-chat-provider.mjs` exercises this actual path
with synthetic Chinese inputs; `--replay DIRECTORY` reuses saved model responses
without another provider request. The separate structured application evaluator
retains exact expected states locally and records numerical rescoring separately.

General chat now handles one explicit `SMILES:`/`SMARTS:` query against current
encoded project reaction components. The parser preserves bracketed SMARTS
alternatives/constraints and quoted stereochemical expressions; ambiguous multiple
queries and reaction expressions request clarification. SMILES uses local RDKit
Morgan radius 2 / 2,048-bit Tanimoto ranking (initial threshold 0.2), with canonical
SMILES equality shown separately. SMARTS uses actual substructure matching. These
settings are an initial bounded configuration, not a validated chemistry-quality
optimum. Only the latest compatible toolkit/profile encoding participates; a new
invalid encoding cannot fall back to an older valid record. Current project,
source evidence, reaction supersession and cutoff checks apply.

The search examines up to 1,000 candidates and retains up to ten matches, reporting
partial coverage and incompatible encodings. Matching consumes no answer-model
call; the existing chat call receives role-preserving `project-structure` sources.
All retained matches remain inspectable, even when the prose cites only one.
They count as structure records rather than paper/page citations. Preview shows
the saved canonical structure, recorded role, evidence basis and source summary,
and marks historical records after a correction. Source hashes are rechecked
before publication/review; dependent experiment drafts become unavailable when
their exact structural sources change. Reviewed hypotheses reuse the original
Evidence record without converting its basis into observed laboratory data.
The explicit imported-paper route remains paper-scoped.

Structure matching now also reads current knowledge-card literal SMILES from
project papers. These entries carry their exact original quotation and pages and
remain `role: unresolved`. Formal-record and paper candidates are interleaved
within the shared 1,000-candidate cap so either source family can participate.
Paper matches use normal full-text citations and never become a new formal
reaction merely because the SMILES parsed. Source-set changes, unlinking or
profile changes invalidate old matches. The knowledge-card preview separates
literal candidates from caption-linked chemical images awaiting recognition;
those images have no inferred SMILES and do not enter structure recall.

The current 26-paper project yielded no literal matches under the bounded rules
and eight chemical figure/Scheme candidates awaiting image recognition. This is
not a claim that no paper contains structures. MolScribe runtime compatibility
is recorded in `python-runtime.md`; no shared dependencies were changed.
Local image recognition is connected as an unreviewed candidate workflow.
Prepared MolDetv2/MolParser-Mobile assets enable automatic processing of current
chemical figures, one at a time, with image hashes, bounded detected crops and a
90-second per-region process limit. Knowledge cards poll pending work and expose
stop/retry controls. Source/version changes prevent stale publication. The UI
shows original numbered boxes and candidate depictions; Markush/extended output
stays unresolved instead of substituting arbitrary groups. Weights are for
non-commercial research evaluation and are not included in Git; see
`python-runtime.md` for pins and compatibility checks. Image-identity verification,
product prediction, role-directed refinement and independent scientific
retrieval evaluation remain pending.

Image candidates now participate in a separate **Image leads · unverified**
section of explicit structure queries. The existing confirmed-source citations
stay separate. Up to 100 current parseable candidates are compared locally, with
up to five retained leads, original boxes and page links. Model context labels
these as predictions/corrections, supplies no S citation IDs and cannot convert
them into formal proposal evidence. Historical replies explicitly identify saved
leads, while new publication and retry check current feedback/source bindings.

In a knowledge card, **Correct or exclude this candidate** is optional feedback
on one item. Save a corrected concrete SMILES or exclude/restore a candidate with
a reason. The append-only review ledger checks expected version, source hash and
project scope; original model output and prior feedback remain available.
Correcting a string is not an image-identity approval or a scientific-record write.
Researchers are not required to annotate the whole library to use Auto R.

Automatic source reading can supplement a selected table or excerpt with an
exact note linked to its candidate entry. The original selected evidence stays
intact; additions use only remaining source allowance and unit capacity. A note
can have its own citation group for the same paper, and the UI warns against
applying it to the whole table. Corrected or withdrawn entry associations prevent
stale publication/retry and mark saved results historical. Ordinary free-form
paper Graph retrieval remains outside the default configuration.

Primary text repeated in a source's evidence-unit metadata is sent to the model
once, with an explicit pointer in that unit. Stored originals remain unchanged.
Source budgeting uses the same projection so otherwise eligible full tables do
not disappear merely because their text is duplicated in the transport object.

Reaction candidate cards offer **Review and record reaction target**. Structures
and rationale are prefilled and editable; optional current-hypothesis links are
context-only. Editing resets confirmation. The server re-encodes all concrete
reactants/products and checks generation-time goal/Brief and current sources
before creating inferred Evidence and an unknown-outcome Reaction. Legacy or
missing goal bindings need a new candidate. Hypothesis/source changes require
renewed review; retries reuse the same request identity. Recording a target does
not approve an experiment or create a measured result. Original suggestions and
reviewed edits remain separately saved. Dataset UI and CSV identify planned
targets; reporting success/yield requires a different, appropriate result source.

Candidate cards show **Product element sources**. If a product contains a
non-hydrogen element absent from all listed reactants, the target cannot be
recorded until a donor is supplied or the structure corrected. SVG/JSON exports
and later candidate context retain the check. Planned-target revisions also
check declared non-product structures, including explicit reagent structures.
Named ancillary inputs without structures cannot resolve a missing source.
Matching element presence never establishes balanced coefficients, byproducts,
isotope provenance, atom mapping or feasibility; these limits stay visible.

Chemical figures and saved image leads now include **How the paper describes
this figure**. It shows the caption-derived purpose and up to six resolved
body-text figure-number references, retaining original quotes/pages and marking
bounded excerpts. Mechanisms, proposed schemes and catalyst preparation are
distinct from captions explicitly saying reactions were tested in the work.
This classification does not verify experimental success. An experiment entry
appears only when its exact source span includes the explicit reference; it is
still a link to the whole figure, not a detected molecule or an arrow. Corrections
and retractions refresh these links and invalidate stale lead publication.

Automatic image leads now require a stable prediction across the original crop
and its 90-degree rotation. Disagreement or an unresolved second transcription
is shown in candidate details and excluded from automatic recall. Both outputs
remain available; an explicit correction may still be used as an unverified
lead. Agreement does not establish chemical identity or experimental roles.
Evaluations shows the saved, hash-bound fixed-crop development results separately
from project literature checks, with parseability, full identity and stereo-case
counts. A worker change marks the saved results historical.

Manual edits now save automatically after 1.2 seconds without further input, once
required fields are complete. The revision reason is optional in the UI and gets
a researcher-correction default. Incomplete edits remain session-local drafts,
including across reload; conflicting newer versions or save failures pause
autosaving and retain the draft. The explicit save button remains available.
Retrying the same save reuses its request identity.

Saving a correction recomputes the automatic proposal in the same transaction.
The proposal respects the corrected stage objective, open questions, competing
predictions, chosen action, waiting requirements, cleared actions and stop/block
decisions. It does not replace an explicit measurement wait with generic reading
just because literature exists. Missing source references block a previously
ready action; resolved or paused questions are not silently restarted. Source
events still recompute recommendations in the background. Migration 139 refreshes
existing projects with this policy; canonical input hashing prevents duplicate
versions caused by JSONB key ordering. This remains planning support, not semantic
acceptance of a hypothesis or automatic scientific-record promotion.

Each save appends a revision under optimistic version and context checks. Reusing
an identical request is idempotent; stale edits cannot overwrite newer revisions.
Brief or formal-record changes mark the plan as needing review. Source access and
lifecycle are checked again, including references outside the recent chat window.
The state survives service restart and ordinary chat receives only a bounded,
planning-labelled view. A chat summary is not the authoritative record.

Recorded links between a formal hypothesis and its supporting, opposing or
contextual evidence are now included in that continuity check. Adding a link
invalidates an old next-action decision even when the hypothesis version has not
changed. The “假设的关联依据” panel shows the recorded relationships and counts;
relationships outside its display limit still participate in change detection.
An updated automatic suggestion cannot execute while the saved manual plan
still requires review. Manual choices and the old decision remain available for
comparison; no evidence relationship automatically proves or refutes a hypothesis.

Managed original-source availability now follows a formal record into planning.
If a paper is archived, its original file changes/disappears, its retained
chunk/OCR binding is replaced, or a measurement original becomes unavailable,
the record stays in history but is excluded from current planning evidence.
“需要重新核对的来源” explains the affected records; “用已有记录规划” disables
new selection of unavailable sources. Recorded support/opposition remains
visible with a historical-source label. Restoring the exact original source
permits a fresh check; the application does not rewrite the old Evidence row.

This also follows the ancestors of a recorded reaction target. For example,
archiving a paper invalidates a target based on it and a later target based on
that target. Structure search and new approvals exclude the unavailable chain;
restoring the exact source allows a new check. Revising an upstream structure
or result does not silently move an old target to the new version. The target's
review, inferred basis and unknown outcome stay in history. Citation previews
now separately explain when the record version is unchanged but its upstream
source is unavailable. Traceability does not establish a feasible reaction or
an experimentally observed product.

Automatic source reading now handles every question selected for an action,
in its selected priority order. The retrieval detail shows completed, timed-out,
interrupted and not-started question steps. Questions share one action allowance;
completing retrieval does not mean the scientific questions are resolved.
Completed steps survive worker restart, while edits to a remaining question
invalidate the old task input. When an action makes partial progress, the next
bounded read can focus on only the unfinished questions. Already completed
reading and field checks are followed through to the next pending step, so the
workflow can reach a genuine waiting state without requeueing finished work.

The acceptance seed is `tests/fixtures/research-foundation-baseline.json`. It
contains two real-source positive checks, labelled synthetic contrasts and the
minimum research-cycle scenario. It awaits researcher review and is not an
exhaustive held-out benchmark. Run the local positive-source check with:

```sh
node --env-file-if-exists=.env scripts/evaluate-research-foundation.mjs PROJECT_ID
```

Reports go to ignored `runtime/evaluations/`; no external model call or formal
scientific write is made by that evaluator. Policy, database and browser tests
cover the planning contract and recovery. Full feedback/replanning and mode-specific
research strategies remain V3-T15–T19 integration work.

The optional `AUTO_R_ENABLE_WORKSPACE_SOURCE_GRAPH=true` adds a source-graph
channel to hybrid and Agentic chunk retrieval. It follows one candidate entry's
explicit source links and retains exact note/row scopes. It does not add another
vote for a plain chemical-name match or infer reaction relationships. Graph and
entry versions are checked again when fused, resumed or published. The flag is
off by default pending corpus relevance acceptance; the trace reports actual
paths, limits and channel status.
Graph v4 preserves a separately discovered entry path even when the source was
already a direct keyword seed. Traversal still counts each source/entry state
against its limit and rejects cycles and paths through a second entry. In
provenance-only mode it skips source leaves without entry links; explicit known
chemical names restrict starting identities rather than matching a shared word
such as "acid" to a different chemical. Earlier bindings require fresh retrieval.
Context resets caused by changed results, structures, image leads, source
readings, project requirements or Program experiences preserve the original
paper-scope receipt. New analysis may refresh derived evidence, but cannot
reinterpret the selected document identities or accept a replaced original file.
Plans classified as data/image-only analysis do not trigger literature retrieval
merely because the model also suggested query terms. Explicit mixed paper/data
requests retain their separately bound literature path.

In Research Progress → Next action proposal, choose Computation/modeling to
define a method, expected output, Python program and time/output limits. Select
1–20 current input records through Linked records; the advanced input preview
shows the exact source-object shape supplied as `INPUT`. Assign a JSON object to
`RESULT`. The execution image currently provides the Python standard library.
Edits to the computation or its selected sources return the draft to waiting.
Only a saved ready computation can execute; an unsaved editor cannot run the old
plan. Completed outputs appear under Research action results as derived data,
with an exact JSON download and source/program/runtime provenance. Changed
inputs mark historical outputs as stale. Manually entered and model-generated
programs remain subject to review; neither path establishes scientific validity.
The calculation editor now also offers **Draft computation automatically**. It
sends the current draft goal, selected source objects and complete saved project
requirements to the configured model. Generation records are separate from the
research plan (Migration 168); repeated request IDs reuse the saved outcome.
Missing inputs yield a needs-input response; valid definitions must pass Python
syntax and supported-module checks before filling the editor. Input/version or
requirement changes and cancellation prevent application. Editing or navigating
away also prevents late browser responses from overwriting the current draft.
Filled code remains awaiting-input until explicitly marked ready. Generating a
program does not execute it or establish mathematical/scientific correctness.
If a matching generated draft was saved before a page or response interruption,
the editor offers **Restore saved draft**. Reading it does not call the model;
adoption rechecks ownership, the exact editor scope and current project inputs
and requirements. A changed scope or late response cannot overwrite new edits.
Expired running generations remain recorded as interrupted/failed with unknown
usage explicitly retained, rather than being presented as free or successful.
When a conversation uses a completed computation, its full projected content and
owned output artifact are rechecked against current inputs before model execution
and publication. A changed computation context stops publication and refreshes
on retry, preserving earlier usage and any explicitly selected paper scope.

Research outcome comparisons use facts saved with adjacent planning versions.
Earlier versions without a stored snapshot cannot be reconstructed from today's
records. New result records and revisions are separate, and incomplete retained
record lists show unknown addition counts. These facts do not score scientific
success or replace researcher review.

The research-progress panel now includes “研究周期验收”. It checks the latest
approved batch against current measurements, original-file hashes, completed
analysis and a subsequent source-linked plan. “核验保存与恢复” re-reads those
records in a fresh local process and saves an exact-snapshot receipt. The
source-review details distinguish old approvals missing newer binding metadata
from fields that differ from the approval snapshot. Hypothesis definition changes
invalidate the old binding; result-feedback assessment revisions alone do not
redefine the hypothesis. These explanations do not automatically approve sources.
The
researcher can then record expected benefit, observed outcome, limitations and
an accepted/changes-required decision. Acceptance requires all preceding gates;
simulation/historical replay does not satisfy prospective-result acceptance.
Changed results, hypotheses, source versions or original bytes leave the old
review historical. Only the current matching review provides the qualitative
baseline displayed with the outcome comparison.

The evaluation page's runtime stages show the latest parsing attempt separately
from retained usable versions. Knowledge cards count only for the current chunk
set. Current source-reading tasks include local actions and paper-chat routes,
with recorded start/update times and retry attempts. Expired leases show
recovery, and missing source counters or historical times remain unknown.
Source-text tokens are separate from model input/output and billing; duplicated
primary/evidence-unit copies do not add another source-text token contribution.

An imported-source choice restricts provenance; it does not by itself select a
research action. Status, explanation and brief-correction requests retain their
own intent and do not start another paper analysis. Network-only prohibitions
can still permit requested project retrieval. Explicit research controls keep
their direct path when appropriate, and saved paper workflows retain completed
work on retry. An intent quote that is not grounded in the current message cannot
trigger adaptive retrieval or proposed memory/brief changes. Execution claims
distinguish negative statements and full-document coverage from a read excerpt.
## Workspace record graph snapshots

The research-progress panel includes “研究记录关系图”. Opening it captures a
derived view of current formal evidence, hypotheses, reactions and results,
checks managed original sources and reuses an identical saved snapshot. Searches
accept record names, Chinese name fragments and record IDs; two-hop traversal
returns at most 80 records and 160 visible relationships. Filtered/limited views
are labelled and do not imply complete coverage.

Migration 170 stores immutable snapshots separately from the approved Agent Run
graph workflow. It neither creates a Run nor records researcher approval.
Unavailable sources are excluded from current projection. A source change during
capture rejects the response; prior snapshots remain historical and are not
current evidence. The history selector lists the latest ten snapshots. Planned
targets retain unknown outcomes and context-only relationships.

`GET /api/projects/:projectId/record-graph` accepts optional `q` and `snapshot`
parameters. All snapshots and history are project-scoped. The response includes
the snapshot identity/currentness, full counts, bounded nodes/edges/paths and
excluded-source diagnostics. A saved graph is traceability of recorded content,
not independent scientific validation or a complete literature reaction graph.

New private-project chats with measurement records use `current-record-graph-v2`:
their result selection binds a persisted snapshot and the retained formal-state
hash. The snapshot is rechecked on replay, after generation and in the publication
transaction. A graph-only change resets derived context on explicit retry while
retaining prior usage and the selected paper scope. Old graph-v1 checkpoints keep
their original citation behavior. Answers that used graph relationships can open
the referenced snapshot even after it leaves the latest-ten history list.
The snapshot payload is now `workspace-record-graph-v2`; earlier v1 snapshots remain
readable history. This is deterministic record traversal, not a new model judgment.

Graph capture carries the task cancellation signal through recursive source
verification, PDF hashing and raw-result reads. Cancellation is checked before
work and between reads, and abortable file APIs stop active file processing.
An already-issued database query may finish before cancellation is observed.
Cancelled verification does not cache a missing-file judgment. Browser request
disconnects abort graph capture and remove the temporary request listeners.
An already-inserted derived snapshot is retained; no cancelled answer is published.
