# Auto R API

Responses are JSON except for the Reaction Dataset CSV export and original PDF responses. Project-scoped candidate and experiment actions accept a `projectId` query parameter.

## System And Local Storage

- `GET /api/system/status`: report API, deterministic engine, agent, and storage status. Storage locations expose the Docker volume name and local PDF/log paths, never the database password or connection URL.
- `POST /api/system/storage/open`: open the allowlisted literature PDF folder in Finder. The JSON body must be `{ "target": "literature" }`.
- `POST /api/system/storage/check`: run a guarded literature-storage reconciliation and return counts for missing references, orphan files, reclaimed bytes, and empty shard directories removed.

The folder endpoint is local-macOS functionality. It does not accept arbitrary filesystem paths and does not move application data.

## Projects

- `GET /api/projects`: list active and archived projects with research-record counts.
- `GET /api/programs`: list Chemistry-first research programs with project and literature totals.
- `POST /api/programs`: create a private research program with a name and optional description. V1 validates the domain as `chemistry`.
- `POST /api/programs/:programId/archive`: archive a custom Program after all of its active Projects have been archived. Existing Projects and records are unchanged.
- `POST /api/programs/:programId/restore`: restore an archived custom Program to active use.
- `DELETE /api/programs/:programId`: permanently delete an empty archived Program. The JSON body must contain the exact Program name as `confirmationName`.
- `POST /api/projects`: create a private project with objective, constraints, success criteria, budget notes, safety boundaries, stop conditions, and an optional `programId`.
- `GET /api/state?projectId=...`: load the complete workbench state for one project.
- `POST /api/projects/:projectId/archive`: make a private project read-only and remove it from the active project selector.
- `POST /api/projects/:projectId/restore`: return an archived private project to active work.
- `DELETE /api/projects/:projectId`: permanently delete an archived private project and its local records. The JSON body must contain the exact project name as `confirmationName`.

The default `Chemistry Research` Program is protected. A Program with active Projects cannot be archived, and a Program with any Project cannot be permanently deleted. A Project inside an archived Program cannot be restored until its Program is restored.

The public simulation sandbox cannot be archived or deleted. A private project must be archived before permanent deletion, and archived projects reject evidence and research-loop mutations.

Projects belong to one research program. Program membership does not automatically copy Evidence between projects; the shared-library and explicit cross-project-reference behavior is the next delivery gate.

## Evidence And Audit

- `POST /api/projects/:projectId/evidence`: append evidence with provenance and availability timestamps.
- `GET /api/projects/:projectId/audit`: list append-only audit events.

Evidence requires `type`, `title`, `summary`, `sourceType`, `sourceTitle`, `evidenceBasis`, `confidence`, `observedAt`, and `availableToSystemAt`. Availability cannot precede observation.

## Hypotheses

- `POST /api/projects/:projectId/hypotheses`: create a hypothesis and immutable version 1.
- `PATCH /api/projects/:projectId/hypotheses/:hypothesisId`: revise the current snapshot and append a new immutable version.
- `POST /api/projects/:projectId/hypotheses/:hypothesisId/evidence`: append one supporting or opposing evidence relationship.
- `GET /api/projects/:projectId/hypotheses/:hypothesisId/history`: read version and evidence-link history.

Creating and revising require `title`, `statement`, `status`, `confidence`, and `changeReason`. Status is one of `active`, `leading`, `weakened`, or `retired`. Evidence links require `evidenceId`, `relationship`, and `rationale`. The public simulation sandbox and archived projects reject hypothesis mutations.

## Reaction Dataset

- `POST /api/projects/:projectId/reactions`: append a structured reaction and its components.
- `GET /api/projects/:projectId/reactions/export.csv`: download one flattened row per reaction as UTF-8 CSV.

A reaction requires `title`, `outcome`, `sourceEvidenceId`, `observedAt`, `availableToSystemAt`, and a `components` array. The Evidence record must belong to the same project. Every reaction requires at least one `reactant` and one `product`, and those roles require SMILES. Optional numeric fields are `temperatureC`, `durationHours`, `yieldPercent`, and `selectivityPercent`.

Component roles are `reactant`, `product`, `reagent`, `catalyst`, `ligand`, `base`, `additive`, and `solvent`. SMILES strings are stored with `structureStatus: unvalidated`; this API does not claim chemical validation. The public simulation sandbox and archived projects reject reaction mutations.

## Literature Ingestion

- `GET /api/projects/:projectId/literature`: list the project's PDF documents and parse states.
- `POST /api/projects/:projectId/literature?title=...&doi=...&filename=...`: upload one PDF as the raw `application/pdf` request body.
- `GET /api/projects/:projectId/literature/:documentId`: read document metadata and processing state.
- `GET /api/projects/:projectId/literature/:documentId/file`: return the preserved original as `application/pdf`.
- `GET /api/projects/:projectId/literature/:documentId/pages/:pageNumber`: read extracted text and text-item coordinates for one page.
- `GET /api/projects/:projectId/literature/:documentId/search?q=...`: run page-scoped PostgreSQL lexical search.
- `POST /api/projects/:projectId/literature/:documentId/evidence`: append a researcher-confirmed source passage to the Evidence Ledger.
- `POST /api/projects/:projectId/literature/:documentId/archive`: make a document read-only while retaining its file, extracted pages, search access, and Evidence links.
- `POST /api/projects/:projectId/literature/:documentId/restore`: return an archived document to active use.
- `DELETE /api/projects/:projectId/literature/:documentId`: permanently delete an unreferenced document. The JSON body must contain the exact document title as `confirmationTitle`.

Uploads must use a `.pdf` filename, contain a PDF header, and be no larger than 25 MB. SHA-256 detects duplicate files within one project. The original file is stored under ignored local runtime storage; PostgreSQL stores its identity, parser version, state, page text, and provenance. Parse state is `processing`, `ready`, `ocr-required`, or `failed`.

Search accepts 2 to 200 characters and matches extracted words or phrases. It is not semantic search or question answering. The API reports `fileAvailable` for each document. If the original PDF is missing, extracted page search remains available for recovery, but the source-file endpoint returns `410`, and new Literature Evidence is rejected until the PDF is restored. Evidence creation requires `pageNumber`, an exact `quote` from that extracted page, `title`, `summary`, `evidenceBasis`, `confidence`, `observedAt`, and `availableToSystemAt`. Literature-derived basis is limited to `reported` or `inferred`; `observed` is not valid for a quoted paper passage.

Only active private projects can archive, restore, or permanently delete literature. Archived documents remain searchable and openable but reject Evidence creation. A document referenced by any Literature Evidence span cannot be permanently deleted; it must remain active or archived so existing Evidence provenance stays resolvable. Successful deletion removes the original local PDF and derived page records and appends a deletion audit event. The public simulation sandbox and archived projects reject all literature mutations. Scanned PDFs are preserved as `ocr-required`; OCR is not implemented in V1.

At startup and on demand, storage reconciliation compares the managed PDF layout with database references. It deletes only unreferenced managed PDFs, removes a shard directory only when empty, and stops before deletion if PostgreSQL is unavailable or any referenced PDF is missing. Unmanaged files are reported but never removed.

## Existing Research Loop

- `POST /api/candidates/generate?projectId=...`
- `POST /api/candidates/:candidateId/approve?projectId=...`
- `POST /api/candidates/:candidateId/reject?projectId=...`
- `POST /api/experiments/:experimentId/result?projectId=...`
- `POST /api/reset?projectId=PRJ-PUBLIC-001`

The current candidate generator is deterministic and requires at least two non-retired competing hypotheses.
