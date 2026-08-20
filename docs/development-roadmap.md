# Auto R Development Roadmap

This document is the living implementation order for Auto R. Update it in the same commit as every milestone that changes a module status, dependency, or capability boundary.

**Last updated:** 2026-08-20
**Current milestone:** Research Program Management V1 complete
**Next delivery gate:** Program-level shared literature and cross-project Evidence references are implemented with explicit provenance and project isolation.
**Current capability boundary:** No external model, semantic retrieval, OCR, chemistry validator, predictive model, or laboratory adapter is connected.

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
| 01 | Monorepo and local runtime | Complete | `apps`, `packages`, `runtime`, scripts, local Node server, and protected Git boundaries. | Repository root, `scripts` |
| 02 | PostgreSQL and project lifecycle | Complete | Durable projects, public sandbox protection, archive, restore, explicit deletion, and migrations. | `apps/api`, `apps/web` |
| 03 | Evidence Ledger V1 | Complete | Append-only evidence, source metadata, evidence basis, temporal provenance, and audit replay. | `apps/api`, `packages/contracts`, `apps/web` |
| 04 | Hypothesis Management V1 | Complete | Competing hypotheses, immutable versions, evidence links, retirement, and candidate-generation gate. | `apps/api`, `packages/research-core`, `apps/web` |
| 05 | Reaction Dataset V1 | Complete | Structured components, conditions, outcomes, Evidence linkage, CSV export, and unvalidated SMILES status. | `apps/api`, `packages/contracts`, `apps/web` |
| 06 | Literature Ingestion V1.1 | Complete | V1 ingestion plus document archive, restore, reference-aware deletion, local file cleanup, storage reconciliation, and lifecycle audit events. | `apps/api`, `apps/web`, `runtime/uploads` |
| 07 | Research Program Management V1 | Complete | Chemistry-first research programs, program/project ownership, program selector, program creation, and program-level status counts. | `apps/api`, `apps/web`, PostgreSQL |
| 08 | Program Shared Literature and Evidence V1 | In progress | A program library shared by related projects, with explicit project scope, cross-project Evidence references, and source-level provenance. | `apps/api`, `apps/web`, `packages/contracts` |
| 09 | Research Landscape and Opportunity Backlog | Planned | Capture landscape themes, open questions, competing approaches, and opportunity candidates before promoting one into a project hypothesis. | `packages/research-core`, `apps/api`, `apps/web` |
| 10 | Project Relations and Knowledge Return | Planned | Model parent/child and related projects, selective inheritance, and approved knowledge flowing back to the program without copying provenance. | `apps/api`, `packages/research-core`, `apps/web` |
| 11 | Chemistry Encoding V1 | Deferred | Validate and canonicalize SMILES, record validation failures, and derive deterministic molecular descriptors or fingerprints. Chemistry remains the first domain implementation. | `packages/chemistry` |
| 12 | Modeling Dataset V1 | Planned | Produce leakage-aware feature/target snapshots from validated reactions with reproducible train/test cutoffs. | `packages/research-core`, future modeling package |
| 13 | Baseline ML V1 | Planned | Train and evaluate transparent baseline models before using model output to rank experiments. | Future modeling application/package |
| 14 | Hybrid Retrieval V1 | Planned | Add embeddings and `pgvector` only after lexical retrieval has an evaluation set; combine lexical and semantic results with source spans. | `apps/api`, PostgreSQL |
| 15 | Literature Assistant V1 | Planned | Let a model propose summaries and Evidence candidates from retrieved spans. Researcher confirmation remains mandatory. | `apps/agent` |
| 16 | Agent Orchestration V1 | Deferred | Plan multi-step research runs with tool permissions, budgets, trace logs, and human approval gates. | `apps/agent` |
| 17 | Experiment Feedback Integration | Planned | Convert approved experiment outcomes into structured Evidence and Reaction records without duplicate manual entry. | `apps/api`, `packages/research-core` |
| 18 | Laboratory and ELN Adapters | Deferred | Import instrument or ELN records with immutable provenance; no autonomous wet-lab execution in the initial scope. | Future adapters |

