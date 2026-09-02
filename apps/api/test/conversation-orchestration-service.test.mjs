import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceConversationWorkflow,
  approveConversationBrief,
  continueConversationLocalRetrieval,
  decideConversationPlanAndDiscovery,
  resumeConversationAutopilot,
  submitProjectConversationRequest
} from "../src/services/conversation-orchestration-service.mjs";

function baseIntake() {
  return {
    id: "INTAKE-1",
    projectId: "PRJ-1",
    programId: "PRG-1",
    researchMode: "reaction-optimization",
    draftHash: `sha256:${"1".repeat(64)}`,
    draftBrief: {},
    events: [{ id: "INTE-1", eventType: "request-created", status: "brief-review", runId: null }]
  };
}

const reviewedBrief = {
  title: "Suzuki optimization",
  researchMode: "reaction-optimization",
  objective: "Improve the Suzuki coupling yield.",
  scope: ["Suzuki coupling"],
  exclusions: ["No wet-lab execution"],
  successCriteria: ["Source-grounded conditions"],
  resourceLimits: { maxLiteratureSources: 30, maxAgentSteps: 60, maxToolCalls: 120, maxRuntimeMinutes: 90 },
  budgetNotes: "Bounded test",
  safetyBoundaries: ["Researcher approval"],
  approvedSources: ["program-library", "open-access-web"],
  requestedOutputs: ["literature-review", "structured-reaction-records", "evidence-drafts", "hypothesis-drafts", "experiment-proposals", "result-analysis"],
  informationCutoff: "2026-08-30T00:00:00.000Z",
  approvalPolicy: "researcher-gated",
  changeReason: "Reviewed from Conversation."
};

test("Conversation request creates only a local review Intake", async () => {
  let created;
  const intake = baseIntake();
  const response = await submitProjectConversationRequest("PRJ-1", { message: "Optimize Suzuki coupling yield", privacy: "private-local", idempotencyKey: "conversation-request-1" }, {
    getProjects: async () => ({ projects: [{ id: "PRJ-1", name: "Suzuki", status: "active", privacy: "private" }] }),
    createIntake: async (input) => { created = input; },
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.equal(created.intake.modelExecutionUsed, false);
  assert.equal(created.intake.externalNetworkUsed, false);
  assert.equal(created.intake.scientificAuthority, false);
  assert.equal(created.privacy, "private-local");
  assert.equal(response.latestIntake.id, intake.id);
});

test("Conversation request rejects the public simulation Project by mode", async () => {
  await assert.rejects(
    submitProjectConversationRequest("PRJ-PUBLIC-001", { message: "Start research", privacy: "private-local", idempotencyKey: "conversation-public-1" }, {
      getProjects: async () => ({ projects: [{ id: "PRJ-PUBLIC-001", name: "Public Reaction Sandbox", status: "active", mode: "public-sandbox", privacy: "Public Demo | No Unpublished Structures" }] })
    }),
    /active private Project/
  );
});

test("Conversation Brief approval reuses the authoritative Brief, Run and Plan services", async () => {
  const intake = baseIntake();
  let detail = null;
  const appended = [];
  const appendEvent = async (event) => { appended.push(event); intake.events.push({ ...event, id: `INTE-${appended.length + 1}` }); return event; };
  const response = await approveConversationBrief(intake.id, {
    brief: reviewedBrief,
    runInstruction: "Start the governed Suzuki research workflow.",
    harnessLevel: "H4",
    budget: { maxTokens: 12000, maxToolCalls: 20, maxDurationSeconds: 900, maxSteps: 20 },
    reason: "Every Brief field was reviewed.",
    idempotencyKey: "conversation-brief-1",
    researcherConfirmed: true
  }, {
    getIntake: async () => intake,
    saveBrief: async (_projectId, brief) => ({ brief: { ...brief, id: "BRF-1", version: 1 } }),
    createAutopilotPolicy: async (input) => ({ id: "APPOL-1", version: 1, mode: input.policy.mode, policyHash: input.policyHash }),
    createRun: async (_projectId, input) => {
      assert.equal(input.researchBriefId, "BRF-1");
      assert.equal(input.workflowProtocolId, "reaction-optimization-v1");
      detail = { run: { id: "RUN-1", researchBriefId: "BRF-1", researchBriefVersion: 1 }, artifacts: [], approvals: [] };
      return detail;
    },
    planRun: async () => {
      detail = { ...detail, artifacts: [{ id: "ART-PLAN", artifactType: "task-plan" }], approvals: [{ id: "APR-PLAN", approvalType: "run-plan", status: "pending" }] };
      return detail;
    },
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] }),
    getRun: async () => detail
  });
  assert.deepEqual(appended.map((event) => event.eventType), ["brief-approved", "autopilot-policy-confirmed", "run-created", "plan-created"]);
  assert.equal(appended[0].details.retrievalQueryPlan.planVersion, "research-query-plan-v2");
  assert.equal(appended[0].details.retrievalQueryPlan.researcherReviewRequired, true);
  assert.equal(appended[0].details.retrievalQueryPlan.externalActionRequested, false);
  assert.equal(response.runDetail.approvals[0].status, "pending");
});

