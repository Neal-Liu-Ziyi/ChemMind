# Auto R API

All responses are JSON. Project-scoped candidate and experiment actions accept a `projectId` query parameter.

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

## Existing Research Loop

- `POST /api/candidates/generate?projectId=...`
- `POST /api/candidates/:candidateId/approve?projectId=...`
- `POST /api/candidates/:candidateId/reject?projectId=...`
- `POST /api/experiments/:experimentId/result?projectId=...`
- `POST /api/reset?projectId=PRJ-PUBLIC-001`

The current candidate generator is deterministic. Private projects require a future hypothesis-authoring stage before candidate generation becomes available.
