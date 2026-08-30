import crypto from "node:crypto";
import { scanForSensitiveData } from "@auto-r/agent";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;

function mapThread(row) {
  return { id: row.id, sequence: Number(row.sequence), projectId: row.project_id, programId: row.program_id, title: row.title, createdAt: iso(row.created_at) };
}

function mapMessage(row) {
  return { id: row.id, sequence: Number(row.sequence), threadId: row.thread_id, projectId: row.project_id, role: row.role, messageType: row.message_type, content: row.content, sourceRefs: row.source_refs || [], contentHash: row.content_hash, hiddenReasoningIncluded: row.hidden_reasoning_included, createdBy: row.created_by, createdAt: iso(row.created_at) };
}

function mapIntake(row) {
  return { id: row.id, sequence: Number(row.sequence), threadId: row.thread_id, requestMessageId: row.request_message_id, projectId: row.project_id, programId: row.program_id, intakeVersion: row.intake_version, requestPrivacy: row.request_privacy, researchMode: row.research_mode, draftBrief: row.draft_brief, draftHash: row.draft_hash, modelExecutionUsed: row.model_execution_used, externalNetworkUsed: row.external_network_used, scientificAuthority: row.scientific_authority, createdAt: iso(row.created_at) };
}

function mapEvent(row) {
  return { id: row.id, sequence: Number(row.sequence), intakeId: row.intake_id, eventType: row.event_type, status: row.status, researchBriefId: row.research_brief_id, researchBriefVersion: row.research_brief_version == null ? null : Number(row.research_brief_version), runId: row.run_id, onlineSearchId: row.online_search_id, artifactIds: row.artifact_ids || [], blockerCode: row.blocker_code, summary: row.summary, details: row.details || {}, eventHash: row.event_hash, createdBy: row.created_by, createdAt: iso(row.created_at) };
}

async function conversationProject(client, projectId) {
  const result = await client.query(
    `SELECT project.id, project.name, project.program_id, project.status,
      program.status AS program_status
     FROM projects project
     JOIN research_programs program ON program.id = project.program_id
     WHERE project.id = $1 FOR SHARE OF project, program`,
    [projectId]
  );
  if (!result.rowCount) throw new Error("Conversation Project not found");
  if (result.rows[0].status !== "active" || result.rows[0].program_status !== "active") throw new Error("Conversation requires an active Project and Program");
  return result.rows[0];
}

async function appendMessageWithClient(client, { threadId, projectId, role, messageType, content, sourceRefs = [], createdBy, idempotencyKey }) {
  const body = { threadId, projectId, role, messageType, content, sourceRefs, hiddenReasoningIncluded: false, createdBy };
  const id = makeId("CMSG");
  const result = await client.query(
    `INSERT INTO agent_conversation_messages (
      id, thread_id, project_id, role, message_type, content, source_refs,
      content_hash, hidden_reasoning_included, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, FALSE, $9, $10)
    ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`,
    [id, threadId, projectId, role, messageType, content, JSON.stringify(sourceRefs), hash(body), createdBy, idempotencyKey]
  );
  if (result.rowCount) return mapMessage(result.rows[0]);
  const replay = await client.query("SELECT * FROM agent_conversation_messages WHERE idempotency_key = $1", [idempotencyKey]);
  if (!replay.rowCount || replay.rows[0].thread_id !== threadId || replay.rows[0].content_hash !== hash(body)) throw new Error("Conversation message idempotency conflict");
  return mapMessage(replay.rows[0]);
}

export async function createProjectConversationIntake({ projectId, message, privacy, intake, idempotencyKey }) {
  if (!scanForSensitiveData({ message }).safe) throw new Error("Conversation request contains secret-like data");
  let intakeId;
  await withTransaction(async (client) => {
    const existing = await client.query("SELECT id, project_id, request_privacy, draft_hash FROM agent_research_intakes WHERE idempotency_key = $1", [idempotencyKey]);
    if (existing.rowCount) {
      if (existing.rows[0].project_id !== projectId || existing.rows[0].request_privacy !== privacy || existing.rows[0].draft_hash !== intake.draftHash) throw new Error("Conversation Intake idempotency conflict");
      intakeId = existing.rows[0].id;
      return;
    }
    const project = await conversationProject(client, projectId);
    await client.query(
      `INSERT INTO agent_conversation_threads (id, project_id, program_id, title)
       VALUES ($1, $2, $3, $4) ON CONFLICT (project_id) DO NOTHING`,
      [makeId("CTH"), projectId, project.program_id, `${project.name} research conversation`]
    );
    const threadResult = await client.query("SELECT * FROM agent_conversation_threads WHERE project_id = $1", [projectId]);
    const thread = threadResult.rows[0];
    const requestMessage = await appendMessageWithClient(client, { threadId: thread.id, projectId, role: "researcher", messageType: "request", content: message, sourceRefs: [], createdBy: "researcher", idempotencyKey: `${idempotencyKey}:request` });
    intakeId = makeId("INTAKE");
    await client.query(
      `INSERT INTO agent_research_intakes (
        id, thread_id, request_message_id, project_id, program_id,
        intake_version, request_privacy, research_mode, draft_brief,
        draft_hash, model_execution_used, external_network_used,
        scientific_authority, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10,
        FALSE, FALSE, FALSE, $11)`,
      [intakeId, thread.id, requestMessage.id, projectId, project.program_id,
        intake.intakeVersion, privacy, intake.draft.researchMode,
        JSON.stringify(intake.draft), intake.draftHash, idempotencyKey]
    );
    await appendConversationIntakeEventWithClient(client, {
      intakeId,
      eventType: "request-created",
      status: "brief-review",
      summary: "A deterministic review-only Research Brief draft was created. No model, network or scientific-record write ran.",
      details: { draftHash: intake.draftHash, researchMode: intake.draft.researchMode },
      createdBy: "harness",
      idempotencyKey: `${idempotencyKey}:event`
    });
    await appendMessageWithClient(client, { threadId: thread.id, projectId, role: "harness", messageType: "intake-summary", content: "I created a bounded Research Brief draft for your review. Confirm or edit every field before a Run can be created.", sourceRefs: [intakeId, intake.draftHash], createdBy: "harness", idempotencyKey: `${idempotencyKey}:summary` });
  });
  return getResearchIntake(intakeId);
}

