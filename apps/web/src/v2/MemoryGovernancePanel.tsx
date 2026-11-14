import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Ban, BrainCircuit, Check, CheckCircle2, Plus, RotateCcw, ShieldCheck } from "lucide-react";
import { api, ApiError } from "./api";
import type { AgentMemoryItem, AgentRunDetail, Project } from "./types";
import { useTranslation } from "./localization";

function lines(value: string) {
  return value.split("\n").map((item) => item.trim()).filter(Boolean);
}

function label(value: string) {
  return value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function MemoryGovernancePanel({ detail, project, onRefresh, onNotice }: {
  detail: AgentRunDetail;
  project: Project;
  onRefresh: (detail: AgentRunDetail) => Promise<void>;
  onNotice: (message: string) => void;
}) {
  const { t, term } = useTranslation();
  const queryClient = useQueryClient();
  const preferencesQuery = useQuery({ queryKey: ["user-preferences"], queryFn: api.userPreferences });
  const [scopeType, setScopeType] = useState<"agent-private" | "run-shared" | "project">("run-shared");
  const [memoryType, setMemoryType] = useState<"working" | "episodic" | "semantic" | "procedural">("episodic");
  const [statement, setStatement] = useState("");
  const [sourceRefs, setSourceRefs] = useState("");
  const [deidentified, setDeidentified] = useState(false);
  const [shareable, setShareable] = useState(false);
  const [candidateConfirmed, setCandidateConfirmed] = useState(false);
  const [preferenceEditId, setPreferenceEditId] = useState("");
  const [preferenceKey, setPreferenceKey] = useState("");
  const [preferenceValue, setPreferenceValue] = useState("");
  const [preferenceApplicability, setPreferenceApplicability] = useState("all");
  const [preferenceReason, setPreferenceReason] = useState("Remember this explicit local researcher preference.");
  const [preferenceConfirmed, setPreferenceConfirmed] = useState(false);

  const refresh = async () => {
    await onRefresh(await api.agentRun(detail.run.id));
    await queryClient.invalidateQueries({ queryKey: ["user-preferences"] });
  };
  const candidateOwner = "researcher-memory-agent";
  const candidateStep = [...detail.steps].reverse().find((step) => !["completed", "failed", "cancelled", "unsafe-invalid"].includes(step.status)) || detail.steps.at(-1) || null;

  const createCandidate = useMutation({
    mutationFn: () => api.createAgentMemoryCandidate(detail.run.id, {
      scopeType,
      scopeId: scopeType === "agent-private" ? candidateOwner : scopeType === "run-shared" ? detail.run.id : project.id,
      memoryType,
      content: { kind: "research-process-memory", statement: statement.trim(), deidentified, shareable, authoritative: false, evidenceEligible: false },
      sourceRefs: lines(sourceRefs),
      confidence: 0.8,
      importance: 0.7,
      informationCutoff: detail.run.informationCutoff,
      ownerAgentId: scopeType === "agent-private" ? candidateOwner : null,
      createdInStepId: candidateStep?.id || null
    }),
    onSuccess: async () => { await refresh(); setStatement(""); setSourceRefs(""); setCandidateConfirmed(false); onNotice("Memory Candidate recorded for independent verification."); },
    onError: (error) => onNotice(error instanceof ApiError || error instanceof Error ? error.message : "Memory Candidate could not be created.")
  });

  const verifyCandidate = useMutation({
    mutationFn: (memory: AgentMemoryItem) => api.verifyAgentMemory(memory.id, { reason: "Verify provenance, scope, authority and permission boundaries.", idempotencyKey: `memory-verify:${memory.id}` }),
    onSuccess: async (verification) => { await refresh(); onNotice(`Memory Verification ${verification.status}.`); },
    onError: (error) => onNotice(error instanceof ApiError || error instanceof Error ? error.message : "Memory Verification failed.")
  });

  const promoteCandidate = useMutation({
    mutationFn: ({ memory, target }: { memory: AgentMemoryItem; target: "project" | "program" }) => {
      const verification = detail.memoryVerifications.find((item) => item.memoryId === memory.id && item.status === "passed");
      if (!verification) throw new Error("Passing Memory Verification is required.");
      return api.promoteAgentMemory(memory.id, {
        verificationId: verification.id,
        expectedCandidateHash: verification.candidateHash,
        expectedVerificationHash: verification.verificationHash,
        targetScopeType: target,
        targetScopeId: target === "project" ? project.id : project.programId,
        projectId: project.id,
        programId: project.programId,
        verifiedBy: "researcher",
        reason: `Promote the exact verified Candidate to ${target} Memory.`,
        idempotencyKey: `memory-promote:${memory.id}:${target}`
      });
    },
    onSuccess: async () => { await refresh(); onNotice("Verified Memory promoted through exact-hash researcher approval."); },
    onError: (error) => onNotice(error instanceof ApiError || error instanceof Error ? error.message : "Memory Promotion failed.")
  });

  const savePreference = useMutation({
    mutationFn: () => {
      const payload = { key: preferenceKey.trim(), value: preferenceValue.trim(), applicability: lines(preferenceApplicability), reason: preferenceReason.trim(), idempotencyKey: `user-preference:${preferenceEditId ? "revise" : "remember"}:${Date.now()}` };
      return preferenceEditId ? api.reviseUserPreference(preferenceEditId, payload) : api.rememberUserPreference(payload);
    },
    onSuccess: async () => { await refresh(); setPreferenceEditId(""); setPreferenceKey(""); setPreferenceValue(""); setPreferenceConfirmed(false); onNotice("User Preference command recorded."); },
    onError: (error) => onNotice(error instanceof ApiError || error instanceof Error ? error.message : "User Preference could not be saved.")
  });

  const forgetPreference = useMutation({
    mutationFn: (memory: AgentMemoryItem) => api.forgetUserPreference(memory.id, { reason: "The researcher explicitly requested that ChemMind forget this preference.", idempotencyKey: `user-preference:forget:${memory.id}` }),
    onSuccess: async () => { await refresh(); setPreferenceConfirmed(false); onNotice("User Preference removed from future Context; audit history remains."); },
    onError: (error) => onNotice(error instanceof ApiError || error instanceof Error ? error.message : "User Preference could not be forgotten.")
  });

  const candidates = detail.memoryItems.filter((memory) => memory.effectiveStatus === "candidate");
  const currentPreferences = (preferencesQuery.data?.preferences || []).filter((memory) => memory.effectiveStatus === "active");
  const requiresSources = ["episodic", "semantic", "procedural"].includes(memoryType);

  return <section className="workspace-section memory-governance-panel">
    <div className="section-heading compact-heading"><div><div className="section-kicker"><BrainCircuit size={15} /> {t("Scoped continuity", "受限连续性")}</div><h2>{t("Memory Governance", "记忆治理")}</h2></div><span className="count-label">{t(`${candidates.length} candidate`, `${candidates.length} 个候选项`)}</span></div>
    <div className="memory-governance-grid">
      <div className="memory-candidate-controls">
        <div className="memory-scope-grid"><label className="field-group"><span>{t("Scope", "范围")}</span><select value={scopeType} onChange={(event) => setScopeType(event.target.value as typeof scopeType)}><option value="agent-private">{t("Agent private", "Agent 私有")}</option><option value="run-shared">{t("Run shared", "Run 共享")}</option><option value="project">{t("Project candidate", "项目候选")}</option></select></label><label className="field-group"><span>{t("Memory type", "记忆类型")}</span><select value={memoryType} onChange={(event) => setMemoryType(event.target.value as typeof memoryType)}><option value="working">{t("Working", "工作记忆")}</option><option value="episodic">{t("Episodic", "情景记忆")}</option><option value="semantic">{t("Semantic", "语义记忆")}</option><option value="procedural">{t("Procedural", "程序记忆")}</option></select></label></div>
        <label className="field-group"><span>{t("Bounded statement", "受限陈述")}</span><textarea rows={3} value={statement} onChange={(event) => setStatement(event.target.value)} /></label>
        <label className="field-group"><span>{t("Provenance references", "溯源引用")}</span><textarea rows={2} value={sourceRefs} onChange={(event) => setSourceRefs(event.target.value)} placeholder={t("One Evidence, Source Span, Run or review ID per line", "每行一个 Evidence、Source Span、Run 或审批 ID")} /></label>
        <div className="provider-toggle-group"><label><input type="checkbox" checked={deidentified} onChange={(event) => setDeidentified(event.target.checked)} /> De-identified</label><label><input type="checkbox" checked={shareable} onChange={(event) => setShareable(event.target.checked)} /> Program-shareable</label></div>
        <label className="researcher-confirmation"><input type="checkbox" checked={candidateConfirmed} onChange={(event) => setCandidateConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{candidateConfirmed && <Check size={14} />}</span><span>{t("I confirm this bounded Candidate input.", "我确认此受限候选输入。")}</span></label>
        <button className="button button-secondary" type="button" disabled={!candidateConfirmed || !statement.trim() || (requiresSources && !sourceRefs.trim()) || createCandidate.isPending} onClick={() => createCandidate.mutate()}><Plus size={15} /> {t("Add Candidate", "添加候选项")}</button>
      </div>
      <div className="compact-ledger memory-verification-ledger">{candidates.map((memory) => { const verification = detail.memoryVerifications.find((item) => item.memoryId === memory.id); return <div key={memory.id}><span>{term(memory.scopeType)} · {term(memory.memoryType)}</span><strong>{String(memory.content.statement || memory.id)}</strong><small>{verification ? t(`${label(verification.status)} · ${verification.findings.length} finding(s)`, `${term(verification.status)} · ${verification.findings.length} 个发现`) : t("Verification required", "需要验证")}</small><div className="record-actions">{!verification && <button className="button button-secondary" type="button" disabled={verifyCandidate.isPending} onClick={() => verifyCandidate.mutate(memory)}><ShieldCheck size={14} /> {t("Verify", "验证")}</button>}{verification?.status === "passed" && <><button className="button button-primary" type="button" disabled={promoteCandidate.isPending} onClick={() => promoteCandidate.mutate({ memory, target: "project" })}><CheckCircle2 size={14} /> {t("Project", "项目")}</button>{memory.content.deidentified === true && memory.content.shareable === true && <button className="button button-secondary" type="button" disabled={promoteCandidate.isPending} onClick={() => promoteCandidate.mutate({ memory, target: "program" })}><Archive size={14} /> {t("Program", "计划")}</button>}</>}</div></div>; })}{!candidates.length && <div className="ledger-empty">{t("No pending Memory Candidate.", "没有待处理的记忆候选项。")}</div>}</div>
    </div>

    <div className="section-heading compact-heading"><div><div className="section-kicker">{t("Explicit researcher settings", "明确的研究人员设置")}</div><h3>{t("User Preferences", "用户偏好")}</h3></div><span className="count-label">{currentPreferences.length}</span></div>
    <div className="memory-governance-grid"><div className="memory-candidate-controls"><label className="field-group"><span>{t("Preference key", "偏好键")}</span><input value={preferenceKey} onChange={(event) => setPreferenceKey(event.target.value)} /></label><label className="field-group"><span>{t("Preference value", "偏好值")}</span><textarea rows={2} value={preferenceValue} onChange={(event) => setPreferenceValue(event.target.value)} /></label><label className="field-group"><span>{t("Applicability", "适用范围")}</span><textarea rows={2} value={preferenceApplicability} onChange={(event) => setPreferenceApplicability(event.target.value)} placeholder={t("all, a Role ID, or a Worker purpose", "all、Role ID 或 Worker 用途")} /></label><label className="field-group"><span>{t("Reason", "原因")}</span><textarea rows={2} value={preferenceReason} onChange={(event) => setPreferenceReason(event.target.value)} /></label><label className="researcher-confirmation"><input type="checkbox" checked={preferenceConfirmed} onChange={(event) => setPreferenceConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{preferenceConfirmed && <Check size={14} />}</span><span>{t("I explicitly confirm the next User Preference action.", "我明确确认下一项用户偏好操作。")}</span></label><button className="button button-secondary" type="button" disabled={!preferenceConfirmed || !preferenceKey.trim() || !preferenceValue.trim() || !preferenceReason.trim() || savePreference.isPending} onClick={() => savePreference.mutate()}>{preferenceEditId ? <RotateCcw size={15} /> : <Plus size={15} />} {preferenceEditId ? t("Revise", "修订") : t("Remember", "记住")}</button></div><div className="compact-ledger memory-verification-ledger">{currentPreferences.map((memory) => <div key={memory.id}><span>{String(memory.content.key || t("Preference", "偏好"))}</span><strong>{String(memory.content.value || "")}</strong><small>{(memory.content.applicability as string[] || []).join(", ") || "all"}</small><div className="record-actions"><button className="button button-secondary" type="button" onClick={() => { setPreferenceEditId(memory.id); setPreferenceKey(String(memory.content.key || "")); setPreferenceValue(String(memory.content.value || "")); setPreferenceApplicability((memory.content.applicability as string[] || []).join("\n")); setPreferenceConfirmed(false); }}><RotateCcw size={14} /> {t("Revise", "修订")}</button><button className="button button-danger" type="button" disabled={!preferenceConfirmed || forgetPreference.isPending} onClick={() => forgetPreference.mutate(memory)}><Ban size={14} /> {t("Forget", "忘记")}</button></div></div>)}{!currentPreferences.length && <div className="ledger-empty">{t("No active User Preference.", "没有有效的用户偏好。")}</div>}</div></div>
  </section>;
}