The product remains Chemistry-first. The program layer is being built before chemistry encoding so that chemistry projects can share literature, distinguish a research direction from an individual experiment, and retain provenance when one project informs another. This is an architectural sequencing decision, not a change of target domain.

## Completed Milestone: Literature Ingestion and Document Lifecycle V1.1

### Delivery Sequence

1. **Document identity and storage**: stream PDFs into ignored local runtime storage; persist SHA-256, filename, size, project ownership, and parse status in PostgreSQL.
2. **Page extraction**: extract text page by page while retaining PDF page number, text-item position, parser version, and failure details.
3. **Lexical retrieval**: index extracted text with PostgreSQL full-text search and return page-scoped matches with short context.
4. **Review workspace**: list project documents, show processing status, search within one document, and open the matching PDF page.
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

- At API startup and on demand from Settings, the server reconciles managed PDF files against database references.
- Only files matching the managed `literature/<two-hex-shard>/LIT-<uuid>.pdf` layout are eligible for automatic removal; unrelated files are reported but never deleted.
- If PostgreSQL is unavailable, or any database-referenced PDF is missing, the reconciliation stops before deleting anything. This prevents an incomplete database view from being mistaken for an orphaned file.
- Deleting an unreferenced document or project removes its exact PDF and then removes the shard directory only when it is empty. Referenced documents remain protected; archive is the safe alternative.

### Completion Criteria

- A researcher can upload a text-based PDF into an active private project.
- The system records processing, ready, OCR-required, or failed state without losing the original file.
- Search results identify the correct PDF page and display matching context.
- A confirmed result creates an append-only Evidence record with a durable source span.
- Duplicate uploads in the same project are detected by file hash.
- Unreferenced PDFs can be deleted with exact-title confirmation, including their local files and derived pages, while referenced PDFs are protected.
- The feature passes contract, repository, API, restart-persistence, project-isolation, and responsive UI checks.
- README, architecture, API documentation, and this roadmap reflect the delivered behavior and remaining boundaries.

## Dependency Rationale

```text
Projects and PostgreSQL
  -> Evidence provenance
  -> Hypotheses and structured reactions
  -> Literature source spans
  -> Chemistry validation and encoding
  -> Leakage-aware modeling datasets
  -> Baseline ML
  -> Evaluated semantic retrieval
  -> Literature assistant and agent orchestration
  -> Experiment feedback and external adapters
```

Chemistry encoding must precede chemistry ML so invalid or inconsistent structures do not become silent training inputs. Baseline retrieval and ML evaluation must precede agentic behavior so later automation can be measured against reproducible non-agentic baselines.

## Maintenance Protocol

1. Update `Last updated`, `Current milestone`, and `Next delivery gate` when active work changes.
2. Change a status to `Complete` only when its completion criteria and relevant automated checks pass.
3. Update capability boundaries whenever a real external service or model is connected or removed.
4. Add one changelog row for every completed milestone or material re-scope.
5. Link detailed design decisions from this file instead of duplicating architecture or API documentation.

## Roadmap Changelog

| Date | Change |
| --- | --- |
| 2026-08-20 | Completed Research Program Management V1 for the Chemistry-first program hierarchy; moved shared literature, landscape, and cross-project lineage ahead of Chemistry Encoding. Added guarded automatic literature-storage reconciliation and empty-shard cleanup. |
| 2026-08-20 | Added responsive Appearance settings, transparent local-storage locations, safe Finder access, and PDF.js page rendering with lexical-query highlighting. |
| 2026-08-20 | Completed Literature Document Lifecycle V1.1 with active and archived views, restore, reference-aware deletion, exact-title confirmation, local file cleanup, and lifecycle audit events. |
| 2026-08-20 | Completed Literature Ingestion V1 after contract, PostgreSQL, restart-persistence, HTTP, deletion-cleanup, and responsive browser verification. Research Program Management V1 is now the completed organizing layer; shared program literature is the next delivery gate. |
| 2026-08-20 | Created the living roadmap after Hypothesis Management V1 and Reaction Dataset V1; started Literature Ingestion V1. |