test("Conversation Brief approval uses a verified Query Planner Model when enabled", async () => {
  const intake = baseIntake();
  let detail = null;
  let plannerInput;
  const appended = [];
  const appendEvent = async (event) => { appended.push(event); intake.events.push({ ...event, id: `INTE-${appended.length + 1}` }); return event; };
  const response = await approveConversationBrief(intake.id, {
    brief: reviewedBrief,
    runInstruction: "Start the governed Suzuki research workflow.",
    harnessLevel: "H4",
    budget: { maxTokens: 12000, maxToolCalls: 20, maxDurationSeconds: 900, maxSteps: 20 },
    reason: "Every Brief field was reviewed.",
    idempotencyKey: "conversation-brief-query-planner-1",
    researcherConfirmed: true
  }, {
    queryPlannerEnabled: true,
    generateQueryPlanner: async (input) => {
      plannerInput = input;
      return {
        output: {
          directQuery: "Improve Suzuki coupling yield direct precedent",
          analogQuery: "Improve Suzuki coupling yield related substrate analog",
          negativeQuery: "Improve Suzuki coupling yield failed conversion limitations",
          preservedTerms: ["Improve", "Suzuki", "coupling", "yield"],
          noNewStructures: true,
          publicOnly: true
        },
        requestHash: "sha256:query-request",
        responseHash: "sha256:query-response"
      };
    },
    getIntake: async () => intake,
    saveBrief: async (_projectId, brief) => ({ brief: { ...brief, id: "BRF-QUERY-1", version: 1 } }),
    createAutopilotPolicy: async (input) => ({ id: "APPOL-QUERY-1", version: 1, mode: input.policy.mode, policyHash: input.policyHash }),
    createRun: async (_projectId, input) => {
      detail = { run: { id: "RUN-QUERY-1", researchBriefId: "BRF-QUERY-1", researchBriefVersion: 1 }, artifacts: [], approvals: [] };
      assert.equal(input.workflowProtocolId, "reaction-optimization-v1");
      return detail;
    },
    planRun: async () => { detail = { ...detail, artifacts: [{ id: "ART-PLAN-QUERY", artifactType: "task-plan" }], approvals: [{ id: "APR-PLAN-QUERY", approvalType: "run-plan", status: "pending" }] }; return detail; },
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] }),
    getRun: async () => detail
  });
  assert.equal(plannerInput.operation, "query-planning");
  assert.equal(plannerInput.outputSchema.name, "research_query_planner_v1");
  assert.equal(appended[0].details.retrievalQueryPlan.queryPlanner.status, "passed");
  assert.equal(appended[0].details.retrievalQueryPlan.queryPlanner.modelRequestHash, "sha256:query-request");
  assert.equal(appended[0].details.retrievalQueryPlan.queryCandidates[1].query, "Improve Suzuki coupling yield related substrate analog");
  assert.equal(response.runDetail.approvals[0].status, "pending");
});

