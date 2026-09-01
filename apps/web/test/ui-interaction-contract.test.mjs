import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const onlineLiterature = fs.readFileSync(new URL("../src/v2/OnlineLiteraturePanel.tsx", import.meta.url), "utf8");
const conversation = fs.readFileSync(new URL("../src/v2/ConversationPage.tsx", import.meta.url), "utf8");
const styles = fs.readFileSync(new URL("../src/v2/styles.css", import.meta.url), "utf8");

test("online literature Tool and Skill controls expose pressed state and the shared active class", () => {
  assert.match(onlineLiterature, /aria-pressed=\{resourceType === "tool"\}/);
  assert.match(onlineLiterature, /aria-pressed=\{resourceType === "skill"\}/);
  assert.equal((onlineLiterature.match(/\? "is-active" : ""/g) || []).length >= 2, true);
  assert.doesNotMatch(onlineLiterature, /resourceType === "(?:tool|skill)" \? "active"/);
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

test("Research Workspace exposes bounded Query Plan and deployment-gated Dense/Agentic RAG", () => {
  assert.match(conversation, /<QueryPlanPreview plan=\{retrievalQueryPlan\}/);
  assert.match(conversation, /aria-pressed=\{retrievalMode === "lexical"\}/);
  assert.match(conversation, /aria-pressed=\{retrievalMode === "agentic"\}/);
  assert.match(conversation, /Dense Literature RAG/);
  assert.match(conversation, /denseRuntimeQuery\.data\?\.ready/);
  assert.match(conversation, /Profile, two held-out Cases, Build, Parity and deployment required/);
  assert.match(conversation, /retrievalMode, allowedChannels, maxRounds:/);
  assert.match(conversation, /Continue Auto Research/);
  assert.match(conversation, /advanced-retrieval-controls/);
  assert.match(conversation, /resumeConversationAutopilot/);
  assert.match(conversation, /detail\?\.autopilotDecisions/);
  assert.match(conversation, /Autopilot activity/);
  assert.match(styles, /\.autopilot-decision-list/);
});
