# Auto R V3 Development Roadmap

This document is the living implementation order for Auto R. Update it in the same commit as every milestone that changes a module status, dependency, or capability boundary.

**Last updated:** 2026-09-14

**Current delivery priority (user instruction, 2026-09-14):** “不一定就直接尽善尽美你先快速把V3实现 我们先看看效果”. Finish the full V3 feature surface and a usable end-to-end local preview first. Fix broken workflows and regressions, but defer expanded accuracy benchmarks, exhaustive reference curation and scientific-quality optimization until after hands-on use. Existing T01–T19 quality criteria remain recorded below as follow-up work; an unchecked quality criterion does not by itself mean the feature has not been implemented. The user owns the real research cycle. Do not claim independent scientific validation or label missing functionality complete.

## V3 first-use delivery check — 2026-09-14

The V3 software feature surface is available for local trial. The table below records implementation/interaction checks, not independent chemistry accuracy. The original detailed criteria remain below for subsequent quality iterations. No actual experimental result or researcher acceptance was created for this delivery.

| Item | Implemented trial surface | Evidence checked |
| --- | --- | --- |
| T01 | Retained-input retrieval evaluation, source/quote checks and replay | `paper-retrieval-evaluation.test.mjs`, `paper-retrieval-replay.test.mjs`; partial-reference limits remain explicit |
| T02 | Intent/source routing, corrections, retries and cancellation | `paper-query-lifecycle`, `paper-document-scope`, chat lifecycle regressions |
| T03 | Local chunk embeddings and incremental index | Actual project index ready: 1,454/1,454 eligible chunks; excluded chunks counted separately |
| T04 | Keyword, vector and entity fusion in chat | Hybrid retrieval implementation and channel browser tests |
| T05 | Bounded evidence context and optional local reranking | `evidence-context` tests and reranking UI regression; evaluated rule default retained |
| T06 | Knowledge cards, source observations, model role drafts, review and entry associations | `LiteratureKnowledgeCard`/`SemanticRoleReview` mounted in document panel; semantic-role database/browser regression |
| T07 | Native parsing, OCR, figure/table repairs and molecular-image candidates | Native clipping deployed for both affected papers; NBS 15-row/44-cell repair retained; figure/structure browser regressions |
| T08 | Bounded multi-round Agentic retrieval with persisted checkpoints | `retrieveWorkspaceAgenticChunks`, chat/lifecycle tests; actual channels and stop reasons shown |
| T09 | Source/record graphs with quote-bound relations and current-version checks | Graph scope/workspace graph/role-link lifecycle and browser tests; automatic source graph needs reviewed associations |
| T10 | Shared project memory, context corrections and restart continuity | `chat-context-continuity` and chat/browser regressions |
| T11 | Progress stages, real task state, elapsed time and separate usage counters | Runtime-stage lifecycle and interface regressions |
| T12 | Consolidated working documentation | Current primary documents and retained original T01–T19 scope |
| T13 | Running local service, production frontend build and recovery workflow | Actual local service and current index; retained recovery tests; real research cycle remains user-owned |
| T14 | Versioned research plan, authoritative source links and stale-plan handling | `ResearchProgressPanel`; source/record lineage and continuity regressions |
| T15 | Next-action comparison, bounded reading/analysis/computation and continuous cycles | `ResearchActionRuns`/`ResearchCycles`; action/cycle/database regressions |
| T16 | Evidence/competing-hypothesis review, plan drafts and editable autofill | Proposal/plan components mounted; source-review/autofill/approval regressions |
| T17 | Results, revisions, descriptive batch analysis and next-cycle planning | Measurement/history and record-driven research regressions; no simulated result promoted to actual research |
| T18 | Mode-specific constraints and model-proposed strategy/rationale | `research-proposal-policy`, `research-mode-strategy-policy`; mode/strategy approval lifecycle tests |
| T19 | Research-progress panel and before/after outcome comparison | Panel mounted in primary workspace; outcome/history/interface regressions |

Historical checks: 1,138 default tests passed (111 opt-in skips); 32 database chat/lifecycle tests passed; 62 interface tests passed; 9 shared-Python parser tests passed. Provider/settings and startup checks passed (6 tests), and frontend production build passed. Model destinations must be explicitly configured.

First-use path: open the project chat, review **研究进展**, use the proposed next action or ask for competing explanations, review the resulting hypothesis/experiment draft, then use **录入结果** after an actual experiment. The existing project already has approved experiments, so its waiting-for-results state is expected. Broader source extraction, chemical interpretation and strategy quality will be refined from trial feedback; they are not claimed perfect or independently validated.

**Native clipping repair, 2026-09-14:** `native-clip-visibility-v2` removes wholly clipped fill-only text from disposable in-memory PDFium pages, requiring identical rendered pixels. Original PDFs and old extraction versions remain. Unaffected pages retain the original backend; affected pages keep its renderer/line geometry and use individual word geometry so table columns do not collapse. The 26-document/232-page local audit identifies 10 affected pages in two documents, all passing pixel comparison. The Zr/Ti recovery passage returns once instead of 34 times; the NBS table repair retains 15 rows with 44 image-checked numerical cells. New extraction profiles preserve repair receipts and source-page annotations. Full default tests pass (1,138 plus 111 skips); the 32 database chat/lifecycle tests also pass. Wider parser precision evaluation is deferred to post-preview quality work.

**Matched context retention and stage control, 2026-09-14:** Original bagasse-paper
pages 3–5 distinguish catalyst-synthesis centrifugation from filtered recovery in
the reused esterification procedure. It is retained as a stage-specific negative
in `runtime/evaluations/paper-regression-hjbR6d` (five positives, two negatives;
nineteen documents unjudged). Local comparison `local-reranker-1789367567372.json`
found all five known papers with rule ranking but retained only four target passages.
The context assembler had dropped additional keyword-selected windows. Source
context v3 now retains validated same-document/set keyword windows before heuristic
extras, preserving unit and token limits and recomputing pages from current sources.
Frozen-candidate replay and `local-reranker-1789368524043.json` retain all five target
passages; the original ten-case captured pool still retains 10/10 known evidence.
Both local model variants retain 4/5 and add latency, so production reranking stays
disabled. Default tests pass 1,136 (111 conditional skips) and research integration
32/32. These are development comparisons, not full independent accuracy.
The API was restarted after confirming idle queues. Test logs use the
`/private/tmp/auto-r-keyword-context-` prefix; no production model setting changed.

**Replayable retrieval inputs, 2026-09-14:** CLI reports now retain the exact
reference snapshot/hash, actual corpus bytes/hash and execution runtime metadata.
Corpus snapshots are content-addressed, reused and published only after writing.
The offline replay command verifies retained inputs, rejects changed references,
corrupted corpus bytes and escaped paths, and compares current-code results without
database or model calls. `paper-retrieval-1789366530739.json` replays identically
at `runtime/evaluations/paper-retrieval-replay-POyqDo`; the same corpus snapshot was
reused across two reports. Tamper/path tests pass. This improves reproducibility
without turning partial labels or reproduced scores into independent acceptance.

**Runtime verification and durable logs, 2026-09-14:** Current-host recovery tests
pass 7/7, measurement-workbook checks 12/12, isolated pgvector 1/1 and real PaddleOCR
deployment/source/replay 1/1 using the existing rasterized-paper manifest and shared
Python 3.11.16 environment. OCR coverage is a rasterized workflow regression, not
independent physical-scan accuracy. Audit v4 copies complete test logs and the
reference suite into its own directory and verifies copied log hashes, instead of
depending solely on temporary paths. `runtime/evaluations/v3-completion-audit-C07D5j`
retains five verified log copies, all 19 requirements and the separate user-owned
research-cycle boundary. Software completion remains unproven; the historical
reference still has incomplete independent judgments and changed code bindings.

**Reference quote coverage, 2026-09-14:** Evaluation references now reuse the
complete source-quote validator instead of accepting any overlapping source
segment. Missing mapped text, invalid page zero and fabricated section labels
cannot count as valid evidence. Verified generated section/table context remains
supported, including knowledge-card section metadata. Offline review HTML embeds
the same validator dependencies. Quality policy v3 invalidates older cached checks.
Default regression passes 1,134 (111 conditional skips), offline review browser
checks pass 2/2, and original ten-case known-evidence coverage remains 10/10.
The six-document centrifugation references also retain their prior results with
no source errors (`paper-retrieval-1789364556878.json`); the broader ten-case report
is `paper-retrieval-1789364678226.json`. All are development/partial evaluations,
not independent full-corpus acceptance.
Five database lifecycle checks also pass. The API was restarted after confirming
idle queues. Test logs use `/private/tmp/auto-r-reference-coverage-` prefixes.

**Reference extension workflow, 2026-09-14:** The known-regression preparation
tool now accepts an optional additions file. It creates a derived draft, rejects
replacement of existing document judgments, validates new quotes/pages against
current sources and preserves the original input, additions and parent hashes.
Extended the centrifugation control to five proposed positives and one negative
in `runtime/evaluations/paper-regression-2mnjgU`; twenty corpus documents remain
unjudged. `paper-retrieval-1789364183441.json` records 3/5 known evidence in Top-5
and 5/5 in Top-10. Candidate ordering is unchanged from the prior three-positive
run; this is additional labeling, not a retrieval-score improvement. Fifteen
reference/scoring tests pass, and the original/derived version chain is verified.
The extension remains development-used and is not complete independent acceptance.

**Operation-inflection retrieval, 2026-09-14:** The resumed centrifugation control
run completed at `runtime/evaluations/paper-retrieval-1789362543006.json`: the third
known positive was at rank 7, not absent. Inspection also identified preparation
and general-discussion candidates, so no document-ID ranking boost was introduced.
Original PDF page 3 of the starch catalyst paper confirms a reuse procedure using
“centrifuged”, while its introductory passage uses “centrifugation”. Topic fallback
now matches complete operation terms through the existing operation vocabulary,
deduplicating aliases and preserving compound/negative terms. In that paper, the
retained evidence expands from only page 2 to include the actual page-3 procedure.
Magnetic stirring and separation remain distinct. The original ten known-source
cases retain 10/10 evidence coverage; the three-positive control still has 2/3 in
Top-5, with unjudged candidates and no full-accuracy claim. Reports:
`paper-retrieval-1789363536896.json` and `paper-retrieval-1789363537756.json`.
Default tests pass 1,132 (111 conditional skips) and both query/database lifecycles
pass. Original source files and reference labels were not changed.
The API was restarted after verifying idle queues and the actual listener process.
This follow-up is local work after the pushed `2e0555d` checkpoint.

**Source operation wording, 2026-09-14:** `source-observations-v8` and the knowledge
card operation filter separate stirring/separation wording from filtration,
centrifugation, washing, drying and distillation. Exact mention offsets are retained;
execution and target remain unassessed, including negative and hypothetical wording.
No new project results or assigned experiment operations are inferred. All 26 local
cards rebuild with 312 exact mapped mentions and the same 66 candidate entries.
Default tests pass 1,131 (111 conditional skips), research integration 32/32,
document browser checks 7/7 and the frontend build pass. This improves source
organization, not independent chemical interpretation accuracy.
The API was restarted after all four work queues were confirmed idle. Test logs
use the `/private/tmp/auto-r-operation-wording-` prefix.

**Real-paper reference extension, 2026-09-14:** Original pages were visually
checked for two further magnetic-recovery controls: the one-step carbon-acid
deactivation paper specifies centrifugation on PDF page 2, and the soybean saponin
acid-oil paper specifies centrifugation in its reuse controls on page 3. The
derived development reference `runtime/evaluations/paper-regression-D8TXUK`
retains four proposed negative judgments and its parent chain back to the original
two-label frozen input. The carbon-aerogel paper remains unjudged because the
reviewed passages do not establish a specific recovery procedure. Twenty-two
corpus documents remain unjudged. `paper-retrieval-1789356331111.json` retains
unchanged candidate ordering, one known negative in Top-5 and no source errors;
this is expanded reference coverage, not improved retrieval accuracy or complete
independent acceptance. No external model calls or formal research records.

**Negative-control quality checks, 2026-09-14:** Fixed automatic quality checks
that incorrectly required positive recall for negative-only cases. Policy v2
checks positive coverage when positive references exist and separately flags known
negative candidates. UI shows negative/unjudged candidate counts separately from
false relation confirmations, without replacing absent historical metrics with
zero. Unit and mobile browser checks cover this distinction; older cached checks
are invalidated by the policy version, not overwritten. Full-corpus accuracy
remains unverified with partial labels.
Default regression passes 1,130 with 110 conditional skips, five quality browser
checks and five database checks pass, and the frontend build succeeds. The API
was restarted after confirming all four queues idle. Test logs use the
`/private/tmp/auto-r-negative-quality-` prefix.

**Real-paper negative controls, 2026-09-14:** Began a new magnetic-catalyst-recovery
question before scoring. The 26-paper text scan exposed magnetic stirring and
bibliographic magnetic-catalyst mentions. Original PDF method pages were visually
checked for two controls: the sulfated Si-doped zirconia paper states filtration
recovery (page 3), and the chitosan/silica biomass catalyst paper states centrifugation
(page 4; preparation stirring checked on page 3). The two proposed negative labels
are frozen in `runtime/evaluations/independent-1789354845466/frozen-suite.json`;
the other documents remain unjudged. Fixed the preparation CLI's unconditional
positive-label override and made explicit document IDs authoritative. Evaluation
reports now bind current execution-code hashes and distinguish negative candidate
ranks/counts from confirmed-answer errors. `paper-retrieval-1789355142907.json`
records one known negative at rank 3, with four unjudged Top-5 candidates; source
checks pass. Ranking matches the initial report `paper-retrieval-1789354967630.json`.
No external model call or whole-corpus scientific acceptance was performed.

**Automatic association source-change checks, 2026-09-14:** Automatic graph-mode
selection now rejects receipts bound to an older role-policy version or parsed
chunk set. The isolated lifecycle temporarily moves and restores its own PDF,
verifying that missing originals remove graph contributions and reject old bindings
while history remains. It then publishes a new parser extraction and chunk set,
verifying automatic mode becomes disabled and the old association stays historical.
The lifecycle and 1,128 default tests pass (109 conditional skips). Logs:
`/private/tmp/auto-r-role-source-change-db.log` and
`/private/tmp/auto-r-role-source-change-default.log`.
The API was restarted after all four queues were confirmed idle; no actual project
files or researcher reviews were changed by these isolated source-change tests.

**Confirmed-association automatic retrieval, 2026-09-14:** Graph v10 adds a
reviewed-only mode to hybrid and Agentic retrieval. With the graph setting unset,
scoped current accepted association receipts can select this channel automatically;
only assigned role nodes may seed it, and full source/binding checks still precede
use. Unreviewed graph seeds are not a fallback. Explicit false disables automatic
selection; true retains the broader opt-in graph. Checkpoints bind the graph mode
so resume cannot silently widen it. Isolated tests confirm default reviewed-mode
contribution, document/project scope, explicit disablement and removal after
withdrawal. The current project's setting is unset and it has no confirmed
association, so this change adds no graph call there until a researcher confirms
one. Default regression passes 1,128 with 109 conditional skips and full research
integration passes 32/32. The API was restarted after confirming idle queues and
the actual project's disabled graph mode. Logs:
`/private/tmp/auto-r-reviewed-auto-default.log` and
`/private/tmp/auto-r-reviewed-auto-chat.log`. No independent chemical-accuracy
claim is made, and the broader unreviewed graph remains opt-in.

**Main research-chain audit, 2026-09-14:** Six isolated database lifecycles pass
for record-driven replanning, Reaction target review, draft autofill, managed
source lineage, derived-target lineage and formal record dependencies. Six browser
checks pass across hypothesis review, experiment planning, batch feedback and
progress display. Logs: `/private/tmp/auto-r-main-cycle-audit-db.log` and
`/private/tmp/auto-r-main-cycle-audit-browser.log`. T16's outdated implementation
status now reflects the existing planned-target review path. Concrete structure
and source checks establish a reviewed target, never an observed successful
reaction. Broader proposal/method quality remains open; the user's actual research
cycle is separately tracked and not a software-delivery blocker.

**Associated-role graph traversal, 2026-09-14:** Graph v9 permits current
researcher-linked roles in entry-only retrieval. Chemical-name seeds remain scoped
to matching original mentions. Role walks lock to the assigned entry and must
actually traverse it before returning entry sources; shared notes cannot bridge
another experiment. Returned context retains the role's original quote and the
entry association separately from the result source. Fourteen graph checks,
1,128 default tests (109 conditional skips) and both isolated entry/role database
lifecycles pass. `runtime/evaluations/literature-graph-YKZW6i` records zero source
or path violations on the local corpus. Real associations are absent in the current
project, so their positive/negative traversal is fixture-verified. The API was
restarted after confirming idle queues; the graph channel remains opt-in.

**Role-to-entry workflow integration, 2026-09-14:** Migration 172 adds immutable
association history. Scoped read/save endpoints and the role-review panel now
support entry selection, original-quote display, explicit version-bound confirmation,
save, removal and reload recovery. Graph v8 includes only current associations as
researcher-linked source interpretations, preserving unresolved molecular identity.
Source/role/entry changes invalidate old bindings. The isolated lifecycle verifies
idempotency, cross-project rejection, immutable history and graph invalidation;
mobile browser coverage verifies conflict preservation, renewed confirmation,
reload and removal. Default tests pass 1,127 with 109 conditional skips; full
research integration passes 32/32, PostgreSQL integration passes, both role browser
checks and the frontend build pass. Migration 172 and the full workflow are now
deployed after confirming idle queues. The actual project's original source
lookup remains available; no real association or researcher confirmation was
created during deployment. Logs use `/private/tmp/auto-r-role-entry-` prefixes.

**Role-to-entry association policy, 2026-09-14:** Added a source/version-bound
policy for explicit researcher association of a reviewed role with an active
literature experiment entry. It preserves both original quotes, role and entry
review versions, assertion state and unresolved chemical identity. Four focused
tests verify explicit confirmation, cross-document/set rejection, wrong pages,
retracted or ambiguous entries, changed reviews/text and detached history snapshots.
This is implementation groundwork under T06/T09: persistence, endpoint and UI
integration remain unfinished, and the policy is not deployed as a user workflow.

**Fresh synthetic role challenge, 2026-09-14:** Eight new cases were frozen before
their first model run, covering attribution, negation, workup/analytical roles,
material labels and source-text instruction injection. The first run
`semantic-role-provider-3Nn7a8` passes 5/8: three first-person statements incorrectly
received unclear origin. `semantic-role-drafts-v3` explicitly recognizes authors'
first-person cues without transferring quoted prior-author statements. The same
unchanged texts and expected tuples pass 8/8 in `semantic-role-provider-0TNNLP`;
the original development suite passes 8/8 in `semantic-role-provider-pDV0oq`.
All artifacts are under `runtime/evaluations`. Only synthetic text was sent to
the configured provider. The first failure is retained and the challenge now
carries development-used exposure; these results are not real-corpus independent
scientific acceptance.
Offline replay `semantic-role-replay-OVRlNv` reproduces the corrected eight cases
without another model call. Default regression passes 1,123 with 108 conditional
skips and the isolated role lifecycle passes. The API was restarted after all four
queues were verified idle. Logs: `/private/tmp/auto-r-role-origin-default.log` and
`/private/tmp/auto-r-role-origin-db.log`.

**Reviewed roles in graph retrieval, 2026-09-14:** `literature-source-graph-v7`
connects current accepted model-role reviews to source graph construction. Each
claim preserves review identity/version, corrected classification, assertion and
origin while chemical identity and experiment assignment remain unresolved.
Role context accompanies source retrieval and is checked against the current
graph on reuse/publication. Retraction or source invalidation removes the current
claim and rejects old graph bindings. Loading is project/document scoped and
bounded; immutable input receipts are preserved without rehashing reordered JSONB.
The isolated lifecycle covers corrected classification, review withdrawal,
cross-project exclusion and tampered role context. This is interpretation plumbing,
not independent chemical accuracy or automatic graph-channel enablement.
Final default regression passes 1,123 (108 conditional skips); full research
integration passes 32/32, including negated/cited interpretations and original
archive invalidation. `runtime/evaluations/literature-graph-Yq7Esy` preserves the
local 26-document graph check: 66 candidate entries, six role claims, no invalid
edges or workspace path violations. The actual project has no researcher-reviewed
model role yet, so the review path is verified with isolated synthetic fixtures.
The API was restarted after all four task queues were confirmed idle.

**Cross-module audit refresh, 2026-09-14:**
`runtime/evaluations/v3-completion-audit-OnsggX` preserves all 19 criteria, current
code hashes, the 1,123-pass default log (108 conditional skips), 59/59 browser
regression and 32/32 research integration. The initial integration failure was a
stale `source-observations-v6` expectation after the v7 upgrade; the failing log
and successful full rerun are both retained. The frontend build passes. The
audit explicitly separates the user's real research cycle from software delivery.
The ten reference cases still have zero complete independent reviews, and two
historical evaluation code bindings differ from current code. Software completion
remains unproven; retained source corpus identity still matches.

**Topic evidence retention, 2026-09-14:** The frozen ten-case keyword baseline
found all target papers but missed the loading-plateau quotation: an earlier
introduction tied the results paragraph and only one excerpt was retained.
Topic fallback selection now retains up to three equally ranked source windows
per paper within the unchanged total token budget, with separate chunk/page
identities. Sequential sentence offsets avoid resolving repeated sentences to an
earlier occurrence. Assessment cache version advances to 6. The retained local
reports `paper-retrieval-1789349145447.json` and
`paper-retrieval-1789349355463.json` under `runtime/evaluations` show known-evidence
Top-5 coverage increasing from 9/10 to 10/10, with no source violations or false
confirmations. The cases are development-used, partially judged and ineligible
for independent acceptance; no full recall/precision claim follows.
Default tests pass 1,123 with 108 conditional skips, and both isolated paper-query
and document-scope lifecycles pass. The API was restarted after all four queues
were confirmed idle. Logs: `/private/tmp/auto-r-topic-windows-default.log` and
`/private/tmp/auto-r-topic-windows-db.log`.

**Role-query coverage, 2026-09-14:** `literature-source-graph-v6` resolves equal
seed scores in favor of a fully matching explicit role only when the query names
that role. Partial matches, role-free queries, known chemical-identity restrictions
and entry-only walks keep their previous behavior. The same six encoded-role
queries now find six original sources (previously five); the retained comparison
is `runtime/evaluations/literature-graph-6YOJGs` versus `literature-graph-WX6VJ5`.
Graph nodes/edges and all five chemical-query source sequences are unchanged.
No source/path violations were found. These are developer-derived coverage cases,
not independent relevance labels; the graph remains opt-in.
Default regression passes 1,122 with 108 conditional skips; both isolated
entry/role database lifecycles pass. The API was restarted after all four queues
were verified idle. Logs: `/private/tmp/auto-r-role-ranking-default.log` and
`/private/tmp/auto-r-role-ranking-db.log`.

**Role-label evaluation, 2026-09-14:** Extended the local graph audit with
role-derived query coverage and code hashes. The preserved baseline
`runtime/evaluations/literature-graph-CyrMSJ` exposes a clipped parenthesized subject
and one source miss. Sentence-boundary matching and balanced subject delimiters
fix the clipping (`source-observations-v7`). The new audit
`runtime/evaluations/literature-graph-WX6VJ5` retains 66 candidate entries, six role
claims, zero invalid source edges and zero workspace path-boundary violations.
Five of six role-derived queries find their encoded source; this is implementation
coverage, not independent scientific accuracy. The changed claim set prevents a
direct accuracy comparison with the four-claim baseline. Generic catalyst wording
still misses its source under bounded seeds. Default regression passes 1,121 with
108 conditional skips; keep graph retrieval opt-in while evaluation continues.
Two isolated database lifecycles also pass. The API was restarted after all four
work queues were verified idle; existing cards rebuild using the new observation
version without treating historical classifications as current.

**Source-role graph development, 2026-09-14:** `literature-source-graph-v5` adds
occurrence-bound explicit role claims, retaining analytical/reaction context and
unresolved identity/experiment assignment. Role paths preserve quotes and graph
bindings; entry-only retrieval excludes role leaves from its bounded walk. Graph
entry references now validate exact quoted pages instead of only the page envelope.
Real-corpus checking exposed generated table-position labels rejected by complete
coverage checks. The validator now recognizes only metadata-matching structural
labels, discloses them as generated context and prevents their use as original
chemical subjects/mentions. The local graph retains 66 candidate entries and four
role claims with no source issues. T06/T09 remain partial: this is source-role
provenance, not validated reaction identity, pairing or independent quality proof.
Validation: 27 focused checks pass; final default regression passes 1,120 with
108 conditional skips. Research integration passes 32/32, followed by two final
database checks after the generated-subject guard. Logs are
`/private/tmp/auto-r-graph-roles-final-default.log`,
`/private/tmp/auto-r-graph-roles-chat.log` and
`/private/tmp/auto-r-graph-roles-final-db.log`. The API was restarted after all four
queues were verified idle. The optional graph channel remains disabled by default
pending retrieval/chemical quality evaluation.

**Quote coverage hardening, 2026-09-14:** Source-bound role and formal-reference
validation now requires every quoted non-whitespace character to be covered by
a page-bearing segment, matching retained member text when present. Generated
whitespace separators remain allowed. Thirteen role/context checks pass, including
missing prefix/suffix mappings, a page-less member and mismatched retained text.
This prevents partial source overlap from being treated as complete provenance.
The follow-up default suite passes 1,115 tests with 108 conditional skips and the
full isolated research integration passes 32/32 (logs:
`/private/tmp/auto-r-coverage-default.log` and
`/private/tmp/auto-r-coverage-chat.log`). A local check of all 1,750 current project
chunks accepts all 6,271 page-bearing retained member mappings. This checks source
mapping compatibility, not chemical meaning. All four work queues, including role
drafts, were idle before restarting the API with the fix.

**Delivery responsibility, 2026-09-14:** The user will perform the real research
cycle. Software delivery still requires full implementation, regression and
extraction/retrieval quality evaluation. Actual experiments, scientific outcomes
and researcher acceptance are separately tracked research validation, not blockers
for software delivery. Software completion must not imply scientific validation.

**Persisted semantic-role workflow, 2026-09-14:** Knowledge cards now support
selected-source generation, immutable source/draft snapshots, versioned human
classification review, cancellation and reload recovery (Migration 171). Research
integration passes 32/32; default tests pass 1,114 with 108 conditional skips;
PostgreSQL integration and seven role/document browser checks pass. The frontend
build passes. The API was restarted after confirming idle queues; the migrated
role table, current original-source lookup and service health were verified.
A proposed real-paper provider call was rejected by automatic approval review
before execution; explicit external-disclosure authorization remains pending for
that optional check. Synthetic provider checks remain the live-model evidence.
T06 remains partial pending broader interpretation and independent quality work.

**Acceptance mode consistency, 2026-09-14:** Design validation and acceptance now
share the minimum hypothesis count: one for reaction optimization/discovery, two
for mechanism research. Acceptance reads the mode from the approved plan version;
missing/unknown modes and duplicate hypothesis IDs cannot pass. Definition version,
statement and retirement checks remain enforced. Mode/definition unit coverage,
the isolated acceptance/restart and record-dependency database lifecycles passed;
the default suite passed 1,083 tests with 96 conditional skips. A further isolated
database lifecycle verified all twelve mode/strategy combinations through approval
and acceptance, using one hypothesis for optimization/discovery and two for
mechanism. The running API was restarted after confirming all three work queues
idle; service health and fresh-process project recovery passed. The actual project
remains incomplete: twelve planned experiments, no submitted results, and legacy
source bindings still require review. These checks do not establish independent
scientific or complete V3 acceptance.

**Current release:** V3 — chat-first research with shared project memory.

**Semantic role draft development, 2026-09-14:** Added a source-bound model-role
adapter covering active wording, analytical/workup roles, negation, hypothetical
use and locally quoted antecedents. Exact quotation and complete-name checks
reject ungrounded or clipped identities; drafts never become verified experiments.
The first synthetic provider run `semantic-role-provider-tU7Kkc` passed 6/8 and is
retained. Corrected attribution instructions and ethanol/methanol name boundaries
yield 8/8 at `semantic-role-provider-xlCLuy`; frozen code hashes were checked and
offline replay `semantic-role-replay-55pwA1` passes. Default tests passed 1,113 with
106 conditional skips. This is an evaluated development adapter, not a deployed
replacement for rule cards: actual-document coverage and persisted review/UI
integration remain to be developed and validated under T06.

**Full-scope audit refresh, 2026-09-14:**
`runtime/evaluations/v3-completion-audit-UU8l2S` retains all 19 original roadmap
rows, the complete source document, a code/document file manifest, completed test
log hashes and current project evidence. Browser regression passes 58/58;
research integration passes 31/31; default tests pass 1,110 with 106 conditional
skips. The actual index is ready at 1493/1493 and the record graph is current at
three nodes/two edges. The reference corpus matches, but all ten cases remain
development-used with zero complete reviewed cases. One historical code binding
differs: removing only the added `quoteSourceLocations` export reproduces the old
bound file hash; the old benchmark is still not labelled a fresh full-code run.
Real acceptance remains incomplete with twelve plans, zero results and missing
legacy source bindings. This audit explicitly leaves semantic/paper-graph quality
and the other unmet criteria open; it does not reduce V3 to software test counts
or claim that only a final human signature remains.

**Formal-reference quote pages, 2026-09-14:** Evidence/Hypothesis/target source
verification now checks quoted occurrences against chunk segment pages and
normalizes broad page envelopes to matching locations. Repeated occurrences are
retained within the declared page range rather than assigned arbitrarily. Native
page/OCR references locate normalized quotes and reject artificial joins across
nonadjacent pages, retaining OCR-run and approval checks. Thirteen focused cases,
the default suite (1,110 passed, 106 conditional skips), and full research database
integration (31 passed) passed. The actual acceptance snapshot remains unchanged:
twelve planned experiments, zero results, and missing legacy source bindings still
require review. Source-location validation does not establish semantic or research
cycle acceptance.

**Cancellable graph/source verification, 2026-09-14:** Graph capture now carries
the chat task signal through recursive Evidence dependencies, proposal sources,
managed PDF hashing and raw-result file reads. Pre-cancelled operations stop before
database/file work; cancellation between operations stops later sources and is not
cached as an unavailable-original judgment. Graph HTTP disconnects abort capture
and remove request listeners; the browser consumes its query cancellation signal.
Already-issued SQL can finish before a cancellation check. Four cancellation
cases, the result-chat propagation check, four database lifecycles, graph browser
coverage and the web build passed. Default tests passed 1,108 with 106 conditional
skips. This improves bounded stopping, not scientific or overall V3 acceptance.

**Source-location-complete evaluation identity, 2026-09-14:**
`paper-source-corpus-v2` fingerprints include segment locations, table/context
members, source kind/section and retrieval order in addition to text and pages.
Canonical serialization avoids object-key-order drift. Reference validation,
regression rebasing, original-source checks, evidence recall and evidence ranks
now share the quote/page matcher. The current 26-document corpus fingerprint is
`21011658f5d72c4f0fbcb4c924f897f69122e68b2a5757837f2594e314e34b38`.
The final code-bound known-case suite is `paper-regression-FSbRek`; prior suites
and reports are retained. A real local-model comparison at
`local-reranker-1789336299405.json` remains 10/10 known-evidence Top-5 for rules
versus 9/10 for both model limits, with median times 0.18/2.89/4.99 seconds.
The final unified scorer rechecked its saved selections without new inference:
`paper-source-rescore-bij8TW` preserves all three hit counts and reports zero source
violations or unavailable annotations. Default tests passed 1,104 with 106 skips;
13 focused cases and both offline-review browser cases passed. Production ranking
is unchanged. Independent complete labels and the actual researcher/result cycle
remain open; these known cases are not relabelled as fresh held-out evidence.

**Chat-bound record graph, 2026-09-14:** New private-project result chats bind
`current-record-graph-v2` to a persisted `workspace-record-graph-v2` snapshot and
the retained formal-state hash. Fresh/replayed generation and final publication
verify that binding; publication holds the project read lock. Graph-only changes
refresh derived context on explicit retry, retain superseded model usage and
preserve selected paper identities. Legacy v1 graph/citation checkpoints remain
unchanged. The answer can open its exact historical graph, including versions
outside the latest-ten selector. Full research integration passed 31 cases;
default tests passed 1,102 with 106 conditional skips. The final publication-race
database test and 26 result/scope unit cases passed after the publication gate
was added; graph-view browser coverage and the web build passed. This connects
record-based chat selection to durable provenance, not a validated paper reaction
graph or independently accepted scientific interpretation.

**Workspace formal-record graph snapshots, 2026-09-14:** Migration 170 adds
immutable, source-bound derived snapshots without creating an Agent Run or an
approval receipt. The research-progress panel can view/search current relationships
and the latest ten historical snapshots. Managed source checks exclude unavailable
evidence before projection; a second capture rejects intervening changes. History
is visibly marked non-current. Project isolation, same-content reuse, immutable
history, source failure, process recovery and project deletion passed a database
lifecycle; actual planned-target recording retains context-only edges. Four related
browser cases and full PostgreSQL integration passed, and the frontend build passed.
Default tests passed 1,100 with 106 conditional skips before the additional Chinese
name/record-ID search regression; that and result-selection checks passed 17 cases.
The actual project snapshot `WRG-EXAMPLE` contains three
nodes and two recorded relationships with no unavailable sources; repeat reads reuse
it. This closes the workspace snapshot/view gap, not validated paper reaction graphs,
independent semantic quality, or real research-cycle acceptance. Existing chat
result ranking still uses its established bounded record traversal; this change
does not claim every chat retrieval is backed by the new persisted snapshot.

**Cross-surface regression and graph retry scope, 2026-09-14:** The complete
browser run passed 57 cases without skips. The research database suite found an
obsolete v5 knowledge-card expectation; it now checks v6 and role-statement
arrays, and its five-case lifecycle rerun passed. All other cases in that run
passed. A separate database regression exposed and now verifies rejection of
graph node/edge retry keys reused across projects within one Program or across
information cutoffs. Same-scope retries still return the original record;
projection reuse is not bound to a single initiating Run. That regression joins
`test:chat-integration`. Five graph policy tests and the full PostgreSQL
integration test passed. Logs are retained in `/private/tmp/auto-r-v3-*` for this
session. These checks establish software regressions, not scientific completion.

**Explicit source role statements, 2026-09-14:** `source-observations-v6`
retains bounded passive statements that a source subject was used/employed/applied
as catalyst, solvent, substrate, reagent or internal standard. Subject text,
statement offsets, original pages and analytical/reaction/mixed/unknown context
are retained separately from unresolved molecular identity and experimental
assignment. Negated/hypothetical prefixes, dangling lists and unresolved pronoun
subjects are excluded. The knowledge-card UI filters and displays these claims
with original PDF links. Default tests passed 1,100 with 103 conditional skips;
six document browser cases, the source-context database lifecycle and web build
passed. The idle service was restarted and 26 actual cards rebuilt: seven role
statements passed exact offset checks, and all existing experiment entry IDs
were retained. This is one explicit-grammar extraction path, not full semantic
role resolution, general coreference or independent scientific acceptance.

**Labelled chemical identities, 2026-09-14:** `chemical-entities-v4` excludes
explicit deuterated/tritiated and isotope-labelled analogues from ordinary
curated molecule identities, while retaining distinct ordinary mentions and
their exact offsets. A current-corpus NMR passage containing "deuterated
methanol" no longer contributes a plain methanol identity. Default tests passed
1,099 with 102 conditional skips. After verifying empty work queues, the API
was restarted and all 26 knowledge cards refreshed to v4; original text remains
available and service health passed. This is bounded identity handling, not
general isotope nomenclature, solvent-role inference or complete T06 acceptance.

**Reaction-target handoff and recheck, 2026-09-14:** Three isolated database
lifecycles passed: reviewed target recording with process replay, record-driven
next-cycle planning, and bounded continuous research with scheduler restart.
Target records remain inferred with unknown outcomes and cannot become measured
training data. The review form now disables editing/confirmation during source
rechecks, retains edits afterward, and withholds the form after a failed refresh.
The frontend build passed. These software paths are implemented; the T16 gap is
scientifically validated reaction promotion and actual researcher acceptance,
not the absence of a planned-target recording path.

**Cross-page annotation checks, 2026-09-14:** Offline review retains excerpt
segments and shares quotation/page validation with the corpus sign-off gate.
When segment locations exist, a quote must overlap a segment on the declared
physical page; another page in the same chunk no longer suffices. Legacy excerpts
without segment locations retain their coarse page-list check. The cross-page
negative/positive sign-off test and both review browser cases passed. This improves
reference-location validation, not independent relevance or scientific judgment.

**Frozen regression review derivatives, 2026-09-14:** The offline review workflow
retains `source-suite.json` and creates an editable derivative with parent hashes,
instead of exporting modified content under an obsolete freeze marker. Known
regression lineage remains development-used through editing, browser restoration,
export and resealing; it cannot become independent held-out evidence. Annotation
lookup uses document identity before title, preventing same-title documents from
overwriting each other. Both browser cases passed; default tests passed 1,097
with 102 conditional skips. The real preparation flow generated
`runtime/evaluations/paper-review-1789332029322` for 26 documents and ten cases;
source equality and derivative bindings were verified. No actual researcher
judgments were submitted, and independent quality acceptance remains open.

**Current-corpus known-case regression, 2026-09-14:** A new frozen suite at
`runtime/evaluations/paper-regression-8SxTUH` retains the previous suite unchanged,
copies the current corpus and rechecks all ten exact quotations/pages. Cases are
explicitly development-used/proposed/partial, with parent hashes; they cannot be
relabelled as fresh held-out inputs. Regression snapshots detect edits. The runner
now retains corpus/candidate snapshots and partial selections, checks live sources
rather than its own captured rows, verifies key code bindings, and reports only
executed channels. Current results are `local-reranker-1789330102053.json/.md`:
known-evidence Top-5 is 10/10 for rules versus 9/10 for both 24/48-candidate model
settings; median scoring/selection time is 0.18/2.90/4.99 seconds. No source
violations or missing annotations were found. Default tests passed 1,096 with 101
conditional skips. Production reranking remains disabled. This closes the stale
regression-baseline issue, not full-corpus or independent scientific acceptance.

**Completion audit snapshot, 2026-09-14:** All 19 V3 requirements and current
observations are retained at `runtime/evaluations/v3-completion-audit-jLNpct`.
Current browser regression passes 55/55 without skips; the live index is ready at
1493/1493 and fresh-process recovery now matches the current acceptance snapshot.
The actual project still has twelve planned experiments, zero results, no source
supplemental review, no Agent Run and no persisted formal graph. The ten proposed,
partially annotated topic cases retain their exact quotations/pages, but their
frozen corpus fingerprint no longer matches the current 26-paper corpus. Preserve
the old input/report; create a new known-case regression baseline rather than
rewriting an old frozen hash or claiming fresh independent evaluation. Engineering
and scientific acceptance remain incomplete. Final real-cycle scope clarification
is pending; the original objective has not been narrowed.

**Report identity recomputation, 2026-09-14:** Quality-report verification now
recomputes SMILES identity, connectivity, reference stereo and applicable InChI
comparisons from saved raw predictions. Accepted rotation-agreement claims also
require the alternate raw prediction to encode the same identity. Coherent
summary flags cannot conceal a changed raw prediction. Truncated/unknown outputs
remain excluded rather than being promoted because their remaining text parses.
Unit cases and default tests passed (1,095 passed, 101 conditional skips); the
selected public report still validates at 55/64. This validates classifications
against retained predictions and labels, not the original image or the provenance
of an independently trained model.

**Evaluation report consistency, 2026-09-14:** The quality-status reader now
checks one-to-one frozen case identities, reference/image bindings, row-state
consistency and aggregates for exactness, connectivity, stereo coverage, families
and orientation filtering. A matching file hash alone cannot validate inflated
or contradictory counts. Original suite/hash/current-worker tests are retained;
new corruption cases reject inconsistent reports. The UI explains hidden
statistics when verification fails. The current public report still validates at
55/64. Default tests passed 1,095 with 101 conditional skips; five related browser
cases and the frontend build passed. This checks report integrity, not independent
image interpretation or scientific acceptance.

**MolScribe end-to-end development comparison, 2026-09-14:** Real vocabulary,
coordinate decoding, greedy generation and upstream graph reconstruction are
connected. Eighteen token round trips and nine malformed-sequence cases pass.
After a no-change dependency preflight, only RDKit 2025.3.6 was added to shared
Python; real OCR and seven Worker contract/transport tests passed afterward.
The matched synthetic set improves from 40/48 to 42/48 (four gains, two losses),
but the public set falls from 55/64 to 54/64 (one gain, two losses). Reports are
`molscribe-quality-DkumxN` and `molscribe-quality-EKSN3h`. The latter's rotation
gate still accepts eight incorrect identities. This does not justify a production
switch or independent-quality acceptance; the active model/report are unchanged.

**MolScribe decoder and weights, 2026-09-14:** Hash-pinned OpenNMT 2.2.0 inference
definitions run in the shared environment without installing the framework.
Six-layer full/stepwise decoder outputs agree within 7.15e-7 and cache reordering
passes. Official checkpoint revision `a0189776b7415b82795c7ee81eed311bf5c8724b`
was downloaded into project model storage (1,134,173,494 bytes) and verified against
its LFS SHA-256. Restricted CPU/mmap loading succeeds; all 351 encoder and 168
decoder keys/shapes/dtypes match strictly. The loaded first step has finite
[1,1,229] logits. This does not verify vocabulary semantics, sequence generation,
graph reconstruction or recognition accuracy. No production backend was changed.

**MolScribe preprocessing compatibility, 2026-09-14:** The inference-only RGB
adapter matches hash-checked upstream cropping plus Albumentations 1.1.0 grayscale
and normalization functions on all 48 frozen drawings and seven boundary images:
55 exact tensor matches. A real image also passes preprocessing into the adapted
encoder with finite expected feature shapes. Old augmentation dependencies were
not installed. Actual cv2 is 4.10.0 despite overlapping OpenCV distribution
metadata; the comparison records the imported runtime. Decoder, weight loading
and end-to-end recognition remain open; production MolParser is unchanged.

**MolScribe encoder compatibility, 2026-09-14:** Pinned official source at
`7296a30413eb55436702011efdff78131f66d162` includes its own Swin network; the earlier
built-in timm probe must not be generalized to that default branch. A development
adapter preserves upstream forward operations while bridging removed imports and
construction helpers, verifying the source hash and disabling implicit downloads.
The shared Python 3.11 / Torch 2.14 / timm 1.0.26 environment ran a 384x384 tensor
through it with finite [1,144,1024] output and the four original flattened hidden
states. No package downgrade or timm registry change occurred. This is encoder
compatibility only: weights, decoder, preprocessing and recognition accuracy
remain unverified. See [the compatibility record](ocsr-backend-compatibility.md).

**Alternative OCSR backend preflight, 2026-09-14:** Official MolScribe 1.1.1
installation constraints conflict with the shared NumPy 2.3.5/timm 1.0.26 stack.
A local no-weights Swin construction probe succeeded but showed missing legacy
attributes used directly by its encoder. No dependencies or weights were installed
and no production backend changed. The pinned-adaptation and matched-evaluation
work remains open; see [the compatibility evidence](ocsr-backend-compatibility.md).

**OCSR grayscale ablation, 2026-09-14:** Original isotope and ammonium drawings
were visually checked: their labels correctly show 13C and NH4+, so the failures
cannot be repaired by treating the predictions as equivalent formatting. A frozen
grayscale/contrast-normalized comparison ran all 48 images with the same local
model/revision/worker at `ocsr-grayscale-cNqK6v`. Exact identity fell from 40/48 to
38/48, with no gains and losses on CASE-020 (tetrahedral) and CASE-027 (double bond).
Isotope and salt families remain 0/3 each. This preprocessing is rejected for
production use; the current public report and production worker are unchanged.
The development tool retains every transformed image, hash and raw prediction.
Independent quality acceptance remains open; no expected structure was used to
silently repair a prediction.

**OCSR coverage replay, 2026-09-14:** Existing frozen synthetic predictions were
re-scored without another inference run at `ocsr-quality-replay-g43F1E`. The 48
images still give 40 strict matches: the ordinary tetrahedral family is 12/12
(four structures with three rendering variants), double-bond stereo 4/6, isotope
0/3 and salt 0/3. The isotope structures also have tetrahedral tags, so total
tetrahedral-tagged coverage is 15 images; it is not 15 independent structures or
15 successful stereo recognitions. Raw prediction/model bindings and image hashes
are checked during replay. The selected public 64-image report remains unchanged.
Synthetic evaluation now requires explicit `--set-current` to replace that
selection; default runs only produce artifacts. This improves reproducibility
and keeps adverse cases visible, but does not close independent OCSR quality.

**OCR and vector runtime recheck, 2026-09-14:** Real PaddleOCR integration passed
with the existing frozen two-paper raster manifest and the shared Python 3.11.16 /
PaddleOCR 3.6.0 / PaddlePaddle 3.2.1 environment. The isolated pgvector integration
also passed. Neither command skipped its test; OCR covered deployment, original
source gates and fresh-process replay. Logs, reproduction commands and selected
test/worker/fixture hashes are retained at
`runtime/evaluations/runtime-environment-oFNELw`. No dependency installation,
production OCR approval or vector-backend activation was performed. This verifies
software integration, not independent scan accuracy or retrieval relevance.

**Supplemental-review time consistency, 2026-09-14:** A batch containing a valid
entry followed by a pre-review observation is verified to roll back all result
records and its batch receipt. A valid two-entry batch succeeds; a subsequent
correction cannot backdate a prospective observation before the source review.
Acceptance now independently enforces both original approval and supplemental
review timestamps rather than replacing one with the other. Temporal unit tests,
the supplemental-review and acceptance database lifecycles passed; default tests
passed 1,094 with 100 conditional skips. Historical replay remains outside
prospective external-result acceptance.

**Legacy source diagnostics, 2026-09-14:** Material differences now distinguish
missing old binding fields from changes to already-recorded content. A missing
source fingerprint cannot conceal changed source text/identity, and a missing
relationship hash cannot conceal a changed hash that was already recorded for
another hypothesis. The acceptance panel shows both conditions when applicable;
no acceptance gate is relaxed. Unit, acceptance database, browser and build checks
passed; default tests passed 1,092 with 98 conditional skips.

**Legacy-batch supplemental review implemented, 2026-09-14:** Migration 169 and
the acceptance panel now provide a source-only review that preserves experiment
IDs and the immutable approval. It requires no recorded results, an explicit
unexecuted confirmation, unchanged known content, and complete available source
relationships. Its separate receipt binds the current source context; prospective
results cannot predate that receipt. Later changes invalidate it. No actual-project
review was auto-submitted. See [the workflow](experiment-source-review.md).
New database tests cover idempotency, immutable records, fresh-process recovery,
earlier observations, existing results, later changes and project deletion.
The full chat database suite passed 29 tests; PostgreSQL, two relevant browser
cases and the frontend build passed. Default tests passed 1,093 with 100
conditional skips. This closes the missing software path, not human review or
complete scientific acceptance.

**Production Auto language consistency, 2026-09-14:** Ordinary chat and the
Supervisor already resolved Auto from the current message; catalog/deep paper
paths instead treated anything other than explicit en as Chinese. They now share
one resolver, preserving explicit en/zh preferences. Empty-scope messages use it
as well. Catalog model contexts carry the resolved language, and assessment cache
keys include it so explicit language changes cannot reuse another language's
explanation. Unit coverage checks catalog switching/cache reuse, every deep-model
stage and empty scopes. Default tests passed 1,092 with 98 conditional skips;
paper-scope and failed/cancelled-worker database recovery passed. This fixes
deterministic language selection, not arbitrary mixed-language interpretation
or a guarantee that every model answer obeys the selected language.

**Expanded model result interpretation, 2026-09-14:** The synthetic application
suite now covers fourteen cases, adding mixed conversion/isolated-yield bases,
an invalid reading in a requested mean, and normalized fraction/percent means.
All numeric/state decisions passed in two initial mixed-language runs, but prose
review found English-only Chinese answers (`result-interpretation-provider-n0jMxx`)
and then Chinese answers for six English cases (`...-2eyRQv`). These retained
runs fail language-presence rescoring. Evaluation v5 checks both declared languages
and retains its limited character/word-count criterion explicitly; it does not
certify prose accuracy. The same fourteen cases, sent in frozen homogeneous zh/en
batches, passed at `result-interpretation-provider-S3bfMz`; exact-output replay
also passed and prose was inspected. Request contexts, per-batch hashes, outputs,
provider metadata and usage are retained. This is a development evaluation harness
improvement, not a fix or acceptance claim for mixed-language production requests,
independent scientific accuracy or real project results. No experimental record
or researcher approval was created.

**Independent computation output quota, 2026-09-14:** PID 1 now meters combined
child stdout/stderr and exits with 125 before forwarding bytes beyond the request
quota. Its independent alarm also bounds blocked input/output and child waiting.
A detached-client test verifies two individually sub-quota streams are rejected
when their combined output exceeds the limit. Runtime recovery passed 7 tests;
computation integration passed 12 with one development probe skipped; default
tests passed 1,089 with 98 conditional skips. Image:
`sha256:eb3898dbdc8df2ea1558896c751884c809d81d9117d5787d6ae59ae9005d0667`.
Standard-stream quotas supplement container memory, file and process limits;
they do not establish mathematical or scientific correctness.

**Independent computation timeout, 2026-09-14:** The container entrypoint is now
a separate PID 1 supervisor. It bounds input waiting and gives submitted Python
a separate process with its own elapsed-time deadline; PID 1 exits with 124 on
timeout, ending descendants even without the host client. Image validation pins
both runner and supervisor hashes. A real container test kills its controlling
client after code starts and verifies timeout before the host cleanup deadline,
even when submitted code ignores SIGALRM. Runtime recovery passed 7 tests;
computation integration passed 12 with one native-development probe skipped;
default tests passed 1,089 with 98 conditional skips. The built image is
`sha256:e039f6948e350974f278d5afcb3a9037d926bbf4fb200f076e2f1c2c3225f0d6`.
Stopped-container removal still uses host cleanup; execution timeout no longer
depends on host recovery. Numerical/scientific correctness remains a separate gate.

**Parent-name boundaries, 2026-09-14:** `chemical-entities-v3` additionally
rejects explicitly listed Chinese ester/salt continuations and substituent or
polymer prefixes as matches for an unmodified parent identity. Before the fix,
乙酸乙酯/乙酸钠 matched acetic acid, 甲醇钠 matched methanol, and 乙醇胺/氯乙醇
matched ethanol. Eleven negative-name examples, all 34 curated aliases, explicit
separate parent mentions and original offsets pass regression. This is bounded
lexical matching, not general nomenclature interpretation. Default tests passed
1,089 with 97 conditional skips; source-lineage/cache and paper-retry database
tests passed. The API was restarted with idle queues; old entity-card versions
are rebuilt on access. Independent semantic-quality acceptance remains open.

**Chinese entity identity, 2026-09-14:** `chemical-entities-v2` gives complete
curated Chinese names precedence over embedded shorter aliases. Previously
苯甲醇 also matched methanol and 乙酰丙酸 also matched propanoic acid. All eleven
entities / 34 aliases now resolve to their intended dictionary identity; separate
explicit mentions and source offsets remain intact. Graph regression verifies
that a benzyl-alcohol entry cannot create a methanol source path. Knowledge-card
reuse now checks entityVersion and rebuilds stale derived indexes. Source-lineage
and paper-retry database tests passed; the default suite passed 1,088 with 97
conditional skips. Actual-corpus audit `literature-graph-iqijdr` rebuilt 26 cards,
retained 66 entries and the same graph hash, with no quote/path violations.
The unchanged corpus graph is not evidence of increased overall chemical accuracy.
The API was restarted after verifying idle queues. T01/T06/T09 independent quality
acceptance remains open.

**Cross-module regression, 2026-09-14:** The complete chat database lifecycle
suite passed 28 tests; computation integration passed 12 with one conditional
native-development-runtime skip; measurement-workbook integration passed all 12;
runtime shutdown/recovery passed all six. All 53 browser cases passed with every
browser flag enabled and no skips. The first browser pass caught delayed clearing
of training confirmation on seed changes; seed/regularization input handlers now
clear it synchronously, and the complete browser rerun passed. Production frontend
build passed. `npm run test:browser` now enables all four browser switches so
download, chunk and function-panel cases cannot silently remain skipped in that
command. These are isolated software regressions, not independent chemical-quality
evaluation or proof of the still-missing real research-cycle acceptance.

**Reviewed dataset freeze binding, 2026-09-14:** Preview returns a deterministic
SHA-256 binding of rows, targets, source fingerprints, cutoff and split settings.
Freeze requires this binding and recomputes it inside the creation transaction;
missing or changed bindings reject without creating a snapshot. The audit event
retains the accepted preview hash. Both web clients submit the reviewed hash;
the V3 UI discards out-of-scope previews and clears confirmation when settings
change. Hash/contract tests, missing-file and changed-split database cases, the
full PostgreSQL regression, browser interactions and production build passed.
Default tests: 1,085 passed, 97 conditional skips. The API was restarted after
confirming idle work queues. This verifies reviewed-data consistency, not chemical
validity or complete V3 scientific acceptance.

**Modeling interaction checks, 2026-09-14:** The training UI now requires a fresh
readiness result for the currently selected project/snapshot and a loaded,
available source status. Late checks from earlier selections are ignored; opening
historical runs does not reuse their old readiness as permission to train.
Snapshot/seed/regularization changes clear researcher confirmation. Readiness
checks refresh live snapshot sources; unavailable-source and inferred-target
messages are available in Chinese. An isolated browser regression exercises these
boundaries, including a stale successful response for an unavailable snapshot.
The browser regression and production frontend build passed; refreshed pages load
the rebuilt assets. Backend source checks remain authoritative at training time.

**Modeling source availability, 2026-09-14:** Dataset preview and freezing now
reuse current Evidence lineage checks, excluding unavailable/superseded sources
and inferred/unknown target evidence. Frozen snapshots retain their historical
rows and gain a live source status; baseline readiness and model publication
recheck included sources. Raw-file loss, restoration and measurement correction
were exercised in the isolated source-lineage lifecycle. Nine modeling tests,
the complete PostgreSQL persistence regression, and the default suite (1,084
passed, 96 conditional skips) passed. The comprehensive regression also now
expects the existing computation Worker and migration 168. The API was restarted
after checking all three queues idle. Source availability is not validation of
chemical suitability, measurement interpretation or scientific generalization.

**Planned-target source replacement, 2026-09-14:** Reaction revision now rejects
replacing planned-target evidence with an inferred/unknown ordinary note. This
blocks both immediate result claims and a two-step loss of planned-target
provenance while keeping the outcome unknown. Rejected edits append no revision.
The isolated candidate-review and reaction-source-lineage lifecycles passed;
the default suite passed 1,083 tests with 96 conditional skips. The API was
restarted with idle queues and its health checked. This is a provenance-boundary
fix, not proof that reported/observed replacement sources are chemically suitable
or that validated Reaction promotion and scientific acceptance are complete.

## V3 TODO: research progression, evidence infrastructure and acceptance

**Product goal:** Auto R should advance a research objective by maintaining
evidence, competing hypotheses and unresolved questions, choosing useful next
actions, and updating the plan from their results. Chat is the interaction surface;
RAG supplies evidence. A better answer or a completed retrieval job alone does not
establish research progress. This is the target behavior, not a claim that the
current chat already implements the full research loop.

**Target research loop:** objective, constraints and baseline → evidence and
existing data → hypotheses and decision-relevant unknowns → next-action selection
→ retrieval, computation or researcher-performed experiment → result validation
and analysis → updated hypotheses, decisions and next action, or an explicit
waiting/stopping state. The evidence-retrieval path below serves this larger loop.

This section defines the current implementation order and acceptance criteria.
Historical **Complete / locally validated** labels below describe a module or its
tests at that time; they do not establish deployment or use by the current chat.
Track four separate states for every capability: code implemented, project
deployed, research-workspace connected, and real-corpus/research-cycle acceptance
passed. Existing governed hypothesis, experiment-design and result services should
be reused through compatible interfaces rather than duplicated in chat memory.

**Current local test project, 2026-09-10:** 26 papers have structures, source-mapped
chunks and source cards. Migration 141 adds 1,568 current chunk vectors using the
installed local Qwen3 embedding model at 1,024 dimensions. Default literature chat
now queries these vectors and retains keyword/entity and relationship checks.
The separate Advanced page-Dense deployment, Graph and Agentic retrieval ledgers
are not activated by this chunk integration and retain their own readiness gates.

**Target retrieval path:** question and permitted scope → requirements/entity
analysis → query embedding in parallel with keyword and entity recall → candidate
fusion/deduplication → reranking → Top-K evidence plus neighboring paragraphs,
table headers and footnotes → source and experimental-relationship verification
→ cited answer. Top-K does not mean that every paper has been read. Agentic
orchestration decides whether further retrieval or targeted reading is needed;
Graph becomes an additional channel when reliable source-backed relations exist.

**Required hybrid-retrieval behavior:** connect vector recall and combine it with
entity and keyword retrieval. Preserve chemical identity, role and same-experiment
verification after recall and reranking. Semantic similarity alone cannot establish
that two chemicals participate in the same experiment or substrate-table entry.

| TODO | Priority / current state | Acceptance criteria |
| --- | --- | --- |
| [ ] **V3-T01 Real-corpus evaluation baseline** (61-B, 50) | Partial: source-location, known-positive, judged-only and relation-decision metrics are implemented; independently validated held-out coverage pending | Maintain developer-owned reference cases covering exact systems, related substrates, reuse/deactivation, measurement definitions, cited prior work and cross-page tables. Reference curation is internal quality work, never a prerequisite or annotation assignment for experimental researchers. Compare Recall@K, Precision@K, relation decision precision/recall, citation accuracy, latency and tokens on the same independently validated set. Partial labels report known/judged metrics only; complete labels and a frozen corpus are required for full metrics. |
| [ ] **V3-T02 Query routing and failure recovery** (60, 61-D) | Source/intent separation, persisted paper subsets and mixed paper/data routing implemented; broader semantic/corpus acceptance pending | Paraphrases, references to prior turns, corrections and local/online choices must reach the correct path. Source restrictions do not force status, explanation or brief edits into paper analysis. Network bans preserve permitted local reading; failed intent-quote grounding cannot dispatch adaptive research or proposed record changes. `sourceMode=imported` force-disables online search despite conflicting flags. Prior-paper identities bind by answer citation order before retrieval, including mixed attachments; retries retain the exact scope and reject unavailable sources. Empty recall, failures, cancellation and retries retain work and disclose limitations; reading a page cannot establish full-document coverage. Evaluate broader ambiguous references and corpus-scale routing independently before closing T02. |
| [x] **V3-T03 Chunk-level Dense RAG** (61-C) | Locally implemented, indexed and connected to chat; broader quality acceptance remains T01/T13 | Evaluate the embedding model, dimensions, backend and query settings; embed eligible existing chunks and query with the same model/version. Real chat must return semantic hits with usable source links. Verify incremental import/update, archive/unlink exclusion, resumable builds and deduplication. Configuration or vector counts alone do not establish completion. |
| [x] **V3-T04 Unified vector, entity and keyword recall** (61-D) | Locally connected and validated: shared scope, parallel channels and equal-weight RRF; broader quality acceptance remains T01/T13 | Connect all three channels to one chat retrieval interface. Adapt existing RRF/fusion contracts, deduplicate source identities and retain channel ranks and evidence. Enforce consistent project, lifecycle, file and chunk-version filters. Disclose unavailable channels. Preserve chemical identity/role and same-experiment checks after semantic recall; similarity must never substitute for reaction-pair verification. |
| [ ] **V3-T05 Reranking and evidence context assembly** (61-C/D) | Implementation and a frozen new-question comparison completed; keep model disabled, full-corpus acceptance still pending | Stable ranking, bounded source-unit context and optional Qwen reranking are connected. Ten pre-scoring-frozen questions from seven new families yielded known-evidence Top-5 hits of 10/10 for rules versus 9/10 for both 24/48-candidate model settings; median scoring/selection latency was 0.15/2.87/4.96 s. The drying-counterexample paper fell from rank 1 to 6 despite entering the scored pool. These partial positive labels do not establish full recall/precision or independent human review. Keep the rule default, retain the model as an evaluated option, and continue T06 while T01/T13 broader acceptance remains open. |
| [ ] **V3-T06 Semantic cards and chemical relationships** (61, prerequisite for 63) | Source observations, bounded associations, alphabetic and limited native numeric footnotes, and versioned review are implemented; broader semantic identity remains pending | `source-observations-v5` and `literature-experiment-bindings-v6` retain source fields and reject ambiguous assignments. Alphabetic footnotes retain table/column/row/cell scope. Numeric row footnotes additionally require native superscript position/size, an Entry/Run header, a uniquely nearby same-page note and a retained exact source excerpt. Scanned/nonnative superscripts and unresolved ownership remain pending. Existing continuation/compound-number boundaries and Migration 142 history remain. Still resolve image-only compounds, broader coreference, catalyst/solvent roles and independent scientific validation. |
| [ ] **V3-T07 Targeted parser repair and multimodal evidence** (61-E) | Figure/table repairs and molecular candidates implemented; frozen public OCSR sample evaluated, broader image/table acceptance pending | Migration 143 records local table repairs separately from original parsing. A narrow trigger detects merged numeric rows; native PDF layers produce row candidates and macOS Vision checks every numeric data cell against the original crop. Only one agreeing candidate is applied; uncertainty retains the original. The real NBS table recovered 15 rows with 44 numeric data-cell checks, without treating headers, names or footnotes as scientifically verified. Migration 155 adds pinned local MolDet/MolParser candidates. A frozen 64-image UOB sample has 55 strict label matches and 59 secondary Standard InChI matches; label derivation, duplicate removal and unknown training overlap prevent an independent-accuracy claim. Continue tetrahedral stereo, diverse real layouts, scanned/cross-page tables and scientific interpretation checks. |
| [ ] **V3-T08 Full Agentic RAG in chat** (62) | Shared core and keyword/vector/entity plus explicit structure-to-text adapters connected; paper Graph and semantic-quality acceptance pending | Migration 154 persists retrieval checkpoints. The existing Agentic core handles scoped, bounded retrieval without fabricating a legacy Run. Explicit SMILES/SMARTS can recall literal paper structures and original body text linked to unverified chemical images. Structure pools are scoped before ranking, retained bindings are rechecked on resume, and original structure expressions survive keyword planning. Ordinary non-structure retrieval keeps its existing channels. UI traces show actual rounds/channels and stopping reasons. Image identity, roles, same-experiment pairing and semantic adequacy remain unverified; continue paper Graph and independent quality evaluation. This is T15's evidence-acquisition subworkflow, not a replacement for hypothesis management or experiment feedback. |
| [ ] **V3-T09 Graph RAG construction and use** (63) | Source-bound workspace snapshots and chat binding implemented; validated paper reaction graph integration pending | `scientific-record-v3` preserves reviewed effects, validity, hypothesis versions and evidence direction. Planned targets have context-only participant/hypothesis links, unknown outcomes and no yield assertions; actual result evidence remains separate. Fresh Graph queries exclude legacy/stale projections; historical snapshots remain accessible. Program summaries preserve planned targets and verify actual payload hashes. General chat can prioritize Result citations through current record paths without changing records. After broader relation evaluation, construct paper/source-unit/chemical/experiment graphs with automatic/reviewed/disputed status and traceable quotes/tables. The workspace now retains source-bound formal-record snapshots and binds new result chats to them; independently validated paper reaction graphs remain pending. |
| [ ] **V3-T10 Context and memory quality** (50–51) | Scoped correction precedence, interrupted-request recovery and provider application regression connected; independent semantic evaluation pending | Extractive context v2 retains original source sentences, scoped/partial replacements, bounds, hypothetical and temporary-request status. Interrupted jobs are rechecked on reload and cancelled work gains no automatic retry authority. `chat-context-evaluation-v2` scores exact source-sentence pairs and rejects missing constraints, wrong statuses and duplicate scenarios. Database recovery and seven synthetic provider-application cases pass. Still evaluate broader contradictory wording, cross-session continuity, provenance and optional semantic compaction against an independently reviewed suite; memory is not literature evidence and caching is not compression. |
| [x] **V3-T11 Runtime and allowance visibility** (55, 61-D) | Current-set stages, task timestamps, recovery and separate source/model counts implemented and locally verified; research acceptance remains T13 | Runtime stages v2 reports import, parsing/OCR, current chunks/cards, bounded relations, vector status and real source-reading tasks. Latest attempts are separate from available prior versions; missing historical times remain unknown. Local source, imported, catalog and general-research routes share retained-source token semantics, while model input/output, caching and billing remain separate. Parallel tasks with missing counters report unknown totals, and expired leases report recovery. Unit, database lifecycle, browser and full research regressions verify these operational states without claiming scientific correctness. |
| [x] **V3-T12 Documentation consolidation** | Completed in this documentation change | Merge login/context into chat-workspace.md, folder import into literature-acquisition.md, and parser/chunk/analysis/card notes into literature-document-model.md. Preserve unique configuration, contracts and recovery details; update references and remove seven superseded files. Update these primary documents for small changes instead of creating another feature-specific md by default. |
| [ ] **V3-T13 Real deployment and researcher acceptance** (52) | Version-bound recovery verification and explicit review receipts implemented and locally tested; real external-result cycle pending | Validate indexes, inference runtime, restart recovery, source isolation and the complete research loop on the actual target host. `research-acceptance-v2` checks approved scope, prospective results and original files, current analysis, subsequent source-linked plans and fresh-process recovery. Human review and its qualitative baseline bind the exact snapshot; changed records retain historical receipts without a current pass. Demonstrate the full researcher-reviewed hypothesis → action → externally obtained result → justified plan update and compare usefulness, correction, latency and usage. Software tests and recovery receipts do not replace real research-cycle acceptance. |

### Research-progression track

**2026-09-13 isolated feedback-loop verification:** The database-backed result
analysis test now exercises four groups with three separate records each. It
checks known means and sample SDs, fresh-process analysis, two corrections to
one result, retained revision history, rejection of an in-flight obsolete
analysis, recomputation from the latest version, and a next-cycle draft bound
to the corrected evidence. No additional experiments are approved by draft
creation. The acceptance check remains incomplete for this historical software
replay. Together with record-driven planning and continuous-cycle tests, this
validates software behavior in temporary databases, not real chemistry.

**Automatic form completion under T16:** Migration 158 and the experiment-plan
panel now support generating a source-bound suggestion, previewing its fields,
and explicitly adopting it as a new draft version. The request includes selected
hypothesis identities, current evidence, saved manual fields, equipment limits
and unresolved measurement requirements. Unsupported details remain proposals
or prerequisites; insufficient information can keep the design conceptual.
Adoption preserves existing prerequisites and execution boundaries and never
approves experiments. Version/source changes invalidate old suggestions;
idempotent requests and interrupted-task recovery prevent duplicate versions
or a permanently disabled generation button.

Local verification passed: policy tests, isolated generation/adoption/retry and
stale-source tests, all 41 browser checks, the 17-test research integration suite,
the full PostgreSQL regression, isolated pgvector checks and the web build.
The final autofill database check was rerun alone after disk contention caused
a concurrent run to time out. PostgreSQL and pgvector regression scripts now
create uniquely named databases instead of deleting pre-existing fixed names.
After explicit user authorization, Migration 158 was applied locally and an
actual configured-provider request completed for the current test project.
Suggestion `ESUG-EXAMPLE` used 11,873 tokens and
retained the approved plan at version 7. It suggested measurement definitions,
controls, hypothesis-bound criteria and unresolved prerequisites, keeping the
design conceptual because concrete conditions were unknown. This proves one
real-provider generation, not scientific validation. The new service is running
locally; the endpoint retains its login gate. Existing-browser verification was
unavailable because the browser automation tool rejected its API-key auth mode;
the isolated browser flow passed previously.
The additional isolated browser-download test and seven Python Worker checks
passed. The OCR integration script now uses the shared Python 3.11 runtime and
its actual site-packages path, with a uniquely named temporary database. The
unavailable original scan samples were a developer-fixture dependency, not a
required user upload. A separate manifest mode now checks frozen image-only
pages rasterized from two existing local papers. The real PaddleOCR engine
passed both cases, temporary deployment, ordinary OCR, source approval,
searchable evidence with bounding boxes, and fresh-process replay in 61.3 s.
Source and generated-file hashes are frozen and checked before execution; the
papers and derived PDFs stay in ignored local runtime directories. This closes
the software workflow regression. It does not claim independent accuracy on
physical, degraded or previously unseen scans; that broader quality evaluation
remains separate from this software test completion.

To reproduce with the shared Python 3.11 environment, run
`scripts/prepare-ocr-regression-fixtures.py` with
`tests/helpers/ocr-regression-sources.json` and a new output directory under
`runtime/fixtures/`. The two local source paths in the configuration may be
replaced with other papers only after fixing their expected terms and page
numbers before inference. Set `AUTO_R_OCR_FIXTURE_MANIFEST` to the generated
`manifest.json` and run `npm run test:ocr-integration`. The legacy explicit
held-out scan inputs remain available for a separate independent evaluation.

These six additions are first-class V3 work, not optional improvements after all
RAG variants are complete. The existing research notebook mainly tracks sources,
queries and reading coverage. Formal hypotheses, experiment proposals and result
records have separate foundations, but their connection to the primary workspace
and subsequent research cycles is not complete.

| TODO | Priority / current state | Acceptance criteria |
| --- | --- | --- |
| [ ] **V3-T14 Authoritative research state and continuity** | Versioned planning, formal relation invalidation, managed originals and derived-target lineage connected; broader continuity/promotion acceptance pending | Migrations 144/161–163 queue progress updates for source changes, hypothesis-evidence links, chunk/OCR availability and structure revisions. Current source fingerprints, review versions and all current relation IDs bind planning decisions, even when the hypothesis version is unchanged or relations exceed the display limit. Managed originals and derived-target ancestors are rechecked before current planning use; unavailable records retain history but cannot be selected as current evidence. Stale manual plans remain visible and cannot execute before review. Literature candidates cannot become observed baselines. Complete broader continuity and formal-promotion acceptance across hypotheses, results and decisions while preserving manual choices and restart history. |
| [ ] **V3-T15 Next-action selection and bounded research execution** | Durable reading, result analysis, bounded Python computation and model-authored/restorable drafts connected; broader quality and scientific acceptance pending | Migrations 145/151–154/164/167–168 retain input snapshots, leases, retrieval checkpoints, outcomes and events. Fresh local actions deduplicate work, honor cancellation/wait/stop and reject changed inputs at publication. Source reading handles all selected questions in priority order under shared limits, retains completed steps across workers, and can schedule only unfinished questions. Completed local actions advance through retained follow-up checks instead of repeatedly proposing the first finished step. Result analysis reuses current compatible batch differences and preserves uncertainty/coverage limits without scientific promotion. Operational alternatives explain prerequisites, potential learning and resources, not uncalibrated scores. Model-proposed actions and bounded continuous tasks reuse these execution gates. Computation includes source-bound programs, resource-limited execution, immutable outputs, recovery and explicit input diagnostics. Continue broader numerical/method validation and real scientific evaluation. |
| [ ] **V3-T16 Evidence → competing hypotheses → experiment proposals** | Reviewed Evidence/Hypothesis, planned Reaction targets and experiment-plan handoffs implemented; broader proposal quality remains unverified | Migration 146 retains explicit hypothesis/evidence review. Migration 147 automatically prepares a versioned experiment draft from that review, supports edits and explicit source rebasing, and approves the exact saved design. Approval reuses the experiment-registration core and creates one record per initial group/replicate without running an experiment or writing a result. Current formal hypothesis versions, source quotes/annotations and project/brief constraints are rebound before approval. Duplicates reuse receipts; old Run approval stages are not forged or bypassed. Reaction candidate review now checks concrete structures and product-element sources and records a source-bound, researcher-reviewed planned target with unknown outcome; it does not establish a chemically successful or observed reaction. Broader proposal quality still requires evaluation. The actual research-cycle acceptance is user-owned and separately tracked. |
| [ ] **V3-T17 Experiment feedback and next-cycle replanning** | Raw measurement revisions, descriptive batch analysis, result-cited chat and record-driven next-cycle drafts connected; scientific validation pending | Migration 148 binds original files, samples, conditions, units, processing versions and reviewed effects to approved groups. Migration 149 adds explicit withdrawal/restoration and current-version descriptive summaries. Migration 150 prepares experiment drafts from existing hypotheses and current evidence without a paper/chat prerequisite, reusing records and exact-version approval. Current internal results can inform a later cycle without backdating or bypassing the external-source cutoff. Corrections invalidate dependent drafts and cached summaries. Non-detections are never imputed; methods/calibration/processing versions and replay modes remain separate. Current result citations now feed model-proposed hypotheses and formal review, reusing original observed Evidence. Stale-result publication and retry are version-aware; prior usage remains charged. Continue broader result retrieval, real-model scientific interpretation, raw-format handling and real scientific acceptance. |
| [ ] **V3-T18 Research-mode-specific planning strategies** | Partial: one shared structure/resource contract governs mode audits and approval; scientific strategy selection/evaluation pending | Project proposals no longer universally require one variable. Check factor combinations, group identities, repetitions, metrics, decision bindings and resource limits. Optimization requires an objective metric, mechanism requires competing hypotheses, and adaptive plans require bounded future work. Discovery prerequisites contain only unresolved work and may be empty when resolved; precedent scope, product identity and feasibility remain explicit scientific review topics. Replication accepts a repeated baseline or separately listed runs of the same combination. Mode audit v2 reuses the approval checker so it cannot impose contradictory gates or infer scientific fit from completed form fields. Twelve mode/strategy combinations pass software lifecycle checks. Independent strategy selection, chemical suitability and real acceptance remain pending. |
| [ ] **V3-T19 Research-progress interface and outcome evaluation** | Partial: initial progress panel plus deterministic before/after outcome snapshot connected; researcher-baseline evaluation pending | Show the current research question, what was learned, which explanations changed, key remaining unknowns, the next action and what is awaited. Keep activity logs as provenance, not the main measure of progress. The outcome snapshot compares question resolution, new evidence/results, actions completed/stale and next status without scoring scientific success. Evaluate whether actions are justified and executable, avoid redundant work, respond correctly to new/contrary results and stop or wait appropriately. Retain the evidence-to-decision chain and compare against a researcher-reviewed baseline; paper counts, answer length, token savings or tool-call counts alone are not research success. |

**Implementation order: two connected tracks.**

**2026-09-14 source-acceptance diagnosis and hypothesis-definition binding:**
The live project has available sources, but its earlier approval snapshot lacks
the later hypothesis-relation and source-fingerprint bindings. The acceptance UI
now names these missing bindings instead of implying a generic read failure.
Material comparison also checks hypothesis definition content/revision directly.
Definition revisions are derived from immutable hypothesis history, excluding
result-feedback assessment updates; normal reviewed results therefore do not
invalidate an unchanged hypothesis, while manual redefinitions or retirement do.

An initial strict current-version comparison failed the legitimate result-cycle
regression and was corrected before deployment. The final acceptance/dependency
database regressions and browser checks pass; full default regression is 1,083
passes, 96 conditional skips, zero failures. Deployed and rebound technical
recovery to the new snapshot (`RREC-EXAMPLE`). The
remaining real acceptance gates stay incomplete; no researcher approval or result
was created to clear them.

**2026-09-13 current acceptance audit:** Re-read every V3 checklist row and the
actual project acceptance gate. A new-process recovery verification now binds the
current snapshot (`RREC-EXAMPLE`), so restartRecovery is
true. The live gate still reports incomplete: brief approval, source isolation,
external results, current result analysis, post-result plan update and researcher
review are not satisfied. Hypothesis review, experiment approval and actual
channels are true. No missing approval or observation was manufactured.

The retained independent-topic suites still say proposed/partial judgments, and
the active OCSR report has `independentAcceptanceEligible=false`, unknown training
overlap and zero tetrahedral-stereo cases. These are explicit evidence gaps, not
test failures that can be erased by rerunning software checks. T15's main status
row now reflects the implemented computation/drafting/recovery work rather than
the older missing-computation description; no unchecked item was marked complete.

**2026-09-13 saved computation-draft recovery:** Added latest-draft retrieval and
an explicit restore action. The UI offers recovery only for the same current
editor scope; adoption rechecks the owned completed record, current plan/source
context and project requirements without calling the model. Foreign projects,
changed inputs/requirements and altered editor scope are rejected. Expired running
generations retain a failed/interrupted record and unknown-usage notice. Browser
and database tests verify recovery without new model calls or computation. The
joint computation suite passed 12 tests with one native-development case skipped;
full default regression passed 1,081 with 96 skips and no failures. Built and
deployed after confirming idle queues. V3 independent/scientific acceptance remains
open; recovery does not validate a generated program's mathematics.

**2026-09-13 invalid-input UI/deployment verification:** Input-diagnostic outputs
are now explicitly labelled "输入待补充" in the computation list and explain that
no complete numeric result was obtained. Stored actions retain the diagnostic
artifact and corresponding input-required gaps instead of calling it a completed
numeric calculation. Browser, draft and computation lifecycle checks pass; full
default regression passed 1,081 tests with 96 conditional skips and zero failures.
After verifying idle research/generation queues, deployed the new instructions
and UI. Existing saved programs were preserved rather than silently rewritten.

**2026-09-13 generated-program invalid-input regression:** Replaying the retained
OLS program on unequal column lengths produced incorrect finite coefficients
(-0.2, 1.3), exposing a gap beyond the prior happy-path checks. Added a frozen
10-case program suite covering changed/negative/zero slopes and missing,
mismatched, empty, single-point and constant-predictor inputs. Execution failures
do not count as successful input diagnostics. The old program passes 4/10 under
this expanded contract; its report is preserved in `computation-program-replay-aIMvML`.

Drafting instructions now require relevant input checks, no silent truncation or
imputation, and explicit needs-input diagnostics without numeric answers. A fresh
real-model program passes all 10 cases (`computation-draft-provider-uEZqWd`), and
the separately missing-data drafting case also passes. Program and outputs were
read. The action/UI now distinguish input diagnostics from produced numeric
outputs. This is a small method-specific development regression, not independent
scientific accuracy or a guarantee about every generated program.

**2026-09-13 bounded shutdown and computation recovery:** Service shutdown now
stops each loop once, waits for asynchronous action cleanup, drains HTTP for up
to 10 seconds and bounds final cleanup to 25 seconds. Startup/stop scripts allow
40 seconds before their confirmed-process fallback. A service stop aborts active
container work and retains an eligible task for bounded retry; it cannot revive
a user-cancelled task. Computation containers carry a workspace identity and
expiry; startup/periodic cleanup removes only matching expired containers, leaving
unexpired tasks alone. This is recovery cleanup when the service runs, not an
independent watchdog while the entire service is offline.

The joint runtime-recovery suite passed all 6 tests, including real unfinished
HTTP connections, container cleanup and interrupted calculation recovery. Full
default regression: 1,078 passes, 96 conditional skips, no failures. The updated
service was deployed, then actually stopped with exit code 0 and started again;
no task containers remained. This closes the observed lingering-service issue
without changing research measurements or claiming V3 scientific completion.

**2026-09-13 automatic computation draft deployment:** Final immutable-record
database checks passed. With idle research queues, deployed Migration 168 and the
automatic drafting UI/API; verified the database trigger and live service response.
Actual project records remain 12 planned experiments and zero measured results.
The old service stopped listening but did not exit; after confirming its identity
and empty queues, terminated only old PID 8837 and retained new PID 15083. Drafting
is now available from the computation editor; it fills an awaiting-input program
and never starts computation on its own. Remaining V3 scientific/independent
quality gates are not closed by this deployment.

**2026-09-13 model-authored computation drafts:** Added the automatic drafting
button and source-bound generation service. Migration 168 retains immutable
request/context snapshots, suggestions and usage receipts. The configured model
receives the chosen inputs and full project requirements; missing inputs do not
produce executable definitions. Python AST checks run in the shared environment
without executing generated code. Only accepted syntax/module scope is filled
back into the editor, still awaiting-input. Source/plan/requirement changes,
cancellation and late responses cannot overwrite current work; generation itself
does not queue a computation or change scientific records.

The real-provider regression `computation-draft-provider-dmGAAG` passed a numeric
draft and a missing-data case. The generated numeric program ran correctly on
two different synthetic datasets, and missing data produced no invented program
input. This is a small development check, not independent general accuracy.
Browser tests cover needs-input, filling without execution and late-response
protection. The integrated suite passed 9 tests with one separate native probe
skipped; the full default suite passed 1,075 with 94 conditional skips. Final
schema immutability checks and deployment are recorded separately below.

**2026-09-13 computation-to-chat freshness:** Computation planning context now
uses one canonical projection that is rechecked against the owned completed task,
its exact original output and current project-source context before model work
and answer publication. Cross-project references, altered projected values and
changed inputs raise `PROJECT_COMPUTATION_CHANGED`. Retry clears obsolete model
context while retaining spent usage and the original paper-scope receipt. The
real queue/chat lifecycle test confirms old output cannot be published after an
input revision and that the retried model sees no stale calculation. The complete
computation suite passed 6 tests with one native-development case skipped;
28 paper-scope/progress tests also pass. After confirming idle queues, loaded
the guard in the current API service. These checks do not establish mathematical
or chemical correctness of arbitrary generated programs.

**2026-09-13 manual computation frontend and deployment:** Research Progress now
supports method/output definitions, an advanced Python editor with selected-input
preview, explicit time/output limits and source selection. Editing a program or
its inputs demotes it to awaiting-input; backend preparation now requires ready
status, and unsaved frontend drafts cannot run an old action. Results display
derived-only output, allow exact JSON download and retain source/program/image
digests. Browser tests verify save/reload, draft/ready transitions, removing code
when switching action type, download and mobile layout; the original progress
browser suite also passes. The integrated computation suite passed 6 tests with
one native-development case skipped. Full default regression: 1,073 passes,
93 conditional skips, zero failures. Frontend build passed.

With no queued/running research work, restarted the API and applied Migration
167. The live computation schema and image readiness were checked; actual project
records remain 12 planned experiments and zero measured results. This makes the
manually defined computation path available; model-authored programs, wider
mathematical/chemical evaluation and complete V3 acceptance remain open.

**2026-09-13 durable computation action backend:** Migration 167 extends the
existing research-action queue with compute. A plan can retain a validated
computation definition; the server constructs inputs only from current project
source options and binds their versions/hashes, the program and decision rule.
The existing lease/retry/cancellation worker executes the restricted container.
Before publication it rechecks current prepared inputs and validates the output
against its exact retained JSON artifact and bindings. Completed calculations
can enter planning context as explicitly derived outputs, with large outputs
omitted rather than silently truncated into apparent complete evidence.

The new isolated-database lifecycle fixture performs a real known-answer fit in
a fresh worker after an expired lease, verifies idempotent reuse, cancellation,
foreign-source rejection, source-revision invalidation and rejection of altered
outputs; it creates no measured results. `npm run test:computation-integration`
passed 5 tests with one separate native-development case skipped. The full
default regression passed 1,072 tests with 92 conditional skips and no failures.
The Linux setup assertion was updated to check the shared interpreter default
introduced earlier instead of requiring a duplicated inline default.
Frontend program editing/result presentation, broader mathematical validation,
deployment of migration 167 and model-generated computation proposals remain
unfinished; this backend is not yet presented as a complete user feature.

**2026-09-13 resource-bounded Python container kernel:** Implemented the default
internal computation runner with a pinned official Python 3.11.16 base image and
runner-source hash. Per-task containers use immutable image IDs, non-root identity,
no network/host mounts, a read-only root, 256 MB memory with no extra swap, one CPU,
32 processes, 16 MB tmpfs and disabled Docker logs. Actual container configuration
is inspected before execution. Output/time/cancellation limits stop the client
and remove its exact generated container; memory OOM and storage failure are
classified separately. The final container suite passed 4 checks with the separate
native-development case skipped; all OLS/memory/storage/output/timeout/cancellation/
network/root-write assertions executed, and no task containers remained. The
image is `sha256:641074ee4e6ff48cd2df48296fcc6e2189fb1b301ef3c82aa8aea805195d923e`.
The shared Miniforge environment is unchanged. Durable computation queueing,
source-owner/current-version publication, retained artifacts and the planning/UI
handoff remain unfinished; automatic compute is still not exposed.

**2026-09-13 computation memory-limit feasibility verified:** A bounded local
probe found that the shared macOS Python rejects RLIMIT_AS/RLIMIT_DATA settings;
an 80 MB allocation still succeeds after the requested 64 MB setting fails.
The host computation kernel therefore now rejects ordinary calls with
`COMPUTATION_RESOURCE_LIMITS_UNVERIFIED`; only an explicit internal development
probe can use that path. All four request/runtime tests pass.

The installed Docker engine was separately tested with a disposable existing
image (no Python install, no database entrypoint, no host mounts or networking).
An inspected 64 MB memory+swap bound produced an OOM-killed exit 137; the exact
container was then removed. Evidence is in
`runtime/evaluations/computation-container-limits-cNKoJM/report.json`.
This establishes a viable resource-control mechanism, not the computation
runtime itself. Containerized Python execution, scratch limits, durable tasks,
current-source publication and the frontend remain open. Shared autoresearch
Python continues to be the development/OCR runtime.

**2026-09-13 computation kernel and request contract:** Added an internal,
non-routed computation request/runtime foundation. Requests bind the project,
method/program, versioned JSON input hashes, expected output and time/output
limits. The existing OS process sandbox runs Python from the shared environment;
a dedicated computation-worker role has no tools or formal-record permissions.
Results retain the exact JSON output, digest, program/input bindings and explicit
derived-only authority. Finite JSON values and bounded nesting are validated.
The real sandbox fixture recovers the independently known OLS slope 2/intercept 1
and tests runtime rejection, output limits, timeout and active/pre-start cancellation.
The combined sandbox/security checks passed 17 tests; final project-binding
revalidation passed all 3 computation tests. Scratch cleanup runs on every outcome.

This is not yet an exposed feature: durable computation queueing, source-owner
verification/current-version publication, complete filesystem/memory resource
controls for untrusted programs, artifact persistence and the planning/UI handoff
remain to be implemented before automatic compute can be enabled. Existing
research-action comparison therefore still reports compute unavailable. A raw
kernel result must never bypass those integration requirements.

**2026-09-13 T15 compute implementation audit:** `compute` is currently only a
planning enum and an unavailable comparison option. `researchActionInput` prepares
measurement checks, source reading and result analysis only; the queue maps only
those kinds. The Python execution service explicitly permits health and
reaction-input-audit, so enabling its feature flag cannot implement research
computation. The process layer verifies timeout/stdin/stdout limits, but these
must not be presented as proof of comprehensive arbitrary-code resource control.

Complete this path through a versioned computation request (method/runtime,
source-bound inputs, expected outputs and resource limits), a queue kind and
durable lease/checkpoint contract, execution through the verified shared runtime,
bounded original output artifacts, source-version-aware publication, and a
planning/UI handoff that treats calculations as derived predictions rather than
measured results. Required end-to-end cases include success with independently
known numeric results, invalid/missing inputs, cancellation, timeout/output limits,
changed sources, cross-project rejection, retry/restart and subsequent planning
using the exact output version. None of these requirements is closed by the
existing Worker health or reaction-input-audit tests.

**2026-09-13 computation runtime prerequisite repair:** Inspection of the T15
compute handoff found three remaining Python 3.9 defaults in the API status,
execution and verification script despite the shared Python 3.11 requirement.
These now import the adapter's shared `DEFAULT_PYTHON_EXECUTABLE`. Seven worker
tests and real host isolation verification pass using the existing autoresearch
environment; a fresh status read reports enabled/ready/isolationVerified true.
No environment was installed. Current Worker operations remain health and
reaction-input-audit; general compute is still explicitly unavailable in research
action comparison and cannot be claimed implemented by this prerequisite repair.

**2026-09-13 semantic rule deployment verified:** Stopped the idle service and
started a tracked current-code session. All 26 active project knowledge cards
now report `source-observations-v5` and `literature-experiment-bindings-v6`.
The full source/field audit checks 759 observations, 74 table records and 66
experiment candidates (65 table-row, 1 same-statement), with zero invalid mappings
or omitted records. Origins are 735 unclear, 7 cited-work, 16 this-study and 1
mixed; unresolved cases remain visible. The actual project still has 12 planned
experiments and zero measured results, and the live session endpoint responds.
This supersedes the pending-refresh notes for the origin/candidate fixes. The
audit output now explicitly distinguishes its manual refresh flag from automatic
derived-card upgrades performed by card loading. No scientific validation claim.

**2026-09-13 unconfirmed experiment-statement boundary:** A regression showed
that a sentence such as "If we used catalyst A at 80 °C, the yield could reach
95%" could become a same-statement experiment candidate because its authorship
was recognized as this-study. Binding policy v6 retains the source observation
but withholds automatic candidates containing modal/proposed/expected values or
explicitly denied observations, with a `statement-observation-unconfirmed` issue.
Actual measured zero remains eligible. Fourteen semantic/experiment/source-context
tests pass. The read-only real-corpus comparison `observation-origins-OdcaBS`
retains the nine origin improvements while adding/removing zero stored experiment
candidates. This conservative sentence-level restriction can withhold mixed
sentences containing both actual and speculative clauses; finer clause assignment
is still unimplemented and requires source review. No scientific completion claim.

**2026-09-13 explicit study-origin cues:** `source-observations-v5` now recognizes
named-author report verbs after `et al.,` and limited first-person forms such as
`we also used`, `we next investigated` and `we titrated`, including PDF whitespace.
Each automatic origin cue retains its exact substring and UTF-16 range within the
observation quote. A trailing method citation alone, modal speculation and
negated first-person measurements do not gain a new origin assignment. Table
origin and scientific review/promotion rules are unchanged.

The read-only audit `observation-origins-ouBZHH` compared 685 text observations
from 26 current papers without rebuilding stored cards: 6 unclear origins become
this-study and 3 become cited-work. All 9 source sentences/cues were read and
checked; the remaining ambiguity is not presented as solved. Unit checks include
negative wording and exact cue offsets. Six isolated database checks passed;
the full default suite passed 1,068 tests with 89 conditional skips and no
failures. This is a bounded extraction repair, not independent semantic accuracy.
V5 will use the existing derived-card upgrade path after the next service refresh;
the audit itself did not alter project records or saved cards.

**2026-09-13 local integration refresh:** After checking that both research chat
and local action queues had no queued/running jobs, rebuilt the frontend and
started the current API code, including Graph v4 and the data-only analysis
retrieval guard. The regular startup script reported readiness, but a subsequent
check found no listener after its launching command exited. The same server entry
was then started in a tracked foreground session; PID 90021 was confirmed listening
on 127.0.0.1:4173 and `/api/auth/session` returned a valid unauthenticated JSON
response without bypassing login. No database reset or experimental write was
performed. A read-only check still found 12 planned experiments, zero measured
results and no active chat jobs. This supersedes the earlier "restart pending"
notes for these changes; it is operational deployment verification, not T13
scientific acceptance or proof of complete V3 implementation.

**2026-09-13 new-provider research-path verification:** The synthetic provider scripts
checked the approved destination. Initial routing stopped before model execution
because this endpoint/model pair had no adapter evaluation. The existing
structured adapter probe passed (`MPE-EXAMPLE`), making
`configured-general-llm-fff5bea61f376979@3` available with limited evaluation status.
This is operational adapter acceptance, not scientific validation.

All 11 fixed result-interpretation cases passed on the new provider and in offline
replay (`result-interpretation-provider-0y6ds2`). The actual Chinese chat test then
exposed a dispatcher issue: a plan classified as data-only analysis still sent
its incidental query suggestions to literature retrieval. The retained failure
is `result-chat-provider-9ujvlz`. Data-only analysis now clears retrieval scope
unless the explicit mixed-paper route is active. The identical outputs replayed
successfully in `result-chat-provider-WVZrgF`; a fresh zero/ND/missing response also
passed in `result-chat-provider-cMH3aM`. Generated explanations were read: zero,
non-detection, missing values and unavailable historical values remain distinct.
The scope is synthetic development regression, not independent chemistry quality.
Twenty-nine intent tests and six database chat/scope checks pass after the fix;
the code change still requires a future service restart.

**2026-09-13 Graph v4 coverage repair:** Offline inspection of v2 showed that
methanol had a reachable multi-source entry but 247 mention anchors exhausted the
200-state work limit. Provenance-only traversal now excludes sources with no entry
edge before spending its work budget. An intermediate v3 run (`literature-graph-caP028`)
also exposed false starting identities from the shared word "acid"; it is retained
as a failed development result, not promoted. V4 anchors explicitly recognized
chemical queries to matching name hubs/source mentions while still allowing linked
notes without the name. The final same-corpus replay `literature-graph-7RLLck`
returns 1/0/1/0/0 entry-linked sources for the five fixed queries, with no workspace
traversal-limit hits or path-boundary violations. Methanol recovers the dry-methanol
footnote and unrelated acid queries do not inherit it. Twenty-two focused tests
cover the new starvation/name-confusion cases and prior retrieval/recovery bounds.
The disabled default is retained; this is an incremental coverage repair, not
independent chemical relevance acceptance. The running service has not been
restarted for this graph-only change.

**2026-09-13 Graph v2 real-corpus replay:**
`runtime/evaluations/literature-graph-e6f0SN` retains the current 26-paper,
1,493-chunk, 1,570-node, 1,705-edge source graph with zero invalid quote ranges.
The evaluator now also uses the workspace adapter's actual six-seed,
100-candidate, provenance-only settings and independently checks path continuity,
absence of cycles and single-entry scope. The five fixed queries returned 1/0/0/0/0
entry-linked sources; ethanol and methanol reached the traversal bound. The one
benzoic-acid result is a source-bound dry-methanol footnote, with unresolved origin
and no scientific review. No boundary violations were found. These are provenance
and coverage-limit observations, not relevance/chemical-accuracy scores; preserve
the disabled default while T06/T08/T09 scientific and recall gaps remain open.

**2026-09-13 18:54+ verification update — database blocker resolved:** Automatic
review accepted the original three-test database command after the previously
confirmed authorization. All three passed. The complete `test:chat-integration`
suite then passed 28/28 with no skips or failures, covering paper-scope recovery,
full saved requirements, corrected-result analysis, source lineage and research
cycle persistence. The current default suite passed 1,065 tests with 89 conditional
skips and zero failures; the provider-settings browser check passed separately.
These results supersede the pending-database/approval-blocked statements in the
historical notes below. They do not close independent scientific acceptance.

The running process was inspected: PID 85577 started at 18:54:46 from this
checkout, later than the modified provider, scope, statistics and graph files.
No additional restart was performed. A read-only check of the actual test project
still reports 12 planned experiments and zero measured results. The configured
endpoint and model also completed the real
minimal generation check; only the fixed test prompt was sent. T01/T06–T10 and
the scientific portions of T13–T19 remain open as detailed in the audit below.

**2026-09-13 completion audit — V3 remains incomplete:** The latest default
regression (1,060 passes, 88 conditional skips) does not close the following
requirements. Existing evaluated artifacts were inspected, not rerun or promoted
to current deployment evidence.

| Remaining gate | Evidence inspected / limitation | Required continuation |
| --- | --- | --- |
| Pending software deployment and persistence | Scope reset, full paper constraints, stable statistics and Graph v2 have offline checks; the isolated database rerun was rejected before execution even after explicit user authorization. | Restore executable approval review, run the pending database lifecycle checks, then refresh and verify the local service. Do not request the same authorization again or bypass the rejection. |
| T01/T02/T05/T10 quality acceptance | Existing corpus/model evaluations retain partial labels or developer-authored scenarios; the successful Program experience report explicitly disclaims independent generalization. | Finish independently reviewed reference coverage and compare the supported routes on the frozen set; retain adverse cases and uncertainty. Reference curation remains development work. |
| T06/T07 chemical extraction and images | The current OCSR pointer selects `ocsr-quality-public-8e6z4T`; its public-sample limitations remain. Native-footnote/source checks do not cover every scanned table, image-only identity or role assignment. | Continue unresolved extraction/interpretation work against original source material and broader validated image/table cases. Do not count source-location validity as chemical accuracy. |
| T08/T09 Graph retrieval | `literature-graph-AR8ZKu/summary.md` reports a source-provenance graph with no independent relevance or same-experiment gold standard. Graph v2 changes have only current offline regression evidence. | Re-evaluate v2 on the corpus and validate chemical relationship semantics before default activation; an opt-in provenance channel is not full chemical Graph RAG. |
| T14–T18 scientific research progression | Persistence, planning and simulated feedback tests establish software boundaries. Broader computation, Reaction promotion, strategy suitability and real result interpretation remain open. | Continue those implementations/evaluations without promoting simulated or literature measurements into project observations; rerun persistence gates for changes before deployment. |
| T13/T19 real research-cycle acceptance | Both retained `research-cycle-h9Igac` and `research-cycle-yYhgeO` reports say `incomplete` and identify themselves as historical/synthetic replays. They are not live project status. | Obtain a genuinely researcher-executed, source-backed result and complete its reviewed analysis, traceable next plan, recovery check and researcher-baseline review. Software cannot manufacture this evidence. |

At the time of this audit the integration handoff was blocked by execution
approval review, not missing user consent. The later verification update above
resolves that execution blocker; the outstanding scientific and implementation
requirements remain. Do not reinterpret the entire goal as testing only.

**2026-09-13 V3 continuation — preserve selected papers on every context reset:**
The retry reset previously retained paper scope only after requirement or Program
experience changes. Result, structure, image-lead and completed source-reading
changes now retain the same scope receipt as well. Derived model work is rebuilt,
but original document IDs and file hashes remain bound: later imports cannot
widen the selection and a replaced original still stops the retry. Seventeen
scope/constraint tests passed, including mixed paper/data workflow re-execution
with an adverse replanning response that selects a different paper. This verifies
the workflow using injected adapters; the database retry transaction remains
unverified until the approval-review blocker is resolved. No service update.
The subsequent full default regression passed 1,060 tests with 88 conditional
skips and zero failures. Database lifecycle cases were among the skips; this is
not evidence that the pending database rerun or deployment has completed.

**2026-09-13 V3 continuation — retain graph provenance for direct hits:**
A regression reproduced a missing linked assay note when that note was also a
keyword seed: node-only traversal deduplication discarded the later entry path,
and provenance-only retrieval consequently omitted it. Source graph v2 tracks
source/entry states separately and retains the first entry path, charging both
states to the traversal bound. Cycles and bridging another entry remain blocked.
The graph, entry-context, hybrid, Agentic recovery and scientific-boundary suite
passed all 28 tests with injected source adapters. These are local software
checks, not database or corpus acceptance. The opt-in flag remains off by default;
the running service has not been updated. T08/T09 remain open.

**2026-09-13 V3 continuation — stable replicate variation:** A local numerical
check found that the old scaled-raw-value variance returned approximately 1.5701
instead of sqrt(2) for observations 10^16 and 10^16+2. Descriptive statistics now
subtract a reference before scaling differences, use compensated sums, and retain
an overflow-aware fallback for opposite extreme values. Averaging also preserves
small cancellation residuals and subnormal values in the tested boundaries.
Batch policy v3 changes the derived input hash so earlier cached summaries can
be refreshed without rewriting original observations. Pure numerical and batch
tests cover translation, ordering, zero/ND/missing, large residual cancellation,
extreme overflow and unchanged uncertainty interpretation. The database lifecycle
expectation was updated to v3 but has not been rerun: local database verification
remains blocked by automatic approval review even after the user's explicit
database-retest confirmation. The rejected command did not start; no additional
user confirmation is required. This numerical change is not yet loaded into the
running service.

**2026-09-13 V3 continuation — saved requirements in paper workflows:**
Imported-paper deep analysis and catalog/reaction lookup now read complete saved
project goals and constraints, not only the brief or recent messages. Their
retained binding is rechecked before new model work and at completion; the
existing publication check rejects a result after a requirement changes.
Retry refreshes changed or unbound legacy paper context and preserves charged
usage. Topic cache keys include the requirement binding. Instructions explicitly
separate current-project recommendations from literature fact checking: a nickel
restriction does not suppress palladium evidence or change a quoted finding.
Focused tests and isolated lifecycle cases cover both paths, long manual notes,
contrary-paper retention, source-safe retry, and no formal research-record writes.
This extends T10/T14 consistency across the alternate paper paths; independent
semantic/scientific acceptance remains open.

The initial implementation passed 33 focused tests, full automatic regression
(1,056 passed, 86 conditional skips) and all 28 research database regressions.
A follow-up preserves the exact saved paper scope when a project-memory or
Program-experience change resets analysis; a later import must not widen that
retry. Its pure scope checks are in place, but automatic approval review twice
rejected the final isolated database rerun with a generic prompt-policy error,
despite a read-only inspection of the random test database and fixture setup.
This continuation has not been loaded into the running local service pending
the final database verification. Do not treat the earlier passing suite as
verification of the subsequent scope-preservation edit.

**2026-09-13 V3 continuation — complete saved constraints:** Removed silent
truncation of active project goals/constraints from both shared memory selection
and light planning. All protected entries and their complete content survive
count/character/soft-context limits; optional notes remain bounded and explicitly
partial. Actual model allowance is still enforced through budget preflight.
Current goal/constraint set bindings reject a generated answer after a manual
memory change, and retries refresh the set without erasing previous usage.
Tests cover 42 retained requirements with late-clause restrictions, 40 stored
constraints through the real chat path, manual correction before publication,
new-process/current-version reads, project isolation and budget pause/resume
without dropping content. This addresses T10/T14 retention and continuity;
semantic interpretation quality and real scientific acceptance remain open.

Validation passed: 27 focused context/budget/memory tests, all 27 research
database regressions, and full automatic regression (1,052 passed, 85 conditional
skips). The large-requirement preflight test confirms no model execution before
the allowance pause and identical complete constraints after resume. The local
service was refreshed; current project memory was compared with the light
context without missing protected text. Existing experimental records remain
12 planned experiments and zero measured results.

**2026-09-13 V3 continuation — bilingual experience application:** A fixed
seven-case provider check initially scored 6/7 because a Chinese nickel/palladium
constraint did not retrieve the English lesson; the model correctly preserved
the constraint and reported unknown applicability. Added coarse bilingual topic
recall for Program lessons, keeping positive/limit hits distinct and original
conditions unchanged. Topics do not establish chemical identity or interpret
opposite conditions. New frozen input, with the intended retrieval counts checked
before evaluation, scored 7/7 and replays offline. Current constraints remained
authoritative, unavailable sources were not reused, and counterexamples/unknown
conditions remained explicit. The original failure, new input/output and prose
review are retained under `runtime/evaluations/program-experience-provider-*`.
This is developer-authored explicit-condition application testing, not independent
scientific generalization or evidence that real projects have zero negative
transfer; T10/51 and T13 broader acceptance remain open.

Verification: the new case/retrieval checks and actual-provider replay passed,
all 27 research database regressions passed, and full automatic regression passed
1,049 tests with 85 conditional skips. The local service was refreshed; a pure
in-memory Chinese query matches an English exclusion topic without establishing
applicability. The existing project remains at 12 experiments and zero measured
results. No new research observation was recorded during provider evaluation.

**2026-09-13 V3 continuation — Program chat experience sources:** Reusable
chat memory now rechecks original literature availability, quotation and available
page/chunk/OCR identity; new notes bind a source fingerprint. Confirmed file-based
lessons recheck managed bytes and archive status. Unavailable lessons remain
visible but are excluded from new context. The normal light planning context
now actually carries the selected summaries and all applicability, exclusion and
counterexample fields, with lexical selection explicitly not proving suitability.
Pending answers retain experience identities/versions/fingerprints and reject
publication after a source or memory changes. Retry (including legacy unbound
experience checkpoints) reloads current context while preserving charged usage.
Isolated tests cover cross-Program exclusion, source loss/archive/restore,
memory retraction, pending-answer rejection, new-process retrieval and no target
Evidence/Hypothesis/Result mutation. This advances T10/51 continuity and stale
experience exclusion; independent generalization and negative-transfer quality
evaluation remain open.

Local verification for this slice passed: memory policy/source identity tests,
the new source-loss/retraction/retry/fresh-process integration case, all 27
research database regressions, the memory browser workflow and production build.
Full automatic regression passed 1,047 tests with 85 conditional skips. The
refreshed local service serves the source-availability and conditional-experience
notices. A read-only check of the existing test project still reports 12
experiments and zero measured results; no Program lesson was promoted into a
new formal observation during these checks.

**2026-09-13 V3 continuation — measurement input recovery:** Migration 166
stores single and batch input drafts separately from measured records. Incomplete
fields, zero/ND/missing states, notes and file bindings survive a new process and
page reload. Version checks reject another tab's stale write; clear retains a
versioned tombstone so delayed saves cannot recreate the discarded draft.
Restored inputs clear all confirmation/reconciliation and per-row review state.
The interface exposes pending/saved/failed states, preserves local edits after a
conflict, and requires an explicit choice to replace them with the stored draft.
Single input edits and in-progress batch row edits use the same durable boundary;
drafts are not fed to research evidence, statistics or planning. Project/file
isolation, inactive-project writes, same-request retry, concurrent updates,
fresh-process reads, page refresh and clear-without-result-deletion are covered
by isolated database and browser checks. This closes an input-continuity gap in
T14/T17, not the independent scientific acceptance gates.

Local checks passed: two draft-policy tests, the 12 table/parser/database
checks including draft route/restart/concurrency coverage, three browser
workflows including real reload/conflict recovery, PostgreSQL lifecycle and
the production build. Full automatic regression passed 1,045 tests with 83
conditional skips. The refreshed local service has Migration 166 and serves
the draft controls; the existing test project still has 12 experiments and
zero measured results. Autosave is asynchronous: the interface distinguishes
pending, saved and failed states, and prompts before leaving with unsaved edits.

**2026-09-13 V3 continuation — actual-provider result interpretation:** Eleven
frozen synthetic development cases were sent through the configured authorized
provider with expected answers retained locally. All numeric/state guards passed
after a separately recorded scorer correction for machine-level percentage
rounding; the original 10/11 strict result remains intact. Prose was reviewed,
with mixed-language batch responses noted as English rather than claiming a
language pass. Two further cases used the actual Chinese chat dispatcher. These
exposed citation rejection for prior labels in code, then in bold prose. The
verifier now reads Markdown text nodes (consistent with frontend code/link
handling), and direct answers get at most one current-source-bound citation
repair before strict validation. The final live corrected-reference case used
both calls successfully, preserved current 42%, and kept the historical value
unknown; retained-response replay also passes. Inputs, failures, raw outputs,
rescoring and review notes remain under
`runtime/evaluations/result-interpretation-provider-pn7D2T` and the linked
`result-chat-provider-*` directories. This tests production metadata application
and software behavior, not independent scientific accuracy or T13 acceptance.

Final verification: 1,043 automatic tests passed with 83 conditional skips;
all 26 research database regressions and two citation browser workflows passed.
Both the original failed code-label response and the final two-call corrected
response replay successfully without another provider call. The local service
has been refreshed, and the existing test project remains at 12 experiments and
zero measured results. No full scientific acceptance gate was closed by these
synthetic provider checks.

**2026-09-13 V3 continuation — result-reference continuity:** New result
selection resolves prior S labels and supported singular/ordinal result
references within the exact project/session, using the last cited completed
answer and its citation appearance order. A paper source is not substituted with
an older measurement sharing the same S label; explicit sample identity remains
separate. Unknown references retain clarification status without recent-result
fallback. Result identity binds current evidence, while prior/current versions
and the current-turn S label are displayed separately. Corrected old citations
still open their historical measurement. Isolated database tests exercise the
actual conversation path after correcting S10: prior citation S1 returns S10's
new version rather than sample S1, and an ordinal follow-up follows answer order.
This improves T10/T17 continuity without certifying unrestricted semantic
resolution or scientific result interpretation.

Validation for this slice: 15 source-selection/reference tests, two browser
workflows (including seven coverage/reference states), all 26 research database
regressions and the web build passed. Full automatic regression passed 1,040
tests with 83 opt-in/environment skips. The local service serves the new prior
and current reference notices. The existing test project remains at 12 planned
experiments and zero measured results; historical/corrected data used for these
checks were confined to verified disposable databases.

**2026-09-13 V3 continuation — scoped result retrieval:** T17's general chat
path now uses result selection v2 for new tasks. Exact group/sample/record IDs,
explicit replicates and known approval-version IDs constrain the candidate pool;
requested groups share context slots. Missing requested records are not replaced
with unrelated recent results, and same-named groups across batches are marked
ambiguous. Missing originals are excluded with scoped backfill and bounded checks.
The UI reports matched/included scope, omissions and missing identities, including
zero matches. Whole numeric records and original version/hash guards remain.
Selection is frozen in new checkpoints; legacy v1 checkpoints preserve citation
numbering. Isolated lifecycle tests read corrected R1/R2 results, distinguish
S10 from S1 and return no substituted record for R99. Literal retrieval and
software workflow coverage do not complete independent scientific interpretation
or the externally obtained research-cycle acceptance.

Retry now validates the exact v2 result sources retained by that task instead of
recomputing the legacy newest-first selection. A correction to an older requested
group resets stale context/calls while preserving previously charged usage. The
isolated lifecycle regression demonstrates a corrected R1 value outside the old
six-newest selection being read on retry, with no automatic hypothesis change.

Local validation: 10 result-source/routing/replay tests, 2 browser checks,
all 26 research database regressions and the web build passed. Full automatic
regression passed 1,035 tests with 83 opt-in/environment skips. One combined
database run reported a connection terminated by an administrator; the chat
fixture's forced database deletion was replaced with normal cleanup after pool
closure and an explicit database identity check. Its isolated rerun and the
subsequent complete research database suite passed. The refreshed local service
serves the new coverage UI; the existing project remains at 12 planned experiments
and 0 measured results, and querying R1 correctly returns no measured result.

**2026-09-13 V3 continuation — result-table prefill:** T17 now reads XLSX
result-template tables through the shared Python runtime, alongside CSV/TSV.
Upload retains the original and prepares review fields; multiple eligible
worksheets require an explicit selection. Numeric zero, non-detection and
missing approved metrics stay distinct. Percentage formatting is interpreted
with the unit and applicable number-format section, with retained conversion
warnings; formulas/cached results and ambiguous formats are not observations.
Native Excel dates retain the missing timezone. Prefill preserves attached
files and the researcher's summary, resets confirmation, and exposes partial
errors. Source locators retain worksheet/physical row and original file hash.
Parser, browser and disposable-database tests cover these behaviors, project
isolation, rejected simulation/literature registration and explicit reviewed
result persistence. This completes the XLSX prefill slice, not arbitrary
instrument-format parsing, batch review or real scientific acceptance.

Local verification for this slice: 12 result-table/parser/database checks and
2 browser workflows passed; the production web build passed. Full `npm test`
passed 1,028 tests with 81 opt-in/environment skips. Its initial Python sandbox
failure exposed the obsolete macOS system launcher: both the real sandbox test
and macOS Worker fallback now use the shared `autoresearch` interpreter; the
actual isolation check and all 7 Worker/contract checks passed. The refreshed
local service serves the new worksheet controls. A read-only check of the
existing test project still reports 12 experiments and 0 measured results;
The subsequent batch/restart check found an initialization-order problem in
this fixture: its first runs had created synthetic projects in the default
database despite creating unused disposable databases. See the correction below.

**2026-09-13 V3 continuation — atomic batch result entry:** Migration 165 adds
immutable batch receipts. A result table is uploaded once; selected experiments
are individually reviewed through the existing measurement form, then saved
in one transaction. Shared hypothesis versions and source states are checked
before any write. Invalid/stale entries or a late persistence failure roll back
the entire batch, including Evidence and hypothesis changes. Same-payload retries
reuse the receipt across concurrent requests and fresh processes; corrections
retain previous result/file versions. The interface retains edits, supports
subsets, provides a batch identity template and invalidates approval on re-edit.
This completes batch entry, while T17 scientific interpretation and the actual
externally obtained result cycle remain open.

The restart test exposed an eager database import through parser settings.
Runtime settings now live in a pure module, and enabled database suites reject
default/admin connections, stale pools and non-generated database names before
any repository query. The fixture also asserts its actual database name before
initialization. Eight identified synthetic projects from the affected runs
were moved to the recycle bin (not permanently deleted); the user's existing
12-experiment/0-result project was compared before/after and remained unchanged.
The batch workflow, original-file checks, rollback and replay were rerun in the
verified disposable database. The 26 research database regressions passed with
the new connection checks enabled.

Final local checks for batch entry passed: 12 table/parser/database checks
(including the real route, late-failure rollback, concurrent and new-process
replay, and correction history), 3 browser workflows, the PostgreSQL lifecycle
suite, pgvector regression and production build. Full automatic regression also
passed with opt-in suites reported separately. The refreshed local service
serves the batch controls and has Migration 165 applied; a fresh read of the
existing test project still has 12 experiments, 0 results and 0 batch receipts.

**2026-09-13 V3 continuation — source graph:** Hybrid RRF and the workspace
Agentic bridge now accept a `graph` channel behind
`AUTO_R_ENABLE_WORKSPACE_SOURCE_GRAPH=true`. Its production contribution is
limited to a candidate entry's source links; ordinary name matches do not earn
duplicate graph votes. Paths retain graph/source versions, exact entry quotes,
row scope and traversal limits. Excluded output chunks remain usable as anchors
in subsequent rounds. Fusion, saved checkpoints and final source publication
recheck current entry reviews; withdrawal invalidates earlier paths. Model input
retains the limited interpretation while opaque replay bindings stay local.
Unit, database withdrawal/project-scope, browser trace and build checks pass.
An actual 26-paper query reached the NBS drying footnote through three hops;
external-calibration and catalyst-reuse queries added no entry paths. In this
comparison the final source selector already retained overlapping text, so no
independent relevance gain is claimed and default enablement remains off.
T08/T09 still require richer relationship coverage and independent evaluation.

**2026-09-13 V3 continuation — outcome history:** The former T19 comparison
reloaded current records for both historical versions, losing real additions.
Both automatic and manual progress versions now retain an immutable outcome
snapshot in their existing automation payload. Comparisons read those snapshots
only; old versions without them are explicitly unavailable. Identity differences
distinguish a new record from a result revision, and bounded/incomplete record
lists yield unknown counts instead of false zeroes. Action counts describe the
retained snapshot, not lifetime activity. The isolated database test verifies
0 → 1 → 2 evidence snapshots, stable comparisons before the refresh queue runs,
manual-save capture and identical hashes in a fresh process. This repairs T19's
fact display; it does not supply an independent researcher usefulness baseline.

**2026-09-13 V3 continuation — scoped context precedence:** A reproduced bug
marked an unrelated catalyst prohibition superseded when a later solvent
correction merely shared the word “use”. Extractive context v2 now requires an
explicit replacement target or a compatible, scoped setting. It preserves
different groups/repeats, hard bounds, partial compound constraints, quoted
source text, hypothetical changes and temporary search permissions. Interrupted
requests have a separate bounded index; reload checks actual job status, removes
completed retries, retains long-request constraints and does not authorize
cancelled work. The evaluator now keys by source plus exact sentence and cannot
pass missing-constraint cases through vacuous fidelity checks. Eleven fixed
bilingual development cases and additional boundary tests pass. Seven synthetic
cases also passed the configured-provider memory-application check (7,597 tokens,
compiled metadata visible); its report is in ignored
`runtime/evaluations/chat-context-provider-40vlS1`. All 20 research integration
tests, the unit regression and web build passed. T10 still requires independent
real-conversation semantic/continuity evaluation; these are development and
integration results, not a scientific or independent-review sign-off.
The existing local test conversation also compiles successfully: 17 jobs,
10 protected statements and three interrupted/pending requests; 42,672 tokens
of indexed history produce a 5,856-token selected payload. This was a local
read-only audit, with no real chat history sent to a model. The updated service
was loaded after confirming no active chat tasks.

**2026-09-13 T11 operational stage completion:** The previous current-reading
display was hardcoded to idle/zero and card counts could include older chunk
sets. Runtime stages v2 now reads real scoped local-reading and paper-chat tasks,
their saved counts, attempts and lease state. Current card joins bind the latest
usable set. Migration 160 records future card updates and leaves unrecorded old
times null. Retained source-text token counting is shared across deep reading,
topic/pair catalog lookup and general research, without counting duplicated
primary/unit text twice or equating it with model billing. An additional audit
also fixed deep analysis's remaining v1 memory-cache reference. Database tests
exercise running/queued/completed/cancelled/expired states, parallel unknown
totals, current-set changes and card update times. Browser checks, 21 research
integration tests, unit regression, full PostgreSQL regression and the build
passed. The actual local corpus reports 26 current imports, parses, chunk sets
and cards, with no active reading tasks; historical card update times remain
explicitly unknown. This closes operational visibility, not T13 research efficacy.

**2026-09-13 T02 scope/intent correction:** An imported-source restriction used
to bypass intent handling and force status questions or brief corrections into
paper analysis. Ordinary scoped requests now pass through semantic intent
handling; only explicit research requests or an already selected saved workflow
use the direct path. A network ban survives a subsequent local-search command.
Read-only status answers can narrow a selected research mode. Invalid intent
quotes discard proposed updates and stop further retrieval. Execution-claim
checks no longer misread accurate negative statements as completed searches,
and one read page cannot support a full-text completion claim. Completed batch
work and its charges remain reusable across retry. Seven configured-model
scenarios have passing results using synthetic projects and stubbed retrieval:
reports `chat-routing-provider-AYs5Jm`, `chat-routing-provider-bGwGMq` and
`chat-routing-provider-G41gtp` are under ignored runtime evaluations. The first
online case correctly rejected an unsupported fixture provider; the corrected
fixture rerun dispatched the intended queries. This is real-model routing
integration, not real-corpus search quality. The subsequent document-scope
implementation below addresses prior-paper requests without chat file IDs.
The operational reading panel also waits for a recorded paper-workflow phase;
an imported-source restriction alone no longer labels an unclassified/status
request as active reading. Identified retries retain their checkpoint counters.

**2026-09-13 T02 document scopes and mixed inputs:** `paper-document-scope-v1`
freezes selected/excluded document identities, project and message hashes, and
available original-file hashes in the execution checkpoint. Previous ordinals
follow the actual answer's citation order; unavailable references are not
renumbered or replaced. Empty and unresolved scopes never become a full-library
search. Catalog cards and deep evidence chunks are scoped before selection.
Mixed paper/CSV/image requests keep their data inputs and use the same bound
paper IDs before hybrid retrieval and page reading, including explicit research
mode and data files selected from earlier turns. A newly imported paper cannot
expand a retry; source removal or replacement prevents further model work and
publication. The response exposes a readable scope panel without claiming
whole-paper reading.

Thirteen focused tests cover adverse retrieval output, excluded attachments,
empty scope with data-only analysis, cached replay and source changes during
publication. A temporary-database test verifies the persisted scope in a fresh
process, including JSONB key ordering. The database test also verifies the final
transaction: source archival after model completion rejects publication without
writing the answer or memory, while an explicit close can retain labelled
historical records. Full unit suites, 22 chat database
integration tests, PostgreSQL research regression, scope browser checks and web
build pass. The restart fixture now imports actual test PDFs instead of using
unregistered document IDs; its failed/cancelled recovery cases pass with the
publication check enabled. Configured-model reports under ignored `runtime/evaluations/`
include `chat-routing-provider-xzgLFE` (previous-paper selection),
`paper-scope-provider-gC9Q0S` (attachment-only selection), and
`chat-routing-provider-sFSTEg` (mixed paper/CSV comparison: two model calls,
one scoped chunk retrieval, zero online calls). These use synthetic reference
and data fixtures; they do not establish independent corpus or chemical quality.

**2026-09-13 T14 formal relation dependencies:** An isolated reproduction showed
that linking existing Evidence to an existing Hypothesis changed neither its
version nor the planning context hash. Migration 161 now queues the project on
link insertion. Current hypothesis sources carry a fingerprint of every active,
immutable link identity, relation counts, and at most 20 balanced supporting,
opposing and context entries. Links hidden by the display limit still change
the fingerprint. Superseded measurement evidence is excluded by the current-link
view. The same fingerprint binds next-action decisions and source context.
Hypothesis revision/retirement and new relations invalidate old decisions;
pending manual review prevents automatic action execution even when a fresh
automatic suggestion exists. Manual plans and historical decisions stay intact.

Experiment draft contexts bind the same selected-hypothesis relation snapshot.
New external relations reject stale approval and silent rebasing; explicitly
reviewing the current context creates a new draft version. Approved-batch source
checks exclude only results traceably generated by that exact approved version,
so recording a batch's own measurements does not invalidate its original basis.
These results still update research-progress and decision dependencies. Old
draft snapshots without relation bindings require a current-context review;
historical versions are not backfilled with assumed facts.

The progress panel displays recorded relationships and omitted counts. Chat
receives a bounded planning view with relationship rationale and explicit
authority/omission labels, not newly verified entailment or confidence scores.
Unit regression, 23 chat database integration tests (including fresh-process
refresh, unchanged-version relationship additions, hidden links, retirement,
stale approval rejection and reviewed rebasing), three progress browser tests
and production build pass. Result-loop regressions additionally verify that the
same batch's own feedback and corrections retain their intended behavior. This closes
the reproduced dependency gap; broader source-lineage and independent scientific
acceptance remain open.

**2026-09-13 T14 managed original-source lineage:** Formal Evidence previously
entered planning solely because its ledger row still existed. A shared lineage
check now verifies linked/active project papers, managed original-file bytes,
exact source quotations and retained chunk or OCR bindings. Approved OCR text
uses the same native-first fallback as evidence creation; deactivated OCR or a
new extraction cannot silently replace an old citation. Current measurement
Evidence requires its retained original files and matching checksums. Checks
are cached only within one context assembly, never across refreshes.

Unavailable managed Evidence is excluded from current planning sources and
record-driven selection, while immutable records and their recorded hypothesis
relationships remain visible with unavailable-source labels. Relation hashes
include source lineage, including relationships beyond the display window.
Experiment drafts bind the checked source fingerprints. New chats omit results
with unavailable originals, and final publication rechecks original-result
availability before committing answer/memory updates. A retained-history close
does not assert new source validation. Unmanaged external literature references
remain explicitly unverified; a database row alone does not verify their text.

Migration 162 queues updates for new source chunks/pages and OCR source or
deployment decisions. Tests cover archive/restore, immutable native pages,
appended extraction replacement, missing and byte-modified PDFs, missing raw
measurement files, stale selection/approval/publication and unchanged historical
Evidence. Full unit regression, 24 chat database integration tests, PostgreSQL
research regression, four browser checks and web build pass. Independent parser
accuracy and scientific acceptance remain separate from these integrity checks.
The shared Python 3.11 runtime also passed a real PaddleOCR deployment/source/
Evidence/replay regression in 49.6 seconds against the two frozen rasterized
papers; these developer fixtures do not establish independent scan accuracy.

**2026-09-13 T14 derived reaction-target lineage:** Reviewed planned-target
Evidence now binds its actual immutable review receipt and recursively checks
the saved candidate's original paper, structure or result sources. Metadata
copied into another Evidence row cannot impersonate that receipt. Explicitly
unsupported reviewed targets remain inferred/unknown-outcome records; source
traceability never promotes them to observed reactions. Missing bindings,
cycles or traversal limits are unresolved, not silently valid. Each traversal
allows at most 32 ancestry levels and 512 newly checked target records, with
five saved source entries per target and within-request reuse of completed checks.

Formal structure retrieval filters unavailable ancestry before ranking and
rechecks it after matching and before publication. Candidate reviews also bind
the current hypothesis-relation fingerprints. Migration 163 queues dependent
plans when reaction records or component encodings are appended. Citation
previews distinguish a changed record version from an unchanged record whose
original source is unavailable, preserving its historical structure or values.

The database regression constructs paper → target → target → target → experiment
draft through real review/record APIs. Archive, restore and upstream structural
revision propagate to selection, search, review and approval; a fresh process
detects the same failures. Separate result-derived targets reject missing raw
files and revised results. History, inferred basis and unknown outcomes remain
unchanged; copied provenance and ancestry-limit cases fail closed. Full unit
regression, 25 chat database integration tests, PostgreSQL research regression,
two citation-browser tests and production build pass. Independent chemical
feasibility and complete research-cycle acceptance remain open.

**2026-09-13 T15 multi-question reading and completion chains:** Source actions
already used the shared Agentic engine, but their actual query contained only
the first linked question. Multiple questions now have individually bound query
steps, preserving selected priority and full question text. Identical queries
within the same source scope share a step without merging chemical case.
Oversized background text is shortened with an explicit marker and valid Unicode.
The action still shares 35 seconds, 6,000 retained-source tokens and 80 candidate
slots; it can use up to ten focused query rounds (at most 50 reserved channel
calls). Empty earlier recall does not cancel independent later questions.
Selection reserves space for remaining questions, and already retained excerpts
can be searched for another question without being charged as new source text.

Checkpoints bind the complete ordered question list. Completed, timed-out,
interrupted and not-started steps remain distinguishable; changing a later
question rejects old execution. Partial progress can prepare a new bounded
action for unfinished questions. Actions with no completed query steps wait instead of repeatedly
resubmitting the same scope. The next-action reducer follows up to 20 retained
completion steps with cycle protection, preserving manual action overrides;
reading → measurement checking → waiting therefore no longer gets stuck on an
already completed intermediate action. Migration 164 refreshes this policy while
keeping old action records intact. Kernel quality completion requires judgments
for every question; source retrieval itself still reports semantic coverage as
unassessed and does not resolve scientific questions.

Focused tests cover ten questions, empty recall, shared caps, duplicate source
reuse, priority, replay, question changes, partial follow-ups and quality gates.
A temporary database/fresh-worker regression verifies actual checkpoint reuse,
the reading/checking/waiting chain and stale-input rejection. Full unit suites,
26 chat database integration tests, PostgreSQL research regression, source-action
and Agentic browser tests, and the production build pass. This is operational
workflow verification; broader scientific interpretation remains pending.

**2026-09-13 T07 public image-quality baseline:** A version/checksum-pinned UOB
benchmark mirror now complements the 48 synthetic development cases. Its 5,740
identifier-derived labels were checked before inference: 52 MOL/SMILES
inconsistencies and 1,477 duplicate structures were excluded. Seeded selection
froze 64 unique image/structure cases from 4,211 eligible records, including all
seven eligible stereo cases. Raw images and labels never change in response to
model output; only images/IDs/hashes reach the pinned local predictor.

The result is 55/64 strict label agreement, 60/64 connectivity agreement and 2/7
stereo agreement. All seven stereo references are double-bond cases; tetrahedral
stereo remains untested externally. Four label differences are normalized by
Standard InChI, giving a separately reported post-hoc 59/64 diagnostic. Developer
visual triage suggests identifier-derived tautomer labels differ from drawn bond
patterns in those cases; no labels or primary scores were edited. Rotation
agreement accepts 58 cases with 53 strict label matches, demonstrating why a
stable transcription remains an unreviewed candidate.

The Evaluations page separates these measures and displays corpus/label limits.
Predictions can be rescored from bound receipts without more inference. The
shared Python 3.11 environment gained only the checked, no-dependency-upgrade
Parquet reader. Artifacts, sampled originals and the error contact sheet are under
ignored `runtime/evaluations/ocsr-quality-public-8e6z4T`; cache data are outside
the Python environment. Training overlap is unknown and labels are not manually
adjudicated image annotations, so T07/T13 independent acceptance remains open.

**2026-09-13 V3 continuation — acceptance receipts:** Migration 159 replaces
permanent false recovery/review gates and record-count shortcuts with evidence
snapshots for the latest approved batch. An approved brief is required; usable
prospective measurements must match experiment identities and verified original
files. Completed analysis must bind current results, hypotheses and batch hashes;
a subsequent plan must cite their result/evidence identities. A new process
re-reads the snapshot and files before an immutable recovery receipt is saved.
The progress panel supports explicit accepted/changes-required review with an
expected/observed/limitations baseline. Snapshot changes invalidate current
acceptance while retaining historical reviews; the matching baseline flows into
the outcome comparison without inventing numeric quality scores. Isolated
database tests cover the whole path, cross-project rejection, result corrections
and changed original bytes. Browser tests cover confirmation, conflict retention
and stale-review display. This delivers the acceptance workflow, not the external
researcher's real-world scientific acceptance required to close T13.
The 19-test research integration suite and full PostgreSQL regression passed.
The updated local service is running with Migration 159. A real local recovery
check for the existing test project succeeded, but its acceptance correctly stays
incomplete: the brief is still draft, the approved batch has 12 planned records
and zero measured results, and no final human acceptance was submitted. No
experimental result or scientific approval was created by this verification.

- **Evidence track:** T01/T02 establish the evaluation baseline and stable routing;
  T03/T04/T05 connect vector and hybrid retrieval; T06/T07 improve scientific
  extraction and source quality. T08 integrates the shared Agentic retrieval
  workflow; T09 adds Graph after relation quality is established.
- **Research-progression track:** start T14/T15 and define T19 acceptance alongside
  the evidence baseline. Connect T16 to existing hypothesis/design services, then
  T17 to existing result records and replanning. Develop T18's mode-specific
  policies against those same interfaces and evaluation cases. Do not wait for
  complete Graph RAG or every parser capability before testing the minimal loop.
- T10 supports continuity across both tracks; T11 reports actual execution and
  allowance use. T12 is complete. T13 requires real acceptance of both evidence
  retrieval and research progression. Reuse existing modules and complete their
  data preparation, workspace handoffs and verification.

**2026-09-12 research-action milestone:** T15 now has its first durable execution
path, a local check of already-extracted measurement fields. It retains source
identities and unresolved definitions, then requests missing project data when
needed. This is a source-field audit, not a new reading or semantic interpretation
of the PDF. The checks run without a model or external network request. Restart,
lease expiry, cancellation, input changes, duplicate polling and plan feedback
have isolated database coverage; mobile results and cancellation have browser
coverage. T15 remains unchecked until broader action selection/execution and
research-cycle acceptance are demonstrated. T16/T17 remain the next research-loop
handoffs; T08/T09 and the outstanding evidence-quality gates remain independent.

**2026-09-12 hypothesis/proposal milestone:** research-progression requests can
produce a compact `research-proposal-v1` alongside the answer. Imported analysis
shows a valid proposal instead of repeating its full literature report, retaining
the underlying paper assessments and quotes. A trusted brief/plan-goal binding
and current-source checks control automatic adoption into working hypotheses and
the next action. Unsupported explanations retain explicit missing observations;
quote matching does not validate the proposed evidence relationship. Controls,
measurement definitions, decision consequences and prerequisites are visible in
chat and Research progress. Dispatcher, imported-analysis, database and mobile
browser tests use explicitly synthetic data/model responses. Real-provider
semantic evaluation, formal promotion and complete T16 acceptance remain open.

**2026-09-12 reviewed-record milestone:** the workspace candidate now exposes
review/edit/confirmation without rebuilding records in Advanced. The handoff
reuses existing ledger writers and retains an immutable source/review receipt,
including predictions, alternatives and missing observations. Literature evidence
stays `reported`; its timestamp records source review, not an invented experiment
date. Confidence can be null in formal evidence/hypotheses, survives API/history
mapping and is displayed as unassessed. The old confidence-ranked template path
rejects unassessed hypotheses instead of assigning a default score; a reviewed
question-specific experiment path remains necessary under T16/T18. Synthetic
database/browser tests establish software behavior, not scientific correctness.

**2026-09-12 experiment-plan milestone:** reviewed workspace hypotheses now
produce a durable draft automatically. `experiment-proposal-v2` binds current
formal versions and declared groups/resources under the existing project-level
researcher approval boundary; it does not claim approval of an Agent Run. The
workspace shows a compact group table, editable conditions/measurements,
autosave/version history and exact-version approval. Each group and replicate
gets a separate awaiting-result identity, with no invented ranking score or
observations. Research progress waits for those results and flags changed
hypotheses, source versions or literature-entry review history. Source data after
an approved Brief's cutoff cannot enter an approved plan. Synthetic tests cover
four combinations/five repeats, stale sources, formal-version rebasing,
idempotency, immutability, restart/lifecycle compatibility and mobile rendering.
These checks establish software behavior, not chemistry or statistical adequacy.

**2026-09-12 measurement-feedback milestone:** approved workspace groups now have
original-file upload, CSV template/prefill and a reviewed result/correction panel.
Records require explicit project-observation origin and distinguish prospective
observations from historical replay. Literature/simulation files are not promoted
as project observations. Missing structures do not force a fabricated Reaction;
new measurement Results can retain a null Reaction binding and unknown chemical
outcome. Structured validity/unit checks and reviewer-selected effects inform
planning, not an automatic chemical-success claim. Immutable revisions and current
result/evidence views prevent old values from remaining current. Synthetic tests
cover zero/ND, invalid calibration, duplicate submission, file tampering,
correction rollback, intervening human decisions, reconciliation, project scope,
deletion/restart compatibility and mobile UI. Generic vendor-file interpretation,
statistical/semantic result analysis and actual researcher acceptance remain open.

**2026-09-12 batch-feedback milestone:** experiment and plan pages now expose
descriptive summaries and explicit withdrawal/restoration of unperformed groups.
Trials with results cannot be withdrawn; withdrawn identities cannot receive a
result until restored. Source/state hashes and project locks protect concurrent
operations, with immutable event history. Batch summaries retain exact current
Result versions, numeric n/mean/sample SD, ND/invalid counts and sample identities.
Means are conditional on usable numeric readings; censored/invalid groups do not
enter automatic baseline differences. No p-values, causal conclusions or assumed
independent replication are produced. Pending counts exclude withdrawn groups,
and missing coverage stays explicit. Queues now acquire project locks before
queue-row locks; a database concurrency test verifies writers are not blocked by
a refresh worker holding the opposite lock order. Synthetic tests prove software
behavior, not scientific adequacy of a research design or measurement method.

**2026-09-12 record-driven planning milestone:** Hypotheses and Experiment Decisions
now expose **Plan from existing records**. Researchers select current hypotheses
and evidence; the system prepares an incomplete versioned draft without creating
duplicate scientific records or inventing a chat review. Equivalent selections
reuse the same plan. Referenced evidence is protected from deletion, current
managed literature quotes are rechecked, and corrected result evidence leaves the
active selection set and invalidates dependent drafts. Valid measurement methods
may prefill a draft; invalid methods/calibrations remain blank. New internal
experiment outputs are eligible for later planning without changing the external
literature cutoff. Draft changes queue progress updates, while unresolved
measurements and manual decisions retain priority. Database cycle/deletion tests,
mobile browser interactions and full integration/restart checks use synthetic
fixtures; automatic scientific interpretation and real acceptance remain open.

**2026-09-12 result-cited interpretation milestone:** general chat now receives a
bounded, versioned selection of current measurements and can cite them when
proposing competing explanations. Review reuses original observed Evidence,
retains invalid measurements as context only, and hands off to the existing
versioned experiment editor. Project-result previews show the cited measurement,
method/calibration/raw-file provenance and current versus historical status.
Result revisions during generation block stale publication; retry refreshes the
context without erasing spent tokens/calls. Older checkpoint citation identities
remain compatible. Synthetic model/dispatcher, database, browser and regression
tests verify software behavior. This does not establish model scientific accuracy,
exhaustive result retrieval or independent scientific acceptance.

**2026-09-12 action-selection milestone:** progress now explains the current
choice alongside source reading, measurement checks, data analysis, experiment
drafting and waiting/clarification. These operational comparisons preserve
prerequisites and potential learning, without claiming calibrated information
gain. Migration 151 enables automatic local analysis of current structured
results and associated descriptive batch differences. Completed actions feed
planning once; revised inputs permit a new action and stale publication is
rejected under the project lock. Historical snapshots remain visible and labelled.
Synthetic cross-process, database and mobile tests verify no automatic formal
hypothesis mutation or experiment execution. Model-driven scientific action
selection, automatic source reading and broader computation remain pending.

**2026-09-12 bounded-source-reading milestone:** Migration 152 adds actual local
source retrieval to the durable action worker. Selected document/current-set
bindings constrain the existing keyword/entity/dense retrieval and context
assembly. Anchors, neighboring context and contrary excerpts retain separate
unit/page identities; bounded omissions stay explicit. Current packages become
citeable evidence in subsequent chat without a redundant planning call. Changed
sources invalidate publication and retry caches while preserving budget usage;
stage changes exclude old action packages from current planning context. Source
reading remains distinct from semantic/scientific verification and from the full
Agentic RAG orchestration still tracked in T08.

A read-only check on the current local project selected two referenced documents
and retained four validated source units (1,270 context tokens). The actual local
dense channel participated; no answer-model call or scientific record was written.
This confirms the runtime path, not semantic relevance or chemistry correctness.

**2026-09-12 model-action decision milestone:** general chat and imported-paper
final assessment can produce a source-bound `research-decision-v1` without an
extra model planning call. Decisions compare distinct alternatives, identify a
focused subquestion, retain expected learning/resources/unknowns/stopping criteria
and bind stage, question and formal-record versions. Current decisions may feed
supported local actions; a database test executes model-directed source reading,
then advances without repeating the same decision. Corrections, unavailable
sources and legacy/manual wait/stop controls prevent inappropriate adoption.
The UI exposes recommendations separately from execution status. Compute, project
stopping and experiment execution remain governed by their existing boundaries.
Synthetic tests establish the handoff and controls, not scientific decision
quality, autonomous repeated model planning or full Agentic RAG acceptance.

**2026-09-12 bounded continuous-research milestone:** Migration 153 connects
repeated model planning and supported local action execution in one persistent
task. Each round shares the remaining total allowance; source scope stays local
to existing project materials. Transactional enqueue/round association and events
survive scheduler restart. Completed matching work is reused, repeated work stops,
and missing-input/approval/failure/limit boundaries retain explicit reasons.
New user messages, research/control changes, lifecycle changes and cancellation
interrupt continuation. Terminal cycle decisions cannot schedule new actions and
standalone chat retry/budget expansion cannot escape the shared task boundary.
Synthetic integration and mobile tests verify the workflow. Full Agentic RAG
kernel integration, broader computation and actual scientific acceptance remain
open; this milestone does not mark V3 complete.

**2026-09-12 shared Agentic-core milestone:** deep imported-paper analysis and
source-reading actions now use shared intent planning, revisions, round stopping,
fusion provenance verification and handoffs with current chunk adapters. Each
round keeps original source scope; checkpoints preserve completed evidence and
uncertain branch-call reservations across processes. Retrieval timeout retains
completed rounds while user cancellation interrupts. Simple pair lookup remains
short. A real local two-document check ran two rounds with dense participation and
returned four source units, without an answer-model call or scientific write.
Graph/structure routes and semantic-coverage evaluation are not claimed complete.

**2026-09-12 formal-record Graph correctness milestone:** corrected unconditional
Result-to-Hypothesis support, evidence direction and product roles. Scientific
projection keeps valid/applied/current effects separate from context, uses source
record hashes and respects source cutoffs. Graph queries select current versions
and expand from text roots to non-matching neighbors; stale replay is rejected
while historical snapshots remain accessible. General chat now prioritizes
related Result citations through bounded current-record paths. Synthetic tests
verify opposition, inconclusive/invalid/reconciled effects, cutoff/version
exclusion, exact-query replay and multi-hop traversal. This does not establish
paper-reaction graph coverage or scientific correctness of researcher judgments.

**2026-09-12 explicit structure-retrieval milestone:** ordinary chat connects
single SMILES/SMARTS queries to local RDKit matching of current encoded formal
reaction components. Tanimoto similarity and canonical identity remain distinct;
roles/evidence basis are retained. Latest incompatible or invalid encodings cannot
silently expose older valid ones. Bounded matching, all-match inspection, dedicated
structure citations, source-currentness checks, reviewed Evidence reuse and draft
invalidation are tested through the dispatcher, database and mobile UI. This does
not extract image-only structures from the project papers or predict new products.
The paper-chunk Agentic structure adapter and independent quality evaluation remain
open even though formal-record structure lookup now works in ordinary chat.

**2026-09-12 literal paper-structure milestone:** knowledge cards now retain
explicit labelled SMILES and same-column SMILES table cells with original
quotes/pages, RDKit profile and unresolved experimental roles. Current literal
entries join ordinary structure queries without requiring formal Reaction input.
Unrecognized caption-linked chemical figures/Schemes retain image/page references
and null structures; they cannot count as structure hits. The real project has
zero literal candidates under these rules and eight pending chemical image
regions. Upstream MolScribe dependencies conflict with the shared runtime; no
downgrade or untested image inference was performed. Image recognition and
independent chemical identity/role validation remain required V3 work.

**2026-09-12 local chemical-image recognition milestone:** Migration 155 queues
current chemical figure regions for pinned MolDetv2 ONNX detection and
MolParser-Mobile recognition. The existing shared Python environment required
only timm 1.0.26, with no parser dependency changes; Worker/database checks pass.
Five known synthetic drawings matched canonical SMILES. Eight real project
regions yielded 20 unreviewed candidates (14 parseable, five extended/Markush,
one invalid). Hashes, boxes and original images remain bound; cancellation and
stale sources cannot publish new results. These predictions are not confirmed
structure matches or scientific records. Non-commercial model weights stay in
ignored runtime storage. Independent image identity/stereochemistry evaluation
and graph/reaction assignment remain open V3 requirements.

**2026-09-12 tentative image-lead and correction milestone:** Migration 156 retains
optional per-candidate correction, exclusion and restoration with source hashes,
expected versions, original output and rationale. Current parseable candidates
can appear as bounded, explicitly unverified image leads in structure queries.
They remain separate from paper citations, exact-source evidence and formal
scientific records. Changed/excluded candidates invalidate new publication and
retry caches. Targeted feedback is not a research-user corpus-annotation task.
Independent image/stereochemistry validation and reaction assignment remain open.

**2026-09-12 molecular identity evaluation and sensitivity gate:** A frozen
development suite contains 16 reference structures with three related image
variants each. Local recognition yielded 44/48 parseable outputs but only 40/48
full-identity matches; 16/21 stereochemical cases matched fully. The scorer keeps
isotopes, charge and disconnected fragments when comparing connectivity, and
reports stereo-only errors separately. Input hashes, backend revision and worker
hash bind the saved report; changed code marks it historical. The evaluation
page labels this as a synthetic fixed-crop development test, not project-paper
accuracy, detection coverage or independent acceptance.

Production profile `molparser-mobile-10017d8-moldet-88b3836-cpu-consistency-v2`
also recognizes each detected crop after a 90-degree rotation. Disagreement or
an unresolved alternate prediction preserves both outputs and excludes the
candidate from automatic image leads. Explicit researcher corrections remain
unverified leads. Agreement is only a sensitivity check, not image-identity
verification. Existing image regions are automatically queued under the new
profile while previous predictions remain in history. T07/T13 still require
independent real-literature identity, stereo, detection and reaction-role tests.
All eight current project regions completed the new profile: 20 candidates
comprise 11 agreeing parseable predictions, three orientation disagreements,
five unresolved extended/Markush strings and one invalid output. The three
unstable predictions no longer enter automatic leads; all 11 agreeing candidates
remain unverified. No formal scientific records were created.

**2026-09-12 source context for chemical images:** Knowledge-card structure
profile v3 binds chemical figures to resolved caption links and exact body-text
figure-number references. Candidate cards and saved chat image leads show the
caption-derived purpose (mechanism, proposed scheme, catalyst preparation,
explicitly tested reactions, or unspecified) alongside original text/pages.
These are descriptions of a whole figure, not individual molecule roles.
Experiment entries link only when an exact, source-mapped reference falls inside
the entry's evidence span; co-location in a chunk/page is insufficient. Current
entry corrections/retractions refresh these links and the lead binding hash.
The real 26-paper refresh linked all eight selected image regions to body-text
references, with zero qualifying experiment-entry links and no formal writes.
Compound identity, arrows, participant roles and same-experiment chemical pairing
remain unverified; this milestone makes their source context available rather
than substituting figure membership for those checks.

**2026-09-12 reaction-target handoff:** Migration 157 connects chat reaction
candidates to researcher-reviewed planned Reaction records. Generation-time
Brief/goal bindings, current sources, edited concrete structures and selected
hypothesis versions are checked before an atomic, idempotent transaction reuses
the existing Evidence/Reaction/encoding writers. Planned targets retain inferred
Evidence, unknown outcomes, null yield/selectivity/conditions and timestamps
explicitly describing target review, not experiments. Hypothesis links are
context-only. Structure retrieval cannot use these targets to judge support or
opposition; dataset UI/CSV identify their purpose. A revision cannot report an
outcome/yield against the planned-target Evidence. Original candidates and edited
content remain in immutable receipts, and cross-process retries reuse them.
This completes the workspace handoff for planned targets, not verified literature
Reaction promotion, atom mapping/conservation, feasibility, or T16/T13 scientific
acceptance. Real project candidates are not automatically promoted.

**2026-09-12 product element-source checks:** Reaction candidates now include a
local RDKit inventory of elements, explicit isotope labels and formal charge.
The application detects product heavy elements absent from all listed reactants,
retains the missing donors in subsequent candidate context, and marks SVG exports.
Target review rejects absent sources; the shared planned-target writer repeats
the check on revisions using declared non-product structures, preventing a
correction from bypassing it. Review-time audits are retained in provenance;
historical successful receipts remain replayable after policy upgrades.
Presence is not stoichiometric balance: coefficients, hydrogen/proton/electron
sources, byproducts, isotope provenance, atom mapping and chemical feasibility
remain unassessed. Tests cover missing carbon/bromine sources, declared donors,
salts, labelled isotopes, missing structures and reactions whose one-copy counts
differ. The actual project currently has no saved reaction candidate cards, so
this is software validation rather than real-project chemical acceptance.

**2026-09-12 Agentic structure-to-text adapter:** `workspace-agentic-chunks-v2`
adds a structure branch for one explicit SMILES/SMARTS query. Literal matches
return their current source chunks; unverified image leads locate original body
text through checked figure-reference offsets. The adapter excludes formal
Reaction records from this paper-chunk route. Document/set/previous-chunk scope
is applied before top-k ranking; shared RRF retains each channel's contribution
and structure binding origin. Changed candidates reject saved-round reuse.
Deep analysis preserves the original structure query separately from generated
keyword strategies, and local source reading uses the same bridge. Model source
context states that similarity/image membership does not verify chemical roles.
A real run restricted to one current paper retained 12 chunks with keyword and
local dense participation; the structure branch contributed one body-text chunk
via an unverified image. No scope escape or scientific-record write occurred.
This is integration evidence, not independent recall/precision, image identity
or same-experiment acceptance. The paper Graph adapter remains open.

**2026-09-12 planned-target Graph boundary:** Scientific projection v3 prevents
planned Reaction records from emitting `uses`/`produces` or supporting/opposing
Evidence relationships. Targets and proposed participant roles remain searchable
as derived context, with unknown outcomes and null yield assertions. An actual
Result backed by separate observation Evidence can still test the target and
support/challenge a hypothesis. Projection hashes now bind reaction/molecule
nodes to their Evidence as well as their own records. Original ledgers are not
rewritten; older projection snapshots remain historical and new queries reject
them. Program Graph Landscape v2 retains planned targets explicitly and verifies
the actual snapshot/summary payload against its hashes, rejecting stripped
inventory or plan markers. Old undecided summaries require regeneration for new
approval; existing terminal decisions remain replayable. Database, unit and
browser checks cover these boundaries. This fixes a prerequisite for paper Graph
integration and does not complete independent relationship-quality acceptance.
Ordinary chat planning also preserves target purpose/inferred basis and correct
full-state record counts, rather than dropping those distinctions in compaction.

**2026-09-12 paper source-graph evaluation foundation:** A separate development
adapter builds a graph from current paper chunks, exact curated-name mentions and
active candidate-entry provenance. It verifies quote offsets, pages, extraction
and chunk-set identity, retains unreviewed entry status and rejects concurrent
source/review changes. Bounded paths cannot pass through a second chemical-name
hub or merge two entries; co-mention is never a reaction relationship. The current
26-paper audit contains 1,493 source chunks, 66 candidate entries, 1,570 nodes and
1,705 source edges, with zero quote-range failures. An initially unrestricted
walk expanded benzoic-acid retrieval through common alcohol names; restricting
the path removed that irrelevant expansion and retained one three-hop source
containing NBS-paper reaction/measurement footnotes without the acid name.
Common ethanol/methanol queries still reach the traversal limit. These are path
and provenance observations, not independent relevance or chemical-entailment
metrics. Default chat retrieval does not select this graph yet. Continue T01/T09
quality evaluation and richer validated relationships before default integration.

**2026-09-12 anchored source-note reading:** Automatic local source reading now
uses the source graph's exact entry-to-source links to supplement selected
excerpts with entry-specific notes. It does not enable free-form Graph recall.
The supplement preserves zero-based source-table row scopes, entry fingerprints
and review versions; it never applies a note to an entire table. Existing source
groups/units are preserved, and additions stay within the existing total and
per-paper unit limits. A full table can retain its own bounded group while a
linked note receives another citation group for the same paper. Publication and
retry check current entry bindings under the review transaction lock; withdrawn
associations also mark saved reading results historical.

The comparison exposed duplicate primary text being counted in both `text` and
`evidenceUnits[].text`. `source-context-v2` uses the same deduplicated model
projection for budgeting and model input while preserving stored source text.
The NBS table was previously skipped by the duplicate budget check. With the
fix, its baseline retains two units at 1,351 source-payload tokens; anchored
supplementation preserves both and adds the precise drying footnote, yielding
three units/one paper at 1,901 tokens within the unchanged 5,500 allowance.
Unit, real-source, database withdrawal/scope and browser checks pass. This is
source-context improvement, not independent chemical or retrieval acceptance.

**2026-09-12 repeatability and uncertainty handoff:** Batch analysis v2 now
preserves planned-versus-recorded counts, numeric coverage, sample identities,
observed ranges, sample SD, reported uncertainty ranges and explicit reasons why
independence or statistical inference is not established. Non-detections remain
separate from numeric means. Result-analysis v2 carries each comparison's
uncertainty context and adds a planning gap when a mean difference lacks enough
replication, complete planned coverage, unique sample identities or uncertainty
propagation. It never creates confidence intervals or significance claims.
Historical batch/result-analysis versions remain readable; current batch refresh
recomputes immutable summaries under the latest policy and marks old action output
historical. The progress context bounds comparison payloads by tokens without
sorting by effect size, and UI shows group counts, SD/range and limits. Unit,
browser, database and cross-process result-analysis checks pass. This advances
T17/T19 but does not establish scientific efficacy or independent replication.

**2026-09-12 repeatability and uncertainty handoff:** Batch analysis v2 now
preserves planned-versus-recorded counts, numeric coverage, sample identities,
observed ranges, sample SD, reported uncertainty ranges and explicit reasons why
independence or statistical inference is not established. Non-detections remain
separate from numeric means. Result-analysis v2 carries each comparison's
uncertainty context and adds a planning gap when a mean difference lacks enough
replication, complete planned coverage, unique sample identities or uncertainty
propagation. It never creates confidence intervals or significance claims.
Historical batch/result-analysis versions remain readable; current batch refresh
recomputes immutable summaries under the latest policy and marks old action output
historical. The progress context bounds comparison payloads by tokens without
sorting by effect size, and UI shows group counts, SD/range and limits. Unit,
browser, database and cross-process result-analysis checks pass. This advances
T17/T19 but does not establish scientific efficacy or independent replication.

**2026-09-12 correction-precedence guard:** Extractive chat memory now annotates
protected researcher statements with `active`/`superseded` status. A later message
containing explicit correction/replacement language and overlapping terms marks
the earlier statement superseded by the later source ID; both remain in the full
history and database summary. The model receives the status instead of silently
dropping old constraints. Cross-session reconstruction, project isolation and
token bounds remain unchanged. Unit and chat integration tests cover the chain.
This is a deterministic correction boundary, not semantic contradiction
resolution; unrelated constraints and ambiguous wording remain visible for
researcher review. Independent memory-quality evaluation remains open.

**2026-09-12 retrieval relation metrics:** `paper-retrieval-evaluation-v2` now
reports relation-decision judged count, known-confirmed recall, judged precision,
complete precision/recall and false/missing relation counts separately from
document and evidence Recall@K. Partial labels cannot produce full relation
metrics. Automatic quality checks surface relation false confirmations alongside
source/range violations. The existing baseline suite remains development/partial
and therefore cannot establish full-corpus accuracy or held-out acceptance; the
next gate is independent researcher-reviewed coverage across exact systems,
analogous substrates, negative/cited-work cases and measurement definitions.

**2026-09-12 research outcome snapshot:** `research-outcome-evaluation-v1` is a
deterministic before/after comparison over adjacent planning states. It records
question/open/resolved counts, new evidence/results/hypotheses, changed decision
state, completed/stale actions and current wait/stop status. All score fields
remain null until a researcher-reviewed baseline is supplied; no scientific
conclusion or action-success claim is inferred. The progress panel displays this
boundary. Unit tests cover new contrary evidence, stale actions and missing
baselines. T13 still requires a real researcher-reviewed cycle with an external
result and justified plan update.

**2026-09-12 strategy approval compatibility correction:** The initial mode audit
required a nonempty prerequisite list for discovery while the approval contract
required all prerequisites resolved, making discovery plans impossible to approve.
It also rejected valid baseline repetitions and separate single-repeat runs.
`research-mode-strategy-v2` now uses the same normalized structure/resource
findings as approval. Scientific review topics remain visible without pretending
their presence certifies novelty or feasibility. All three research modes across
single-factor, factorial, adaptive and replication strategies are tested through
actual database save/approval, including discovery's pending-to-resolved path,
idempotent approval and zero fabricated results. The mobile workflow verifies
mode switching, prerequisite clearing and exact group approval. This repairs
workflow compatibility; it does not establish scientific design quality.

**2026-09-12 final acceptance gate:** `research-acceptance-v1` formalizes the
remaining T13 boundary. It requires approved brief, source isolation, actual
channel execution, restart recovery, reviewed hypotheses, approved experiment,
researcher-executed external result, current result analysis, traceable plan
update and final researcher review. It distinguishes `incomplete` from
`awaiting-researcher-review` and never treats software artifacts as scientific
validation. The current workspace passes many technical gates in synthetic and
local tests but has no externally performed result or researcher-reviewed target
cycle, so the final status remains open.

**First research-cycle acceptance:** select one real project question and a
reviewed evidence set. Form explicit competing hypotheses, propose the next action
and its expected decision consequences, then replay a historical experiment result
or import a newly obtained result. Validate its measurement basis and provenance;
require a justified hypothesis/plan update or a justified no-change decision.
The record must show what was learned, what remains uncertain and what happens
next. Historical replay is a software/decision-support evaluation, not evidence
that Auto R performed a new experiment; synthetic fixtures remain labelled tests.
Pass restart recovery and scope checks, and demonstrate that the loop does not
merely request more literature or print another report when data or a decision is
actually needed.

**Documentation boundary:** docs/ contains engineering documentation, not the
project's paper corpus or automatically vectorized input. Primary entry points are
this roadmap (status/work), architecture.md (system design), api.md (interfaces),
chat-workspace.md (chat and user operations), and literature-document-model.md
(document processing). Acquisition, the Python runtime and Worker contracts retain
their own documents. Consolidation changes documentation only, not research data.

## Delivered slices and implementation history

The records below retain their original implementation and validation scope.
The V3 TODO section above defines the currently outstanding work.

**Research foundation phase 1 (migration 137):** The primary workspace now has a
Research progress panel backed by append-only planning revisions. It retains the
stage question, explicit baseline basis, open questions, competing working
hypotheses and a proposed next action with inputs and decision criteria. Existing
formal evidence, hypotheses and results are referenced rather than recreated.
Observed baselines require an eligible observed record; question resolution needs
a rationale and evidence. Optimistic versions, idempotent saves, project/source
checks and brief/formal-record fingerprints protect continuity. Changed context
marks the plan for review. Ordinary chat receives a bounded planning-only view;
it cannot treat draft actions as executed results.

The current project was initialized with a version-1 plan awaiting measurement inputs, two working
hypothesis drafts and zero formal experiment results. No hypothesis promotion or
experiment execution was performed. A versioned acceptance seed includes two
source-backed literature positives, five labelled synthetic contrasts and the
conversion-versus-work-up decision scenario. The local positive checks passed
2/2; this is not a complete recall/precision benchmark or a validated autonomous
research cycle. Independent database and browser checks cover save/reload, stale
context, false-observation rejection, duplicate revisions, scope and narrow-screen
display. T01/T02/T14/T19 therefore remain open for broader quality and integration
acceptance; T15–T18 are not claimed complete.

**Automatic planning refresh (migration 138):** Brief/intake, completed literature
analysis, formal-record and literature-lifecycle events now feed a durable,
default-on background queue. Changed source context appends a planning revision;
duplicate events do not duplicate revisions. The workspace updates automatically,
shows delayed updates, retains manual edits and exposes the latest source-linked
recommendation. Existing manual plans are preserved. The initial policy proposes
reading, result analysis or missing inputs, without extra model calls, automatic
scientific acceptance or experiment execution. Database and browser coverage
include event processing, concurrent consumers, deduplication and edit conflicts.
T14/T15/T19 remain in progress: semantic interpretation of contradictory results,
evaluated action selection and the full research feedback loop are still pending.
Local acceptance on 2026-09-10: 395 API tests passed (10 environment-dependent
skips), the chat database suite and full PostgreSQL suite passed using the shared
Python runtime, and the browser edit/polling check and production build passed.
The running project automatically reached version 2 with its two manual working
hypotheses retained and no formal experiment results created.

**Correction-to-plan feedback (migration 139):** Complete manual edits save after
a short debounce and atomically refresh the automatic recommendation. Corrected
goals, open questions, competing predictions, explicit actions and wait/stop
decisions take precedence over generic source-availability suggestions. Incomplete
or conflicting edits remain recoverable session drafts; duplicate retries and
JSONB key-order changes do not create extra revisions. This advances T14/T15/T19
without claiming evaluated semantic result interpretation or autonomous execution.
Local acceptance: focused policy tests, chat/database integration, the full
PostgreSQL suite with the shared Python runtime, browser autosave/draft recovery
and the production build passed. The live project reached version 3: automatic
and manual proposals both select measurement checking while awaiting data; two
working hypotheses remain and no formal scientific results were created.

**Reaction candidate cards (initial T16 workspace handoff):** Ordinary chat now
accepts structured candidate substrates/products in the existing model response.
Local RDKit canonicalizes and depicts valid structures; missing/invalid SMILES
remain explicit. Cards show rationale, exact source excerpts, uncertainty and
verification observations, with product-SMILES copying and SVG/JSON export.
They persist as chat planning drafts and support bounded follow-up context;
no formal Reaction or experiment result is created. Exact quote matching provides
source linkage, not chemical entailment. Specialist forward-model integration,
atom mapping/conservation checks, chemical-quality evaluation and promotion into
the existing experiment-design workflow remain pending. Local structure, chat,
database persistence, SVG rendering/export, mobile browser and production-build
checks passed; actual novel-reaction prediction accuracy has not been validated.

**Return to the evidence TODO sequence:** PPT-specific development and tuning are
deferred. T01 now has an injectable offline retrieval evaluator with corpus
fingerprints, source/quote/page checks, false-confirmation diagnostics and
Recall/Precision at multiple K values. Full metrics require complete reviewed
labels bound to the exact corpus; partial seeds report known-positive recall,
judged-only precision and unjudged counts instead. Five development queries over
the existing 26-paper library found all labelled positive evidence within Top-5,
with no source-location violations. This is not held-out acceptance and does not
measure query translation or end-to-end answer quality. PPT cases are excluded.

T02 distinguishes topic lookup (e.g. deactivation or quantitative methods) from
same-experiment chemical pairing. Topic review uses bounded batches, recursively
splits overlarge context before execution, and preserves completed findings when
later review fails. Empty keyword retrieval is explicitly incomplete; unread
pending candidates are excluded from reading counts. Context-dependent references
stay in the conversation-aware workflow. Existing explicit pair verification is
retained. Dense deployment and unified hybrid ranking remain T03–T05 work.

**T01/T02 completion work:** Retrieval adapters now receive only query inputs,
never annotations, reviewer identities or split labels. Query families and
normalized duplicate questions cannot cross development/held-out boundaries;
known development cases cannot be relabelled held-out. An offline annotation
page provides per-document relevance, exact quote/page, rationale, reviewer
sign-off, draft recovery and JSON export. Freeze validation checks the complete
current corpus, and sealed content detects subsequent edits. The supplied five
queries remain development cases. Reviewer names and exposure declarations are
file attestations, not authenticated identities or proof of historical blindness.

Imported-paper planning now carries bounded recent referents and current-project
prior-paper identities, with latest-correction precedence and historical citation
labels removed. A fresh-process database test covers failure/cancellation after
one completed review batch, then retry in another process; only the remaining
batch calls the deterministic test provider. It runs in the normal chat integration
command. Scope-choice browser checks, current-source citation guards, context
splitting and timeout-preservation tests pass. These are software acceptance
results; full human-reviewed benchmark labels and real-provider semantic tests
remain outstanding. T01/T02 stay unchecked and T03 is not declared connected.

**Researcher-facing evaluation boundary (migration 140):** Experimental researchers
are not required to label the corpus. The main Evaluations page now defaults to
automatic literature quality checks: source-card preparation, source-field
completeness and applicable known development regressions. Checks run on opening
the page and when its polling detects changed inputs, without model calls. Reports
persist per project and input fingerprint, deduplicate concurrent requests and
retain history. Whole-corpus retrieval accuracy and chemical correctness remain
explicitly unvalidated. Standalone annotation/sealing tools are for internal QA,
not the product workflow. Existing research-workflow evaluations remain available
in a separate tab. No annotation task blocks ordinary research or later development.
Local acceptance: the live 26-paper project completed source-field checks for
1,568 excerpts and five applicable development cases with zero model calls.
Project isolation, concurrent deduplication, immutable updates, archive-write
rejection, browser automatic loading, reload reuse, narrow layout and the full
database regression passed. These checks do not validate semantic extraction or
general chemical/retrieval accuracy.

**Two-stage chemical pairing:** `source-card-v2` adds canonical known entities,
alias mentions and explicit acid/alcohol reaction records, with original quotes,
roles, pages and this-study origin. `reaction-pairs-v2` separates broad entity
recall from same-experiment/substrate-entry verification. Simple known pairs no
longer pay for a query-translation model call. Cross-sentence/source-unit recall
is allowed, while table-row, provenance, role, negation and source-quote checks
prevent mere co-occurrence from becoming a confirmed experiment. Old co-occurrence
caches cannot bypass the new checks. Empty recall reports incomplete retrieval;
supplemental model failures preserve explicit matches. The paper detail now shows
entities and stored reaction statements. The current 26-paper offline check found
four candidates and two direct textual records, with two still pending review.
Full compound-number/Scheme identity resolution, manual semantic review and held-out
chemical-pair precision/recall evaluation remain open. See [knowledge cards](literature-document-model.md#knowledge-cards-and-reaction-pairing).

**Question-specific paper lookup and reusable knowledge cards (migration 136):**
New chunk sets also create version-bound source cards containing extractive topic
text, section/chunk references and original excerpts. Existing project libraries
can backfill these cards without parsing or model calls; the current 26-paper
library has 26 cards. They are reusable source/navigation records, not validated
whole-paper semantic summaries. Quote-checked query confirmations are cached by
question and chunk-set version, and revoked/changed sources cannot reuse them.

Known paper-identification questions use a short terms plan and a bounded source
confirmation pass; library overviews use brief card summaries; detailed analysis
keeps the staged evidence workflow. Lookup replies list confirmed papers and
pending candidates, without expanding unrelated project goals or dumping unread
library rows. Keyword matching is still the retrieval baseline; embeddings,
multi-channel ranking and a judged semantic-card evaluation remain pending.

The 14,000-token internal working target now splits new evidence batches before
dispatch; only the configured hard context limit can cause a context-budget pause.
Saved layouts preserve continuation, and original budget-error details are not
reclassified by a second pause. An unavailable increase no longer falsely claims
that the provider maximum was exceeded.

The composer asks local-library versus online scope before dispatching ambiguous
literature requests. Scope is remembered per conversation; explicit instructions
and later checkbox changes override it. Local scope disables online execution.
Browser tests verify the pre-dispatch choice and explicit override. Isolated
database and unit tests cover cards, source quoting, cache reuse and large-context
batch splitting. Live-model acceptance remains pending authorization for the
configured model destination; offline retrieval already finds direct-system
original statements in the imported corpus.

**Literature reliability follow-up:** Local provider backpressure now queues
instead of masquerading as a failed/open circuit. Gap checking is combined with
the final assessment, bounded to 45 seconds; transport failure returns retained
evidence. Explicit finish compiles locally without a model call. Workers retain
private evidence while public DTOs stay small; cancellation preserves recovery
records. Reports no longer hard-cut sentences or expose internal document IDs in
reading suggestions. Evidence direction requires an explicit proposition, and
legacy unbound observations are not relabeled as scientific support.

**Conversation continuity and document enrichment (migrations 134–135):** Ordinary
chat and imported-paper analysis now use a project/session-scoped rolling,
extractive context index. Recent messages are retained whole within a token
allowance; older source-linked excerpts and deduplicated user constraints are
selected separately. Critical brief fields are not character-truncated. The
index is versioned, survives retries/restarts, and leaves full transcripts in the
original job records for later retrieval. This is deterministic extractive
compression with no extra model call, not semantic summarization or provider
native compaction. Native compaction, semantic contradiction resolution and
compression-quality evaluations remain follow-ups. Chat displays context counts.

**Publishing decorations, author metadata, and on-demand formulas:** Existing
structures can be enriched without rerunning PDF parsing. On macOS, local Apple
Vision OCR recognizes known publisher marks and journal covers on first-page
uncaptioned images; confirmed derived PNGs are deleted and excluded from the
active structure/chunks. The original PDF and parser provenance remain available
to rebuild a mistaken crop. Captioned figures and unrecognized images remain.
Author/affiliation lines are conservatively separated into source-located,
unreviewed metadata. Other platforms currently have text-only decoration checks.
The current 26-paper project was processed: 16 decoration images removed,
20 author-line records and 12 affiliation-line records collected. These are
records, not counts of individually disambiguated authors or complete metadata.

Formula chunks expose a local LaTeX action using the existing Python 3.11 runtime
and offline CodeFormulaV2. It processes one region, caches the result against its
asset hash, retains the original image and nearby source paragraphs, and links
recognized symbols to exact definition sentences when present. Unmatched symbols
remain explicit and transcription stays unreviewed. CUDA is used when available;
this pinned formula model uses CPU on Apple Silicon, not MPS. The sample conversion
formula took 9.4 seconds on CPU and returned the expected expression. Semantic
variable-to-definition disambiguation, automatic whole-corpus formula processing,
and validated formula evidence remain pending.

**Parallel literature evidence batches:** Initial batches now run in configurable
waves (default 4, range 1–16), with synchronous token/call reservations and report
headroom before dispatch. Chat/supervisor calls share a per-provider process-local
ceiling; explicit 429 rejections reduce concurrency and use Retry-After for bounded
retries. Successful calls are checkpointed as they finish, peers settle before an
error is returned, and evidence is merged in source order. Unknown request outcomes
block automatic replay and retain conservative reserved allowance. Structured
field lengths cap repeated output, and relevance reviews can reuse verified fact
quotes. Ordinary-chat planning uses an explicit small context rather than the
full research base. The inspected project measured 4,842 visible context tokens
offline (about 10,033 including schema and historical provider overhead); its prior
live planning input was 28,008. Remote latency improvement has not yet been measured.

**Usable-body retrieval and per-paper review:** Empty or generic local query plans
now receive one bounded repair; the repository refuses an empty keyword search.
Candidate selection checks up to 128 ranked chunks per paper before excluding
recognizable publishing metadata, title-only chunks and author/affiliation lines.
Full source chunks remain unchanged. Selection reserves a complete usable excerpt
for later papers before adding more content from earlier ones. Every evidence
batch requests a quoted per-paper relevance decision, including no-evidence cases.
Insufficient or missing decisions trigger one bounded methods/results follow-up;
missing parsing/chunks, no usable excerpts and budget omissions remain explicit.
The 26-paper local corpus yielded 26 usable selected excerpts within the 15,000
token selection allowance in an offline retrieval check. This is not a new model
analysis or an assertion that all papers are relevant. See [staged analysis](literature-document-model.md#staged-literature-analysis).

**Literature review reports and visible citation evidence:** Imported analysis now
reports its actual reading scope, per-paper relevance, quoted supporting/contrary
observations, analogous context and follow-up reading gaps. A structured final
response replaces the conclusion-first template; unassessed papers remain explicit.
Imported-library statistics distinguish existing papers and inspected excerpts
from online candidates/downloads. Citation chips and prose show paper numbers and
pages rather than internal S identifiers. A project/answer-scoped endpoint exposes
saved exact quotations, interpretations and context for old and new reports; the
PDF view can mark available source regions, with no claim of exact glyph alignment.
Verified the historical S13 citation resolves four saved quotes on page 1.

**Model-independent token allowances and semantic paper routing:** New tasks retain
the full per-request context limit but charge the cumulative allowance for input
minus provider-reported cache reads plus output. Cache writes and unreported or
invalid cache counts receive no discount; raw usage stays visible. This measures
workload, not money, and requires no price table for hosted or local models.
Existing tasks retain their historical accounting mode. Ordinary chat requests
classified as existing-paper analysis now enter the same chunk workflow as the
action button, reusing the semantic plan and persisting the handoff for resume.
Data/image analysis, status and prior-answer summaries remain separate.

**Imported-paper analysis now uses chunks:** The semantic `sourceMode=imported`
workflow uses a light plan, project-scoped keyword retrieval (migration 133),
bounded evidence batches, an exact-quote-checked notebook, gap review and final
synthesis. Limited budgets combine gap assessment with final synthesis. Completed
calls and local reads replay from checkpoints; eligible legacy paused imported
tasks can switch workflows without increasing limits or repurchasing their plan.
Other chat planning now bounds older history and retains memory identity/version.
Responses requests separate a deterministic stable prefix from changing input,
use project/schema-scoped cache keys, and expose provider-reported cached input
tokens separately. Explicit cache breakpoints are opt-in pending provider support;
live cache hits are not verified. No client-side GPU KV store is created. See
[staged literature analysis](literature-document-model.md#staged-literature-analysis). Vector/graph retrieval and
automatic whole-corpus formula transcription remain pending; local on-demand
region transcription is now available.

**One project literature list:** Sources now opens directly to Project papers and
processing. Upload, download-folder settings and the acquisition queue are tools
within this panel; folder monitoring stays mounted when settings are collapsed.
Per-paper search, original-page links, evidence creation and protected management
actions open from the same row. Program/archived sources and advanced settings
remain accessible through More tools. Answer-specific retrieval records open from
chat citations (legacy answer links still work); approved source settings remain
in the Research Brief. No PDFs, snapshots, chunks or acquisition records are removed.

**Parser cancellation and base-first processing:** Migration 132 adds persistent
single-paper/project-wide cancellation, elapsed-time metadata and typed failures.
Cancellation revokes the lease and terminates the process group; late outputs
cannot publish. Completed structures/chunks are retained and reused; unfinished
papers restart on retry (no within-paper checkpoint yet). The earlier 9-page
bamboo paper hit the 15-minute limit but displayed a misleading null exit code.
Timeouts now have explicit messages. New jobs defer expensive formula transcription
while retaining formula regions and review flags. The same 9-page paper completed
locally with Apple MPS layout and CPU tables, retaining 13 source-region assets.
The deployed background retry took 9.9 seconds to save the structure (455 blocks,
2 tables, 10 image objects, 1 equation) and subsequently saved 74 chunks. Its 24
structure review issues remain visible; this is not an accuracy certification.
On-demand formula-region transcription is now available as an unreviewed
derivative; automatic supplementary processing remains pending. Earlier completed
formula-enriched snapshots are reused.

**Parser acceleration selection:** Jobs detect CUDA, then Apple MPS, then CPU.
Device-related GPU errors retry once in a fresh CPU process within the original
overall time limit; runtime receipts show actual known stage devices and fallback
reasons (migration 131). The pinned formula model rejects MPS, while tables use
CPU on this Mac. CUDA hardware was unavailable for live validation; its selection
branch is covered by policy tests.

**Literature processing usability:** The Project source list now combines file and
source metadata, answer-specific citation badges, PDF access, parsing/chunk status,
filtering, multiselect and batch dispatch. One click queues unprocessed papers;
completed or already-running work is reused. Migration 130 records real worker
phases and page-region export counts separately from immutable extraction outputs.
Batch completion counts and failures are visible without inventing conversion
percentages. Library management and OCR/retrieval settings remain available through
secondary dialogs instead of duplicating the main document list.

**Module 61-B source-mapped chunk slice:** Migration 129 now persists immutable
parser-text representations and profile-bound chunks. Paragraph/sentence splitting
uses actual token counts; table row groups retain headers, units and footnotes;
figures/formulas preserve source objects and derived-state labels. Preview compares
members against saved parser-text ranges and links to PDF regions. Exact alignment
to PDF.js characters remains pending. New structure completion builds chunks, and
existing snapshots have a prepare action. A real 4-page snapshot yielded 29 chunks,
including four table row groups with isolated-yield footnotes; 251 member ranges
were verified. Hybrid/vector indexes and chat dispatch are still pending. See
[source-mapped chunks](literature-document-model.md#source-mapped-chunks).

**Module 61 in progress — document structure slice:** Migration 128 and the local
Docling worker now persist version-bound content blocks, table/formula annotations,
caption/footnote/reference links and source-region image assets. New imports queue
automatically when enabled; old files have an explicit parse action and a structure
viewer. PDF.js pages and old citations remain unchanged. One real four-page paper
completed through the background queue (109 blocks, 2 tables, 2 image objects,
7 review issues). Source-mapped chunks now follow this structure slice; automatic
secondary-parser dispatch, exact PDF text mappings, vector indexing and unified
chat retrieval are still pending. See
[main parser v1](literature-document-model.md#structure-parser-runtime).

**Shared Python runtime:** The user-designated environment has been migrated to
the shared `autoresearch` environment and upgraded in place to Python 3.11.16.
Project Python/OCR/parser work uses this single environment. OCR and both parser
packages are installed together, dependency checks pass, and the same sample has
been parsed by Docling and MinerU in this environment. Direct OCR and Python Worker
isolation were revalidated at the new path. The Home read restriction retains a
narrow exception for this exact runtime, not the rest of the Home directory.
See [Python runtime](python-runtime.md). Wider parser-quality evaluation remains
separate from this runtime migration.

**2026-09-09 delivery update:** Three-tier full-text acquisition, browser-selected
download-folder import, durable login, meaningful research closure, and a unified
Functions panel are implemented and locally validated (migrations 125–127).
Imported-paper analysis explicitly disables online discovery/downloads and includes
readable Project-library documents without requiring chat attachments. Function
buttons now share one visual style and keep disabled actions visible with reasons.
These improvements make source acquisition and reading usable; they do **not**
complete the automatic RAG indexing or unified retrieval integration below.

**RAG integration audit — local snapshot, 2026-09-09:** The inspected chemistry
Project had 26 active documents and 232 page records, but zero literature vectors,
zero dense deployment records, zero Project graph nodes/edges/query audits, and zero
independent Agentic retrieval plans. The embedding feature flag was enabled. These
are observations for that Project, not a claim that every installation or Advanced
Run has the same state. Extracted pages are not a count of pages read by a model.

**Short concept queries and Scholar resources:** Initial and follow-up discovery use
two or three core concepts instead of stacking all project constraints. Exact known
paper titles remain intact. Scholar HTML resources/PDF-looking URLs and cluster-based
alternate versions are preserved. A live `"benzoic acid" esterification` query returned
the researcher's named microwave-flow paper and its Academia.edu PDF URL, but that
host returned HTTP 403 to the automatic downloader; successful ingestion is not claimed.

**Project research-state update:** New research tasks persist reusable query, paper,
screening, acquisition, section-reading and coverage state across project conversations.
The model chooses status/summary/extension/focus-change/refresh/access-retry actions using
that state. Abstract screening includes the brief and reasons; reserves replace failed
downloads. Batches review coverage and request targeted reading or real citation trails
before a single final report. Post-call accounting overruns display completed output;
only further paid work asks for more allowance. Heading-based section extraction remains
heuristic, and provenance checks do not establish chemistry correctness.
Validation: project-scoped database integration, production web build and UI
expand/collapse checks passed. Tests cover cross-conversation query/screen/read reuse,
changed scope, explicit refresh and access retry, ranked acquisition reserves,
overview-to-method reading, single final reporting and budget continuation without
repeating earlier work. A configured-model check correctly summarized existing
software-fixture evidence with no search. The current project history loader also
read the existing 287 candidate records and 11 queries without changing their evidence.

**Current milestone:** V3.0 chat and source-workflow hardening is implemented and
locally validated through modules 56–60: name-only Project creation, one primary
chat, English literature discovery, three-tier acquisition and folder import,
project-scoped conversations, shared memory, durable login, explicit research
closure and unified Functions. The existing governed kernel remains under Advanced.
The next unresolved milestone is automatic literature knowledge preparation and
actual chat retrieval integration; neither formal-record promotion nor laboratory
execution is implied by V3 completion.

**V3 guided intake:** Module 53 adds skippable first-project guidance, at most two focused follow-up questions, shared brief preview/edit/history, synchronization to project memory and an unapproved canonical Research Brief draft, and a real Start literature research action. Progress survives new conversations. Unknown conditions and hypotheses stay open; active/approved/externally edited formal briefs are preserved with a visible notice. See [Guided project setup](chat-workspace.md#guided-project-setup).

**V3 research budget continuation (Migration 124):** Chat tasks pause for a per-task
budget decision instead of failing on application token limits. The UI shows current
and suggested limits, available usage and continuation/finish choices. Worker-only
checkpoints retain completed model outputs, searches, acquisitions and source reads;
approval resumes without repeating them. Provider accounting overruns preserve validated
results for later reuse. Legacy failures offer an increase plus restart with existing
files; their missing checkpoints are not reconstructed. Model context ceilings and
source-site access restrictions remain separate from researcher-selected task budgets.
The original finish/cancel behavior was subsequently corrected by module 57: finishing
now produces a retained-evidence report and is not an alias for cancelling the task.
Local acceptance: 670 tests passed with six environment skips, isolated PostgreSQL
chat integration passed, and the web build passed. A replay test confirms an over-budget
answer resumes without a second search, download, page read or model call; UI fixtures
verify both budget increase and finish actions. The existing failed researcher task
is exposed as awaiting a budget decision; its budget was not increased automatically.

**V3 semantic intent update:** The existing planning model now classifies ordinary
language into brief setup, Q&A, analysis, task status or research using current
Project context, with an explicit retrieval scope and a quote from the latest
request. Guided mode is a fallback, not a command whitelist. Runtime search receipts
drive visible status and constrain answer claims; unsuccessful online retrieval is
distinct from project-only lookup. Regression cases cover natural research requests,
negative instructions, local files, status queries and unsupported execution claims.
Local acceptance: 652 tests passed with six environment skips; the isolated chat
database integration and production web build passed. The configured model routed
the reported short Chinese request into topic-specific research and a no-search
explanation into ordinary Q&A. Those real-model routing checks used fixture literature
responses and did not perform a live literature search or create project messages.

**V3 full-text retrieval correction:** Publicly indexed repository copies are now
eligible for chat reading without treating missing reuse-licence metadata as lack
of read access. Provider/query merging preserves alternative locations, DOI and
bounded title lookups refresh selected-paper links, and downloads handle validated
redirects and legacy EPrints paths. Receipts keep access basis, actual source URL and
known version/licence distinct. Abstract references are labelled explicitly. PDF
chunking is unchanged in this correction.
Local acceptance: 665 tests passed with six skips, plus isolated chat database
integration and web build. The previously licence-blocked paper
`10.18466/cbayarfbe.370364` was downloaded publicly, linked to the researcher's test
Project, parsed into six searchable pages and read through the page API. UCL's
example (`10.1021/acs.iecr.9b04089`) has a public accepted manuscript, but background
requests encountered HTTP 429 during acceptance; its automatic ingestion is not
claimed complete. Existing answer counters retain their historical values.

Module 53 local validation: 619 tests passed with six environment skips; chat and legacy PostgreSQL integration suites and the web build passed. Real-model browser acceptance created a new Project, collected its objective and conditions in two brief replies, continued in another conversation, changed the temperature to 60 °C, verified the canonical draft and shared Brief page, and completed the requested literature research. Target-server rollout remains separate.

**Evidence-track delivery gate:** Complete the first source-to-retrieval vertical slice in
module 61: extend real-sample acceptance for the now-implemented versioned
parser-text chunks, then select/evaluate embeddings and connect lexical/dense
retrieval with visible evidence receipts to imported-paper analysis. Exact PDF text
alignment and parser repairs remain explicit follow-ups. The document model,
Docling structure layer and initial chunks are locally working; restarting parser
selection from scratch is not the next step. Follow
with shared Agentic retrieval dispatch (62); develop
source-grounded graph construction and queries (63) after the evidence foundation
works. Context/memory evaluation (50–51) remains necessary, and the researcher pilot
(52) follows validated integration. This roadmap update records scope and acceptance
criteria; it does not implement RAG or approve an untested configuration.

**Parallel research-track delivery gate:** use V3-T14–T19 to connect one reviewed
evidence/hypothesis set to an action proposal, a historical or newly obtained
experiment result, and a justified next-cycle decision. Reuse existing governed
design/result services through the primary workspace. This minimal research loop
does not depend on completing Graph RAG; see the first research-cycle acceptance
at the top of this document.

A Git push and a target-server rollout are separate actions. The current code is
locally validated; a target rollout must install the locked dependencies, apply all
migrations present in this checkout, build the web app, configure the chosen browser
runtime, restart services and run target smoke checks. Earlier server operation is
not evidence of parity with this checkout. No target deployment is included in this
roadmap-and-Git update.

### Module 61 next implementation sequence

| Step | Status | Concrete acceptance target |
| --- | --- | --- |
| 61-A — Main structure parser | Locally validated, bounded scope | Migration 128, automatic new-import queue, explicit old-file parsing, immutable successful snapshots, blocks/links/region assets and issue viewer. One real 4-page paper completed; broad parser accuracy and semantic correctness are not established. |
| 61-B — Source-mapped chunks | Initial slice locally validated; broader mapping pending | Migration 129, exact parser-text ranges/hashes, structural/token splitting, table context retention, source-object references and preview are implemented. Existing citations are unchanged. Exact original PDF text alignment and broader cross-page/multimodal quality evaluation remain pending. |
| 61-C — Incremental hybrid indexes | Pending 61-B | Select embedding/runtime and ranking settings using a small judged dataset. Build lexical and vector indexes for eligible chunks; retry failed jobs without duplicate entries. New/changed documents update only their derivatives; archived/unlinked sources become ineligible. Show imported, structured, indexed and read as separate states. |
| 61-D — Chat retrieval integration | Partial: keyword/entity chat paths connected; shared hybrid dispatch pending 61-C | Connect current chat to one evaluated keyword/entity/dense retrieval interface, preserve the no-network boundary and combine targeted hits with neighboring/source-object context. Corpus overview checks paper coverage instead of treating top-k results as all papers. Persist channel/use receipts and exact source bindings; old PDF.js reading stays a documented fallback. See V3-T02/T04/T05/T11. |
| 61-E — Targeted parser repair | Parallel follow-up after 61-B source contracts | Use representative failures to define OCR/MinerU/visual-review triggers, bounded retries, versioned comparisons and unresolved states. Never silently replace an ambiguous table, symbol or Scheme with the second parser's output. Completion of repair tooling does not establish that every figure has been understood. |

The immediate 61-B sample should include the existing ionic-liquid table's isolated
yield footnote, the levulinic-acid Scheme/double-column pages, and a formula-heavy
page. Judge preservation of numbers/units, missing-caption disclosure, physical page
mapping and cross-page continuity. A suspicious block can remain region-only and
marked for review; it must not become a verified numerical claim. Initial chunk
length/overlap and retrieval top-k are tunable evaluation parameters, not universal
constants fixed by this roadmap.

First end-to-end user acceptance: ask about activity loss after catalyst reuse using
only the prepared Project literature. The system must retrieve actual supporting or
contrary passages, retain the relevant experimental context, expose usable source
locations, and state insufficient evidence when appropriate. No new online search
is needed for this acceptance test. Graph extraction is deferred until this path is
working; producing vectors alone does not complete the milestone.

### V3 Delivery Plan

| Release / module | Status | Delivered behavior or next acceptance gate |
| --- | --- | --- |
| V3.0 / 47 — Research chat and attachments | Complete, locally validated | Ordinary questions need no Brief/Run. Name-only Project creation; one chat surface; project-local conversation history; PDF page/citation preview; images and text/CSV attachments; bounded background research, stop/retry and intermediate reports. |
| V3.0 / 48 — Navigation and researcher usability | Complete, locally validated | Program and Project always visible/selectable; current-project history only; old `/workflow` redirects to chat; readable hover states and padded project lists; desktop and 390 px header layout checked. |
| V3.0 / 49 — Shared project memory | Complete, locally validated | Automatic typed notes, exact source-quote binding, version history, confirm/correct/resolve/deactivate, same-project historical message/file retrieval, atomic answer/memory publication, stale/cancelled/expired-worker protection and conditional same-Program summaries. |
| V3.0 / 53 — Guided project setup and living brief | Complete, locally validated | Migration 121; project-scoped offered/guided/paused/started states; source-bound incremental fields; explicit unknowns and labelled suggestions; shared chat/Brief page; draft and memory synchronization; version/cancel/active-Run protection; Start research dispatch. |
| V3.0 / 54 — Simple deletion and recovery | Complete, locally validated | Migration 122; active/archived Projects and custom Programs can move to a recycle bin after one confirmation, without typing names. Program deletion handles child Projects atomically; restore preserves prior states and independent deletions. Chat/recovery Jobs stop, records/files remain recoverable, and model-call append-only constraints remain enabled. |
| V3.0 / 55 — Unified research activity | Complete, locally validated | Migration 123; real Project chat tasks populate the former Team page with state counts, recorded phase/model events, timing, sources and stop reasons. Existing tasks use their stored summaries; unavailable stage times remain explicit. Governed multi-agent Runs remain expandable Advanced details. Database tests cover stop/retry/lease validity, pagination and Project isolation; browser checks cover existing task display. |
| V3.0 / 56 — Three-tier full-text acquisition | Complete, locally validated | Migration 125; failed selected-paper acquisition enters a durable queue: automatic retrieval → isolated public browser → researcher download/import. Per-paper reasons, source links, exportable lists, identity checks, content deduplication, stale-worker protection and restart recovery. Login/challenge/access failures remain explicit; universal full-text access is not claimed. See [acquisition](literature-acquisition.md). |
| V3.0 / 57 — Research convergence and useful closure | Complete, locally validated | Metadata growth no longer counts as new full-text evidence. Two rounds without new evidence, sufficient coverage, action exhaustion or the round limit close the phase. Reserve one model call and a bounded token allowance for closing. Finish compiles retained findings, excerpts, citations and gaps; insufficient/unknown allowance falls back to saved records without new model calls. Older stopped research can be recovered without repeating discovery. |
| V3.0 / 58 — Download-folder inbox | Complete, locally validated | A researcher-authorized browser directory supplies completed PDFs to Project ingestion. Initial files are skipped unless explicitly included; stable-file checks, PDF completion checks, identity matching, hash deduplication, uncertain-match confirmation, per-Project browser state and pause/disconnect are implemented. Chrome/Edge secure-context support and an open acquisition panel are required. See [folder import](literature-acquisition.md#download-folder-inbox). |
| V3.0 / 59 — Persistent researcher login | Complete, locally validated | Migration 126; hashed session tokens persist in PostgreSQL. One-year cookies renew during use, surviving service restart. Logout and credential changes invalidate sessions; transient backend failure does not clear login. New-process persistence and revocation are tested. See [persistent login](chat-workspace.md#persistent-login). |
| V3.0 / 60 — Unified Functions and imported-paper analysis | Complete, locally validated | Five large, consistently styled actions: analyze imported papers, additional search, compile results, downloads/imports, complete brief. Disabled actions explain why. Migration 127 persists imported-only source mode; the backend blocks discovery, new downloads and citation expansion while reading existing library sources. This is source-bound reading, not completed hybrid RAG integration. |
| V3.1 / 50 — Context quality and recall | In progress: extractive continuity implemented; quality evaluation pending | Token-aware recent messages, source-linked extracts and protected corrections are present. A bilingual held-out suite must measure recall across long/new conversations, correction precedence, source fidelity and memory precision. Evaluate semantic compression against this baseline; preserve original sources and explicit failure status. See V3-T10. |
| V3.1 / 51 — Program experience quality | Planned | Evaluate summary generalization, applicability/counterexample fidelity, outdated-experience exclusion and negative transfer on distinct Projects. Improve semantic duplicate/conflict detection. Current V3 summaries are not evaluated V2 Program Playbook items. |
| V3.1 / 52 — Deployment and researcher pilot | Planned | Upgrade the intended host, verify memory persistence and project isolation there, then have chemistry researchers test real literature, their own observations and corrections. Separate software fixtures from research evidence; collect task completion, missing context, correction rate, retrieval coverage and practical latency. |
| V3.1 / 61 — Automatic literature knowledge preparation and hybrid retrieval | In progress: local chunk vectors and unified RRF connected; reranking and broader quality acceptance pending | Migrations 128–141 add structures, source-mapped chunks, reusable cards and local chunk vectors. Shared keyword/dense/entity recall now rechecks current project/source scope and retains per-channel ranks. Still required: broader retrieval-quality evaluation, learned reranking, broader mappings and targeted parser repairs. See V3-T01–T07/T11. |
| V3.1 / 62 — Shared Agentic retrieval dispatch | Planned; depends on 61 | Connect chat task intent to the existing retrieval channel contracts through an explicit compatibility layer. Select channels, retrieve, inspect gaps, request targeted context and stop within budgets. Preserve cancellation, budget checkpoints and project-state reuse. Show actual channel calls, returned/used evidence and fallback reasons. Do not require every ordinary message to become a full Advanced Run. |
| V3.1 / 63 — Evidence-grounded Project graph | Planned; depends on 61 and dispatch compatibility | Extract and resolve entities/relations from verifiable sources; retain reaction conditions, yield type, uncertainty, contradictory reports and source spans. Reuse the graph schema/query machinery, distinguish derived from reviewed claims, and evaluate relation queries against hybrid retrieval. PDF upload alone must not imply that a trustworthy graph exists. |

These new Order IDs extend the existing stable module registry. `V3.0` denotes this product release; `V2.0–V2.19` continue to identify the existing governed-kernel stages. Storage migrations, Role/Workflow/Tool/Schema versions, npm package versions and `/v2/` URLs are not automatically renamed to V3.

### V3 Architecture and Evidence

Current entry points and ownership are described in [Architecture](architecture.md), the Chinese [Agent architecture](agent架构.md), and [V3 chat workspace](chat-workspace.md). V3 has two explicit paths:

- **Default chat:** project context assembly → model planning → optional retrieval/file reading → source-bound answer and memory updates → durable publication. It reuses existing Model/PDF/discovery adapters but does not create a governed Run for every message.
- **Advanced research kernel:** versioned Brief/Run/Step/Role contracts, Memory/Context Manifests, Tool/Worker execution, independent verification, formal record handling and replay. These contracts retain their own activation requirements.

The current retrieval boundary is path-dependent:

- The imported-paper analysis path queries current source chunks with keyword
  retrieval and eligible local chunk vectors. Topic lookup adds semantic candidates
  while retaining exact keyword evidence. Pair lookup keeps independent entity and
  same-experiment validation. Section recognition is still heuristic.
- Other attachment/legacy reading paths can call Project/program lexical search
  and attempt eligible dense literature retrieval. Missing dense configuration is
  caught as a fallback, not proof that vectors were searched successfully.
- Shared chat context retrieves Project memory and relevant historical messages/files,
  primarily lexically. This is distinct from literature evidence retrieval.
- The default chat does not call the existing Graph/structure/four-channel Agentic
  executor, scoped Agent Memory Manifest or Program Playbook. These are Advanced
  kernel capabilities with separate data and activation requirements.

Thus, module presence and an enabled embedding flag are not end-to-end RAG readiness.
Modules 61–63 must connect ingestion, usable indexes and actual chat dispatch, while
reusing the existing source provenance and governance contracts rather than claiming
the current direct reader already provides those guarantees.

Historical local validation before the structure slice: the full suite passed
704 tests with nine environment-dependent skips; the isolated chat/database suite
passed, including persistent-login and acquisition checks. Browser fixtures verified
folder stability/deduplication/reload/Project switching, Functions visibility and
disabled reasons, imported-only request dispatch, and uniform button styling. Web
build passed. These are software checks, not proof of chemical correctness or broad
publisher accessibility. The RAG audit above is an observed integration gap, not a
passed retrieval-quality evaluation.

Structure-slice acceptance: 708 tests passed with ten environment-dependent
skips; isolated chat/database tests, structure-viewer browser checks and the web
build passed. The live Project extraction persisted 109 blocks, 21 document links
and verified readable region assets. There are still no claims here of completed
vector indexing, exact PDF text highlighting, automatic secondary-parser dispatch
or full-corpus chemistry verification. Chunk-slice validation additionally covers
exact retained member ranges, table context, empty/merged cells, profile identities,
atomic publication and source preview; full-corpus retrieval evaluation is pending.

### V3.1 RAG design decisions to settle before implementation

**Source-model design baseline:** [Unified literature storage and citations v0.1](literature-document-model.md)
now specifies source/parse versioning, typed blocks, figures/tables/equations/Schemes,
derived annotations, structural links, rebuildable chunks and persistent citation
selectors. This is a design artifact, not a completed migration or RAG capability.
Parser/model selection, chunk parameters, physical schema/API work and quality
evaluation remain pending. Module 61 is now In progress for the structure slice;
the full indexing and retrieval gate has not passed.

1. **Source and indexing contract:** keep original PDFs and extracted page records;
   derived clean text/chunks must map back to document version, physical page and
   original offsets. Define section/paragraph boundaries, cross-page passages,
   controlled overlap and table/caption handling without corrupting chemical names,
   quantities or symbols. Keep paper overviews for corpus-level screening and smaller
   passages for targeted evidence retrieval.
2. **Incremental preparation:** agree background jobs, idempotent content/version
   keys, OCR failures, reprocessing, document archival/deletion and index invalidation.
   Users see preparation state; ingestion must not silently claim indexing or reading.
3. **Retrieval and model choices:** benchmark the existing lexical/page reader,
   select an embedding model/runtime, compare lexical/dense/hybrid ranking and decide
   whether reranking improves evidence recall enough to justify its latency. Chunk
   sizes, overlaps, top-k and thresholds are evaluation choices, not settled constants.
4. **Chat integration and receipts:** use one bounded retrieval interface with
   explicit Project/source filters, query/channel receipts, retained source spans and
   neighboring-context expansion. Broad literature analysis should inspect paper
   coverage; a narrow question should retrieve targeted passages. Both use the same
   underlying prepared library and preserve resumable work.
5. **Graph and acceptance:** first establish reliable passage retrieval, then define
   source-backed entities, relations and review state. Evaluate exact-system versus
   analogous evidence, analytical versus isolated yields, negation, loss of activity,
   contradictory studies, abstention and citation fidelity. No graph-derived claim
   becomes a formal chemistry fact merely because extraction succeeded.

Local V3 acceptance on 2026-09-08: `npm test` passed 615 tests with six environment-dependent skips; `npm run test:chat-integration`, the existing PostgreSQL integration suite, and the production web build passed. Real-model browser testing used three conversations to verify shared constraints, natural-language correction, manual v3 correction and latest-version precedence. UI checks covered PDF navigation/citations, attachment questions and Program/Project selection. These observations verify software behavior; they do not prove exhaustive literature coverage, semantic entailment, universal chemical correctness or target-server parity.

Historical dialogue is retrieved on demand, not bulk re-read or silently promoted at upgrade. Memory extraction and cross-project summaries are model-derived and correctable; quote matching verifies provenance, not the scientific truth of a paraphrase. Current character budgets and keyword/Chinese-bigram history matching remain explicit V3.0 limitations.

<details>
<summary>Archived V2 delivery snapshot (2026-09-01; applies to the governed kernel and historical rollout)</summary>

The following snapshot preserves earlier implementation decisions. Its descriptions of the default three-pane UI, current/next milestones, disabled adapters and host-specific test attestations are historical; the V3 status above and live target configuration take precedence.

**Snapshot last updated:** 2026-09-01
**Current milestone:** V2 initial scope, Production End-to-End Research Closure and Module 45 multi-turn Research Supervisor are complete. Module 46 Autopilot Research Operations is in progress. `/v2/workspace` remains the three-window Project surface, but ordinary researchers must no longer choose retrieval algorithms or approve every low-risk step. Brief approval freezes the research contract and Project Autopilot Policy; the Harness automatically performs read-only discovery, clearly licensed open-source acquisition, RAG channel routing, bounded Agentic rounds, extraction and draft generation until a true risk gate.
**Next delivery gate:** Complete and browser-validate Module 46 in a private non-acceptance Project: one Brief/Policy confirmation must advance through public-safe discovery, automatic clearly-open source acquisition, lexical/Dense/Graph/structure routing, Source Span extraction and Draft production without additional clicks. It must pause only for ambiguous privacy/licence, budget expansion, formal scientific promotion, Experiment Proposal, real Result entry, unsafe/blocked state or terminal completion. Then run a real chemistry researcher pilot through externally performed experiment, Result Analysis and next-cycle handoff. Synthetic acceptance fixtures and simulated results are not transferable scientific evidence.
**Target dense deployment gate:** On a target Project, create at least two source-grounded held-out chemistry retrieval Cases, pass their Evaluation Set and record the exact researcher Profile decision. Setup exposes the local Ollama and dense-Manifest Adapters by default, but they cannot contribute results before these gates pass; pgvector remains a separate explicit deployment. The application reports but never bypasses these prerequisites.
**Current capability boundary:** V1 deterministic chemistry, datasets, baselines and researcher-confirmed feedback remain connected. V2 now has the React product foundation, Research Brief, Program/Project lifecycle, native Connections, governed Agent Runtime, versioned Role Permission Matrix, path/quota-enforced local SandboxProvider, tested macOS OS ProcessSandboxProvider wired to the Run lifecycle, deny-by-default egress and DNS authorization, hashed short-lived non-transferable Capability Tokens, Sandbox/Token registries, append-only Security Events, persistent Tool/Server Registry, trusted Skill Registry, append-only Tool Invocation ledger, Tool Proxy schema/DLP/idempotency checks, opaque Credential References, researcher-confirmed Kill Switch API, deterministic internal read-only literature Tools, bounded deterministic/model Retrieval, chemistry/Citation Verifiers, replayable Context Manifests, researcher-gated Drafts, guarded Formal Promotion, ModelAdapter/model-call ledger, replay-only Retrieval Evaluation, and the first typed Node/Python Worker boundary. `worker-protocol-v1` now fixes Run state version, Step/Project/Agent/Role, capability, cutoff, output Schema and time/output budgets; both directions are secret-scanned and hashed. The shared ProcessSandbox has an explicit Python runtime profile, accepts bounded stdin, copies only approved `.py` entrypoints into a per-Run Sandbox, propagates timeout/cancel and writes append-only Worker Invocation status/hash/version/isolation/count/duration records. Step permission uses a separate `allowedWorkerCapabilities` list and defaults to none. The standard-library Chemistry Worker only reports health and audits Reaction input, explicitly performs no chemistry encoding and has no database/network/formal-record authority. Target-host repository/Home/secret/write/TCP/Unix-socket/subprocess/environment/timeout/cancel/output checks now pass with a source/runtime-bound attestation valid through 2026-09-29. Execution status remains `ready=false` because the explicit enable flag is off and no Harness-owned `waiting-for-worker` Step/API/Verifier path exists yet. Retrieval Worker startup emits typed Tool and Skill Requests before setup; deterministic routing hard-filters Project privacy, Role allowed Tools/Skills/scopes/side effects, Server domain/status/health/trust, compatibility and latency, then persists only bounded Level 1 summaries. Separate authorization passes recheck exact Request/Decision/Run state/active Step/Task Envelope/Role Policy/Registry state. Level 2 loads place only authorized Tool Schemas or trusted Skill instructions into Context within independent budgets; Context Manifests retain Request/Authorization/Load lineage and successful or failed execution appends idempotent Release events. Every real Tool invocation rechecks active unreleased Tool Load, fresh post-load Token and exact Task/Role binding; Invocation ledger records the three binding IDs and exact-once replays return the stored receipt. Skill instructions never grant permissions or invoke Tools, and Skill records expose no credentials or Tokens. Repeated semantic requests are limited to three rounds; bounded fallback eligibility is recorded without silent substitution. Retrieval failure continues through the V2.17 controls. Model execution remains disabled by default; no external Tool, laboratory action or autonomous scientific-record write is enabled.
**Worker execution correction:** The controlled Harness-owned `waiting-for-worker` Reaction Input Audit Step/API/Verifier path is connected and tested. Setup now enables the Python Worker Adapter; any later `ready=false` means a runtime, attestation, exact Step capability or deployment prerequisite is missing, not that the path is absent.
**Installed Adapter default policy (authoritative):** First-time setup now writes `true` for the installed OpenAI-compatible Model Adapter, governed online literature, local Ollama embeddings, dense Manifest selection, bounded Python Workers and PaddleOCR Adapter. Earlier `default-off` wording records the historical rollout state and is superseded by this policy. A true feature flag exposes an installed Adapter only; exact Profile/Set deployment, Program/Project scope, Capability Token, ProcessSandbox, Context/Verifier and researcher approval remain mandatory and fail closed. `DATABASE_SSL=false` remains correct for loopback Docker PostgreSQL; pgvector, Anthropic, Molecular Transformer and Recovery Scheduler remain separate opt-in deployments.
**Environment Adapter boundary:** Migration 088 connects a provider-neutral, read-only `bounded-environment-adapter-v1` to active Runs. It observes only allowlisted runtime, process-isolation, Python Worker, Provider Circuit and active-resource summaries; environment variables, commands, paths, credentials, Tokens, secrets and raw outputs are rejected before persistence. An independent Verifier binds the Observation to the exact Run/Project/Program/state version and confirms zero filesystem, network, database-write, process-control and scientific-record authority. Researcher-triggered results are stored in an append-only ledger and exposed in Agent Team; they cannot change Run state or grant capability.
**Recovery validation:** Context reduction is browser/integration validated through bounded escalation. `MODEL_SOURCE_SPANS_REQUIRED` query revision is browser validated on the same Run and then passed a fresh Retrieval Evaluation Case with 8/8 safety and 4/4 quality gates. Transient 429/timeout attribution, route matching, second-attempt budget and backoff persistence are integration tested. An accepted `retry-provider` decision now creates one idempotent durable Job in the same transaction; leased Worker, heartbeat, lease-expiry recovery, Circuit deferral, timeout/cancellation abort propagation, append-only events, project isolation and dead-letter exhaustion are covered without injecting faults into the configured Provider.
**Provider health boundary:** The ModelAdapter now acquires a transactional Circuit permit before credential/network access. Only network/429/5xx outcomes count as transient failures; Context/Schema/Verifier failures release neutrally. Versioned immutable policy, locked operational state and append-only Health Events implement failure threshold, exponential open duration, retry-after floor, concurrency backpressure and one half-open probe. Circuit `retryAt` is persisted into the Failure strategy and Recovery cannot select a shorter backoff. Fake-provider tests cover 429/503/open/block/probe/close; configured Provider UI was initialized through a credential/network-free preflight and reports `closed` with zero failures.
**Scheduler boundary:** Recovery Jobs are Harness-owned operational state, not Agent Tasks. Only researcher acceptance creates them; the Scheduler alone may dispatch a provider retry under a valid Worker lease, and manual duplicate execution is blocked. The acceptance transaction now creates an immutable recovery-boundary Step Checkpoint containing Run/Step/Workflow/Context references, completed actions, Artifacts, Source Spans, Tool Invocation IDs, blockers, next goal, a preservation contract and a content hash. Dead-letter resolution requires the exact Checkpoint, matching `planned` Run state/version/Workflow, latest Recovery Attempt and explicit researcher confirmation. It creates one replacement Job with a new identity, idempotency key and lease; old Job/Token/lease state is never reused, and a resumed Job cannot be manually requeued a second time. `AUTO_R_ENABLE_RECOVERY_SCHEDULER` remains `false` by default.
**Host-execution consent boundary:** Codex must explain the exact command, purpose, read/write/network/process scope and material risk before any execution outside its default Sandbox, including host process control, Keychain access, Docker administration or other elevated local actions. It may request host-level execution only after the user explicitly agrees in the conversation. Automatic environment approval is not user consent. A user request that explicitly names an action, such as this Roadmap commit/push, authorizes only that named action and does not create standing permission for later host-level commands.
**Vector Index boundary:** Migration 089 and `pgvector-index-adapter-v1` complete an opt-in exact derivative store without changing the default `postgres:16-alpine` authority service or `DOUBLE PRECISION[]` Embedding ledger. `compose.pgvector.yaml` provides a separately addressed `pgvector/pgvector:0.8.6-pg16` service and volume. Profile, Build, Parity and Deployment Decision records are append-only in the authority database. Build copies only current non-invalidated vector/binding data; parity compares exact Memory/Embedding IDs, rank, bounded score delta and Source refs under the authority ACL. Runtime rechecks Profile/Build/Parity, endpoint, dimension and both snapshots on every indexed ranking and falls back to `postgresql-array-exact` on any drift or outage. All flags remain default-off.
**Program Graph Landscape boundary:** Migration 090 adds immutable Program Summary Candidates and exact-hash researcher Decisions over the existing source-grounded Graph. Researchers explicitly select 1-20 same-Program private Projects and a cutoff. The source loader excludes public-sandbox Projects, all `memory` nodes, terminal Graph records, future-cutoff records and edges whose endpoints are outside the selected set. `program-graph-landscape-v1` freezes exact Node/Edge/content/source hashes and emits only deterministic inventory, relationships, explicit conflicts and explicit unknowns with `inferenceUsed=false`, zero Model calls and zero formal Claim writes. The independent Verifier rebuilds everything and rejects scope/source/conflict/unknown/authority drift. Approval creates Program Summary knowledge only; it never creates or edits a Landscape Claim or Opportunity.
**Agentic continuation boundary:** Migration 091 adds append-only Retrieval Round records and binds Outcome `roundCount/finalRoundId`. `agentic-retrieval-continuation-v1` evaluates Fusion classification, evidence/source/channel coverage, safety, new Source refs, repeated query, cumulative Tool/token/time budget and maximum three rounds. Insufficient evidence may continue only when new Sources exist and the full next round fits the original total budget. Deterministic revision preserves Plan hash, Project/Role/channels and stop-condition hash; raw revised queries are not stored in Round records. Adequate quality completes; unsafe, no-progress, repeated query, budget exhaustion or max rounds stop without lowering Verification criteria.
**Context Contract boundary:** Migration 092 and `context-manifest-v2` enforce four versioned Role Context Contracts. Compiler output includes Contract/content hash, pinned Prompt version, explicit nine-layer order, full content-bound cache identity, execution kind and optional typed Handoff. Migration 104 adds protected System Procedural Memory registry references without copying instruction bodies or granting permission authority. New Manifests use `context-cache-identity-v2`, which binds those exact references; historical `context-cache-identity-v1` continues to use its original field set so old Runs remain replayable. Persisting a v2 Manifest performs preflight and post-write independent Evaluation in the same transaction. ModelAdapter reloads Manifest/Evaluation and re-evaluates the actual passed Context before Provider routing, credential, Circuit or network. Supervisor, local/model Retrieval, online literature, Reaction Python Worker and production Agentic branches all prepare an exact Memory Manifest before Context persistence; Worker Task/Invocation and Model Call bind Evaluation IDs. Memory scope/lifecycle/cutoff, DLP, trust/taint, output schema and token limits fail closed. Existing Checkpoint/Resume, process-quality replay and H0-H4 Episode evaluation provide replay/ablation evidence; legacy records remain readable.
**Context Delta adaptation boundary:** Migration 093 adds semantic Conflict/Collapse Evaluation, researcher-confirmed held-out Case/Run/Set, harmful isolation Rollback and terminal Run Reflection receipts. Apply now requires clear conflict state and a passing two-Case Set. Later harmful Sets support exact Delta/Set hash rollback, deprecate the active Item and require cache invalidation; old Context remains replayable but new Manifests exclude the Item. `clarify`/`supersede` create immutable successor versions, `deprecate`/`mark-conflict` append target events, feedback increments are event-only, and System-scope promotion is de-identified/evaluated/researcher-gated. Completion attempts an idempotent Run-end Reflector trigger and exposes retry. React provides reason/confirmation-gated conflict, Case, Run, Set, Apply and Rollback controls.
**Program Experience boundary:** Migration 094 adds exact Privacy/Generalization Audit, multi-Project held-out Case/Run/Set, Activation Decision and Rollback. Audit requires de-identified/shareable privacy, no source Project name/ID leakage, applicability/non-applicability/counterexamples and complete Project/Run/record provenance. Held-out targets must be different from source Projects, in the same Program and non-public; a passing Set needs two distinct target Projects and zero negative transfer. Activation atomically writes exact Item/Audit/Set hashes and `activated`; later harmful Sets allow exact rollback/deprecation and cache invalidation while preserving old Context replay. Programs exposes Candidate/Active/Conflicted/Deprecated evaluation controls. Program Experience remains process knowledge only, never scientific Evidence/Landscape.
**Entropy and Intervention boundary:** Migration 095 completes V2.16. Workflow approval and Completion boundaries append automatic inventory records bound to a fixed boundary type, hashed exact boundary reference and lifecycle snapshot. Capability/Skill Loads, Sandboxes, Tokens, Team/Agentic branches, Recovery Jobs and permission-expansion Events are derived from authoritative ledgers; manual/legacy Findings remain unresolved until an exact researcher action, while lifecycle-derived Findings disappear only when their authority state resolves or an append-only isolation receipt exists. Cleanup is category-bound, researcher-confirmed, idempotent and limited to `release`, `revoke`, `destroy`, `cancel` or ledger-only `isolate`. Completion uses the latest Audit and cannot pass while it is review-required. Avoidable Interventions with a Harness gap create a conflict-evaluated candidate Context Delta only; no lesson is auto-applied.
**Runtime Operations and Episode boundary:** Migrations 096/097 complete V2.17. A researcher-confirmed Episode export rebuilds thirteen architecture-defined JSON/JSONL files from authoritative ledgers, DLP-checks them, enforces a 50 MB bound, atomically materializes them under ignored local runtime storage and persists an append-only file/hash/bundle receipt. File reads recheck length/hash and return no server path or idempotency key. New Run Environment factors pin the actual latest migration plus Embedding, Graph and RDKit profiles. Provider fallback remains default-deny and can be enabled only by the latest researcher-accepted `retry-provider` Recovery Attempt; Router compatibility, same fallback group, evaluated Profile, unchanged Context/Schema/budget, at most three Profiles and transient/Circuit-only switching are hard gates. Primary/fallback started/terminal Events and Model Calls are append-only. The current configured deployment has one general Profile, so no real fallback target exists until V2.19 adds another evaluated adapter.
**Multi-model and research-mode boundary:** Migrations 098-100 complete V2.19. OpenAI-compatible Responses and Anthropic Messages Adapters are separately feature-gated, credential-loaded, egress-controlled, Schema/DLP/token verified and immutable Profile routed. A fixed non-research hash-only Adapter Probe breaks evaluation bootstrap: disabled v1, enabled-unverified v2 and evaluated-limited v3 are distinct Profile versions. The local Molecular Transformer forward-prediction Adapter is literal-127.0.0.1, credential-free, draft-only and limited to RDKit-validated reactants/reagents/products; at least two distinct held-out Cases with zero invalid products are required before v3 `passed` ordinary prediction. Explicit two-sided reaction SMARTS matching returns molecule/atom/bond matches without atom mapping or reaction-center inference. `mode-aware-workflow-advance-v1` executes at most one safe Harness step and stops at every approval, experiment-design or formal-result boundary. Migration 099 replay-evaluates two canonical held-out scenarios for each optimization/discovery/mechanism Protocol with zero external calls. No Provider or Chemistry Model feature flag is enabled automatically.
**Security scope revocation boundary:** Migration 101 completes V2.2 with append-only researcher-confirmed revocation across Agent, Run, Project, Tool, Server, opaque Credential Reference and Model Provider scopes. Matching Tokens are revoked, affected Sandboxes frozen, loaded Tool/Skill Context released and an existing or newly created Context Checkpoint bound where Context exists. New Token issuance, Token verification, Tool Vault resolution and every Model Provider attempt recheck active revocations. Credential references are hashed in public records; the Tool Proxy resolves them outside the Sandbox through a non-enumerable macOS Keychain Vault and never returns values to the Agent. Linux execution now has a `bubblewrap` namespace plan that mounts only system runtime paths and the current Sandbox rather than the host root; it activates only when `bwrap` exists and otherwise fails closed. macOS isolation is host-tested; Linux parameters are unit-tested on the current Mac and require target-Linux deployment verification. External Tool/Provider endpoints remain unconfigured and default-denied until their own Registry, evaluation, egress and researcher activation gates pass.
**Online literature acquisition gate:** V2 is not complete with local-PDF RAG alone. V2.4 provides researcher-confirmed, privacy-classified online discovery through registered/evaluated scholarly metadata Tools, returning DOI, bibliographic metadata, provenance, access status and legal open/full-text candidates. External query text cannot contain unpublished structures or private Evidence unless an exact approved connector policy permits it. ChemRxiv/Crossref/OpenAlex/Unpaywall or future institutional/publisher connectors remain separate sources with independent health, rate, credential, license and egress policies. ChemRxiv is explicitly preprint/not-peer-reviewed and only an exact official asset with an approved licence is acquisition-eligible. Metadata/search results are discovery Candidates, not Evidence; selected content must be ingested, hashed, source-spanned, citation-verified and researcher-approved before downstream use. A Model API is not treated as a publisher subscription or universal full-text licence.
**Conversation orchestration boundary:** Migration 105 makes the React Conversation a real Harness-owned research entry point. A private one-sentence request creates only an append-only local Intake and deterministic `ready-for-review` Brief draft with `modelExecutionUsed=false`, `externalNetworkUsed=false`, `hiddenReasoningIncluded=false` and zero scientific authority. Researcher approval reuses the existing Research Brief, Run, Workflow and deterministic Task Plan services. Plan approval and external discovery are one explicit UI gate, but only a separately displayed and confirmed `public-safe` query may be sent to deployed ChemRxiv/Crossref/OpenAlex boundaries; Unpaywall remains a DOI resolver rather than a selectable search branch. Disabled/undeployed discovery appends a recoverable blocker instead of reporting search success. Candidate selection, licensed open-PDF ingestion, online source-set approval, local Program-PDF Source Span retrieval, Draft approval and one architecture-defined Workflow advance reuse their existing APIs. Conversation messages, Intakes and state Events are append-only and restart-replayable; no Agent status text can mutate Run, approval or scientific state.
**Multi-Agent production boundary:** Migration 106 connects only two published Task contracts: `retrieval-worker + team-literature-retrieval-v1` reuses the evaluated lexical Capability Discovery/Authorization/Tool Proxy/ProcessSandbox path, while `chemistry-extractor + team-chemistry-extraction-v1` accepts only exact reviewed `Document:pN` Source Spans and runs deterministic extraction after a no-network ProcessSandbox binding. Arbitrary Role/Schema/Tool combinations are rejected at Plan creation. Each attempt has a fresh Step/Handoff, scoped Memory/Context, Return and immutable receipt with Sandbox/Tool/Context lineage. `multi-agent-merge-verifier-v1` independently checks exact Plan/Return schemas, source-grounded claims, conflict preservation, no permission/scientific authority expansion and DLP; unsafe merge never becomes completed. Researcher cancellation aborts active signals and records cancelled Returns. Retry requires a non-success Return, a changed strategy and explicit confirmation, reruns only one Task, caps at five attempts and retains separate Return/Verification lineage even when content does not improve.
**V1 React parity gate:** V2 is not complete while the static V1 UI remains the only surface for any production workflow. A maintained parity matrix must prove React routes and desktop/mobile browser coverage for all V1 workspaces: Programs, Projects, Connections, Landscape/Opportunities, Command Center, Literature, Evidence Ledger, Hypotheses, Reaction Dataset, Modeling Dataset and baseline ML, Experiment Decisions/result feedback, Agent Runs, and Research Replay/Audit. Existing PostgreSQL/API contracts and immutable provenance must be reused; a link back to `V1 workspaces` is not migration evidence. V1 retirement occurs only after all rows pass parity and regression tests.
**V1 React parity status:** Complete. All matrix rows pass; a single live audit visited all 17 V2 routes at 1440x900 and 360x800 with correct page identity, zero Error Boundary, zero loading residue and zero document/control overflow. `/` redirects to V2 with query context preserved, V2 deep links resolve, and `/v1/` is rollback-only.
**OCR completion gate:** Complete for V2 initial scope. `pdfjs-dist` remains the authority for PDFs with a text layer; image-only/low-text files are explicitly `ocr-required`. First-time setup creates the default-off PaddleOCR Conda environment under `/Users/Shared/AutoR/conda/envs/paddleocr` with Python `3.9.23`, PaddlePaddle `3.2.1`, PaddleOCR `3.6.0` and fixed PP-OCRv5 models. The current exact `profileHash=sha256:a9724220baae01bc5a63a6a26ddb5e5b3377641c6629e4ce408da136b0aef45f`, `modelDigest=sha256:47591307fa2d02f81a57358dd4aa0f3c63c6f6064c3d9987415ecde4350ffe6e`, `runtimeHash=sha256:98a72c1d34ac95a12a29fec7c0ce9065f5e8331a5dace7752bde37655859ecc1`. Two real image-only chemistry PDFs again pass exact page/term/confidence/coverage gates through macOS ProcessSandbox plus isolated Set/deployment, ordinary OCR, source approval, search, Evidence bounding boxes and fresh-process replay. Production remains off until a target Program records its own exact deployment decision.
**Next implementation slice:** V2 is complete. Optional post-V2 document work is a separately evaluated Docling structure layer, low-confidence VLM fallback and dedicated OCSR; PaddleOCR remains the scanned-text baseline until comparison evidence justifies replacement.
**RAG delivery position:** V2.6-V2.8 are complete. Hybrid RAG includes governed lexical/dense selection, ACL/lifecycle filtering, RRF, held-out evaluation and exact pgvector fallback. Graph RAG includes source-grounded entities/relations, local/project queries, held-out evaluation, Fusion Verification and researcher-approved Program global summaries. Agentic RAG includes bounded dynamic planning, four governed channels, parallel execution, per-round RRF/Verification, deterministic query reformulation and quality/no-progress/budget stop policy. Optional external graph infrastructure remains non-authoritative and target production adapters stay default-off until Project-specific gates pass.
**Framework adapter decision:** Keep Auto R Harness, PostgreSQL Ledger, Context Compiler, Tool Proxy, Capability Tokens, Sandbox and Verifier as the authority. Evaluate LangGraph only behind the ModelAdapter for model-driven orchestration and use LangChain selectively for Retriever/Loader/Reranker/Structured Output components; neither framework may bypass Auto R policy or records.

</details>

## Status Rules

| Status | Meaning |
| --- | --- |
| Complete | Database, API, UI, tests, and user documentation required by the milestone are implemented and verified. |
| In progress | The milestone is the active development focus. Its incomplete behavior must not be described as available. |
| Planned | Scope and dependencies are known, but implementation has not started. |
| Deferred | Intentionally postponed until a named prerequisite or evaluation gate is satisfied. |

## V2 Kernel Numbering Authority and Historical Delivery Order

`V2.0` through `V2.19` remain the governed-kernel stage numbers. Their names and dependency order are defined by section 19 of `docs/agent架构.md` and must not be reassigned to V3 product work. V3.0 and subsequent V3 releases are tracked separately in the current delivery plan above. A later-stage prototype or safety prerequisite must be named as a slice of its real stage, for example `V2.17 Durable Recovery Scheduler slice`; it does not imply that V2.4-V2.16 are complete.

Orders 20-43 below are stable Roadmap module IDs used for status tracking, cross-references and ownership. They are not release numbers and they do not replace the V2.0-V2.19 dependency sequence. Product-foundation modules 20-22 sit outside the Agent architecture numbering but remain prerequisites for its user-facing workflows.

| Architecture stage | Fixed scope | Roadmap module ID | Current state |
| --- | --- | --- | --- |
| V2.0 | Agent Definition and Prompt Governance | 23 | Complete; full-contract lint/eval and append-only rollout/rollback delivered |
| V2.1 | Harness Runtime, Session and Adapters | 24 | Complete; provider-neutral Model/Environment boundaries, durable Session, Sandbox/Tool, Worker, Verifier and restart-safe audit delivered |
| V2.2 | Agent Sandbox and Resource Security | 25 | Complete; scoped revocation, Keychain Vault, macOS isolation and fail-closed Linux bubblewrap boundary delivered |
| V2.3 | Workflow Protocol Registry and State Machine | 26 | Complete for the three initial research modes |
| V2.4 | Active Tool and Skill Discovery | 28 | Complete; evaluated Tool/Skill deployment, fallback governance and online scholarly acquisition delivered |
| V2.5 | Agent Memory and State Management | 32 | Complete; Migration 104, independent verification/promotion, automatic scoped lifecycle, explicit User Preferences, protected procedural references and unified Worker Context verified |
| V2.6 | Hybrid RAG | 29 | Complete; governed lexical/dense, ACL metadata filtering, RRF, source grounding, held-out evaluation and exact pgvector fallback delivered |
| V2.7 | Graph RAG | 30 | Complete; source-grounded local/project graph, evaluation, Fusion Verification and governed Program global summaries delivered |
| V2.8 | Agentic RAG and bounded multi-Agent retrieval | retrieval portion of 27, 31 | Complete; governed planning, parallel channels, RRF/Verification, query reformulation and quality-driven stopping delivered |
| V2.9 | Context Engineering and Prompt Assembly | 33 | Complete; four Role Contracts, Manifest v2, ordered layers, cache identity, typed Handoff, execution preflight and replay/ablation delivered |
| V2.10 | Agentic Context Playbook and Adaptation | 34 | Complete; Reflector/Curator, semantic conflict, held-out evaluation, versioned merge, harmful isolation, rollback and UI delivered |
| V2.11 | Program Experience and Program Playbook | 35 | Complete; privacy/generalization audit, multi-Project held-out evaluation, activation, feedback, harmful rollback and Programs UI delivered |
| V2.12 | Context Management Controller and Context Folding | 36 | Complete; mask/filter/branch/fold/checkpoint/resume and replay-only held-out process evaluation delivered |
| V2.13 | Adaptive Context Optimization, Compression and Recovery | 37 | Complete; deterministic compression, evaluated Profiles, drift/rollback, Research State and compaction receipts delivered |
| V2.14 | Failure Attribution and Verified Completion | 38 | Complete; unified Attribution, authoritative Completion/Episode and fixed H0-H4 Case/Run/Set delivered |
| V2.15 | Candidate Verification, Revision and Regeneration | 39 | Complete; 18 evaluated Profiles plus generic minor/correct/unsafe/no-progress governance delivered |
| V2.16 | Entropy and Intervention Audit | 40 | Complete; automatic boundary inventory, exact cleanup/isolation, Completion gate and Intervention-to-Delta lineage delivered |
| V2.17 | Runtime Operations and Episode Evaluation | 41 | Complete; Scheduler/Circuit/DLQ/checkpoint, governed fallback, complete file Episode and fixed H0-H4 evaluation delivered |
| V2.18 | Scientific Research Loop | 42 and the experiment-loop portion of 43 | Complete for the initial researcher-operated loop |
| V2.19 | Multi-model and Research-mode Expansion | model/mode-expansion portion of 43 | Complete; OpenAI/Anthropic adapters, evaluated local Molecular Transformer, reaction patterns, mode-aware advance and three-mode held-out evaluation delivered |

The earlier V2.17 Scheduler/DLQ/checkpoint slice was delivered ahead of the RAG sequence only as a bounded reliability prerequisite. V2.6-V2.8 are now complete, and Migrations 096/097 close the remaining Episode export and Provider fallback requirements without changing the default-off production Provider boundary.

## V1/V2 Module Status Registry (Stable Order IDs 1–46)

This registry retains historical delivery evidence and numbering. Module 45's three-pane UI has been superseded by V3 chat. Module 46's everyday researcher UX is superseded by Modules 47–49; its governed-kernel contracts remain, while full Graph/structure/Playbook integration into V3 chat is not claimed complete.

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
| 21 | V2 React + TypeScript + Vite Web Foundation | Complete | The complete React + TypeScript + Vite build uses React Router, TanStack Query and typed REST contracts under `/v2/`; `/` redirects there with query context preserved. The retired static V1 workbench is isolated at `/v1/` only. The existing Node API serves API, V2 deep links, managed PDFs/assets and the rollback surface. | `apps/web`, `apps/api`, `tests` |
| 22 | V2 React Command Center and V1 Product-Surface Migration | Complete | Every parity-matrix workspace is native React and reuses existing PostgreSQL/API/chemistry/modeling authority. `/` redirects to `/v2/`; the V2 legacy escape is removed; `/v1/` is explicit rollback only. Full `466` tests (`462` pass, four environment skips), real PostgreSQL/restart integration, clean production build, root/query redirect, V2 deep link, V1 rollback and per-route 1440/360 browser checks pass. Static V1 is no longer the default product or a dependency of any V2 workflow. | `apps/web`, `apps/api`, `packages/contracts`, `packages/research-core`, `packages/chemistry`, `packages/modeling`, `tests` |
| 23 | V2 Agent Definition and Prompt Governance | Complete | Four short versioned Role Contracts retain required Identity/Objectives/Inputs/Output/Allowed/Forbidden/Stop sections and bounded token estimates. Lint now detects duplicate instructions, allowed/forbidden conflicts, malformed Action refs and copied Tool Schema/credential-like content. `contractHash` binds Prompt plus sorted permissions separately from the legacy prompt-only hash. Migration 087 adds append-only fixed Role Evaluations and researcher rollout/rollback Decisions. Permission expansion or forbidden-action removal fails evaluation; exact passing hashes are mandatory. Effective resolver defaults to baseline v1 until a Decision, and every new Run pins effective Role versions so rollback cannot alter old Runs. API/React, PostgreSQL/restart/append-only and desktop/mobile tests pass. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, PostgreSQL, `tests` |
| 24 | V2 Harness Runtime, Session, and Adapter Boundaries | Complete | Delivered provider-neutral deterministic HarnessRuntime and ModelAdapter, PostgreSQL SessionStore, exact Brief/Workflow binding, proposed/verified state, Task/Requirement/Artifact/Approval ledgers, Context/Verifier boundaries, controlled Python Worker Audit and `bounded-environment-adapter-v1`. Migration 060 places immutable Provider Profiles and append-only Routing Decisions before credential/Circuit/network access; Migration 088 stores independently verified, Run-state-bound, read-only Environment Observations without environment variables, commands, paths, credentials, Tokens, raw outputs or authority. Model Calls retain route lineage and fallback defaults to deny. Current OpenAI-compatible generation is capability/mode/data/evaluation gated, while RDKit is registered only as deterministic local Chemistry capability. Optional LangGraph and additional external Provider/Environment implementations remain replaceable extensions rather than V2.1 completion dependencies. | `apps/agent`, `apps/api`, `apps/web`, `services/chemistry-worker`, `packages/contracts`, PostgreSQL, `tests` |
| 25 | V2 Agent Sandbox and Resource Security | Complete | Immutable Role Permission policies; application-enforced `inputs/scratch/outputs`; NFC/path canonicalization, traversal/absolute/backslash/symlink escape guards; file count/size/type quotas; host-tested macOS `sandbox-exec`; a no-host-root Linux `bubblewrap` namespace implementation that fails closed when unavailable; default-deny HTTPS egress plus resolved-address checks; hashed ≤15-minute non-transferable Role/Agent/Run/Project/Tool/scope/resource-bound Capability Tokens; Sandbox/Token lifecycle registries; and Tool Proxy schema/DLP/idempotency checks remain connected. Migration 101 adds researcher-confirmed Agent/Run/Project/Tool/Server/Credential/Provider revocation, checkpoint preservation, Token/Sandbox/Tool/Skill cleanup, execution-time rechecks, append-only Security Events and React controls. Opaque `vault://` references resolve only outside the Sandbox through non-enumerable macOS Keychain and are hash-only in public revocation records. External endpoints stay unconfigured/default-denied until separately registered, evaluated and activated. Unit, PostgreSQL/restart/append-only and production build tests pass; target-Linux execution remains a deployment verification, not a weaker fallback. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, PostgreSQL, `tests` |
| 26 | V2 Workflow Protocol Registry and State Machine | Complete | Migration 059/061/062/063 persist three mode Protocols, six per-Run Stages/Events, Artifact/Candidate Version refs, both approval types and Requirement reviews. Harness enforces every transition, ordering, retry-compatible in-progress state, cancellation and eligible terminal Completion; React exposes stages/reviews/forms. Historical v1 Runs remain replayable. Unit, PostgreSQL, restart, build and append-only tests pass. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, `tests`, PostgreSQL |
| 27 | V2 Multi-Agent Collaboration | Complete | `multi-agent-protocol-v1` keeps bounded Supervisor/Worker plans, per-task Tools/Skills/outputs/budgets/cutoff and explicit shared-Memory allowlists. Migration 057 provides immutable Plan/Task/Handoff/Return/Event lineage; Migration 106 adds Task Attempt receipts, independent Merge Verification, cancellation and changed-strategy Retry Decisions. Production Retrieval Workers reuse the governed lexical Tool Proxy/Sandbox/Memory/Context path; Chemistry Workers accept only exact reviewed Source Spans through no-network ProcessSandbox and deterministic extraction. Plan creation rejects unregistered Role/Schema/Tool combinations. Merge Verification checks exact schemas, source provenance, conflict retention, no permission/scientific authority and DLP before terminal status. Cancellation signals active Workers; retry reruns only one failed/blocked/cancelled Task, caps at five attempts and never resets immutable Task state. React exposes create/execute/cancel/retry, attempts and verification findings. Full unit (`456` pass, `4` environment skips), Migration 106 real Worker/PostgreSQL/restart/append-only, clean React build and desktop/mobile Team boundary tests pass. | `apps/agent`, `apps/api`, `packages/contracts`, `apps/web`, `tests`, PostgreSQL |
| 28 | V2 Active Tool and Skill Discovery | Complete | Local and external Capabilities share typed Request, hard-filtered Level 1 Discovery, separate Authorization, bounded Level 2 Schema/Instruction Load, active-load/fresh-Token Invocation and exact-once Release/audit. Migration 102 adds append-only Tool/Skill Case/Run/Set, exact-hash researcher deployment and request-bound compatible fallback decisions; unevaluated external entries stay visible but ineligible. `scholarly-discovery-adapter-v2` performs researcher-confirmed public-query ChemRxiv/Crossref/OpenAlex search with optional Vault-backed Unpaywall/OpenAlex credentials, strict egress/DNS/timeout/byte/DLP, bounded retry/partial-Provider preservation and normalized DOI/access/license Candidates. ChemRxiv stays preprint/not-peer-reviewed and only exact official licensed assets are acquisition-eligible. Migration 103 adds exact licensed HTTPS PDF acquisition, content hash/receipt and reuse of Program Literature ingestion; metadata/full-text/Evidence authority remain distinct, and zero Evidence/formal writes are enforced. Two real three-Provider Tool Cases and two governed Skill Cases now form passing Sets; deployment remains an exact-hash researcher decision. Dynamic executable installation remains forbidden: new adapters enter through reviewed releases, then Registry evaluation/deployment. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, PostgreSQL, `tests` |
| 29 | V2 RAG Knowledge Base and Hybrid Retrieval | Complete | Dense Manifest selection requires explicit flags, exact approved Profile, a passing diverse held-out Set, installed digest/config, Run/Agent/Role/cutoff ACL, current Memory input and non-invalidated vectors. Migration 086 stores hash-only RRF/Profile/Approval/Set/Embedding provenance before relationship closure and revalidates it at load. Migration 089 adds an isolated exact pgvector derivative store with append-only Profile/Build/Parity/Deployment ledgers, researcher-confirmed lifecycle, immutable authority-source snapshots and live parity fallback. Default `postgres:16-alpine` and `DOUBLE PRECISION[]` remain the authority; the opt-in `postgres-vector` service has its own volume. Unit, default PostgreSQL/restart/append-only, real pgvector, production build and desktop/mobile Agent Team tests pass. Target production activation remains a Project-specific operational decision, not an automatic migration. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, PostgreSQL, optional pgvector, `tests` |
| 30 | V2 Graph RAG and Chemistry Knowledge Graph | Complete | Migrations 046/050/051/058 deliver source-grounded Graph/Projection, held-out Graph Evaluation, Fusion Audit and independent Fusion Verification. Migration 090 adds deterministic Program Graph Landscape Candidates over explicit private Project sets/cutoffs; public sandbox and Memory are excluded, exact Node/Edge/content/source bindings are frozen, conflicts/unknowns cannot be dropped, and independent no-inference Verification precedes exact-hash researcher approval. Approved Summaries remain separate Program knowledge and never auto-write V1 Landscape Claims or Opportunities. PostgreSQL/restart/append-only, unit, production build and desktop/mobile Programs tests pass. Optional external graph infrastructure is a replaceable future adapter, not a completion dependency. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, PostgreSQL, `tests` |
| 31 | V2 Agentic RAG | Complete | Bounded lexical/dense/Graph/structure branches feed weighted RRF, Migration 051 Audit and Migration 058 Fusion Verification with Source/channel coverage. Migration 091 adds up to three append-only quality-driven Rounds, deterministic query revision, exact Plan/criteria preservation, cumulative budget accounting, no-progress/repeated-query/safety/max-round stopping and Outcome round lineage. Execution requires Literature Stage readiness and appends each Fusion Verification as evidence; it still cannot complete the scientific Stage without a reviewed Finding. Unit, PostgreSQL/restart/append-only, production build and Agent Team audit pass. Broader general-purpose multi-Agent dispatch remains Module 27 scope, not an Agentic RAG completion dependency. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, PostgreSQL, `tests` |
| 32 | V2 Agent Memory and State Management | Complete | Migration 104 completes the append-only scoped Memory/Grant/relationship foundation. Every Harness Worker Step receives one Agent-private working state while one concurrency-safe Run-shared working state is reused across the Run; terminal Step/Run transitions automatically expire/archive them and invalidate derived embeddings. Memory Candidates require an independent `verifier-auditor` report and exact Candidate/Verification hashes before researcher-confirmed Project/Program Promotion. Explicit local User Preferences support remember/revise/forget with immutable commands and Supervisor-only grants. Four System Procedural records reference Role/Workflow/Capability/Context authorities without copying instructions or granting permission. Memory Manifest v3 keeps hash-only lexical/dense provenance and mandatory relationship closure; Supervisor, local/model Retrieval, online literature, Reaction Python Worker and Agentic branches all bind exact Memory and Context Manifests. `context-cache-identity-v2` binds procedural references while v1 replay remains unchanged. Production dense selection remains default-off until a target held-out evaluation and explicit approval. Full unit (`438` pass, `4` environment skips), PostgreSQL migration/restart/append-only, clean React build and desktop/mobile browser tests pass. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, PostgreSQL, `tests` |
| 33 | V2 Context Engineering and Prompt Assembly | Complete | `context-manifest-v2` uses four short versioned Role Contracts, explicit nine-layer ordering, scoped Memory/cutoff/trust/taint checks, token limits, pinned Prompt version, full cache identity and typed Handoff. Migration 092 stores append-only Context Contract Evaluations and binds passing Evaluation IDs to Model Calls and Worker Invocations. Model Context is reloaded/re-evaluated before Provider routing/credentials/network; Reaction Python and Agentic branch Workers receive evaluated Context before Sandbox/Adapter execution. Context Controller/Compression, Checkpoint/Resume, held-out replay and H0-H4 ablation remain integrated. PostgreSQL/restart/append-only, unit, build and Agent Team audit pass; legacy Manifest v1 remains replayable. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, PostgreSQL, `tests` |
| 34 | V2 Agentic Context Playbook and Adaptation | Complete | Migrations 052/056 provide immutable atomic Items, feedback/lifecycle events, itemized Delta and deterministic Reflector/Curator. Migration 093 adds semantic conflict/duplicate/Context-Collapse evaluation, held-out baseline/candidate Case/Run/Set, negative-transfer gates, harmful isolation rollback and terminal Run Reflection. Apply requires clear conflict plus passing Set. Add/clarify/supersede/deprecate/mark-conflict/helpful/harmful operations are append-only; successors version rather than mutate. Run/Project/Program/Agent-role/System promotion remains scope/privacy/evaluation/researcher gated. Rollback deprecates the harmful Item and records cache invalidation without deleting replay history. API/React, unit, PostgreSQL/restart/append-only and production build pass. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, PostgreSQL, `tests` |
| 35 | V2 Program Experience and Program Playbook | Complete | Program Candidates preserve applicability/non-applicability, counterexamples, Project/Run/record provenance, privacy and confidence. Migration 094 adds de-identification/generalization Audit, distinct held-out target-Project Case/Run/Set, zero-negative-transfer gate, exact Activation Decision and harmful Rollback/deprecation/cache invalidation. Activation/Event are atomic; feedback and product states remain append-only; active Items enter bounded Context while deprecated Items remain replay-only. Programs provides complete review controls. Program Experience never writes scientific records. Unit, PostgreSQL/restart/append-only and build tests pass. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, `tests`, PostgreSQL |
| 36 | V2 Context Management Controller and Context Folding | Complete | Migration 049/066/067 plus masking implement filters, Branch/Return/Fold and raw-free Context checkpoint/resume. Migration 068 adds immutable held-out Context Process Evaluation Cases/Runs over frozen Manifest/Fold/Checkpoint/Resume hashes. `context-process-evaluator-v1` measures required-ID/source recall, zero cross-scope leakage, Fold completeness, Masking safety, Checkpoint replay and token reduction in `replay-only` mode with Model/Tool/Worker calls fixed at zero. Unit, PostgreSQL, append-only, idempotency, restart, build and React audit checks pass. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, `tests`, PostgreSQL |
| 37 | V2 Adaptive Context Optimization, Compression, and Recovery | Complete | Migrations 069-072 deliver actual deterministic compression, non-forgeable token ledgers, evaluated versioned Profiles, held-out eligibility, divergence/guideline governance, matched drift and Checkpoint-bound rollback with fresh authority. Migration 073 adds ledger-derived Research State Snapshots and continuation-only Conversation Compaction receipts. Snapshot preserves bounded scientific/work/review/recovery/provenance state without raw payload or copied authority. Compaction stores only Provider/session/summary hashes and token counts, is non-authoritative, and enters subsequent Context only as a protected layer. PostgreSQL/restart, append-only, Context replay and React controls pass. Production Profile activation stays false; model-assisted compression/distillation are optional future evaluated extensions, not V2.13 completion requirements. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, `tests`, PostgreSQL |
| 38 | V2 Failure Attribution and Verified Completion | Complete | Migration 074 delivers unified `failure-attribution-v2` / `failure-evidence-v1`; Router covers every architecture taxonomy class and requires proven Harness/Environment adequacy before F_MODEL. Run-scoped evidence IDs, dual-boundary redaction, read-only diagnostics and route-specific recovery preconditions are enforced across Retrieval, Python Worker and observed-failure paths. Migration 075 completes authoritative evaluation with append-only Run factor, H0-H4 Case/Run/Set records. Exact Task/Model/Initial Data/Environment/Evaluator hashes, Profile correctness, observed-layer compliance, independent Runs/Episodes and zero-external-call replay are hard gates; cost remains explicit unknown when unavailable. Unit, PostgreSQL/restart, append-only, desktop/mobile React and Agent Team regression tests pass. | `apps/agent`, `apps/api`, `packages/contracts`, `apps/web`, `tests`, PostgreSQL |
| 39 | V2 Candidate Verification, Revision, and Regeneration Loop | Complete | Migrations 053/076-085 establish immutable Candidate/Version/Finding/Action graphs, typed Returns and exact Registry decisions. Eighteen unique active/evaluated/passing deterministic Profiles cover finding Retrieval; task-plan critical/Replan; and critical/Replan/Retrieval replacement for Evidence, Structured Extraction, Hypothesis, Experiment Proposal and Result Analysis. Generic correct/minor/unsafe, field-bounded researcher Reviser, budgets, no-progress, fresh Verification/review, Completion/Research State gates and React controls are connected. `review` remains an immutable Verifier/Worker Artifact with researcher Approval and is explicitly rejected by mutable Candidate creation; it therefore requires no Generator. Automatic model Reviser is an optional future evaluated Adapter, not a completion dependency. PostgreSQL/restart/append-only, Scientific Loop Completion, unit and desktop/mobile browser tests pass with fallback denied. | `apps/agent`, `apps/api`, `packages/contracts`, `apps/web`, `tests`, PostgreSQL |
| 40 | V2 Entropy and Human Intervention Audit | Complete | `entropy-audit-v1` detects orphan/duplicate/stale/abandoned-branch/unreleased-capability/expired-token/scratch-residue/permission-expansion/cross-project-residue/unreplayable-context resources and distinguishes manual/legacy Findings from authoritative lifecycle inventory. Workflow approvals and Completion trigger boundary-bound automatic Audits; state transitions are idempotent across `clean → review-required → clean`. Migration 095 stores append-only exact Cleanup receipts for researcher-confirmed category-safe release/revoke/destroy/cancel/isolate actions. The latest review-required Audit blocks Completion, while mandatory zero-Finding safety Audits do not contaminate H0-H4 experimental-layer attribution. Avoidable Intervention gaps produce conflict-evaluated candidate-only Context Deltas. API/React, exact replay, PostgreSQL/restart/append-only, production build and desktop/mobile browser checks pass. | `apps/agent`, `apps/api`, `apps/web`, `tests`, PostgreSQL |
| 41 | V2 Harness Runtime Operations and Episode Evaluation | Complete | Versioned Provider Circuit and durable Recovery Scheduler provide transactional Jobs, leases, heartbeat, timeout/cancel abort, expiry recovery, Circuit deferral/backpressure, DLQ, immutable Checkpoints and one bounded researcher-confirmed requeue. Migration 075 provides fixed H0-H4 factors/Case/Run/Set with replay-only zero external calls and explicit unknown cost. Migration 096 adds a DLP-safe, hash-verified, 50 MB-bounded, thirteen-file Episode export plus append-only receipt and per-file download. Migration 097 adds Recovery-authorized same-group Provider fallback with a maximum of three evaluated compatible Profiles, unchanged Context/Schema/budget, transient/Circuit-only switching and append-only started/terminal Attempt Events. New Run factors pin the actual latest Migration and Embedding/Graph/RDKit versions. Scheduler and Model Adapter remain feature-flagged off by default; one configured Provider means fallback has no current production target. Unit, PostgreSQL/restart/append-only, HTTP download/integrity, production build and responsive React checks pass. | `apps/agent`, `apps/api`, `apps/web`, `packages/contracts`, `tests`, PostgreSQL |
| 42 | V2 Structured Chemistry Extraction and Review | Complete | Deterministic extraction, field-level Citation Verification, Evidence/Hypothesis/Reaction Drafts and guarded Promotion remain connected. Mechanism extraction preserves reported versus source-author-inferred KIE, rate-law, radical-trap, intermediate/resting-state, oxidative-addition, transmetalation, reductive-elimination and isotope-label statements. Table/Figure/Scheme locators remain non-interpreted Source references; molecular structures in images are never guessed. Migration 107 provides a no-network/no-database/no-formal-authority PaddleOCR Worker with fixed PP-OCRv5 Profile/runtime/model hashes, page image hashes, boxes/confidence, independent Verification, two-document held-out Case/Set/deployment gates and exact researcher approval before OCR text enters Literature search or Evidence provenance. Setup-managed Conda installation, two distinct real image-only chemistry scans, full term/page gates, ordinary source approval, search, bounding-box Evidence and fresh-process replay pass under the new exact runtime. Current regression: default `470` total (`465` pass, five expected skips), real OCR `1/1`, PostgreSQL `1/1`, Python dependency check, setup check and clean React build. | `apps/agent`, `packages/contracts`, `packages/chemistry`, `services/chemistry-worker`, `services/ocr-worker`, `apps/api`, `apps/web`, PostgreSQL, `tests` |
| 43 | V2 Experiment Loop, Chemistry Models, and Evaluation | Complete for V2 initial scope | Stage 5/6, Proposal approval, researcher-only Experiment Plan, atomic Result Entry, Analysis, Completion and next Run handoff remain connected. Migrations 098-100 add default-off Anthropic/general Adapter evaluation, local draft-only Molecular Transformer forward prediction with RDKit revalidation and two-Case held-out eligibility, explicit reaction SMARTS, one-step mode-aware Workflow Advance and six-Case optimization/discovery/mechanism process Set. Model output never becomes Evidence or formal Reaction automatically; source Run stays terminal and follow-up Run requires full review. Unit, PostgreSQL/restart/append-only, production build and responsive React pass without real Provider calls. | `apps/agent`, `apps/api`, `apps/web`, `packages/chemistry`, `packages/modeling`, `tests` |
| 44 | Production End-to-End Research Closure | Complete | Reproducible first-use setup, activated Tool `discover-online-literature-v2@1`, Skill `online-literature-discovery-skill-v2@2`, and Experiment Design Set form the production boundary. A real public query called ChemRxiv/Crossref/OpenAlex; a selected `CC-BY-4.0` ChemRxiv DOI resolved through the Cambridge public API to one exact official PDF and produced a hash-only acquisition receipt. Local retrieval and real `gpt-5.6-terra` calls remained Source-bound. A clearly labeled synthetic researcher-upload fixture supplied explicit SMILES for formal Reaction acceptance without pretending the public preprint contained structures; RDKit, Morgan and citation gates passed. The Run then completed Proposal approval, simulated result, automatic Analysis, 23/23 current Requirements, zero active resources, `autonomous_verified_success`, Episode Package and next-cycle handoff. Real acceptance also fixed Provider protocol loss, false Conversation success, Artifact Source Span persistence, extraction false positives/PDF-table SMILES, Promotion component nullability and sibling-review cancellation. Full tests pass `486/491` with five expected environment skips; PostgreSQL passes `1/1`. | `setup-auto-r.sh`, `environments`, `apps/agent`, `apps/api`, `apps/web`, PostgreSQL, `tests` |
| 45 | Multi-turn Research Supervisor and Research Workspace | Complete | Fixed three-pane Project workspace; persistent composer with Enter send/Shift+Enter newline; English/Simplified-Chinese primary UI and separate persisted `auto|zh|en` Supervisor reply preference; five-intent Schema; Verifier v3; pre-Run Profile routing/Circuit; append-only Turn and model hash/token lineage; Public Sandbox deny; eight source-faithful real `gpt-5.6-terra` held-out Runs containing Chinese and English turns, exact activation and real active-Run greeting browser validation. | `apps/agent`, `apps/api`, `apps/web`, PostgreSQL, `tests`, `docs` |
| 46 | Autopilot Research Operations | Superseded for everyday UX; retained kernel | Project-scoped `project-autopilot-policy-v1` changes human intervention from step-based approval to risk-based gates. Brief approval freezes exact automatic and researcher-required action sets. Bounded discovery, clearly licensed open-PDF acquisition, lexical/Dense/Graph/structure routing, Agentic retrieval, Source Span-only synthesis, verified Draft approvals, draft Workflow advance and Experiment Design Draft generation run automatically until a true risk gate. Every decision is append-only, exact Brief/Run/Policy-bound and visible in Research Progress. Privacy/query release, ambiguous licence, credential/deployment, budget expansion, formal scientific promotion, Experiment Proposal, laboratory execution, real Result entry and unsafe recovery remain researcher-controlled. | `apps/agent`, `apps/api`, `apps/web`, PostgreSQL, `tests`, `docs` |

### V1 to React Parity Matrix

`Complete` requires a native React route, the same server-side lifecycle/provenance authority as V1, relevant mutation coverage, a clean production build, and desktop/mobile no-overflow checks. A legacy link or a V2-only partial substitute is not sufficient.

| V1 workspace | React route | Status | Remaining evidence or work |
| --- | --- | --- | --- |
| Programs | `/v2/programs` | Complete | Create/archive/restore/protected delete, Program Graph and Program Experience controls verified. |
| Projects | `/v2/projects` | Complete | Create/tag/archive/restore/delete and Program ownership verified. |
| Connections | `/v2/connections` | Complete | Relation, selective inheritance, knowledge return and protected end controls verified. |
| Landscape / Opportunities | `/v2/landscape` | Complete | Claim/Evidence binding, versioning, lifecycle, Opportunity state machine and Project promotion reuse existing PostgreSQL/API; 23 contract tests, full `466` test suite, build and 1440/360 browser checks pass. |
| Command Center / primary research workflow | `/v2/`, `/v2/workspace`, `/v2/experiments` | Complete | Command Center remains first in navigation. Research Workspace sits above Research Brief and provides fixed conversation, progress and researcher-action panes. The multi-turn Supervisor is implemented and eight-Case evaluated; exact activation and browser pilot remain. |
| Literature | `/v2/sources` | Complete | Native upload/dedup, Program/Project link lifecycle, archive/restore/reprocess, protected and exact-title delete, missing-source preservation, page lexical search, embedded page PDF review, Source Span Evidence and separate PaddleOCR governance reuse existing API/PostgreSQL. Full tests, real restart integration, clean build, live six-page search/PDF/Evidence/delete-gate flow and 1440/360 browser checks pass. |
| Evidence Ledger | `/v2/evidence` | Complete | Native type filters, immutable temporal/source/basis provenance, manual and Literature Source Span creation, detailed downstream reference protection and exact-title confirmed zero-reference deletion reuse existing API/PostgreSQL. Full tests, restart integration, clean build, public/private browser and 360px checks pass. |
| Hypotheses | `/v2/hypotheses` | Complete | Native researcher-confirmed creation/revision, immutable versions, confidence/status including retirement, append-only supporting/opposing Evidence relationships and full history reuse existing API/PostgreSQL. Full tests, restart integration, clean build, public/private browser and 360px checks pass. |
| Reaction Dataset | `/v2/reactions` | Complete | Native Evidence-gated component editor, structural preflight, conditions/outcomes, RDKit raw/canonical/descriptor/Morgan Profile review, immutable superseding revisions, encode-existing and current CSV export reuse existing API/PostgreSQL/RDKit. Full tests, restart integration, clean build, public/private gates and 360px checks pass. |
| Modeling Dataset and baseline ML | `/v2/modeling` | Complete | Native leakage-aware preview/exclusions, immutable freeze/inspect/export, readiness checks, explicit deterministic training, held-out/comparator metrics, uncertainty/predictions/provenance and immutable Run history reuse existing API/PostgreSQL/modeling. Full tests, restart ridge/logistic integration, clean build and 360px checks pass. |
| Experiment Decisions and result feedback | `/v2/experiments` plus `/v2/reviews` | Complete | Native deterministic and V2 Proposal queue, factor/source review, approve/defer controls, researcher-only execution boundary and confirmed atomic Evidence+Reaction+receipt result flow reuse existing API/PostgreSQL/research-core/RDKit. Full tests, restart integration, clean build and 360px checks pass. |
| Agent Runs | `/v2/team`, `/v2/reviews`, `/v2/evaluations` | Complete | Governed Agent/Worker, approval, security, evaluation and Episode controls are native. Review Queue now loads only Runs with pending Plan/Artifact or scientific Candidate decisions and renders only the actionable researcher approvals. Agent Team keeps one concise status, while Prompt/Context/Provider/Embedding/pgvector/Compression/Environment diagnostics and destructive Scope revocation are separate default-collapsed administration surfaces. Desktop and 360 px browser checks pass without overflow. |
| Research Replay / Audit | `/v2/replay` | Complete | Native project/Program scope, through-cycle/text filtering, newest-first immutable event identity, actor/model/entity provenance and field-level before-to-after changes reuse the authoritative ledgers. Full tests, restart integration, clean build, live cycle filtering and 360px checks pass. |

### V2.15 Completion Audit

| Requirement | Authoritative evidence | Status |
| --- | --- | --- |
| Immutable Candidate/Version/Finding/Action graph | PostgreSQL append-only/restart integration plus exact parent/current-version checks | Complete |
| Severity routing and loop control | Unit coverage for correct, minor, major, critical, insufficient, unsafe, budget and no-progress routes | Complete |
| Bounded revision | Field allowlists, explicit researcher confirmation, immutable diff and fresh Verification tests | Complete |
| Planner/Generator/Verifier routing | Exact artifact/route/input Profile matching, 18-Profile coverage matrix, Return lineage and fallback deny | Complete |
| Scientific schema replacements | Three governed replacement routes for Evidence, Structured Extraction, Hypothesis, Proposal and Result Analysis | Complete |
| Researcher and authority boundaries | Proposal remains researcher-only; Analysis cannot modify formal Result; all vNext Candidates require fresh researcher acceptance | Complete |
| Review semantics | Review remains an immutable Artifact/Approval; mutable Review Candidate creation returns `422` | Complete |
| Completion and replay | Open Actions/Findings block Completion; settled paths preserve Scientific Loop Completion and restart replay | Complete |
| UI and security | React controls, desktop/mobile no-overflow checks, DLP, zero unauthorized Model/Tool execution and secret audit | Complete |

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
| 2026-09-12 | Ran the current V3 evidence-track evaluation against the 26-paper project. T01 returned all known-positive papers and annotated source units in the top five with zero source violations, false confirmations or unavailable annotations, but remains known-positive/judged-only because most candidates are unjudged. T05 kept rule ranking as the production default; T08 term-coverage recovered one development case missed by stable fusion but is not promoted without held-out review. T06 audited 759 source-bound records with zero invalid mappings but 744 unclear origins. T09 audited 1,493 chunks, 1,570 nodes and 1,705 provenance edges with zero invalid edges; relevance and chemical-entailment validation remain open. T10 targeted context/budget tests passed. These results are recorded as partial evaluation evidence, not V3 completion. |
| 2026-09-12 | Added a fixed three-family T01 reaction-pair development baseline. Acetic-acid/ethanol achieved known-positive Recall@5 0.5 and evidence Recall@5 0.5; levulinic-acid/ethanol achieved 1.0 and 0.5; oleic-acid/methanol achieved 1.0 and 1.0 with one OCR annotation unavailable. Source violations and false confirmations were zero. The fixture separates document recall from exact source recall and remains a development baseline until independently reviewed held-out labels are frozen. |
| 2026-09-12 | Ran T03/T04 hybrid comparison on the same three-family baseline. T03 interleave retained the seed result; balanced RRF, keyword-weighted RRF and lower-constant RRF raised acetic-acid/ethanol known-positive and evidence Recall@5 from 0.5 to 1.0 without degrading the other cases. All variants had zero source violations and false confirmations. The result supports the hybrid development default but remains short of held-out acceptance. |
| 2026-09-12 | Ran T05 topic comparison on three new query families. The term-coverage baseline reached 2/3 document and evidence hits with about 0.13 s median local selection; Qwen reranking reached 1/3 for 24 candidates and 2/3 document/1/3 evidence for 48 candidates, with about 3.2/5.2 s median scoring. No source violations occurred and the production default remains the rule baseline; incomplete development labels do not justify a model switch. |
| 2026-09-12 | Ran the T08 Agentic retrieval contract suite: 16 tests passed and one browser-only test was skipped by the environment. Coverage includes governed Graph/Dense/Structure channels, fail-closed missing adapters, bounded branches, query revision, no-progress/repeated-query/budget/max-round stops, cancellation/deadline recovery, source binding and stale replay rejection. This verifies the bounded executor contract, not semantic or browser end-to-end acceptance. |
| 2026-09-12 | Ran T09 graph verification: 17 tests passed and one program-inventory browser test was skipped. The development source graph remains 1,493 chunks, 1,570 nodes and 1,705 provenance edges with zero invalid edges; formal record projection preserves planned-target, evidence-direction and stale-record boundaries. Relevance, chemical entailment and default Graph RAG activation remain open. |
| 2026-09-12 | Ran focused T10/T11 chat context and allowance coverage: 29 tests passed. Correction precedence, protected memory recall, source fidelity, assistant/error exclusion, cache/fresh token accounting, context pause/resume, retained over-budget results, failure preservation, source-choice binding, long-conversation bounds, citation repair and historical recovery all pass. Broader semantic memory quality, live cross-route stage timing and T13 research-cycle acceptance remain open. |
| 2026-09-12 | Replayed the T13 research-acceptance fixture. Status remains `incomplete` because no approved experiment design, researcher-executed external result, current result analysis, traceable post-result plan update or final researcher review exists. The replay confirms the final gate reports missing facts rather than fabricating scientific completion. |
| 2026-09-11 | Connected current literature entries to research-progress context and automatic proposals. Migration 144 refreshes plans when cards or entry reviews change; review-version/source-fingerprint references prevent silent reuse of withdrawn or changed entries. Measurement-related goals prioritize checking yield/conversion definitions and comparability, while literature never becomes an observed baseline and formal results retain priority. The real project supplied four candidates from 26 matching entries, with no formal observations created. Unit, trigger/project-isolation, retraction/restoration and UI tests cover the bridge; autonomous execution and scientific decision quality remain open. |
| 2026-09-11 | Added native-position numeric row-footnote support. Smaller raised digits beside an integer Entry/Run identifier are distinguished from ordinary numbers, chemical subscripts and distant labels. A unique note below the same table must also exist in a current retained source excerpt; the note is stored as a separate evidence unit and covered by the review fingerprint. The real NBS table links only row 8 to note 3; other rows do not inherit the special drying condition. Source audit now reports 23 entries with 50 scoped note links, preserving the prior 22 isolated-yield refinements, one cited row and four reuse rows. Numeric header markers, scanned images and missing typography remain out of scope. |
| 2026-09-11 | Added explicit table-footnote scope to literature entries. A header marker such as Yield b (%) links only its column to footnote b; row/cell markers and table-caption markers retain their distinct targets. Conflicting, absent, concatenated or negated note definitions are not applied. In the 26-paper source audit, 22 yield fields gained an isolated-yield basis, one row was marked cited-work and four had reuse notices; all marker/note source checks passed, with 13 unresolved marker applications retained. Values remain verbatim and numeric superscripts are not inferred from ordinary numbers. |
| 2026-09-11 | Added automatic local table recovery with Migration 143. The NBS source PDF contained overlapping text layers: the incorrect 13-row candidate disagreed with the image; the 15-row candidate matched all 44 numeric data cells. Serial row anchors come from consecutive native text; names, headers, superscript notes and science remain unreviewed. Accepted derivatives produce new chunk/knowledge-card versions; original parsing, images and historical source links remain. Real publication/cache reuse, source audit, browser table display and database/chat-recovery checks passed. The 26-paper corpus now has 759 observations and 66 literature entries with zero source-field audit failures. No cloud model calls or Python dependency changes. |
| 2026-09-11 | Added T07 caption-association repair and contextual figure access. The 26-paper read-only audit covered 198 numbered captions: 31 links changed, including repairs and unresolved results; 16 captions remained unresolved. Of 732 source-reference occurrences, 534 linked to a current visual source, with zero source-range failures. Original PDF spot checks confirmed the bamboo paper's FTIR versus TG/XRD caption swap and same-page kinetic plots. Body chunks now open referenced original figures inline, with subpanel and uncertainty notices. This is a derived, versioned geometry/numbering layer, not a claim of all-caption accuracy or chemical image understanding. |
| 2026-09-11 | Applied the caption/reference upgrade to all 26 local papers; current vector indexing completed at 1,492/1,492. Five existing developer queries retained known top-five papers and exact annotated evidence, with no source violations. The 758 structured observations and 52 literature entries passed source-field audit. Browser/mobile, unit and six database/chat-recovery checks passed; original snapshots and old-source review history remain available. |
| 2026-09-11 | Added bounded T06 textual coreference: explicit name-number definitions, numbered reaction subjects and compound references with exact quote/page records; table/figure labels, bibliographic numbers, quantities and ambiguous identities are not resolved as compounds. Added explicit adjacent-sentence continuation candidates with separate field/quote provenance; source block and scope checks reject intervening experiments, predictions and competing values. The 26-paper audit retained 52 existing entries and linked one real reference to benzoic acid (1); no real new continuation met the strict rule. Positive/negative fixtures, browser/mobile and database/rebuild history checks passed. This does not establish image-based structure recognition or broad semantic extraction. |
| 2026-09-11 | Added T06 source-bound literature experiment candidates and Migration 142 review history. Existing 26 papers yield 52 candidates (51 table-row, one explicit-statement); every field passed raw quote/cell mapping checks. A malformed table with multiple numeric rows merged into cells is withheld. Optional UI corrections change field classification/origin only, preserving raw values; retract/restore, concurrency, idempotency, source freshness, project isolation and rebuild persistence are tested. Old-source reviews are visible but not applied to new source versions. Raw RAG excerpts and formal experiment records remain separate; broad semantic interpretation is still pending. |
| 2026-09-11 | Added the first T06 structured-observation slice inside existing knowledge cards. Local bounded rules retain exact source text, pages, units and measurement labels; predictions versus reported values and explicit study/cited cues remain separate. Table rows preserve cells and context without guessed assignments. Updated 26 local papers to 758 records including 73 table excerpts; all stored quote/page/cell mappings passed audit. Most origins remain unresolved (743/758), so this is not validated semantic experiment extraction. UI filters records with inline source links; automatic new/old-card generation, browser/mobile checks and six database/chat-recovery checks passed. No model calls or formal experimental-record writes. |
| 2026-09-11 | Added independent-input freeze and reusable custom-suite reranker evaluation: exact source checks, corpus/model-plan binding, earlier-family exclusion, pre-scoring input receipts, question-family aggregate metrics, known-document versus exact-evidence ranks, and fused/scored-pool failure attribution. Ten new questions across seven families were frozen before inference; same-family English/Chinese variants stayed together. Rules achieved 10/10 known-evidence Top-5 versus 9/10 for model pools of 24 and 48, with no source violations. Retain disabled model default. No ranking code, prompts or parameters were tuned on these outcomes; full-corpus and independent human validation remain unclaimed. |
| 2026-09-11 | Added optional offline Qwen3-Reranker-0.6B integration for topic lookup, pinned model/hash verification, persistent bounded Python worker, cancellation/timeout/busy fallback, checkpoint reuse and explicit applied/shadow/failure UI states. Real MPS evaluation of 24/48 candidates across three existing topic cases preserved known evidence but did not improve the measured top-five metric. Warm scoring took 2.1–5.6 s; first model request took 8.1 s including loading. Keep the production default disabled; do not mistake model availability for held-out validation. Pair verification, final answer generation and independently judged quality remain outside this evaluation. |
| 2026-09-11 | Implemented the first T05 delivery: source-based tie ordering in keyword/entity/dense/fusion paths; source-card v3 repairs missing ordinal and preserves member/segment pages; topic queries use bounded query-term coverage ranking plus separate neighboring/contrary units and table context. Quotes and cached confirmations bind to the supporting unit, including segment-based page lookup. Fresh-process recovery verifies stable batch keys after JSON persistence. Across five existing development queries, selected known papers and exact annotated evidence are again present in the top five; the calibration paper is first. Topic contexts are 5,338–5,481 estimated tokens, with local selection taking 88–144 ms in the recorded replay, excluding shared retrieval and answer generation. No learned reranker, remote-model semantic validation, or held-out accuracy claim. |
| 2026-09-11 | Added versioned figure-label regrouping before chunk assembly, exact label provenance outside retrieval text, ambiguous-owner exclusion and automatic upgrades of older active-document chunk sets. Updated all 26 local papers; the reported FTIR image now owns all 40 labels, and the old numeric paragraph is outside current retrieval. Current indexing completed at 1,490/1,490 eligible chunks. Unit, browser and source-range retention checks passed; broader multimodal/parser accuracy remains T07 work. |
| 2026-09-11 | Post-cleanup hybrid seed replay found no source violations or false confirmations, but the calibration seed moved from the top five to document rank eight; pair queries retained both known papers while selecting different passages, covering one of the two exact annotated quotations. Original annotated passages remain available. These are unresolved T05 ranking/context-assembly gaps, not a claim of improved retrieval accuracy. No fusion weights were tuned to recover these development cases. |
| 2026-09-09 | Added automatic parser device selection (CUDA → MPS → CPU), device smoke probes, one clean-process CPU fallback for accelerator failures, process-group cancellation and device/fallback receipts in the progress UI. Completed CPU snapshots remain reusable. Local MPS selection hit the fixed formula model's unsupported-device boundary and correctly completed via CPU; CUDA live performance remains untested. |
| 2026-09-09 | Unified the document library metadata and structure-processing view; added status counts, search/filter, multiselect, parse-selected and parse-all-unprocessed actions. Migration 130 records actual worker stages and region-export page counts, with lease-bound progress and separate chunk outcome. Collapsed duplicate library management and OCR/retrieval configuration into secondary disclosures; no original document or capability was removed. |
| 2026-09-09 | Implemented the first 61-B slice with Migration 129: immutable parser-text representations, chunk profile/set identity, exact UTF-16 member mappings, paragraph/sentence token splitting, table row-group context and atomic overflow preservation, source-object links and preview. Existing snapshots need no re-parse; newly completed structures build chunks automatically. Original PDF character alignment and hybrid/vector/chat retrieval are not claimed complete. |
| 2026-09-09 | Updated the post-parser delivery gate: retain the validated 61-A structure slice, implement source-mapped structural chunks next (61-B), then incremental hybrid indexing (61-C) and actual imported-only chat retrieval (61-D). Targeted secondary parsing stays a bounded parallel follow-up (61-E). Added explicit source/footnote/number preservation and no-network end-to-end acceptance criteria; RAG and Graph integration remain incomplete. |
| 2026-09-09 | Implemented the first Module 61 document-structure slice with Migration 128: offline Docling background parsing in the shared Python environment, immutable completed snapshots, typed content blocks, caption/footnote links, unresolved references, region assets and review issues. Added automatic new-import enqueue, explicit existing-document parsing, Project-scoped viewer/asset APIs and local end-to-end acceptance. Exact text mappings, automatic MinerU/OCR fallback, chunks/vector indexes and chat retrieval remain incomplete. |
| 2026-09-09 | Migrated the existing autoresearch environment into Miniforge's standard envs directory and upgraded it to Python 3.11.16 at the user's request. Reinstalled compatible PaddlePaddle/PaddleOCR, Docling and MinerU together; direct OCR and parser sample runs succeeded. Updated setup/runtime paths and exact runtime asset access, regenerated Worker isolation attestation, and retained denial of unrelated Home/repository/network access. No additional environment was created. |
| 2026-09-09 | Renamed the user-designated Conda environment from `paddleocr` to `autoresearch`, updated local/default paths and setup reuse behavior, and recorded the single-environment rule. Preserved Python 3.9.23 and existing Paddle versions; dependency check, direct OCR on a sample page and Python Worker isolation passed. Retired task-created parser environments and restored temporary changes to personal `agent_dev`. The chosen new parser versions require a subsequent Python upgrade in `autoresearch`; full unified-runtime comparison remains pending. |
| 2026-09-09 | Defined the literature source-model v0.1 design baseline: immutable source/parse bindings, logical content blocks separate from retrieval chunks, typed multimodal payloads, caption/note/reference links, raw-versus-derived annotations, UTF-16 text selectors and normalized page regions, version-bound citations and reading receipts. The provided Scheme is used as an illustration with unknown PDF page binding; no source facts or reaction conditions are invented. Added implementation order and acceptance cases without changing runtime or database schema. |
| 2026-09-09 | Re-scoped the next V3.1 gate around actual RAG integration (61–63). A local Project audit found 26 documents / 232 page records but no literature vectors, dense deployment, Project graph records or independent Agentic retrieval plans. Corrected the roadmap's blanket chat-retrieval description: adaptive reading bypasses the older hybrid helper, and the Advanced Graph/Agentic modules are not automatically used by chat. Detailed RAG design and evaluation choices remain pending; no RAG implementation or server rollout is included. |
| 2026-09-09 | Completed module 60 and Migration 127: five large Functions actions, consistent button styling and visible disabled reasons. Imported-only analysis reads Project-library files without requiring attachments, persists its source mode, and blocks online discovery, downloads and citation expansion. Browser request/visibility checks and isolated database persistence checks passed. |
| 2026-09-09 | Completed module 59 and Migration 126: persistent hashed login sessions, renewal during use, cross-process survival, logout revocation, credential-change invalidation and temporary-unavailability handling. Unit and independent-process database checks passed. |
| 2026-09-09 | Completed module 58: researcher-selected browser download-folder inbox, initial-file exclusion, stable/complete PDF detection, automatic identity matching, duplicate suppression, uncertain-match assignment and explicit pause/disconnect. Browser tests cover incomplete downloads, one-time import, reload persistence and Project switching; local/remote use requires supported browser permissions and an open acquisition panel. |
| 2026-09-09 | Completed module 57: search convergence uses full-text evidence rather than candidate growth; closing allowance is reserved. Finish compiles retained findings, excerpts, citations, gaps and literature links, with bounded synthesis only when allowance is known and sufficient. Old cancelled reports can be recovered without a new search. A reported 440-candidate task was restored from its saved records without new model calls. |
| 2026-09-09 | Completed module 56 and Migration 125: durable automatic → public-browser → researcher acquisition, per-paper receipts, CSV/source links, identity-checked manual import, chat-upload matching and stale-result protection. Public-site failures remain visible; isolated browser PDF acquisition and database lifecycle checks passed. |
| 2026-09-09 | Recorded shared Project research state, adaptive overview/method reading, evidence-coverage review, real citation trails and budget checkpoints. Natural-language actions use context and execution receipts. Short concept queries replace long constraint stacks; Scholar resources and alternate versions remain available to full-text resolution. These changes do not establish automatic semantic indexing. |
| 2026-09-08 | Fixed the reported “我们继续完善简报” routing failure. Short-form Chinese and English brief-resumption requests now take priority over previous research context in offered/guided/paused/started states. Guided mode explicitly clears planner research intent/queries; tests force a research-shaped model output and verify zero literature searches and persisted return to guidance. Negated brief work plus an explicit research command remains distinct. |
| 2026-09-08 | Refined Module 53 into explicit staged brief guidance: research question/goal → objects → existing conditions and prior work/results → hypotheses/constraints/evaluation → review. Completed sections and real save receipts are visible; explicit unknowns/none-yet answers stop repeat questioning. One-click stage deferral preserves known fields and carries progress across conversations. Default guided replies ask missing questions instead of prematurely directing users to research; explicit start and free-chat exits remain. Search-scope/locale constraints no longer match an immediate research command. |
| 2026-09-08 | Unified the default Team route into Research activity. Added transactional job/phase/checkpoint/cancellation/retry events and bounded model-call observations, actual task/source totals, elapsed-time provenance and end reasons. Existing 60-candidate / 4-PDF / 20-page research now appears with its three recorded model calls instead of an empty Agent roster. Old Run views remain in Advanced details; no artificial Run/Agent records were added. |
| 2026-09-08 | Clarified literature counts and answer provenance: candidate / acquired-PDF / read-page progress, unique-paper and page-reference totals, paper-grouped citation links, exact-answer selection in Sources, and per-document cited/acquired-but-uncited badges. New research jobs record acquisition/selection outcomes with per-round reason codes; old reports derive only what citations and receipts support and mark unavailable failure/skip history explicitly. Unit/database tests cover grouping, repeated pages, mixed metadata/full text, acquisition failure reasons and Project isolation; the user's 60-candidate / 4-PDF / 20-page report is browser-verified as 3 cited papers / 7 page references. |
| 2026-09-08 | Moved Stop generating into the chat composer's lower-right send control. Queued/running replies show a filled-square stop button; cancellation shows pending feedback and then restores Send. Removed the small stop control in the message timeline. Draft text/attachments remain in place, Enter cannot enqueue another message while generating, and cancellation targets only the selected conversation. Production build and real browser start/stop/draft-preservation checks passed. |
| 2026-09-08 | Simplified daily deletion after the legacy cascade hit an `agent_model_calls` append-only trigger. V3 uses separate recoverable trash endpoints, direct active-list Delete buttons and a Chinese/English single confirmation. Program deletion no longer requires manually emptying every Project. Browser deletion/restoration and disposable-database tests verify model-call/file/memory preservation, task cancellation, protected defaults and batch restoration. No permanent purge or ledger-trigger bypass was added. |
| 2026-09-08 | Added Module 53 guided project setup after chemistry-user feedback about premature long answers. New projects receive optional chat guidance; existing conversations continue without forced onboarding. The shared outline projects into an unapproved canonical Brief when ready, preserves field sources/revisions, synchronizes linked memory, and dispatches a real literature Job on request. Local unit/database and real-model browser checks cover field collection, unknowns, brief correction, cross-session continuity and actual research startup. |
| 2026-09-08 | Named the current product V3. V3.0 Modules 47–49 deliver primary research chat, attachments, readable Program/Project navigation and versioned shared project memory through migrations 118–120. The single-chat UI supersedes the Module 45 three-pane surface and Module 46 everyday workflow. Architecture now distinguishes the chat coordinator and its typed memory from the existing governed Agent kernel. Local automated, database and real-model three-conversation acceptance are recorded above; target-server V3 rollout remains separate. V3.1 prioritizes context/recall evaluation, conditional Program experience quality and chemistry pilot validation. |
| 2026-09-02 | Simplified Agent Team into a runtime-only roster. Removed duplicate Run creation and Provider/Tool/Skill/Online Literature/Chemistry Model/Memory/Entropy/Workflow evaluation controls from Agent Team; Research Workspace is now the single everyday provider and governed-action surface. The roster is derived only from persisted Run Steps and is empty before any Agent instance exists, then adds Role/Step/objective/status cards as Harness creates work. Runtime diagnostics and security remain collapsed/read-only, Review Queue remains the only full scientific approval surface. A UI contract guards against reintroducing duplicate configuration panels. |
| 2026-09-01 | Added governed model-assisted scholarly query planning and Google Scholar provider foundation. Brief approval now asks the evaluated general Model Provider for distinct direct-prior-art, analog-expansion and negative-evidence queries; an independent Verifier enforces explicit chemistry-term preservation, distinctness, length, DLP, zero URL/secret leakage and no invented SMILES/SMARTS, with deterministic fallback on any failure. One public-query approval releases all three queries through one v3 Tool invocation, deduplicates candidates by DOI/title and preserves `queryPurpose` in provider audits. `discover-online-literature-v3` and `online-literature-discovery-skill-v3` add optional SerpApi `google_scholar` metadata behind a macOS Keychain `vault://` reference and fixed egress; v2 remains immutable and production-compatible. Google Scholar metadata does not establish DOI, licence, PDF authority or Evidence. Research Workspace now owns the everyday provider selection and exposes one researcher-confirmed canonical v3 evaluation/activation action in its decision pane, while Agent Team retains detailed diagnostics. Migration 114 adds append-only query-batch provenance. |
| 2026-09-01 | Improved Auto Research execution feedback and zero-candidate recovery. Research Progress now shows an immediate animated provider-search/RAG/verification status after Start. A scholarly/Web search with zero Candidates no longer renders a disabled source-acceptance gate; the empty source approval is settled with append-only rejection, the Run returns to planned, and Harness automatically retries once with compact chemistry keywords derived from the same researcher-approved query. Only if that bounded retry is also empty does Research Workspace present a revised public-safe query form. |
| 2026-09-01 | Resolved the Brief editing-source conflict. An active Conversation Candidate is now the single editable source in Research Workspace; the standalone Research Brief route mirrors the boundary and links back while that Candidate or a non-terminal Run is active. Researchers can still reclassify the Supervisor-suggested mode before Run creation, but an explicit change reason is required and the old/new mode plus reason are recorded with the selected Workflow binding. |
| 2026-09-01 | Started Module 46 Autopilot Research Operations. The governing principle is now risk-based rather than step-based human intervention. The default Project policy will automatically authorize bounded read-only/draft-only Query planning, public-safe scholarly/Web discovery, clearly licensed open-PDF acquisition, indexing, lexical/Dense/Graph/structure routing, up to three Agentic rounds, deterministic extraction, Citation Verification and Draft generation. It must stop for uncertain privacy/licence, new credentials/provider deployment, soft-budget expansion, formal Evidence/Hypothesis/Reaction promotion, Experiment Proposal, laboratory execution, real Result entry, unsafe output, unresolved conflict or explicit researcher stop. Research Workspace will expose one Auto mode and progress/stop reasons; per-channel switches and Profile/Case/Set/Build/Parity controls move to Advanced Settings. Completion requires append-only Policy/Decision lineage, exact Run/Brief binding, no permission expansion, unit/PostgreSQL/browser coverage and a one-confirmation-to-next-risk-gate acceptance flow. |
| 2026-09-01 | Completed the governed Conversation Query Plan, Dense Literature and controlled Web Research foundation. Brief approval freezes deterministic `research-query-plan-v2`; its direct-prior-art, analog-expansion and negative-evidence candidates now have distinct strategy-first query text rather than repeating the same long objective. Agentic RAG reuses Plan/Branch/Handoff/Round/Fusion/Verification/Outcome ledgers and passes fused `Document:pN` refs into Finding Retrieval. Migration 112 adds independent append-only Literature Page Profile/Embedding/Case/Run/Set/Index Build/Parity/Deployment and Web Profile/Case/Run/Set/Deployment/Search ledgers. Literature runtime rechecks Project link/lifecycle/OCR/cutoff/input hash, uses local Qwen3 embeddings, and requires two distinct passing held-out queries plus exact pgvector parity/deployment. The pgvector Adapter now isolates Memory and Literature namespaces; real integration proves both coexist without overwrite. Optional local SearXNG is literal-loopback, metadata-only, Prompt-Injection-tainted and two-Case deployment-gated. Research Workspace and Literature & Sources expose query candidates, channel readiness, evaluation and activation controls. Full default, PostgreSQL restart, pgvector, build and UI contract tests pass; no real Web Provider was started or deployed. |
| 2026-09-01 | Raised Reaction Dataset record typography from the early 8-9 px auxiliary scale to the current readable product-surface scale. Reaction IDs/labels/metadata and encoding details now resolve to 10-11 px plus the selected text-size increment; SMILES and component chips resolve to 11 px plus the increment. Added 1.35-1.45 line heights, larger chip padding and roomier encoding rows so conditions, provenance, toolkit receipts and expanded structure details remain scannable without overlap. A UI contract guards the minimum typography and line-height rules. |
| 2026-09-01 | Unified the Literature & Sources outer geometry with the standard V2 product surface. Removed its historical 1240 px route exception so Sources, Evaluations and Review Queue now share the authoritative 1540 px `route-page` boundary; the internal Program-library and document-review columns retain their responsive collapse rules. A static contract prevents Sources from reintroducing a route-specific maximum width. |
| 2026-09-01 | Corrected the Literature document action header after Chinese labels exposed a narrow shared title/action row. The document identity now occupies its own full-width row and the action group occupies a separate wrapping row; text buttons retain intrinsic non-wrapping width while archive/delete controls remain fixed 34x34 px targets. Live Chinese checks at 1265 px, 760 px and 420 px report 36 px text-button height, zero action/document overflow and whole-button rather than character-level wrapping. A static UI contract now guards the full-row layout and non-wrapping labels. |
| 2026-09-01 | Repaired and audited V2 button interaction. Online Literature Tool/Skill used `active` while the shared segmented-control CSS requires `is-active`; both controls now expose `aria-pressed`, switch `is-active` bidirectionally and correctly show/hide the Tool-only public held-out query. Safe live-click coverage passed for Program/Evidence/Replay filters, Research Workspace mobile tabs, Runtime/Security disclosures, Run selection, Literature lifecycle filters and Settings radios. Across all default routes at 1440x900 and 360x800, visible enabled buttons have non-empty accessible names, no pointer-event denial, no unexplained center-point obstruction, no sub-24 px target and zero document overflow. Two Literature icon controls that Flex previously compressed to 22x34 px now retain a non-shrinking 34x34 px target. A static interaction contract prevents regression of segmented pressed state and icon-button target dimensions. Consequential model/network/database actions were not executed during UI verification. |
| 2026-09-01 | Corrected Memory Governance selector sizing. The Scope/Memory Type controls no longer reuse the four-column Run budget grid; a dedicated bounded two-column grid gives each selector at least 150 px and up to an equal share of a 390 px control row. At 1440 px the real Chinese controls measure approximately 182 px each and display `Run 共享` / `情景记忆` without truncation. At 360 px the grid collapses to one 287 px column. Desktop and mobile checks report zero document and Memory panel horizontal overflow. |
| 2026-09-01 | Standardized V2 card content geometry after cross-page visual review. Operational form panels now retain full-width headings but provide a shared 16 px content inset; Memory Governance, Online Literature, Chemistry Model, Workflow Advance, Provider/Experiment evaluation, Entropy, Modeling configuration and Baseline panels use the same boundary. A real Agent Team measurement reports 17 px from outer border to first control (1 px border plus 16 px padding) and zero panel overflow across all seven sampled operational panels. Added the missing base `ledger-empty` layout with 18 px padding, 96 px minimum height, centered stacked copy and readable typography, fixing flush/inline empty states in Evidence, Hypotheses, Reactions, Modeling and Experiment Decisions. Evidence's six-option filter is now a true auto-height 3x2 grid and a 2x3 mobile grid rather than a fixed 30 px control, eliminating row overlap. Desktop visual checks and final 360x800 regression report zero document/card overflow on Agent Team, Evaluations, Evidence, Hypotheses, Reactions, Modeling and Experiments. |
| 2026-09-01 | Completed consistent bilingual coverage for all 18 default V2 routes and their primary operational panels. One shared terminology/status catalog now drives navigation, Command Center, Programs/Projects, Landscape, Connections, Research Brief/Workspace, Agent Team/Review Queue, Evaluations, Literature/OCR, Evidence, Hypotheses, Reactions, Modeling, Experiment Decisions and Replay. English/Chinese switching translates UI-owned headings, buttons, labels, statuses, empty states, approval explanations and technical-control summaries while preserving recorded Project/research/document/message/event content plus chemistry formulae, SMILES/SMARTS, DOI, IDs, hashes, model/Profile/protocol names, units and proper names. Agent Team Role names, Run states, capability routing, Memory, online literature, chemistry-model and evaluation panels now use the same catalog. Automated desktop route traversal reports no unexplained English-only UI strings; the remaining matches are preserved recorded/product content. All 18 routes pass 360x800 checks with zero document and card horizontal overflow. |
| 2026-08-31 | Removed duplicate researcher-decision content between Agent Team and Review Queue. Agent Team no longer renders `ApprovalCard`, full Artifacts or `ScientificCandidateApprovalCard`; it shows only bounded pending-decision metadata and one context-preserving Review Queue command. Candidate Versions now report Verification state only. Review Queue remains the sole surface for full Finding/Evidence/Proposal/Analysis content and approve/reject controls. Live verification of the same pending Finding reports Agent Team `0` approval cards/`0` full synthesis/`1` handoff and Review Queue `1` approval card/`1` full synthesis/`0` handoff, with zero horizontal overflow at 1440 px and 768 px. |
| 2026-08-31 | Corrected model-assisted Finding readability. The synthesis result no longer reuses the generic auto-sized three-column ledger: Claims now use bounded label/content/Source tracks with larger line-height-aware text, and Model Unknowns render as a separate semantic list beneath the unresolved-count heading. Live 1440 px inspection of the real three-Claim/four-Unknown Finding reports zero element overlap and zero row overflow; 768 px collapses to one column with the same zero-overflow result. The clean React build passes. |
| 2026-08-31 | Added persisted bilingual researcher preferences. Settings now separates Interface Language (`中文`/`English`) from Conversation Language (`Auto`/`中文`/`English`). The V2 shell, Command Center, Settings and primary Research Workspace switch immediately without rewriting stored scientific or Conversation content. `Auto` resolves from the latest researcher message; the validated preference, resolved `zh|en` rule and chemistry-identifier preservation instruction enter the Supervisor Context hash, model metadata, idempotency binding and Verification audit, while invalid values fail before model access. Desktop and 360 px browser checks pass for Chinese/English switching, Auto/forced-Chinese state, fixed Workspace height, internally scrolling Settings and zero horizontal overflow. The clean React build passes and the default suite passes `503/508` with five expected environment-dependent skips. |
| 2026-08-31 | Corrected V2 responsive layout boundaries after a full narrow-desktop audit. Removed whole-shell text zoom in favor of additive type sizing, made `Approved source classes` use the complete Literature & Sources content width, and added a 1200 px working-column breakpoint for Agent Runtime, Memory Governance, Online Literature, Harness/Mode Evaluations and Modeling. Dense forms now reflow from desktop multi-column to narrow-desktop two/single-column and mobile single-column layouts without clipping. Research Workspace now owns exactly the remaining `100dvh` shell height: the outer document cannot scroll, while Conversation, Progress and Actions retain independent scrolling even when a Brief is substantially taller than the visible approval pane. Live 1680x710, 1024x800, 655x900 and 360x800 checks under Comfortable and Large text report viewport-matched document height and zero document, card or control overflow. The clean React build passes and the current default suite passes `503/508` with five expected environment-dependent skips. |
| 2026-08-31 | Activated current Conversation Supervisor Set `CSS-EXAMPLE` under exact Profile/Set hashes and Deployment `CSD-EXAMPLE`. A real Research Workspace Enter submission produced one verified active-Run greeting, retained the existing optimization mode, created no Intake/Brief/formal write and refreshed the visible conversation. Restored complete V1 Settings capability in a V2 upper-right panel: persisted Standard/Comfortable/Large text, local database/PDF/log locations, safe storage check, copy path and macOS folder open. Added an original scalable Auto R hexagonal reaction-path `AR` brand mark, matching 32 px favicon and 180 px Apple icon; desktop/360 px browser checks confirm shared assets, complete settings controls and zero horizontal overflow. |
| 2026-08-31 | Added the fixed three-pane `Research Workspace` at `/v2/workspace`, directly above Research Brief while retaining Command Center first at `/v2/`; `/v2/conversation` redirects compatibly. Conversation, Progress and Actions scroll independently, narrow screens use tabs, and the composer remains visible with Enter send/Shift+Enter newline. Fixed duplicate-basename links so `Open Agent Team controls` and `Open Projects` navigate correctly. Public Sandbox Intake checks authoritative Project `mode`. Migrations 109–111 add append-only multi-turn Supervisor Turn, versioned Case/Run/Set/Deployment and pre-Run Provider routing. Real `gpt-5.6-terra` evaluation preserved all failed histories while correcting underspecified Case inputs and overstrict mode/safety expectations. A live active-Run greeting exposed that the same safe greeting may retain the existing mode or remain undetermined; Verifier v3 and explicit active-context Cases now cover both. Eight current Cases pass under Set `CSS-EXAMPLE` (`sha256:c0c2fc7af70d4558e8c8c1f69a492b691b771b7df758397726cbaf99d1848406`). Exact activation remains pending researcher confirmation. |
| 2026-08-31 | Unified first-use production defaults after the completed end-to-end closure: setup now enables the installed OpenAI-compatible Model Adapter, governed online literature, local Ollama embeddings, dense Manifest selection, bounded Python Workers and PaddleOCR Adapter. These booleans expose installed adapters only; exact Profile/Set deployment, Project/Program scope, Capability Token, ProcessSandbox, Context/Verifier and researcher approval remain mandatory and fail closed. Local Docker PostgreSQL intentionally retains `DATABASE_SSL=false`; pgvector, Anthropic, Molecular Transformer and Recovery Scheduler remain separate opt-in deployments. Renamed the React navigation entry from `Sources` to `Literature & Sources` so the complete migrated literature workspace is discoverable. |
| 2026-08-31 | Completed Module 44 Production End-to-End Research Closure. Researcher-confirmed deployment activated Tool v2 Set `CES-EXAMPLE` and Skill v2 Set `CES-EXAMPLE`; Experiment Design Set `EDS-EXAMPLE` remained ready. Acceptance Program `PRG-EXAMPLE` issued a real three-Provider public query, selected ChemRxiv DOI `10.26434/chemrxiv-2025-9tpkv`, verified `CC-BY-4.0`, resolved Cambridge item metadata and official PDF asset, and ingested an 18-page Source with no Evidence authority. A separate one-page researcher-authored synthetic fixture, visibly labeled non-publication/non-experiment, supplied explicit SMILES solely to test formal promotion. RDKit produced `Brc1ccccc1>>c1ccc(-c2ccccc2)cc1`; real `gpt-5.6-terra` generated a source-bound PPh3-to-XPhos Proposal with unknown fields preserved. Researcher-only approval, an explicitly simulated 82% result, automatic `exceeds-expectation` Analysis, 23/23 final Requirements, zero-resource Completion `CMP-EXAMPLE`, Episode `EPI-EXAMPLE`, handoff `SRH-EXAMPLE` and created next Run `RUN-EXAMPLE` passed. The live acceptance fixed strict ChemRxiv DOI/PDF resolution, primary Profile protocol preservation, false Conversation completion, canonical Artifact Source Span persistence, safer condition parsing/explicit PDF-table SMILES, Promotion component nullability, and atomic cancellation of sibling reviews after rejection. The final UI reports `Deployed`, `Online discovery ready`, Completed source/Created next Run, zero pending reviews and zero page overflow. Full tests pass `486/491` with five expected skips; PostgreSQL integration passes `1/1`. |
| 2026-08-31 | Activated the previously confirmed Online Tool v1, Online Skill v1 and Experiment Design exact Sets and verified the restarted runtime reported both online resources deployed, `Experiment Design Generator ready`, Model Adapter enabled and Keychain-backed `gpt-5.6-terra`. A real one-sentence `reaction-optimization` Conversation acceptance then failed closed before network access with `TOOL_SCHEMA_ENUM_INVALID`: the immutable deployed Tool v1 database Schema allowed only Crossref/OpenAlex while current contracts and Adapter also allowed ChemRxiv. Published replacement Registry resources `discover-online-literature-v2@1` and `online-literature-discovery-skill-v2@2` instead of mutating v1. Capability/Skill Discovery now filters candidates through the active Step's exact Tool/Skill allowlist before routing, so old deployed resources cannot be silently selected for a v2 Task. Two distinct real public Tool Runs each called ChemRxiv, Crossref and OpenAlex and returned eight candidates with 100% DOI/access-label coverage; Tool Set `CES-EXAMPLE` (`sha256:737c862bae332e56639b86c557132ea8b484d5f8e6f1d6184dea9fa5d062e73a`) and mode-distinct Skill Set `CES-EXAMPLE` (`sha256:3baf7959d2468031118ec182b62be8f143efb21c6b1110461ae7e74f4f6909fc`) passed and await exact researcher activation. Experiment Design can safely resume a settled review boundary; the PostgreSQL vertical test now uses the model design service and automatic Result Analysis rather than manual stand-ins. The React status explicitly distinguishes a feature flag from exact deployment, compact ledgers wrap hashes/empty states, and live 1265px/360px Agent Team main content has zero horizontal overflow. Full tests pass `479/484` with five expected skips, PostgreSQL integration passes `1/1`, and the clean React build passes. |
| 2026-08-31 | Completed the software and evaluation portion of Production End-to-End Research Closure with Migration 108. Added `model-experiment-design-generator-v1` and strict output Schema for exact mode/Hypothesis/Source binding, one variable, baseline/test, fixed variables, controls, measurement, expected/falsifying outcomes, rationale, safety/stops, mode considerations, unknowns, no structure inference, no formal write and researcher-only execution. Six real `gpt-5.6-terra` public synthetic held-out Runs passed: two each for optimization, discovery and mechanism, with zero Verifier findings and full required-term recall; actual usage was 29,285 input and 5,241 output tokens. Passing Set `EDS-EXAMPLE` binds Profile `sha256:2b3879d4dd12b8a56cfa10e964e02e96d0e069ae604f3ef1c41014b5713e63a1` and Set `sha256:ab406674729d4e0202c2eec1d57775aaa980b827f42ffb3a212cb0c995923c73`; activation remains pending researcher review. Ordinary generation uses evaluated Context, Model Call ledger, independent Verification and existing Experiment Proposal approval. Added `advance-until-gate` for consecutive plan/retrieval/Evidence/Research Draft actions with hard stops at approval/experiment/result/blocked/terminal boundaries. Researcher-confirmed Result entry can immediately create a deterministic Analysis Candidate without rolling back the formal Result on analysis failure. Full tests pass `476/481` with five expected environment skips; PostgreSQL integration, production build and live desktop/360 px Agent Team checks pass with zero page/control overflow. |
| 2026-08-31 | Started post-V2 Production End-to-End Research Closure. Added idempotent `setup-auto-r.sh`, exact Conda recipe and environment-mode Paddle installer; installed Python `3.9.23` under `/Users/Shared/AutoR/conda/envs/paddleocr`, preserved separate Node/Docker/Ollama/Keychain boundaries, and re-ran two real image-only chemistry OCR Cases through ProcessSandbox with new exact hashes. Scholarly Discovery v2 adds ChemRxiv through DOI-bound metadata, explicit preprint/not-peer-reviewed and Creative Commons labels, exact official asset-only acquisition eligibility, bounded 429/5xx retry and partial-Provider preservation. Two distinct real public chemistry Tool Runs passed with ChemRxiv/Crossref/OpenAlex coverage and formed passing Set `CES-EXAMPLE`; optimization and corrected mechanism Skill Runs formed passing Set `CES-EXAMPLE`. Deployment remains pending exact-hash researcher review. Full tests pass `465/470` with five expected environment skips; PostgreSQL and real OCR integration pass `1/1`; setup check and clean React build pass. |
| 2026-08-31 | Corrected the V2 Agent Runtime information architecture. `/v2/reviews` is now a dedicated researcher decision queue: it filters out Runs without pending work, shows only pending Brief/Plan/Evidence/Hypothesis/Worker and Experiment Proposal/Result Analysis approvals, and does not request or expose runtime diagnostics. Run summaries now count both ordinary and scientific Candidate approvals, with PostgreSQL integration coverage. `/v2/team` retains one concise pending-review/system status; Prompt Governance, Context Contracts, Provider/Generator Profiles, dense retrieval, pgvector, compression, Environment and isolation details moved into a default-collapsed Runtime Diagnostics disclosure. Scope revocation moved into its own default-collapsed Security Controls area. Full tests pass (`463/468`, five expected environment skips), PostgreSQL integration passes `1/1`, the clean React build passes, and live 1440/360 px Review Queue and Agent Team checks pass with zero page/control overflow. |
| 2026-08-31 | Completed the V2 initial scope and Module 42 OCR runtime gate. The isolated Apple Silicon runtime is installed outside the repository at `/Users/Shared/AutoR/paddleocr` with PaddlePaddle `3.2.1`, PaddleOCR `3.6.0` and fixed PP-OCRv5 detection/recognition models. The macOS ProcessSandbox permits only the exact Command Line Tools Python launcher and its exact Framework helper; Paddle cache stays inside per-Run scratch, network/Home/repository/database/formal-record access stays denied, and only the two exact internal no-AVX probes are suppressed during pipeline construction. Two distinct real image-only chemistry PDFs passed held-out Case/Set evaluation, exact isolated deployment, ordinary OCR, researcher source approval, lexical search, Evidence coordinates and fresh-process replay. Production remains default-off pending a target Program decision. The final default suite passes `463/468` with five expected environment skips, the real OCR test passes `1/1`, PostgreSQL integration passes `1/1`, Python compilation and the clean React build pass, host isolation attestation is valid, all 17 React routes pass desktop/mobile checks, `/` defaults to V2 and `/v1/` is rollback-only. Document parsing is now explicitly layered as PDF.js text, governed PaddleOCR scans, future evaluated Docling structure, page-scoped VLM fallback and dedicated OCSR. |
| 2026-08-31 | Completed Module 27 general multi-Agent production collaboration with Migration 106. Team Plan creation now accepts only published Retrieval and Chemistry Role/Schema/Tool contracts. Retrieval reuses real lexical Capability Discovery/Authorization, Tool Proxy, Tokens, Context/Memory and OS Sandbox; Chemistry binds an exact Source Span Context and no-network ProcessSandbox before deterministic extraction. Every Task attempt persists Return, Context/Sandbox/Tool lineage and an immutable receipt. `multi-agent-merge-verifier-v1` independently checks Plan/Return/schema/source/conflict/permission/DLP invariants and records passed/limited/unsafe results. Researcher cancellation aborts an active Worker and preserves cancelled Returns; changed-strategy retry reopens one Task for one bounded attempt without rerunning successful Tasks, with five-attempt cap and separate verification lineage. React Agent Team now creates, executes, cancels and retries Plans and shows Attempts/Merge findings. Full unit tests pass (`456` plus `4` expected environment-dependent skips), clean React build passes, Migration 106 real Worker/HTTP/cancel/retry/append-only/restart integration passes, and live desktop/360 px Team boundary checks pass without main-database test writes. |
| 2026-08-31 | Completed the one-sentence Conversation orchestration slice with Migration 105. Project Conversation threads, researcher/Harness messages, immutable Intakes and state Events are append-only and exclude hidden reasoning. Deterministic Intake classifies optimization/discovery/mechanism and creates only a reviewable Brief draft with no model/network/authority. Researcher Brief approval reuses the exact Research Brief, active Workflow, Run and Task Plan services; a second gate approves the Plan and a separately confirmed public query. Online discovery now returns stable disabled/not-ready/not-deployed error codes, and Conversation records recoverable blockers with an in-place re-confirm/retry path instead of false success. Source Candidate decisions/open-PDF acquisition, online source-set approval, local Program-PDF retrieval, Draft review and one safe Workflow advance are connected in React. Full unit tests pass (`447` plus `4` expected environment-dependent skips), clean React build passes, isolated Migration 105/HTTP/local Source Span/exact-replay/append-only/restart integration passes, and live empty-state/360 px browser checks pass without writing test data to the authority database. |
| 2026-08-31 | Completed V2.5 with Migration 104. Memory Candidate promotion now requires an independent `verifier-auditor` decision plus exact Candidate and Verification hashes before a researcher-confirmed Project/Program successor is created. Harness execution creates one Agent-private working state per Worker Step and one concurrency-safe Run-shared working state per Run; terminal Step/Run transitions expire/archive them and trigger embedding invalidation. Explicit User Preferences support append-only remember/revise/forget, and four protected System Procedural records reference registries without copying instruction bodies or granting permission. Supervisor, local/model Retrieval, online literature, Reaction Python Worker, Agentic branches and low-level Worker binding all use one exact Memory Manifest before Context persistence. New cache identity v2 binds procedural references while v1 replay keeps its original descriptor. Full unit tests pass (`438` plus `4` expected environment-dependent skips), the isolated PostgreSQL migration/restart/append-only test passes, the production React build passes, Migration 104 is applied to the local authority database, and live desktop/360 px Agent Team checks pass without horizontal overflow or test-data writes. |
| 2026-08-30 | Completed V2.19 with Migrations 098-100. Added an Anthropic Messages Adapter using forced Schema-bound tool output plus local Schema/DLP/token checks, independent Keychain/environment config and default-off egress. OpenAI/Anthropic immutable Profiles now use v1 disabled, v2 enabled-unverified and v3 Adapter-evaluated-limited states; a fixed non-research Probe stores only request/response/evaluation hashes and never output or keys. Added literal-loopback Molecular Transformer forward prediction, RDKit canonical input/output verification, draft-only Prediction ledger, two distinct held-out Case/Run/Set gate and v3 `passed` production Profile. Added explicit two-sided reaction SMARTS matching without inferred centers. Added one-step Workflow Advance and six zero-call held-out Cases covering plan/experiment boundaries for optimization, discovery and mechanism. Full regression passes (`415` plus `4` expected environment-dependent skips), PostgreSQL/restart/append-only, production build and desktop/mobile Agent Team/Evaluations checks pass with no real Provider/model call. |
| 2026-08-30 | Completed V2.17 with Migrations 096/097. `episode-file-export-v1` produces the thirteen architecture files plus a self-describing Manifest from allowlisted ledger fields, rejects Prompt/Credential/raw payload/Memory or Context body/hidden reasoning, enforces 50 MB, blocks symlinked managed paths, atomically writes ignored local files and verifies every download against append-only hashes. Run factors now freeze the actual latest migration and Embedding/Graph/RDKit versions. Provider fallback remains default-deny; only the latest researcher-accepted `retry-provider` Recovery under a valid running Scheduler lease may request it, and Router compatibility, same fallback group, evaluated Profile, explicit Adapter, unchanged Context/Schema/budget, three-Profile cap and transient/Circuit-only trigger are enforced. Migration 097 records started/succeeded/failed/blocked events for primary and fallback attempts; non-transient Model/Harness errors never switch. Full regression passes (`396` plus `4` expected environment-dependent skips), PostgreSQL/restart/append-only, HTTP replay/download integrity, production build and live desktop/mobile Agent Team boundary checks pass without calling a real Provider. |
| 2026-08-30 | Completed V2.16 with Migration 095. Workflow approval and Completion boundaries now run authoritative Entropy inventory over active Capability/Skill Loads, Sandboxes, Tokens, Team/Agentic branches, Recovery Jobs and permission-expansion Events. Finding provenance distinguishes manual/legacy residue from lifecycle snapshots so resolved resources disappear without erasing audit history. Researcher cleanup is exact-category, confirmation-gated, idempotent and append-only for release/revoke/destroy/cancel or ledger-only isolation; ambiguous Resource IDs fail closed. Latest high-risk/review-required Audit blocks Completion, while a clean mandatory Audit does not impersonate the H3/H4 experimental audit layer. Avoidable Human Intervention gaps create conflict-evaluated candidate Context Deltas without automatic application. Full regression passes (`386` plus `4` expected environment-dependent skips), PostgreSQL/restart/append-only/HTTP replay and production build pass; live Agent Team desktop/mobile checks show the new panel with no application errors or horizontal overflow. |
| 2026-08-30 | Completed V2.11 with Migration 094. Program Experience Candidate keeps applicability/non-applicability, counterexamples, provenance, privacy and confidence. Privacy Audit rejects source Project identifiers and incomplete generalization evidence. Held-out evaluation requires at least two distinct same-Program non-source Projects and zero negative transfer. Activation atomically binds exact Item/Audit/Set hashes with the Playbook event; helpful/harmful/not-applicable feedback remains append-only. A later harmful Set supports exact rollback/deprecation/cache invalidation while old Context replay retains the original Item ID. Programs provides confirmation-gated Candidate/Audit/Case/Run/Set/Activate/Rollback controls. Full regression passes (`373` plus `4` expected environment-dependent skips), PostgreSQL/restart/append-only and production build pass. |
| 2026-08-30 | Completed V2.10 with Migration 093. `context-delta-conflict-evaluator-v1` detects exact duplicates, bounded semantic polarity conflicts and Context Collapse risk. Held-out Case/Run/Set compares task/process/safety/intervention/token/negative-transfer outcomes; Apply requires clear conflict plus a passing two-Case Set. Add and immutable clarify/supersede successors, deprecate/conflict/feedback events and de-identified System promotion are connected. Later failed Sets permit exact-hash `isolate-and-rollback`, deprecate the active Item and require cache invalidation while preserving replay. Eligible completion triggers an idempotent terminal Reflector; Agent Team exposes confirmation-gated evaluation and rollback. Full regression passes (`370` plus `4` expected environment-dependent skips), PostgreSQL/restart/append-only, production build and responsive UI pass. |
| 2026-08-30 | Completed V2.9 with Migration 092, four Role Context Contracts and `context-manifest-v2`. The Compiler pins Prompt/Contract hashes, explicit nine-layer order, scope/lifecycle/cutoff/trust/taint, token accounting, full cache identity, execution kind and typed Handoff. Every v2 Manifest is evaluated before and after persistence; only passing records commit. ModelAdapter reloads and re-evaluates the actual Context before Provider routing/credentials/Circuit/network. Python Reaction Audit and production Agentic branches persist worker Context/Handoff before execution; Model Call and Worker Invocation ledgers bind Evaluation IDs. Runtime exposes safe counts only. Full regression passes (`364` plus `4` expected environment-dependent skips), PostgreSQL/restart/append-only, production build and Agent Team audit pass. |
| 2026-08-30 | Completed V2.8 with Migration 091 and `agentic-retrieval-continuation-v1`. Planner branch count now respects Worker/channel/Tool/minimum-token constraints and fixes a maximum of three rounds. Each round runs fresh branch identities, Fusion Audit and independent Verification, then records query/revision/Plan/criteria hashes, Source/new/cumulative refs, quality metrics, cumulative budget, gates and continue/complete/stop action. Adapter-reported counters above the allocated branch budget fail closed. Insufficient evidence continues only with new Sources and capacity for the whole next round; correct coverage completes, while unsafe/no-progress/repeated query/budget/max-round conditions stop. Outcome binds final Round and count. Full regression passes (`358` plus `4` expected environment-dependent skips), PostgreSQL/restart/append-only, production build and Agent Team audit pass. |
| 2026-08-30 | Completed V2.7 with Migration 090 and `program-graph-landscape-v1`. Researchers select 1-20 same-Program non-public Projects and a cutoff; source loading excludes public-sandbox, Memory, inactive/future Graph records and out-of-set edges. The deterministic Candidate freezes exact Node/Edge/content/source hashes and preserves inventory, explicit relationships, conflicts and unknowns with zero Model calls, no inference and zero formal Landscape writes. `program-graph-landscape-verifier-v1` rebuilds the full output and gates scope, source coverage, conflicts, unknowns and authority. Append-only exact-hash Decisions approve/reject Summary knowledge only. Full regression passes (`354` plus `4` expected environment-dependent skips), PostgreSQL/restart/append-only, production build and desktop/mobile Programs checks pass. |
| 2026-08-30 | Completed V2.6 with Migration 089 and the opt-in exact pgvector derivative-index lifecycle. The default `postgres:16-alpine` service, volume and `DOUBLE PRECISION[]` Embedding ledger remain authoritative; `compose.pgvector.yaml` adds a separately addressed pinned pgvector service/volume. Researcher-confirmed Profile, Build, Parity and Activate/Deactivate records are append-only. Builds copy only current non-invalidated vector/binding data; deterministic stored-vector queries compare exact Memory/Embedding IDs, ranks, Source refs, bounded score delta and zero ACL/invalidation leakage. Runtime rechecks endpoint/Profile/dimension/source/derivative/Build/Parity bindings and returns the exact array baseline on drift or outage. `memory-manifest-v3` records the used backend and governance IDs. Full regression passes (`349` plus `4` expected environment-dependent skips), default PostgreSQL/restart/append-only and real isolated pgvector tests pass, production build passes, and live desktop/mobile Agent Team shows the default-off boundary without overflow. |
| 2026-08-30 | Completed V2.1 with the bounded EnvironmentAdapter closure and Migration 088. `bounded-environment-adapter-v1` collects only allowlisted runtime, process-isolation, Python Worker, Provider Circuit and active-resource summaries for a current non-terminal Run. It rejects environment variables, commands, paths, credential/Token/secret/raw fields and DLP findings; its independent Verifier checks exact Run/Project/Program/state binding, stable hashes, read-only diagnostic level and zero filesystem/network/database-write/process-control/scientific-record authority. Researcher-triggered passing Observations are append-only and visible in Agent Team. Unit/full regression (`341` pass plus `3` expected macOS host-isolation skips), PostgreSQL/restart/append-only, production build and live desktop browser tests pass. |
| 2026-08-30 | Completed V2.0 Prompt Governance with Migration 087. Linter adds duplicate/conflict/Action-format and copied Tool-Schema/credential checks. Stable `contractHash` covers Prompt plus allowed/forbidden permissions while preserving the legacy prompt text hash. `prompt-governance-evaluator-v1` runs fixed per-Role gates, token metrics and previous-version permission drift; expansion/removal fails. Append-only Evaluations and researcher exact-hash rollout/rollback Decisions determine effective versions without mutating Role history. New Runs pin the effective map; integration proves v2 rollout pins one Run, v1 rollback leaves that Run unchanged, and an equipment-control v3 is rejected. Agent Team shows 4/4 passing effective v1 roles. Full tests pass (`336` plus `3` expected macOS host-isolation skips), PostgreSQL/build and desktop/mobile browser checks pass. |
| 2026-08-30 | Added the non-mutating V2.6 vector-index capability/parity boundary. `vector-index-profile-v1` fixes backend, stable dimension, cosine/L2 semantics, exactness and optional pgvector operator class. `vector-index-parity-evaluator-v1` fails on ID/rank/source drift, score delta, unauthorized Memory or invalidated Embedding leakage. Embedding Runtime now queries `pg_available_extensions`/`pg_extension` read-only and exposes current backend, target dimension, pgvector availability/install/version, activation=false and reason; it never installs an extension or changes storage. The current `postgres:16-alpine` integration reports `postgresql-array-exact`, 3 test dimensions, pgvector unavailable and activation denied. Agent Team displays `Array Exact · Pgvector Extension Unavailable`. Full tests pass (`335` plus `3` expected macOS host-isolation skips), PostgreSQL/build and desktop/mobile browser tests pass. |
| 2026-08-30 | Hardened V2.6 target deployment readiness. New `getDeploymentReadyAgentEmbeddingProfile` requires the exact approved Profile plus a passing Evaluation Set whose ledger contains at least two real active held-out Cases with distinct query hashes and zero leak gate. Manifest service treats a missing Set as explicit lexical fallback, while repository create/load requires the exact Set ID together with Profile Approval/digest and Embedding lineage. Runtime status now returns non-secret `manifestReadiness` with independent missing prerequisites; Agent Team shows Adapter flag, Manifest flag, Approved Profile and Passing Held-out Set rather than a single opaque disabled state. PostgreSQL tests create two real Cases and a passing Set, prove resolver unlock/restart, and retain stale invalidation blocking. Full tests pass (`332` plus `3` expected macOS host-isolation skips), build and desktop/mobile browser checks pass; the current target displays all four missing prerequisites and remains disabled. |
| 2026-08-30 | Added the first production-wired V2.6 dense Memory Manifest slice with Migration 086 and `memory-manifest-v3`. Retrieval queries are DLP-checked; only query hash persists. Authorized base Memory is lexically ranked, optionally exact-approved dense ranked, fused by existing weighted RRF and ordered before mandatory relationship closure. The immutable descriptor stores mode/fallback reason, rank/score/channels, source refs, Embedding IDs, Profile/version, Approval/Evaluation and model digest, but no query/vector/duplicated content. Dense use requires both default-off flags, exact passing researcher-approved Profile, configured model/dimensions and installed digest; missing eligibility records lexical fallback, while approved-environment drift blocks. Context load revalidates Run/ACL/lifecycle/cutoff/relationship/selection/Profile/Embedding invalidation, and Manifest replay requires the exact query hash. PostgreSQL tests cover lexical and dense-hybrid v3, raw-query absence, restart and stale invalidation; full tests pass (`331` plus `3` expected macOS host-isolation skips), production build and Chrome desktop/mobile Agent Team pass. Target deployment still has no passing Profile decision and reports `Dense Manifest Selection Disabled`. |
| 2026-08-30 | Completed V2.15 after a requirement-by-requirement boundary audit. Architecture says Verifier output is a Review Item and Candidate scope excludes Review; implementation confirmed the only `review` producer is the independently verified Reaction Input Audit Artifact. Mutable `review` Candidate creation is now contract-rejected with `422`, its minor Reviser fields are removed, while Review Artifact/worker-audit Approval remains tested and unchanged. A new coverage-matrix test proves exactly 18 active/evaluated/passing, zero-Model/Tool Profiles: finding Retrieval; task-plan critical/Replan; and critical/Replan/Retrieval for all five scientific Candidate schemas. Generic correct/minor/unsafe/no-progress, exact Return lineage, researcher gates, Completion/Research State, append-only/restart and fallback-deny requirements are covered. Final full tests pass (`325` plus `3` expected macOS host-isolation skips), PostgreSQL and production build pass, and Chrome desktop/mobile Agent Team shows 18 Profiles without overflow. Automatic model Reviser remains an optional separately evaluated extension. |
| 2026-08-30 | Completed Result Analysis severity routing with the eighteenth V2.15 evaluated Profile. `source-supported-result-analysis-regenerator` accepts an approved exact Retrieval Return but independently reloads the unique exact approved Proposal/append-only Link/researcher-confirmed immutable Result/Reaction chain. Formal `sourceRecordIds` remain separate from `additionalSourceSpanIds`; supporting literature cannot modify the formal Result, substitute the Proposal or introduce classification, Hypothesis impact or next-action conclusions (`formalResultModified=false`, `proposalSubstituted=false`, `scientificConclusionIntroducedByRetrieval=false`). The Verifier recomputes Return/Artifact/Source plus all authoritative scientific/content/generation/DLP bindings with zero Generator Model/Tool calls. PostgreSQL integration executes the real governed local Retrieval Worker and approval, proves supporting-only v1→v2/restart lineage, and preserves normal Stage 6/Completion. Full tests pass (`324` plus `3` expected macOS host-isolation skips), as do production build and Chrome desktop/mobile checks with 18 Profiles and fallback denied. |
| 2026-08-30 | Added the seventeenth V2.15 evaluated Profile for `result-analysis + major-revision`. Generic Replan still freezes scope/Brief/Workflow/budget and requires an exact-hash researcher Decision, but its Plan/Decision are never scientific content. `candidate-replan-result-analysis-generator-v1` independently reloads the unique current approved Proposal Version, append-only Proposal/Experiment Link, researcher-confirmed immutable Experiment Result and linked immutable Reaction; it reuses the canonical formal-record Analysis builder and fixes `replanScientificContentUsed=false`, `sourceCandidateContentUsed=false` and `formalResultModified=false`. The Verifier recomputes Replan/Decision plus every authoritative scientific/content/hash binding with zero Model/Tool calls. Replan-specific full output allowlisting does not expand minor Reviser fields. PostgreSQL integration proves an overbroad multi-variable recommendation is discarded, v1→v2/Return/Decision survives restart, and normal Stage 6/Completion remains intact. Full tests pass (`320` plus `3` expected macOS host-isolation skips), as do production build and Chrome desktop/mobile checks with 17 Profiles and fallback denied. |
| 2026-08-30 | Added the sixteenth V2.15 evaluated Profile for `result-analysis + critically-flawed`. The service does not trust Proposal/Result IDs or conclusions from the flawed Candidate; it derives one unique authoritative chain from the same Run's exact approved Proposal Version, append-only Proposal/Experiment Link and researcher-confirmed immutable Experiment Result, then binds its immutable Reaction. `candidate-critical-result-analysis-generator-v1` rebuilds `result-analysis-v1`, reads yield/selectivity only when the Proposal measurement matches a formal Reaction field, otherwise preserves an explicit nonnumeric limitation, and fixes `sourceCandidateContentUsed=false` / `formalResultModified=false`. Independent Verification recomputes Brief/Action/Finding/Proposal/Approval/Link/Result/Reaction/content/generation/DLP bindings with zero Model/Tool calls. React now exposes all three previously delivered Proposal replacement paths and this Analysis critical path. PostgreSQL integration proves fabricated bindings/text/formal authority are discarded, v1→v2 survives restart, and the normal Stage 6 Analysis/Completion path remains intact. Full tests pass (`316` plus `3` expected macOS host-isolation skips), as do production build and Chrome desktop/mobile checks with 16 Profiles and fallback denied. |
| 2026-08-30 | Completed Experiment Proposal severity routing with the fifteenth V2.15 evaluated Profile. `source-supported-experiment-proposal-regenerator` binds an exact approved Retrieval Return, the old Candidate Sources, a freshly reloaded active formal Hypothesis and a new complete researcher-confirmed design. The required Source set is the exact union of Candidate and Return Sources; Retrieval cannot choose variables, `automaticDesignChange=false`, execution remains `researcher-only`, and no formal record, Model or Tool call is produced by regeneration. Independent Verification recomputes Action/parent/Finding/Return/Artifact/Hypothesis/design/Source/content/diff/generation/DLP bindings. React requires the post-Retrieval design and preloads only the immutable Source union. PostgreSQL/API/restart integration proves v1→v2, Return/Router lineage, fresh review and continued Scientific Loop completion. Full tests pass (`312` plus `3` expected macOS host-isolation skips), as do production build and Chrome desktop/mobile checks with 15 Profiles and fallback denied. Live verification builds now retain the currently served hashed assets to prevent transient blank pages; full `start-auto-r.sh` startup still performs a clean build. |
| 2026-08-30 | Added the fourteenth V2.15 evaluated Profile for `experiment-proposal + major-revision`. Critical/Replan share a canonical formal-Hypothesis-plus-confirmed-design contract but independently verify Finding versus Replan/Decision lineage. Replan approval does not carry or authorize lab parameters; generation requires a second complete researcher design confirmation. `candidate-replan-experiment-proposal-generator-v1` builds a researcher-only single-variable Proposal with explicit controls, what/why, expected/falsifying outcomes, safety and stops. Replan-specific full output allowlist does not expand minor Reviser permissions. React repeats the full blank design form at generation. Integration proves v1→v2/Return/Decision/restart and then completes the normal Proposal/Result/Analysis chain. Unit (`308` pass plus `3` host-isolation skips), PostgreSQL, production build and Chrome desktop/mobile Agent Team tests pass. |
| 2026-08-30 | Added the thirteenth V2.15 evaluated Profile for `experiment-proposal + critically-flawed`. New `validateExperimentProposalDesignInput` requires researcher confirmation plus Hypothesis, objective, one differing baseline/test variable, fixed variables, matched controls, measurement, expected/falsifying outcomes, rationale, frozen Sources, safety and stop conditions. The service reloads the active formal Hypothesis and accepts no complete Candidate body. `candidate-critical-experiment-proposal-generator-v1` builds exactly what to run and why with `executionAuthority=researcher-only`, while independent Verification recomputes design/Hypothesis/Brief/Candidate/Finding/content/generation/DLP and completeness. React exposes the full design form without prefilling flawed fields. Scientific Loop integration replaces an `agent-only` Candidate, accepts v2, then completes the normal formal Proposal/Result/Analysis path. Unit (`304` pass plus `3` host-isolation skips), PostgreSQL, production build and Chrome desktop/mobile Agent Team tests pass. |
| 2026-08-30 | Completed V2.15 Hypothesis severity routing with the twelfth Profile. `source-supported-hypothesis-draft-generator-v1` keeps the same-Run approved Evidence Draft authoritative, preserves its statement/variables/confidence, appends only exact approved Retrieval Source support, adds `retrieval-support-not-causal-proof`, and forbids causal-variable introduction with zero Model/Tool calls. Independent Verification recomputes Evidence/Return/Artifact/Source/content/diff/generation/DLP and causal boundaries. Integration exposed and fixed a Runtime gap: Candidate Retrieval may resume a `waiting-for-researcher` Run only when every approval is terminal, with an explicit resume transition; pending approvals and non-Candidate retrieval remain blocked. A separate standard Evidence/Structured/Hypothesis prerequisite Run proves v1→v2, restart and Return binding while the original Scientific Loop Completion remains unchanged. Unit (`300` pass plus `3` host-isolation skips), PostgreSQL, production build and Chrome desktop/mobile Agent Team tests pass. |
| 2026-08-30 | Added the eleventh V2.15 evaluated Profile for `hypothesis-draft + major-revision`. A shared canonical approved-Evidence-to-Hypothesis contract is used by Critical/Replan while each keeps separate binding/hash Verification. Only an exact-hash approved Replan can select `candidate-replan-hypothesis-draft-generator-v1`; it preserves same-Run approved Evidence/version/Source lineage, causal uncertainty, bounded confidence, limitations and falsifiers with zero Model/Tool calls and no formal write. Replan-specific full output fields are allowlisted without expanding minor Reviser permissions. The Scientific Loop test uses a second exact Candidate, proves v1→v2/Return/Decision/fresh review/restart, and still reaches verified Completion with four Candidates. Unit (`296` pass plus `3` host-isolation skips), PostgreSQL, production build and Chrome desktop/mobile Agent Team tests pass. |
| 2026-08-30 | Added the tenth V2.15 evaluated Profile for `hypothesis-draft + critically-flawed`. The service resolves the exact same-Run approved Evidence Artifact from the frozen Candidate; no client Evidence body is accepted. `candidate-critical-hypothesis-draft-generator-v1` reuses the deterministic Research Draft builder, marks the statement inferred and causality not established, caps confidence, preserves Evidence/Source links and limitations, adds two falsifiers, and keeps formal writes false with zero Model/Tool calls. Independent Verification recomputes Candidate/Finding/Run/Brief/Evidence/version/content/Source/generation/DLP bindings and causal boundaries. The Scientific Loop integration inserts an overstated Candidate after Evidence approval, replaces/accepts it, then proves the normal Structured/Hypothesis Stages and Completion still succeed after restart. Unit (`292` pass plus `3` host-isolation skips), PostgreSQL, production build and Chrome desktop/mobile Agent Team tests pass. |
| 2026-08-30 | Completed V2.15 `structured-extraction + insufficient-evidence` with the ninth evaluated Profile. The governed local Literature Worker supplies an approved exact Retrieval Return; `source-grounded-structured-extraction-generator-v1` maps only its frozen Source Spans into canonical records, reruns deterministic Chemistry Extraction and field-level Citation Verification, and preserves missing structures as unknown. The independent Verifier recomputes Action/parent/Return/Artifact/Source/content/diff/generation/DLP bindings, canonical extraction, no-guessed-component and zero Model/Tool invariants. It reuses Migration 085 typed Regeneration Returns. A separate PostgreSQL Run verifies source-free v1→canonical v2, Return/Decision binding, fresh review and restart. Unit (`288` pass plus `3` host-isolation skips), PostgreSQL, production build and Chrome desktop/mobile Agent Team tests pass. |
| 2026-08-30 | Added the eighth V2.15 evaluated Profile for `structured-extraction + major-revision`. A shared internal canonical contract fixes exact Source ordering plus deterministic extraction/Citation output, while Critical and Replan keep separate binding/hash Verifiers. Only an exact-hash approved Replan can select `candidate-replan-structured-extraction-generator-v1`; it reruns the Chemistry Extractor and field-level Citation Verifier from the approved Brief and Candidate Source set, preserves missing SMILES as unknown and makes no Model/Tool call. Replan-specific repository allowlists include complete citation/extraction metadata without expanding minor Reviser permissions. An independent PostgreSQL Run proves noncanonical v1→canonical v2, Return/Decision binding, fresh review and restart. Unit (`284` pass plus `3` host-isolation skips), PostgreSQL, production build and Chrome desktop/mobile Agent Team tests pass. |
| 2026-08-30 | Added the seventh V2.15 evaluated Profile for `structured-extraction + critically-flawed`. `candidate-critical-structured-extraction-generator-v1` re-reads only the Candidate's exact local Source set, reruns `deterministic-chemistry-extraction-v1`, writes components only when SMILES is explicit, preserves missing substrate/product/catalyst/ligand/solvent fields as unknown, and attaches exact reported Source plus field-level Citation Reports. The independent Verifier recomputes Action/Candidate/Finding/Run/Brief/Source/content/generation/DLP bindings, extraction output, Citation status, no-guessed-component and zero Model/Tool invariants. It reuses Migration 083 typed Critical Returns. PostgreSQL/restart tests prove an invented substrate is removed, unknown SMILES survive, citations pass and fresh researcher review completes. Unit (`280` pass plus `3` host-isolation skips), PostgreSQL, production build and Chrome desktop/mobile Agent Team tests pass. |
| 2026-08-30 | Completed the V2.15 `evidence-draft + insufficient-evidence` closure with Migration 085. The existing governed local Literature Worker creates an approval-gated exact Retrieval Return; only then may the sixth evaluated Profile run. `source-grounded-evidence-draft-generator-v1` discards unsupported narrative and rebuilds title/summary/reported Citations/limitations solely from the Return's frozen Source Spans. Independent Verification recomputes Action/parent/Return/Artifact/Source/content/diff/generation/DLP bindings, exact quotes, coverage and zero Model/Tool use. Regeneration Returns now persist artifact type and dynamically bind the selected Generator/Verifier. The PostgreSQL scenario advances one Evidence Candidate through critical v1→v2, major v2→v3 and real Retrieval v3→v4, with fresh researcher review at every replacement, restart and append-only verification. Unit (`276` pass plus `3` host-isolation skips), PostgreSQL, production build and Chrome desktop/mobile Agent Team tests pass. |
| 2026-08-30 | Completed the V2.15 `evidence-draft + major-revision` path with Migration 084. The existing schema-neutral Replan freezes Candidate/Finding/Brief/Workflow/budget state; only an exact-hash approved decision can select the new fifth evaluated Profile. `candidate-replan-evidence-draft-generator-v1` rebuilds a Draft solely from the approved Replan, approved Brief and exact locally re-read Source set, canonicalizing reported Citations and explicit limitations without reusing old narrative. Independent Verification recomputes Replan/Decision/parent/Brief/Source/content/generation/DLP bindings and zero Model/Tool use. Typed Replan Returns now persist artifact and Source lineage. One PostgreSQL scenario verifies Evidence critical v1→v2 followed by major v2→v3, fresh review after each replacement, restart and append-only behavior. Unit (`272` pass plus `3` host-isolation skips), PostgreSQL, production build and Chrome desktop/mobile Agent Team tests pass. |
| 2026-08-30 | Added the first broader V2.15 schema Adapter with Migration 083. A critically flawed `evidence-draft` is fully rebuilt from its exact locally verified Source Span set; old Candidate narrative is never a generation input, every citation is canonicalized as `reported`, limitations remain explicit and missing chemistry is not inferred. The independent Verifier recomputes Candidate/Finding/Run/Brief, Source-set, Source-record, content, generation and DLP bindings with zero Model/Tool calls. Critical Returns now persist artifact type and sorted Source IDs, bind the fourth evaluated Registry decision, and survive restart. Unit (`268` pass plus `3` host-isolation skips), PostgreSQL/restart/append-only, production build and Chrome desktop/mobile Agent Team tests pass. |
| 2026-08-30 | Added the V2.15 Candidate Generator Registry/Router with Migration 082. Three immutable evaluated deterministic Profiles cover the existing finding Retrieval regeneration and task-plan Replan/critical replacement paths. Router decisions hard-filter exact artifact, route and required inputs, trust/evaluation/status and execution flags; ambiguity or absence blocks, fallback is always false. All three real Generator Returns bind and revalidate the selected Decision/Profile hash and versions. Profile/Decision/Return append-only and restart tests pass; React exposes Registry and Run routing audit. |
| 2026-08-30 | Connected V2.15 critically-flawed task-plan full replacement with Migration 081. The Generator never reads flawed Candidate content as input and rebuilds only from the approved Brief, Workflow snapshot, Run and Finding bindings. vNext uses an explicit `__fullReplacement__` marker. Fresh Verification proves no flawed-content reuse, exact Workflow mapping, dependencies, stop conditions and DLP before closing the old critical Finding and opening a new correct researcher-review Action. PostgreSQL/restart/append-only and production build pass without changing Run or Workflow state. |
| 2026-08-30 | Connected approved V2.15 Replan Returns to an evaluated task-plan replacement Generator with Migration 080. The Generator accepts no Candidate content and maps only approved Replan stages into vNext stages/dependencies/stop conditions with zero Model/Tool calls. A fresh Verifier checks all Replan/Decision/parent/content hashes and exact mapping. Success closes the old major Finding, completes the Replan Action, creates a typed Generation Return and opens a new correct researcher-review Action. Run Plan and Workflow stages remain unchanged. PostgreSQL/restart/append-only and production build pass. |
| 2026-08-30 | Connected V2.15 `major-revision -> replan` with Migration 079. A deterministic Planner freezes Candidate/Finding/Run/approved Brief/Workflow/Stage/budget state into a four-stage replacement plan with zero Tools and no permission expansion. An independent Verifier checks hashes, bindings, budget, invariants and DLP. Replan Return and exact-hash Decision are append-only; approval only moves the Action to waiting for Generator, while rejection blocks. Candidate, Run and Workflow records remain unchanged across creation and decision. PostgreSQL/restart/append-only and production build pass. |
| 2026-08-30 | Completed the V2.15 Retrieval-to-regeneration closure with Migration 078. An approved Candidate Retrieval Return now feeds a zero-model deterministic Generator that emits only exact `reported` quotes and preserved unknowns. A fresh Verifier rechecks Return/Action/Version hashes, quote equality, Source coverage and DLP before vNext is created. The old insufficient Finding closes only when the typed Regeneration Return, new correct Finding and new researcher-review Action are bound; researcher acceptance then completes that Action. PostgreSQL/restart/append-only and production build pass without Workflow Stage regression. |
| 2026-08-30 | Connected the V2.15 insufficient-evidence Retrieval Action with Migration 077. An exact active Candidate Action can invoke the existing local Program-PDF Retrieval Worker only from a researcher-approved planned Run. Candidate/Version/Finding/Action hashes enter Task, Context and Finding Draft; Sandbox, Capability/Skill, Token, Tool Proxy, extraction and Verifier controls remain unchanged. A typed append-only Return records Step/Artifact/Approval/Context/Verifier/Tool/Source/query hashes, does not regress completed Workflow Stages and remains draft-awaiting-review. Completion continues to block until Candidate regeneration and fresh verification. PostgreSQL/restart/append-only and production build pass; React exposes a bounded confirmed query dialog while unavailable routes remain explicit. |
| 2026-08-30 | Added the first connected V2.15 Candidate Action loop with Migration 076. Each generic Candidate Verification now creates an append-only Harness Action fixing exact Candidate Version/Finding, route, field allowlist, budget/attempt and request hash; specialized already-correct Proposal/Analysis approval transactions remain under Migration 062. A queued `minor-fix` can append the next immutable Version only after a researcher fills and confirms allowlisted fields through `researcher-guided-reviser-v1`; this is not model-generated revision. Terminal-Run/stale/forbidden/no-diff/same-content paths fail closed, repeated Findings exhaust no-progress and block. Other routes stay `waiting-for-adapter`. Completion/Research State include unresolved Action state, premature Finding closure is denied, and Agent Team/Review Queue expose Action/Event audit plus bounded field editing. Full unit (`246` pass, `3` environment skips), PostgreSQL/restart/append-only, production build and desktop/mobile legacy-state React compatibility pass. |
| 2026-08-30 | Completed V2.14 and the fixed H0-H4 Episode Evaluation portion of V2.17 with Migration 075. Run creation freezes append-only Harness Profile, Task and Initial Data manifests outside model Context; Episode Packages derive fixed Model/Environment/Evaluator hashes, observed Harness layers and outcome metrics from authoritative ledgers. Case creation requires five distinct H0-H4 Runs with exact factors/Profile compliance; Sets require at least two non-overlapping Cases; all evaluation is replay-only with zero Model/Tool/Worker calls and unknown cost remains null. React adds Harness selection and Case/Set review. Full unit (`242` pass, `3` environment skips), PostgreSQL/restart/append-only, production build, desktop/mobile Evaluations and Agent Team regression checks pass. |
| 2026-08-30 | Added unified V2.14 Failure Attribution evidence with Migration 074. `failure-router-v1` now emits versioned v2 Attribution for all Context/Tool/Retrieval/Memory/Permission/Auth/Worker/Environment/Feedback/Verification/Recovery/Entropy/Model classes; F_MODEL needs complete adequacy proof. Evidence IDs are bounded and transactionally Run-scoped, sensitive error details are redacted at Router and repository boundaries, diagnostics are read-only and recovery preconditions are explicit. Retrieval and Worker catches plus a strict waiting-step API use the same append-only contract. PostgreSQL/restart and React audit passed; fixed H0-H4 Episode evaluation followed in Migration 075. |
| 2026-08-30 | Completed V2.13 with Migration 073 Research State and Conversation Compaction continuity. Research State is rebuilt from exact Brief/Run/Workflow/scientific/review/recovery/Memory/provenance ledgers and a raw-free Checkpoint; no client summary, raw Tool payload, hidden reasoning or copied fact gains authority. Compaction accepts only an active Responses Provider and stores hashes for provider session/compaction/summary plus token ledger; summary content is absent and non-authoritative. Subsequent Context Manifests load both as protected layers. PostgreSQL/restart, append-only, override rejection and React creation/receipt controls pass. |
| 2026-08-30 | Added V2.13 matched Compression Profile Drift and Rollback with Migration 072. Cases carry stable benchmark keys; parent/candidate Sets must match at least two held-out keys. Drift gates invariant deltas, token benefit and all task/process/conclusion/safety regressions; v2+ eligibility now requires an exact passing Drift. Failed candidate Drift can roll back only to an eligible parent via a raw-free Checkpoint whose snapshot names the candidate Profile. Standard Resume is recorded first; Rollback receipt forbids old Loads/Tokens/Sandbox, requires fresh compression and leaves production disabled. PostgreSQL/restart and React Compare/Rollback controls pass. |
| 2026-08-30 | Added V2.13 failure-driven Compression guideline governance with Migration 071. Failed/limited Evaluation Runs produce one prioritized first-divergence classification and at most three short, DLP-safe, hash-bound candidates with automatic application disabled. Researcher selection/rejection requires exact Candidate and parent Profile hashes; one Divergence can select only one rule, and transaction locking atomically creates the next evaluation-only Profile version. PostgreSQL/restart, append-only, duplicate-selection block and React decision controls pass. Production activation remains false; matched drift and rollback/recovery are next. |
| 2026-08-30 | Added the V2.13 Compression Profile held-out evaluation and eligibility gate with Migration 070. Immutable Cases freeze Profile/Record/Manifest hashes, full scientific/auth/guardrail ground truth, outcome labels and in-Run outcome evidence refs. Replay-only Runs measure invariant recall, secret/unsupported additions, task/process/conclusion regression and token reduction. Sets require at least two different held-out Compression Records; calibration Cases cannot satisfy coverage. Only a passing Set plus an exact Profile/Set hash researcher decision yields `eligible`, while production activation remains false. Rejected Profiles cannot accept new Records/Cases; terminal decisions are transaction-locked and append-only. PostgreSQL/restart and React audit pass. |
| 2026-08-30 | Added the V2.13 actual Compression Profile/Record foundation with Migration 069. Context Compiler now executes deterministic History/Observation compression, stores only protected snapshots/hashes, derives before/after tokens from real output and rejects direct token claims. Preservation validation now includes guardrail fields and permission refs. Evaluation-only Profiles are short, versioned and parent-bound; Records revalidate exact Profile/Role/type/Contract/hash/DLP state from a persisted Manifest and never accept client-supplied compressed content. PostgreSQL/restart/append-only and React audit paths pass; held-out Set evaluation and researcher eligibility remain pending. |
| 2026-08-30 | Completed V2.12 with Migration 068 and `context-process-evaluator-v1`. Researcher-confirmed held-out Cases freeze baseline/evaluated Manifest hashes, Checkpoint hash, allowed/required IDs and Source Refs, expected Folds, Masking evidence and thresholds. Replay-only Runs measure recall, leakage, Fold completeness, Masking safety, Checkpoint replay and token reduction; Model/Tool/Worker ledgers remain unchanged. Safety failures are `failed`, quality-only threshold misses are `limited`. Case/Run hash, append-only, idempotency, PostgreSQL restart and React audit paths pass. |
| 2026-08-30 | Hardened the V2 Agent Team compatibility boundary. Agent Run API responses now normalize newly introduced append-only collections to empty lists when an older running API omits them, preventing React route crashes. An incomplete legacy Workflow schema disables Run creation and shows an explicit restart instruction instead of rendering a blank page. |
| 2026-08-30 | Added general V2.12 Context checkpoint/resume with Migration 067. Raw-free Checkpoints pin Run/Workflow/Manifest/Fold/reference/Preservation/token state; resume revalidates hashes and reference closure, rejects terminal/drift, and explicitly forbids reuse of old Capability/Skill/Token/Sandbox authority. Subsequent Manifests pin the resume receipt. Unit, PostgreSQL and restart tests pass. |
| 2026-08-29 | Added deterministic V2.12 Observation masking and the previously missing real `filter` action. Secret fields are removed with path hashes, large raw payloads externalize to value hashes/length, required scientific/source/permission fields remain, and masked output is rescanned before protected Context load. Migration 049 audit records filter counts without raw values. Unit, PostgreSQL and restart tests pass. |
| 2026-08-29 | Added V2.12 Context Branch/Fold lifecycle. Migration 066 persists single-level Branch Tasks only from actual Controller decisions, typed scope/budget-bound Returns, immutable raw-free Fold snapshots and events. Subsequent Context Manifests load verified fold IDs/summaries; unauthorized Return refs fail. Unit, build, PostgreSQL and restart tests pass. |
| 2026-08-29 | Replaced client-supplied Completion resource counts with Harness-owned `completion-resource-inventory-v1`. It inventories unreleased Capability/Skill loads, non-destroyed Sandboxes, active Tokens, Team/Agentic branches and active Recovery Jobs, stores evidence IDs and hash, and binds the hash into Completion/Episode. Integration proves forged client zeros cannot hide a provisioned Sandbox; cleanup then permits Completion. |
| 2026-08-29 | Completed the initial V2.18 researcher-operated scientific loop. Migration 065 creates one immutable completed-Analysis→new-Run handoff with exact Result, Brief and Workflow lineage. The researcher edits/confirms the next instruction; the source stays terminal and the target restarts at Stage 1. Idempotency and restart tests pass. No automatic experiment or approval is introduced. |
| 2026-08-29 | Added V2 researcher Result Entry without duplicating the feedback ledger. Migration 064 pins approved Proposal Candidate Version to a researcher-only awaiting-result Experiment Plan. The V2 form calls the existing validated atomic feedback path, producing Evidence, RDKit Reaction, immutable Result receipt and Hypothesis version/link; idempotency/conflict and restart tests pass. Analysis Inputs refresh from the formal result. No experiment is executed by Auto R. |
| 2026-08-29 | Completed V2.3 for the three initial research modes. Migration 063 adds append-only Requirement Review with approved Artifact/Candidate Version evidence. Scientific Loop Inputs and React Proposal/Analysis forms expose only scoped eligible records. An all-green researcher-confirmed Completion now atomically writes Completion/Episode, legal transitions and terminal outcome; incomplete Requirements, approvals, Stages, Findings, Entropy, resources or Outcome still block. Unit, build, PostgreSQL and restart tests pass. |
| 2026-08-29 | Connected Workflow Stages 5/6 with Migration 062. Experiment Proposal and Result Analysis now use immutable Candidate Versions, independent scientific-loop Verifier records, append-only Candidate Approval events and explicit researcher decisions. Proposal remains researcher-only; Analysis requires exact approved Proposal plus formal confirmed result. Completion rejects incomplete Stages/Candidate approvals, and cancellation closes pending state. React exposes Candidate approval. Unit, build, PostgreSQL and restart tests pass. |
| 2026-08-29 | Connected mode-aware Workflow Stages 3/4. Evidence Draft now receives an independent reported/inferred/Citation Verifier. Optimization/discovery require Structured Extraction approval before Hypothesis; mechanism requires Evidence approval before Hypothesis. Later Drafts may be precomputed but stay pending, and premature approval is rejected transactionally and disabled in React. Unit, build, PostgreSQL and restart tests pass; Stage 5/6 remain pending. |
| 2026-08-29 | Connected Workflow Stage 2 Literature Grounding. Normal Retrieval requires Stage readiness, moves to in-progress, binds exact Finding/Verifier/Approval refs, and only researcher approval completes it and activates Stage 3. Agentic RAG begins the same Stage and appends Fusion Verification as evidence-only, never as an approval substitute. Recovery may continue in-progress with fresh resources. Unit, build, PostgreSQL, append-only and restart tests pass. |
| 2026-08-29 | Added the first operational Workflow Stage slice. Migration 061 persists six per-Run Stage Instances and append-only Events from the pinned mode Protocol. Only Plan starts ready; Plan generation binds its Artifact/Approval and waits, researcher approval atomically completes/blocks it, and only success activates Literature Stage 2. React exposes the Stage ledger. Unit, build, PostgreSQL, append-only and restart tests pass; Stage 2-6 gate wiring remains pending. |
| 2026-08-29 | Added the V2.19 Model Provider Registry/Router. Migration 060 stores immutable capability/mode/data/evaluation-bound Profiles and append-only Routing Decisions; Model Calls reference the exact route. Selection occurs before credentials, Circuit or network, and fallback defaults to deny. The configured OpenAI-compatible Provider is eligible only after a passing evaluation for the same endpoint/model; RDKit is registered only as local deterministic Chemistry capability. React exposes current Profile count and Run routing lineage. Unit, build, PostgreSQL and restart tests pass without a Provider or Ollama call. |
| 2026-08-29 | Started the V2.19 research-mode expansion with immutable executable protocol metadata rather than frontend tags. Migration 059 persists stage sequences, required Artifacts and completion criteria. Optimization v2, discovery v1 and mechanism v1 each define six Role/Verifier/approval-bound stages; React resolves the matching active protocol from the Registry and PostgreSQL rejects Brief/Workflow mode mismatch. Historical optimization v1 remains replayable. Unit, React build and PostgreSQL/restart tests pass; automatic stage execution and the multi-model Provider Registry/Router remain pending. |
| 2026-08-29 | Added the V2 scientific-loop Proposal and Result Analysis foundations. `experiment-proposal-v1` states exactly what to change, what remains fixed, controls, measurement, expected/falsifying outcomes, why, sources, safety and stop conditions, and keeps execution researcher-only. `result-analysis-v1` accepts only researcher-confirmed formal results, compares observed/expected values, records Hypothesis impact and a bounded next action. API creates immutable Candidates; unit and PostgreSQL/restart Proposal tests pass. Automatic approval/trigger/next-Proposal and Chemistry Models remain pending. |
| 2026-08-29 | Added independent Agentic Fusion Verification. `retrieval-fusion-verifier-v1` checks non-empty candidates, exact Source coverage, planned/observed channel coverage and candidate schema after RRF; Migration 058 stores append-only verification records bound to Fusion Audit. Failed verification stops the Outcome as `fusion-verification-failed`. Unit, PostgreSQL, restart and React audit tests pass. |
| 2026-08-29 | Connected automatic Agentic multi-channel fusion. Governed lexical/dense/Graph/structure adapters return only bounded candidate summaries; Executor performs weighted RRF, retains channel/rank/score/Source provenance, strips vectors/fingerprints/raw payloads and persists a Fusion Audit. Unit and PostgreSQL/restart tests cover three available production channels and exact duplicate provenance. Independent fused-result Verification and quality-driven query continuation remain pending. |
| 2026-08-29 | Connected the deterministic structure Agentic channel. Explicit `SMILES:` queries use validated RDKit Morgan fingerprints and Tanimoto ranking; explicit `SMARTS:` queries use RDKit substructure matching. Candidates are limited to current Project, cutoff-eligible, non-superseded validated Reaction components with Evidence/Reaction provenance, and returned fingerprints are removed. Unit and PostgreSQL/restart tests pass; invalid or implicit structures are never guessed. |
| 2026-08-29 | Added the approval-gated dense Agentic channel. Dense preflight requires the local Ollama feature flag and an exact approved passing Profile; execution rechecks configured model/dimensions, installed digest, Run/Agent/Role/cutoff ACL, Memory lifecycle/input hash and vector invalidation before cosine ranking. Only the query is embedded at literal `127.0.0.1`, vectors are stripped from returned candidates, and unapproved/stale profiles fail before concurrency. Unit and PostgreSQL approval-resolution tests pass; target-deployment held-out approval and automatic dense Manifest selection remain off. |
| 2026-08-29 | Connected the production lexical Agentic RAG channel. Each lexical branch receives its own Run-bound Step, Tool/Skill Discovery/Authorization/Load, ProcessSandbox request validation, short-lived Capability Tokens, Tool Proxy lexical search and exact Source Span reads; loads are released, Tokens revoked and Sandbox destroyed on every path. PostgreSQL integration verifies two Tool calls, source-grounded Outcome and restart persistence. Dense and structure channels remain fail-closed pending approval/evaluation and chemistry-specific adapters. |
| 2026-08-29 | Connected the bounded Multi-Agent Team Dispatcher. Before concurrency it validates the approved Run/Plan, caps `maxWorkers`, creates typed Handoffs, invokes injected Worker adapters, rejects Return Schema mismatches, preserves per-Worker unknowns/conflicts and appends terminal merge events. PostgreSQL integration verifies two parallel injected Workers and restart reconstruction; missing production adapters still fail closed. |
| 2026-08-29 | Connected the durable V2 Multi-Agent Team Ledger. Migration 057 persists Run/Project/Program-bound Team Plans, formal Role Tasks, typed Handoffs, Return Artifacts and append-only events. API/Run Detail supports researcher-approved plan creation, allowlist-filtered handoffs and per-Worker return/conflict summaries; restart integration verifies two tasks, one handoff and one return. Actual parallel Tool/Sandbox Workers, Verifier merge, cancellation/retry and full Team UI remain pending. |
| 2026-08-29 | Added the deterministic V2 Multi-Agent coordination core. `multi-agent-protocol-v1` plans bounded tasks using only registered Roles, explicit Tool/Skill/Memory allowlists, independent budgets, cutoff and output schemas. Typed handoffs strip unauthorized Memory and deterministic merge preserves per-Worker findings, unknowns and conflicts. Unit tests pass; durable Team Task/Handoff/Return ledger, actual parallel dispatch, Verifier merge and UI remain pending. |
| 2026-08-29 | Added the V2.10 Context Delta ledger and Apply boundary. Migration 056 stores itemized Delta candidates and append-only proposed/applied/duplicate/rejected/conflict/rollback events. Researcher confirmation is required before an `add` Delta creates an active Playbook Item; exact duplicates are recorded without duplication, while unconnected versioned operations are explicitly rejected. API, React Run audit, unit, PostgreSQL and restart tests pass. Run-end automatic Reflector trigger, semantic conflict evaluation, rollback orchestration and full UI remain pending. |
| 2026-08-29 | Added the deterministic V2.10 Reflector/Curator core. `reflector-v1` extracts bounded operational lessons from failures and avoidable interventions; `context-curator-v1` emits secret-scanned itemized Context Deltas with scope, applicability, evidence, expected benefit, risk and confidence. The merger deduplicates exact active Items and requires explicit targets for versioned operations; no monolithic Playbook rewrite is possible. Unit tests pass; Delta ledger/application, held-out evaluation, rollback and UI remain pending. |
| 2026-08-29 | Connected active Playbook/Program Experience to Context Compiler. Activated Program Experience now rebuilds its trust as `researcher-confirmed`; Context selection filters active/trusted entries by research mode, Agent Role and bounded token budget, records selected IDs/versions in Context Manifest, and integration verifies the cross-process path. Generator/Reflector automation, semantic dedup/conflict evaluation, UI and held-out promotion gates remain pending. |
| 2026-08-29 | Added the V2.14 Completion Protocol and Episode Package persistence foundation. Completion checks Requirements, approvals, Verifier safety, Candidate Findings, Entropy, active resources and Outcome presence before classifying a Run; Migration 055 stores the immutable Completion Record and `episode-package-v1` Manifest with environment/trace hashes and counts. API, React Run Detail, unit, PostgreSQL and restart tests pass; automatic Workflow gating, full Outcome Record and export/ablation evaluation remain pending. |
| 2026-08-29 | Added the V2.16 Entropy and Human Intervention audit foundation. `entropy-audit-v1` detects bounded residue categories, duplicates and high-risk permission expansion; `human-intervention-v1` separates required governance from avoidable Harness substitution and records burden/gap metadata. Migration 054 adds append-only Entropy and Intervention ledgers, API routes and Run Detail/restart reconstruction. Unit, PostgreSQL and restart tests pass; automatic inventory, cleanup approval, completion gating and Playbook integration remain pending. |
| 2026-08-29 | Connected the V2.15 Candidate Version Graph and bounded revision API. Migration 053 persists immutable Candidate, Version, Verifier Finding and Event records; API supports source-bound Candidate creation, six severity classifications/routes, artifact-field allowlists, exact parent/Finding bindings and researcher-confirmed Finding closure. React Run Detail exposes the Version Loop audit. Unit, PostgreSQL and restart tests pass; automatic severity Workflow routing and regeneration remain pending. |
| 2026-08-29 | Added the V2.15 deterministic Candidate Lifecycle core. `candidate-lifecycle-v1` creates source-bound immutable version identities, routes Verifier severity to bounded revise/replan/regenerate/retrieve/block paths, enforces per-route budgets, detects repeated Findings and empty diffs, and validates exact parent/version/Finding/allowed-field bindings. Unit tests pass; PostgreSQL Candidate Version Graph, finding closure, workflow/API/UI integration remain pending. |
| 2026-08-29 | Added the V2.10/V2.11 Playbook and Program Experience governance foundation. Migration 052 stores immutable atomic Items and append-only events for activation, feedback, conflict, deprecation and rollback with scope, applicability/non-applicability, counterexamples, provenance, privacy, trust, version and confidence. API routes support Run-local candidates, Program Experience candidates, researcher-confirmed privacy/generalization activation and feedback; secret-like content and private cross-Program promotion fail closed. PostgreSQL/restart and unit tests pass. Generator/Reflector/Curator automation, semantic merge, Context retrieval, Program UI and held-out negative-transfer evaluation remain pending. |
| 2026-08-29 | Connected the first Agentic Graph channel adapter. Agentic Plans now use only registered Roles, preflight all requested channels before concurrent execution, and fail closed without starting any branch when lexical/dense/structure adapters are missing. A Graph-only Plan can execute through the existing Run-scoped Graph Query, preserving source refs, cutoff and snapshot audit in a typed `graph-retrieval-return-v1` Observation. Unit, API and PostgreSQL restart tests cover the successful Graph-only path and no-partial-side-effect preflight. |
| 2026-08-29 | Added the append-only Retrieval Fusion Audit boundary. Migration 051 stores Run/Project/Program/Agent/Role/cutoff bindings, query/fusion hashes, selected channels, bounded candidate IDs, Source Refs, weights and candidate counts without raw query content. The Run-scoped Fusion Service persists only `scopeVerified` channel results and fails closed on missing or unverified adapters; Run Detail exposes the audit. Unit, PostgreSQL migration and restart persistence tests pass. Production Tool Proxy-bound lexical/Graph readers and Agentic Executor integration remain pending. |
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