test("Conversation Brief approval records an explicit researcher mode reclassification", async () => {
  const intake = baseIntake();
  let detail = null;
  const appended = [];
  const appendEvent = async (event) => { appended.push(event); intake.events.push({ ...event, id: `INTE-${appended.length + 1}` }); return event; };
  const response = await approveConversationBrief(intake.id, {
    brief: { ...reviewedBrief, researchMode: "reaction-discovery", changeReason: "The question is prior-art feasibility, not yield optimization." },
    runInstruction: "Search the literature for a direct A plus B to C precedent.",
    harnessLevel: "H4",
    budget: { maxTokens: 12000, maxToolCalls: 20, maxDurationSeconds: 900, maxSteps: 20 },
    reason: "The researcher corrected the mode before Run creation.",
    idempotencyKey: "conversation-brief-mode-change-1",
    researcherConfirmed: true
  }, {
    getIntake: async () => intake,
    saveBrief: async (_projectId, brief) => ({ brief: { ...brief, id: "BRF-DISCOVERY-1", version: 1 } }),
    createAutopilotPolicy: async (input) => ({ id: "APPOL-DISCOVERY-1", version: 1, mode: input.policy.mode, policyHash: input.policyHash }),
    createRun: async (_projectId, input) => {
      assert.equal(input.researchBriefId, "BRF-DISCOVERY-1");
      assert.equal(input.workflowProtocolId, "reaction-discovery-v1");
      detail = { run: { id: "RUN-DISCOVERY-1", researchBriefId: "BRF-DISCOVERY-1", researchBriefVersion: 1 }, artifacts: [], approvals: [] };
      return detail;
    },
    planRun: async () => { detail = { ...detail, artifacts: [{ id: "ART-PLAN-DISCOVERY", artifactType: "task-plan" }], approvals: [{ id: "APR-PLAN-DISCOVERY", approvalType: "run-plan", status: "pending" }] }; return detail; },
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] }),
    getRun: async () => detail
  });
  assert.equal(appended[0].details.modeChanged, true);
  assert.equal(appended[0].details.intakeResearchMode, "reaction-optimization");
  assert.equal(appended[0].details.researchMode, "reaction-discovery");
  assert.equal(appended[0].details.modeChangeReason, "The question is prior-art feasibility, not yield optimization.");
  assert.equal(response.runDetail.approvals[0].approvalType, "run-plan");
});

test("Conversation plan approval sends only the separately confirmed public query", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1, stateVersion: 3, verifiedState: {} }, approvals: [{ id: "APR-PLAN", approvalType: "run-plan", status: "pending" }], artifacts: [] };
  const appended = [];
  const appendEvent = async (event) => { appended.push(event); intake.events.push(event); return event; };
  let externalInput;
  const response = await decideConversationPlanAndDiscovery(intake.id, {
    decision: "approved",
    startDiscovery: true,
    publicQuery: "Suzuki coupling palladium ligand yield",
    publicQueryConfirmed: true,
    providers: ["crossref", "openalex"],
    maxResults: 8,
    reason: "The Plan and public-safe query are approved.",
    idempotencyKey: "conversation-plan-1",
    researcherConfirmed: true
  }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    getRun: async () => detail,
    decideApproval: async () => {
      detail = { ...detail, run: { ...detail.run, stateVersion: 4, verifiedState: { planApproved: true } }, approvals: [{ ...detail.approvals[0], status: "approved" }] };
      return detail;
    },
    executeOnline: async (_runId, input) => {
      externalInput = input;
      detail = { ...detail, artifacts: [{ id: "ART-ONLINE", content: { findingType: "online-literature-candidates" } }] };
      return { ...detail, onlineLiteratureSearch: { search: { id: "OLS-1" }, candidates: [] } };
    },
    executeWeb: async () => ({ search: { id: "WRS-1" }, candidates: [{ id: "WRCAN-1", rank: 1, title: "Public chemistry result", url: "https://example.org/paper", domain: "example.org", snippet: "Public result", promptInjectionDetected: false, candidateHash: "sha256:web", metadataOnly: true }] }),
    autopilotAcquire: async () => ({ status: "await-researcher", reason: "no-clearly-licensed-open-pdf" }),
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.equal(externalInput.query, "Suzuki coupling palladium ligand yield");
  assert.equal(externalInput.queryPrivacy, "public");
  assert.equal(externalInput.researcherConfirmed, true);
  assert.ok(appended.some((event) => event.eventType === "discovery-completed"));
  assert.equal(appended.find((event) => event.eventType === "discovery-completed").details.webResearch.status, "completed");
  assert.equal(response.latestIntake.latestEvent.status, "source-review");
});

