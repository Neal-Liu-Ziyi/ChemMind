import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const onlineLiterature = fs.readFileSync(new URL("../src/v2/OnlineLiteraturePanel.tsx", import.meta.url), "utf8");
const conversation = fs.readFileSync(new URL("../src/v2/ConversationPage.tsx", import.meta.url), "utf8");
const app = fs.readFileSync(new URL("../src/v2/App.tsx", import.meta.url), "utf8");
const agentRuntime = fs.readFileSync(new URL("../src/v2/AgentRuntimePage.tsx", import.meta.url), "utf8");
const episodeExport = fs.readFileSync(new URL("../src/v2/EpisodeExportPanel.tsx", import.meta.url), "utf8");
const replay = fs.readFileSync(new URL("../src/v2/ReplayPage.tsx", import.meta.url), "utf8");
const styles = fs.readFileSync(new URL("../src/v2/styles.css", import.meta.url), "utf8");
const authGate = fs.readFileSync(new URL("../src/v2/AuthGate.tsx", import.meta.url), "utf8");
const experiments = fs.readFileSync(new URL("../src/v2/ExperimentsPage.tsx", import.meta.url), "utf8");

test("online literature Tool and Skill controls expose pressed state and the shared active class", () => {
  assert.match(onlineLiterature, /aria-pressed=\{resourceType === "tool"\}/);
  assert.match(onlineLiterature, /aria-pressed=\{resourceType === "skill"\}/);
  assert.equal((onlineLiterature.match(/\? "is-active" : ""/g) || []).length >= 2, true);
  assert.doesNotMatch(onlineLiterature, /resourceType === "(?:tool|skill)" \? "active"/);
});