async function appendConversationIntakeEventWithClient(client, { intakeId, eventType, status, researchBriefId = null, researchBriefVersion = null, runId = null, onlineSearchId = null, artifactIds = [], blockerCode = null, summary, details = {}, createdBy, idempotencyKey }) {
  const intakeResult = await client.query("SELECT * FROM agent_research_intakes WHERE id = $1 FOR SHARE", [intakeId]);
  if (!intakeResult.rowCount) throw new Error("Research Intake not found");
  if (!scanForSensitiveData({ summary, details }).safe) throw new Error("Conversation event contains secret-like data");
  const body = { intakeId, eventType, status, researchBriefId, researchBriefVersion, runId, onlineSearchId, artifactIds, blockerCode, summary, details, createdBy };
  const result = await client.query(
    `INSERT INTO agent_research_intake_events (
      id, intake_id, event_type, status, research_brief_id,
      research_brief_version, run_id, online_search_id, artifact_ids,
      blocker_code, summary, details, event_hash, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11,
      $12::jsonb, $13, $14, $15)
    ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`,
    [makeId("INTE"), intakeId, eventType, status, researchBriefId,
      researchBriefVersion, runId, onlineSearchId, JSON.stringify(artifactIds),
      blockerCode, summary, JSON.stringify(details), hash(body), createdBy,
      idempotencyKey]
  );
  if (result.rowCount) {
    const intake = intakeResult.rows[0];
    await appendMessageWithClient(client, {
      threadId: intake.thread_id,
      projectId: intake.project_id,
      role: "harness",
      messageType: blockerCode ? "blocker" : eventType.includes("approved") || eventType.includes("rejected") ? "decision" : "status",
      content: summary,
      sourceRefs: [intakeId, researchBriefId, runId, onlineSearchId, ...artifactIds].filter(Boolean),
      createdBy: "harness",
      idempotencyKey: `${idempotencyKey}:message`
    });
    return mapEvent(result.rows[0]);
  }
  const replay = await client.query("SELECT * FROM agent_research_intake_events WHERE idempotency_key = $1", [idempotencyKey]);
  if (!replay.rowCount || replay.rows[0].intake_id !== intakeId || replay.rows[0].event_type !== eventType || replay.rows[0].event_hash !== hash(body)) throw new Error("Conversation event idempotency conflict");
  return mapEvent(replay.rows[0]);
}

export async function appendConversationIntakeEvent(input) {
  return withTransaction((client) => appendConversationIntakeEventWithClient(client, input));
}

export async function getConversationIntakeEventByIdempotency(intakeId, idempotencyKey) {
  const result = await query("SELECT * FROM agent_research_intake_events WHERE intake_id = $1 AND idempotency_key = $2", [intakeId, idempotencyKey]);
  return result.rowCount ? mapEvent(result.rows[0]) : null;
}

export async function getResearchIntake(intakeId) {
  const [intakeResult, eventResult] = await Promise.all([
    query("SELECT * FROM agent_research_intakes WHERE id = $1", [intakeId]),
    query("SELECT * FROM agent_research_intake_events WHERE intake_id = $1 ORDER BY sequence", [intakeId])
  ]);
  if (!intakeResult.rowCount) throw new Error("Research Intake not found");
  const intake = mapIntake(intakeResult.rows[0]);
  const events = eventResult.rows.map(mapEvent);
  return { ...intake, events, latestEvent: events.at(-1) || null };
}

export async function getProjectConversation(projectId) {
  const threadResult = await query("SELECT * FROM agent_conversation_threads WHERE project_id = $1", [projectId]);
  if (!threadResult.rowCount) return { thread: null, messages: [], intakes: [] };
  const thread = mapThread(threadResult.rows[0]);
  const [messageResult, intakeResult, eventResult] = await Promise.all([
    query("SELECT * FROM agent_conversation_messages WHERE thread_id = $1 ORDER BY sequence", [thread.id]),
    query("SELECT * FROM agent_research_intakes WHERE thread_id = $1 ORDER BY sequence", [thread.id]),
    query(`SELECT event.* FROM agent_research_intake_events event
      JOIN agent_research_intakes intake ON intake.id = event.intake_id
      WHERE intake.thread_id = $1 ORDER BY event.sequence`, [thread.id])
  ]);
  const eventsByIntake = new Map();
  for (const row of eventResult.rows) {
    const event = mapEvent(row);
    const list = eventsByIntake.get(event.intakeId) || [];
    list.push(event);
    eventsByIntake.set(event.intakeId, list);
  }
  return {
    thread,
    messages: messageResult.rows.map(mapMessage),
    intakes: intakeResult.rows.map((row) => {
      const intake = mapIntake(row);
      const events = eventsByIntake.get(intake.id) || [];
      return { ...intake, events, latestEvent: events.at(-1) || null };
    })
  };
}