test("Conversation discovery automatically retries a zero result with compact chemistry keywords", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1, stateVersion: 3, verifiedState: {} }, approvals: [{ id: "APR-PLAN", approvalType: "run-plan", status: "pending" }], artifacts: [] };
  const searches = [];
  const decisions = [];
  const appended = [];
  const appendEvent = async (event) => { appended.push(event); intake.events.push(event); return event; };
  const response = await decideConversationPlanAndDiscovery(intake.id, {
    decision: "approved",
    startDiscovery: true,
    publicQuery: "判断 4-bromoanisole 与 phenylboronic acid 在 Suzuki 条件下是否可得到 4-methoxybiphenyl; 基于公开文献寻找证据 reaction conditions yield",
    publicQueryConfirmed: true,
    providers: ["crossref", "openalex"],
    maxResults: 8,
    reason: "Start the bounded public literature search.",
    idempotencyKey: "conversation-auto-retry",
    researcherConfirmed: true
  }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    getRun: async () => detail,
    decideApproval: async (approvalId, input) => {
      decisions.push({ approvalId, input });
      detail = { ...detail, run: { ...detail.run, status: input.decision === "rejected" ? "planned" : "waiting-for-researcher", stateVersion: detail.run.stateVersion + 1, verifiedState: { planApproved: true } }, approvals: detail.approvals.map((item) => item.id === approvalId ? { ...item, status: input.decision } : item) };
      return detail;
    },
    executeOnline: async (_runId, input) => {
      searches.push(input.query);
      const candidates = searches.length === 1 ? [] : [{ id: "CAND-1", title: "Relevant Suzuki precedent" }];
      detail = { ...detail, run: { ...detail.run, status: "waiting-for-researcher", stateVersion: detail.run.stateVersion + 1 }, approvals: [...detail.approvals, { id: `APR-SOURCE-${searches.length}`, approvalType: "online-source-selection", status: "pending" }], artifacts: [{ id: `ART-ONLINE-${searches.length}`, content: { findingType: "online-literature-candidates" } }], onlineLiteratureSearches: [{ search: { id: `OLS-${searches.length}`, query: input.query }, candidates, decisions: [], acquisitions: [] }] };
      return { ...detail, onlineLiteratureSearch: { search: { id: `OLS-${searches.length}`, query: input.query }, candidates } };
    },
    executeWeb: async () => ({ search: { id: "WRS-1" }, candidates: [] }),
    autopilotAcquire: async () => ({ status: "await-researcher", reason: "source-review" }),
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.equal(searches.length, 2);
  assert.equal(searches[1], "4-bromoanisole phenylboronic acid Suzuki 4-methoxybiphenyl yield");
  assert.equal(decisions[0].input.decision, "approved");
  assert.equal(decisions[1].input.decision, "rejected");
  assert.ok(appended.some((event) => event.eventType === "discovery-retry-started"));
  assert.equal(response.latestIntake.latestEvent.status, "source-review");
});

