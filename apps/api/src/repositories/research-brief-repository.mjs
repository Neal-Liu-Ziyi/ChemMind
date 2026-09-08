import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value instanceof Date ? value.toISOString() : new Date(value).toISOString();
const PUBLIC_PROJECT_ID = "PRJ-PUBLIC-001";

function mapBrief(row) {
  return {
    id: row.brief_id || row.id,
    projectId: row.project_id,
    version: Number(row.version || row.current_version),
    title: row.title,
    researchMode: row.research_mode,
    objective: row.objective,
    scope: row.scope,
    exclusions: row.exclusions,
    successCriteria: row.success_criteria,
    resourceLimits: row.resource_limits,
    budgetNotes: row.budget_notes,
    safetyBoundaries: row.safety_boundaries,
    approvedSources: row.approved_sources,
    requestedOutputs: row.requested_outputs,
    informationCutoff: iso(row.information_cutoff),
    approvalPolicy: row.approval_policy,
    status: row.status,
    changeReason: row.change_reason || null,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
    updatedAt: row.updated_at ? iso(row.updated_at) : iso(row.created_at)
  };
}

export async function getResearchBrief(projectId) {
  const [projectResult, briefResult, versionsResult] = await Promise.all([
    query(
      `SELECT project.id, project.name, project.objective, project.status,
              project.program_id, program.name AS program_name
       FROM projects project
       JOIN research_programs program ON program.id = project.program_id
       WHERE project.id = $1`,
      [projectId]
    ),
    query("SELECT * FROM research_briefs WHERE project_id = $1", [projectId]),
    query(
      `SELECT * FROM research_brief_versions
       WHERE project_id = $1
       ORDER BY version DESC`,
      [projectId]
    )
  ]);
  if (!projectResult.rowCount) throw new Error("Research project not found");
  const project = projectResult.rows[0];
  return {
    project: {
      id: project.id,
      name: project.name,
      objective: project.objective,
      status: project.status,
      programId: project.program_id,
      programName: project.program_name
    },
    brief: briefResult.rowCount ? mapBrief(briefResult.rows[0]) : null,
    versions: versionsResult.rows.map(mapBrief)
  };
}

export async function saveResearchBrief(projectId, input) {
  await withTransaction(client => saveResearchBriefInTransaction(client,projectId,input));
  return getResearchBrief(projectId);
}

export async function saveResearchBriefInTransaction(client,projectId,input,{actor='researcher',expectedVersion=null,draftOnly=false}={}) {
    const author=actor==='harness'?'harness':'researcher';
    const projectResult = await client.query(
      "SELECT id, cycle, status FROM projects WHERE id = $1 FOR UPDATE",
      [projectId]
    );
    if (!projectResult.rowCount) throw new Error("Research project not found");
    if (projectId === PUBLIC_PROJECT_ID) {
      throw new Error("The public simulation sandbox is read-only");
    }
    if (projectResult.rows[0].status !== "active") {
      throw new Error("Archived projects are read-only. Restore the project before revising its Research Brief.");
    }

    const currentResult = await client.query(
      "SELECT * FROM research_briefs WHERE project_id = $1 FOR UPDATE",
      [projectId]
    );
    const current = currentResult.rows[0] || null;
    if(expectedVersion!==null&&Number(current?.current_version||0)!==expectedVersion)return null;
    if(draftOnly&&current?.status==='approved')return null;
    const briefId = current?.id || makeId("BRF");
    const version = current ? Number(current.current_version) + 1 : 1;
    const changedAt = new Date();
    const values = [
      input.title,
      input.researchMode,
      input.objective,
      JSON.stringify(input.scope),
      JSON.stringify(input.exclusions),
      JSON.stringify(input.successCriteria),
      JSON.stringify(input.resourceLimits),
      input.budgetNotes,
      JSON.stringify(input.safetyBoundaries),
      JSON.stringify(input.approvedSources),
      JSON.stringify(input.requestedOutputs),
      input.informationCutoff,
      input.approvalPolicy,
      input.status,
      input.researcherConfirmed
    ];

    if (current) {
      await client.query(
        `UPDATE research_briefs
         SET current_version = $3, title = $4, research_mode = $5, objective = $6,
             scope = $7::jsonb, exclusions = $8::jsonb, success_criteria = $9::jsonb,
             resource_limits = $10::jsonb, budget_notes = $11,
             safety_boundaries = $12::jsonb, approved_sources = $13::jsonb,
             requested_outputs = $14::jsonb, information_cutoff = $15,
             approval_policy = $16, status = $17, researcher_confirmed = $18,
             updated_at = $19
         WHERE project_id = $1 AND id = $2`,
        [projectId, briefId, version, ...values, changedAt]
      );
    } else {
      await client.query(
        `INSERT INTO research_briefs (
          id, project_id, current_version, title, research_mode, objective,
          scope, exclusions, success_criteria, resource_limits, budget_notes,
          safety_boundaries, approved_sources, requested_outputs, information_cutoff,
          approval_policy, status, researcher_confirmed, created_by, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb,
          $11, $12::jsonb, $13::jsonb, $14::jsonb, $15, $16, $17, $18,
          '${author}', $19, $19
        )`,
        [briefId, projectId, version, ...values, changedAt]
      );
    }

    await client.query(
      `INSERT INTO research_brief_versions (
        id, project_id, brief_id, version, title, research_mode, objective,
        scope, exclusions, success_criteria, resource_limits, budget_notes,
        safety_boundaries, approved_sources, requested_outputs, information_cutoff,
        approval_policy, status, change_reason, researcher_confirmed, created_by, created_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb,
        $11::jsonb, $12, $13::jsonb, $14::jsonb, $15::jsonb, $16, $17, $18,
        $19, $20, '${author}', $21
      )`,
      [
        makeId("BRV"),
        projectId,
        briefId,
        version,
        ...values.slice(0, 14),
        input.changeReason,
        input.researcherConfirmed,
        changedAt
      ]
    );

    await client.query(
      `INSERT INTO audit_events (
        id, project_id, cycle, occurred_at, type, title, detail,
        entity_type, entity_id, actor_type, payload
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'research-brief', $8, '${author}', $9::jsonb)`,
      [
        makeId("EVT"),
        projectId,
        projectResult.rows[0].cycle,
        changedAt,
        current ? "research-brief-revised" : "research-brief-created",
        current ? "Research Brief revised" : "Research Brief created",
        `${input.title} was saved as Research Brief version ${version}.`,
        briefId,
        JSON.stringify({
          version,
          researchMode: input.researchMode,
          status: input.status,
          informationCutoff: input.informationCutoff,
          changeReason: input.changeReason
        })
      ]
    );
    await client.query("UPDATE projects SET updated_at = $2 WHERE id = $1", [projectId, changedAt]);
    return {briefId,version};
}
