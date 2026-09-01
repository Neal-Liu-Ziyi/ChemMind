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

function mapSupervisorTurn(row) {
  return { id: row.id, sequence: Number(row.sequence), threadId: row.thread_id, projectId: row.project_id, programId: row.program_id, requestMessageId: row.request_message_id, responseMessageId: row.response_message_id, intakeId: row.intake_id, routingDecisionId: row.routing_decision_id, deploymentId: row.deployment_id, profileId: row.profile_id, profileVersion: Number(row.profile_version), profileHash: row.profile_hash, supervisorVersion: row.supervisor_version, verifierVersion: row.verifier_version, intent: row.intent, researchMode: row.research_mode, output: row.output, outputHash: row.output_hash, verification: row.verification, verificationHash: row.verification_hash, contextHash: row.context_hash, requestHash: row.request_hash, responseHash: row.response_hash, inputTokens: row.input_tokens == null ? null : Number(row.input_tokens), outputTokens: row.output_tokens == null ? null : Number(row.output_tokens), hiddenReasoningIncluded: row.hidden_reasoning_included, formalRecordWrite: row.formal_record_write, externalActionRequested: row.external_action_requested, createdAt: iso(row.created_at) };
}

async function conversationProject(client, projectId) {
  const result = await client.query(
    `SELECT project.id, project.name, project.program_id, project.status, project.mode,
      program.status AS program_status
     FROM projects project
     JOIN research_programs program ON program.id = project.program_id
     WHERE project.id = $1 FOR SHARE OF project, program`,
    [projectId]
  );
  if (!result.rowCount) throw new Error("Conversation Project not found");
  if (result.rows[0].status !== "active" || result.rows[0].program_status !== "active" || result.rows[0].mode === "public-sandbox") throw new Error("Conversation requires an active private Project and Program");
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

async function appendConversationIntakeEventWithClient(client, { intakeId, eventType, status, researchBriefId = null, researchBriefVersion = null, runId = null, onlineSearchId = null, artifactIds = [], blockerCode = null, summary, details = {}, createdBy, idempotencyKey, appendMessage = true }) {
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
  if (result.rowCount && appendMessage) {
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

export async function recordConversationSupervisorTurn({ projectId, message, contextHash, output, verification, briefCandidate = null, model, deploymentId, idempotencyKey }) {
  if (!scanForSensitiveData({ message, output, verification, briefCandidate }).safe) throw new Error("Conversation Supervisor turn contains secret-like data");
  return withTransaction(async (client) => {
    const existing = await client.query("SELECT * FROM agent_conversation_supervisor_turns WHERE idempotency_key = $1", [idempotencyKey]);
    if (existing.rowCount) {
      const turn = mapSupervisorTurn(existing.rows[0]);
      if (turn.projectId !== projectId || turn.contextHash !== contextHash || turn.outputHash !== verification.outputHash) throw new Error("Conversation Supervisor turn idempotency conflict");
      return { turn, created: false };
    }
    const project = await conversationProject(client, projectId);
    await client.query(
      `INSERT INTO agent_conversation_threads (id, project_id, program_id, title)
       VALUES ($1, $2, $3, $4) ON CONFLICT (project_id) DO NOTHING`,
      [makeId("CTH"), projectId, project.program_id, `${project.name} research conversation`]
    );
    const thread = (await client.query("SELECT * FROM agent_conversation_threads WHERE project_id = $1", [projectId])).rows[0];
    const requestMessage = await appendMessageWithClient(client, { threadId: thread.id, projectId, role: "researcher", messageType: "supervisor-request", content: message, sourceRefs: [], createdBy: "researcher", idempotencyKey: `${idempotencyKey}:request` });
    const responseMessage = await appendMessageWithClient(client, { threadId: thread.id, projectId, role: "harness", messageType: "supervisor-response", content: output.assistantMessage, sourceRefs: [], createdBy: "harness", idempotencyKey: `${idempotencyKey}:response` });
    let intakeId = null;
    if (briefCandidate) {
      intakeId = makeId("INTAKE");
      const intakeBody = { intakeVersion: model.supervisorVersion, draft: briefCandidate, hiddenReasoningIncluded: false, modelExecutionUsed: true, externalNetworkUsed: true, scientificAuthority: false };
      const draftHash = hash(intakeBody);
      await client.query(
        `INSERT INTO agent_research_intakes (
          id, thread_id, request_message_id, project_id, program_id,
          intake_version, request_privacy, research_mode, draft_brief,
          draft_hash, model_execution_used, external_network_used,
          scientific_authority, idempotency_key
        ) VALUES ($1, $2, $3, $4, $5, $6, 'model-assisted-private', $7, $8::jsonb, $9,
          TRUE, TRUE, FALSE, $10)`,
        [intakeId, thread.id, requestMessage.id, projectId, project.program_id, model.supervisorVersion, briefCandidate.researchMode, JSON.stringify(briefCandidate), draftHash, `${idempotencyKey}:intake`]
      );
      await appendConversationIntakeEventWithClient(client, { intakeId, eventType: "request-created", status: "brief-review", summary: "A verified Research Supervisor Brief Candidate is ready for researcher review.", details: { draftHash, researchMode: briefCandidate.researchMode, supervisorTurn: true, modelExecutionUsed: true }, createdBy: "harness", idempotencyKey: `${idempotencyKey}:event`, appendMessage: false });
    }
    const id = makeId("CST");
    const result = await client.query(
      `INSERT INTO agent_conversation_supervisor_turns (
        id, thread_id, project_id, program_id, request_message_id, response_message_id,
        intake_id, routing_decision_id, deployment_id, profile_id, profile_version,
        profile_hash, supervisor_version, verifier_version, intent, research_mode,
        output, output_hash, verification, verification_hash, context_hash,
        request_hash, response_hash, input_tokens, output_tokens,
        hidden_reasoning_included, formal_record_write, external_action_requested,
        idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
        $14, $15, $16, $17::jsonb, $18, $19::jsonb, $20, $21, $22, $23, $24,
        $25, FALSE, FALSE, FALSE, $26) RETURNING *`,
      [id, thread.id, projectId, project.program_id, requestMessage.id, responseMessage.id, intakeId, model.routingDecisionId, deploymentId, model.profileId, model.profileVersion, model.profileHash, model.supervisorVersion, verification.verifierVersion, output.intent, output.researchMode, JSON.stringify(output), verification.outputHash, JSON.stringify(verification), verification.verificationHash, contextHash, model.requestHash, model.responseHash, model.inputTokens, model.outputTokens, idempotencyKey]
    );
    return { turn: mapSupervisorTurn(result.rows[0]), created: true };
  });
}

export async function getConversationSupervisorTurnByIdempotency(idempotencyKey) {
  const result = await query("SELECT * FROM agent_conversation_supervisor_turns WHERE idempotency_key = $1", [idempotencyKey]);
  return result.rowCount ? mapSupervisorTurn(result.rows[0]) : null;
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
  if (!threadResult.rowCount) return { thread: null, messages: [], intakes: [], supervisorTurns: [] };
  const thread = mapThread(threadResult.rows[0]);
  const [messageResult, intakeResult, eventResult, supervisorTurnResult] = await Promise.all([
    query("SELECT * FROM agent_conversation_messages WHERE thread_id = $1 ORDER BY sequence", [thread.id]),
    query("SELECT * FROM agent_research_intakes WHERE thread_id = $1 ORDER BY sequence", [thread.id]),
    query(`SELECT event.* FROM agent_research_intake_events event
      JOIN agent_research_intakes intake ON intake.id = event.intake_id
      WHERE intake.thread_id = $1 ORDER BY event.sequence`, [thread.id]),
    query("SELECT * FROM agent_conversation_supervisor_turns WHERE thread_id = $1 ORDER BY sequence", [thread.id])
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
    }),
    supervisorTurns: supervisorTurnResult.rows.map(mapSupervisorTurn)
  };
}