test("Conversation retry closes an empty source review before running a revised query", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "brief-approved", status: "plan-review", details: { retrievalQueryPlan: { localQuery: "A B C" } } }, { eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1, stateVersion: 5, status: "waiting-for-researcher", verifiedState: { planApproved: true } }, approvals: [{ id: "APR-PLAN", approvalType: "run-plan", status: "approved" }, { id: "APR-EMPTY", approvalType: "online-source-selection", status: "pending" }], artifacts: [], onlineLiteratureSearches: [{ search: { id: "OLS-EMPTY" }, candidates: [], decisions: [], acquisitions: [] }] };
  const decisions = [];
  let revisedQuery = null;
  const appendEvent = async (event) => { intake.events.push(event); return event; };
  await decideConversationPlanAndDiscovery(intake.id, { decision: "approved", startDiscovery: true, publicQuery: "revised Suzuki direct precedent", publicQueryConfirmed: true, providers: ["crossref"], maxResults: 8, reason: "Retry with a narrower public query.", idempotencyKey: "conversation-empty-retry", researcherConfirmed: true }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    getRun: async () => detail,
    decideApproval: async (approvalId, input) => { decisions.push({ approvalId, input }); detail = { ...detail, run: { ...detail.run, status: "planned", stateVersion: 6 }, approvals: detail.approvals.map((item) => item.id === approvalId ? { ...item, status: input.decision } : item) }; return detail; },
    executeOnline: async (_runId, input) => { revisedQuery = input.query; return { ...detail, artifacts: [{ id: "ART-RETRY", content: { findingType: "online-literature-candidates" } }], onlineLiteratureSearch: { search: { id: "OLS-RETRY" }, candidates: [{ id: "CAND-1" }] } }; },
    executeWeb: async () => ({ search: { id: "WRS-RETRY" }, candidates: [] }),
    autopilotAcquire: async () => ({ status: "await-researcher", reason: "source-review" }),
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.deepEqual(decisions.map((item) => [item.approvalId, item.input.decision]), [["APR-EMPTY", "rejected"]]);
  assert.equal(revisedQuery, "revised Suzuki direct precedent");
});

test("Conversation Autopilot continues from clearly open discovery to the next risk gate", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "brief-approved", status: "plan-review", runId: null, details: { retrievalQueryPlan: { localQuery: "A B C" } } }, { eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1, stateVersion: 3, verifiedState: {} }, approvals: [{ id: "APR-PLAN", approvalType: "run-plan", status: "pending" }], artifacts: [] };
  const appended = [];
  const appendEvent = async (event) => { appended.push(event); intake.events.push(event); return event; };
  const response = await decideConversationPlanAndDiscovery(intake.id, { decision: "approved", startDiscovery: true, publicQuery: "A B C public", publicQueryConfirmed: true, providers: ["crossref"], maxResults: 8, reason: "Start Auto Research.", idempotencyKey: "conversation-autopilot", researcherConfirmed: true }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    getRun: async () => detail,
    decideApproval: async () => { detail = { ...detail, run: { ...detail.run, stateVersion: 4, verifiedState: { planApproved: true } }, approvals: [{ ...detail.approvals[0], status: "approved" }] }; return detail; },
    executeOnline: async () => ({ ...detail, onlineLiteratureSearch: { search: { id: "OLS-AUTO" }, candidates: [] }, artifacts: [{ id: "ART-ONLINE", content: { findingType: "online-literature-candidates" } }] }),
    executeWeb: async () => ({ search: { id: "WRS-AUTO" }, candidates: [] }),
    autopilotAcquire: async () => ({ status: "approved", acquired: 1 }),
    autopilotRun: async () => ({ detail: { ...detail, run: { ...detail.run, status: "waiting-for-researcher" }, artifacts: [{ id: "ART-F", artifactType: "finding" }, { id: "ART-E", artifactType: "evidence-draft" }] }, agentic: { id: "ARO-1", fusionVerification: { observedChannels: ["lexical", "dense"] } }, stop: { reason: "experiment-proposal" } }),
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.ok(appended.some((event) => event.eventType === "local-retrieval-completed"));
  assert.equal(appended.at(-1).eventType, "workflow-advanced");
  assert.equal(appended.at(-1).details.stop.reason, "experiment-proposal");
  assert.equal(response.latestIntake.latestEvent.eventType, "workflow-advanced");
});

