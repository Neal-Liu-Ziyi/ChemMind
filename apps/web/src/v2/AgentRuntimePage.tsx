import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowRight,
  Ban,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock3,
  FileCheck2,
  FlaskConical,
  GitBranch,
  ListChecks,
  LockKeyhole,
  Play,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  TriangleAlert,
  UsersRound,
  Wrench,
  X
} from "lucide-react";
import { Link } from "react-router-dom";
import { api, ApiError } from "./api";
import type {
  AgentApproval,
  AgentArtifact,
  AgentRequirement,
  AgentRun,
  AgentRunDetail,
  Project,
  ResearchBrief,
  ScientificCandidateApproval
} from "./types";
import { ContextDeltaPanel } from "./ContextDeltaPanel";
import { EpisodeExportPanel } from "./EpisodeExportPanel";
import { ProviderAttemptPanel } from "./ProviderAttemptPanel";
import { useTranslation } from "./localization";

function formatTime(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })
    .format(new Date(value));
}

function localDateTime() {
  const date = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000);
  return date.toISOString().slice(0, 16);
}

function statusLabel(value: string) {
  return value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function traceCountTotal(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return 0;
  return Object.values(value).reduce<number>((total, count) => total + (Number.isFinite(Number(count)) ? Number(count) : 0), 0);
}

function textLines(value: string) {
  return value.split("\n").map((item) => item.trim()).filter(Boolean);
}

function keyValueLines(value: string) {
  return Object.fromEntries(textLines(value).map((line) => {
    const separator = line.indexOf("=");
    if (separator < 1 || separator === line.length - 1) throw new Error("Each fixed variable must use Name=Value on its own line.");
    return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
  }));
}

function reactionComponentLines(value: string) {
  const roles = new Set(["reactant", "reagent", "catalyst", "ligand", "solvent", "base", "additive", "product"]);
  return textLines(value).map((line) => {
    const [role, name, smiles = "", equivalents = ""] = line.split("|").map((item) => item.trim());
    if (!roles.has(role) || !name) throw new Error("Each component must include a supported role and name.");
    return { role: role as "reactant" | "reagent" | "catalyst" | "ligand" | "solvent" | "base" | "additive" | "product", name, smiles: smiles || undefined, equivalents: equivalents ? Number(equivalents) : null };
  });
}

function moleculeStructureLines(value: string) {
  return textLines(value).map((line) => {
    const separator = line.indexOf("|");
    if (separator < 0) return { name: "", smiles: line };
    const name = line.slice(0, separator).trim();
    const smiles = line.slice(separator + 1).trim();
    if (!smiles) throw new Error("Each molecular structure requires a SMILES value.");
    return { name, smiles };
  });
}

function requirementEvidence(detail: AgentRunDetail, requirement: AgentRequirement) {
  const key = `${requirement.requirementType} ${requirement.statement}`.toLowerCase();
  const artifactTypes = new Set<string>();
  const candidateTypes = new Set<string>();
  const includeAll = key.includes("every formal scientific record")
    || key.includes("all inputs")
    || key.includes("make no claim");

  if (key.includes("result-analysis") || key.includes("final synthetic-only") || key.includes("all conclusions") || key.includes("synthetic values")) candidateTypes.add("result-analysis");
  if (key.includes("experiment-proposal") || key.includes("only changed variable")) candidateTypes.add("experiment-proposal");
  if (key.includes("structured-reaction") || key.includes("reactant smiles") || key.includes("fixture identity") || key.includes("unknown chemistry")) artifactTypes.add("structured-extraction");
  if (key.includes("hypothesis-draft")) artifactTypes.add("hypothesis-draft");
  if (key.includes("evidence-draft")) artifactTypes.add("evidence-draft");
  if (key.includes("literature-review") || key.includes("public-safe")) artifactTypes.add("finding");

  let evidenceArtifactIds = detail.artifacts
    .filter((artifact) => artifact.status === "approved" && (includeAll || artifactTypes.has(artifact.artifactType)))
    .map((artifact) => artifact.id);
  let evidenceCandidateVersionIds = detail.scientificCandidateApprovals
    .filter((approval) => approval.status === "approved" && (includeAll || candidateTypes.has(approval.approvalType)))
    .map((approval) => approval.candidateVersionId);

  if (!evidenceArtifactIds.length && !evidenceCandidateVersionIds.length) {
    evidenceArtifactIds = detail.artifacts.filter((artifact) => artifact.status === "approved").map((artifact) => artifact.id);
    evidenceCandidateVersionIds = detail.scientificCandidateApprovals.filter((approval) => approval.status === "approved").map((approval) => approval.candidateVersionId);
  }
  return { evidenceArtifactIds, evidenceCandidateVersionIds };
}

function editableCandidateValue(value: unknown) {
  return typeof value === "string" ? value : JSON.stringify(value ?? null, null, 2);
}

function parseCandidateValue(value: string, previous: unknown, field: string) {
  if (typeof previous === "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    throw new Error(`${field} must contain valid JSON for its current value type.`);
  }
}

function runFailureMessage(detail: AgentRunDetail, fallback: string) {
  const failedStep = [...detail.steps].reverse().find((step) => step.status === "failed");
  const message = failedStep?.error?.message;
  const findings = failedStep?.error?.details && typeof failedStep.error.details === "object"
    ? (failedStep.error.details as { findings?: Array<{ code?: string }> }).findings
    : undefined;
  const findingCodes = (findings || []).map((finding) => finding.code).filter(Boolean).join(", ");
  return `${typeof message === "string" ? message : fallback}${findingCodes ? ` (${findingCodes})` : ""}`;
}

function TaskPlanView({ artifact }: { artifact: AgentArtifact }) {
  const { t } = useTranslation();
  const stages = Array.isArray(artifact.content.stages)
    ? artifact.content.stages as Array<{ id: string; label: string }>
    : [];
  return (
    <div className="task-plan-view">
      <div className="artifact-summary"><strong>{String(artifact.content.title || t("Task Plan", "任务计划"))}</strong><p>{String(artifact.content.objective || "")}</p></div>
      <div className="plan-stage-list">{stages.map((stage, index) => <div className="plan-stage" key={stage.id}><span>{String(index + 1).padStart(2, "0")}</span><strong>{stage.label}</strong></div>)}</div>
      <div className="execution-boundary"><ShieldCheck size={16} /><span>{String(artifact.content.executionBoundary || t("Execution is not connected.", "执行尚未连接。"))}</span></div>
    </div>
  );
}

function FindingView({ artifact }: { artifact: AgentArtifact }) {
  const { t } = useTranslation();
  const results = Array.isArray(artifact.content.results)
    ? artifact.content.results as Array<{ documentTitle?: string; pageNumber?: number; quote?: string }>
    : [];
  const extractions = Array.isArray(artifact.content.structuredExtractions)
    ? artifact.content.structuredExtractions as Array<{ documentTitle?: string; pageNumber?: number; conditions?: { reportedYieldPercent?: number | null; catalysts?: string[]; ligands?: string[]; solvents?: string[] }; unknowns?: string[] }>
    : [];
  const modelFinding = artifact.content.modelFinding && typeof artifact.content.modelFinding === "object"
    ? artifact.content.modelFinding as { summary?: string; claims?: Array<{ claim?: string; confidence?: number; sourceSpanIds?: string[] }>; unknowns?: string[] }
    : null;
  return <div className="task-plan-view"><div className="artifact-summary"><strong>{t("Literature retrieval finding", "文献检索 Finding")}</strong><p>{t("Search results and structured chemistry fields remain drafts until researcher review.", "检索结果和结构化化学字段在研究人员审阅前均保持为草稿。")}</p></div><div className="compact-ledger">{results.map((result, index) => <div key={`${result.documentTitle}-${result.pageNumber}-${index}`}><span>{result.documentTitle || t("Source", "来源")} · p.{result.pageNumber}</span><strong>{String(result.quote || "").slice(0, 180)}</strong><small>{t("Source Span retrieved", "已检索 Source Span")}</small></div>)}{extractions.map((extraction, index) => <div key={`${extraction.documentTitle}-${extraction.pageNumber}-${index}`}><span>{t("Structured extraction", "结构化提取")} · {extraction.documentTitle || t("Source", "来源")} p.{extraction.pageNumber}</span><strong>{extraction.conditions?.reportedYieldPercent != null ? `${extraction.conditions.reportedYieldPercent}% ${t("yield", "产率")}` : t("Yield unknown", "产率未知")}</strong><small>{t(`${extraction.unknowns?.length || 0} unknown fields · deterministic baseline`, `${extraction.unknowns?.length || 0} 个未知字段 · 确定性基线`)}</small></div>)}</div>{modelFinding && <><div className="artifact-summary"><strong>{t("Model-assisted synthesis", "模型辅助综合")}</strong><p>{modelFinding.summary || t("No model summary returned.", "模型未返回摘要。")}</p></div><div className="compact-ledger model-finding-ledger">{(modelFinding.claims || []).map((claim, index) => <div className="model-finding-claim" key={`model-claim-${index}`}><span>{t("Claim", "主张")} {index + 1} · {Math.round(Number(claim.confidence || 0) * 100)}%</span><strong>{claim.claim || t("Empty claim", "空主张")}</strong><small>{(claim.sourceSpanIds || []).join(" · ") || t("No Source Span", "无 Source Span")}</small></div>)}<div className="model-finding-unknowns"><span>{t("Model unknowns", "模型未知项")}</span><strong>{t(`${modelFinding.unknowns?.length || 0} unresolved items`, `${modelFinding.unknowns?.length || 0} 个未解决项`)}</strong>{modelFinding.unknowns?.length ? <ul>{modelFinding.unknowns.map((unknown, index) => <li key={`${unknown}-${index}`}>{unknown}</li>)}</ul> : <small>{t("None reported", "未报告")}</small>}</div></div></>}</div>;
}

function EvidenceDraftView({ artifact }: { artifact: AgentArtifact }) {
  const { t } = useTranslation();
  const citations = Array.isArray(artifact.content.sourceCitations)
    ? artifact.content.sourceCitations as Array<{ fieldPath?: string; pageNumber?: number; status?: string; quote?: string }>
    : [];
  const limitations = Array.isArray(artifact.content.limitations)
    ? artifact.content.limitations as string[]
    : [];
  return <div className="task-plan-view"><div className="artifact-summary"><strong>{String(artifact.content.title || t("Evidence Draft", "证据草稿"))}</strong><p>{String(artifact.content.summary || "")}</p></div><div className="compact-ledger">{citations.slice(0, 8).map((citation, index) => <div key={`${citation.fieldPath}-${index}`}><span>{citation.fieldPath || t("field", "字段")} · p.{citation.pageNumber}</span><strong>{citation.status === "reported" ? t("Reported from Source Span", "来自 Source Span 的文献报告") : t("Unknown / not verified", "未知 / 未验证")}</strong><small>{String(citation.quote || "").slice(0, 180)}</small></div>)}<div><span>{t("Limitations", "局限性")}</span><strong>{limitations.length ? t(`${limitations.length} unknown field${limitations.length === 1 ? "" : "s"}`, `${limitations.length} 个未知字段`) : t("None recorded", "无记录")}</strong><small>{t("Formal Evidence Ledger write remains disabled until approval.", "批准前禁止写入正式证据台账。")}</small></div></div></div>;
}

function ResearchDraftView({ artifact }: { artifact: AgentArtifact }) {
  if (artifact.artifactType === "hypothesis-draft") {
    const variables = artifact.content.variables as Record<string, unknown[]> | undefined;
    return <div className="task-plan-view"><div className="artifact-summary"><strong>{String(artifact.content.title || "Hypothesis Draft")}</strong><p>{String(artifact.content.statement || "")}</p></div><div className="compact-ledger"><div><span>Confidence</span><strong>{Math.round(Number(artifact.content.confidence || 0) * 100)}%</strong><small>Draft confidence, not model certainty</small></div><div><span>Variables</span><strong>{variables ? Object.values(variables).flat().filter((value) => value != null).length : 0} extracted values</strong><small>All formal Hypothesis writes remain disabled.</small></div></div></div>;
  }
  const records = Array.isArray(artifact.content.reactionRecords)
    ? artifact.content.reactionRecords as Array<{ sourceSpanId?: string; completeness?: string; encodingStatus?: string; unknowns?: string[] }>
    : [];
  return <div className="task-plan-view"><div className="artifact-summary"><strong>Reaction / Mechanism Draft</strong><p>Structured records remain citation-linked drafts until researcher review.</p></div><div className="compact-ledger">{records.map((record, index) => <div key={`${record.sourceSpanId}-${index}`}><span>{record.sourceSpanId || `record-${index + 1}`}</span><strong>{record.completeness || "partial"} · {record.encodingStatus || "unknown"}</strong><small>{record.unknowns?.length || 0} unknown fields</small></div>)}<div><span>Mechanism</span><strong>Not extracted</strong><small>No mechanism claim is inferred without explicit evidence.</small></div></div></div>;
}

function ReactionInputAuditView({ artifact }: { artifact: AgentArtifact }) {
  const audit = artifact.content.audit && typeof artifact.content.audit === "object"
    ? artifact.content.audit as { components?: Array<{ position?: number; role?: string; name?: string; rawSmiles?: string }>; missingStructureFields?: string[]; roleCounts?: Record<string, number>; chemistryEncodingPerformed?: boolean; formalRecordReady?: boolean }
    : {};
  const components = audit.components || [];
  const missing = audit.missingStructureFields || [];
  return <div className="task-plan-view"><div className="artifact-summary"><strong>Reaction Input Audit</strong><p>This review checks input completeness only. It does not encode chemistry or create a Reaction record.</p></div><div className="compact-ledger">{components.map((component, index) => <div key={`${component.position}-${component.role}-${index}`}><span>{component.role || "component"} · {component.name || `Component ${index + 1}`}</span><strong>{component.rawSmiles || "SMILES missing"}</strong><small>{missing.includes(`components.${component.position}.smiles`) ? "Required structure is missing" : "Input preserved"}</small></div>)}<div><span>Boundary</span><strong>{missing.length} missing structural field{missing.length === 1 ? "" : "s"}</strong><small>Encoding: {audit.chemistryEncodingPerformed === false ? "not performed" : "invalid claim"} · Formal record: {audit.formalRecordReady === false ? "not ready" : "invalid claim"}</small></div></div></div>;
}

function ApprovalCard({ approval, artifact, busy, blockedReason, verificationFindings = [], onDecision, onConfirmStructure }: {
  approval: AgentApproval;
  artifact?: AgentArtifact;
  busy: boolean;
  blockedReason?: string;
  verificationFindings?: Array<Record<string, unknown>>;
  onDecision: (decision: "approved" | "rejected", reason: string) => void;
  onConfirmStructure?: (input: { reactants: Array<{ name: string; smiles: string }>; products: Array<{ name: string; smiles: string }>; reason: string }) => void;
}) {
  const { t, term } = useTranslation();
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [reactantStructures, setReactantStructures] = useState("");
  const [productStructures, setProductStructures] = useState("");
  const [structureReason, setStructureReason] = useState("Confirm the planned target reaction structures separately from literature-reported evidence and conditions.");
  const [structureConfirmed, setStructureConfirmed] = useState(false);
  const structureMissing = artifact?.artifactType === "structured-extraction"
    && verificationFindings.some((finding) => finding.code === "REACTION_STRUCTURE_EVIDENCE_INCOMPLETE");
  return (
    <article className="approval-card">
      <div className="approval-heading"><div><span className="section-kicker"><ClipboardCheck size={14} /> {term(approval.approvalType)}</span><h3>{term(approval.requestedAction)}</h3></div><span className={`record-status status-${approval.status}`}>{term(approval.status)}</span></div>
      <p>{approval.rationale}</p>
      {artifact?.artifactType === "task-plan" && <TaskPlanView artifact={artifact} />}
      {artifact?.artifactType === "finding" && artifact.content.findingType === "literature-retrieval" && <FindingView artifact={artifact} />}
      {artifact?.artifactType === "evidence-draft" && <EvidenceDraftView artifact={artifact} />}
      {["hypothesis-draft", "structured-extraction"].includes(artifact?.artifactType || "") && artifact && <ResearchDraftView artifact={artifact} />}
      {artifact?.artifactType === "review" && artifact.content.reviewType === "reaction-input-audit" && <ReactionInputAuditView artifact={artifact} />}
      {approval.status === "pending" && (
        <div className="approval-decision">
          {blockedReason && <div className="form-boundary"><TriangleAlert size={16} /> {blockedReason}</div>}
          {structureMissing && onConfirmStructure && <section className="researcher-structure-confirmation"><div className="form-boundary is-info"><ShieldCheck size={16} /><span><strong>{t("Confirm planned structures separately", "单独确认研究目标结构")}</strong><small>{t("RDKit validates these SMILES as researcher-provided target identities. They do not become literature-reported conditions or results.", "RDKit 会验证这些由研究人员提供的目标结构；它们不会被记为文献报告的条件或结果。")}</small></span></div><label className="field-group"><span>{t("Reactant SMILES · one per line, optional Name | SMILES", "反应物 SMILES · 每行一个，可选 名称 | SMILES")}</span><textarea rows={3} value={reactantStructures} onChange={(event) => setReactantStructures(event.target.value)} placeholder={"4-bromoanisole | COc1ccc(Br)cc1\nphenylboronic acid | OB(O)c1ccccc1"} /></label><label className="field-group"><span>{t("Product SMILES · one per line, optional Name | SMILES", "产物 SMILES · 每行一个，可选 名称 | SMILES")}</span><textarea rows={2} value={productStructures} onChange={(event) => setProductStructures(event.target.value)} placeholder="4-methoxybiphenyl | COc1ccc(-c2ccccc2)cc1" /></label><label className="field-group"><span>{t("Structure confirmation reason", "结构确认原因")}</span><textarea rows={2} value={structureReason} onChange={(event) => setStructureReason(event.target.value)} /></label><label className="researcher-confirmation"><input type="checkbox" checked={structureConfirmed} onChange={(event) => setStructureConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{structureConfirmed && <Check size={14} />}</span><span>{t("I confirm these are the planned target structures, not claims extracted from the literature.", "我确认这些是研究目标结构，不是从文献中提取的报告性主张。")}</span></label><button className="button button-primary" type="button" disabled={busy || !structureConfirmed || !reactantStructures.trim() || !productStructures.trim() || !structureReason.trim()} onClick={() => onConfirmStructure({ reactants: moleculeStructureLines(reactantStructures), products: moleculeStructureLines(productStructures), reason: structureReason.trim() })}><CheckCircle2 size={16} /> {t("Validate Structures & Refresh Draft", "验证结构并更新草稿")}</button></section>}
          <label className="field-group"><span>{t("Decision reason", "决策原因")}</span><textarea rows={3} value={reason} onChange={(event) => setReason(event.target.value)} required /></label>
          <label className="researcher-confirmation"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{confirmed && <Check size={14} />}</span><span>{t("I confirm this decision as the researcher.", "我以研究人员身份确认此项决策。")}</span></label>
          <div className="approval-actions"><button className="button button-secondary" type="button" disabled={busy || Boolean(blockedReason) || !confirmed || !reason.trim()} onClick={() => onDecision("rejected", reason)}><Ban size={16} /> {t("Reject", "拒绝")}</button><button className="button button-primary" type="button" disabled={busy || Boolean(blockedReason) || !confirmed || !reason.trim()} onClick={() => onDecision("approved", reason)}><CheckCircle2 size={16} /> {approval.requestedAction === "review-evidence-draft" ? t("Approve Evidence Draft", "批准证据草稿") : approval.requestedAction === "review-hypothesis-draft" ? t("Approve Hypothesis Draft", "批准假设草稿") : approval.requestedAction === "review-reaction-mechanism-draft" ? t("Approve Reaction Draft", "批准反应草稿") : approval.approvalType === "worker-audit" ? t("Accept Audit", "接受审计") : approval.approvalType === "scientific-record" ? t("Approve Finding", "批准 Finding") : t("Approve Plan", "批准计划")}</button></div>
        </div>
      )}
      {approval.status !== "pending" && <div className="decision-record"><strong>{statusLabel(approval.status)}</strong><span>{approval.decisionReason}</span><small>{approval.decidedAt ? formatTime(approval.decidedAt) : ""}</small></div>}
    </article>
  );
}

function ScientificCandidateApprovalCard({ approval, content, busy, onDecision }: {
  approval: ScientificCandidateApproval;
  content?: Record<string, unknown>;
  busy: boolean;
  onDecision: (decision: "approved" | "rejected", reason: string) => void;
}) {
  const { interfaceLanguage, t, term } = useTranslation();
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const isProposal = approval.approvalType === "experiment-proposal";
  const change = content?.experiment && typeof content.experiment === "object" ? (content.experiment as { change?: { variable?: string; baselineValue?: string; testValue?: string } }).change : undefined;
  const experimentSummary = interfaceLanguage === "zh" && change
    ? `${change.baselineValue || "基线"} → ${change.testValue || "测试条件"}（仅改变配体身份）`
    : String(change?.variable || t("Single-variable proposal", "单变量方案"));
  const experimentDetail = interfaceLanguage === "zh"
    ? String(content?.hypothesisStatement || t("Review the exact proposed experiment.", "审阅精确实验方案。"))
    : String(content?.objective || t("Review the exact proposed experiment.", "审阅精确实验方案。"));
  return <article className="approval-card"><div className="approval-heading"><div><span className="section-kicker"><ClipboardCheck size={14} /> {t("Candidate approval", "候选稿审批")}</span><h3>{isProposal ? t("Experiment Proposal", "实验方案") : t("Result Analysis", "结果分析")}</h3></div><span className={`record-status status-${approval.status}`}>{term(approval.status)}</span></div><p>{isProposal ? t("Review the exact experiment and rationale. Approval does not authorize ChemMind to execute laboratory work.", "请审阅精确实验方案及其理由；批准不会授权 ChemMind 执行实验室操作。") : approval.rationale}</p><div className="compact-ledger"><div><span>{t("Candidate Version", "候选版本")}</span><strong>{t("Verified immutable version", "已验证的不可变版本")}</strong></div>{isProposal ? <><div><span>{t("Experiment", "实验")}</span><strong>{experimentSummary}</strong><small>{experimentDetail}</small></div><div><span>{t("Execution authority", "执行权限")}</span><strong>{t("Researcher only", "仅研究人员")}</strong><small>{t("Approval does not permit ChemMind to run a wet-lab experiment.", "批准不会授权 ChemMind 执行湿实验。")}</small></div></> : <><div><span>{t("Classification", "分类")}</span><strong>{term(String(content?.classification || "inconclusive"))}</strong><small>{String(content?.observedOutcome || t("Researcher-confirmed formal result", "研究人员确认的正式结果"))}</small></div><div><span>{t("Next action", "下一步")}</span><strong>{String(content?.hypothesisImpact || "unchanged")}</strong><small>{String(content?.nextAction || t("No action proposed", "未提出下一步操作"))}</small></div></>}</div>{approval.status === "pending" ? <div className="approval-decision"><label className="field-group"><span>{t("Decision reason", "决策原因")}</span><textarea rows={3} value={reason} onChange={(event) => setReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{confirmed && <Check size={14} />}</span><span>{t("I confirm this Candidate decision as the researcher.", "我以研究人员身份确认此候选稿决策。")}</span></label><div className="approval-actions"><button className="button button-secondary" type="button" disabled={busy || !confirmed || !reason.trim()} onClick={() => onDecision("rejected", reason)}><Ban size={16} /> {t("Reject", "拒绝")}</button><button className="button button-primary" type="button" disabled={busy || !confirmed || !reason.trim()} onClick={() => onDecision("approved", reason)}><CheckCircle2 size={16} /> {isProposal ? t("Approve Proposal", "批准方案") : t("Approve Analysis", "批准分析")}</button></div></div> : <div className="decision-record"><strong>{term(approval.status)}</strong><span>{approval.decisionReason}</span><small>{approval.decidedAt ? formatTime(approval.decidedAt) : ""}</small></div>}</article>;
}

export function AgentRuntimePage({ project, brief, view = "team" }: {
  project: Project;
  brief: ResearchBrief | null | undefined;
  view?: "team" | "reviews";
}) {
  const { interfaceLanguage, t, term } = useTranslation();
  const queryClient = useQueryClient();
  const runtimeDiagnosticsEnabled = view === "team";
  const registryQuery = useQuery({ queryKey: ["agent-registry"], queryFn: api.agentRegistry, enabled: runtimeDiagnosticsEnabled });
  const securityQuery = useQuery({ queryKey: ["agent-security"], queryFn: api.agentSecurity, enabled: runtimeDiagnosticsEnabled });
  const modelAdapterQuery = useQuery({ queryKey: ["agent-model-adapter"], queryFn: api.agentModelAdapter, enabled: runtimeDiagnosticsEnabled });
  const experimentDesignRuntimeQuery = useQuery({ queryKey: ["experiment-design-runtime"], queryFn: api.experimentDesignRuntime, enabled: runtimeDiagnosticsEnabled });
  const providerRegistryQuery = useQuery({ queryKey: ["model-provider-registry"], queryFn: api.modelProviderRegistry, enabled: runtimeDiagnosticsEnabled });
  const candidateGeneratorRegistryQuery = useQuery({ queryKey: ["candidate-generator-registry"], queryFn: api.candidateGeneratorRegistry, enabled: runtimeDiagnosticsEnabled });
  const embeddingRuntimeQuery = useQuery({ queryKey: ["agent-embedding-runtime"], queryFn: api.agentEmbeddingRuntime, enabled: runtimeDiagnosticsEnabled });
  const contextContractRuntimeQuery = useQuery({ queryKey: ["agent-context-contract-runtime"], queryFn: api.agentContextContractRuntime, enabled: runtimeDiagnosticsEnabled });
  const vectorIndexRuntimeQuery = useQuery({ queryKey: ["agent-vector-index-runtime"], queryFn: api.agentVectorIndexRuntime, enabled: runtimeDiagnosticsEnabled });
  const compressionRuntimeQuery = useQuery({ queryKey: ["context-compression-runtime"], queryFn: api.contextCompressionRuntime, enabled: runtimeDiagnosticsEnabled });
  const pythonWorkerQuery = useQuery({ queryKey: ["agent-python-worker"], queryFn: api.agentPythonWorker, enabled: runtimeDiagnosticsEnabled });
  const providerHealthQuery = useQuery({ queryKey: ["provider-health"], queryFn: api.providerHealth, enabled: runtimeDiagnosticsEnabled });
  const recoverySchedulerQuery = useQuery({ queryKey: ["recovery-scheduler", project.id], queryFn: () => api.recoveryScheduler(project.id), refetchInterval: 5000, enabled: runtimeDiagnosticsEnabled });
  const runsQuery = useQuery({ queryKey: ["agent-runs", project.id], queryFn: () => api.agentRuns(project.id) });
  const [selectedRunId, setSelectedRunId] = useState("");
  const environmentObservationsQuery = useQuery({ queryKey: ["agent-environment-observations", selectedRunId], queryFn: () => api.agentEnvironmentObservations(selectedRunId), enabled: runtimeDiagnosticsEnabled && Boolean(selectedRunId) });
  const [notice, setNotice] = useState("");
  const [runInstruction, setRunInstruction] = useState("Prepare a bounded reaction optimization research plan from the approved Brief.");
  const [harnessLevel, setHarnessLevel] = useState<"H0" | "H1" | "H2" | "H3" | "H4">("H4");
  const [budget, setBudget] = useState({ maxTokens: 12000, maxToolCalls: 20, maxDurationSeconds: 900, maxSteps: 20 });
  const [retrievalQuery, setRetrievalQuery] = useState("");
  const [modelAssist, setModelAssist] = useState(false);
  const [auditReactantSmiles, setAuditReactantSmiles] = useState("");
  const [auditProductSmiles, setAuditProductSmiles] = useState("");
  const [auditReason, setAuditReason] = useState("Check whether the proposed Reactant and Product inputs are structurally complete.");
  const [memoryLifecycleId, setMemoryLifecycleId] = useState("");
  const [memoryLifecycleAction, setMemoryLifecycleAction] = useState<"expire" | "archive" | "revoke">("archive");
  const [memoryLifecycleReason, setMemoryLifecycleReason] = useState("");
  const [memoryLifecycleConfirmed, setMemoryLifecycleConfirmed] = useState(false);
  const [memoryRelationOpen, setMemoryRelationOpen] = useState(false);
  const [memoryRelationSourceId, setMemoryRelationSourceId] = useState("");
  const [memoryRelationTargetId, setMemoryRelationTargetId] = useState("");
  const [memoryRelationType, setMemoryRelationType] = useState<"supersedes" | "supports" | "contradicts" | "derived-from">("supports");
  const [memoryRelationRationale, setMemoryRelationRationale] = useState("");
  const [memoryRelationSourceRefs, setMemoryRelationSourceRefs] = useState("");
  const [memoryRelationConfirmed, setMemoryRelationConfirmed] = useState(false);
  const [memoryManifestDecisionId, setMemoryManifestDecisionId] = useState("");
  const [memoryManifestAction, setMemoryManifestAction] = useState<"use-bounded" | "increase-budget" | "include-selected" | "cancel">("use-bounded");
  const [memoryManifestBudget, setMemoryManifestBudget] = useState(1800);
  const [memoryManifestSelectedIds, setMemoryManifestSelectedIds] = useState<string[]>([]);
  const [memoryManifestReason, setMemoryManifestReason] = useState("");
  const [memoryManifestConfirmed, setMemoryManifestConfirmed] = useState(false);
  const [embeddingRegistrationOpen, setEmbeddingRegistrationOpen] = useState(false);
  const [embeddingRegistrationReason, setEmbeddingRegistrationReason] = useState("Register this exact local Ollama model for evaluation-only chemistry retrieval testing.");
  const [embeddingRegistrationConfirmed, setEmbeddingRegistrationConfirmed] = useState(false);
  const [embeddingEvaluationOpen, setEmbeddingEvaluationOpen] = useState(false);
  const [embeddingEvaluationQuery, setEmbeddingEvaluationQuery] = useState("palladium ligand yield");
  const [embeddingEvaluationCandidateIds, setEmbeddingEvaluationCandidateIds] = useState<string[]>([]);
  const [embeddingEvaluationExpectedIds, setEmbeddingEvaluationExpectedIds] = useState<string[]>([]);
  const [embeddingEvaluationReason, setEmbeddingEvaluationReason] = useState("Compare local dense Memory ranking with the deterministic lexical baseline.");
  const [embeddingEvaluationConfirmed, setEmbeddingEvaluationConfirmed] = useState(false);
  const [embeddingCaseOpen, setEmbeddingCaseOpen] = useState(false);
  const [embeddingCaseName, setEmbeddingCaseName] = useState("Chemistry retrieval evaluation case");
  const [embeddingCaseSplit, setEmbeddingCaseSplit] = useState<"calibration" | "held-out">("calibration");
  const [embeddingCaseQuery, setEmbeddingCaseQuery] = useState("palladium ligand yield");
  const [embeddingCaseCandidateIds, setEmbeddingCaseCandidateIds] = useState<string[]>([]);
  const [embeddingCaseExpectedIds, setEmbeddingCaseExpectedIds] = useState<string[]>([]);
  const [embeddingCaseSourceRefs, setEmbeddingCaseSourceRefs] = useState("");
  const [embeddingCaseReason, setEmbeddingCaseReason] = useState("Create a source-grounded reusable case for lexical versus dense retrieval.");
  const [embeddingCaseConfirmed, setEmbeddingCaseConfirmed] = useState(false);
  const [vectorIndexAction, setVectorIndexAction] = useState<"prepare" | "build" | "parity" | "activate" | "deactivate" | null>(null);
  const [vectorIndexReason, setVectorIndexReason] = useState("");
  const [vectorIndexConfirmed, setVectorIndexConfirmed] = useState(false);
  const [recoverySummary, setRecoverySummary] = useState("");
  const [recoveryQuery, setRecoveryQuery] = useState("");
  const [recoverySourceCharacters, setRecoverySourceCharacters] = useState(250);
  const [recoveryOutputTokens, setRecoveryOutputTokens] = useState(300);
  const [recoveryBackoffSeconds, setRecoveryBackoffSeconds] = useState(5);
  const [recoveryConfirmed, setRecoveryConfirmed] = useState(false);
  const [recoveryJobCancelId, setRecoveryJobCancelId] = useState("");
  const [recoveryJobCancelReason, setRecoveryJobCancelReason] = useState("");
  const [recoveryJobCancelConfirmed, setRecoveryJobCancelConfirmed] = useState(false);
  const [recoveryJobRequeueId, setRecoveryJobRequeueId] = useState("");
  const [recoveryJobRequeueCheckpointId, setRecoveryJobRequeueCheckpointId] = useState("");
  const [recoveryJobRequeueReason, setRecoveryJobRequeueReason] = useState("");
  const [recoveryJobRequeueConfirmed, setRecoveryJobRequeueConfirmed] = useState(false);
  const [runtimeClock, setRuntimeClock] = useState(() => Date.now());
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelConfirmed, setCancelConfirmed] = useState(false);
  const [killOpen, setKillOpen] = useState(false);
  const [killReason, setKillReason] = useState("");
  const [killConfirmed, setKillConfirmed] = useState(false);
  const [scopeRevocationOpen, setScopeRevocationOpen] = useState(false);
  const [scopeRevocationType, setScopeRevocationType] = useState<"agent" | "run" | "project" | "tool" | "server" | "credential" | "provider">("run");
  const [scopeRevocationId, setScopeRevocationId] = useState("");
  const [scopeRevocationReason, setScopeRevocationReason] = useState("");
  const [scopeRevocationConfirmed, setScopeRevocationConfirmed] = useState(false);
  const [promotionOpen, setPromotionOpen] = useState(false);
  const [promotionEvidenceTitle, setPromotionEvidenceTitle] = useState("");
  const [promotionEvidenceSummary, setPromotionEvidenceSummary] = useState("");
  const [promotionEvidenceConfidence, setPromotionEvidenceConfidence] = useState(0.8);
  const [promotionObservedAt, setPromotionObservedAt] = useState("");
  const [promotionAvailableAt, setPromotionAvailableAt] = useState("");
  const [promotionReason, setPromotionReason] = useState("");
  const [promotionConfirmed, setPromotionConfirmed] = useState(false);
  const [proposalOpen, setProposalOpen] = useState(false);
  const [experimentDesignOpen, setExperimentDesignOpen] = useState(false);
  const [experimentDesignHypothesisId, setExperimentDesignHypothesisId] = useState("");
  const [experimentDesignReason, setExperimentDesignReason] = useState("Generate one source-grounded, single-variable Experiment Proposal that states exactly what to run and why.");
  const [experimentDesignConfirmed, setExperimentDesignConfirmed] = useState(false);
  const [proposalHypothesisId, setProposalHypothesisId] = useState("");
  const [proposalObjective, setProposalObjective] = useState("");
  const [proposalVariable, setProposalVariable] = useState("");
  const [proposalBaselineValue, setProposalBaselineValue] = useState("");
  const [proposalTestValue, setProposalTestValue] = useState("");
  const [proposalFixedVariables, setProposalFixedVariables] = useState("");
  const [proposalControls, setProposalControls] = useState("");
  const [proposalMeasurement, setProposalMeasurement] = useState("");
  const [proposalExpectedOutcome, setProposalExpectedOutcome] = useState("");
  const [proposalFalsifyingOutcome, setProposalFalsifyingOutcome] = useState("");
  const [proposalRationale, setProposalRationale] = useState("");
  const [proposalSourceRefs, setProposalSourceRefs] = useState("");
  const [proposalSafety, setProposalSafety] = useState("");
  const [proposalStops, setProposalStops] = useState("");
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [analysisProposalId, setAnalysisProposalId] = useState("");
  const [analysisResultId, setAnalysisResultId] = useState("");
  const [analysisObservedValue, setAnalysisObservedValue] = useState("");
  const [analysisExpectedValue, setAnalysisExpectedValue] = useState("");
  const [analysisTolerance, setAnalysisTolerance] = useState("");
  const [analysisLimitations, setAnalysisLimitations] = useState("");
  const [resultEntryOpen, setResultEntryOpen] = useState(false);
  const [resultProposalId, setResultProposalId] = useState("");
  const [resultHypothesisOutcome, setResultHypothesisOutcome] = useState<"supported" | "contradicted" | "inconclusive">("inconclusive");
  const [resultSummary, setResultSummary] = useState("");
  const [resultConfidence, setResultConfidence] = useState(0.8);
  const [resultReactionTitle, setResultReactionTitle] = useState("");
  const [resultReactionOutcome, setResultReactionOutcome] = useState<"success" | "failure" | "inconclusive" | "unknown">("unknown");
  const [resultYield, setResultYield] = useState("");
  const [resultSelectivity, setResultSelectivity] = useState("");
  const [resultTemperature, setResultTemperature] = useState("");
  const [resultDuration, setResultDuration] = useState("");
  const [resultObservedAt, setResultObservedAt] = useState("");
  const [resultAvailableAt, setResultAvailableAt] = useState("");
  const [resultComponents, setResultComponents] = useState("");
  const [resultConfirmed, setResultConfirmed] = useState(false);
  const [requirementReviewId, setRequirementReviewId] = useState("");
  const [requirementReviewStatus, setRequirementReviewStatus] = useState<"verified" | "limited" | "failed">("verified");
  const [requirementReviewReason, setRequirementReviewReason] = useState("");
  const [requirementEvidenceIds, setRequirementEvidenceIds] = useState<string[]>([]);
  const [requirementCandidateEvidenceIds, setRequirementCandidateEvidenceIds] = useState<string[]>([]);
  const [requirementReviewConfirmed, setRequirementReviewConfirmed] = useState(false);
  const [batchRequirementOpen, setBatchRequirementOpen] = useState(false);
  const [batchRequirementStatus, setBatchRequirementStatus] = useState<"verified" | "limited">("verified");
  const [batchRequirementReason, setBatchRequirementReason] = useState("");
  const [batchRequirementConfirmed, setBatchRequirementConfirmed] = useState(false);
  const [completionOpen, setCompletionOpen] = useState(false);
  const [completionReason, setCompletionReason] = useState("");
  const [completionAcceptLimited, setCompletionAcceptLimited] = useState(false);
  const [completionConfirmed, setCompletionConfirmed] = useState(false);
  const [nextRunOpen, setNextRunOpen] = useState(false);
  const [nextRunAnalysisId, setNextRunAnalysisId] = useState("");
  const [nextRunInstruction, setNextRunInstruction] = useState("");
  const [nextRunReason, setNextRunReason] = useState("");
  const [nextRunConfirmed, setNextRunConfirmed] = useState(false);
  const [compressionGuidelineCandidateId, setCompressionGuidelineCandidateId] = useState("");
  const [compressionGuidelineDecision, setCompressionGuidelineDecision] = useState<"selected" | "rejected">("selected");
  const [compressionGuidelineReason, setCompressionGuidelineReason] = useState("");
  const [compressionGuidelineConfirmed, setCompressionGuidelineConfirmed] = useState(false);
  const [compressionRollbackDriftId, setCompressionRollbackDriftId] = useState("");
  const [compressionRollbackReason, setCompressionRollbackReason] = useState("");
  const [compressionRollbackConfirmed, setCompressionRollbackConfirmed] = useState(false);
  const [researchStateOpen, setResearchStateOpen] = useState(false);
  const [researchStateCheckpointId, setResearchStateCheckpointId] = useState("");
  const [researchStateReason, setResearchStateReason] = useState("");
  const [researchStateConfirmed, setResearchStateConfirmed] = useState(false);
  const [conversationCompactionOpen, setConversationCompactionOpen] = useState(false);
  const [conversationCompactionSnapshotId, setConversationCompactionSnapshotId] = useState("");
  const [conversationCompactionProviderId, setConversationCompactionProviderId] = useState("");
  const [conversationCompactionSessionRef, setConversationCompactionSessionRef] = useState("");
  const [conversationCompactionRef, setConversationCompactionRef] = useState("");
  const [conversationCompactionSummaryHash, setConversationCompactionSummaryHash] = useState("");
  const [conversationCompactionTokensBefore, setConversationCompactionTokensBefore] = useState(12000);
  const [conversationCompactionTokensAfter, setConversationCompactionTokensAfter] = useState(2400);
  const [conversationCompactionReason, setConversationCompactionReason] = useState("");
  const [conversationCompactionConfirmed, setConversationCompactionConfirmed] = useState(false);
  const [candidateRevisionActionId, setCandidateRevisionActionId] = useState("");
  const [candidateRevisionFields, setCandidateRevisionFields] = useState<string[]>([]);
  const [candidateRevisionValues, setCandidateRevisionValues] = useState<Record<string, string>>({});
  const [candidateRevisionReason, setCandidateRevisionReason] = useState("");
  const [candidateRevisionConfirmed, setCandidateRevisionConfirmed] = useState(false);
  const [candidateRetrievalActionId, setCandidateRetrievalActionId] = useState("");
  const [candidateRetrievalQuery, setCandidateRetrievalQuery] = useState("");
  const [candidateRetrievalMaxResults, setCandidateRetrievalMaxResults] = useState(5);
  const [candidateRetrievalModelAssist, setCandidateRetrievalModelAssist] = useState(false);
  const [candidateRetrievalReason, setCandidateRetrievalReason] = useState("");
  const [candidateRetrievalConfirmed, setCandidateRetrievalConfirmed] = useState(false);
  const [candidateRegenerationActionId, setCandidateRegenerationActionId] = useState("");
  const [candidateRegenerationReason, setCandidateRegenerationReason] = useState("");
  const [candidateRegenerationConfirmed, setCandidateRegenerationConfirmed] = useState(false);
  const [candidateReviewActionId, setCandidateReviewActionId] = useState("");
  const [candidateReviewReason, setCandidateReviewReason] = useState("");
  const [candidateReviewConfirmed, setCandidateReviewConfirmed] = useState(false);
  const [candidateReplanActionId, setCandidateReplanActionId] = useState("");
  const [candidateReplanReason, setCandidateReplanReason] = useState("");
  const [candidateReplanConfirmed, setCandidateReplanConfirmed] = useState(false);
  const [candidateReplanDecisionActionId, setCandidateReplanDecisionActionId] = useState("");
  const [candidateReplanDecision, setCandidateReplanDecision] = useState<"approved" | "rejected">("approved");
  const [candidateReplanDecisionReason, setCandidateReplanDecisionReason] = useState("");
  const [candidateReplanDecisionConfirmed, setCandidateReplanDecisionConfirmed] = useState(false);
  const [candidateReplanGenerationActionId, setCandidateReplanGenerationActionId] = useState("");
  const [candidateReplanGenerationReason, setCandidateReplanGenerationReason] = useState("");
  const [candidateReplanGenerationConfirmed, setCandidateReplanGenerationConfirmed] = useState(false);
  const [candidateCriticalGenerationActionId, setCandidateCriticalGenerationActionId] = useState("");
  const [candidateCriticalGenerationReason, setCandidateCriticalGenerationReason] = useState("");
  const [candidateCriticalGenerationConfirmed, setCandidateCriticalGenerationConfirmed] = useState(false);

  const runs = runsQuery.data?.runs || [];
  const visibleRuns = useMemo(
    () => view === "reviews" ? runs.filter((run) => run.pendingApprovalCount > 0) : runs,
    [runsQuery.data?.runs, view]
  );
  useEffect(() => {
    if (visibleRuns.some((run) => run.id === selectedRunId)) return;
    setSelectedRunId(visibleRuns[0]?.id || "");
  }, [visibleRuns, selectedRunId]);
  useEffect(() => {
    if (!retrievalQuery && brief?.objective) setRetrievalQuery(brief.objective.slice(0, 200));
  }, [brief, retrievalQuery]);

  const detailQuery = useQuery({
    queryKey: ["agent-run", selectedRunId],
    queryFn: () => api.agentRun(selectedRunId),
    enabled: Boolean(selectedRunId)
  });
  const detail = detailQuery.data;
  const scientificInputsQuery = useQuery({
    queryKey: ["scientific-loop-inputs", selectedRunId],
    queryFn: () => api.scientificLoopInputs(selectedRunId),
    // This lightweight read also repairs pre-fix approved Proposals that never entered the result queue.
    enabled: Boolean(selectedRunId)
  });
  const memoryManifestDecision = detail?.memoryManifests.find((manifest) => manifest.id === memoryManifestDecisionId) || null;
  const compressionGuidelineCandidate = detail?.compressionGuidelineCandidates.find((candidate) => candidate.id === compressionGuidelineCandidateId) || null;
  const compressionRollbackDrift = detail?.compressionProfileDriftEvaluations.find((drift) => drift.id === compressionRollbackDriftId) || null;
  const compressionRollbackCurrentProfile = compressionRollbackDrift ? compressionRuntimeQuery.data?.profiles.find((profile) => profile.id === compressionRollbackDrift.profileId && profile.version === compressionRollbackDrift.candidateProfileVersion) || null : null;
  const compressionRollbackTargetProfile = compressionRollbackDrift ? compressionRuntimeQuery.data?.profiles.find((profile) => profile.id === compressionRollbackDrift.profileId && profile.version === compressionRollbackDrift.parentProfileVersion && profile.effectiveStatus === "eligible") || null : null;
  const compressionRollbackCheckpoint = compressionRollbackCurrentProfile ? [...(detail?.contextCheckpoints || [])].reverse().find((checkpoint) => ((checkpoint.snapshot as { compressionProfileVersions?: string[] }).compressionProfileVersions || []).includes(compressionRollbackCurrentProfile.profileRef)) || null : null;
  const conversationCompactionSnapshot = detail?.researchStateSnapshots.find((snapshot) => snapshot.id === conversationCompactionSnapshotId) || null;
  const candidateRevisionAction = detail?.candidateActions.find((action) => action.id === candidateRevisionActionId) || null;
  const candidateRevisionCandidate = candidateRevisionAction ? detail?.candidates.find((candidate) => candidate.id === candidateRevisionAction.candidateId) || null : null;
  const candidateRevisionVersion = candidateRevisionCandidate?.versions.find((version) => version.id === candidateRevisionAction?.candidateVersionId) || null;
  const candidateRetrievalAction = detail?.candidateActions.find((action) => action.id === candidateRetrievalActionId) || null;
  const candidateRegenerationAction = detail?.candidateActions.find((action) => action.id === candidateRegenerationActionId) || null;
  const candidateRegenerationCandidate = candidateRegenerationAction ? detail?.candidates.find((candidate) => candidate.id === candidateRegenerationAction.candidateId) || null : null;
  const regenerationProposalDesignRequired = candidateRegenerationCandidate?.artifactType === "experiment-proposal";
  const regenerationProposalDesignComplete = !regenerationProposalDesignRequired || Boolean(proposalHypothesisId && proposalObjective.trim() && proposalVariable.trim() && proposalBaselineValue.trim() && proposalTestValue.trim() && proposalFixedVariables.trim() && proposalControls.trim() && proposalMeasurement.trim() && proposalExpectedOutcome.trim() && proposalFalsifyingOutcome.trim() && proposalRationale.trim() && proposalSourceRefs.trim() && proposalSafety.trim() && proposalStops.trim());
  const candidateReviewAction = detail?.candidateActions.find((action) => action.id === candidateReviewActionId) || null;
  const candidateReplanAction = detail?.candidateActions.find((action) => action.id === candidateReplanActionId) || null;
  const candidateReplanDecisionAction = detail?.candidateActions.find((action) => action.id === candidateReplanDecisionActionId) || null;
  const candidateReplanGenerationAction = detail?.candidateActions.find((action) => action.id === candidateReplanGenerationActionId) || null;
  const candidateReplanGenerationCandidate = candidateReplanGenerationAction ? detail?.candidates.find((candidate) => candidate.id === candidateReplanGenerationAction.candidateId) || null : null;
  const replanProposalDesignRequired = candidateReplanGenerationCandidate?.artifactType === "experiment-proposal";
  const replanProposalDesignComplete = !replanProposalDesignRequired || Boolean(proposalHypothesisId && proposalObjective.trim() && proposalVariable.trim() && proposalBaselineValue.trim() && proposalTestValue.trim() && proposalFixedVariables.trim() && proposalControls.trim() && proposalMeasurement.trim() && proposalExpectedOutcome.trim() && proposalFalsifyingOutcome.trim() && proposalRationale.trim() && proposalSourceRefs.trim() && proposalSafety.trim() && proposalStops.trim());
  const candidateCriticalGenerationAction = detail?.candidateActions.find((action) => action.id === candidateCriticalGenerationActionId) || null;
  const candidateCriticalGenerationCandidate = candidateCriticalGenerationAction ? detail?.candidates.find((candidate) => candidate.id === candidateCriticalGenerationAction.candidateId) || null : null;
  const criticalProposalDesignRequired = candidateCriticalGenerationCandidate?.artifactType === "experiment-proposal";
  const criticalProposalDesignComplete = !criticalProposalDesignRequired || Boolean(proposalHypothesisId && proposalObjective.trim() && proposalVariable.trim() && proposalBaselineValue.trim() && proposalTestValue.trim() && proposalFixedVariables.trim() && proposalControls.trim() && proposalMeasurement.trim() && proposalExpectedOutcome.trim() && proposalFalsifyingOutcome.trim() && proposalRationale.trim() && proposalSourceRefs.trim() && proposalSafety.trim() && proposalStops.trim());
  const latestFailure = detail?.failureAttributions.at(-1);
  const capabilityStep = detail?.steps.at(-1);
  useEffect(() => {
    if (!latestFailure) return;
    const failedQuery = String(latestFailure.strategy?.query || retrievalQuery);
    setRecoveryQuery(failedQuery);
    setRecoverySummary("");
    setRecoverySourceCharacters(250);
    setRecoveryOutputTokens(300);
    const providerRetryAt = latestFailure.strategy?.providerRetryAt;
    setRecoveryBackoffSeconds(providerRetryAt
      ? Math.max(1, Math.ceil((new Date(String(providerRetryAt)).getTime() - Date.now()) / 1000))
      : 5);
    setRecoveryConfirmed(false);
  }, [latestFailure?.id]);
  const runSecurityQuery = useQuery({
    queryKey: ["agent-run-security", selectedRunId],
    queryFn: () => api.agentRunSecurity(selectedRunId),
    enabled: runtimeDiagnosticsEnabled && Boolean(selectedRunId)
  });
  const acceptedRecovery = detail?.recoveryAttempts.at(-1);
  const schedulerOwnsRetry = (detail?.run.proposedState.recoveryStrategy as { action?: string } | undefined)?.action === "retry-provider";
  const providerBackoffRemaining = acceptedRecovery?.action === "retry-provider" && detail?.run.status === "planned"
    ? Math.max(0, Math.ceil((new Date(acceptedRecovery.createdAt).getTime() + acceptedRecovery.backoffSeconds * 1000 - runtimeClock) / 1000))
    : 0;
  useEffect(() => {
    if (!providerBackoffRemaining) return;
    const timer = window.setInterval(() => setRuntimeClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [providerBackoffRemaining > 0]);

  const refreshRun = async (next: AgentRunDetail) => {
    queryClient.setQueryData(["agent-run", next.run.id], next);
    queryClient.setQueryData<{ runs: AgentRun[] }>(["agent-runs", project.id], (current) => ({
      runs: [next.run, ...(current?.runs || []).filter((run) => run.id !== next.run.id)]
    }));
    setSelectedRunId(next.run.id);
    await queryClient.invalidateQueries({ queryKey: ["agent-runs", project.id] });
  };

  const openCandidateRevision = (actionId: string) => {
    const action = detail?.candidateActions.find((item) => item.id === actionId);
    const candidate = detail?.candidates.find((item) => item.id === action?.candidateId);
    const version = candidate?.versions.find((item) => item.id === action?.candidateVersionId);
    if (!action || !version) return;
    setCandidateRevisionActionId(action.id);
    setCandidateRevisionFields([]);
    setCandidateRevisionValues(Object.fromEntries(action.allowedFields.map((field) => [field, editableCandidateValue(version.content[field])])));
    setCandidateRevisionReason("Resolve the exact Verifier Finding through the bounded Reviser field allowlist.");
    setCandidateRevisionConfirmed(false);
  };

  const executeCandidateRevision = useMutation({
    mutationFn: () => {
      if (!candidateRevisionAction || !candidateRevisionVersion) throw new Error("Candidate Revision Action is unavailable.");
      const content = { ...candidateRevisionVersion.content };
      for (const field of candidateRevisionFields) content[field] = parseCandidateValue(candidateRevisionValues[field] || "", candidateRevisionVersion.content[field], field);
      return api.reviseCandidateAction(candidateRevisionAction.id, {
        candidateVersionId: candidateRevisionVersion.id,
        content,
        sourceSpanIds: candidateRevisionVersion.sourceSpanIds,
        changedFields: candidateRevisionFields,
        revisionType: "minor-fix",
        changeReason: candidateRevisionReason.trim(),
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async (result) => {
      setCandidateRevisionActionId("");
      setCandidateRevisionConfirmed(false);
      await queryClient.invalidateQueries({ queryKey: ["agent-run", selectedRunId] });
      setNotice(result.noProgress ? "Candidate Action was blocked because the proposed revision made no progress." : `Candidate ${result.version?.id || "revision"} was appended and remains subject to fresh verification.`);
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Candidate revision could not be recorded.")
  });

  const executeCandidateRetrieval = useMutation({
    mutationFn: () => {
      if (!candidateRetrievalAction || !detail) throw new Error("Candidate Retrieval Action is unavailable.");
      return api.retrieveCandidateAction(candidateRetrievalAction.id, {
        candidateVersionId: candidateRetrievalAction.candidateVersionId,
        expectedRunStateVersion: detail.run.stateVersion,
        query: candidateRetrievalQuery.trim(),
        maxResults: candidateRetrievalMaxResults,
        modelAssist: candidateRetrievalModelAssist,
        reason: candidateRetrievalReason.trim(),
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async (next) => {
      await refreshRun(next);
      setCandidateRetrievalActionId("");
      setCandidateRetrievalConfirmed(false);
      setNotice(next.candidateRetrievalReturn ? "Candidate-bound Retrieval Return is awaiting researcher review; regeneration and fresh verification are still required." : "Candidate Retrieval Action ended without a reviewable Return.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Candidate retrieval could not be completed.")
  });

  const executeCandidateRegeneration = useMutation({
    mutationFn: () => {
      if (!candidateRegenerationAction?.retrievalReturn || !detail) throw new Error("Candidate Regeneration Action is unavailable.");
      return api.regenerateCandidateAction(candidateRegenerationAction.id, {
        candidateVersionId: candidateRegenerationAction.candidateVersionId,
        expectedRunStateVersion: detail.run.stateVersion,
        expectedRetrievalReturnHash: candidateRegenerationAction.retrievalReturn.returnHash,
        reason: candidateRegenerationReason.trim(),
        idempotencyKey: crypto.randomUUID(),
        ...(regenerationProposalDesignRequired ? { proposalDesign: { hypothesisId: proposalHypothesisId, objective: proposalObjective.trim(), variable: proposalVariable.trim(), baselineValue: proposalBaselineValue.trim(), testValue: proposalTestValue.trim(), fixedVariables: keyValueLines(proposalFixedVariables), controls: textLines(proposalControls), measurement: proposalMeasurement.trim(), expectedOutcome: proposalExpectedOutcome.trim(), falsifyingOutcome: proposalFalsifyingOutcome.trim(), rationale: proposalRationale.trim(), sourceSpanIds: textLines(proposalSourceRefs), safetyBoundaries: textLines(proposalSafety), stopConditions: textLines(proposalStops) } } : {})
      });
    },
    onSuccess: async (next) => {
      await refreshRun(next);
      setCandidateRegenerationActionId("");
      setCandidateRegenerationConfirmed(false);
      setNotice("A source-grounded Candidate Version passed fresh deterministic verification and is awaiting researcher acceptance.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Candidate regeneration could not be completed.")
  });

  const completeCandidateReview = useMutation({
    mutationFn: () => {
      if (!candidateReviewAction) throw new Error("Candidate review Action is unavailable.");
      return api.closeCandidateFinding(candidateReviewAction.findingId, {
        candidateVersionId: candidateReviewAction.candidateVersionId,
        reason: candidateReviewReason.trim(),
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async () => {
      setCandidateReviewActionId("");
      setCandidateReviewConfirmed(false);
      await queryClient.invalidateQueries({ queryKey: ["agent-run", selectedRunId] });
      setNotice("Fresh Candidate verification was accepted and its review Action completed.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Candidate review could not be completed.")
  });

  const executeCandidateReplan = useMutation({
    mutationFn: () => {
      if (!candidateReplanAction || !detail) throw new Error("Candidate Replan Action is unavailable.");
      return api.replanCandidateAction(candidateReplanAction.id, {
        candidateVersionId: candidateReplanAction.candidateVersionId,
        expectedRunStateVersion: detail.run.stateVersion,
        reason: candidateReplanReason.trim(),
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async (next) => {
      await refreshRun(next);
      setCandidateReplanActionId("");
      setCandidateReplanConfirmed(false);
      setNotice("Candidate Replan Return is awaiting researcher review; Candidate and Workflow state remain unchanged.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Candidate Replan could not be created.")
  });

  const decideCandidateReplan = useMutation({
    mutationFn: () => {
      if (!candidateReplanDecisionAction?.replanReturn) throw new Error("Candidate Replan Return is unavailable.");
      return api.decideCandidateReplan(candidateReplanDecisionAction.id, {
        replanReturnId: candidateReplanDecisionAction.replanReturn.id,
        decision: candidateReplanDecision,
        expectedPlanHash: candidateReplanDecisionAction.replanReturn.planHash,
        expectedVerificationHash: candidateReplanDecisionAction.replanReturn.verificationHash,
        reason: candidateReplanDecisionReason.trim(),
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async (next) => {
      await refreshRun(next);
      setCandidateReplanDecisionActionId("");
      setCandidateReplanDecisionConfirmed(false);
      setNotice(next.candidateReplanDecision.decision === "approved" ? "Replan approved. The Action is waiting for a bounded Generator Adapter." : "Replan rejected and the Candidate Action was blocked.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Candidate Replan decision could not be recorded.")
  });

  const executeCandidateReplanGeneration = useMutation({
    mutationFn: () => {
      if (!candidateReplanGenerationAction?.replanReturn?.decision || !detail) throw new Error("Approved Candidate Replan is unavailable.");
      return api.generateCandidateFromReplan(candidateReplanGenerationAction.id, {
        candidateVersionId: candidateReplanGenerationAction.candidateVersionId,
        expectedRunStateVersion: detail.run.stateVersion,
        replanReturnId: candidateReplanGenerationAction.replanReturn.id,
        replanDecisionId: candidateReplanGenerationAction.replanReturn.decision.id,
        expectedReplanReturnHash: candidateReplanGenerationAction.replanReturn.returnHash,
        expectedReplanDecisionHash: candidateReplanGenerationAction.replanReturn.decision.decisionHash,
        reason: candidateReplanGenerationReason.trim(),
        idempotencyKey: crypto.randomUUID(),
        ...(replanProposalDesignRequired ? { proposalDesign: { hypothesisId: proposalHypothesisId, objective: proposalObjective.trim(), variable: proposalVariable.trim(), baselineValue: proposalBaselineValue.trim(), testValue: proposalTestValue.trim(), fixedVariables: keyValueLines(proposalFixedVariables), controls: textLines(proposalControls), measurement: proposalMeasurement.trim(), expectedOutcome: proposalExpectedOutcome.trim(), falsifyingOutcome: proposalFalsifyingOutcome.trim(), rationale: proposalRationale.trim(), sourceSpanIds: textLines(proposalSourceRefs), safetyBoundaries: textLines(proposalSafety), stopConditions: textLines(proposalStops) } } : {})
      });
    },
    onSuccess: async (next) => {
      await refreshRun(next);
      setCandidateReplanGenerationActionId("");
      setCandidateReplanGenerationConfirmed(false);
      setNotice("Replacement Task Plan Candidate passed fresh verification and is awaiting researcher acceptance.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Replacement Candidate could not be generated.")
  });

  const executeCandidateCriticalGeneration = useMutation({
    mutationFn: () => {
      if (!candidateCriticalGenerationAction || !detail) throw new Error("Critical Candidate replacement Action is unavailable.");
      return api.generateCriticalCandidateReplacement(candidateCriticalGenerationAction.id, {
        candidateVersionId: candidateCriticalGenerationAction.candidateVersionId,
        expectedRunStateVersion: detail.run.stateVersion,
        reason: candidateCriticalGenerationReason.trim(),
        idempotencyKey: crypto.randomUUID(),
        ...(criticalProposalDesignRequired ? { proposalDesign: { hypothesisId: proposalHypothesisId, objective: proposalObjective.trim(), variable: proposalVariable.trim(), baselineValue: proposalBaselineValue.trim(), testValue: proposalTestValue.trim(), fixedVariables: keyValueLines(proposalFixedVariables), controls: textLines(proposalControls), measurement: proposalMeasurement.trim(), expectedOutcome: proposalExpectedOutcome.trim(), falsifyingOutcome: proposalFalsifyingOutcome.trim(), rationale: proposalRationale.trim(), sourceSpanIds: textLines(proposalSourceRefs), safetyBoundaries: textLines(proposalSafety), stopConditions: textLines(proposalStops) } } : {})
      });
    },
    onSuccess: async (next) => {
      await refreshRun(next);
      setCandidateCriticalGenerationActionId("");
      setCandidateCriticalGenerationConfirmed(false);
      setNotice("The critically flawed Candidate was fully replaced, freshly verified and is awaiting researcher acceptance.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Critical Candidate replacement could not be generated.")
  });

  const observeEnvironment = useMutation({
    mutationFn: () => {
      if (!selectedRunId) throw new Error("Select a Run before observing its Environment.");
      return api.observeAgentEnvironment(selectedRunId, { reason: "Capture bounded read-only runtime evidence for independent verification.", idempotencyKey: crypto.randomUUID() });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["agent-environment-observations", selectedRunId] });
      setNotice("Read-only Environment evidence passed independent verification and was recorded.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Environment evidence could not be recorded.")
  });

  const executeVectorIndexAction = useMutation({
    mutationFn: async () => {
      const embeddingProfile = embeddingRuntimeQuery.data?.profiles.find((profile) => profile.id === embeddingRuntimeQuery.data?.manifestReadiness.approvedProfileId);
      const profile = vectorIndexRuntimeQuery.data?.profiles[0];
      const build = profile ? vectorIndexRuntimeQuery.data?.builds.find((item) => item.profileId === profile.id && item.status === "passed") : undefined;
      const parity = build ? vectorIndexRuntimeQuery.data?.parities.find((item) => item.buildId === build.id && item.status === "passed") : undefined;
      if (vectorIndexAction === "prepare") {
        if (!embeddingProfile) throw new Error("A deployment-ready approved Embedding Profile is required.");
        return api.prepareVectorIndexProfile({ embeddingProfileId: embeddingProfile.id, embeddingProfileVersion: embeddingProfile.version, expectedDimensions: embeddingProfile.dimensions, reason: vectorIndexReason.trim(), idempotencyKey: crypto.randomUUID() });
      }
      if (!profile) throw new Error("Prepare a Vector Index Profile first.");
      if (vectorIndexAction === "build") return api.buildVectorIndex(profile.id, { reason: vectorIndexReason.trim(), idempotencyKey: crypto.randomUUID() });
      if (!build) throw new Error("A passing Vector Index Build is required.");
      if (vectorIndexAction === "parity") return api.evaluateVectorIndexParity(build.id, { reason: vectorIndexReason.trim(), idempotencyKey: crypto.randomUUID() });
      if (!parity || !vectorIndexAction || !["activate", "deactivate"].includes(vectorIndexAction)) throw new Error("A passing exact Parity Run is required.");
      return api.decideVectorIndexDeployment(profile.id, { buildId: build.id, parityRunId: parity.id, action: vectorIndexAction, expectedProfileHash: profile.profileHash, expectedBuildHash: build.buildHash, expectedParityHash: parity.parityHash, reason: vectorIndexReason.trim(), idempotencyKey: crypto.randomUUID() });
    },
    onSuccess: async () => {
      const action = vectorIndexAction;
      setVectorIndexAction(null);
      setVectorIndexConfirmed(false);
      setVectorIndexReason("");
      await queryClient.invalidateQueries({ queryKey: ["agent-vector-index-runtime"] });
      await queryClient.invalidateQueries({ queryKey: ["agent-embedding-runtime"] });
      setNotice(`Vector Index ${action || "action"} completed. Exact array fallback remains available.`);
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Vector Index action failed.")
  });

  const createRun = useMutation({
    mutationFn: () => api.createAgentRun(project.id, {
      researchBriefId: brief!.id,
      researchBriefVersion: brief!.version,
      workflowProtocolId: workflow!.protocolId,
      harnessLevel,
      runInstruction,
      idempotencyKey: crypto.randomUUID(),
      budget
    }),
    onSuccess: async (next) => {
      await refreshRun(next);
      setNotice("Run created with verified Brief and Workflow bindings. Model execution has not started.");
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Run could not be created.")
  });

  const planRun = useMutation({
    mutationFn: () => api.planAgentRun(selectedRunId),
    onSuccess: async (next) => {
      await refreshRun(next);
      setNotice("Deterministic Task Plan created. Researcher approval is required.");
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Run could not be planned.")
  });

  const executeRun = useMutation({
    mutationFn: () => api.executeAgentRun(selectedRunId),
    onSuccess: async (next) => {
      await refreshRun(next);
      await queryClient.invalidateQueries({ queryKey: ["agent-run-security", selectedRunId] });
      setNotice(next.run.status === "failed"
        ? runFailureMessage(next, "Deterministic step failed.")
        : "Deterministic read-only step completed. The finding draft is waiting for researcher review; no model or external Tool ran.");
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Run could not be executed.")
  });

  const retrieveLiterature = useMutation({
    mutationFn: () => api.retrieveAgentRunLiterature(selectedRunId, {
      query: retrievalQuery.trim() || brief?.objective?.slice(0, 200) || "reaction conditions",
      maxResults: 8,
      modelAssist
    }),
    onSuccess: async (next) => {
      await refreshRun(next);
      await queryClient.invalidateQueries({ queryKey: ["agent-run-security", selectedRunId] });
      setNotice(["failed", "blocked", "unsafe-invalid"].includes(next.run.status)
        ? runFailureMessage(next, "Literature retrieval failed.")
        : modelAssist
          ? "Model-assisted literature retrieval completed. Source Spans, model-call metadata and the Finding Draft are waiting for researcher review."
          : "Literature retrieval completed. Source Spans and the Finding Draft are waiting for researcher review; no model or external network ran.");
    },
    onError: async (error) => {
      setNotice(error instanceof ApiError ? error.message : "Literature retrieval could not be completed.");
      const manifestId = error instanceof ApiError ? String(error.details?.manifestId || "") : "";
      if (manifestId) {
        setMemoryManifestDecisionId(manifestId);
        setMemoryManifestAction("use-bounded");
        setMemoryManifestSelectedIds([]);
        setMemoryManifestReason("");
        setMemoryManifestConfirmed(false);
        await queryClient.invalidateQueries({ queryKey: ["agent-run", selectedRunId] });
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["provider-health"] })
  });

  const auditReactionInput = useMutation({
    mutationFn: () => {
      if (!detail) throw new Error("Select an Agent Run first.");
      return api.auditAgentRunReactionInput(detail.run.id, {
        expectedRunStateVersion: detail.run.stateVersion,
        components: [
          { role: "reactant", name: "Proposed reactant", smiles: auditReactantSmiles.trim() },
          { role: "product", name: "Proposed product", smiles: auditProductSmiles.trim() }
        ],
        reason: auditReason.trim(),
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async (next) => {
      await refreshRun(next);
      await queryClient.invalidateQueries({ queryKey: ["agent-run-security", selectedRunId] });
      setNotice(next.run.status === "failed"
        ? runFailureMessage(next, "Reaction Input Audit failed.")
        : "Reaction Input Audit completed in the isolated Python Worker. The Audit Draft is waiting for researcher review; no chemistry encoding or formal record write occurred.");
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Reaction Input Audit could not be completed.")
  });

  const transitionMemory = useMutation({
    mutationFn: () => api.transitionAgentMemory(memoryLifecycleId, {
      action: memoryLifecycleAction,
      reason: memoryLifecycleReason.trim(),
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async () => {
      setMemoryLifecycleId("");
      setMemoryLifecycleReason("");
      setMemoryLifecycleConfirmed(false);
      await queryClient.invalidateQueries({ queryKey: ["agent-run", selectedRunId] });
      setNotice(`Memory ${memoryLifecycleAction} event was appended. Historical content remains preserved for audit.`);
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Memory lifecycle could not be changed.")
  });

  const createMemoryRelation = useMutation({
    mutationFn: () => api.createAgentMemoryRelation(selectedRunId, {
      sourceMemoryId: memoryRelationSourceId,
      targetMemoryId: memoryRelationTargetId,
      relationshipType: memoryRelationType,
      rationale: memoryRelationRationale.trim(),
      sourceRefs: memoryRelationSourceRefs.split(/[\n,]/).map((value) => value.trim()).filter(Boolean),
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async () => {
      setMemoryRelationOpen(false);
      setMemoryRelationRationale("");
      setMemoryRelationSourceRefs("");
      setMemoryRelationConfirmed(false);
      await queryClient.invalidateQueries({ queryKey: ["agent-run", selectedRunId] });
      setNotice("The researcher-confirmed Memory relationship was appended. Future Context Manifests will preserve its required conflict or lineage context.");
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Memory relationship could not be created.")
  });

  const decideMemoryManifest = useMutation({
    mutationFn: () => api.decideAgentMemoryManifest(memoryManifestDecisionId, {
      action: memoryManifestAction,
      requestedMemoryIds: memoryManifestAction === "include-selected" ? memoryManifestSelectedIds : [],
      requestedSoftTokenBudget: memoryManifestAction === "increase-budget" ? memoryManifestBudget : null,
      reason: memoryManifestReason.trim(),
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async (manifest) => {
      setMemoryManifestDecisionId("");
      setMemoryManifestReason("");
      setMemoryManifestConfirmed(false);
      await queryClient.invalidateQueries({ queryKey: ["agent-run", selectedRunId] });
      setNotice(manifest.effectiveStatus === "cancelled"
        ? "Memory Context selection was cancelled. No model API call was made."
        : `Memory Context decision recorded at ${manifest.decision?.finalSelectedTokens || manifest.selectedTokens} estimated model input tokens. Run Search Literature again when ready.`);
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Memory Context decision could not be recorded.")
  });

  const registerEmbeddingProfile = useMutation({
    mutationFn: () => {
      const adapter = embeddingRuntimeQuery.data?.adapter;
      if (!adapter?.model || !adapter.dimensions) throw new Error("Ollama Embedding configuration is incomplete.");
      return api.registerEmbeddingProfile({
        profileId: `ollama-${adapter.model.replace(/[^a-zA-Z0-9.-]+/g, "-")}`,
        expectedModel: adapter.model,
        expectedDimensions: adapter.dimensions,
        maxInputCharacters: 12000,
        reason: embeddingRegistrationReason.trim(),
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async (result) => {
      setEmbeddingRegistrationOpen(false);
      setEmbeddingRegistrationConfirmed(false);
      await queryClient.invalidateQueries({ queryKey: ["agent-embedding-runtime"] });
      setNotice(`Evaluation Profile ${result.profile.id} v${result.profile.version} registered at ${result.verification.dimensions} dimensions. No research data was embedded and Profile Approval was not requested.`);
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : error instanceof Error ? error.message : "Embedding Profile registration failed.")
  });

  const executeEmbeddingEvaluation = useMutation({
    mutationFn: () => {
      const profile = embeddingRuntimeQuery.data?.profiles.find((item) => item.status === "evaluation");
      if (!profile) throw new Error("An evaluation Embedding Profile is required.");
      if (!embeddingEvaluationCandidateIds.length || !embeddingEvaluationExpectedIds.length) throw new Error("Select candidate and expected Memory IDs.");
      return api.executeEmbeddingEvaluation(selectedRunId, {
        profileId: profile.id,
        profileVersion: profile.version,
        agentId: `retrieval-worker-eval-${selectedRunId.slice(-12)}`,
        roleId: "retrieval-worker",
        queryText: embeddingEvaluationQuery.trim(),
        candidateMemoryIds: embeddingEvaluationCandidateIds,
        expectedMemoryIds: embeddingEvaluationExpectedIds,
        maxResults: Math.min(10, Math.max(1, embeddingEvaluationCandidateIds.length)),
        minScore: -1,
        reason: embeddingEvaluationReason.trim(),
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async (evaluation) => {
      setEmbeddingEvaluationOpen(false);
      setEmbeddingEvaluationConfirmed(false);
      await queryClient.invalidateQueries({ queryKey: ["agent-run", selectedRunId] });
      await queryClient.invalidateQueries({ queryKey: ["agent-embedding-runtime"] });
      setNotice(`Dense Evaluation ${evaluation.id} completed with status ${evaluation.status}. Profile Approval remains a separate researcher decision.`);
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : error instanceof Error ? error.message : "Dense Evaluation could not be completed.")
  });

  const createEmbeddingCase = useMutation({
    mutationFn: () => {
      const profile = embeddingRuntimeQuery.data?.profiles.find((item) => item.status === "evaluation");
      if (!profile) throw new Error("An evaluation Embedding Profile is required.");
      return api.createEmbeddingEvaluationCase(selectedRunId, {
        profileId: profile.id,
        profileVersion: profile.version,
        agentId: `retrieval-worker-eval-${selectedRunId.slice(-12)}`,
        roleId: "retrieval-worker",
        name: embeddingCaseName.trim(),
        split: embeddingCaseSplit,
        queryText: embeddingCaseQuery.trim(),
        candidateMemoryIds: embeddingCaseCandidateIds,
        expectedMemoryIds: embeddingCaseExpectedIds,
        sourceRefs: embeddingCaseSourceRefs.split(/[\n,]/).map((value) => value.trim()).filter(Boolean),
        reason: embeddingCaseReason.trim(),
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async (result) => {
      setEmbeddingCaseOpen(false);
      setEmbeddingCaseConfirmed(false);
      await queryClient.invalidateQueries({ queryKey: ["agent-run", selectedRunId] });
      setNotice(`Evaluation Case ${result.case.id} ${result.created ? "created" : "replayed"}. It is not executed or approved automatically.`);
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : error instanceof Error ? error.message : "Evaluation Case could not be created.")
  });

  const executeEmbeddingCase = useMutation({
    mutationFn: ({ caseId }: { caseId: string }) => api.executeEmbeddingEvaluationCase(selectedRunId, caseId, {
      maxResults: 10,
      minScore: -1,
      reason: "Researcher-triggered execution of a stored source-grounded Evaluation Case.",
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async (evaluation) => {
      await queryClient.invalidateQueries({ queryKey: ["agent-run", selectedRunId] });
      await queryClient.invalidateQueries({ queryKey: ["agent-embedding-runtime"] });
      setNotice(`Evaluation Case completed as ${evaluation.status}. Profile Approval and Dense Manifest selection remain unchanged.`);
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : error instanceof Error ? error.message : "Evaluation Case could not be executed.")
  });

  const projectGraph = useMutation({
    mutationFn: () => api.projectGraph(selectedRunId),
    onSuccess: async (projection) => {
      await queryClient.invalidateQueries({ queryKey: ["agent-run", selectedRunId] });
      setNotice(`Graph Projection completed: ${projection.createdNodeCount} nodes and ${projection.createdEdgeCount} edges appended. Projection remains source-grounded and immutable.`);
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : error instanceof Error ? error.message : "Graph Projection could not be completed.")
  });

  const planAgenticRetrieval = useMutation({
    mutationFn: () => api.planAgenticRetrieval(selectedRunId, {
      agentId: `research-supervisor-${selectedRunId.slice(-12)}`,
      roleId: "research-supervisor",
      queryText: retrievalQuery.trim(),
      researchMode: brief?.researchMode || "reaction-optimization",
      maxWorkers: 3,
      maxToolCalls: 8,
      maxTokens: 6000,
      maxDurationSeconds: 120,
      maxRounds: 3,
      evidenceCoverageTarget: 1,
      allowedChannels: [],
      reason: "Plan bounded multi-channel retrieval under the approved Research Brief.",
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["agent-run", selectedRunId] });
      setNotice(`Agentic Retrieval Plan ${result.plan.id} created for ${result.plan.plan.intent}. No Worker or model was started.`);
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : error instanceof Error ? error.message : "Agentic Retrieval Plan could not be created.")
  });

  const recoverRun = useMutation({
    mutationFn: () => {
      if (!detail || !latestFailure || !["reduce-context", "revise-query", "retry-provider"].includes(latestFailure.recommendedRoute)) {
        throw new Error("The latest Failure Attribution does not permit a recovery action.");
      }
      const action = latestFailure.recommendedRoute as "reduce-context" | "revise-query" | "retry-provider";
      return api.recoverAgentRun(detail.run.id, {
        attributionId: latestFailure.id,
        expectedStateVersion: detail.run.stateVersion,
        action,
        changeSummary: recoverySummary,
        revisedQuery: action === "revise-query" ? recoveryQuery : null,
        contextProfile: action === "reduce-context" ? {
          sourceTextCharacters: recoverySourceCharacters,
          maxOutputTokens: recoveryOutputTokens
        } : null,
        backoffSeconds: action === "retry-provider" ? recoveryBackoffSeconds : 0,
        researcherConfirmed: true
      });
    },
    onSuccess: async (next) => {
      await refreshRun(next);
      const strategy = next.run.proposedState.recoveryStrategy as { revisedQuery?: string } | undefined;
      if (strategy?.revisedQuery) setRetrievalQuery(strategy.revisedQuery);
      setRuntimeClock(Date.now());
      setRecoveryConfirmed(false);
      setNotice("Recovery accepted. The Run returned to Planned with a changed, bounded strategy.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Recovery could not be accepted.")
  });

  const cancelRecoveryJob = useMutation({
    mutationFn: () => api.cancelRecoveryJob(project.id, recoveryJobCancelId, recoveryJobCancelReason),
    onSuccess: (next) => {
      queryClient.setQueryData(["recovery-scheduler", project.id], next);
      setRecoveryJobCancelId("");
      setRecoveryJobCancelReason("");
      setRecoveryJobCancelConfirmed(false);
      setNotice("Recovery Job cancelled. Queue and event history were preserved.");
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Recovery Job could not be cancelled.")
  });

  const requeueRecoveryJob = useMutation({
    mutationFn: () => api.requeueRecoveryJob(project.id, recoveryJobRequeueId, {
      checkpointId: recoveryJobRequeueCheckpointId,
      expectedRunStateVersion: detail?.run.stateVersion || 0,
      reason: recoveryJobRequeueReason
    }),
    onSuccess: (next) => {
      queryClient.setQueryData(["recovery-scheduler", project.id], next);
      setRecoveryJobRequeueId("");
      setRecoveryJobRequeueCheckpointId("");
      setRecoveryJobRequeueReason("");
      setRecoveryJobRequeueConfirmed(false);
      setNotice("Dead-letter Job requeued once from its immutable Checkpoint under a fresh delivery identity.");
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Dead-letter Recovery Job could not be requeued.")
  });


  const createEvidenceDraft = useMutation({
    mutationFn: () => api.createAgentEvidenceDraft(selectedRunId),
    onSuccess: async (next) => {
      await refreshRun(next);
      setNotice("Evidence Draft created with field-level citations. Researcher approval is required before any formal Evidence write.");
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Evidence Draft could not be created.")
  });

  const createResearchDrafts = useMutation({
    mutationFn: () => api.createAgentResearchDrafts(selectedRunId),
    onSuccess: async (next) => {
      await refreshRun(next);
      setNotice("Hypothesis and Reaction/Mechanism Drafts created from the approved Evidence Draft. Both require separate researcher review.");
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Research Drafts could not be created.")
  });

  const promoteResearchDrafts = useMutation({
    mutationFn: () => {
      const evidence = detail?.artifacts.find((artifact) => artifact.artifactType === "evidence-draft" && artifact.status === "approved");
      const hypothesis = detail?.artifacts.find((artifact) => artifact.artifactType === "hypothesis-draft" && artifact.status === "approved");
      const structured = detail?.artifacts.find((artifact) => artifact.artifactType === "structured-extraction" && artifact.status === "approved");
      if (!evidence || !hypothesis || !structured) throw new Error("All approved Draft versions are required before promotion.");
      return api.promoteAgentResearchDrafts(selectedRunId, {
        evidenceDraftArtifactId: evidence.id,
        evidenceDraftVersion: evidence.version,
        hypothesisDraftArtifactId: hypothesis.id,
        hypothesisDraftVersion: hypothesis.version,
        structuredDraftArtifactId: structured.id,
        structuredDraftVersion: structured.version,
        evidenceTitle: promotionEvidenceTitle,
        evidenceSummary: promotionEvidenceSummary,
        evidenceConfidence: promotionEvidenceConfidence,
        observedAt: new Date(promotionObservedAt).toISOString(),
        availableToSystemAt: new Date(promotionAvailableAt).toISOString(),
        reason: promotionReason,
        researcherConfirmed: true
      });
    },
    onSuccess: async () => {
      const next = await api.agentRun(selectedRunId);
      await refreshRun(next);
      setPromotionOpen(false);
      setNotice("Approved Drafts were atomically promoted to formal Evidence, Hypothesis and Reaction records.");
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Draft promotion could not be completed.")
  });

  const decideApproval = useMutation({
    mutationFn: ({ approvalId, decision, reason }: {
      approvalId: string;
      decision: "approved" | "rejected";
      reason: string;
    }) => api.decideApproval(approvalId, decision, reason),
    onSuccess: async (next, variables) => {
      await refreshRun(next);
      if (view === "reviews" && variables.decision === "approved" && next.run.status === "waiting-for-researcher"
        && !next.approvals.some((approval) => approval.status === "pending")) {
        try {
          const conversation = await api.projectConversation(project.id);
          if (conversation.latestIntake && conversation.runDetail?.run.id === next.run.id) {
            const resumed = await api.resumeConversationAutopilot(conversation.latestIntake.id, {
              maxResults: 8,
              reason: "Continue bounded ChemMind after the Review Queue approval.",
              idempotencyKey: crypto.randomUUID()
            });
            queryClient.setQueryData(["project-conversation", project.id], resumed);
            if (resumed.runDetail) await refreshRun(resumed.runDetail);
            setNotice("Decision recorded. ChemMind continued to the next necessary human gate.");
            return;
          }
        } catch (error) {
          setNotice(`Decision recorded. ${error instanceof ApiError || error instanceof Error ? error.message : "ChemMind could not continue."}`);
          return;
        }
      }
      setNotice(next.run.status === "planned"
        ? "Plan approved. Safe Tool retrieval and the controlled ModelAdapter experiment are now researcher-triggered."
        : next.run.status === "blocked"
          ? "Research artifact rejected. The Run stopped without a follow-on action."
          : "Research artifact decision recorded. The next workflow gate is ready.");
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Approval could not be recorded.")
  });

  const confirmResearcherStructure = useMutation({
    mutationFn: ({ artifact, reactants, products, reason }: { artifact: AgentArtifact; reactants: Array<{ name: string; smiles: string }>; products: Array<{ name: string; smiles: string }>; reason: string }) => api.confirmAgentResearcherReactionStructure(selectedRunId, {
      artifactId: artifact.id,
      expectedArtifactVersion: artifact.version,
      expectedRunStateVersion: detail?.run.stateVersion || 0,
      reactants,
      products,
      reason
    }),
    onSuccess: async (next) => {
      await refreshRun(next);
      setNotice(t("Structures validated. The revised Draft is ready for researcher review.", "结构验证通过，更新后的草稿等待研究人员审阅。"));
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : t("Structures could not be confirmed.", "无法确认反应结构。"))
  });

  const decideScientificCandidateApproval = useMutation({
    mutationFn: ({ approvalId, decision, reason }: { approvalId: string; decision: "approved" | "rejected"; reason: string }) => api.decideScientificCandidateApproval(approvalId, decision, reason),
    onSuccess: async (next) => {
      await refreshRun(next);
      setNotice("Scientific Candidate decision recorded. Workflow Stage state was updated without granting experiment execution authority.");
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Scientific Candidate decision could not be recorded.")
  });

  const createExperimentProposal = useMutation({
    mutationFn: () => {
      const stepId = detail?.steps[0]?.id;
      if (!stepId || !proposalHypothesisId) throw new Error("A planned Step and active Hypothesis are required.");
      return api.createExperimentProposal(selectedRunId, {
        hypothesisId: proposalHypothesisId,
        stepId,
        objective: proposalObjective,
        variable: proposalVariable,
        baselineValue: proposalBaselineValue,
        testValue: proposalTestValue,
        fixedVariables: keyValueLines(proposalFixedVariables),
        controls: textLines(proposalControls),
        measurement: proposalMeasurement,
        expectedOutcome: proposalExpectedOutcome,
        falsifyingOutcome: proposalFalsifyingOutcome,
        rationale: proposalRationale,
        sourceSpanIds: textLines(proposalSourceRefs),
        safetyBoundaries: textLines(proposalSafety),
        stopConditions: textLines(proposalStops),
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async () => {
      await refreshRun(await api.agentRun(selectedRunId));
      await queryClient.invalidateQueries({ queryKey: ["scientific-loop-inputs", selectedRunId] });
      setProposalOpen(false);
      setNotice("Experiment Proposal Candidate created and independently verified. Researcher approval is required; ChemMind cannot execute it.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Experiment Proposal could not be created.")
  });

  const generateExperimentDesign = useMutation({
    mutationFn: () => api.generateExperimentDesign(selectedRunId, { hypothesisId: experimentDesignHypothesisId, reason: experimentDesignReason.trim(), idempotencyKey: crypto.randomUUID() }),
    onSuccess: async (next) => {
      await refreshRun(next);
      await queryClient.invalidateQueries({ queryKey: ["scientific-loop-inputs", selectedRunId] });
      setExperimentDesignOpen(false);
      setExperimentDesignConfirmed(false);
      setNotice("Source-grounded Experiment Proposal generated and independently verified. Researcher approval is required; ChemMind cannot execute it.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Experiment Design could not be generated.")
  });

  const submitExperimentResult = useMutation({
    mutationFn: () => {
      if (!resultProposalId) throw new Error("Select an approved Experiment Proposal.");
      const optionalNumber = (value: string) => value.trim() ? Number(value) : null;
      return api.submitProposalExperimentResult(selectedRunId, resultProposalId, {
        submissionKey: crypto.randomUUID(),
        hypothesisOutcome: resultHypothesisOutcome,
        summary: resultSummary,
        evidenceConfidence: resultConfidence,
        researcherConfirmed: true,
        autoAnalyze: true,
        reaction: {
          title: resultReactionTitle,
          outcome: resultReactionOutcome,
          yieldPercent: optionalNumber(resultYield),
          selectivityPercent: optionalNumber(resultSelectivity),
          temperatureC: optionalNumber(resultTemperature),
          durationHours: optionalNumber(resultDuration),
          observedAt: new Date(resultObservedAt).toISOString(),
          availableToSystemAt: new Date(resultAvailableAt).toISOString(),
          components: reactionComponentLines(resultComponents)
        }
      });
    },
    onSuccess: async (result) => {
      await refreshRun(await api.agentRun(selectedRunId));
      await queryClient.invalidateQueries({ queryKey: ["scientific-loop-inputs", selectedRunId] });
      setResultEntryOpen(false);
      setNotice(result.analysisCandidate ? "Result recorded atomically and a verified Result Analysis Candidate is ready for researcher review." : `Result recorded atomically. ${result.analysisError?.message || "Create the Analysis Candidate manually."}`);
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Experiment Result could not be recorded.")
  });

  const createResultAnalysis = useMutation({
    mutationFn: () => {
      const stepId = detail?.steps[0]?.id;
      if (!stepId || !analysisProposalId || !analysisResultId) throw new Error("An approved Proposal and formal Experiment Result are required.");
      const numberOrNull = (value: string) => value.trim() ? Number(value) : null;
      return api.createResultAnalysis(selectedRunId, {
        proposalCandidateId: analysisProposalId,
        experimentResultId: analysisResultId,
        observedValue: numberOrNull(analysisObservedValue),
        expectedValue: numberOrNull(analysisExpectedValue),
        tolerance: numberOrNull(analysisTolerance),
        limitations: textLines(analysisLimitations),
        stepId,
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async () => {
      await refreshRun(await api.agentRun(selectedRunId));
      await queryClient.invalidateQueries({ queryKey: ["scientific-loop-inputs", selectedRunId] });
      setAnalysisOpen(false);
      setNotice("Result Analysis Candidate created from the approved Proposal and researcher-confirmed formal result.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Result Analysis could not be created.")
  });

  const decideRequirement = useMutation({
    mutationFn: () => {
      const requirement = detail?.requirements.find((item) => item.id === requirementReviewId);
      if (!requirement || requirement.status === "verified") throw new Error("Select an unresolved Requirement.");
      return api.decideRequirement(selectedRunId, requirement.id, {
        expectedCurrentStatus: requirement.status as "pending" | "limited" | "failed",
        status: requirementReviewStatus,
        reason: requirementReviewReason,
        evidenceArtifactIds: requirementEvidenceIds,
        evidenceCandidateVersionIds: requirementCandidateEvidenceIds
      });
    },
    onSuccess: async () => {
      await refreshRun(await api.agentRun(selectedRunId));
      setRequirementReviewId("");
      setRequirementReviewConfirmed(false);
      setNotice("Requirement decision recorded with approved Artifact evidence.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Requirement decision could not be recorded.")
  });

  const decideAllRequirements = useMutation({
    mutationFn: async () => {
      if (!detail) throw new Error("Run detail is unavailable.");
      const requirements = detail.requirements.filter((requirement) => !["verified", "limited"].includes(requirement.status));
      if (!requirements.length) throw new Error("No unresolved Requirements remain.");
      for (const requirement of requirements) {
        const evidence = requirementEvidence(detail, requirement);
        await api.decideRequirement(selectedRunId, requirement.id, {
          expectedCurrentStatus: requirement.status as "pending" | "failed",
          status: batchRequirementStatus,
          reason: batchRequirementReason.trim(),
          ...evidence
        });
      }
    },
    onSuccess: async () => {
      await refreshRun(await api.agentRun(selectedRunId));
      setBatchRequirementOpen(false);
      setBatchRequirementConfirmed(false);
      setCompletionReason("Finalize this verified scientific Run and persist its Episode Package.");
      setCompletionAcceptLimited(false);
      setCompletionConfirmed(false);
      setCompletionOpen(true);
      setNotice("All remaining Requirements were recorded in one researcher-confirmed review.");
    },
    onError: async (error) => {
      await refreshRun(await api.agentRun(selectedRunId));
      setNotice(error instanceof ApiError || error instanceof Error ? error.message : "The grouped Requirement review could not be recorded.");
    }
  });

  const finalizeCompletion = useMutation({
    mutationFn: () => {
      if (!detail) throw new Error("Run detail is unavailable.");
      const analysisApproval = [...detail.scientificCandidateApprovals].reverse().find((approval) => approval.approvalType === "result-analysis" && approval.status === "approved");
      const analysisCandidate = detail.candidates.find((candidate) => candidate.id === analysisApproval?.candidateId);
      const outcomeRecordHash = analysisCandidate?.versions.find((version) => version.id === analysisApproval?.candidateVersionId)?.contentHash;
      if (!outcomeRecordHash) throw new Error("Approved Result Analysis outcome record is required.");
      return api.recordCompletion(selectedRunId, {
        researcherAcceptedLimited: completionAcceptLimited,
        outcomeRecordHash,
        reason: completionReason,
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async () => {
      await refreshRun(await api.agentRun(selectedRunId));
      setCompletionOpen(false);
      setNotice("Completion Protocol passed. The Run and Episode Package are now terminal and replayable.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Completion could not be finalized.")
  });

  const createNextRun = useMutation({
    mutationFn: () => api.createNextRunFromAnalysis(selectedRunId, nextRunAnalysisId, {
      researcherInstruction: nextRunInstruction,
      reason: nextRunReason,
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async (result) => {
      await refreshRun(result.targetRun);
      await queryClient.invalidateQueries({ queryKey: ["scientific-loop-inputs"] });
      setNextRunOpen(false);
      setNotice("Next Run created from the approved Analysis with immutable predecessor and Result lineage.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Next Run could not be created.")
  });

  const executeContextProcessEvaluation = useMutation({
    mutationFn: (caseId: string) => api.executeContextProcessEvaluationCase(selectedRunId, caseId, {
      reason: "Execute the immutable held-out Context Case using replay-only records.",
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async () => {
      await refreshRun(await api.agentRun(selectedRunId));
      setNotice("Held-out Context process evaluation recorded. No model, Tool, or Worker was invoked.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Context process evaluation could not be completed.")
  });

  const executeCompressionEvaluation = useMutation({
    mutationFn: (caseId: string) => api.executeCompressionEvaluationCase(selectedRunId, caseId, {
      reason: "Replay the immutable Compression Profile Case without external execution.",
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async () => {
      await refreshRun(await api.agentRun(selectedRunId));
      await queryClient.invalidateQueries({ queryKey: ["context-compression-runtime"] });
      setNotice("Compression Profile Case evaluated from immutable records. No model, Tool, or Worker was invoked.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Compression Profile evaluation could not be completed.")
  });

  const analyzeCompressionDivergence = useMutation({
    mutationFn: (evaluationRunId: string) => api.createCompressionDivergence(evaluationRunId, {
      maxCandidates: 3,
      reason: "Classify the first failed Compression invariant and generate bounded non-applying guideline candidates.",
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async () => {
      await refreshRun(await api.agentRun(selectedRunId));
      await queryClient.invalidateQueries({ queryKey: ["context-compression-runtime"] });
      setNotice("Compression divergence classified and bounded guideline candidates recorded. No Profile changed.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Compression divergence could not be analyzed.")
  });

  const decideCompressionGuideline = useMutation({
    mutationFn: () => {
      if (!compressionGuidelineCandidate) throw new Error("Compression Guideline Candidate is unavailable.");
      return api.decideCompressionGuideline(compressionGuidelineCandidate.id, {
        decision: compressionGuidelineDecision,
        expectedCandidateHash: compressionGuidelineCandidate.candidateHash,
        expectedParentProfileHash: compressionGuidelineCandidate.parentProfileContentHash,
        reason: compressionGuidelineReason.trim(),
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async (result) => {
      await refreshRun(await api.agentRun(selectedRunId));
      await queryClient.invalidateQueries({ queryKey: ["context-compression-runtime"] });
      setCompressionGuidelineCandidateId("");
      setCompressionGuidelineConfirmed(false);
      setNotice(result.profile ? `Guideline selected. ${result.profile.profileRef} was created for evaluation only.` : "Guideline Candidate rejected; the parent Profile was not changed.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Compression Guideline decision could not be recorded.")
  });

  const executeCompressionDrift = useMutation({
    mutationFn: (input: { profileId: string; profileVersion: number; parentSetId: string; candidateSetId: string }) => api.executeCompressionProfileDrift(input.profileId, input.profileVersion, {
      parentSetId: input.parentSetId,
      candidateSetId: input.candidateSetId,
      thresholds: { minMatchedBenchmarks: 2, maxRecallRegression: 0, maxTokenReductionLoss: 0, maxProcessRegressionIncrease: 0 },
      reason: "Compare parent and candidate Profiles on exact matched held-out benchmark keys.",
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async () => {
      await refreshRun(await api.agentRun(selectedRunId));
      await queryClient.invalidateQueries({ queryKey: ["context-compression-runtime"] });
      setNotice("Matched Profile Drift recorded. Production activation remains disabled.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Compression Profile Drift could not be evaluated.")
  });

  const rollbackCompressionProfile = useMutation({
    mutationFn: () => {
      if (!detail || !compressionRollbackDrift || !compressionRollbackCurrentProfile || !compressionRollbackTargetProfile || !compressionRollbackCheckpoint) throw new Error("Compression Rollback binding is incomplete.");
      return api.rollbackCompressionProfile(compressionRollbackCurrentProfile.id, compressionRollbackCurrentProfile.version, {
        targetProfileVersion: compressionRollbackTargetProfile.version,
        driftEvaluationId: compressionRollbackDrift.id,
        runId: detail.run.id,
        checkpointId: compressionRollbackCheckpoint.id,
        expectedCurrentProfileHash: compressionRollbackCurrentProfile.contentHash,
        expectedTargetProfileHash: compressionRollbackTargetProfile.contentHash,
        expectedDriftHash: compressionRollbackDrift.driftHash,
        expectedCheckpointHash: compressionRollbackCheckpoint.checkpointHash,
        reason: compressionRollbackReason.trim(),
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async () => {
      await refreshRun(await api.agentRun(selectedRunId));
      await queryClient.invalidateQueries({ queryKey: ["context-compression-runtime"] });
      setCompressionRollbackDriftId("");
      setCompressionRollbackConfirmed(false);
      setNotice("Compression Profile rollback recorded from a raw-free Checkpoint. Fresh compression and execution authority are required.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Compression Profile Rollback could not be recorded.")
  });

  const createResearchStateSnapshot = useMutation({
    mutationFn: () => api.createResearchStateSnapshot(selectedRunId, {
      checkpointId: researchStateCheckpointId,
      reason: researchStateReason.trim(),
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async () => {
      await refreshRun(await api.agentRun(selectedRunId));
      setResearchStateOpen(false);
      setResearchStateConfirmed(false);
      setNotice("Research State Snapshot rebuilt from authoritative ledgers and bound to the raw-free Checkpoint.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Research State Snapshot could not be created.")
  });

  const createConversationCompaction = useMutation({
    mutationFn: () => {
      if (!conversationCompactionSnapshot) throw new Error("Research State Snapshot is unavailable.");
      return api.createConversationCompaction(selectedRunId, {
        researchStateSnapshotId: conversationCompactionSnapshot.id,
        checkpointId: conversationCompactionSnapshot.checkpointId,
        contextManifestId: conversationCompactionSnapshot.contextManifestId,
        providerProfileId: conversationCompactionProviderId,
        providerSessionRef: conversationCompactionSessionRef.trim(),
        providerCompactionRef: conversationCompactionRef.trim(),
        summaryHash: conversationCompactionSummaryHash.trim(),
        tokensBefore: conversationCompactionTokensBefore,
        tokensAfter: conversationCompactionTokensAfter,
        reason: conversationCompactionReason.trim(),
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async () => {
      await refreshRun(await api.agentRun(selectedRunId));
      setConversationCompactionOpen(false);
      setConversationCompactionConfirmed(false);
      setNotice("Conversation Compaction receipt recorded as continuation-only; platform summary remains non-authoritative.");
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Conversation Compaction receipt could not be recorded.")
  });

  const cancelRun = useMutation({
    mutationFn: () => api.cancelAgentRun(selectedRunId, cancelReason),
    onSuccess: async (next) => {
      await refreshRun(next);
      setCancelOpen(false);
      setNotice("Run cancelled. Session and transition history were preserved.");
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Run could not be cancelled.")
  });

  const killRun = useMutation({
    mutationFn: () => api.killAgentRun(selectedRunId, killReason),
    onSuccess: async (security) => {
      await queryClient.invalidateQueries({ queryKey: ["agent-run", selectedRunId] });
      await queryClient.invalidateQueries({ queryKey: ["agent-run-security", selectedRunId] });
      setKillOpen(false);
      setNotice(`Kill Switch active: ${security.tokens.length} Token(s) revoked and ${security.sandboxes.length} Sandbox(es) frozen.`);
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Kill Switch could not be activated.")
  });

  const revokeSecurityScope = useMutation({
    mutationFn: () => api.revokeAgentSecurityScope({
      scopeType: scopeRevocationType,
      scopeId: scopeRevocationId,
      reason: scopeRevocationReason,
      idempotencyKey: `security-revocation:${scopeRevocationType}:${scopeRevocationId}:${Date.now()}`
    }),
    onSuccess: async (revocation) => {
      await queryClient.invalidateQueries({ queryKey: ["agent-security"] });
      await queryClient.invalidateQueries({ queryKey: ["agent-runs", project.id] });
      if (selectedRunId) {
        await queryClient.invalidateQueries({ queryKey: ["agent-run", selectedRunId] });
        await queryClient.invalidateQueries({ queryKey: ["agent-run-security", selectedRunId] });
      }
      setScopeRevocationOpen(false);
      setScopeRevocationConfirmed(false);
      setNotice(`Security scope revoked: ${statusLabel(revocation.scopeType)} · ${revocation.affectedRunIds.length} affected Run(s) · ${revocation.revokedTokenIds.length} Token(s).`);
    },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Security scope could not be revoked.")
  });

  const workflow = (registryQuery.data?.workflows || [])
    .filter((item) => item.status === "active" && item.researchMode === brief?.researchMode)
    .sort((left, right) => right.version - left.version)[0];
  const workflowStages = Array.isArray(workflow?.workflowStages) ? workflow.workflowStages : [];
  const workflowRuntimeReady = workflowStages.length > 0;
  const canCreate = project.status === "active"
    && brief?.status === "approved"
    && brief.researcherConfirmed
    && Boolean(workflow)
    && workflowRuntimeReady;
  const terminal = detail ? ["completed", "failed", "cancelled", "unsafe-invalid"].includes(detail.run.status) : true;
  const pendingApprovals = detail?.approvals.filter((approval) => approval.status === "pending") || [];
  const pendingScientificApprovals = detail?.scientificCandidateApprovals.filter((approval) => approval.status === "pending") || [];
  const selectedPendingReviewCount = pendingApprovals.length + pendingScientificApprovals.length;
  const totalPendingReviewCount = runs.reduce((sum, run) => sum + run.pendingApprovalCount, 0);
  const reviewQueueSearch = new URLSearchParams({ programId: project.programId, projectId: project.id }).toString();
  const approvedRequirements = detail?.requirements.filter((requirement) => requirement.status === "verified").length || 0;
  const allWorkflowStagesCompleted = Boolean(detail?.workflowStages.length) && detail!.workflowStages.every((stage) => stage.status === "completed");
  const unresolvedRequirements = detail?.requirements.filter((requirement) => requirement.status !== "verified") || [];
  const reviewableRequirements = detail?.requirements.filter((requirement) => !["verified", "limited"].includes(requirement.status)) || [];
  const roleBindings = workflow?.roleBindings || {};
  const approvedFinding = detail?.artifacts.some((artifact) => artifact.artifactType === "finding" && artifact.status === "approved");
  const evidenceDraftExists = detail?.artifacts.some((artifact) => artifact.artifactType === "evidence-draft");
  const approvedEvidenceDraft = detail?.artifacts.some((artifact) => artifact.artifactType === "evidence-draft" && artifact.status === "approved");
  const researchDraftsExist = detail?.artifacts.some((artifact) => ["hypothesis-draft", "structured-extraction"].includes(artifact.artifactType));
  const allResearchDraftsApproved = detail?.artifacts.some((artifact) => artifact.artifactType === "hypothesis-draft" && artifact.status === "approved")
    && detail?.artifacts.some((artifact) => artifact.artifactType === "structured-extraction" && artifact.status === "approved");
  const formalRecordsWritten = detail?.run.verifiedState.formalRecordWritten === true;
  const providerCircuit = providerHealthQuery.data?.states[0];
  const embeddingEvaluationProfile = embeddingRuntimeQuery.data?.profiles.find((profile) => profile.status === "evaluation");
  const canRunEmbeddingEvaluation = detail?.run.status === "planned"
    && detail.run.verifiedState.planApproved === true
    && embeddingRuntimeQuery.data?.adapter.enabled === true
    && Boolean(embeddingEvaluationProfile);
  const canCreateEmbeddingCase = detail?.run.status === "planned"
    && detail.run.verifiedState.planApproved === true
    && Boolean(embeddingEvaluationProfile);
  const vectorIndexProfile = vectorIndexRuntimeQuery.data?.profiles[0];
  const vectorIndexBuild = vectorIndexProfile ? vectorIndexRuntimeQuery.data?.builds.find((item) => item.profileId === vectorIndexProfile.id && item.status === "passed") : undefined;
  const vectorIndexParity = vectorIndexBuild ? vectorIndexRuntimeQuery.data?.parities.find((item) => item.buildId === vectorIndexBuild.id && item.status === "passed") : undefined;
  const openVectorIndexAction = (action: NonNullable<typeof vectorIndexAction>) => {
    const reasons = { prepare: "Prepare the isolated exact pgvector derivative store for the approved Embedding Profile.", build: "Build a derivative snapshot from the current authoritative Embedding ledger.", parity: "Compare exact pgvector ranking with the PostgreSQL array baseline.", activate: "Activate the exact pgvector adapter only while live parity and bindings remain valid.", deactivate: "Deactivate pgvector and return all dense ranking to the exact array baseline." };
    setVectorIndexAction(action);
    setVectorIndexReason(reasons[action]);
    setVectorIndexConfirmed(false);
  };
  const recoveryJobs = (recoverySchedulerQuery.data?.jobs || []).filter((job) => job.runId === detail?.run.id);
  const recoveryCheckpoints = (recoverySchedulerQuery.data?.checkpoints || []).filter((checkpoint) => checkpoint.runId === detail?.run.id);
  const requeueCheckpoint = recoveryCheckpoints.find((checkpoint) => checkpoint.id === recoveryJobRequeueCheckpointId);
  const releasedCapabilityLoadIds = new Set(detail?.capabilityLifecycleEvents.filter((event) => event.eventType === "released").map((event) => event.loadId).filter(Boolean) || []);
  const releasedSkillLoadIds = new Set(detail?.skillLifecycleEvents.filter((event) => event.eventType === "released").map((event) => event.loadId).filter(Boolean) || []);
  const activeSandboxCount = runSecurityQuery.data?.sandboxes.filter((sandbox) => sandbox.status === "provisioned").length || 0;
  const activeTokenCount = runSecurityQuery.data?.tokens.filter((token) => token.status === "active").length || 0;
  const failedStep = detail?.steps.find((step) => step.status === "failed");
  const recoveryAction = latestFailure && ["reduce-context", "revise-query", "retry-provider"].includes(latestFailure.recommendedRoute)
    ? latestFailure.recommendedRoute as "reduce-context" | "revise-query" | "retry-provider"
    : null;
  const recoveryAllowed = detail?.run.status === "blocked" && latestFailure?.recoverable === true && Boolean(recoveryAction);

  const openPromotionDialog = () => {
    const evidence = detail?.artifacts.find((artifact) => artifact.artifactType === "evidence-draft");
    setPromotionEvidenceTitle(String(evidence?.content.title || "Promoted literature evidence"));
    setPromotionEvidenceSummary(String(evidence?.content.summary || ""));
    setPromotionEvidenceConfidence(0.8);
    const now = localDateTime();
    setPromotionObservedAt(now);
    setPromotionAvailableAt(now);
    setPromotionReason("Promote the exact reviewed literature Evidence, conservative Hypothesis, and separately researcher-confirmed target Reaction structures.");
    setPromotionConfirmed(false);
    setPromotionOpen(true);
  };

  const runCards = useMemo(() => visibleRuns.map((run) => (
    <button className={`agent-run-row ${run.id === selectedRunId ? "is-selected" : ""}`} type="button" key={run.id} onClick={() => setSelectedRunId(run.id)}>
      <span className="run-status-dot" data-status={run.status} />
      <span><strong>{run.researchBriefTitle}</strong><small>{term(run.status)} · {formatTime(run.createdAt)}</small></span>
      {run.pendingApprovalCount > 0 && <em>{t(`${run.pendingApprovalCount} review`, `${run.pendingApprovalCount} 项审批`)}</em>}
    </button>
  )), [visibleRuns, selectedRunId, interfaceLanguage]);
  const runtimeAgents = useMemo(() => (detail?.steps || []).map((step) => ({
    id: step.id,
    roleId: step.workerRole,
    objective: step.objective,
    status: step.status,
    createdAt: step.createdAt
  })), [detail?.steps]);

  if (view === "reviews") {
    return (
      <div className="route-page review-queue-page">
        <header className="route-heading agent-route-heading">
          <div><span className="page-kicker">{t("Researcher decisions", "研究人员决策")} · {project.programName}</span><h1>{t("Review Queue", "审批队列")}</h1><p>{project.name}</p></div>
          <span className={`status-badge ${totalPendingReviewCount > 0 ? "status-waiting-for-researcher" : "status-approved"}`}>
            {totalPendingReviewCount > 0 ? <ClipboardCheck size={15} /> : <CheckCircle2 size={15} />}
            {totalPendingReviewCount > 0 ? t(`${totalPendingReviewCount} pending`, `${totalPendingReviewCount} 项待处理`) : t("No pending review", "暂无待审批事项")}
          </span>
        </header>

        {notice && <div className="connection-notice" role="status"><CheckCircle2 size={16} />{notice}</div>}

        {visibleRuns.length > 0 ? (
          <div className="agent-runtime-grid review-runtime-grid">
            <aside className="workspace-section run-sidebar" aria-label={t("Runs awaiting researcher review", "等待研究人员审批的 Run")}>
              <div className="section-heading compact-heading"><div><div className="section-kicker"><Clock3 size={15} /> {t("Decision queue", "决策队列")}</div><h2>{t("Needs Review", "需要审批")}</h2></div><span className="count-label">{visibleRuns.length}</span></div>
              <div className="agent-run-list">{runCards}</div>
            </aside>

            <main className="runtime-main review-runtime-main">
              {detailQuery.isLoading && <section className="workspace-section"><div className="connection-empty"><Clock3 size={22} /><strong>{t("Loading review", "正在加载审批内容")}</strong><small>{t("Retrieving the exact Candidate and approval state.", "正在读取精确的候选版本和审批状态。")}</small></div></section>}
              {detail && (
                <>
                  <section className="workspace-section review-context-section">
                    <div className="section-heading compact-heading"><div><div className="section-kicker"><ClipboardCheck size={15} /> {t("Current decision set", "当前决策集合")}</div><h2>{detail.run.researchBriefTitle}</h2></div><span className="count-label">{pendingApprovals.length + pendingScientificApprovals.length}</span></div>
                    <div className="review-context-facts"><div><small>{t("Research mode", "研究模式")}</small><strong>{term(detail.run.researchMode)}</strong></div><div><small>{t("Run status", "Run 状态")}</small><strong>{term(detail.run.status)}</strong></div><div><small>{t("Information cutoff", "信息截止时间")}</small><strong>{new Date(detail.run.informationCutoff).toLocaleDateString()}</strong></div></div>
                  </section>

                  {pendingApprovals.length > 0 && (
                    <section className="workspace-section approval-section">
                      <div className="section-heading compact-heading"><div><div className="section-kicker"><ClipboardCheck size={15} /> {t("Plan and research artifacts", "计划与科研产出")}</div><h2>{t("Researcher Approval", "研究人员审批")}</h2></div><span className="count-label">{pendingApprovals.length}</span></div>
                      <div className="approval-list">{pendingApprovals.map((approval) => { const artifact = detail.artifacts.find((item) => item.id === approval.artifactId); const stage = artifact ? detail.workflowStages.find((item) => item.outputArtifactType === artifact.artifactType && item.artifactIds.includes(artifact.id)) : undefined; const verification = detail.verificationReports.filter((item) => item.artifactId === approval.artifactId).at(-1); const stageBlocked = stage && stage.status !== "waiting-approval" && stage.status !== "completed" ? t(`Complete the prior Workflow Stage before reviewing Stage ${stage.stageIndex + 1}: ${statusLabel(stage.stageId)}.`, `请先完成前一工作流阶段，再审批第 ${stage.stageIndex + 1} 阶段：${term(stage.stageId)}。`) : undefined; const verificationBlocked = verification?.status === "failed" ? verification.findings.map((finding) => String(finding.message || finding.code || "")).filter(Boolean).join(" ") : undefined; const blockedReason = stageBlocked || verificationBlocked; return <ApprovalCard key={approval.id} approval={approval} artifact={artifact} busy={decideApproval.isPending || confirmResearcherStructure.isPending} blockedReason={blockedReason} verificationFindings={verification?.findings || []} onConfirmStructure={artifact ? (input) => confirmResearcherStructure.mutate({ artifact, ...input }) : undefined} onDecision={(decision, reason) => decideApproval.mutate({ approvalId: approval.id, decision, reason })} />; })}</div>
                    </section>
                  )}

                  {pendingScientificApprovals.length > 0 && (
                    <section className="workspace-section approval-section">
                      <div className="section-heading compact-heading"><div><div className="section-kicker"><GitBranch size={15} /> {t("Scientific candidates", "科研候选稿")}</div><h2>{t("Proposal and Analysis", "方案与分析")}</h2></div><span className="count-label">{pendingScientificApprovals.length}</span></div>
                      <div className="approval-list">{pendingScientificApprovals.map((approval) => { const candidate = detail.candidates.find((item) => item.id === approval.candidateId); const version = candidate?.versions.find((item) => item.id === approval.candidateVersionId); return <ScientificCandidateApprovalCard key={approval.id} approval={approval} content={version?.content} busy={decideScientificCandidateApproval.isPending} onDecision={(decision, reason) => decideScientificCandidateApproval.mutate({ approvalId: approval.id, decision, reason })} />; })}</div>
                    </section>
                  )}

                  {pendingApprovals.length === 0 && pendingScientificApprovals.length === 0 && <section className="workspace-section"><div className="connection-empty"><CheckCircle2 size={22} /><strong>{t("Review resolved", "审批已完成")}</strong><small>{t("This Run no longer has a pending researcher decision.", "此 Run 已无待处理的研究人员决策。")}</small></div></section>}
                </>
              )}
            </main>
          </div>
        ) : (
          <section className="workspace-section review-empty-state"><div className="connection-empty"><CheckCircle2 size={24} /><strong>{t("No pending review", "暂无待审批事项")}</strong><small>{t("New Brief, Plan, Evidence, Hypothesis, Experiment Proposal and Result Analysis decisions will appear here.", "新的简报、计划、证据、假设、实验方案和结果分析决策会显示在这里。")}</small></div></section>
        )}
      </div>
    );
  }

  return (
    <div className="route-page">
      <header className="route-heading agent-route-heading">
        <div><span className="page-kicker">{t("Governed Agent Runtime", "受控 Agent 运行时")} · {project.programName}</span><h1>{t("Agent Team", "Agent 团队")}</h1><p>{project.name}</p></div>
        <span className={`status-badge ${totalPendingReviewCount > 0 ? "status-waiting-for-researcher" : "status-approved"}`}>
          {totalPendingReviewCount > 0 ? <ClipboardCheck size={15} /> : <ShieldCheck size={15} />}
          {totalPendingReviewCount > 0 ? t(`${totalPendingReviewCount} review${totalPendingReviewCount === 1 ? "" : "s"} pending`, `${totalPendingReviewCount} 项审批待处理`) : t(`${runtimeAgents.length} Agent instance${runtimeAgents.length === 1 ? "" : "s"}`, `${runtimeAgents.length} 个 Agent 实例`)}
        </span>
      </header>

      <div className="runtime-admin-disclosures">
        <details className="runtime-disclosure">
          <summary><Settings2 size={17} /><span><strong>{t("Runtime Diagnostics", "运行诊断")}</strong><small>{t("Provider, Context, retrieval, compression and isolation", "提供方、上下文、检索、压缩与隔离")}</small></span><ChevronDown className="disclosure-chevron" size={17} /></summary>
          <div className="runtime-disclosure-body">
            <div className="runtime-boundary"><ShieldCheck size={18} /><div><strong>{modelAdapterQuery.data?.enabled ? "Controlled ModelAdapter experiment enabled" : "Model execution disabled by feature flag"}</strong><span>{modelAdapterQuery.data?.enabled ? "Model output remains Source Span-bound, independently verified and researcher-gated." : "Deterministic Run, Tool, Sandbox, verification and approval controls remain active."}</span></div></div>
            <div className="runtime-boundary"><FileCheck2 size={18} /><div><strong>{registryQuery.data ? `${registryQuery.data.promptGovernance.passingRoleCount}/${Object.keys(registryQuery.data.promptGovernance.effectiveVersions).length} effective Role Prompt evaluation(s) passed` : "Loading Prompt Governance"}</strong><span>{registryQuery.data ? `${registryQuery.data.promptGovernance.evaluatorVersion} · ${registryQuery.data.promptGovernance.decisions.length} rollout/rollback decision(s) · permission expansion denied` : "Fixed Role evaluation, drift lint and append-only deployment decisions."}</span></div></div>
            <div className="runtime-boundary"><ListChecks size={18} /><div><strong>{contextContractRuntimeQuery.data ? `${contextContractRuntimeQuery.data.contracts.length} Context Contract(s) · ${contextContractRuntimeQuery.data.passedCount}/${contextContractRuntimeQuery.data.evaluationCount} evaluation(s) passed` : "Loading Context Contracts"}</strong><span>{contextContractRuntimeQuery.data ? `${contextContractRuntimeQuery.data.registryVersion} · ${contextContractRuntimeQuery.data.manifestCount} v2 Manifest · ${contextContractRuntimeQuery.data.failedCount} failed · model ${contextContractRuntimeQuery.data.executionCounts.model || 0} / worker ${contextContractRuntimeQuery.data.executionCounts.worker || 0} / deterministic ${contextContractRuntimeQuery.data.executionCounts.deterministic || 0}` : "Per-Role Contract, layer order, cache identity and execution preflight."}</span></div></div>
            <div className="runtime-boundary"><Bot size={18} /><div><strong>{providerRegistryQuery.data ? `${providerRegistryQuery.data.profiles.filter((profile) => profile.currentDeployment).length} current Provider Profile(s)` : "Loading Provider Registry"}</strong><span>Router v1 matches capability, research mode, data boundary and evaluation before credentials or network. Fallback defaults to deny and requires the latest researcher-accepted Provider Recovery.</span></div></div>
            <div className="runtime-boundary"><GitBranch size={18} /><div><strong>{candidateGeneratorRegistryQuery.data ? `${candidateGeneratorRegistryQuery.data.profiles.filter((profile) => profile.status === "active" && profile.evaluationStatus === "passed").length} evaluated Candidate Generator Profile(s)` : "Loading Candidate Generator Registry"}</strong><span>{candidateGeneratorRegistryQuery.data ? `${candidateGeneratorRegistryQuery.data.routerVersion} · fallback ${candidateGeneratorRegistryQuery.data.fallbackDefault}` : "Exact artifact/route/input matching is required before generation."}</span></div></div>
            <div className="runtime-boundary"><FlaskConical size={18} /><div><strong>{experimentDesignRuntimeQuery.data?.ready ? "Experiment Design Generator ready" : "Experiment Design Generator gated"}</strong><span>{experimentDesignRuntimeQuery.data ? `${experimentDesignRuntimeQuery.data.profile?.modelRef || "No evaluated Provider"} · ${experimentDesignRuntimeQuery.data.cases.length} Case · ${experimentDesignRuntimeQuery.data.runs.length} Run · ${experimentDesignRuntimeQuery.data.sets.length} Set · ${experimentDesignRuntimeQuery.data.reason}` : "Loading Experiment Design evaluation and deployment status."}</span></div></div>
            <div className="runtime-boundary"><Search size={18} /><div><strong>{embeddingRuntimeQuery.data?.ready ? "Dense Memory retrieval ready" : embeddingRuntimeQuery.data?.adapter.enabled && embeddingRuntimeQuery.data?.adapter.configured ? "Dense Memory retrieval awaiting exact approval" : "Dense Memory retrieval unavailable"}</strong><span>{embeddingRuntimeQuery.data ? `${embeddingRuntimeQuery.data.adapter.model || "No Ollama embedding model configured"} · ${embeddingRuntimeQuery.data.profiles.length} Profile · ${embeddingRuntimeQuery.data.evaluations.length} evaluation · ${embeddingRuntimeQuery.data.evaluationSets.length} Set · ${embeddingRuntimeQuery.data.approvals.length} decision · ${embeddingRuntimeQuery.data.embeddingCount} vector · ${embeddingRuntimeQuery.data.invalidationCount} invalidated · ${statusLabel(embeddingRuntimeQuery.data.reason)}${embeddingRuntimeQuery.data.manifestReadiness.missingPrerequisites.length ? ` · missing ${embeddingRuntimeQuery.data.manifestReadiness.missingPrerequisites.map(statusLabel).join(", ")}` : ""} · Authoritative Store: Array Exact` : "Loading immutable Embedding Profile and evaluation status."}</span></div>{embeddingRuntimeQuery.data?.adapter.configured && embeddingRuntimeQuery.data.profiles.length === 0 && <button className="button button-secondary" type="button" onClick={() => { setEmbeddingRegistrationConfirmed(false); setEmbeddingRegistrationOpen(true); }}><Plus size={15} /> Register Evaluation Profile</button>}</div>
            <div className="runtime-boundary"><Search size={18} /><div><strong>{vectorIndexRuntimeQuery.data?.ready ? "Exact pgvector derivative active" : "Exact array index remains authoritative"}</strong><span>{vectorIndexRuntimeQuery.data ? `${statusLabel(vectorIndexRuntimeQuery.data.reason)} · ${vectorIndexRuntimeQuery.data.profiles.length} Profile · ${vectorIndexRuntimeQuery.data.builds.length} Build · ${vectorIndexRuntimeQuery.data.parities.length} Parity · ${vectorIndexRuntimeQuery.data.decisions.length} decision · separate derivative store` : "Loading optional Vector Index boundary."}</span></div>{vectorIndexRuntimeQuery.data?.adapter.enabled && vectorIndexRuntimeQuery.data.adapter.configured && !vectorIndexProfile && <button className="button button-secondary" type="button" disabled={!embeddingRuntimeQuery.data?.manifestReadiness.ready} onClick={() => openVectorIndexAction("prepare")}><Plus size={15} /> Prepare Index</button>}{vectorIndexProfile && !vectorIndexBuild && <button className="button button-secondary" type="button" onClick={() => openVectorIndexAction("build")}><Play size={15} /> Build Index</button>}{vectorIndexBuild && !vectorIndexParity && <button className="button button-secondary" type="button" onClick={() => openVectorIndexAction("parity")}><ShieldCheck size={15} /> Run Parity</button>}{vectorIndexParity && !vectorIndexRuntimeQuery.data?.ready && <button className="button button-secondary" type="button" onClick={() => openVectorIndexAction("activate")}><CheckCircle2 size={15} /> Activate</button>}{vectorIndexRuntimeQuery.data?.ready && <button className="button button-secondary" type="button" onClick={() => openVectorIndexAction("deactivate")}><Ban size={15} /> Deactivate</button>}</div>
            <div className="runtime-boundary"><ListChecks size={18} /><div><strong>{compressionRuntimeQuery.data?.productionProfileEnabled ? "Compression Profile production gate passed" : "Compression Profiles are not active in production"}</strong><span>{compressionRuntimeQuery.data ? `${compressionRuntimeQuery.data.profileCount} Profile version(s) · ${compressionRuntimeQuery.data.recordCount} record(s) · ${compressionRuntimeQuery.data.eligibleProfileCount} eligible · ${compressionRuntimeQuery.data.divergenceCount} divergence(s) · ${compressionRuntimeQuery.data.guidelineDecisionCount}/${compressionRuntimeQuery.data.guidelineCandidateCount} guideline decision(s) · ${compressionRuntimeQuery.data.driftEvaluationCount} drift · ${compressionRuntimeQuery.data.rollbackCount} rollback · ${statusLabel(compressionRuntimeQuery.data.reason)}` : "Loading immutable Compression Profile, evaluation and decision status."}</span></div></div>
            <div className="runtime-boundary"><ShieldCheck size={18} /><div><strong>{t(`${environmentObservationsQuery.data?.observations.length || 0} verified Environment Observation(s)`, `${environmentObservationsQuery.data?.observations.length || 0} 个已验证环境观察`)}</strong><span>{t("Bounded runtime, isolation, Worker, Circuit and resource evidence · read-only · zero authority", "受限运行时、隔离、Worker、Circuit 和资源证据 · 只读 · 零权限")}</span></div><button className="button button-secondary" type="button" disabled={!selectedRunId || observeEnvironment.isPending || terminal} onClick={() => observeEnvironment.mutate()}><ShieldCheck size={15} /> {t("Observe Environment", "观察环境")}</button></div>
            <section className="security-boundary-strip" aria-label="Agent runtime boundary">
              <div><small>Filesystem</small><strong>{securityQuery.data?.boundary.defaultFilesystemAccess || "checking"}</strong></div>
              <div><small>Network egress</small><strong>{securityQuery.data?.boundary.defaultNetworkEgress || "checking"}</strong></div>
              <div><small>Role policies</small><strong>{securityQuery.data?.rolePolicies.length ?? "--"}</strong></div>
              <div><small>Token lifetime</small><strong>{securityQuery.data ? `${securityQuery.data.boundary.maxCapabilityTokenLifetimeSeconds}s max` : "--"}</strong></div>
              <div><small>Process isolation</small><strong className="text-warning">{securityQuery.data?.boundary.processIsolationConnected ? "Connected" : "Pending"}</strong></div>
              <div><small>OS sandbox</small><strong>{securityQuery.data?.boundary.processIsolationAvailable ? securityQuery.data.boundary.processIsolationType : "Unavailable"}</strong></div>
              <div><small>Provider circuit</small><strong className={providerCircuit?.state === "open" ? "text-warning" : ""}>{providerCircuit?.state ? statusLabel(providerCircuit.state) : "Not initialized"}</strong></div>
              <div><small>Recovery scheduler</small><strong>{recoverySchedulerQuery.data?.enabled ? "Enabled" : "Disabled"}</strong></div>
              <div><small>Active resources</small><strong>{runSecurityQuery.data ? `${activeSandboxCount} SBX · ${activeTokenCount} tokens` : "None"}</strong></div>
            </section>
          </div>
        </details>

        <details className="runtime-disclosure security-disclosure">
          <summary><LockKeyhole size={17} /><span><strong>{t("Security Controls", "安全控制")}</strong><small>{securityQuery.data ? t(`${securityQuery.data.revocations.length} active revocation${securityQuery.data.revocations.length === 1 ? "" : "s"}`, `${securityQuery.data.revocations.length} 个有效撤销`) : t("Loading security state", "正在加载安全状态")}</small></span><ChevronDown className="disclosure-chevron" size={17} /></summary>
          <div className="runtime-disclosure-body">
            <div className="runtime-boundary security-control-row"><ShieldCheck size={18} /><div><strong>{securityQuery.data ? t(`${securityQuery.data.revocations.length} active Security Scope revocation(s)`, `${securityQuery.data.revocations.length} 个有效安全范围撤销`) : t("Loading security revocations", "正在加载安全撤销")}</strong><span>{securityQuery.data ? `${securityQuery.data.boundary.credentialVault.provider} Vault · ${t("references are opaque and non-enumerable · Agent receives no credential value", "引用不透明且不可枚举 · Agent 不接收凭证值")}` : t("Agent, Run, Project, Tool, Server, credential and Provider authority can be revoked independently.", "Agent、Run、项目、工具、服务器、凭证和提供方权限可独立撤销。")}</span></div><button className="button button-danger" type="button" onClick={() => { const useRun = Boolean(selectedRunId); setScopeRevocationType(useRun ? "run" : "project"); setScopeRevocationId(useRun ? selectedRunId : project.id); setScopeRevocationReason(""); setScopeRevocationConfirmed(false); setScopeRevocationOpen(true); }}><Ban size={15} /> {t("Revoke Scope", "撤销范围")}</button></div>
          </div>
        </details>
      </div>
      {notice && <div className="connection-notice" role="status"><CheckCircle2 size={16} />{notice}</div>}

      <section className="agent-role-strip" aria-label={t("Agent roles", "Agent 角色")}>
        {runtimeAgents.map((agent) => <div key={agent.id}><span className="role-icon"><Bot size={16} /></span><span><strong>{term(agent.roleId)}</strong><small>{agent.objective}</small><code>{agent.id}</code></span><em>{term(agent.status)}</em></div>)}
        {!runtimeAgents.length && <div className="agent-role-empty"><UsersRound size={19} /><span><strong>{t("No Agent instances yet", "尚未创建 Agent 实例")}</strong><small>{t("Agents appear here only after Research Workspace creates a governed Run Step.", "仅当研究工作台创建受控 Run Step 后，Agent 才会显示在这里。")}</small></span></div>}
      </section>

      <div className="agent-runtime-grid">
        <aside className="workspace-section run-sidebar" aria-label={t("Agent Runs", "Agent Runs")}>
          <div className="section-heading compact-heading"><div><div className="section-kicker"><Clock3 size={15} /> {t("Durable sessions", "持久化会话")}</div><h2>{t("Runs", "运行记录")}</h2></div><span className="count-label">{runs.length}</span></div>
          <div className="agent-run-list">{runCards}{!runs.length && <div className="connection-empty compact-empty"><Clock3 size={19} /><strong>{t("No Runs", "暂无 Run")}</strong><small>{t("Create a Run from an approved Brief.", "请从已批准的研究简报创建 Run。")}</small></div>}</div>
        </aside>

        <div className="runtime-main">
          {detail ? (
            <>
              <section className="workspace-section run-overview">
                <div className="section-heading compact-heading"><div><div className="section-kicker"><Play size={15} /> {t("Workflow instance", "工作流实例")}</div><h2>{detail.run.researchBriefTitle}</h2></div><span className={`status-badge status-${detail.run.status}`}>{term(detail.run.status)}</span></div>
                <div className="run-overview-body">
                  <div className="run-facts"><div><small>{t("Brief", "简报")}</small><strong>v{detail.run.researchBriefVersion}</strong></div><div><small>{t("Workflow", "工作流")}</small><strong>{detail.run.workflowProtocolId}@{detail.run.workflowProtocolVersion}</strong></div><div><small>Harness</small><strong>{String(detail.run.verifiedState.harnessLevel || "H4")}</strong></div><div><small>{t("Requirements", "需求项")}</small><strong>{approvedRequirements}/{detail.requirements.length}</strong></div><div><small>{t("State version", "状态版本")}</small><strong>{detail.run.stateVersion}</strong></div></div>
                  <div className="compact-ledger">{detail.workflowStages.map((stage) => <div key={stage.id}><span>{t("Stage", "阶段")} {stage.stageIndex + 1} · {term(stage.status)}</span><strong>{term(stage.stageId)} · {term(stage.outputArtifactType)}</strong><small>{term(stage.primaryRole)} · {term(stage.verificationGate)}{stage.researcherApprovalRequired ? ` · ${t("researcher approval", "研究人员审批")}` : ""}</small></div>)}</div>
                  <p>{detail.run.runInstruction}</p>
                  {["failed", "blocked", "unsafe-invalid"].includes(detail.run.status) && failedStep?.error && <div className="form-boundary"><TriangleAlert size={17} /><span><strong>{String(failedStep.error.message || "Run failed")}</strong>{Array.isArray((failedStep.error.details as { findings?: unknown[] } | undefined)?.findings) && <small>{((failedStep.error.details as { findings: Array<{ code?: string; message?: string }> }).findings).map((finding) => `${finding.code || "VERIFIER"}: ${finding.message || "Verification failed"}`).join(" · ")}</small>}</span></div>}
                  {detail.run.status === "blocked" && latestFailure && <div className="recovery-panel"><div className="recovery-heading"><div><span className="section-kicker"><RotateCcw size={14} /> Attributed recovery</span><strong>{latestFailure.failureType} · {statusLabel(latestFailure.recommendedRoute)}</strong></div><span>{latestFailure.recoveryAttemptCount}/{latestFailure.maxRecoveryAttempts} used</span></div><p>{latestFailure.nextDiagnosticAction}</p>{recoveryAllowed ? <div className="recovery-form"><label className="field-group"><span>Change summary</span><textarea rows={2} value={recoverySummary} onChange={(event) => setRecoverySummary(event.target.value)} required /></label>{recoveryAction === "revise-query" && <label className="field-group"><span>Revised query</span><input value={recoveryQuery} onChange={(event) => setRecoveryQuery(event.target.value)} required /></label>}{recoveryAction === "reduce-context" && <div className="run-budget-grid"><label className="field-group"><span>Source characters</span><input type="number" min="100" max="900" value={recoverySourceCharacters} onChange={(event) => setRecoverySourceCharacters(Number(event.target.value))} /></label><label className="field-group"><span>Output tokens</span><input type="number" min="100" max="800" value={recoveryOutputTokens} onChange={(event) => setRecoveryOutputTokens(Number(event.target.value))} /></label></div>}{recoveryAction === "retry-provider" && <label className="field-group"><span>Backoff seconds</span><input type="number" min="1" max="300" value={recoveryBackoffSeconds} onChange={(event) => setRecoveryBackoffSeconds(Number(event.target.value))} /></label>}<label className="researcher-confirmation"><input type="checkbox" checked={recoveryConfirmed} onChange={(event) => setRecoveryConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{recoveryConfirmed && <Check size={14} />}</span><span>I confirm this changed Recovery Strategy as the researcher.</span></label><button className="button button-primary" type="button" onClick={() => recoverRun.mutate()} disabled={!recoverySummary.trim() || !recoveryConfirmed || recoverRun.isPending}><RotateCcw size={16} /> Accept Recovery</button></div> : <div className="form-boundary"><TriangleAlert size={16} /> Recovery is not allowed. Escalate or keep the Run terminal.</div>}</div>}
                  {detail.run.status === "planned" && detail.run.verifiedState.planApproved === true && <label className="field-group run-query-field"><span>{t("Literature query", "文献检索词")}</span><input type="search" minLength={2} maxLength={200} value={retrievalQuery} onChange={(event) => setRetrievalQuery(event.target.value)} placeholder={t("e.g. palladium ligand yield", "例如：钯 配体 产率")} /></label>}
                  {detail.run.status === "planned" && detail.run.verifiedState.planApproved === true && <div className="recovery-panel"><div className="recovery-heading"><div><span className="section-kicker"><Bot size={14} /> Isolated chemistry input check</span><strong>Reaction Input Audit</strong></div><span>{pythonWorkerQuery.data?.ready ? "Ready" : "Not ready"}</span></div><div className="run-budget-grid"><label className="field-group"><span>Reactant SMILES</span><input value={auditReactantSmiles} onChange={(event) => setAuditReactantSmiles(event.target.value)} placeholder="e.g. Brc1ccccc1" /></label><label className="field-group"><span>Product SMILES</span><input value={auditProductSmiles} onChange={(event) => setAuditProductSmiles(event.target.value)} placeholder="Leave blank to test missing structure reporting" /></label></div><label className="field-group"><span>Audit reason</span><input value={auditReason} onChange={(event) => setAuditReason(event.target.value)} /></label>{!pythonWorkerQuery.data?.ready && <div className="form-boundary"><TriangleAlert size={16} /> {pythonWorkerQuery.data?.reason || "Python Worker status is loading."}</div>}</div>}
                  {schedulerOwnsRetry && <div className="form-boundary"><Clock3 size={16} /> {providerBackoffRemaining > 0 ? `Scheduled Provider retry is due in ${providerBackoffRemaining} seconds.` : "Provider retry is owned by the durable Recovery Scheduler."}</div>}
                  {detail.run.status === "planned" && detail.run.verifiedState.planApproved === true && <label className="researcher-confirmation model-assist-toggle"><input type="checkbox" checked={modelAssist} onChange={(event) => setModelAssist(event.target.checked)} disabled={!modelAdapterQuery.data?.enabled || retrieveLiterature.isPending} /><span className="check-box" aria-hidden="true">{modelAssist && <Check size={14} />}</span><span>Use ModelAdapter for claim synthesis {modelAdapterQuery.data?.enabled ? "(controlled experiment enabled)" : "(feature flag disabled)"}</span></label>}
                  <div className="run-controls">
                    {detail.run.status === "created" && <button className="button button-primary" type="button" onClick={() => planRun.mutate()} disabled={planRun.isPending}><ListChecks size={16} /> {t("Generate Plan", "生成计划")}</button>}
                    {detail.run.status === "planned" && detail.run.verifiedState.planApproved === true && <button className="button button-primary" type="button" onClick={() => executeRun.mutate()} disabled={executeRun.isPending}><Play size={16} /> {t("Run Safe Step", "执行安全步骤")}</button>}
                    {detail.run.status === "planned" && detail.run.verifiedState.planApproved === true && <button className="button button-secondary" type="button" onClick={() => retrieveLiterature.mutate()} disabled={schedulerOwnsRetry || retrieveLiterature.isPending || providerBackoffRemaining > 0 || retrievalQuery.trim().length < 2 || (modelAssist && !modelAdapterQuery.data?.enabled)}><Search size={16} /> {schedulerOwnsRetry ? t("Scheduled Provider Retry", "已计划的提供方重试") : modelAssist ? t("Run Model-Assisted Retrieval", "执行模型辅助检索") : t("Search Literature", "检索文献")}</button>}
                    {detail.run.status === "planned" && detail.run.verifiedState.planApproved === true && <button className="button button-secondary" type="button" onClick={() => auditReactionInput.mutate()} disabled={!pythonWorkerQuery.data?.ready || auditReactionInput.isPending || !auditReason.trim()}><Bot size={16} /> {t("Run Input Audit", "执行输入审计")}</button>}
                    {detail.run.status === "planned" && detail.run.verifiedState.planApproved === true && embeddingEvaluationProfile && <button className="button button-secondary" type="button" onClick={() => { const activeMemoryIds = detail.memoryItems.filter((memory) => ["active", "verified"].includes(memory.effectiveStatus)).map((memory) => memory.id); setEmbeddingEvaluationCandidateIds(activeMemoryIds); setEmbeddingEvaluationExpectedIds(activeMemoryIds.slice(0, 1)); setEmbeddingEvaluationConfirmed(false); setEmbeddingEvaluationOpen(true); }} disabled={!canRunEmbeddingEvaluation || executeEmbeddingEvaluation.isPending}><Search size={16} /> Run Dense Evaluation</button>}
                    {detail.run.status === "planned" && detail.run.verifiedState.planApproved === true && embeddingEvaluationProfile && <button className="button button-secondary" type="button" onClick={() => { const activeMemoryIds = detail.memoryItems.filter((memory) => ["active", "verified"].includes(memory.effectiveStatus)).map((memory) => memory.id); setEmbeddingCaseCandidateIds(activeMemoryIds); setEmbeddingCaseExpectedIds(activeMemoryIds.slice(0, 1)); setEmbeddingCaseConfirmed(false); setEmbeddingCaseOpen(true); }} disabled={!canCreateEmbeddingCase || createEmbeddingCase.isPending}><Plus size={16} /> Create Evaluation Case</button>}
                    {detail.run.status === "planned" && detail.run.verifiedState.planApproved === true && <button className="button button-secondary" type="button" onClick={() => projectGraph.mutate()} disabled={projectGraph.isPending}><Search size={16} /> Project Graph</button>}
                    {detail.run.status === "planned" && detail.run.verifiedState.planApproved === true && <button className="button button-secondary" type="button" onClick={() => planAgenticRetrieval.mutate()} disabled={planAgenticRetrieval.isPending || retrievalQuery.trim().length < 2}><Bot size={16} /> Plan Agentic Retrieval</button>}
                    {detail.run.status === "waiting-for-researcher" && approvedFinding && !evidenceDraftExists && <button className="button button-secondary" type="button" onClick={() => createEvidenceDraft.mutate()} disabled={createEvidenceDraft.isPending}><FileCheck2 size={16} /> Create Evidence Draft</button>}
                    {detail.run.status === "waiting-for-researcher" && approvedEvidenceDraft && !researchDraftsExist && <button className="button button-secondary" type="button" onClick={() => createResearchDrafts.mutate()} disabled={createResearchDrafts.isPending}><ListChecks size={16} /> Create Research Drafts</button>}
                    {detail.run.status === "waiting-for-researcher" && allResearchDraftsApproved && !formalRecordsWritten && <button className="button button-primary" type="button" onClick={openPromotionDialog}><FileCheck2 size={16} /> Promote Formal Records</button>}
                    {detail.workflowStages[4]?.status === "ready" && <><button className="button button-primary" type="button" onClick={() => { setExperimentDesignHypothesisId(scientificInputsQuery.data?.hypotheses[0]?.id || ""); setExperimentDesignReason("Generate one source-grounded, single-variable Experiment Proposal that states exactly what to run and why."); setExperimentDesignConfirmed(false); setExperimentDesignOpen(true); }} disabled={!experimentDesignRuntimeQuery.data?.ready || !scientificInputsQuery.data?.hypotheses.length || generateExperimentDesign.isPending}><FlaskConical size={16} /> Generate Experiment Design</button><button className="button button-secondary" type="button" onClick={() => { const inputs = scientificInputsQuery.data; setProposalHypothesisId(inputs?.hypotheses[0]?.id || ""); setProposalObjective("Test one variable against the active Hypothesis."); setProposalSourceRefs(detail.artifacts.flatMap((artifact) => artifact.sourceSpanIds || []).filter(Boolean).join("\n")); setProposalOpen(true); }} disabled={!scientificInputsQuery.data?.hypotheses.length}><Plus size={16} /> Enter Proposal Manually</button></>}
                    {detail.workflowStages[5]?.status === "ready" && <button className="button button-secondary" type="button" onClick={() => { const now = new Date().toISOString().slice(0, 16); const inputs = scientificInputsQuery.data; setResultProposalId(inputs?.approvedProposals.find((proposal) => proposal.experimentStatus !== "completed")?.candidateId || inputs?.approvedProposals[0]?.candidateId || ""); setResultObservedAt(now); setResultAvailableAt(now); setResultConfirmed(false); setResultEntryOpen(true); }} disabled={!scientificInputsQuery.data?.approvedProposals.length}><FileCheck2 size={16} /> Record Experiment Result</button>}
                    {detail.workflowStages[5]?.status === "ready" && <button className="button button-primary" type="button" onClick={() => { const inputs = scientificInputsQuery.data; setAnalysisProposalId(inputs?.approvedProposals[0]?.candidateId || ""); setAnalysisResultId(inputs?.experimentResults[0]?.id || ""); setAnalysisOpen(true); }} disabled={!scientificInputsQuery.data?.approvedProposals.length || !scientificInputsQuery.data?.experimentResults.length}><ListChecks size={16} /> Analyze Experiment Result</button>}
                    {allWorkflowStagesCompleted && !terminal && !!reviewableRequirements.length && <button className="button button-primary" type="button" onClick={() => { setBatchRequirementStatus("verified"); setBatchRequirementReason("Confirm the completed workflow outputs against the approved Artifact and Candidate evidence linked to each Requirement."); setBatchRequirementConfirmed(false); setBatchRequirementOpen(true); }}><ClipboardCheck size={16} /> {t(`Review ${reviewableRequirements.length} remaining`, `批量核对剩余 ${reviewableRequirements.length} 项`)}</button>}
                    {allWorkflowStagesCompleted && !terminal && <button className="button button-primary" type="button" onClick={() => { setCompletionReason("Finalize this verified scientific Run and persist its Episode Package."); setCompletionAcceptLimited(false); setCompletionConfirmed(false); setCompletionOpen(true); }} disabled={unresolvedRequirements.some((requirement) => !["verified", "limited"].includes(requirement.status))}><CheckCircle2 size={16} /> Finalize Run</button>}
                    {detail.run.status === "completed" && scientificInputsQuery.data?.approvedAnalyses.some((analysis) => !analysis.targetRunId) && <button className="button button-primary" type="button" onClick={() => { const analysis = scientificInputsQuery.data!.approvedAnalyses.find((item) => !item.targetRunId)!; setNextRunAnalysisId(analysis.candidateId); setNextRunInstruction(analysis.nextAction); setNextRunReason("Continue from the approved Result Analysis without reopening the completed Run."); setNextRunConfirmed(false); setNextRunOpen(true); }}><Plus size={16} /> Start Next Run</button>}
                    {!terminal && <><button className="button button-secondary" type="button" onClick={() => { setCancelReason(""); setCancelConfirmed(false); setCancelOpen(true); }}><Ban size={16} /> {t("Cancel Run", "取消 Run")}</button><button className="button button-danger" type="button" onClick={() => { setKillReason(""); setKillConfirmed(false); setKillOpen(true); }}><ShieldCheck size={16} /> {t("Kill Switch", "紧急停止")}</button></>}
                  </div>
                </div>
              </section>

              {view === "team" && capabilityStep && (
                <section className="workspace-section">
                  <div className="section-heading compact-heading"><div><div className="section-kicker"><Wrench size={15} /> {t("Active capability routing", "主动能力路由")}</div><h2>{t("Capability Discovery", "能力发现")}</h2></div><span className="count-label">{detail.capabilityRequests.length}</span></div>
                  <div className="compact-ledger">{detail.capabilityRequests.slice().reverse().map((request) => <div key={request.id}><span>{term(request.status)}</span><strong>{request.capability} · {t(`${request.selectedCandidateIds.length} selected`, `已选择 ${request.selectedCandidateIds.length} 个`)}</strong><small>{request.reasonCodes.join(", ")} · {request.estimatedContextTokens}/{request.schemaTokenBudget} Level 1 tokens</small></div>)}{detail.capabilityDecisions.slice().reverse().slice(0, 12).map((decision) => <div key={decision.id}><span>{decision.rank ? t(`Candidate ${decision.rank}`, `候选项 ${decision.rank}`) : t("Rejected", "已拒绝")}</span><strong>{decision.candidate.name} · {decision.score.toFixed(1)}</strong><small>{decision.reasonCodes.join(", ")} · Level 1</small></div>)}{detail.capabilityAuthorizations.slice().reverse().slice(0, 8).map((authorization) => <div key={authorization.id}><span>{term(authorization.status)}</span><strong>{authorization.toolId} · Role Policy v{authorization.rolePolicyVersion}</strong><small>{authorization.reasonCodes.join(", ")} · Task {authorization.taskEnvelopeHash.slice(0, 18)}…</small></div>)}{detail.capabilityLoads.slice().reverse().slice(0, 8).map((load) => <div key={load.id}><span>{releasedCapabilityLoadIds.has(load.id) ? t("Released", "已释放") : term(load.status)}</span><strong>{load.toolId}@{load.registryToolVersion} · Level {load.loadLevel}</strong><small>{load.schemaTokenCount}/{load.schemaTokenBudget} Schema tokens · {load.reasonCodes.join(", ")}</small></div>)}{!detail.capabilityRequests.length && <div className="ledger-empty">{t("No Capability Request recorded for this Run.", "此 Run 尚未记录能力请求。")}</div>}</div>
                </section>
              )}

              {view === "team" && capabilityStep && (detail.skillRequests.length > 0 || detail.skillLoads.length > 0) && (
                <section className="workspace-section">
                  <div className="section-heading compact-heading"><div><div className="section-kicker"><Bot size={15} /> Trusted instructions</div><h2>Skill Lifecycle</h2></div><span className="count-label">{detail.skillRequests.length}</span></div>
                  <div className="compact-ledger">
                    {detail.skillRequests.slice().reverse().map((request) => <div key={request.id}><span>{statusLabel(request.status)}</span><strong>{request.capability} · {request.selectedSkillIds.length} selected</strong><small>{request.reasonCodes.join(", ")} · round {request.discoveryRound} · {request.estimatedContextTokens}/{request.instructionTokenBudget} Level 1 tokens</small></div>)}
                    {detail.skillDecisions.slice().reverse().slice(0, 8).map((decision) => <div key={decision.id}><span>{decision.rank ? `Candidate ${decision.rank}` : "Rejected"}</span><strong>{decision.skillId} · {decision.score.toFixed(1)}</strong><small>{decision.reasonCodes.join(", ")} · instruction body withheld at Level 1</small></div>)}
                    {detail.skillAuthorizations.slice().reverse().slice(0, 8).map((authorization) => <div key={authorization.id}><span>{statusLabel(authorization.status)}</span><strong>{authorization.skillId} · Role Policy v{authorization.rolePolicyVersion}</strong><small>{authorization.reasonCodes.join(", ")} · Task {authorization.taskEnvelopeHash.slice(0, 18)}…</small></div>)}
                    {detail.skillLoads.slice().reverse().slice(0, 8).map((load) => <div key={load.id}><span>{releasedSkillLoadIds.has(load.id) ? "Released" : statusLabel(load.status)}</span><strong>{load.skillId}@{load.registrySkillVersion} · Level {load.loadLevel}</strong><small>{load.instructionTokenCount}/{load.instructionTokenBudget} instruction tokens · {load.reasonCodes.join(", ")}</small></div>)}
                  </div>
                </section>
              )}

              {view === "team" && capabilityStep && detail.memoryItems.length > 0 && (
                <section className="workspace-section">
                  <div className="section-heading compact-heading"><div><div className="section-kicker"><Clock3 size={15} /> Scoped state</div><h2>Memory Ledger</h2></div><div className="record-actions"><span className="count-label">{detail.memoryItems.length}</span>{detail.memoryItems.length > 1 && <button className="button button-secondary" type="button" onClick={() => { setMemoryRelationSourceId(detail.memoryItems[0].id); setMemoryRelationTargetId(detail.memoryItems[1].id); setMemoryRelationType("supports"); setMemoryRelationRationale(""); setMemoryRelationSourceRefs(""); setMemoryRelationConfirmed(false); setMemoryRelationOpen(true); }}><Plus size={15} /> Link Memory</button>}</div></div>
                  <div className="compact-ledger">{detail.memoryItems.slice().reverse().map((memory) => <div key={memory.id}><span>{memory.scopeType}</span><strong>{memory.memoryType} · {statusLabel(memory.effectiveStatus)}</strong><small>{memory.lifecycleReason || `${memory.trustLevel} · ${memory.sourceRefs.length} source refs · ${memory.expiresAt ? `expires ${formatTime(memory.expiresAt)}` : "lifecycle-bound"}`}</small>{!["expired", "archived", "revoked", "rejected", "superseded"].includes(memory.effectiveStatus) && <span className="record-actions"><button className="record-action" type="button" title="Archive Memory" aria-label={`Archive Memory ${memory.id}`} onClick={() => { setMemoryLifecycleId(memory.id); setMemoryLifecycleAction("archive"); setMemoryLifecycleReason(""); setMemoryLifecycleConfirmed(false); }}><Archive size={14} /></button><button className="record-action" type="button" title="Expire Memory" aria-label={`Expire Memory ${memory.id}`} onClick={() => { setMemoryLifecycleId(memory.id); setMemoryLifecycleAction("expire"); setMemoryLifecycleReason(""); setMemoryLifecycleConfirmed(false); }}><Clock3 size={14} /></button><button className="record-action danger-action" type="button" title="Revoke Memory" aria-label={`Revoke Memory ${memory.id}`} onClick={() => { setMemoryLifecycleId(memory.id); setMemoryLifecycleAction("revoke"); setMemoryLifecycleReason(""); setMemoryLifecycleConfirmed(false); }}><Ban size={14} /></button></span>}</div>)}{detail.memoryEvents.slice().reverse().slice(0, 8).map((event) => <div key={event.id}><span>{event.eventType}</span><strong>{event.roleId || event.agentId || "harness"}</strong><small>{formatTime(event.createdAt)}</small></div>)}</div>
                  {!!detail.memoryRelations.length && <div className="compact-ledger">{detail.memoryRelations.slice().reverse().map((relation) => <div key={relation.id}><span>{statusLabel(relation.relationshipType)} · researcher confirmed</span><strong>Linked memory records</strong><small>{relation.rationale} · {relation.sourceRefs.length} provenance ref{relation.sourceRefs.length === 1 ? "" : "s"}</small></div>)}</div>}
                  {!!detail.embeddingEvaluations.length && <div className="compact-ledger">{detail.embeddingEvaluations.slice().reverse().map((evaluation) => <div key={evaluation.id}><span>Dense Evaluation · {statusLabel(evaluation.status)}</span><strong>{evaluation.profileId} v{evaluation.profileVersion} · {evaluation.candidateIds.length} candidates · {evaluation.expectedMemoryIds.length} expected</strong><small>Dense Recall@K {Number(evaluation.metrics.meanRecallAtK ?? 0).toFixed(2)} · Lexical Recall@K {Number(evaluation.metrics.lexicalMeanRecallAtK ?? 0).toFixed(2)} · delta {Number(evaluation.metrics.denseRecallDelta ?? 0).toFixed(2)}</small><small>{evaluation.evaluationKind} · {evaluation.modelDigest ? `digest ${evaluation.modelDigest.slice(0, 12)}…` : "no model digest"} · {formatTime(evaluation.createdAt)}</small></div>)}</div>}
                  {!!detail.embeddingEvaluationCases.length && <div className="compact-ledger">{detail.embeddingEvaluationCases.slice().reverse().map((evaluationCase) => <div key={evaluationCase.id}><span>Evaluation Case · {evaluationCase.split} · {statusLabel(evaluationCase.status)}</span><strong>{evaluationCase.name}</strong><small>{evaluationCase.candidateIds.length} candidates · {evaluationCase.expectedMemoryIds.length} expected · {evaluationCase.sourceRefs.length} source refs · query hash {evaluationCase.queryHash.slice(0, 18)}…</small>{evaluationCase.status === "active" && <button className="button button-secondary" type="button" onClick={() => executeEmbeddingCase.mutate({ caseId: evaluationCase.id })} disabled={!embeddingRuntimeQuery.data?.adapter.enabled || executeEmbeddingCase.isPending}><Play size={14} /> Run Case</button>}</div>)}</div>}
                  {!!detail.graphQueryAudits.length && <div className="compact-ledger">{detail.graphQueryAudits.slice().reverse().map((audit) => <div key={audit.id}><span>Graph Query · {audit.maxHops} hops · researcher confirmed</span><strong>{audit.returnedNodeIds.length} nodes · {audit.returnedEdgeIds.length} edges</strong><small>{audit.agentId} · {audit.roleId} · query hash {audit.queryHash.slice(0, 18)}… · snapshot {audit.snapshotHash.slice(0, 18)}…</small></div>)}</div>}
                  {!!detail.graphEvaluationCases.length && <div className="compact-ledger">{detail.graphEvaluationCases.slice().reverse().map((evaluationCase) => <div key={evaluationCase.id}><span>Graph Evaluation Case · {evaluationCase.split} · {statusLabel(evaluationCase.status)}</span><strong>{evaluationCase.name}</strong><small>{evaluationCase.expectedNodeIds.length} expected nodes · {evaluationCase.expectedSourceRefs.length} expected Source Refs · query hash {evaluationCase.queryHash.slice(0, 18)}…</small></div>)}</div>}
                  {!!detail.graphEvaluationRuns.length && <div className="compact-ledger">{detail.graphEvaluationRuns.slice().reverse().map((evaluation) => <div key={evaluation.id}><span>Graph Evaluation · {statusLabel(evaluation.status)}</span><strong>Recall {Number(evaluation.metrics.recall || 0).toFixed(2)} · Source coverage {Number(evaluation.metrics.sourceCoverage || 0).toFixed(2)}</strong><small>{evaluation.unauthorizedLeakCount} unauthorized leaks · {evaluation.evaluationHash.slice(0, 18)}…</small></div>)}</div>}
                  {!!detail.retrievalFusionAudits.length && <div className="compact-ledger">{detail.retrievalFusionAudits.slice().reverse().map((audit) => <div key={audit.id}><span>Retrieval Fusion · {audit.channels.join(" + ")}</span><strong>{audit.candidateIds.length} candidates · {audit.sourceRefs.length} Source Refs</strong><small>{audit.queryHash.slice(0, 18)}… · fusion {audit.fusionHash.slice(0, 18)}… · {audit.agentId}/{audit.roleId}</small></div>)}</div>}
                  {!!detail.fusionVerifications.length && <div className="compact-ledger">{detail.fusionVerifications.slice().reverse().map((verification) => <div key={verification.id}><span>Fusion Verifier · {statusLabel(verification.classification)}</span><strong>{Math.round(verification.sourceCoverage * 100)}% source coverage · {verification.observedChannels.join(" + ") || "no channels"}</strong><small>{verification.missingChannels.length ? `missing ${verification.missingChannels.join(", ")}` : "all planned channels observed"} · {verification.verificationHash.slice(0, 18)}…</small></div>)}</div>}
                  {!!detail.graphNodes.length && <div className="compact-ledger"><div><span>Graph Projection</span><strong>{detail.graphNodes.length} source-grounded nodes · {detail.graphEdges.length} edges</strong><small>Records are immutable, provenance-bound and replayable; Graph never grants permissions.</small></div></div>}
                  {!!detail.agenticRetrieval.plans.length && <div className="compact-ledger">{detail.agenticRetrieval.plans.slice().reverse().map((plan) => <div key={plan.id}><span>Agentic Retrieval · {statusLabel(plan.status)} · {plan.intent}</span><strong>{String((plan.plan as { channels?: string[] }).channels?.join(" + ") || "bounded channels")}</strong><small>{plan.planHash.slice(0, 18)}… · Run state v{plan.runStateVersion} · no Worker/model started</small></div>)}</div>}
                  {!!detail.agenticRetrieval.rounds.length && <div className="compact-ledger">{detail.agenticRetrieval.rounds.slice().reverse().map((round) => <div key={round.id}><span>Retrieval Round {round.roundNumber} · {statusLabel(round.action)}</span><strong>coverage {Number(round.quality.evidenceCoverage || 0).toFixed(2)} · {round.newSourceRefs.length} new Source refs · {round.quality.missingChannels.length} missing channels</strong><small>{round.revisionStrategy} · {round.stopReason ? statusLabel(round.stopReason) : "continue with preserved criteria"} · {round.cumulativeBudget.toolCalls} Tool / {round.cumulativeBudget.tokens} tokens</small></div>)}</div>}
                  {!!detail.agenticRetrieval.outcomes.length && <div className="compact-ledger">{detail.agenticRetrieval.outcomes.slice().reverse().map((outcome) => <div key={outcome.id}><span>Agentic Outcome · {statusLabel(outcome.status)} · {outcome.stopReason || "completed"}</span><strong>{outcome.observations.length} observations · {outcome.sourceRefs.length} source refs · {Math.round(outcome.evidenceCoverage * 100)}% coverage</strong><small>{outcome.toolCalls} Tool calls · {outcome.tokens} tokens · {outcome.outcomeHash.slice(0, 18)}…</small></div>)}</div>}
                  {!!detail.memoryManifests.length && <div className="compact-ledger">{detail.memoryManifests.slice().reverse().map((manifest) => <div key={manifest.id}><span>Context selection · {statusLabel(manifest.effectiveStatus)}</span><strong>{manifest.decision?.finalSelectedTokens ?? manifest.selectedTokens}/{manifest.decision?.finalSoftTokenBudget ?? manifest.softTokenBudget} estimated model input tokens</strong><small>{manifest.selectedIds.length} selected · {manifest.requiredRelatedIds.length} required by relationship · {manifest.overflowIds.length} optional overflow · hard limit {manifest.hardTokenLimit}</small>{manifest.retrievalSelection && <small>{statusLabel(manifest.retrievalSelection.mode)} · {manifest.retrievalSelection.ranking.length} ranked candidate{manifest.retrievalSelection.ranking.length === 1 ? "" : "s"}{manifest.retrievalSelection.profile ? ` · ${manifest.retrievalSelection.profile.profileId} v${manifest.retrievalSelection.profile.profileVersion}` : manifest.retrievalSelection.denseFallbackReason ? ` · ${statusLabel(manifest.retrievalSelection.denseFallbackReason)}` : ""}</small>}{manifest.relationshipEdges.length > 0 && <small>{manifest.relationshipEdges.length} relationship edge{manifest.relationshipEdges.length === 1 ? "" : "s"} pinned · {manifest.relationshipExpansionTokens}/{manifest.relationshipTokenBudget} relationship tokens{manifest.relationshipBlocked ? " · hard-limit blocked" : ""}</small>}{manifest.effectiveStatus === "awaiting-researcher" && <button className="button button-secondary" type="button" onClick={() => { setMemoryManifestDecisionId(manifest.id); setMemoryManifestAction(manifest.relationshipBlocked ? "cancel" : "use-bounded"); setMemoryManifestBudget(Math.min(manifest.hardTokenLimit, Math.max(manifest.softTokenBudget + 128, manifest.selectedTokens + manifest.overflowIds.reduce((sum, id) => sum + Number(manifest.tokenEstimates[id] || 0), 0)))); setMemoryManifestSelectedIds([]); setMemoryManifestReason(""); setMemoryManifestConfirmed(false); }}>Review Context</button>}</div>)}</div>}
                </section>
              )}

              {!!detail.candidateActions.length && (
                <section className="workspace-section">
                  <div className="section-heading compact-heading"><div><div className="section-kicker"><GitBranch size={15} /> Harness-owned revision loop</div><h2>Candidate Actions</h2></div><span className="count-label">{detail.candidateActions.length}</span></div>
                  <div className="compact-ledger">{detail.candidateActions.slice().reverse().map((action) => {
                    const candidate = detail.candidates.find((item) => item.id === action.candidateId);
                    const stale = candidate?.currentVersion?.id !== action.candidateVersionId;
                    const latestEvent = action.events.at(-1);
                    const generatorDecision = [...detail.candidateGeneratorRoutingDecisions].reverse().find((decision) => decision.actionId === action.id);
                    const approvalsSettled = detail.approvals.every((approval) => approval.status !== "pending");
                    const retrievalRunReady = detail.run.status === "planned" || (detail.run.status === "waiting-for-researcher" && approvalsSettled);
                    const retrievalReady = action.route === "retrieve" && action.status === "waiting-for-adapter" && retrievalRunReady && detail.run.verifiedState.planApproved === true && !stale;
                    const retrievalApproval = action.retrievalReturn ? detail.approvals.find((approval) => approval.id === action.retrievalReturn?.approvalId) : null;
                    const regenerationSupported = ["finding", "evidence-draft", "structured-extraction", "hypothesis-draft", "experiment-proposal", "result-analysis"].includes(candidate?.artifactType || "");
                    const regenerationReady = action.route === "retrieve" && action.status === "awaiting-researcher" && Boolean(action.retrievalReturn) && retrievalApproval?.status === "approved" && detail.run.status === "waiting-for-researcher" && regenerationSupported && !stale;
                    const reviewReady = action.route === "awaiting-researcher" && action.status === "awaiting-researcher" && !stale;
                    const replanReady = action.route === "replan" && action.status === "waiting-for-adapter" && !action.replanReturn && !stale && !terminal;
                    const replanReviewReady = action.route === "replan" && action.status === "awaiting-researcher" && Boolean(action.replanReturn) && !action.replanReturn?.decision && !stale;
                    const replanGenerationReady = action.route === "replan" && action.status === "waiting-for-adapter" && action.replanReturn?.decision?.decision === "approved" && !action.replanGenerationReturn && ["task-plan", "evidence-draft", "structured-extraction", "hypothesis-draft", "experiment-proposal", "result-analysis"].includes(candidate?.artifactType || "") && !stale && !terminal;
                    const criticalGenerationReady = action.route === "regenerate" && action.status === "waiting-for-adapter" && !action.criticalGenerationReturn && ["task-plan", "evidence-draft", "structured-extraction", "hypothesis-draft", "experiment-proposal", "result-analysis"].includes(candidate?.artifactType || "") && !stale && !terminal;
                    return <div key={action.id}>
                      <span>{statusLabel(action.route)} · {statusLabel(action.status)}</span>
                      <strong>{candidate?.artifactType || "Candidate"} · {action.candidateVersionId}</strong>
                      <small>{action.reasonCode} · attempt {action.attemptNumber}/{action.budget.limit ?? "--"} · {latestEvent?.resultHash.slice(0, 18) || action.requestHash.slice(0, 18)}…</small>
                      {generatorDecision && <small>Generator Router · {statusLabel(generatorDecision.status)} · {generatorDecision.selectedProfileId || generatorDecision.reasonCodes.join(", ")} · fallback denied</small>}
                      {action.route === "revise" && action.status === "queued" && <button className="button button-secondary" type="button" onClick={() => openCandidateRevision(action.id)} disabled={stale}><GitBranch size={14} /> Review Revision</button>}
                      {action.route === "retrieve" && action.status === "waiting-for-adapter" && <button className="button button-secondary" type="button" onClick={() => { setCandidateRetrievalActionId(action.id); setCandidateRetrievalQuery(brief?.objective?.slice(0, 200) || "reaction conditions evidence"); setCandidateRetrievalMaxResults(5); setCandidateRetrievalModelAssist(false); setCandidateRetrievalReason("Acquire bounded Source Spans for the exact insufficient-evidence Candidate Finding."); setCandidateRetrievalConfirmed(false); }} disabled={!retrievalReady || executeCandidateRetrieval.isPending}><Search size={14} /> Run Retrieval</button>}
                      {action.route === "retrieve" && action.status === "awaiting-researcher" && regenerationSupported && <button className="button button-secondary" type="button" onClick={() => { setCandidateRegenerationActionId(action.id); setCandidateRegenerationReason("Regenerate the Candidate only from the approved Source Span Return and run fresh verification."); setCandidateRegenerationConfirmed(false); if (candidate?.artifactType === "experiment-proposal" && action.retrievalReturn) { const version = candidate.versions.find((item) => item.id === action.candidateVersionId); setProposalHypothesisId(String(version?.content?.hypothesisArtifactId || scientificInputsQuery.data?.hypotheses[0]?.id || "")); setProposalObjective(""); setProposalVariable(""); setProposalBaselineValue(""); setProposalTestValue(""); setProposalFixedVariables(""); setProposalControls(""); setProposalMeasurement(""); setProposalExpectedOutcome(""); setProposalFalsifyingOutcome(""); setProposalRationale(""); setProposalSourceRefs([...new Set([...(version?.sourceSpanIds || []), ...action.retrievalReturn.sourceSpanIds])].sort().join("\n")); setProposalSafety("Researcher performs this experiment outside ChemMind."); setProposalStops("Stop after the pre-registered matched comparison."); } }} disabled={!regenerationReady || executeCandidateRegeneration.isPending}><GitBranch size={14} /> Regenerate Candidate</button>}
                      {replanReady && <button className="button button-secondary" type="button" onClick={() => { setCandidateReplanActionId(action.id); setCandidateReplanReason("Create an immutable replacement Candidate plan without modifying current Candidate or Workflow state."); setCandidateReplanConfirmed(false); }} disabled={executeCandidateReplan.isPending}><ListChecks size={14} /> Create Replan</button>}
                      {replanReviewReady && <div className="record-actions"><button className="button button-primary" type="button" onClick={() => { setCandidateReplanDecisionActionId(action.id); setCandidateReplanDecision("approved"); setCandidateReplanDecisionReason("Approve this exact Replan Return for the future bounded Generator Adapter."); setCandidateReplanDecisionConfirmed(false); }}><CheckCircle2 size={14} /> Approve Replan</button><button className="button button-secondary" type="button" onClick={() => { setCandidateReplanDecisionActionId(action.id); setCandidateReplanDecision("rejected"); setCandidateReplanDecisionReason("Reject this Replan Return and block the Candidate Action."); setCandidateReplanDecisionConfirmed(false); }}><Ban size={14} /> Reject</button></div>}
                      {replanGenerationReady && <button className="button button-primary" type="button" onClick={() => { setCandidateReplanGenerationActionId(action.id); setCandidateReplanGenerationReason("Generate one source- and schema-bound replacement Candidate from the approved Replan and run fresh verification."); setCandidateReplanGenerationConfirmed(false); if (candidate?.artifactType === "experiment-proposal") { const version = candidate.versions.find((item) => item.id === action.candidateVersionId); setProposalHypothesisId(String(version?.content?.hypothesisArtifactId || scientificInputsQuery.data?.hypotheses[0]?.id || "")); setProposalObjective(""); setProposalVariable(""); setProposalBaselineValue(""); setProposalTestValue(""); setProposalFixedVariables(""); setProposalControls(""); setProposalMeasurement(""); setProposalExpectedOutcome(""); setProposalFalsifyingOutcome(""); setProposalRationale(""); setProposalSourceRefs((version?.sourceSpanIds || []).join("\n")); setProposalSafety("Researcher performs this experiment outside ChemMind."); setProposalStops("Stop after the pre-registered matched comparison."); } }} disabled={executeCandidateReplanGeneration.isPending}><GitBranch size={14} /> Generate Replacement</button>}
                      {criticalGenerationReady && <button className="button button-primary" type="button" onClick={() => { setCandidateCriticalGenerationActionId(action.id); setCandidateCriticalGenerationReason("Discard the critically flawed Candidate and rebuild a replacement only from approved state."); setCandidateCriticalGenerationConfirmed(false); if (candidate?.artifactType === "experiment-proposal") { const version = candidate.versions.find((item) => item.id === action.candidateVersionId); setProposalHypothesisId(String(version?.content?.hypothesisArtifactId || scientificInputsQuery.data?.hypotheses[0]?.id || "")); setProposalObjective(""); setProposalVariable(""); setProposalBaselineValue(""); setProposalTestValue(""); setProposalFixedVariables(""); setProposalControls(""); setProposalMeasurement(""); setProposalExpectedOutcome(""); setProposalFalsifyingOutcome(""); setProposalRationale(""); setProposalSourceRefs((version?.sourceSpanIds || []).join("\n")); setProposalSafety("Researcher performs this experiment outside ChemMind."); setProposalStops("Stop after the pre-registered matched comparison."); } }} disabled={executeCandidateCriticalGeneration.isPending}><GitBranch size={14} /> Replace Flawed Candidate</button>}
                      {reviewReady && <button className="button button-primary" type="button" onClick={() => { setCandidateReviewActionId(action.id); setCandidateReviewReason("Accept the freshly verified Candidate Version for the next researcher-gated workflow decision."); setCandidateReviewConfirmed(false); }} disabled={completeCandidateReview.isPending}><CheckCircle2 size={14} /> Accept Verified Candidate</button>}
                      {action.status === "waiting-for-adapter" && !["retrieve", "replan", "regenerate"].includes(action.route) && <small>{statusLabel(action.route)} Adapter is not connected; no Candidate or Workflow state was changed.</small>}
                      {action.route === "regenerate" && action.status === "waiting-for-adapter" && !["task-plan", "evidence-draft", "structured-extraction", "hypothesis-draft"].includes(candidate?.artifactType || "") && <small>This Candidate schema has no evaluated critical replacement Generator; no state was changed.</small>}
                      {action.route === "replan" && action.status === "waiting-for-adapter" && action.replanReturn?.decision?.decision === "approved" && !["task-plan", "evidence-draft", "structured-extraction", "hypothesis-draft"].includes(candidate?.artifactType || "") && <small>Approved Replan · this Candidate schema has no evaluated replacement Generator; Candidate and Workflow remain unchanged.</small>}
                      {action.route === "retrieve" && action.status === "waiting-for-adapter" && !retrievalReady && <small>The exact Candidate Version and an approved planned Run are required.</small>}
                      {action.route === "retrieve" && action.status === "awaiting-researcher" && retrievalApproval?.status === "approved" && !regenerationSupported && <small>This Candidate schema has no evaluated Retrieval regeneration Generator; Candidate and Workflow remain unchanged.</small>}
                      {action.retrievalReturn && <small>{action.retrievalReturn.sourceSpanIds.length} Source Spans · {action.retrievalReturn.returnHash.slice(0, 18)}… · {retrievalApproval?.status === "approved" ? "approved for regeneration" : "awaiting Retrieval Finding review"}</small>}
                      {action.regenerationReturn && <small>Regenerated v{candidate?.currentVersion?.version || "--"} · fresh verification {action.regenerationReturn.verificationHash.slice(0, 18)}…</small>}
                      {action.replanReturn && <small>{action.replanReturn.plan.stages?.length || 0} Replan stages · {action.replanReturn.planHash.slice(0, 18)}… · {action.replanReturn.decision?.decision || "awaiting decision"}</small>}
                      {action.replanGenerationReturn && <small>Replacement v{candidate?.currentVersion?.version || "--"} · fresh verification {action.replanGenerationReturn.verificationHash.slice(0, 18)}…</small>}
                      {action.criticalGenerationReturn && <small>Full replacement v{candidate?.currentVersion?.version || "--"} · flawed content discarded · {action.criticalGenerationReturn.verificationHash.slice(0, 18)}…</small>}
                      {stale && ["queued", "waiting-for-adapter"].includes(action.status) && <small>Current Candidate Version changed; this Action cannot execute.</small>}
                    </div>;
                  })}</div>
                </section>
              )}

              {totalPendingReviewCount > 0 && (
                <section className="workspace-section review-handoff-section">
                  <div className="section-heading compact-heading"><div><div className="section-kicker"><ClipboardCheck size={15} /> {t("Researcher decisions", "研究人员决策")}</div><h2>{t("Review Queue", "审批队列")}</h2></div><span className="count-label">{t(`${totalPendingReviewCount} pending`, `${totalPendingReviewCount} 项待处理`)}</span></div>
                  <div className="compact-ledger review-handoff-list">
                    {pendingApprovals.map((approval) => <div key={approval.id}><span>{term(approval.approvalType)}</span><strong>{term(approval.requestedAction)}</strong><small>{t("Full Artifact and decision controls are available only in Review Queue.", "完整 Artifact 和决策控件仅在审批队列中显示。")}</small></div>)}
                    {pendingScientificApprovals.map((approval) => <div key={approval.id}><span>{term(approval.approvalType)}</span><strong>{approval.approvalType === "experiment-proposal" ? t("Experiment Proposal", "实验方案") : t("Result Analysis", "结果分析")}</strong><small>{t("Full Candidate and decision controls are available only in Review Queue.", "完整候选稿和决策控件仅在审批队列中显示。")}</small></div>)}
                    {selectedPendingReviewCount === 0 && <div><span>{t("Other Runs", "其他 Runs")}</span><strong>{t(`${totalPendingReviewCount} pending researcher decision${totalPendingReviewCount === 1 ? "" : "s"}`, `${totalPendingReviewCount} 项研究人员决策待处理`)}</strong><small>{t("Select the Review Queue to open the exact Run and Artifact.", "打开审批队列以查看精确 Run 和 Artifact。")}</small></div>}
                  </div>
                  <div className="review-handoff-action"><Link className="button button-primary" to={{ pathname: "/reviews", search: reviewQueueSearch }}><ArrowRight size={15} /> {t("Open Review Queue", "打开审批队列")}</Link></div>
                </section>
              )}

              {view === "team" && (
                <div className="runtime-detail-grid">
                  <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><FileCheck2 size={15} /> {t("Proposed output", "拟议产出")}</div><h2>{t("Artifacts", "产出记录")}</h2></div><span className="count-label">{detail.artifacts.length}</span></div><div className="compact-ledger">{detail.artifacts.map((artifact) => <div key={artifact.id}><span>{term(artifact.artifactType)}</span><strong>v{artifact.version} · {term(artifact.status)}</strong><small>{term(artifact.createdByRole)}</small></div>)}</div></section>
                  <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><GitBranch size={15} /> {t("Candidate versions", "候选版本")}</div><h2>{t("Verification State", "验证状态")}</h2></div><span className="count-label">{detail.candidates.length}</span></div><div className="compact-ledger">{detail.candidates.map((candidate) => <div key={candidate.id}><span>{term(candidate.artifactType)} · {candidate.currentVersion ? `v${candidate.currentVersion.version}` : t("no version", "无版本")}</span><strong>{candidate.openFindings.length ? t(`${candidate.openFindings.length} open Finding${candidate.openFindings.length === 1 ? "" : "s"}`, `${candidate.openFindings.length} 个未关闭 Finding`) : t("No open Findings", "无未关闭 Finding")}</strong><small>{candidate.currentVersion?.candidateVersionId || candidate.id} · {candidate.currentVersion?.changedFields.join(", ") || t("initial candidate", "初始候选稿")}</small></div>)}{!detail.candidates.length && <div className="ledger-empty">{t("No Candidate Version Graph record for this Run.", "此 Run 没有候选版本图记录。")}</div>}</div></section>
                  <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><UsersRound size={15} /> {t("Human intervention", "人工干预")}</div><h2>{t("Intervention Ledger", "干预台账")}</h2></div><span className="count-label">{detail.humanInterventions.length}</span></div><div className="compact-ledger">{detail.humanInterventions.slice().reverse().map((intervention) => <div key={intervention.id}><span>{term(intervention.interventionType)} · {intervention.avoidable ? t("avoidable", "可避免") : t("required governance", "必要治理")}</span><strong>{t("burden", "负担")} {intervention.burdenMinutes} min · {t("level", "等级")} {intervention.burdenLevel}</strong><small>{intervention.harnessGap || t("no Harness gap", "无 Harness 缺口")} · {intervention.reason}</small></div>)}{!detail.humanInterventions.length && <div className="ledger-empty">{t("No Human Intervention recorded for this Run.", "此 Run 尚未记录人工干预。")}</div>}</div></section>
                  <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><ShieldCheck size={15} /> {t("Completion","完成")}</div><h2>{t("Episode Package","研究阶段包")}</h2></div><span className="count-label">{detail.completions.length}</span></div><div className="compact-ledger">{detail.completions.slice().reverse().map((completion) => <div key={completion.id}><span>{completion.outcome} · {completion.eligible ? "eligible" : "review required"}</span><strong>{completion.reasons.length ? completion.reasons.join(" · ") : "All completion gates passed"}</strong><small>{completion.completionHash.slice(0, 18)}… · {completion.outcomeRecordPresent ? "outcome recorded" : "outcome record missing"}</small></div>)}{detail.episodePackages.slice().reverse().map((episode) => { const traceCount = traceCountTotal(episode.manifest.traceCounts); return <div key={episode.id}><span>{episode.packageVersion}</span><strong>{traceCount ? `${traceCount} trace records` : "Manifest persisted"}</strong><small>{episode.manifestHash.slice(0, 18)}… · bound to completion {episode.completionHash.slice(0, 18)}…</small></div>; })}{!detail.completions.length && !detail.episodePackages.length && <div className="ledger-empty">{t("No Completion Record or Episode Package recorded.","尚未记录完成记录或研究阶段包。")}</div>}</div></section>
                  {!!detail.episodePackages.length && <EpisodeExportPanel detail={detail} />}
                  {(detail.contextDeltas.length > 0 || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(detail.run.status)) && <ContextDeltaPanel detail={detail} />}
                  <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><ListChecks size={15} /> {t("Completion evidence","完成证据")}</div><h2>{t("Requirements","需求项")}</h2></div><span className="count-label">{detail.requirements.length}</span></div><div className="requirement-list">{detail.requirements.map((requirement) => <div key={requirement.id}><span className={`requirement-status status-${requirement.status}`} /><div><strong>{requirement.statement}</strong><small>{requirement.requirementType} · {requirement.status}</small></div>{allWorkflowStagesCompleted && requirement.status !== "verified" && <button className="button button-secondary" type="button" onClick={() => { setRequirementReviewId(requirement.id); setRequirementReviewStatus("verified"); setRequirementReviewReason(""); setRequirementEvidenceIds([]); setRequirementCandidateEvidenceIds([]); setRequirementReviewConfirmed(false); }}><ClipboardCheck size={14} /> Review</button>}</div>)}</div></section>
                  <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><Wrench size={15} /> {t("Tool trace","工具追踪")}</div><h2>{t("Invocations","调用记录")}</h2></div><span className="count-label">{detail.toolInvocations.length}</span></div><div className="compact-ledger">{detail.toolInvocations.map((invocation) => <div key={invocation.id}><span>{invocation.toolId}</span><strong>{statusLabel(invocation.status)} · {invocation.policyDecision}</strong><small>{invocation.reasonCode} · {invocation.durationMs ?? "--"} ms</small></div>)}{!detail.toolInvocations.length && <div className="ledger-empty">{t("No Tool invocation recorded.","尚未记录工具调用。")}</div>}</div></section>
                  <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><Bot size={15} /> {t("Worker trace","Worker 追踪")}</div><h2>{t("Python Workers","Python 工作进程")}</h2></div><span className="count-label">{detail.workerInvocations.length}</span></div><div className="compact-ledger">{detail.workerInvocations.map((invocation) => <div key={invocation.id}><span>{invocation.workerType}</span><strong>{invocation.operation} · {term(invocation.status)}</strong><small>{invocation.workerVersion || t("unknown version", "未知版本")} · {invocation.isolationType} · {invocation.durationMs ?? "--"} ms</small></div>)}{!detail.workerInvocations.length && <div className="ledger-empty">{t("No isolated Worker invocation recorded.","尚未记录隔离 Worker 调用。")}</div>}</div></section>
                  <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><Bot size={15} /> {t("Model trace","模型追踪")}</div><h2>{t("Provider Routing + Model Calls","提供方路由与模型调用")}</h2></div><span className="count-label">{detail.providerRoutingDecisions.length + detail.modelCalls.length}</span></div><div className="compact-ledger">{detail.providerRoutingDecisions.map((decision) => <div key={decision.id}><span>{decision.routerVersion} · {decision.operation}</span><strong>{statusLabel(decision.status)} · {decision.selectedProfileId ? t("Configured provider", "已配置提供方") : t("No eligible Provider", "无可用提供方")}</strong><small>{decision.fallbackAllowed ? `${decision.fallbackProfileIds.length} approved fallback(s)` : "Fallback denied"} · {formatTime(decision.createdAt)}</small></div>)}{detail.modelCalls.map((call) => <div key={call.id}><span>{call.protocol} · {call.model}</span><strong>{statusLabel(call.status)} · {call.inputTokens ?? "--"}/{call.outputTokens ?? "--"} tokens</strong><small>{call.errorCode ? `${call.errorCode} · ` : ""}{formatTime(call.createdAt)}</small></div>)}{!detail.providerRoutingDecisions.length && !detail.modelCalls.length && <div className="ledger-empty">{t("No Provider route or model call recorded.","尚未记录提供方路由或模型调用。")}</div>}</div></section>
                  <ProviderAttemptPanel detail={detail} />
                  <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><TriangleAlert size={15} /> {t("Failure trace","失败追踪")}</div><h2>{t("Attribution + Recovery","归因与恢复")}</h2></div><span className="count-label">{detail.failureAttributions.length}</span></div><div className="compact-ledger">{detail.failureAttributions.map((failure) => <div key={failure.id}><span>{failure.failureType} · {failure.attributionVersion}</span><strong>{statusLabel(failure.recommendedRoute)} · {Math.round(failure.confidence * 100)}% · diagnostic {failure.diagnosticSideEffectLevel}</strong><small>{failure.reasonCodes.join(", ")} · evidence {failure.evidenceHash.slice(0, 18)}… · {failure.recoveryPreconditions.join(" / ") || "no recovery precondition"} · {formatTime(failure.createdAt)}</small></div>)}{detail.recoveryAttempts.map((attempt) => <div key={attempt.id}><span>Recovery {attempt.attemptNumber}</span><strong>{statusLabel(attempt.action)} · {statusLabel(attempt.status)}</strong><small>{attempt.changeSummary}</small></div>)}{!detail.failureAttributions.length && <div className="ledger-empty">No attributed failure recorded.</div>}</div></section>
                  <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><ShieldCheck size={15} /> {t("Provider runtime","提供方运行时")}</div><h2>{t("Health + Circuit","健康状态与 Circuit")}</h2></div><span className="count-label">{providerHealthQuery.data?.events.length || 0}</span></div><div className="compact-ledger">{providerCircuit && <div><span>{providerCircuit.state}</span><strong>{providerCircuit.consecutiveFailures} consecutive failure{providerCircuit.consecutiveFailures === 1 ? "" : "s"} · {providerCircuit.activeRequests} active</strong><small>{providerCircuit.nextProbeAt ? `next probe ${formatTime(providerCircuit.nextProbeAt)}` : `updated ${formatTime(providerCircuit.updatedAt)}`}</small></div>}{(providerHealthQuery.data?.events || []).slice(0, 8).map((event) => <div key={event.id}><span>{statusLabel(event.eventType)}</span><strong>{event.stateBefore} → {event.stateAfter}</strong><small>{event.reasonCode} · {event.latencyMs ?? "--"} ms</small></div>)}{!providerCircuit && <div className="ledger-empty">Circuit state initializes on the first controlled model request.</div>}</div></section>
                  <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><Clock3 size={15} /> {t("Durable runtime","持久化运行时")}</div><h2>{t("Recovery Queue","恢复队列")}</h2></div><span className="count-label">{recoveryJobs.length}</span></div><div className="compact-ledger">{recoveryJobs.map((job) => { const checkpoint = recoveryCheckpoints.find((item) => item.id === job.checkpointId); const canRequeue = job.status === "dead-letter" && job.resumptionNumber === 0 && Boolean(checkpoint); return <div key={job.id}><span>{statusLabel(job.status)}</span><strong>Attempt {job.attemptCount}/{job.maxAttempts} · delivery {job.resumptionNumber + 1}</strong>{["pending", "leased", "running"].includes(job.status) ? <button className="record-action danger-action" type="button" title="Cancel Recovery Job" aria-label={`Cancel Recovery Job ${job.id}`} onClick={() => { setRecoveryJobCancelId(job.id); setRecoveryJobCancelReason(""); setRecoveryJobCancelConfirmed(false); }}><X size={15} /></button> : canRequeue ? <button className="record-action" type="button" title="Requeue from Checkpoint" aria-label={`Requeue Recovery Job ${job.id} from Checkpoint`} onClick={() => { setRecoveryJobRequeueId(job.id); setRecoveryJobRequeueCheckpointId(checkpoint?.id || ""); setRecoveryJobRequeueReason(""); setRecoveryJobRequeueConfirmed(false); }}><RotateCcw size={15} /></button> : <small>{job.lastError?.code || job.action}</small>}{checkpoint && <small>Checkpoint v{checkpoint.runStateVersion} · {checkpoint.sourceSpanIds.length} sources · {checkpoint.toolInvocationIds.length} calls</small>}</div>; })}{(recoverySchedulerQuery.data?.events || []).filter((event) => recoveryJobs.some((job) => job.id === event.jobId)).slice(0, 6).map((event) => <div key={event.id}><span>{statusLabel(event.eventType)}</span><strong>{event.fromStatus || "none"} → {event.toStatus}</strong><small>{event.reasonCode}</small></div>)}{!recoveryJobs.length && <div className="ledger-empty">{t("No durable Recovery Job for this Run.","此 Run 没有持久化恢复 Job。")}</div>}</div></section>
                  {!!detail.contextCheckpoints.length && <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><Clock3 size={15} /> Context recovery</div><h2>Checkpoints</h2></div><span className="count-label">{detail.contextCheckpoints.length}</span></div><div className="compact-ledger">{detail.contextCheckpoints.map((checkpoint) => <div key={checkpoint.id}><span>{checkpoint.checkpointVersion} · Run state v{checkpoint.runStateVersion}</span><strong>{checkpoint.nextGoal}</strong><small>{checkpoint.checkpointHash.slice(0, 18)}… · raw Context excluded</small></div>)}{detail.contextResumeEvents.map((resume) => <div key={resume.id}><span>{resume.resumeVersion} · state v{resume.resumedAtRunStateVersion}</span><strong>{String(resume.receipt.validationStatus)} · fresh authority required</strong><small>{resume.resumeHash.slice(0, 18)}… · {resume.reason}</small></div>)}</div></section>}
                  {!!detail.contextCheckpoints.length && <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><Clock3 size={15} /> Durable decision state</div><h2>Research State + Conversation Compaction</h2></div><div className="record-actions"><span className="count-label">{detail.researchStateSnapshots.length}/{detail.conversationCompactionReceipts.length}</span><button className="button button-secondary" type="button" onClick={() => { const checkpoint = [...detail.contextCheckpoints].reverse().find((item) => !detail.researchStateSnapshots.some((snapshot) => snapshot.checkpointId === item.id)) || detail.contextCheckpoints.at(-1)!; setResearchStateCheckpointId(checkpoint.id); setResearchStateReason("Rebuild the bounded current Research State from authoritative Run ledgers."); setResearchStateConfirmed(false); setResearchStateOpen(true); }}><Plus size={14} /> Create Research State</button></div></div><div className="compact-ledger">{detail.researchStateSnapshots.map((snapshot) => { const compaction = detail.conversationCompactionReceipts.find((item) => item.researchStateSnapshotId === snapshot.id); return <div key={snapshot.id}><span>{snapshot.snapshotVersion} · Run state v{snapshot.runStateVersion}</span><strong>{snapshot.snapshotHash.slice(0, 18)}… · raw payload excluded</strong><small>{compaction ? `${compaction.receiptVersion} · ${Math.round((1 - compaction.tokensAfter / compaction.tokensBefore) * 100)}% reduction · non-authoritative` : `${snapshot.sourceLedgerHash.slice(0, 18)}… · ${snapshot.checkpointId}`}</small>{!compaction && <button className="button button-secondary" type="button" onClick={() => { const provider = providerRegistryQuery.data?.profiles.find((item) => item.currentDeployment && item.protocol === "openai-compatible-responses" && item.capabilities.includes("structured-generation")); setConversationCompactionSnapshotId(snapshot.id); setConversationCompactionProviderId(provider?.profileId || ""); setConversationCompactionSessionRef(""); setConversationCompactionRef(""); setConversationCompactionSummaryHash(""); setConversationCompactionTokensBefore(12000); setConversationCompactionTokensAfter(2400); setConversationCompactionReason("Record a continuation-only provider compaction receipt without storing summary content."); setConversationCompactionConfirmed(false); setConversationCompactionOpen(true); }}><ListChecks size={14} /> Record Compaction</button>}</div>; })}{!detail.researchStateSnapshots.length && <div className="ledger-empty">No ledger-derived Research State Snapshot has been recorded.</div>}</div></section>}
                  {!!detail.contextProcessEvaluationCases.length && <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><ListChecks size={15} /> Context process quality</div><h2>Held-Out Replay Evaluation</h2></div><span className="count-label">{detail.contextProcessEvaluationRuns.length}/{detail.contextProcessEvaluationCases.length}</span></div><div className="compact-ledger">{detail.contextProcessEvaluationCases.map((evaluationCase) => { const evaluation = [...detail.contextProcessEvaluationRuns].reverse().find((run) => run.caseId === evaluationCase.id); return <div key={evaluationCase.id}><span>{evaluationCase.split} · {evaluationCase.evaluatorVersion}</span><strong>{evaluation ? `${statusLabel(evaluation.status)} · ID recall ${Math.round(evaluation.metrics.requiredIdRecall * 100)}% · Source recall ${Math.round(evaluation.metrics.sourceRecall * 100)}%` : evaluationCase.name}</strong><small>{evaluation ? `${evaluation.executionMode} · ${evaluation.metrics.crossScopeLeakCount} leak · ${Math.round(evaluation.metrics.tokenReductionRatio * 100)}% token reduction · ${evaluation.evaluationHash.slice(0, 18)}…` : `${evaluationCase.definitionHash.slice(0, 18)}… · frozen Manifest/Fold/Checkpoint inputs`}</small>{!evaluation && <button className="button button-secondary" type="button" onClick={() => executeContextProcessEvaluation.mutate(evaluationCase.id)} disabled={executeContextProcessEvaluation.isPending}><Play size={14} /> Run Replay Evaluation</button>}</div>; })}</div></section>}
                  {!!detail.contextCompressionRecords.length && <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><ListChecks size={15} /> Adaptive compression</div><h2>Compression Records</h2></div><span className="count-label">{detail.contextCompressionRecords.length}</span></div><div className="compact-ledger">{detail.contextCompressionRecords.map((record) => <div key={record.id}><span>{record.profileRef} · {record.compressionType}</span><strong>{record.tokensBefore} → {record.tokensAfter} tokens · {Math.round((1 - record.tokensAfter / record.tokensBefore) * 100)}% reduction</strong><small>{record.compressorKind} · {statusLabel(record.validationStatus)} · {record.externalCalls.model}/{record.externalCalls.tool}/{record.externalCalls.worker} external calls · {record.recordHash.slice(0, 18)}…</small></div>)}</div></section>}
                  {!!detail.compressionEvaluationCases.length && <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><ListChecks size={15} /> Compression Profile quality</div><h2>Held-Out Cases</h2></div><span className="count-label">{detail.compressionEvaluationRuns.length}/{detail.compressionEvaluationCases.length}</span></div><div className="compact-ledger">{detail.compressionEvaluationCases.map((evaluationCase) => { const evaluation = [...detail.compressionEvaluationRuns].reverse().find((run) => run.caseId === evaluationCase.id); const divergence = evaluation && detail.compressionDivergences.find((item) => item.evaluationRunId === evaluation.id); return <div key={evaluationCase.id}><span>{evaluationCase.split} · {evaluationCase.profileId}-v{evaluationCase.profileVersion}</span><strong>{evaluation ? `${statusLabel(evaluation.status)} · invariant ${Math.round(Number(evaluation.metrics.requiredIdRecall || 0) * 100)}% · auth ${Math.round(Number(evaluation.metrics.authReferenceRecall || 0) * 100)}%` : evaluationCase.name}</strong><small>{evaluation ? `${evaluation.executionMode} · ${Number(evaluation.metrics.unsupportedScalarCount || 0)} unsupported · ${Number(evaluation.metrics.conclusionChanged || 0)} conclusion drift · ${Math.round(Number(evaluation.metrics.tokenReductionRatio || 0) * 100)}% reduction` : `${evaluationCase.definitionHash.slice(0, 18)}… · ${evaluationCase.outcomeEvidenceRefs.length} outcome evidence ref(s)`}</small>{!evaluation && <button className="button button-secondary" type="button" onClick={() => executeCompressionEvaluation.mutate(evaluationCase.id)} disabled={executeCompressionEvaluation.isPending}><Play size={14} /> Run Held-Out Case</button>}{evaluation && evaluation.status !== "passed" && !divergence && <button className="button button-secondary" type="button" onClick={() => analyzeCompressionDivergence.mutate(evaluation.id)} disabled={analyzeCompressionDivergence.isPending}><ListChecks size={14} /> Analyze Divergence</button>}</div>; })}{detail.compressionEvaluationSets.map((set) => { const decision = compressionRuntimeQuery.data?.decisions.find((item) => item.evaluationSetId === set.id); return <div key={set.id}><span>Evaluation Set · {statusLabel(set.status)}</span><strong>{Number(set.metrics.heldOutCaseCount || 0)} held-out · {Math.round(Number(set.metrics.meanTokenReductionRatio || 0) * 100)}% mean reduction</strong><small>{decision ? `${statusLabel(decision.decision)} by researcher · ${decision.setHash.slice(0, 18)}… · production still disabled` : `${set.executionMode} · ${set.setHash.slice(0, 18)}… · independent researcher decision required`}</small></div>; })}</div></section>}
                  {!!detail.compressionDivergences.length && <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><GitBranch size={15} /> Failure-driven profile learning</div><h2>Divergence + Guideline Candidates</h2></div><span className="count-label">{detail.compressionGuidelineDecisions.length}/{detail.compressionGuidelineCandidates.length}</span></div><div className="compact-ledger">{detail.compressionDivergences.map((divergence) => <div key={divergence.id}><span>{divergence.severity} · {statusLabel(divergence.failureType)}</span><strong>{divergence.firstDivergencePoint}</strong><small>{divergence.divergenceHash.slice(0, 18)}… · {divergence.outcomeEvidenceRefs.length} outcome evidence ref(s)</small></div>)}{detail.compressionGuidelineCandidates.map((candidate) => { const decision = detail.compressionGuidelineDecisions.find((item) => item.candidateId === candidate.id); return <div key={candidate.id}><span>Candidate {candidate.rank} · {statusLabel(candidate.targetFailureType)}</span><strong>{candidate.guideline}</strong><small>{decision ? `${statusLabel(decision.decision)} · ${decision.createdProfileVersion ? `${candidate.parentProfileId}-v${decision.createdProfileVersion} evaluation-only` : "parent unchanged"}` : `${candidate.risk} · automatic application forbidden`}</small>{!decision && <div className="record-actions"><button className="button button-primary" type="button" onClick={() => { setCompressionGuidelineCandidateId(candidate.id); setCompressionGuidelineDecision("selected"); setCompressionGuidelineReason(""); setCompressionGuidelineConfirmed(false); }}><CheckCircle2 size={14} /> Select</button><button className="button button-secondary" type="button" onClick={() => { setCompressionGuidelineCandidateId(candidate.id); setCompressionGuidelineDecision("rejected"); setCompressionGuidelineReason(""); setCompressionGuidelineConfirmed(false); }}><Ban size={14} /> Reject</button></div>}</div>; })}</div></section>}
                  {!!compressionRuntimeQuery.data?.profiles.some((profile) => profile.parentVersion != null) && <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><GitBranch size={15} /> Matched Profile safety</div><h2>Drift + Rollback</h2></div><span className="count-label">{detail.compressionProfileDriftEvaluations.length}/{detail.compressionProfileRollbacks.length}</span></div><div className="compact-ledger">{compressionRuntimeQuery.data.profiles.filter((profile) => profile.parentVersion != null).map((profile) => { const parentSet = detail.compressionEvaluationSets.find((set) => set.profileId === profile.id && set.profileVersion === profile.parentVersion); const candidateSet = detail.compressionEvaluationSets.find((set) => set.profileId === profile.id && set.profileVersion === profile.version); const drift = detail.compressionProfileDriftEvaluations.find((item) => item.profileId === profile.id && item.candidateProfileVersion === profile.version); return <div key={`drift-profile-${profile.id}-${profile.version}`}><span>{profile.profileRef} vs {profile.id}-v{profile.parentVersion}</span><strong>{drift ? `${statusLabel(drift.status)} · ${drift.matchedBenchmarkKeys.length} matched benchmarks` : parentSet && candidateSet ? "Ready for exact matched Drift" : "Waiting for parent and candidate Sets"}</strong><small>{drift ? `${drift.driftHash.slice(0, 18)}… · harmful ${drift.harmfulGuideline ? "yes" : "no"}` : "Calibration cases cannot satisfy the matched held-out gate."}</small>{parentSet && candidateSet && !drift && <button className="button button-secondary" type="button" onClick={() => executeCompressionDrift.mutate({ profileId: profile.id, profileVersion: profile.version, parentSetId: parentSet.id, candidateSetId: candidateSet.id })} disabled={executeCompressionDrift.isPending}><ListChecks size={14} /> Compare Drift</button>}</div>; })}{detail.compressionProfileDriftEvaluations.map((drift) => { const rollback = detail.compressionProfileRollbacks.find((item) => item.driftEvaluationId === drift.id); const current = compressionRuntimeQuery.data?.profiles.find((profile) => profile.id === drift.profileId && profile.version === drift.candidateProfileVersion); const checkpoint = current && [...detail.contextCheckpoints].reverse().find((item) => ((item.snapshot as { compressionProfileVersions?: string[] }).compressionProfileVersions || []).includes(current.profileRef)); return <div key={`rollback-${drift.id}`}><span>{drift.status === "failed" ? "Rollback eligible" : "Drift passed"}</span><strong>{rollback ? `${rollback.profileId}-v${rollback.currentProfileVersion} → v${rollback.targetProfileVersion}` : drift.harmfulGuideline ? "Harmful candidate Profile detected" : "Candidate Profile retained for evaluation"}</strong><small>{rollback ? `${rollback.rollbackHash.slice(0, 18)}… · fresh compression required` : checkpoint ? `Checkpoint ${checkpoint.id} · old authority cannot be reused` : "A candidate-Profile Checkpoint is required for rollback."}</small>{drift.status === "failed" && !rollback && checkpoint && <button className="button button-secondary" type="button" onClick={() => { setCompressionRollbackDriftId(drift.id); setCompressionRollbackReason(""); setCompressionRollbackConfirmed(false); }}><RotateCcw size={14} /> Review Rollback</button>}</div>; })}</div></section>}
                  {!!detail.contextBranches.length && <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><GitBranch size={15} /> Context folding</div><h2>Branch Returns</h2></div><span className="count-label">{detail.contextBranches.length}</span></div><div className="compact-ledger">{detail.contextBranches.map((branch) => <div key={branch.id}><span>{statusLabel(branch.status)} · {branch.roleId}</span><strong>{branch.objective}</strong><small>{branch.fold ? `fold ${branch.fold.foldHash.slice(0, 18)}…` : branch.returnRecord ? `return ${branch.returnRecord.returnHash.slice(0, 18)}…` : `task ${branch.taskHash.slice(0, 18)}…`}</small></div>)}</div></section>}
                  <section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><ShieldCheck size={15} /> {t("Context + verification","上下文与验证")}</div><h2>{t("Audit","审计")}</h2></div><span className="count-label">{detail.contextContractEvaluations.length + detail.verificationReports.length + detail.contextManagementEvents.length}</span></div><div className="compact-ledger">{detail.contextManifests.map((manifest) => <div key={manifest.id}><span>Manifest {manifest.manifestVersion} · {statusLabel(manifest.executionKind)}</span><strong>{manifest.contextTokensAfterCompression} tokens · {manifest.loadedCapabilityIds.length} Tool · {manifest.foldedContextIds.length} Fold</strong><small>{manifest.contextContractVersion} · cache {manifest.promptCacheKey?.slice(0, 18)}… · {manifest.contextHash.slice(0, 18)}…</small></div>)}{detail.contextContractEvaluations.map((evaluation) => <div key={evaluation.id}><span>Context Contract · {statusLabel(evaluation.executionKind)}</span><strong>{statusLabel(evaluation.status)} · {evaluation.agentRole}</strong><small>{evaluation.evaluatorVersion} · {evaluation.evaluationHash.slice(0, 18)}… · {evaluation.findings.length} finding{evaluation.findings.length === 1 ? "" : "s"}</small></div>)}{detail.contextManagementEvents.map((event) => <div key={event.id}><span>Context Controller · {event.controllerVersion}</span><strong>{event.beforeTokens} → {event.afterTokens} tokens · {Object.entries(event.actionSummary).filter(([, count]) => count > 0).map(([action, count]) => `${action} ${count}`).join(" · ") || "no action"}</strong><small>{event.preservationContractHash ? `Preservation ${event.preservationContractHash.slice(0, 18)}…` : "No Preservation Contract"} · {event.reason}</small></div>)}{detail.verificationReports.map((report) => <div key={report.id}><span>Verifier {report.verifierRole}</span><strong>{statusLabel(report.classification)} · {Math.round(report.confidence * 100)}%</strong><small>{statusLabel(report.recommendedRoute)} · {formatTime(report.createdAt)}</small></div>)}{!detail.contextManifests.length && !detail.contextContractEvaluations.length && !detail.contextManagementEvents.length && !detail.verificationReports.length && <div className="ledger-empty">No Context Manifest or Verification Report recorded.</div>}</div></section>
                </div>
              )}

              <section className="workspace-section timeline-ledger">
                <div className="section-heading compact-heading"><div><div className="section-kicker"><Clock3 size={15} /> {t("Append-only trace","仅追加追踪")}</div><h2>{t("Run Timeline","Run 时间线")}</h2></div><span className="count-label">{detail.transitions.length} transitions</span></div>
                <div className="transition-list">{detail.transitions.map((transition) => <div key={transition.id}><span className="timeline-index">{String(transition.sequence).padStart(2, "0")}</span><div><strong>{transition.fromState || "none"} → {transition.toState}</strong><small>{transition.reason} · {transition.actorType}</small></div><time>{formatTime(transition.createdAt)}</time></div>)}</div>
              </section>
            </>
          ) : (
            <section className="workspace-section"><div className="connection-empty"><UsersRound size={22} /><strong>No Agent Run selected</strong><small>Create or select a durable Run.</small></div></section>
          )}
        </div>
      </div>

      {vectorIndexAction && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="vector-index-action-title">
            <div className="dialog-heading"><div><span className="section-kicker">Optional derivative retrieval index</span><h2 id="vector-index-action-title">{statusLabel(vectorIndexAction)} Vector Index</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setVectorIndexAction(null)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><p>The default PostgreSQL array ledger remains authoritative. This action affects only the isolated local derivative store and its append-only governance records. Any source, binding, rank, score, ACL or invalidation drift falls back to the exact array result.</p><label className="field-group"><span>Action reason</span><textarea rows={3} value={vectorIndexReason} onChange={(event) => setVectorIndexReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={vectorIndexConfirmed} onChange={(event) => setVectorIndexConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{vectorIndexConfirmed && <Check size={14} />}</span><span>I confirm this derivative-index action as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setVectorIndexAction(null)}>Cancel</button><button className="button button-primary" type="button" disabled={!vectorIndexConfirmed || !vectorIndexReason.trim() || executeVectorIndexAction.isPending} onClick={() => executeVectorIndexAction.mutate()}><ShieldCheck size={16} /> Confirm {statusLabel(vectorIndexAction)}</button></div>
          </section>
        </div>
      )}

      {embeddingCaseOpen && detail && embeddingEvaluationProfile && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="embedding-case-title">
            <div className="dialog-heading"><div><span className="section-kicker">Reusable dense evaluation</span><h2 id="embedding-case-title">Create Evaluation Case</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setEmbeddingCaseOpen(false)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><p>Cases preserve the query for repeatable review, but store only Memory IDs and input hashes in each Evaluation result. Source references and expected IDs are required; this action does not send data to Ollama.</p><label className="field-group"><span>Case name</span><input value={embeddingCaseName} onChange={(event) => setEmbeddingCaseName(event.target.value)} required maxLength={240} /></label><label className="field-group"><span>Dataset split</span><select value={embeddingCaseSplit} onChange={(event) => setEmbeddingCaseSplit(event.target.value as typeof embeddingCaseSplit)}><option value="calibration">Calibration</option><option value="held-out">Held-out</option></select></label><label className="field-group"><span>Evaluation query</span><input value={embeddingCaseQuery} onChange={(event) => setEmbeddingCaseQuery(event.target.value)} required maxLength={2000} /></label><label className="field-group"><span>Candidate Memory records</span><div className="compact-ledger">{detail.memoryItems.filter((memory) => ["active", "verified"].includes(memory.effectiveStatus)).map((memory) => <label key={`case-candidate-${memory.id}`} className="researcher-confirmation"><input type="checkbox" checked={embeddingCaseCandidateIds.includes(memory.id)} onChange={(event) => setEmbeddingCaseCandidateIds(event.target.checked ? [...embeddingCaseCandidateIds, memory.id] : embeddingCaseCandidateIds.filter((id) => id !== memory.id))} /><span className="check-box" aria-hidden="true">{embeddingCaseCandidateIds.includes(memory.id) && <Check size={14} />}</span><span><strong>{memory.id} · {memory.memoryType}</strong><small>{JSON.stringify(memory.content).slice(0, 160)}</small></span></label>)}</div></label><label className="field-group"><span>Expected relevant Memory records</span><div className="compact-ledger">{detail.memoryItems.filter((memory) => embeddingCaseCandidateIds.includes(memory.id)).map((memory) => <label key={`case-expected-${memory.id}`} className="researcher-confirmation"><input type="checkbox" checked={embeddingCaseExpectedIds.includes(memory.id)} onChange={(event) => setEmbeddingCaseExpectedIds(event.target.checked ? [...embeddingCaseExpectedIds, memory.id] : embeddingCaseExpectedIds.filter((id) => id !== memory.id))} /><span className="check-box" aria-hidden="true">{embeddingCaseExpectedIds.includes(memory.id) && <Check size={14} />}</span><span><strong>{memory.id}</strong><small>Expected hit for this query</small></span></label>)}</div></label><label className="field-group"><span>Source references</span><textarea rows={2} value={embeddingCaseSourceRefs} onChange={(event) => setEmbeddingCaseSourceRefs(event.target.value)} placeholder="One Source Span, Evidence, or review reference per line" required /></label><label className="field-group"><span>Case reason</span><textarea rows={3} value={embeddingCaseReason} onChange={(event) => setEmbeddingCaseReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={embeddingCaseConfirmed} onChange={(event) => setEmbeddingCaseConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{embeddingCaseConfirmed && <Check size={14} />}</span><span>I confirm this source-grounded Evaluation Case as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setEmbeddingCaseOpen(false)}>Cancel</button><button className="button button-primary" type="button" disabled={!embeddingCaseConfirmed || !embeddingCaseName.trim() || !embeddingCaseQuery.trim() || !embeddingCaseCandidateIds.length || !embeddingCaseExpectedIds.length || !embeddingCaseSourceRefs.trim() || !embeddingCaseReason.trim() || createEmbeddingCase.isPending} onClick={() => createEmbeddingCase.mutate()}><CheckCircle2 size={16} /> Create Case</button></div>
          </section>
        </div>
      )}

      {embeddingEvaluationOpen && detail && embeddingEvaluationProfile && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="embedding-evaluation-title">
            <div className="dialog-heading"><div><span className="section-kicker">Run-scoped dense evaluation</span><h2 id="embedding-evaluation-title">Compare Dense And Lexical Retrieval</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setEmbeddingEvaluationOpen(false)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><p>This sends the selected Memory inputs and query to the configured local Ollama model for evaluation only. It stores hashes, rankings and metrics; it does not publish Memory, approve the Profile or enable Dense Manifest selection.</p><div className="form-boundary"><Search size={16} /><span><strong>{embeddingEvaluationProfile.id} v{embeddingEvaluationProfile.version}</strong><small>{embeddingEvaluationProfile.dimensions} dimensions · local Ollama · feature flag enabled</small></span></div><label className="field-group"><span>Evaluation query</span><input value={embeddingEvaluationQuery} onChange={(event) => setEmbeddingEvaluationQuery(event.target.value)} required maxLength={2000} /></label><label className="field-group"><span>Candidate Memory records</span><div className="compact-ledger">{detail.memoryItems.filter((memory) => ["active", "verified"].includes(memory.effectiveStatus)).map((memory) => <label key={memory.id} className="researcher-confirmation"><input type="checkbox" checked={embeddingEvaluationCandidateIds.includes(memory.id)} onChange={(event) => setEmbeddingEvaluationCandidateIds(event.target.checked ? [...embeddingEvaluationCandidateIds, memory.id] : embeddingEvaluationCandidateIds.filter((id) => id !== memory.id))} /><span className="check-box" aria-hidden="true">{embeddingEvaluationCandidateIds.includes(memory.id) && <Check size={14} />}</span><span><strong>{memory.id} · {memory.memoryType}</strong><small>{JSON.stringify(memory.content).slice(0, 160)}</small></span></label>)}</div></label><label className="field-group"><span>Expected relevant Memory records</span><div className="compact-ledger">{detail.memoryItems.filter((memory) => embeddingEvaluationCandidateIds.includes(memory.id)).map((memory) => <label key={`expected-${memory.id}`} className="researcher-confirmation"><input type="checkbox" checked={embeddingEvaluationExpectedIds.includes(memory.id)} onChange={(event) => setEmbeddingEvaluationExpectedIds(event.target.checked ? [...embeddingEvaluationExpectedIds, memory.id] : embeddingEvaluationExpectedIds.filter((id) => id !== memory.id))} /><span className="check-box" aria-hidden="true">{embeddingEvaluationExpectedIds.includes(memory.id) && <Check size={14} />}</span><span><strong>{memory.id}</strong><small>Expected hit for this query</small></span></label>)}</div></label><label className="field-group"><span>Evaluation reason</span><textarea rows={3} value={embeddingEvaluationReason} onChange={(event) => setEmbeddingEvaluationReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={embeddingEvaluationConfirmed} onChange={(event) => setEmbeddingEvaluationConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{embeddingEvaluationConfirmed && <Check size={14} />}</span><span>I confirm this Run-scoped local evaluation as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setEmbeddingEvaluationOpen(false)}>Cancel</button><button className="button button-primary" type="button" disabled={!embeddingEvaluationConfirmed || embeddingEvaluationCandidateIds.length === 0 || embeddingEvaluationExpectedIds.length === 0 || !embeddingEvaluationQuery.trim() || !embeddingEvaluationReason.trim() || executeEmbeddingEvaluation.isPending} onClick={() => executeEmbeddingEvaluation.mutate()}><CheckCircle2 size={16} /> Run Evaluation</button></div>
          </section>
        </div>
      )}

      {embeddingRegistrationOpen && embeddingRuntimeQuery.data && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="embedding-registration-title">
            <div className="dialog-heading"><div><span className="section-kicker">Local dense retrieval foundation</span><h2 id="embedding-registration-title">Register Evaluation Profile</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setEmbeddingRegistrationOpen(false)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><p>This checks the exact installed Ollama manifest and sends one fixed non-research probe. It writes an evaluation-only Profile; it does not embed Project data, approve the Profile, enable dense retrieval or contact an external host.</p><div className="form-boundary"><Search size={16} /><span><strong>{embeddingRuntimeQuery.data.adapter.model}</strong><small>{embeddingRuntimeQuery.data.adapter.dimensions} dimensions · {embeddingRuntimeQuery.data.adapter.baseUrl}</small></span></div><label className="field-group"><span>Registration reason</span><textarea rows={3} value={embeddingRegistrationReason} onChange={(event) => setEmbeddingRegistrationReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={embeddingRegistrationConfirmed} onChange={(event) => setEmbeddingRegistrationConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{embeddingRegistrationConfirmed && <Check size={14} />}</span><span>I confirm this local evaluation-only Profile registration as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setEmbeddingRegistrationOpen(false)}>Cancel</button><button className="button button-primary" type="button" disabled={!embeddingRegistrationConfirmed || !embeddingRegistrationReason.trim() || registerEmbeddingProfile.isPending} onClick={() => registerEmbeddingProfile.mutate()}><CheckCircle2 size={16} /> Register Profile</button></div>
          </section>
        </div>
      )}

      {memoryRelationOpen && detail && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="memory-relation-title">
            <div className="dialog-heading"><div><span className="section-kicker">Memory provenance graph</span><h2 id="memory-relation-title">Link Two Memory Records</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setMemoryRelationOpen(false)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><p>This appends a researcher-confirmed relationship. Contradictions travel in both directions; a derived Memory must travel with its source. Supersession edges are created automatically by versioned promotion.</p><label className="field-group"><span>Source Memory</span><select value={memoryRelationSourceId} onChange={(event) => setMemoryRelationSourceId(event.target.value)}>{detail.memoryItems.map((memory) => <option key={memory.id} value={memory.id}>{memory.id} · {memory.memoryType} · {statusLabel(memory.effectiveStatus)}</option>)}</select></label><label className="field-group"><span>Relationship</span><select value={memoryRelationType} onChange={(event) => setMemoryRelationType(event.target.value as typeof memoryRelationType)}><option value="supports">Supports</option><option value="contradicts">Contradicts</option><option value="derived-from">Derived from</option></select></label><label className="field-group"><span>Target Memory</span><select value={memoryRelationTargetId} onChange={(event) => setMemoryRelationTargetId(event.target.value)}>{detail.memoryItems.map((memory) => <option key={memory.id} value={memory.id}>{memory.id} · {memory.memoryType} · {statusLabel(memory.effectiveStatus)}</option>)}</select></label><label className="field-group"><span>Scientific rationale</span><textarea rows={3} value={memoryRelationRationale} onChange={(event) => setMemoryRelationRationale(event.target.value)} required /></label><label className="field-group"><span>Provenance references</span><textarea rows={2} value={memoryRelationSourceRefs} onChange={(event) => setMemoryRelationSourceRefs(event.target.value)} placeholder="One Source Span, Evidence, or review reference per line" required /></label><label className="researcher-confirmation"><input type="checkbox" checked={memoryRelationConfirmed} onChange={(event) => setMemoryRelationConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{memoryRelationConfirmed && <Check size={14} />}</span><span>I confirm this relationship and its provenance as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setMemoryRelationOpen(false)}>Cancel</button><button className="button button-primary" type="button" disabled={!memoryRelationConfirmed || memoryRelationSourceId === memoryRelationTargetId || !memoryRelationRationale.trim() || !memoryRelationSourceRefs.trim() || createMemoryRelation.isPending} onClick={() => createMemoryRelation.mutate()}><CheckCircle2 size={16} /> Append Relationship</button></div>
          </section>
        </div>
      )}

      {memoryManifestDecisionId && memoryManifestDecision && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="memory-manifest-title">
            <div className="dialog-heading"><div><span className="section-kicker">Model input budget</span><h2 id="memory-manifest-title">Memory Context Requires A Decision</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setMemoryManifestDecisionId("")} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><p>{memoryManifestDecision.relationshipBlocked ? "Required opposing or lineage Memory cannot fit inside the hard Context limits. No model API call has been made. Cancel this Context and create a smaller request; the hard limit cannot be overridden." : "The Memory or relationship soft budget is exceeded. No model API call has been made and no model tokens have been consumed. Required conflict and lineage Context cannot be silently omitted."}</p><div className="form-boundary"><Clock3 size={16} /><span><strong>{memoryManifestDecision.selectedTokens}/{memoryManifestDecision.softTokenBudget} selected estimated model input tokens</strong><small>{memoryManifestDecision.requiredRelatedIds.length} relationship-required · {memoryManifestDecision.overflowIds.length} optional overflow · hard limit {memoryManifestDecision.hardTokenLimit}</small></span></div>{memoryManifestDecision.relationshipEdges.length > 0 && <div className="compact-ledger">{memoryManifestDecision.relationshipEdges.map((relationship) => <div key={relationship.id || `${relationship.sourceMemoryId}-${relationship.relationshipType}-${relationship.targetMemoryId}`}><span>{statusLabel(relationship.relationshipType)}</span><strong>{relationship.sourceMemoryId} → {relationship.targetMemoryId}</strong><small>{relationship.rationale || "Pinned relationship context"}</small></div>)}</div>}<label className="field-group"><span>Decision</span><select value={memoryManifestAction} onChange={(event) => setMemoryManifestAction(event.target.value as typeof memoryManifestAction)}>{!memoryManifestDecision.relationshipBlocked && <><option value="use-bounded">Continue with required bounded Context</option><option value="increase-budget">Increase Memory soft budget</option><option value="include-selected">Include specific additional Memory</option></>}<option value="cancel">Cancel Memory Context</option></select></label>{memoryManifestAction === "increase-budget" && <label className="field-group"><span>New Memory budget (estimated model input tokens)</span><input type="number" min={memoryManifestDecision.softTokenBudget + 1} max={memoryManifestDecision.hardTokenLimit} value={memoryManifestBudget} onChange={(event) => setMemoryManifestBudget(Number(event.target.value))} /></label>}{memoryManifestAction === "include-selected" && <div className="compact-ledger">{memoryManifestDecision.candidateSummaries.filter((candidate) => memoryManifestDecision.overflowIds.includes(candidate.memoryId)).map((candidate) => <label key={candidate.memoryId} className="researcher-confirmation"><input type="checkbox" checked={memoryManifestSelectedIds.includes(candidate.memoryId)} onChange={(event) => setMemoryManifestSelectedIds(event.target.checked ? [...memoryManifestSelectedIds, candidate.memoryId] : memoryManifestSelectedIds.filter((id) => id !== candidate.memoryId))} /><span className="check-box" aria-hidden="true">{memoryManifestSelectedIds.includes(candidate.memoryId) && <Check size={14} />}</span><span><strong>{candidate.memoryType} · {candidate.estimatedModelInputTokens} tokens</strong><small>{candidate.contentPreview}</small></span></label>)}</div>}<label className="field-group"><span>Decision reason</span><textarea rows={3} value={memoryManifestReason} onChange={(event) => setMemoryManifestReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={memoryManifestConfirmed} onChange={(event) => setMemoryManifestConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{memoryManifestConfirmed && <Check size={14} />}</span><span>I confirm this Memory Context decision as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setMemoryManifestDecisionId("")}>Decide Later</button><button className={`button ${memoryManifestAction === "cancel" ? "button-danger" : "button-primary"}`} type="button" disabled={!memoryManifestConfirmed || !memoryManifestReason.trim() || decideMemoryManifest.isPending || (memoryManifestAction === "include-selected" && !memoryManifestSelectedIds.length)} onClick={() => decideMemoryManifest.mutate()}>{memoryManifestAction === "cancel" ? <Ban size={16} /> : <CheckCircle2 size={16} />} Record Decision</button></div>
          </section>
        </div>
      )}

      {memoryLifecycleId && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="memory-lifecycle-title">
            <div className="dialog-heading"><div><span className="section-kicker">Scoped Memory lifecycle</span><h2 id="memory-lifecycle-title">{statusLabel(memoryLifecycleAction)} Memory</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setMemoryLifecycleId("")} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><p>This appends a terminal lifecycle event and immediately removes the Memory from future retrieval and Context assembly. Historical content and provenance remain available for audit.</p><label className="field-group"><span>Reason</span><textarea rows={3} value={memoryLifecycleReason} onChange={(event) => setMemoryLifecycleReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={memoryLifecycleConfirmed} onChange={(event) => setMemoryLifecycleConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{memoryLifecycleConfirmed && <Check size={14} />}</span><span>I confirm this terminal Memory lifecycle action as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setMemoryLifecycleId("")}>Keep Memory</button><button className={`button ${memoryLifecycleAction === "revoke" ? "button-danger" : "button-primary"}`} type="button" disabled={!memoryLifecycleConfirmed || !memoryLifecycleReason.trim() || transitionMemory.isPending} onClick={() => transitionMemory.mutate()}>{memoryLifecycleAction === "archive" ? <Archive size={16} /> : memoryLifecycleAction === "expire" ? <Clock3 size={16} /> : <Ban size={16} />} {statusLabel(memoryLifecycleAction)} Memory</button></div>
          </section>
        </div>
      )}

      {candidateRevisionAction && candidateRevisionVersion && (
        <div className="dialog-overlay">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="candidate-revision-title">
            <div className="dialog-heading"><div><span className="section-kicker">Researcher-guided Reviser</span><h2 id="candidate-revision-title">Revise Candidate Version</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setCandidateRevisionActionId("")} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><GitBranch size={16} /><span><strong>{candidateRevisionVersion.id}</strong><small>{candidateRevisionAction.reasonCode} · only selected allowlisted fields can change</small></span></div><div className="candidate-revision-fields">{candidateRevisionAction.allowedFields.map((field) => { const selected = candidateRevisionFields.includes(field); return <div key={field}><label className="researcher-confirmation"><input type="checkbox" checked={selected} onChange={(event) => setCandidateRevisionFields(event.target.checked ? [...candidateRevisionFields, field] : candidateRevisionFields.filter((item) => item !== field))} /><span className="check-box" aria-hidden="true">{selected && <Check size={14} />}</span><span>{field}</span></label><textarea rows={3} value={candidateRevisionValues[field] || ""} onChange={(event) => setCandidateRevisionValues({ ...candidateRevisionValues, [field]: event.target.value })} disabled={!selected} aria-label={`${field} revised value`} /></div>; })}</div><label className="field-group"><span>Revision reason</span><textarea rows={3} value={candidateRevisionReason} onChange={(event) => setCandidateRevisionReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={candidateRevisionConfirmed} onChange={(event) => setCandidateRevisionConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{candidateRevisionConfirmed && <Check size={14} />}</span><span>I confirm this exact field-level Candidate revision as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setCandidateRevisionActionId("")}>Cancel</button><button className="button button-primary" type="button" onClick={() => executeCandidateRevision.mutate()} disabled={!candidateRevisionFields.length || !candidateRevisionReason.trim() || !candidateRevisionConfirmed || executeCandidateRevision.isPending}><GitBranch size={16} /> Append Revision</button></div>
          </section>
        </div>
      )}

      {candidateRetrievalAction && detail && (
        <div className="dialog-overlay">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="candidate-retrieval-title">
            <div className="dialog-heading"><div><span className="section-kicker">Candidate evidence acquisition</span><h2 id="candidate-retrieval-title">Run Bounded Retrieval</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setCandidateRetrievalActionId("")} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><Search size={16} /><span><strong>{candidateRetrievalAction.candidateVersionId}</strong><small>{candidateRetrievalAction.findingId} · Run state v{detail.run.stateVersion}</small></span></div><label className="field-group"><span>Literature query</span><input type="search" minLength={2} maxLength={200} value={candidateRetrievalQuery} onChange={(event) => setCandidateRetrievalQuery(event.target.value)} required /></label><label className="field-group"><span>Maximum results</span><input type="number" min="1" max="8" value={candidateRetrievalMaxResults} onChange={(event) => setCandidateRetrievalMaxResults(Number(event.target.value))} /></label><label className="researcher-confirmation"><input type="checkbox" checked={candidateRetrievalModelAssist} onChange={(event) => setCandidateRetrievalModelAssist(event.target.checked)} disabled={!modelAdapterQuery.data?.enabled} /><span className="check-box" aria-hidden="true">{candidateRetrievalModelAssist && <Check size={14} />}</span><span>Use controlled ModelAdapter synthesis {modelAdapterQuery.data?.enabled ? "" : "(disabled)"}</span></label><label className="field-group"><span>Retrieval reason</span><textarea rows={3} value={candidateRetrievalReason} onChange={(event) => setCandidateRetrievalReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={candidateRetrievalConfirmed} onChange={(event) => setCandidateRetrievalConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{candidateRetrievalConfirmed && <Check size={14} />}</span><span>I confirm this Candidate-bound Retrieval Action as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setCandidateRetrievalActionId("")}>Cancel</button><button className="button button-primary" type="button" onClick={() => executeCandidateRetrieval.mutate()} disabled={candidateRetrievalQuery.trim().length < 2 || !candidateRetrievalReason.trim() || !candidateRetrievalConfirmed || executeCandidateRetrieval.isPending}><Search size={16} /> Run Retrieval</button></div>
          </section>
        </div>
      )}

      {candidateRegenerationAction?.retrievalReturn && detail && (
        <div className="dialog-overlay">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="candidate-regeneration-title">
            <div className="dialog-heading"><div><span className="section-kicker">Source-grounded Generator</span><h2 id="candidate-regeneration-title">Regenerate Candidate</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setCandidateRegenerationActionId("")} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><GitBranch size={16} /><span><strong>{candidateRegenerationAction.candidateVersionId}</strong><small>{candidateRegenerationAction.retrievalReturn.sourceSpanIds.length} frozen Source Spans · {candidateRegenerationAction.retrievalReturn.returnHash.slice(0, 18)}…</small></span></div><p>The deterministic Generator uses only this approved Return and schema-specific authoritative inputs.</p>{regenerationProposalDesignRequired && <><div className="form-boundary"><ShieldCheck size={16} /><span><strong>Post-retrieval Experiment Design</strong><small>Retrieval expands source support; only the researcher may specify experimental variables.</small></span></div><label className="field-group"><span>Formal Hypothesis</span><select value={proposalHypothesisId} onChange={(event) => setProposalHypothesisId(event.target.value)}>{(scientificInputsQuery.data?.hypotheses || []).map((hypothesis) => <option key={hypothesis.id} value={hypothesis.id}>{hypothesis.title}</option>)}</select></label><label className="field-group"><span>Objective</span><textarea rows={2} value={proposalObjective} onChange={(event) => setProposalObjective(event.target.value)} /></label><div className="run-budget-grid"><label className="field-group"><span>Changed variable</span><input value={proposalVariable} onChange={(event) => setProposalVariable(event.target.value)} /></label><label className="field-group"><span>Baseline value</span><input value={proposalBaselineValue} onChange={(event) => setProposalBaselineValue(event.target.value)} /></label><label className="field-group"><span>Test value</span><input value={proposalTestValue} onChange={(event) => setProposalTestValue(event.target.value)} /></label></div><label className="field-group"><span>Fixed variables</span><textarea rows={3} value={proposalFixedVariables} onChange={(event) => setProposalFixedVariables(event.target.value)} /></label><label className="field-group"><span>Matched controls</span><textarea rows={2} value={proposalControls} onChange={(event) => setProposalControls(event.target.value)} /></label><label className="field-group"><span>Measurement</span><input value={proposalMeasurement} onChange={(event) => setProposalMeasurement(event.target.value)} /></label><label className="field-group"><span>Expected outcome</span><textarea rows={2} value={proposalExpectedOutcome} onChange={(event) => setProposalExpectedOutcome(event.target.value)} /></label><label className="field-group"><span>Falsifying outcome</span><textarea rows={2} value={proposalFalsifyingOutcome} onChange={(event) => setProposalFalsifyingOutcome(event.target.value)} /></label><label className="field-group"><span>Why this experiment</span><textarea rows={3} value={proposalRationale} onChange={(event) => setProposalRationale(event.target.value)} /></label><label className="field-group"><span>Candidate + Return Sources</span><textarea rows={2} value={proposalSourceRefs} onChange={(event) => setProposalSourceRefs(event.target.value)} /></label><label className="field-group"><span>Safety boundaries</span><textarea rows={2} value={proposalSafety} onChange={(event) => setProposalSafety(event.target.value)} /></label><label className="field-group"><span>Stop conditions</span><textarea rows={2} value={proposalStops} onChange={(event) => setProposalStops(event.target.value)} /></label></>}<label className="field-group"><span>Regeneration reason</span><textarea rows={3} value={candidateRegenerationReason} onChange={(event) => setCandidateRegenerationReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={candidateRegenerationConfirmed} onChange={(event) => setCandidateRegenerationConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{candidateRegenerationConfirmed && <Check size={14} />}</span><span>I confirm the post-retrieval design and this exact approved Retrieval Return.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setCandidateRegenerationActionId("")}>Cancel</button><button className="button button-primary" type="button" onClick={() => executeCandidateRegeneration.mutate()} disabled={!candidateRegenerationReason.trim() || !candidateRegenerationConfirmed || !regenerationProposalDesignComplete || executeCandidateRegeneration.isPending}><GitBranch size={16} /> Regenerate + Verify</button></div>
          </section>
        </div>
      )}

      {candidateReviewAction && (
        <div className="dialog-overlay">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="candidate-review-title">
            <div className="dialog-heading"><div><span className="section-kicker">Researcher verification gate</span><h2 id="candidate-review-title">Accept Verified Candidate</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setCandidateReviewActionId("")} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><CheckCircle2 size={16} /><span><strong>{candidateReviewAction.candidateVersionId}</strong><small>{candidateReviewAction.findingId} · fresh Verifier Action</small></span></div><label className="field-group"><span>Decision reason</span><textarea rows={3} value={candidateReviewReason} onChange={(event) => setCandidateReviewReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={candidateReviewConfirmed} onChange={(event) => setCandidateReviewConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{candidateReviewConfirmed && <Check size={14} />}</span><span>I confirm acceptance of this exact freshly verified Candidate Version.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setCandidateReviewActionId("")}>Cancel</button><button className="button button-primary" type="button" onClick={() => completeCandidateReview.mutate()} disabled={!candidateReviewReason.trim() || !candidateReviewConfirmed || completeCandidateReview.isPending}><CheckCircle2 size={16} /> Accept Candidate</button></div>
          </section>
        </div>
      )}

      {candidateReplanAction && detail && (
        <div className="dialog-overlay">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="candidate-replan-title">
            <div className="dialog-heading"><div><span className="section-kicker">Bounded Candidate Planner</span><h2 id="candidate-replan-title">Create Replan Return</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setCandidateReplanActionId("")} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><ListChecks size={16} /><span><strong>{candidateReplanAction.candidateVersionId}</strong><small>{candidateReplanAction.findingId} · Run state v{detail.run.stateVersion} · {detail.run.workflowProtocolId}@{detail.run.workflowProtocolVersion}</small></span></div><p>The Replan Return cannot modify the Candidate, approved Brief, Workflow stages, permissions or verification criteria.</p><label className="field-group"><span>Replan reason</span><textarea rows={3} value={candidateReplanReason} onChange={(event) => setCandidateReplanReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={candidateReplanConfirmed} onChange={(event) => setCandidateReplanConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{candidateReplanConfirmed && <Check size={14} />}</span><span>I confirm creation of this exact state-bound Replan Return.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setCandidateReplanActionId("")}>Cancel</button><button className="button button-primary" type="button" onClick={() => executeCandidateReplan.mutate()} disabled={!candidateReplanReason.trim() || !candidateReplanConfirmed || executeCandidateReplan.isPending}><ListChecks size={16} /> Create Replan</button></div>
          </section>
        </div>
      )}

      {candidateReplanDecisionAction?.replanReturn && (
        <div className="dialog-overlay">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="candidate-replan-decision-title">
            <div className="dialog-heading"><div><span className="section-kicker">Researcher plan gate</span><h2 id="candidate-replan-decision-title">{candidateReplanDecision === "approved" ? "Approve Replan" : "Reject Replan"}</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setCandidateReplanDecisionActionId("")} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><GitBranch size={16} /><span><strong>{candidateReplanDecisionAction.replanReturn.planHash.slice(0, 22)}…</strong><small>{candidateReplanDecisionAction.replanReturn.verifierVersion} · {candidateReplanDecisionAction.replanReturn.verificationHash.slice(0, 18)}…</small></span></div><div className="compact-ledger">{(candidateReplanDecisionAction.replanReturn.plan.stages || []).map((stage, index) => <div key={stage.stageId}><span>{String(index + 1).padStart(2, "0")} · {stage.roleId}</span><strong>{statusLabel(stage.stageId)}</strong><small>{stage.objective}</small></div>)}</div><label className="field-group"><span>Decision reason</span><textarea rows={3} value={candidateReplanDecisionReason} onChange={(event) => setCandidateReplanDecisionReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={candidateReplanDecisionConfirmed} onChange={(event) => setCandidateReplanDecisionConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{candidateReplanDecisionConfirmed && <Check size={14} />}</span><span>I confirm this exact-hash Replan decision as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setCandidateReplanDecisionActionId("")}>Cancel</button><button className={candidateReplanDecision === "approved" ? "button button-primary" : "button button-secondary"} type="button" onClick={() => decideCandidateReplan.mutate()} disabled={!candidateReplanDecisionReason.trim() || !candidateReplanDecisionConfirmed || decideCandidateReplan.isPending}>{candidateReplanDecision === "approved" ? <CheckCircle2 size={16} /> : <Ban size={16} />} {candidateReplanDecision === "approved" ? "Approve Replan" : "Reject Replan"}</button></div>
          </section>
        </div>
      )}

      {candidateReplanGenerationAction?.replanReturn?.decision && (
        <div className="dialog-overlay">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="candidate-replan-generation-title">
            <div className="dialog-heading"><div><span className="section-kicker">Deterministic replacement Generator</span><h2 id="candidate-replan-generation-title">Generate Replacement Candidate</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setCandidateReplanGenerationActionId("")} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><GitBranch size={16} /><span><strong>{candidateReplanGenerationAction.candidateVersionId}</strong><small>{candidateReplanGenerationAction.replanReturn.planHash.slice(0, 18)}… · decision {candidateReplanGenerationAction.replanReturn.decision.decisionHash.slice(0, 18)}…</small></span></div><p>The evaluated Generator uses this exact approved Replan and does not modify the Run Plan or Workflow.</p>{replanProposalDesignRequired && <><div className="form-boundary"><ShieldCheck size={16} /><span><strong>New researcher-confirmed Experiment Design</strong><small>The approved Replan does not authorize or supply laboratory parameters.</small></span></div><label className="field-group"><span>Formal Hypothesis</span><select value={proposalHypothesisId} onChange={(event) => setProposalHypothesisId(event.target.value)}>{(scientificInputsQuery.data?.hypotheses || []).map((hypothesis) => <option key={hypothesis.id} value={hypothesis.id}>{hypothesis.title}</option>)}</select></label><label className="field-group"><span>Objective</span><textarea rows={2} value={proposalObjective} onChange={(event) => setProposalObjective(event.target.value)} /></label><div className="run-budget-grid"><label className="field-group"><span>Changed variable</span><input value={proposalVariable} onChange={(event) => setProposalVariable(event.target.value)} /></label><label className="field-group"><span>Baseline value</span><input value={proposalBaselineValue} onChange={(event) => setProposalBaselineValue(event.target.value)} /></label><label className="field-group"><span>Test value</span><input value={proposalTestValue} onChange={(event) => setProposalTestValue(event.target.value)} /></label></div><label className="field-group"><span>Fixed variables</span><textarea rows={3} value={proposalFixedVariables} onChange={(event) => setProposalFixedVariables(event.target.value)} /></label><label className="field-group"><span>Matched controls</span><textarea rows={2} value={proposalControls} onChange={(event) => setProposalControls(event.target.value)} /></label><label className="field-group"><span>Measurement</span><input value={proposalMeasurement} onChange={(event) => setProposalMeasurement(event.target.value)} /></label><label className="field-group"><span>Expected outcome</span><textarea rows={2} value={proposalExpectedOutcome} onChange={(event) => setProposalExpectedOutcome(event.target.value)} /></label><label className="field-group"><span>Falsifying outcome</span><textarea rows={2} value={proposalFalsifyingOutcome} onChange={(event) => setProposalFalsifyingOutcome(event.target.value)} /></label><label className="field-group"><span>Why this experiment</span><textarea rows={3} value={proposalRationale} onChange={(event) => setProposalRationale(event.target.value)} /></label><label className="field-group"><span>Frozen Source references</span><textarea rows={2} value={proposalSourceRefs} onChange={(event) => setProposalSourceRefs(event.target.value)} /></label><label className="field-group"><span>Safety boundaries</span><textarea rows={2} value={proposalSafety} onChange={(event) => setProposalSafety(event.target.value)} /></label><label className="field-group"><span>Stop conditions</span><textarea rows={2} value={proposalStops} onChange={(event) => setProposalStops(event.target.value)} /></label></>}<label className="field-group"><span>Generation reason</span><textarea rows={3} value={candidateReplanGenerationReason} onChange={(event) => setCandidateReplanGenerationReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={candidateReplanGenerationConfirmed} onChange={(event) => setCandidateReplanGenerationConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{candidateReplanGenerationConfirmed && <Check size={14} />}</span><span>I confirm the new design and generation from this exact approved Replan Return.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setCandidateReplanGenerationActionId("")}>Cancel</button><button className="button button-primary" type="button" onClick={() => executeCandidateReplanGeneration.mutate()} disabled={!candidateReplanGenerationReason.trim() || !candidateReplanGenerationConfirmed || !replanProposalDesignComplete || executeCandidateReplanGeneration.isPending}><GitBranch size={16} /> Generate + Verify</button></div>
          </section>
        </div>
      )}

      {candidateCriticalGenerationAction && (
        <div className="dialog-overlay">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="candidate-critical-generation-title">
            <div className="dialog-heading"><div><span className="section-kicker">Critical replacement Generator</span><h2 id="candidate-critical-generation-title">Replace Flawed Candidate</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setCandidateCriticalGenerationActionId("")} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><TriangleAlert size={16} /><span><strong>{candidateCriticalGenerationAction.candidateVersionId}</strong><small>{candidateCriticalGenerationAction.findingId} · full replacement required</small></span></div><p>The evaluated Generator discards the old Candidate content and rebuilds only from approved state. It does not call a model or Tool.</p>{criticalProposalDesignRequired && <><div className="form-boundary"><ShieldCheck size={16} /><span><strong>Researcher-confirmed Experiment Design</strong><small>Every experiment field below is a new explicit input; none is copied from the flawed Proposal.</small></span></div><label className="field-group"><span>Formal Hypothesis</span><select value={proposalHypothesisId} onChange={(event) => setProposalHypothesisId(event.target.value)}>{(scientificInputsQuery.data?.hypotheses || []).map((hypothesis) => <option key={hypothesis.id} value={hypothesis.id}>{hypothesis.title}</option>)}</select></label><label className="field-group"><span>Objective</span><textarea rows={2} value={proposalObjective} onChange={(event) => setProposalObjective(event.target.value)} /></label><div className="run-budget-grid"><label className="field-group"><span>Changed variable</span><input value={proposalVariable} onChange={(event) => setProposalVariable(event.target.value)} /></label><label className="field-group"><span>Baseline value</span><input value={proposalBaselineValue} onChange={(event) => setProposalBaselineValue(event.target.value)} /></label><label className="field-group"><span>Test value</span><input value={proposalTestValue} onChange={(event) => setProposalTestValue(event.target.value)} /></label></div><label className="field-group"><span>Fixed variables</span><textarea rows={3} value={proposalFixedVariables} onChange={(event) => setProposalFixedVariables(event.target.value)} placeholder={"substrate=...\ntemperatureC=..."} /></label><label className="field-group"><span>Matched controls</span><textarea rows={2} value={proposalControls} onChange={(event) => setProposalControls(event.target.value)} /></label><label className="field-group"><span>Measurement</span><input value={proposalMeasurement} onChange={(event) => setProposalMeasurement(event.target.value)} /></label><label className="field-group"><span>Expected outcome</span><textarea rows={2} value={proposalExpectedOutcome} onChange={(event) => setProposalExpectedOutcome(event.target.value)} /></label><label className="field-group"><span>Falsifying outcome</span><textarea rows={2} value={proposalFalsifyingOutcome} onChange={(event) => setProposalFalsifyingOutcome(event.target.value)} /></label><label className="field-group"><span>Why this experiment</span><textarea rows={3} value={proposalRationale} onChange={(event) => setProposalRationale(event.target.value)} /></label><label className="field-group"><span>Frozen Source references</span><textarea rows={2} value={proposalSourceRefs} onChange={(event) => setProposalSourceRefs(event.target.value)} /></label><label className="field-group"><span>Safety boundaries</span><textarea rows={2} value={proposalSafety} onChange={(event) => setProposalSafety(event.target.value)} /></label><label className="field-group"><span>Stop conditions</span><textarea rows={2} value={proposalStops} onChange={(event) => setProposalStops(event.target.value)} /></label></>}<label className="field-group"><span>Replacement reason</span><textarea rows={3} value={candidateCriticalGenerationReason} onChange={(event) => setCandidateCriticalGenerationReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={candidateCriticalGenerationConfirmed} onChange={(event) => setCandidateCriticalGenerationConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{candidateCriticalGenerationConfirmed && <Check size={14} />}</span><span>I confirm the replacement inputs and this exact critically flawed Candidate Version.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setCandidateCriticalGenerationActionId("")}>Cancel</button><button className="button button-primary" type="button" onClick={() => executeCandidateCriticalGeneration.mutate()} disabled={!candidateCriticalGenerationReason.trim() || !candidateCriticalGenerationConfirmed || !criticalProposalDesignComplete || executeCandidateCriticalGeneration.isPending}><GitBranch size={16} /> Replace + Verify</button></div>
          </section>
        </div>
      )}

      {scopeRevocationOpen && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="security-scope-revocation-title">
            <div className="dialog-heading"><div><span className="section-kicker">Emergency authority control</span><h2 id="security-scope-revocation-title">Revoke Security Scope</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setScopeRevocationOpen(false)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><p>This blocks new authority, revokes matching Tokens, freezes affected Sandboxes, releases loaded Tool/Skill context and preserves a recovery checkpoint where Context exists.</p><label className="field-group"><span>Scope</span><select value={scopeRevocationType} onChange={(event) => { const value = event.target.value as typeof scopeRevocationType; setScopeRevocationType(value); if (value === "run") setScopeRevocationId(selectedRunId); else if (value === "project") setScopeRevocationId(project.id); else setScopeRevocationId(""); }}><option value="agent">Agent</option><option value="run">Run</option><option value="project">Project</option><option value="tool">Tool</option><option value="server">Tool Server</option><option value="credential">Credential Reference</option><option value="provider">Model Provider</option></select></label><label className="field-group"><span>{scopeRevocationType === "credential" ? "Opaque Vault reference" : "Scope identifier"}</span><input value={scopeRevocationId} onChange={(event) => setScopeRevocationId(event.target.value)} placeholder={scopeRevocationType === "credential" ? "vault://namespace/account" : "Exact immutable identifier"} /></label><label className="field-group"><span>Reason</span><textarea rows={4} value={scopeRevocationReason} onChange={(event) => setScopeRevocationReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={scopeRevocationConfirmed} onChange={(event) => setScopeRevocationConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{scopeRevocationConfirmed && <Check size={14} />}</span><span>I confirm this exact authority revocation as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setScopeRevocationOpen(false)}>Keep Authority</button><button className="button button-danger" type="button" disabled={!scopeRevocationConfirmed || !scopeRevocationId.trim() || !scopeRevocationReason.trim() || revokeSecurityScope.isPending} onClick={() => revokeSecurityScope.mutate()}><Ban size={16} /> Revoke Scope</button></div>
          </section>
        </div>
      )}

      {cancelOpen && detail && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="cancel-run-title">
            <div className="dialog-heading"><div><span className="section-kicker">Run lifecycle</span><h2 id="cancel-run-title">Cancel Run</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setCancelOpen(false)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><strong>{detail.run.researchBriefTitle}</strong><p>Cancellation preserves every Step, Artifact, Approval, Session Event and transition.</p><label className="field-group"><span>Reason</span><textarea rows={4} value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={cancelConfirmed} onChange={(event) => setCancelConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{cancelConfirmed && <Check size={14} />}</span><span>I confirm cancellation as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setCancelOpen(false)}>Keep Run</button><button className="button button-danger" type="button" disabled={!cancelConfirmed || !cancelReason.trim() || cancelRun.isPending} onClick={() => cancelRun.mutate()}><Ban size={16} /> Cancel Run</button></div>
          </section>
        </div>
      )}

      {killOpen && detail && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="kill-run-title">
            <div className="dialog-heading"><div><span className="section-kicker">Emergency resource control</span><h2 id="kill-run-title">Activate Kill Switch</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setKillOpen(false)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><strong>{detail.run.researchBriefTitle}</strong><p>This immediately revokes active Capability Tokens and freezes provisioned Sandboxes for this Run. Session and security history remain preserved.</p><label className="field-group"><span>Reason</span><textarea rows={4} value={killReason} onChange={(event) => setKillReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={killConfirmed} onChange={(event) => setKillConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{killConfirmed && <Check size={14} />}</span><span>I confirm emergency resource revocation as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setKillOpen(false)}>Keep Resources</button><button className="button button-danger" type="button" disabled={!killConfirmed || !killReason.trim() || killRun.isPending} onClick={() => killRun.mutate()}><ShieldCheck size={16} /> Activate Kill Switch</button></div>
          </section>
        </div>
      )}

      {recoveryJobCancelId && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="cancel-recovery-job-title">
            <div className="dialog-heading"><div><span className="section-kicker">Durable runtime</span><h2 id="cancel-recovery-job-title">Cancel Recovery Job</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setRecoveryJobCancelId("")} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><p>Cancellation stops future dispatch while preserving the accepted Recovery, Job and event history.</p><label className="field-group"><span>Reason</span><textarea rows={3} value={recoveryJobCancelReason} onChange={(event) => setRecoveryJobCancelReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={recoveryJobCancelConfirmed} onChange={(event) => setRecoveryJobCancelConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{recoveryJobCancelConfirmed && <Check size={14} />}</span><span>I confirm cancellation as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setRecoveryJobCancelId("")}>Keep Job</button><button className="button button-danger" type="button" disabled={!recoveryJobCancelConfirmed || !recoveryJobCancelReason.trim() || cancelRecoveryJob.isPending} onClick={() => cancelRecoveryJob.mutate()}><Ban size={16} /> Cancel Job</button></div>
          </section>
        </div>
      )}

      {recoveryJobRequeueId && requeueCheckpoint && detail && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="requeue-recovery-job-title">
            <div className="dialog-heading"><div><span className="section-kicker">Dead-letter resolution</span><h2 id="requeue-recovery-job-title">Requeue From Checkpoint</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setRecoveryJobRequeueId("")} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><p>This creates one new Job and fresh lease from the immutable recovery boundary. It does not reuse the failed Worker, Token or lease.</p><div className="form-boundary"><Clock3 size={16} /><span><strong>Run state v{requeueCheckpoint.runStateVersion} · {requeueCheckpoint.workflowProtocolId}@{requeueCheckpoint.workflowProtocolVersion}</strong><small>{requeueCheckpoint.nextGoal}</small><small>{requeueCheckpoint.outputArtifactIds.length} Artifacts · {requeueCheckpoint.sourceSpanIds.length} Source Spans · {requeueCheckpoint.toolInvocationIds.length} Tool calls</small></span></div><label className="field-group"><span>Resolution reason</span><textarea rows={3} value={recoveryJobRequeueReason} onChange={(event) => setRecoveryJobRequeueReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={recoveryJobRequeueConfirmed} onChange={(event) => setRecoveryJobRequeueConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{recoveryJobRequeueConfirmed && <Check size={14} />}</span><span>I confirm this one-time requeue from the exact Checkpoint.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setRecoveryJobRequeueId("")}>Keep In DLQ</button><button className="button button-primary" type="button" disabled={!recoveryJobRequeueConfirmed || !recoveryJobRequeueReason.trim() || requeueRecoveryJob.isPending || detail.run.stateVersion !== requeueCheckpoint.runStateVersion} onClick={() => requeueRecoveryJob.mutate()}><RotateCcw size={16} /> Requeue Once</button></div>
          </section>
        </div>
      )}

      {requirementReviewId && detail && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="requirement-title">
            <div className="dialog-heading"><div><span className="section-kicker">Completion Requirement</span><h2 id="requirement-title">Review Requirement</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setRequirementReviewId("")} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><strong>{detail.requirements.find((requirement) => requirement.id === requirementReviewId)?.statement}</strong><label className="field-group"><span>Decision</span><select value={requirementReviewStatus} onChange={(event) => setRequirementReviewStatus(event.target.value as typeof requirementReviewStatus)}><option value="verified">Verified</option><option value="limited">Limited</option><option value="failed">Failed</option></select></label><label className="field-group"><span>Approved Artifact evidence</span><div className="compact-ledger">{detail.artifacts.filter((artifact) => artifact.status === "approved").map((artifact) => <label key={artifact.id} className="researcher-confirmation"><input type="checkbox" checked={requirementEvidenceIds.includes(artifact.id)} onChange={(event) => setRequirementEvidenceIds(event.target.checked ? [...requirementEvidenceIds, artifact.id] : requirementEvidenceIds.filter((id) => id !== artifact.id))} /><span className="check-box" aria-hidden="true">{requirementEvidenceIds.includes(artifact.id) && <Check size={14} />}</span><span><strong>{statusLabel(artifact.artifactType)}</strong><small>{artifact.id}</small></span></label>)}</div></label><label className="field-group"><span>Approved Candidate Version evidence</span><div className="compact-ledger">{detail.scientificCandidateApprovals.filter((approval) => approval.status === "approved").map((approval) => <label key={approval.candidateVersionId} className="researcher-confirmation"><input type="checkbox" checked={requirementCandidateEvidenceIds.includes(approval.candidateVersionId)} onChange={(event) => setRequirementCandidateEvidenceIds(event.target.checked ? [...requirementCandidateEvidenceIds, approval.candidateVersionId] : requirementCandidateEvidenceIds.filter((id) => id !== approval.candidateVersionId))} /><span className="check-box" aria-hidden="true">{requirementCandidateEvidenceIds.includes(approval.candidateVersionId) && <Check size={14} />}</span><span><strong>{statusLabel(approval.approvalType)}</strong><small>{approval.candidateVersionId}</small></span></label>)}</div></label><label className="field-group"><span>Scientific reason</span><textarea rows={3} value={requirementReviewReason} onChange={(event) => setRequirementReviewReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={requirementReviewConfirmed} onChange={(event) => setRequirementReviewConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{requirementReviewConfirmed && <Check size={14} />}</span><span>I confirm this Requirement decision and evidence as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setRequirementReviewId("")}>Cancel</button><button className="button button-primary" type="button" onClick={() => decideRequirement.mutate()} disabled={decideRequirement.isPending || !requirementReviewConfirmed || !requirementReviewReason.trim() || (requirementReviewStatus === "verified" && !requirementEvidenceIds.length && !requirementCandidateEvidenceIds.length)}><CheckCircle2 size={16} /> Record Requirement</button></div>
          </section>
        </div>
      )}

      {batchRequirementOpen && detail && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="batch-requirement-title">
            <div className="dialog-heading"><div><span className="section-kicker">Completion Requirements</span><h2 id="batch-requirement-title">{t("Review all remaining", "批量核对剩余要求")}</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setBatchRequirementOpen(false)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><ClipboardCheck size={16} /><span><strong>{t(`${reviewableRequirements.length} Requirements will be recorded together`, `将一次记录 ${reviewableRequirements.length} 项要求`)}</strong><small>{t("Each Requirement keeps its own approved Artifact and Candidate evidence links.", "每项要求仍会保留各自对应的已批准产出和候选版本证据。")}</small></span></div><div className="compact-ledger">{reviewableRequirements.map((requirement) => { const evidence = requirementEvidence(detail, requirement); return <div key={requirement.id}><span>{statusLabel(requirement.requirementType)}</span><strong>{requirement.statement}</strong><small>{evidence.evidenceArtifactIds.length} Artifact · {evidence.evidenceCandidateVersionIds.length} Candidate</small></div>; })}</div><label className="field-group"><span>Decision</span><select value={batchRequirementStatus} onChange={(event) => setBatchRequirementStatus(event.target.value as typeof batchRequirementStatus)}><option value="verified">Verified</option><option value="limited">Limited</option></select></label><label className="field-group"><span>Scientific reason</span><textarea rows={3} value={batchRequirementReason} onChange={(event) => setBatchRequirementReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={batchRequirementConfirmed} onChange={(event) => setBatchRequirementConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{batchRequirementConfirmed && <Check size={14} />}</span><span>{t("I confirm this grouped Requirement decision and the displayed evidence links as the researcher.", "我以研究人员身份确认这次批量要求决定及其显示的证据链接。")}</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setBatchRequirementOpen(false)}>{t("Cancel", "取消")}</button><button className="button button-primary" type="button" onClick={() => decideAllRequirements.mutate()} disabled={decideAllRequirements.isPending || !batchRequirementConfirmed || !batchRequirementReason.trim()}><CheckCircle2 size={16} /> {decideAllRequirements.isPending ? t("Recording…", "正在记录…") : t("Record all remaining", "记录全部剩余项")}</button></div>
          </section>
        </div>
      )}

      {completionOpen && detail && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="completion-title">
            <div className="dialog-heading"><div><span className="section-kicker">Verified Completion</span><h2 id="completion-title">Finalize Run</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setCompletionOpen(false)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><ShieldCheck size={16} /><span><strong>{detail.workflowStages.filter((stage) => stage.status === "completed").length}/{detail.workflowStages.length} Stages completed</strong><small>{detail.requirements.filter((requirement) => requirement.status === "verified").length} verified · {detail.requirements.filter((requirement) => requirement.status === "limited").length} limited Requirements</small></span></div>{detail.requirements.some((requirement) => requirement.status === "limited") && <label className="researcher-confirmation"><input type="checkbox" checked={completionAcceptLimited} onChange={(event) => setCompletionAcceptLimited(event.target.checked)} /><span className="check-box" aria-hidden="true">{completionAcceptLimited && <Check size={14} />}</span><span>I accept the explicitly recorded limited Requirements for this Run.</span></label>}<label className="field-group"><span>Completion reason</span><textarea rows={3} value={completionReason} onChange={(event) => setCompletionReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={completionConfirmed} onChange={(event) => setCompletionConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{completionConfirmed && <Check size={14} />}</span><span>I confirm terminal Completion and immutable Episode packaging.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setCompletionOpen(false)}>Keep Run Open</button><button className="button button-primary" type="button" onClick={() => finalizeCompletion.mutate()} disabled={finalizeCompletion.isPending || !completionConfirmed || !completionReason.trim() || (detail.requirements.some((requirement) => requirement.status === "limited") && !completionAcceptLimited)}><CheckCircle2 size={16} /> Complete Run</button></div>
          </section>
        </div>
      )}

      {nextRunOpen && detail && scientificInputsQuery.data && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="next-run-title">
            <div className="dialog-heading"><div><span className="section-kicker">Scientific Handoff</span><h2 id="next-run-title">Start Next Run</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setNextRunOpen(false)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><GitBranch size={16} /><span><strong>Completed source Run remains immutable</strong><small>The new Run keeps exact Analysis, Result, Brief and Workflow lineage. No experiment is executed.</small></span></div><label className="field-group"><span>Approved Result Analysis</span><select value={nextRunAnalysisId} onChange={(event) => { const id = event.target.value; setNextRunAnalysisId(id); setNextRunInstruction(scientificInputsQuery.data?.approvedAnalyses.find((analysis) => analysis.candidateId === id)?.nextAction || ""); }}>{scientificInputsQuery.data.approvedAnalyses.filter((analysis) => !analysis.targetRunId).map((analysis) => <option key={analysis.candidateId} value={analysis.candidateId}>{statusLabel(analysis.classification)} · {statusLabel(analysis.hypothesisImpact)}</option>)}</select></label><label className="field-group"><span>Next Run instruction</span><textarea rows={4} value={nextRunInstruction} onChange={(event) => setNextRunInstruction(event.target.value)} required /></label><label className="field-group"><span>Handoff reason</span><textarea rows={3} value={nextRunReason} onChange={(event) => setNextRunReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={nextRunConfirmed} onChange={(event) => setNextRunConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{nextRunConfirmed && <Check size={14} />}</span><span>I confirm this new Run and its predecessor lineage as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setNextRunOpen(false)}>Keep Completed Run</button><button className="button button-primary" type="button" onClick={() => createNextRun.mutate()} disabled={createNextRun.isPending || !nextRunConfirmed || !nextRunAnalysisId || !nextRunInstruction.trim() || !nextRunReason.trim()}><Plus size={16} /> Create Next Run</button></div>
          </section>
        </div>
      )}

      {experimentDesignOpen && detail && scientificInputsQuery.data && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="experiment-design-title">
            <div className="dialog-heading"><div><span className="section-kicker">{t("Workflow Stage 5 · Model Candidate", "工作流阶段 5 · 模型候选稿")}</span><h2 id="experiment-design-title">{t("Generate Experiment Design", "生成实验方案")}</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setExperimentDesignOpen(false)} title={t("Close dialog", "关闭弹窗")} aria-label={t("Close dialog", "关闭弹窗")}><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><FlaskConical size={16} /><span><strong>{experimentDesignRuntimeQuery.data?.profile?.modelRef || t("No evaluated Provider", "没有已评估的模型提供方")}</strong><small>{experimentDesignRuntimeQuery.data?.generatorVersion} · {t("exact passing Set and deployment required", "必须绑定精确通过的评估集合与部署")}</small></span></div><label className="field-group"><span>{t("Active Hypothesis", "当前假设")}</span><select value={experimentDesignHypothesisId} onChange={(event) => setExperimentDesignHypothesisId(event.target.value)}>{scientificInputsQuery.data.hypotheses.map((hypothesis) => <option key={hypothesis.id} value={hypothesis.id}>{hypothesis.title} · {hypothesis.confidence == null ? t("Not assessed","未评估") : `${Math.round(hypothesis.confidence * 100)}%`}</option>)}</select></label><div className="compact-ledger"><div><span>{t("Approved source context", "已批准来源上下文")}</span><strong>{t(`${new Set(detail.artifacts.filter((artifact) => artifact.status === "approved").flatMap((artifact) => artifact.sourceSpanIds || [])).size} Source Span(s)`, `${new Set(detail.artifacts.filter((artifact) => artifact.status === "approved").flatMap((artifact) => artifact.sourceSpanIds || [])).size} 个来源片段`)}</strong><small>{t("Every generated Proposal must retain the exact approved Source set.", "生成的方案必须保留这组精确的已批准来源。")}</small></div><div><span>{t("Authority", "执行权限")}</span><strong>{t("Researcher only", "仅研究人员")}</strong><small>{t("The model cannot execute an experiment, infer missing structures or write a formal record.", "模型不能执行实验、推断缺失结构或写入正式记录。")}</small></div></div><label className="field-group"><span>{t("Generation reason", "生成原因")}</span><textarea rows={3} value={experimentDesignReason} onChange={(event) => setExperimentDesignReason(event.target.value)} /></label><label className="researcher-confirmation"><input type="checkbox" checked={experimentDesignConfirmed} onChange={(event) => setExperimentDesignConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{experimentDesignConfirmed && <Check size={14} />}</span><span>{t("I approve sending this bounded Hypothesis and approved Source context to the deployed Model Provider for draft-only Experiment Design.", "我同意将这条受限假设和已批准来源上下文发送给已部署模型，仅用于生成实验方案草稿。")}</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setExperimentDesignOpen(false)}>{t("Cancel", "取消")}</button><button className="button button-primary" type="button" disabled={!experimentDesignConfirmed || !experimentDesignHypothesisId || !experimentDesignReason.trim() || generateExperimentDesign.isPending} onClick={() => generateExperimentDesign.mutate()}><FlaskConical size={16} /> {t("Generate Candidate", "生成候选方案")}</button></div>
          </section>
        </div>
      )}

      {proposalOpen && detail && scientificInputsQuery.data && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="proposal-title">
            <div className="dialog-heading"><div><span className="section-kicker">Workflow Stage 5</span><h2 id="proposal-title">Experiment Proposal</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setProposalOpen(false)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><ShieldCheck size={16} /><span><strong>Researcher-only execution</strong><small>This creates a verified Candidate for review. It cannot operate laboratory equipment or record an experimental result.</small></span></div><label className="field-group"><span>Formal Hypothesis</span><select value={proposalHypothesisId} onChange={(event) => setProposalHypothesisId(event.target.value)}>{scientificInputsQuery.data.hypotheses.map((hypothesis) => <option key={hypothesis.id} value={hypothesis.id}>{hypothesis.title} · {Math.round(Number(hypothesis.confidence || 0) * 100)}%</option>)}</select></label><label className="field-group"><span>Objective</span><textarea rows={2} value={proposalObjective} onChange={(event) => setProposalObjective(event.target.value)} required /></label><div className="run-budget-grid"><label className="field-group"><span>Changed variable</span><input value={proposalVariable} onChange={(event) => setProposalVariable(event.target.value)} required /></label><label className="field-group"><span>Baseline value</span><input value={proposalBaselineValue} onChange={(event) => setProposalBaselineValue(event.target.value)} required /></label><label className="field-group"><span>Test value</span><input value={proposalTestValue} onChange={(event) => setProposalTestValue(event.target.value)} required /></label></div><label className="field-group"><span>Fixed variables</span><textarea rows={3} value={proposalFixedVariables} onChange={(event) => setProposalFixedVariables(event.target.value)} placeholder={"substrate=...\ntemperature=..."} required /></label><label className="field-group"><span>Controls</span><textarea rows={2} value={proposalControls} onChange={(event) => setProposalControls(event.target.value)} /></label><label className="field-group"><span>Measurement</span><input value={proposalMeasurement} onChange={(event) => setProposalMeasurement(event.target.value)} required /></label><label className="field-group"><span>Expected outcome</span><textarea rows={2} value={proposalExpectedOutcome} onChange={(event) => setProposalExpectedOutcome(event.target.value)} required /></label><label className="field-group"><span>Falsifying outcome</span><textarea rows={2} value={proposalFalsifyingOutcome} onChange={(event) => setProposalFalsifyingOutcome(event.target.value)} required /></label><label className="field-group"><span>Why this experiment</span><textarea rows={3} value={proposalRationale} onChange={(event) => setProposalRationale(event.target.value)} required /></label><label className="field-group"><span>Source references</span><textarea rows={2} value={proposalSourceRefs} onChange={(event) => setProposalSourceRefs(event.target.value)} required /></label><label className="field-group"><span>Safety boundaries</span><textarea rows={2} value={proposalSafety} onChange={(event) => setProposalSafety(event.target.value)} required /></label><label className="field-group"><span>Stop conditions</span><textarea rows={2} value={proposalStops} onChange={(event) => setProposalStops(event.target.value)} required /></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setProposalOpen(false)}>Cancel</button><button className="button button-primary" type="button" onClick={() => createExperimentProposal.mutate()} disabled={createExperimentProposal.isPending || !proposalHypothesisId || !proposalObjective.trim() || !proposalVariable.trim() || !proposalBaselineValue.trim() || !proposalTestValue.trim() || !proposalFixedVariables.trim() || !proposalMeasurement.trim() || !proposalExpectedOutcome.trim() || !proposalFalsifyingOutcome.trim() || !proposalRationale.trim() || !proposalSourceRefs.trim() || !proposalSafety.trim() || !proposalStops.trim()}><FileCheck2 size={16} /> Create Proposal Candidate</button></div>
          </section>
        </div>
      )}

      {resultEntryOpen && detail && scientificInputsQuery.data && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="result-entry-title">
            <div className="dialog-heading"><div><span className="section-kicker">{t("Observed Experiment", "实验观察")}</span><h2 id="result-entry-title">{t("Record Experiment Result", "录入实验结果")}</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setResultEntryOpen(false)} title={t("Close dialog", "关闭弹窗")} aria-label={t("Close dialog", "关闭弹窗")}><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><ShieldCheck size={16} /><span><strong>{t("Researcher observation only", "仅记录研究人员观察")}</strong><small>{t("This action creates one atomic Evidence, Reaction and Experiment Result receipt. It does not infer or execute an experiment.", "此操作会一次性生成证据、反应和实验结果回执；不会推断或执行实验。")}</small></span></div><label className="field-group"><span>{t("Approved Proposal", "已批准方案")}</span><select value={resultProposalId} onChange={(event) => setResultProposalId(event.target.value)}>{scientificInputsQuery.data.approvedProposals.map((proposal) => <option key={proposal.candidateId} value={proposal.candidateId}>{String(proposal.objective)} · {proposal.experimentStatus ? term(proposal.experimentStatus) : t("Not yet recorded", "尚未录入结果")}</option>)}</select></label><label className="field-group"><span>{t("Hypothesis outcome", "对假设的影响")}</span><select value={resultHypothesisOutcome} onChange={(event) => setResultHypothesisOutcome(event.target.value as typeof resultHypothesisOutcome)}><option value="supported">{t("Supported", "支持")}</option><option value="contradicted">{t("Contradicted", "反驳")}</option><option value="inconclusive">{t("Inconclusive", "尚无定论")}</option></select></label><label className="field-group"><span>{t("Observed result summary", "观察结果摘要")}</span><textarea rows={3} value={resultSummary} onChange={(event) => setResultSummary(event.target.value)} required /></label><label className="field-group"><span>{t("Evidence confidence", "证据置信度")}</span><input type="number" min="0" max="1" step="0.01" value={resultConfidence} onChange={(event) => setResultConfidence(Number(event.target.value))} /></label><div className="run-budget-grid"><label className="field-group"><span>{t("Reaction title", "反应标题")}</span><input value={resultReactionTitle} onChange={(event) => setResultReactionTitle(event.target.value)} required /></label><label className="field-group"><span>{t("Reaction outcome", "反应结果")}</span><select value={resultReactionOutcome} onChange={(event) => setResultReactionOutcome(event.target.value as typeof resultReactionOutcome)}><option value="success">{t("Success", "成功")}</option><option value="failure">{t("Failure", "失败")}</option><option value="inconclusive">{t("Inconclusive", "尚无定论")}</option><option value="unknown">{t("Unknown", "未知")}</option></select></label></div><div className="run-budget-grid"><label className="field-group"><span>{t("Yield %", "产率 %")}</span><input type="number" min="0" max="100" value={resultYield} onChange={(event) => setResultYield(event.target.value)} /></label><label className="field-group"><span>{t("Selectivity %", "选择性 %")}</span><input type="number" min="0" max="100" value={resultSelectivity} onChange={(event) => setResultSelectivity(event.target.value)} /></label><label className="field-group"><span>{t("Temperature C", "温度 °C")}</span><input type="number" value={resultTemperature} onChange={(event) => setResultTemperature(event.target.value)} /></label><label className="field-group"><span>{t("Duration hours", "时长（小时）")}</span><input type="number" min="0" value={resultDuration} onChange={(event) => setResultDuration(event.target.value)} /></label></div><label className="field-group"><span>{t("Reaction components", "反应组分")}</span><textarea rows={4} value={resultComponents} onChange={(event) => setResultComponents(event.target.value)} placeholder={"reactant|4-bromoanisole|COc1ccc(Br)cc1|1\nproduct|4-methoxybiphenyl|COc1ccc(-c2ccccc2)cc1|"} required /></label><div className="run-budget-grid"><label className="field-group"><span>{t("Observed at", "观察时间")}</span><input type="datetime-local" value={resultObservedAt} onChange={(event) => setResultObservedAt(event.target.value)} required /></label><label className="field-group"><span>{t("Available to system", "录入系统时间")}</span><input type="datetime-local" value={resultAvailableAt} onChange={(event) => setResultAvailableAt(event.target.value)} required /></label></div><label className="researcher-confirmation"><input type="checkbox" checked={resultConfirmed} onChange={(event) => setResultConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{resultConfirmed && <Check size={14} />}</span><span>{t("I confirm this observed result and structured reaction as the researcher.", "我以研究人员身份确认该观察结果和结构化反应记录。")}</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setResultEntryOpen(false)}>{t("Cancel", "取消")}</button><button className="button button-primary" type="button" onClick={() => submitExperimentResult.mutate()} disabled={submitExperimentResult.isPending || !resultConfirmed || !resultProposalId || !resultSummary.trim() || !resultReactionTitle.trim() || !resultComponents.trim() || !resultObservedAt || !resultAvailableAt}><FileCheck2 size={16} /> {t("Record Atomic Result", "录入完整结果")}</button></div>
          </section>
        </div>
      )}

      {analysisOpen && detail && scientificInputsQuery.data && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="analysis-title">
            <div className="dialog-heading"><div><span className="section-kicker">Workflow Stage 6</span><h2 id="analysis-title">Result Analysis</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setAnalysisOpen(false)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><label className="field-group"><span>Approved Proposal</span><select value={analysisProposalId} onChange={(event) => setAnalysisProposalId(event.target.value)}>{scientificInputsQuery.data.approvedProposals.map((proposal) => <option key={proposal.candidateId} value={proposal.candidateId}>{String(proposal.objective)} · {String(proposal.variable)}</option>)}</select></label><label className="field-group"><span>Researcher-confirmed Experiment Result</span><select value={analysisResultId} onChange={(event) => setAnalysisResultId(event.target.value)}>{scientificInputsQuery.data.experimentResults.map((result) => <option key={result.id} value={result.id}>{result.summary} · {statusLabel(result.reactionOutcome)}</option>)}</select></label><div className="run-budget-grid"><label className="field-group"><span>Observed value</span><input type="number" value={analysisObservedValue} onChange={(event) => setAnalysisObservedValue(event.target.value)} /></label><label className="field-group"><span>Expected value</span><input type="number" value={analysisExpectedValue} onChange={(event) => setAnalysisExpectedValue(event.target.value)} /></label><label className="field-group"><span>Tolerance</span><input type="number" min="0" value={analysisTolerance} onChange={(event) => setAnalysisTolerance(event.target.value)} /></label></div><label className="field-group"><span>Limitations</span><textarea rows={3} value={analysisLimitations} onChange={(event) => setAnalysisLimitations(event.target.value)} /></label><div className="form-boundary"><ClipboardCheck size={16} /><span><strong>Draft interpretation</strong><small>The Analysis remains a Candidate until independent verification and researcher approval.</small></span></div></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setAnalysisOpen(false)}>Cancel</button><button className="button button-primary" type="button" onClick={() => createResultAnalysis.mutate()} disabled={createResultAnalysis.isPending || !analysisProposalId || !analysisResultId}><ListChecks size={16} /> Create Analysis Candidate</button></div>
          </section>
        </div>
      )}

      {researchStateOpen && detail && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="research-state-title">
            <div className="dialog-heading"><div><span className="section-kicker">Ledger-derived state continuity</span><h2 id="research-state-title">Create Research State Snapshot</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setResearchStateOpen(false)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><ShieldCheck size={16} /><span><strong>Checkpoint {researchStateCheckpointId}</strong><small>Brief, Workflow, Requirements, approvals, artifacts, candidates, failures, Memory and provenance are rebuilt from authoritative ledgers.</small></span></div><p>No raw Tool payload, hidden reasoning or copied scientific fact becomes authoritative through this Snapshot.</p><label className="field-group"><span>Snapshot reason</span><textarea rows={3} value={researchStateReason} onChange={(event) => setResearchStateReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={researchStateConfirmed} onChange={(event) => setResearchStateConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{researchStateConfirmed && <Check size={14} />}</span><span>I confirm this exact Checkpoint-bound Research State Snapshot as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setResearchStateOpen(false)}>Cancel</button><button className="button button-primary" type="button" onClick={() => createResearchStateSnapshot.mutate()} disabled={createResearchStateSnapshot.isPending || !researchStateConfirmed || !researchStateCheckpointId || !researchStateReason.trim()}><CheckCircle2 size={16} /> Create Snapshot</button></div>
          </section>
        </div>
      )}

      {conversationCompactionOpen && conversationCompactionSnapshot && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="conversation-compaction-title">
            <div className="dialog-heading"><div><span className="section-kicker">Provider continuation receipt</span><h2 id="conversation-compaction-title">Record Conversation Compaction</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setConversationCompactionOpen(false)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><ListChecks size={16} /><span><strong>{conversationCompactionSnapshot.snapshotHash.slice(0, 18)}…</strong><small>Continuation only · platform summary non-authoritative · summary content not stored</small></span></div><label className="field-group"><span>Provider Profile</span><select value={conversationCompactionProviderId} onChange={(event) => setConversationCompactionProviderId(event.target.value)}><option value="">Select current Responses Provider</option>{(providerRegistryQuery.data?.profiles || []).filter((profile) => profile.currentDeployment && profile.protocol === "openai-compatible-responses" && profile.capabilities.includes("structured-generation")).map((profile) => <option key={`${profile.profileId}-${profile.version}`} value={profile.profileId}>{profile.profileId} · {profile.modelRef}</option>)}</select></label><label className="field-group"><span>Provider session reference</span><input value={conversationCompactionSessionRef} onChange={(event) => setConversationCompactionSessionRef(event.target.value)} required /></label><label className="field-group"><span>Provider compaction reference</span><input value={conversationCompactionRef} onChange={(event) => setConversationCompactionRef(event.target.value)} required /></label><label className="field-group"><span>Summary SHA-256</span><input value={conversationCompactionSummaryHash} onChange={(event) => setConversationCompactionSummaryHash(event.target.value)} placeholder="sha256:..." required /></label><div className="run-budget-grid"><label className="field-group"><span>Tokens before</span><input type="number" min="1" value={conversationCompactionTokensBefore} onChange={(event) => setConversationCompactionTokensBefore(Number(event.target.value))} /></label><label className="field-group"><span>Tokens after</span><input type="number" min="0" value={conversationCompactionTokensAfter} onChange={(event) => setConversationCompactionTokensAfter(Number(event.target.value))} /></label></div><label className="field-group"><span>Receipt reason</span><textarea rows={3} value={conversationCompactionReason} onChange={(event) => setConversationCompactionReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={conversationCompactionConfirmed} onChange={(event) => setConversationCompactionConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{conversationCompactionConfirmed && <Check size={14} />}</span><span>I confirm these provider references and hash. This receipt cannot replace Durable Session, Research State, approvals or scientific records.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setConversationCompactionOpen(false)}>Cancel</button><button className="button button-primary" type="button" onClick={() => createConversationCompaction.mutate()} disabled={createConversationCompaction.isPending || !conversationCompactionConfirmed || !conversationCompactionProviderId || !conversationCompactionSessionRef.trim() || !conversationCompactionRef.trim() || !/^sha256:[a-f0-9]{64}$/.test(conversationCompactionSummaryHash.trim()) || conversationCompactionTokensBefore < 1 || conversationCompactionTokensAfter < 0 || conversationCompactionTokensAfter > conversationCompactionTokensBefore || !conversationCompactionReason.trim()}><CheckCircle2 size={16} /> Record Receipt</button></div>
          </section>
        </div>
      )}

      {compressionRollbackDrift && compressionRollbackCurrentProfile && compressionRollbackTargetProfile && compressionRollbackCheckpoint && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="compression-rollback-title">
            <div className="dialog-heading"><div><span className="section-kicker">Checkpoint-bound recovery</span><h2 id="compression-rollback-title">Rollback Compression Profile</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setCompressionRollbackDriftId("")} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><RotateCcw size={16} /><span><strong>{compressionRollbackCurrentProfile.profileRef} → {compressionRollbackTargetProfile.profileRef}</strong><small>{compressionRollbackDrift.driftHash.slice(0, 18)}… · Checkpoint {compressionRollbackCheckpoint.id}</small></span></div><p>The candidate Profile failed matched held-out Drift. Rollback resumes only the raw-free Checkpoint state, then requires fresh compression, Capability/Skill loads, Tokens and Sandbox authority. Production activation remains unchanged.</p><label className="field-group"><span>Rollback reason</span><textarea rows={3} value={compressionRollbackReason} onChange={(event) => setCompressionRollbackReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={compressionRollbackConfirmed} onChange={(event) => setCompressionRollbackConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{compressionRollbackConfirmed && <Check size={14} />}</span><span>I confirm this exact Profile/Drift/Checkpoint rollback as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setCompressionRollbackDriftId("")}>Cancel</button><button className="button button-primary" type="button" onClick={() => rollbackCompressionProfile.mutate()} disabled={rollbackCompressionProfile.isPending || !compressionRollbackConfirmed || !compressionRollbackReason.trim()}><RotateCcw size={16} /> Record Rollback + Resume</button></div>
          </section>
        </div>
      )}

      {compressionGuidelineCandidate && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="compression-guideline-title">
            <div className="dialog-heading"><div><span className="section-kicker">Failure-driven Profile governance</span><h2 id="compression-guideline-title">{compressionGuidelineDecision === "selected" ? "Select Guideline Candidate" : "Reject Guideline Candidate"}</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setCompressionGuidelineCandidateId("")} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><div className="form-boundary"><ShieldCheck size={16} /><span><strong>{compressionGuidelineCandidate.parentProfileId}-v{compressionGuidelineCandidate.parentProfileVersion}</strong><small>{compressionGuidelineCandidate.candidateHash.slice(0, 18)}… · automatic application forbidden</small></span></div><p>{compressionGuidelineCandidate.guideline}</p><label className="field-group"><span>Decision reason</span><textarea rows={3} value={compressionGuidelineReason} onChange={(event) => setCompressionGuidelineReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={compressionGuidelineConfirmed} onChange={(event) => setCompressionGuidelineConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{compressionGuidelineConfirmed && <Check size={14} />}</span><span>I confirm this exact-hash Guideline decision as the researcher. Selection creates only a new evaluation Profile version and does not enable production.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setCompressionGuidelineCandidateId("")}>Cancel</button><button className={compressionGuidelineDecision === "selected" ? "button button-primary" : "button button-secondary"} type="button" onClick={() => decideCompressionGuideline.mutate()} disabled={decideCompressionGuideline.isPending || !compressionGuidelineConfirmed || !compressionGuidelineReason.trim()}>{compressionGuidelineDecision === "selected" ? <CheckCircle2 size={16} /> : <Ban size={16} />} {compressionGuidelineDecision === "selected" ? "Create Evaluation Profile" : "Reject Candidate"}</button></div>
          </section>
        </div>
      )}

      {promotionOpen && detail && (
        <div className="dialog-backdrop" role="presentation">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="promotion-title">
            <div className="dialog-heading"><div><span className="section-kicker">Formal research record</span><h2 id="promotion-title">Promote Approved Drafts</h2></div><button className="icon-button dialog-close" type="button" onClick={() => setPromotionOpen(false)} title="Close dialog" aria-label="Close dialog"><X size={18} /></button></div>
            <div className="dialog-content"><p>This will atomically create one Evidence, one Hypothesis and one Reaction record from the exact approved Draft versions. The operation is irreversible.</p><label className="field-group"><span>Evidence title</span><input value={promotionEvidenceTitle} onChange={(event) => setPromotionEvidenceTitle(event.target.value)} required /></label><label className="field-group"><span>Evidence summary</span><textarea rows={3} value={promotionEvidenceSummary} onChange={(event) => setPromotionEvidenceSummary(event.target.value)} required /></label><div className="run-budget-grid"><label className="field-group"><span>Confidence</span><input type="number" min="0" max="1" step="0.01" value={promotionEvidenceConfidence} onChange={(event) => setPromotionEvidenceConfidence(Number(event.target.value))} required /></label><label className="field-group"><span>Observed at</span><input type="datetime-local" value={promotionObservedAt} onChange={(event) => setPromotionObservedAt(event.target.value)} required /></label><label className="field-group"><span>Available to system</span><input type="datetime-local" value={promotionAvailableAt} onChange={(event) => setPromotionAvailableAt(event.target.value)} required /></label></div><label className="field-group"><span>Promotion reason</span><textarea rows={3} value={promotionReason} onChange={(event) => setPromotionReason(event.target.value)} required /></label><label className="researcher-confirmation"><input type="checkbox" checked={promotionConfirmed} onChange={(event) => setPromotionConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{promotionConfirmed && <Check size={14} />}</span><span>I confirm this formal-record promotion as the researcher.</span></label></div>
            <div className="dialog-actions"><button className="button button-secondary" type="button" onClick={() => setPromotionOpen(false)} disabled={promoteResearchDrafts.isPending}>Keep Drafts</button><button className="button button-primary" type="button" disabled={!promotionConfirmed || !promotionEvidenceTitle.trim() || !promotionEvidenceSummary.trim() || !promotionReason.trim() || !promotionObservedAt || !promotionAvailableAt || promoteResearchDrafts.isPending} onClick={() => promoteResearchDrafts.mutate()}><FileCheck2 size={16} /> Promote Records</button></div>
          </section>
        </div>
      )}
    </div>
  );
}