test("login is a server-backed gate with accessible password and session controls", () => {
  assert.match(authGate, /accountRequest<AccountSession>\(['"]session['"]\)/);
  assert.match(authGate, /accountRequest<AccountSession>\(['"]login['"],\s*['"]POST['"],\s*\{username,\s*password\}\)/);
  assert.match(authGate, /autoComplete="username"/);
  assert.match(authGate, /autoComplete="current-password"/);
  assert.match(authGate, /显示密码/);
  assert.match(authGate, /initialLoginLanguage/);
  assert.match(authGate, /localStorage\.getItem\(INTERFACE_LANGUAGE_KEY\)\s*===\s*['"]zh['"]\s*\?\s*['"]zh['"]\s*:\s*['"]en['"]/);
  assert.match(authGate, /aria-pressed=\{language\s*===\s*['"]en['"]\}/);
  assert.match(authGate, /aria-pressed=\{language\s*===\s*['"]zh['"]\}/);
  assert.match(authGate, /setLanguage\(['"]en['"]\)/);
  assert.match(authGate, /setLanguage\(['"]zh['"]\)/);
  assert.match(app, /auth\.logout\(\)/);
  assert.match(styles, /\.login-shell/);
  assert.match(styles, /\.login-language-switch/);
});

test("icon buttons retain a stable touch target inside flex action groups", () => {
  const rule = styles.match(/(?:^|\n)\.icon-button\s*\{([^}]*)\}/)?.[1] || "";
  assert.match(rule, /width:\s*34px/);
  assert.match(rule, /height:\s*34px/);
  assert.match(rule, /min-width:\s*34px/);
  assert.match(rule, /min-height:\s*34px/);
  assert.match(rule, /flex:\s*0 0 34px/);
});

test("literature document actions use a full row and never split button labels", () => {
  const headingRule = styles.match(/(?:^|\n)\.literature-document-heading\s*\{([^}]*)\}/)?.[1] || "";
  const actionsRule = styles.match(/(?:^|\n)\.literature-actions\s*\{([^}]*)\}/)?.[1] || "";
  const buttonRule = styles.match(/(?:^|\n)\.literature-actions \.button\s*\{([^}]*)\}/)?.[1] || "";

  assert.match(headingRule, /display:\s*grid/);
  assert.match(headingRule, /grid-template-columns:\s*minmax\(0, 1fr\)/);
  assert.match(actionsRule, /width:\s*100%/);
  assert.match(actionsRule, /flex-wrap:\s*wrap/);
  assert.match(buttonRule, /white-space:\s*nowrap/);
  assert.match(buttonRule, /flex:\s*0 0 auto/);
});

test("literature and source routes inherit the shared product-page width", () => {
  const routeRule = styles.match(/(?:^|\n)\.route-page\s*\{([^}]*)\}/)?.[1] || "";

  assert.match(routeRule, /max-width:\s*1540px/);
  assert.doesNotMatch(styles, /(?:^|\n)\.sources-page\s*\{[^}]*max-width:/);
});

test("literature workspace separates current Project documents from Program sources", () => {
  const literature = fs.readFileSync(new URL("../src/v2/LiteratureWorkspace.tsx", import.meta.url), "utf8");
  assert.match(literature, /Current Project/);
  assert.match(literature, /Current Program/);
  assert.match(literature, /document\.linkedToProject/);
  assert.match(literature, /Only PDFs explicitly linked to this Project are shown/);
});

test("reaction records keep chemistry details at readable product-surface sizes", () => {
  const structureCodeRule = styles.match(/(?:^|\n)\.reaction-structure code\s*\{([^}]*)\}/)?.[1] || "";
  const componentRule = styles.match(/(?:^|\n)\.reaction-component-groups em\s*\{([^}]*)\}/)?.[1] || "";
  const metaRule = styles.match(/(?:^|\n)\.reaction-meta span\s*\{([^}]*)\}/)?.[1] || "";
  const encodingRule = styles.match(/(?:^|\n)\.reaction-encoding-list code\s*\{([^}]*)\}/)?.[1] || "";

  assert.match(structureCodeRule, /font-size:\s*calc\(11px \+ var\(--text-increase\)\)/);
  assert.match(componentRule, /font-size:\s*calc\(11px \+ var\(--text-increase\)\)/);
  assert.match(metaRule, /font-size:\s*calc\(10px \+ var\(--text-increase\)\)/);
  assert.match(encodingRule, /font-size:\s*calc\(10px \+ var\(--text-increase\)\)/);
  for (const rule of [structureCodeRule, componentRule, metaRule, encodingRule]) assert.match(rule, /line-height:/);
});

test("experiment result numeric fields accept decimal chemistry measurements", () => {
  for (const label of ["Component amount", "Equivalents"]) {
    assert.match(experiments, new RegExp(`aria-label="${label}"[^>]*step="any"`));
  }
  for (const label of ["Temperature C", "Duration hours", "Yield %", "Selectivity %"]) {
    assert.match(experiments, new RegExp(`<span>${label}<\\/span><input[^>]*step="any"`));
  }
});

test("Research Workspace exposes bounded Query Plan and deployment-gated Dense/Agentic RAG", () => {
  assert.match(conversation, /<QueryPlanPreview plan=\{retrievalQueryPlan\}/);
  assert.match(conversation, /auto-retrieval-route/);
  assert.match(conversation, /automatically includes every eligible deployed channel/);
  assert.doesNotMatch(conversation, /retrieval-mode-control/);
  assert.doesNotMatch(conversation, /setRetrievalMode/);
  assert.match(conversation, /denseRuntimeQuery\.data\?\.ready/);
  assert.match(conversation, /Automatic retrieval route/);
  assert.doesNotMatch(conversation, /Dense Literature RAG/);
  assert.doesNotMatch(conversation, /retrieval-channel-options/);
  assert.match(conversation, /retrievalMode: "agentic", allowedChannels, maxRounds: 3/);
  assert.match(conversation, /Continue ChemMind/);
  assert.match(conversation, /advanced-retrieval-controls/);
  assert.match(conversation, /resumeConversationAutopilot/);
  assert.match(conversation, /literatureQuery/);
  assert.match(conversation, /searchableSourceCount/);
  assert.match(conversation, /autoResearchRouteVisible/);
  assert.match(conversation, /autoResearchCanRun/);
  assert.match(conversation, /Waiting for recovery/);
  assert.match(conversation, /No searchable PDF source is ready/);
  assert.match(conversation, /Waiting for sources/);
  assert.match(conversation, /Run is waiting for the next governed state/);
  assert.match(conversation, /attributedRecovery/);
  assert.match(conversation, /autopilot-action-status/);
  assert.match(conversation, /detail\?\.autopilotDecisions/);
  assert.match(conversation, /Autopilot activity/);
  assert.match(styles, /\.autopilot-decision-list/);
  assert.match(conversation, /pendingMessage/);
  assert.match(conversation, /is-typing/);
  assert.match(conversation, /Sending…/);
  assert.match(styles, /@keyframes conversation-typing/);
  assert.match(styles, /\.attention-scroll \.compact-ledger > div/);
  assert.match(conversation, /conversationBodyRef/);
  assert.match(conversation, /conversationBodyRef\.current\?\.parentElement/);
  assert.match(conversation, /scroll\.scrollTo\(\{ top: scroll\.scrollHeight/);
  assert.match(conversation, /Starting ChemMind/);
  assert.match(conversation, /No Source Candidates Found/);
  assert.match(conversation, /Retry Online Discovery/);
  assert.match(conversation, /pendingNonDiscoveryGate/);
  assert.match(conversation, /settledEmptySearchRetry/);
  assert.match(conversation, /pendingEmptySourceReview/);
  assert.match(conversation, /pendingApprovalSummary/);
  assert.match(conversation, /attentionSummary/);
  assert.match(conversation, /Acquire selected open PDFs/);
  assert.match(conversation, /attention-queue-summary/);
  assert.match(conversation, /sourceAcquisitionNeeded/);
  assert.match(conversation, /online-source-review/);
  assert.match(conversation, /Next step: acquire selected open PDFs/);
  assert.match(conversation, /approval\.approvalType === "online-source-selection" && approval\.status === "pending"/);
  assert.match(conversation, /onlineRetryReady/);
  assert.match(conversation, /Review required before online retry/);
  assert.match(conversation, /Open Review Queue/);
  assert.match(conversation, /batchDecideCandidates/);
  assert.match(conversation, /Select all undecided candidates/);
  assert.match(conversation, /Select checked/);
  assert.match(conversation, /Reject checked/);
  assert.match(conversation, /CandidatePreviewDialog/);
  assert.match(conversation, /Preview.*预览/);
  assert.match(conversation, /Metadata only · not Evidence/);
  assert.match(styles, /\.candidate-preview-dialog/);
  const candidateMutation = conversation.match(/const decideCandidate[\s\S]*?const decideApproval/)?.[0] || "";
  assert.doesNotMatch(candidateMutation, /setSourceConfirmed\(false\)/);
  assert.match(conversation, /activateEnhancedScholarlySearch/);
  assert.match(conversation, /Activate Google Scholar/);
  assert.match(conversation, /Evaluate & Activate/);
  assert.match(styles, /\.autopilot-live-operation/);
});

test("Research Brief has one editing source while allowing explicit mode reclassification", () => {
  assert.match(app, /project-conversation/);
  assert.match(app, /conversationBriefLocked/);
  assert.match(app, /Open Research Workspace/);
  assert.match(app, /Candidate ready for review/);
  assert.match(conversation, /originalResearchMode/);
  assert.match(conversation, /modeChanged/);
  assert.match(conversation, /Research mode reclassified by researcher/);
});

test("Review Queue approvals continue the current Project Autopilot instead of leaving a ready Stage stranded", () => {
  assert.match(agentRuntime, /view === "reviews" && variables\.decision === "approved"/);
  assert.match(agentRuntime, /api\.projectConversation\(project\.id\)/);
  assert.match(agentRuntime, /conversation\.runDetail\?\.run\.id === next\.run\.id/);
  assert.match(agentRuntime, /api\.resumeConversationAutopilot\(conversation\.latestIntake\.id/);
  assert.match(agentRuntime, /ChemMind continued to the next necessary human gate/);
});

test("custom researcher confirmation controls remain keyboard and browser-checkable", () => {
  const confirmationRule = styles.match(/(?:^|\n)\.researcher-confirmation input\s*\{([^}]*)\}/)?.[1] || "";
  assert.doesNotMatch(confirmationRule, /pointer-events:\s*none/);
  const attentionPaneRule = styles.match(/(?:^|\n)\.research-attention-pane\s*\{([^}]*)\}/)?.[1] || "";
  assert.match(attentionPaneRule, /overflow:\s*clip/);
});

test("Entropy cleanup actions occupy a full ledger row", () => {
  const actionRule = styles.match(/(?:^|\n)\.entropy-panel \.compact-ledger > div > \.approval-actions\s*\{([^}]*)\}/)?.[1] || "";
  assert.match(actionRule, /grid-column:\s*1 \/ -1/);
  assert.match(actionRule, /grid-template-columns:\s*minmax\(0, 1fr\) auto/);
  assert.match(actionRule, /min-width:\s*0/);
});

test("Provider and online-literature ledgers preserve readable columns and query headings", () => {
  const providerRule = styles.match(/(?:^|\n)\.provider-evaluation-panel \.compact-ledger > div,\n\.online-evaluation-ledger > div\s*\{([^}]*)\}/)?.[1] || "";
  const queryRule = styles.match(/(?:^|\n)\.online-candidate-review \.section-heading h3\s*\{([^}]*)\}/)?.[1] || "";
  assert.match(providerRule, /grid-template-columns:\s*minmax\(180px, 1\.35fr\) minmax\(120px, 1fr\) minmax\(140px, 1fr\)/);
  assert.match(providerRule, /align-items:\s*start/);
  assert.match(queryRule, /font-size:\s*calc\(13px \+ var\(--text-increase\)\)/);
  assert.match(queryRule, /max-height:\s*4\.2em/);
  assert.match(queryRule, /overflow-wrap:\s*anywhere/);
});

test("Entropy records and chemistry model controls reflow without overlap", () => {
  const entropyRule = styles.match(/(?:^|\n)\.entropy-panel \.compact-ledger > div:not\(\.approval-actions\)\s*\{([^}]*)\}/)?.[1] || "";
  const chemistryRule = styles.match(/(?:^|\n)\.chemistry-model-panel > \.management-form-grid\s*\{([^}]*)\}/)?.[1] || "";
  assert.match(entropyRule, /grid-template-columns:\s*minmax\(105px, 130px\) minmax\(120px, 1fr\) minmax\(0, 1\.5fr\)/);
  assert.match(entropyRule, /align-items:\s*start/);
  assert.match(chemistryRule, /padding-top:\s*10px/);
});

test("Agent Team renders only instantiated Run agents and no duplicate configuration surfaces", () => {
  assert.match(agentRuntime, /const runtimeAgents = useMemo/);
  assert.match(agentRuntime, /No Agent instances yet/);
  assert.match(agentRuntime, /detail\?\.steps/);
  assert.doesNotMatch(agentRuntime, /<OnlineLiteraturePanel/);
  assert.doesNotMatch(agentRuntime, /<ProviderEvaluationPanel/);
  assert.doesNotMatch(agentRuntime, /<ChemistryModelPanel/);
  assert.doesNotMatch(agentRuntime, /<MemoryGovernancePanel/);
  assert.doesNotMatch(agentRuntime, /<AgentTeamPanel/);
  assert.doesNotMatch(agentRuntime, /className="workspace-section create-run-section"/);
  const rosterRule = styles.match(/(?:^|\n)\.agent-role-strip\s*\{([^}]*)\}/)?.[1] || "";
  assert.match(rosterRule, /repeat\(auto-fit, minmax\(220px, 1fr\)\)/);
});

test("Agent Team can review all completion requirements with one researcher confirmation", () => {
  assert.match(agentRuntime, /decideAllRequirements/);
  assert.match(agentRuntime, /Review all remaining/);
  assert.match(agentRuntime, /Record all remaining/);
  assert.match(agentRuntime, /requirementEvidence\(detail, requirement\)/);
  assert.match(agentRuntime, /Each Requirement keeps its own approved Artifact and Candidate evidence links/);
});

test("review and Agent Team views load scientific loop inputs for approved Proposal queue repair", () => {
  assert.match(agentRuntime, /queryKey: \["scientific-loop-inputs", selectedRunId\][\s\S]*?enabled: Boolean\(selectedRunId\)/);
});

test("researcher-facing pages conceal opaque database identities without removing audit data", () => {
  assert.match(styles, /Internal database identities stay in APIs and exports/);
  assert.match(styles, /\.record-id,/);
  assert.match(styles, /section:has\(#requirement-title\).*researcher-confirmation small/);
  assert.match(styles, /\.experiment-queue-v2 > article \{ display: grid; grid-template-columns: minmax\(0, 1fr\) auto/);
  assert.doesNotMatch(app, /Run \$\{activeRun\?\.id\} is bound/);
  assert.doesNotMatch(replay, /term\(event\.entityType\)\} · \{event\.entityId/);
  assert.doesNotMatch(episodeExport, /episode\.packageVersion\} · \{episode\.id/);
  assert.doesNotMatch(episodeExport, /episode\.manifestHash\.slice/);
});

test("Agent Team cards and top navigation cannot expand beyond their responsive tracks", () => {
  assert.match(styles, /\.runtime-detail-grid\s*\{[^}]*align-items:\s*start/);
  assert.match(styles, /\.episode-export-actions\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fit, minmax\(190px, 1fr\)\)/);
  assert.match(styles, /\.episode-export-actions \.button\s*\{[^}]*overflow-wrap:\s*anywhere/);
  assert.match(styles, /\.episode-export-panel > \.episode-export-form/);
  assert.match(styles, /\.context-delta-panel > \.management-form-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
  assert.match(styles, /@media \(max-width: 1280px\)[\s\S]*?\.topbar\s*\{[^}]*grid-template-columns:\s*190px minmax\(0, 1fr\) 94px/);
  assert.match(styles, /\.brand small\s*\{[^}]*text-overflow:\s*ellipsis/);
  assert.match(episodeExport, /className="episode-export-files"/);
  assert.match(agentRuntime, /traceCountTotal/);
  assert.doesNotMatch(agentRuntime, /String\(episode\.manifest\.traceCounts\)/);
});