test("Conversation Autopilot uses an accepted revised query and does not claim source retrieval without Source Spans", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "brief-approved", details: { retrievalQueryPlan: { localQuery: "overly narrow original query" } } }, { eventType: "run-created", runId: "RUN-1" });
  const detail = { run: { id: "RUN-1", projectId: "PRJ-1", status: "planned", proposedState: { recoveryStrategy: { action: "revise-query", revisedQuery: "Suzuki OR ligand" } }, verifiedState: {} }, approvals: [], artifacts: [{ id: "ART-METADATA", artifactType: "finding", content: { findingType: "online-literature-candidates" } }] };
  const appended = [];
  let receivedQuery = null;
  await resumeConversationAutopilot(intake.id, { maxResults: 8, reason: "Resume with the reviewed recovery query.", idempotencyKey: "resume-revised", researcherConfirmed: true }, {
    getIntake: async () => intake,
    getRun: async () => detail,
    autopilotRun: async (input) => { receivedQuery = input.query; return { detail, stop: { reason: "next-risk-gate" } }; },
    appendEvent: async (event) => { appended.push(event); intake.events.push(event); return event; },
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.equal(receivedQuery, "Suzuki OR ligand");
  assert.equal(appended.some((event) => event.eventType === "local-retrieval-completed"), false);
  assert.equal(appended.at(-1).eventType, "workflow-advanced");
});

test("Conversation records a configuration blocker instead of claiming online success", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 1, stateVersion: 4, verifiedState: { planApproved: true } }, approvals: [{ id: "APR-PLAN", approvalType: "run-plan", status: "approved" }], artifacts: [] };
  const appendEvent = async (event) => { intake.events.push(event); return event; };
  const response = await decideConversationPlanAndDiscovery(intake.id, { decision: "approved", startDiscovery: true, publicQuery: "Suzuki coupling", publicQueryConfirmed: true, providers: ["crossref"], maxResults: 4, reason: "Public query approved.", idempotencyKey: "conversation-plan-blocked", researcherConfirmed: true }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    getRun: async () => detail,
    executeOnline: async () => { const error = new Error("Online Literature discovery is disabled by feature flag"); error.code = "ONLINE_LITERATURE_DISABLED"; throw error; },
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.equal(response.action.status, "blocked");
  assert.equal(response.action.code, "ONLINE_LITERATURE_DISABLED");
  assert.equal(response.latestIntake.latestEvent.eventType, "discovery-blocked");
});

test("Conversation local continuation produces only a reviewable Finding", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", status: "planned", verifiedState: { planApproved: true } }, approvals: [], artifacts: [] };
  const appendEvent = async (event) => { intake.events.push(event); return event; };
  const response = await continueConversationLocalRetrieval(intake.id, { query: "Suzuki ligand yield", maxResults: 8, modelAssist: false, reason: "Continue with reviewed sources.", idempotencyKey: "conversation-local-1", researcherConfirmed: true }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    getRun: async () => detail,
    retrieve: async () => {
      detail = { ...detail, run: { ...detail.run, status: "waiting-for-researcher" }, artifacts: [{ id: "ART-FINDING", artifactType: "finding", status: "review", sourceSpanIds: ["LIT-1:p1"] }], approvals: [{ id: "APR-FINDING", artifactId: "ART-FINDING", approvalType: "scientific-record", status: "pending" }] };
      return detail;
    },
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.equal(response.latestIntake.latestEvent.status, "scientific-review");
  assert.equal(response.runDetail.artifacts[0].status, "review");
});

