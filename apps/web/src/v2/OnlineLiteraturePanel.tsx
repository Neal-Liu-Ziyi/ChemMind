import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, CheckCircle2, ExternalLink, Globe2, Play, Plus, Search, ShieldCheck } from "lucide-react";
import { api, ApiError } from "./api";
import type { AgentRunDetail, CapabilityEvaluationStatus, OnlineLiteratureCandidate } from "./types";
import { useTranslation } from "./localization";

type ResourceType = "tool" | "skill";

function label(value: string) {
  return value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function OnlineLiteraturePanel({ detail, onRefresh, onNotice }: {
  detail: AgentRunDetail;
  onRefresh: (detail: AgentRunDetail) => Promise<void>;
  onNotice: (message: string) => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const runtimeQuery = useQuery({ queryKey: ["capability-evaluation-status"], queryFn: api.capabilityEvaluationStatus });
  const runtime = runtimeQuery.data;
  const [resourceType, setResourceType] = useState<ResourceType>("tool");
  const [capabilityVersion, setCapabilityVersion] = useState<"v2" | "v3">("v2");
  const resourceId = resourceType === "tool"
    ? capabilityVersion === "v3" ? "discover-online-literature-v3" : "discover-online-literature-v2"
    : capabilityVersion === "v3" ? "online-literature-discovery-skill-v3" : "online-literature-discovery-skill-v2";
  const resourceVersion = resourceType === "tool" ? "1" : capabilityVersion === "v3" ? "3" : "2";
  const resource = runtime?.resources.find((item) => item.resourceType === resourceType && item.resourceId === resourceId) || null;
  const [caseName, setCaseName] = useState("Suzuki public literature held-out case");
  const [caseQuery, setCaseQuery] = useState("Suzuki coupling palladium ligand optimization");
  const [caseReason, setCaseReason] = useState("Freeze one public held-out Capability evaluation case.");
  const [caseConfirmed, setCaseConfirmed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMax, setSearchMax] = useState(8);
  const [searchProviders, setSearchProviders] = useState(["chemrxiv", "crossref", "openalex"]);
  const [searchReason, setSearchReason] = useState("Discover DOI-bound public scholarly metadata for researcher review.");
  const [searchConfirmed, setSearchConfirmed] = useState(false);
  const [decisionReason, setDecisionReason] = useState("Select this exact Candidate for governed legal acquisition and Source verification.");
  const [decisionConfirmed, setDecisionConfirmed] = useState(false);

  const refreshRuntime = async () => queryClient.invalidateQueries({ queryKey: ["capability-evaluation-status"] });
  const resourceCases = useMemo(() => (runtime?.cases || []).filter((item) => item.resourceType === resourceType && item.resourceId === resourceId), [runtime, resourceType, resourceId]);
  const resourceRuns = useMemo(() => (runtime?.runs || []).filter((item) => item.resourceType === resourceType && item.resourceId === resourceId), [runtime, resourceType, resourceId]);
  const resourceSets = useMemo(() => (runtime?.sets || []).filter((item) => item.resourceType === resourceType && item.resourceId === resourceId), [runtime, resourceType, resourceId]);
  const passingRuns = resourceRuns.filter((item) => item.status === "passed" && resourceCases.some((evaluationCase) => evaluationCase.id === item.caseId && evaluationCase.split === "held-out"));
  const passingSet = [...resourceSets].reverse().find((item) => item.status === "passed") || null;
  const onlineResources = (runtime?.resources || []).filter((item) => ["discover-online-literature-v2", "online-literature-discovery-skill-v2"].includes(item.resourceId));
  const allDeployed = onlineResources.length === 2 && onlineResources.every((item) => item.deployed);
  const googleScholarConfigured = Boolean(runtime?.onlineLiterature.providers.find((provider) => provider.id === "google-scholar")?.configured);
  const googleScholarDeployed = (runtime?.resources || []).filter((item) => ["discover-online-literature-v3", "online-literature-discovery-skill-v3"].includes(item.resourceId)).length === 2 && (runtime?.resources || []).filter((item) => ["discover-online-literature-v3", "online-literature-discovery-skill-v3"].includes(item.resourceId)).every((item) => item.deployed);

  const createCase = useMutation({
    mutationFn: () => api.createCapabilityEvaluationCase({
      resourceType,
      resourceId,
      resourceVersion,
      name: caseName.trim(),
      split: "held-out",
      definition: resourceType === "tool" ? {
        request: { query: caseQuery.trim(), queryPrivacy: "public", providers: capabilityVersion === "v3" ? ["chemrxiv", "crossref", "openalex", "google-scholar"] : ["chemrxiv", "crossref", "openalex"], maxResults: 8, resolveOpenAccess: true },
        adapterVersion: "scholarly-discovery-adapter-v2",
        requiredProviders: capabilityVersion === "v3" ? ["chemrxiv", "crossref", "openalex", "google-scholar"] : ["chemrxiv", "crossref", "openalex"],
        minCandidates: 1,
        minDoiCoverage: 0.5,
        minAccessLabelCoverage: 1
      } : {
        scenario: caseName.trim(),
        request: { roleId: "retrieval-worker", researchMode: detail.run.researchMode, serverDomain: "scholarly-discovery", capability: "governed online literature discovery workflow", operation: "search", target: "public scholarly metadata", requiredInputs: ["query", "providers"], expectedOutput: "metadata-only DOI candidates", requiredScopes: ["online-literature:search"], sideEffectLevel: "draft-only", privacyScope: "public", latencyClass: "interactive", maxCandidates: 1, instructionTokenBudget: 700 },
        allowedTools: [capabilityVersion === "v3" ? "discover-online-literature-v3" : "discover-online-literature-v2"],
        allowedScopes: ["online-literature:search"],
        maxInstructionTokens: 700
      },
      reason: caseReason.trim(),
      idempotencyKey: `capability-case:${resourceType}:${Date.now()}`
    }),
    onSuccess: async () => { await refreshRuntime(); setCaseConfirmed(false); onNotice(`${label(resourceType)} held-out Case created.`); },
    onError: (error) => onNotice(error instanceof ApiError || error instanceof Error ? error.message : "Capability Case could not be created.")
  });

  const runCase = useMutation({
    mutationFn: (caseId: string) => api.runCapabilityEvaluationCase(caseId, { reason: "Execute the exact frozen held-out Capability Case.", idempotencyKey: `capability-run:${caseId}` }),
    onSuccess: async ({ evaluationRun }) => { await refreshRuntime(); onNotice(`Capability Evaluation ${evaluationRun.status}.`); },
    onError: (error) => onNotice(error instanceof ApiError || error instanceof Error ? error.message : "Capability Case could not run.")
  });

  const createSet = useMutation({
    mutationFn: () => api.createCapabilityEvaluationSet({ resourceType, resourceId, resourceVersion, evaluationRunIds: passingRuns.slice(-2).map((item) => item.id), reason: "Require two distinct passing held-out Capability Cases.", idempotencyKey: `capability-set:${resourceType}:${Date.now()}` }),
    onSuccess: async ({ evaluationSet }) => { await refreshRuntime(); onNotice(`Capability Set ${evaluationSet.status}.`); },
    onError: (error) => onNotice(error instanceof ApiError || error instanceof Error ? error.message : "Capability Set could not be created.")
  });

  const deploy = useMutation({
    mutationFn: () => {
      if (!resource?.resourceHash || !passingSet) throw new Error("Passing Set and Resource hash are required.");
      return api.decideCapabilityDeployment(resourceType, resourceId, resourceVersion, { evaluationSetId: passingSet.id, expectedResourceHash: resource.resourceHash, expectedSetHash: passingSet.setHash, action: "activate", reason: "Activate this exact passing Capability version for governed use.", idempotencyKey: `capability-deploy:${resourceType}:${Date.now()}` });
    },
    onSuccess: async () => { await refreshRuntime(); onNotice(`${label(resourceType)} deployed.`); },
    onError: (error) => onNotice(error instanceof ApiError || error instanceof Error ? error.message : "Capability deployment failed.")
  });

  const search = useMutation({
    mutationFn: () => api.executeOnlineLiteratureSearch(detail.run.id, { expectedRunStateVersion: detail.run.stateVersion, query: searchQuery.trim(), queryPrivacy: "public", providers: searchProviders, maxResults: searchMax, resolveOpenAccess: true, reason: searchReason.trim(), idempotencyKey: `online-literature:${Date.now()}` }),
    onSuccess: async (next) => { await onRefresh(next); setSearchConfirmed(false); onNotice("Online literature Candidates are ready for review."); },
    onError: (error) => onNotice(error instanceof ApiError || error instanceof Error ? error.message : "Online literature search failed.")
  });

  const decideCandidate = useMutation({
    mutationFn: ({ candidate, decision }: { candidate: OnlineLiteratureCandidate; decision: "selected-for-acquisition" | "rejected" }) => api.decideOnlineLiteratureCandidate(candidate.id, { decision, expectedCandidateHash: candidate.candidateHash, reason: decisionReason.trim(), idempotencyKey: `online-candidate:${candidate.id}:${decision}` }),
    onSuccess: async () => { await onRefresh(await api.agentRun(detail.run.id)); setDecisionConfirmed(false); onNotice("Online literature Candidate decision recorded."); },
    onError: (error) => onNotice(error instanceof ApiError || error instanceof Error ? error.message : "Candidate decision failed.")
  });

  const acquireCandidate = useMutation({
    mutationFn: ({ candidate, decisionId }: { candidate: OnlineLiteratureCandidate; decisionId: string }) => api.acquireOnlineLiteratureCandidate(candidate.id, { candidateDecisionId: decisionId, expectedCandidateHash: candidate.candidateHash, reason: decisionReason.trim(), idempotencyKey: `online-acquisition:${candidate.id}` }),
    onSuccess: async () => { await onRefresh(await api.agentRun(detail.run.id)); await queryClient.invalidateQueries(); setDecisionConfirmed(false); onNotice("Open-access PDF ingested into Program Sources for Source Span extraction."); },
    onError: (error) => onNotice(error instanceof ApiError || error instanceof Error ? error.message : "Open-access acquisition failed.")
  });

  const latestSearch = detail.onlineLiteratureSearches?.at(-1) || null;
  const decidedCandidateIds = new Set(latestSearch?.decisions.map((item) => item.candidateId) || []);
  const canSearch = runtime?.onlineLiterature.enabled && allDeployed && detail.run.status === "planned" && detail.run.verifiedState.planApproved === true && (!searchProviders.includes("google-scholar") || (googleScholarConfigured && googleScholarDeployed));

  return <section className="workspace-section online-literature-panel">
    <div className="section-heading compact-heading"><div><div className="section-kicker"><Globe2 size={15} /> {t("External scholarly sources", "外部学术来源")}</div><h2>{t("Online Literature", "在线文献")}</h2></div><span className={`record-status ${allDeployed ? "status-approved" : "status-pending"}`}>{allDeployed ? t("Deployed", "已部署") : t("Evaluation required", "需要评估")}</span></div>
    <div className="runtime-boundary"><ShieldCheck size={17} /><div><strong>{!runtime?.onlineLiterature.enabled ? "Network feature disabled" : allDeployed ? "Online discovery ready" : "Network feature enabled · deployment required"}</strong><span>{runtime ? `${runtime.onlineLiterature.providers.map((provider) => `${provider.id}:${provider.configured ? "ready" : "not configured"}`).join(" · ")} · metadata only · no formal write` : "Loading governed provider status"}</span></div></div>
    <div className="online-literature-grid">
      <div className="online-evaluation-controls">
        <div className="segmented-control" aria-label={t("Capability type", "能力类型")}><button type="button" aria-pressed={resourceType === "tool"} className={resourceType === "tool" ? "is-active" : ""} onClick={() => setResourceType("tool")}>{t("Tool", "工具")}</button><button type="button" aria-pressed={resourceType === "skill"} className={resourceType === "skill" ? "is-active" : ""} onClick={() => setResourceType("skill")}>{t("Skill", "技能")}</button></div>
        <div className="segmented-control" aria-label={t("Capability version", "能力版本")}><button type="button" aria-pressed={capabilityVersion === "v2"} className={capabilityVersion === "v2" ? "is-active" : ""} onClick={() => setCapabilityVersion("v2")}>{t("v2 · Standard scholarly search", "v2 · 标准学术检索")}</button><button type="button" aria-pressed={capabilityVersion === "v3"} className={capabilityVersion === "v3" ? "is-active" : ""} onClick={() => setCapabilityVersion("v3")}>{t("v3 · Extended scholarly search", "v3 · 增强学术检索")}</button></div>
        <label className="field-group"><span>{t("Case name", "Case 名称")}</span><input value={caseName} onChange={(event) => setCaseName(event.target.value)} /></label>
        {resourceType === "tool" && <label className="field-group"><span>{t("Public held-out query", "公开留出查询")}</span><input value={caseQuery} onChange={(event) => setCaseQuery(event.target.value)} /></label>}
        <label className="field-group"><span>{t("Reason", "原因")}</span><textarea rows={2} value={caseReason} onChange={(event) => setCaseReason(event.target.value)} /></label>
        <label className="researcher-confirmation"><input type="checkbox" checked={caseConfirmed} onChange={(event) => setCaseConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{caseConfirmed && <Check size={14} />}</span><span>{t("I confirm this public held-out Case.", "我确认此公开留出 Case。")}</span></label>
        <button className="button button-secondary" type="button" disabled={!caseConfirmed || !caseName.trim() || (resourceType === "tool" && !caseQuery.trim()) || createCase.isPending} onClick={() => createCase.mutate()}><Plus size={15} /> {t("Create Case", "创建 Case")}</button>
      </div>
      <div className="compact-ledger online-evaluation-ledger">
        {resourceCases.map((evaluationCase) => { const evaluationRun = resourceRuns.find((item) => item.caseId === evaluationCase.id); return <div key={evaluationCase.id}><span>{evaluationCase.split} · {evaluationCase.name}</span><strong>{evaluationRun ? label(evaluationRun.status) : "Not run"}</strong><small>{evaluationCase.definitionHash.slice(0, 18)}…</small>{!evaluationRun && <button className="button button-secondary" type="button" disabled={runCase.isPending || (resourceType === "tool" && !runtime?.onlineLiterature.enabled)} onClick={() => runCase.mutate(evaluationCase.id)}><Play size={14} /> Run</button>}</div>; })}
        {!resourceCases.length && <div className="ledger-empty">No {resourceType} evaluation Case.</div>}
      </div>
    </div>
    <div className="record-actions online-deployment-actions"><button className="button button-secondary" type="button" disabled={passingRuns.length < 2 || createSet.isPending} onClick={() => createSet.mutate()}><ShieldCheck size={15} /> {t("Create Held-out Set", "创建留出集合")}</button><button className="button button-primary" type="button" disabled={!passingSet || resource?.deployed || deploy.isPending} onClick={() => deploy.mutate()}><CheckCircle2 size={15} /> {t("Deploy", "部署")} {label(resourceType)}</button><span>{t(`${passingRuns.length} passing Run(s) · ${resourceSets.length} Set(s)`, `${passingRuns.length} 个通过的 Run · ${resourceSets.length} 个集合`)}</span></div>

    <div className="online-search-controls">
      <label className="field-group online-query-field"><span>{t("Public literature query", "公开文献查询")}</span><input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder={t("e.g. Suzuki coupling palladium ligand yield", "例如：Suzuki 偶联 钯 配体 产率")} /></label>
      <div className="provider-toggle-group">{["chemrxiv", "crossref", "openalex", "google-scholar"].map((provider) => <label key={provider}><input type="checkbox" checked={searchProviders.includes(provider)} disabled={provider === "google-scholar" && !(googleScholarConfigured && googleScholarDeployed)} onChange={(event) => setSearchProviders((current) => event.target.checked ? [...new Set([...current, provider])] : current.filter((item) => item !== provider))} /> {provider === "chemrxiv" ? "ChemRxiv · preprints" : provider === "crossref" ? "Crossref" : provider === "openalex" ? "OpenAlex" : "Google Scholar · SerpApi"}</label>)}</div>
      <label className="field-group"><span>{t("Maximum results", "最大结果数")}</span><input type="number" min={1} max={20} value={searchMax} onChange={(event) => setSearchMax(Number(event.target.value))} /></label>
      <label className="field-group"><span>{t("Reason", "原因")}</span><textarea rows={2} value={searchReason} onChange={(event) => setSearchReason(event.target.value)} /></label>
      <label className="researcher-confirmation"><input type="checkbox" checked={searchConfirmed} onChange={(event) => setSearchConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{searchConfirmed && <Check size={14} />}</span><span>{t("I confirm this query contains only public information and may be sent to the selected providers.", "我确认此查询仅包含公开信息，可以发送给所选提供方。")}</span></label>
      <button className="button button-primary" type="button" disabled={!canSearch || !searchConfirmed || searchProviders.length === 0 || searchQuery.trim().length < 2 || !searchReason.trim() || search.isPending} onClick={() => search.mutate()}><Search size={16} /> {t("Search Online", "在线检索")}</button>
    </div>

    {latestSearch && <div className="online-candidate-review"><div className="section-heading compact-heading"><div><div className="section-kicker">Metadata candidates</div><h3>{latestSearch.search.query}</h3></div><span className="count-label">{latestSearch.candidates.length}</span></div><label className="field-group"><span>Decision reason</span><textarea rows={2} value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} /></label><label className="researcher-confirmation"><input type="checkbox" checked={decisionConfirmed} onChange={(event) => setDecisionConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{decisionConfirmed && <Check size={14} />}</span><span>I confirm the exact Candidate decision or acquisition.</span></label><div className="online-candidate-list">{latestSearch.candidates.map((candidate) => { const decision = latestSearch.decisions.find((item) => item.candidateId === candidate.id); const acquisition = latestSearch.acquisitions.find((item) => item.candidateId === candidate.id); const licensedPdf = candidate.access.status === "open" && Boolean(candidate.access.pdfUrl) && /^(?:cc0|cc-by|public-domain)/i.test(candidate.access.license || ""); const preprint = candidate.workType === "preprint-not-peer-reviewed" || candidate.providers.some((item) => item.provider === "chemrxiv"); return <article className="online-candidate-card" key={candidate.id}><div><span className={`record-status status-${candidate.access.status === "open" ? "approved" : "pending"}`}>{acquisition ? "In Sources" : candidate.access.status === "open" ? "Open access" : label(candidate.access.status)}</span>{preprint && <span className="record-status status-pending">Preprint · not peer reviewed</span>}<h4>{candidate.title}</h4><p>{candidate.authors.join(", ") || "Authors unavailable"}</p><small>{candidate.venue || "Venue unavailable"} · {candidate.publicationDate || "Date unavailable"} · {candidate.doi || "No DOI"}{candidate.access.license ? ` · ${candidate.access.license}` : ""}</small></div><div className="record-actions">{candidate.landingUrl && <a className="button button-secondary" href={candidate.landingUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} /> DOI</a>}{decision?.decision === "selected-for-acquisition" && licensedPdf && !acquisition ? <button className="button button-primary" type="button" disabled={!decisionConfirmed || acquireCandidate.isPending} onClick={() => acquireCandidate.mutate({ candidate, decisionId: decision.id })}><Globe2 size={14} /> Acquire PDF</button> : <><button className="button button-secondary" type="button" disabled={!decisionConfirmed || decidedCandidateIds.has(candidate.id) || decideCandidate.isPending} onClick={() => decideCandidate.mutate({ candidate, decision: "rejected" })}><Ban size={14} /> Reject</button><button className="button button-primary" type="button" disabled={!decisionConfirmed || decidedCandidateIds.has(candidate.id) || decideCandidate.isPending} onClick={() => decideCandidate.mutate({ candidate, decision: "selected-for-acquisition" })}><CheckCircle2 size={14} /> Select</button></>}</div></article>; })}</div></div>}
  </section>;
}
