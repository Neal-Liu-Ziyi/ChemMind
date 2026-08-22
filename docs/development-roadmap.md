# Auto R Development Roadmap

This document is the living implementation order for Auto R. Update it in the same commit as every milestone that changes a module status, dependency, or capability boundary.

**Last updated:** 2026-08-23
**Current milestone:** Experiment Feedback Loop V1 complete; Hybrid Retrieval V1 is the next planned milestone
**Next delivery gate:** Establish a fixed lexical-retrieval evaluation set, then compare lexical, semantic, and hybrid retrieval while preserving page-level source spans and researcher confirmation before Evidence creation.
**Current capability boundary:** Local deterministic RDKit encoding, immutable leakage-aware datasets, transparent local ridge/logistic baselines, and researcher-confirmed experiment feedback are connected. No external model, semantic retrieval, OCR, automatic experiment ranking, safety engine, reaction atom mapper, AI Agent, laboratory adapter, or equipment control is connected.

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
| 15 | Hybrid Retrieval V1 | Planned | Add embeddings and `pgvector` only after lexical retrieval has an evaluation set; combine lexical and semantic results with source spans. | `apps/api`, PostgreSQL |
| 16 | RAG and Literature Assistant V1 | Planned | Let a model propose source-grounded summaries and Evidence candidates from evaluated retrieval results. Researcher confirmation remains mandatory. | `apps/agent` |
| 17 | Research Brief and Run Specification V1 | Planned | Consolidate Program direction, Project objective, scope, success criteria, constraints, safety rules, approved sources, and requested outputs into a versioned research mission that every automated run can read. | `apps/api`, `apps/web`, `packages/contracts` |
| 18 | Agent Orchestration V1 | Deferred | Execute one version-pinned Research Brief and run instruction through multi-step tools with permissions, budgets, trace logs, reproducible tool versions, review queues, and human approval gates. | `apps/agent` |
| 19 | Laboratory and ELN Adapters | Deferred | Import instrument or ELN records with immutable provenance; no autonomous wet-lab execution in the initial scope. | Future adapters |

The product remains Chemistry-first. Stages 07-10 provide only the minimum research context and provenance needed for the Chemistry paper; they must not expand into a generic enterprise project-management product. Chemistry Encoding, modeling, and the experiment feedback loop remain the scientific core. This sequence is an architectural dependency decision, not a change of target domain.

## Agreed Product Sequence and Phase Gates

The numbered engineering modules above map to nine product stages. A later stage must not be described as active until the named completion gate of its prerequisite stage has passed.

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

### Stage 8: Semantic Retrieval, RAG, and Literature Assistant V1

**Goal:** improve discovery only after lexical and ML baselines can measure the improvement.

**Completion gate:** an evaluation set compares lexical, semantic, and hybrid retrieval; every answer carries source spans; model output remains a proposal; no generated statement enters the Evidence Ledger without researcher confirmation.

### Stage 9: Research Brief and Agent Orchestration V1

**Goal:** provide one explicit research mission and orchestrate already-validated capabilities rather than use an Agent to substitute for missing domain logic.

The future entry point is a structured `Research Brief`, not an unconstrained chat prompt. Existing Program and Project fields will be consolidated rather than duplicated:

- Program direction defines the continuing Chemistry research area shared by related Projects.
- Project Brief defines the research question, objective, scope and exclusions, success criteria, resource limits, safety requirements, approved data sources, and requested outputs.
- Run Instruction defines the bounded task for one cycle, such as literature review, gap analysis, hypothesis revision, model evaluation, or candidate-experiment generation.
- Every run is pinned to the exact Brief version, run instruction, input-data cutoff, tool versions, and approval policy used at launch.

The Command Center becomes both the Research Mission summary and the run monitor. Retrieval, extraction, Evidence candidates, Landscape and Hypothesis drafts, modeling analyses, candidate experiments, and reports may be generated automatically into a review queue. Evidence confirmation, research conclusions, Opportunity promotion, hazardous experiment approval, wet-lab execution, and real result entry remain researcher-controlled actions.

**Research Brief completion gate:** a researcher can review and version one consolidated Project Brief without losing the existing Program and Project provenance; every proposed run has an explicit scope, expected outputs, budget, safety policy, and information cutoff.

**Agent completion gate:** tool permissions, budgets, versioned prompts, trace logs, failure handling, review queues, and human approval gates are enforced. Agent runs are evaluated against the deterministic retrieval, chemistry, modeling, and feedback baselines delivered in earlier stages.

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
  -> Evaluated hybrid retrieval and RAG
  -> Literature assistant
  -> Versioned Research Brief and run specification
  -> Agent orchestration and researcher review queue
  -> Laboratory and ELN adapters
```

Program-shared sources must precede Landscape and cross-project knowledge flow so later claims retain one resolvable provenance chain. Chemistry encoding must precede chemistry ML so invalid or inconsistent structures do not become silent training inputs. The feedback loop must precede Agent orchestration so the paper can demonstrate reproducible learning from approved success, failure, and inconclusive results without attributing missing deterministic behavior to an LLM. Baseline retrieval and ML evaluation must precede agentic behavior so later automation can be measured against reproducible non-agentic baselines.

## Maintenance Protocol

1. Update `Last updated`, `Current milestone`, and `Next delivery gate` when active work changes.
2. Change a status to `Complete` only when its completion criteria and relevant automated checks pass.
3. Update capability boundaries whenever a real external service or model is connected or removed.
4. Add one changelog row for every completed milestone or material re-scope.
5. Link detailed design decisions from this file instead of duplicating architecture or API documentation.

## Roadmap Changelog

| Date | Change |
| --- | --- |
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