test("Conversation Agentic retrieval fuses eligible channels and passes exact literature refs into the Finding", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", researchMode: "reaction-discovery", status: "planned", budget: { maxTokens: 12000, maxDurationSeconds: 900 }, verifiedState: { planApproved: true } }, approvals: [], artifacts: [], graphNodes: [{ id: "AGN-1" }] };
  const appended = [];
  const appendEvent = async (event) => { appended.push(event); intake.events.push(event); return event; };
  let planInput;
  let retrievalInput;
  const response = await continueConversationLocalRetrieval(intake.id, { query: "Can A and B form C?", maxResults: 8, modelAssist: true, retrievalMode: "agentic", allowedChannels: ["lexical", "graph"], maxRounds: 3, reason: "Run reviewed Agentic RAG.", idempotencyKey: "conversation-agentic-1", researcherConfirmed: true }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    getRun: async () => detail,
    planAgentic: async (_runId, input) => { planInput = input; return { plan: { id: "ARP-1" }, created: true }; },
    executeAgentic: async () => ({ id: "ARO-1", sourceRefs: ["LIT-1:p2", "EVD-1"], roundCount: 2, stopReason: "quality-target-reached", fusionAudit: { id: "RFA-1" }, fusionVerification: { id: "RFV-1" } }),
    retrieve: async (_runId, input) => {
      retrievalInput = input;
      detail = { ...detail, run: { ...detail.run, status: "waiting-for-researcher" }, artifacts: [{ id: "ART-FINDING", artifactType: "finding", status: "review", sourceSpanIds: ["LIT-1:p2"] }], approvals: [{ id: "APR-FINDING", artifactId: "ART-FINDING", approvalType: "scientific-record", status: "pending" }] };
      return detail;
    },
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.deepEqual(planInput.allowedChannels, ["lexical", "graph"]);
  assert.equal(planInput.maxRounds, 3);
  assert.equal(retrievalInput.modelAssist, true);
  assert.deepEqual(retrievalInput.preferredSourceRefs, ["LIT-1:p2"]);
  assert.equal(appended.at(-1).details.agenticOutcomeId, "ARO-1");
  assert.equal(appended.at(-1).details.fusionVerificationId, "RFV-1");
  assert.equal(response.runDetail.run.status, "waiting-for-researcher");
});

test("Conversation records a retrieval blocker when the returned Run failed without a new Finding", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", status: "planned", verifiedState: { planApproved: true } }, approvals: [], artifacts: [{ id: "ART-ONLINE", artifactType: "finding", status: "approved", sourceSpanIds: [] }] };
  const appendEvent = async (event) => { intake.events.push(event); return event; };
  const response = await continueConversationLocalRetrieval(intake.id, { query: "Suzuki ligand yield", maxResults: 8, modelAssist: true, reason: "Continue with reviewed sources.", idempotencyKey: "conversation-local-failed", researcherConfirmed: true }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    getRun: async () => detail,
    retrieve: async () => {
      detail = { ...detail, run: { ...detail.run, status: "failed", verifiedState: { ...detail.run.verifiedState, executionError: "Provider Adapter unavailable", executionErrorCode: "MODEL_PROVIDER_FALLBACK_ADAPTER_UNAVAILABLE" } } };
      return detail;
    },
    appendEvent,
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] })
  });
  assert.equal(response.action.status, "blocked");
  assert.equal(response.action.code, "MODEL_PROVIDER_FALLBACK_ADAPTER_UNAVAILABLE");
  assert.equal(response.latestIntake.latestEvent.eventType, "local-retrieval-blocked");
});

test("Conversation Workflow advance records only the architecture-defined action result", async () => {
  const intake = baseIntake();
  intake.events.push({ eventType: "run-created", status: "plan-review", runId: "RUN-1" });
  let detail = { run: { id: "RUN-1", status: "planned" }, artifacts: [{ id: "ART-FINDING" }] };
  const response = await advanceConversationWorkflow(intake.id, { query: "Suzuki ligand yield", maxResults: 8, reason: "Advance one safe stage.", idempotencyKey: "conversation-advance-1", researcherConfirmed: true }, {
    getIntake: async () => intake,
    getEvent: async () => null,
    advance: async () => ({ detail, event: { id: "WAE-1", action: "create-structured-extraction" }, created: true }),
    appendEvent: async (event) => { intake.events.push(event); return event; },
    getConversation: async () => ({ thread: { id: "CTH-1" }, messages: [], intakes: [intake] }),
    getRun: async () => detail
  });
  assert.equal(response.latestIntake.latestEvent.eventType, "workflow-advanced");
  assert.equal(response.latestIntake.latestEvent.details.action, "create-structured-extraction");
});
