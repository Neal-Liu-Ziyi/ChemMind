# Auto R API

Responses are JSON except for the Reaction Dataset CSV export. Project-scoped candidate and experiment actions accept a `projectId` query parameter.

## Projects

- `GET /api/projects`: list active and archived projects with research-record counts.
- `POST /api/projects`: create a private project with objective, constraints, success criteria, budget notes, safety boundaries, and stop conditions.
- `GET /api/state?projectId=...`: load the complete workbench state for one project.
- `POST /api/projects/:projectId/archive`: make a private project read-only and remove it from the active project selector.
- `POST /api/projects/:projectId/restore`: return an archived private project to active work.
- `DELETE /api/projects/:projectId`: permanently delete an archived private project and its local records. The JSON body must contain the exact project name as `confirmationName`.

The public simulation sandbox cannot be archived or deleted. A private project must be archived before permanent deletion, and archived projects reject evidence and research-loop mutations.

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

## Existing Research Loop

- `POST /api/candidates/generate?projectId=...`
- `POST /api/candidates/:candidateId/approve?projectId=...`
- `POST /api/candidates/:candidateId/reject?projectId=...`
- `POST /api/experiments/:experimentId/result?projectId=...`
- `POST /api/reset?projectId=PRJ-PUBLIC-001`

The current candidate generator is deterministic and requires at least two non-retired competing hypotheses.
