import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Ban, BrainCircuit, Check, CheckCircle2, Plus, RotateCcw, ShieldCheck } from "lucide-react";
import { api, ApiError } from "./api";
import type { AgentMemoryItem, AgentRunDetail, Project } from "./types";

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
    mutationFn: (memory: AgentMemoryItem) => api.forgetUserPreference(memory.id, { reason: "The researcher explicitly requested that Auto R forget this preference.", idempotencyKey: `user-preference:forget:${memory.id}` }),
    onSuccess: async () => { await refresh(); setPreferenceConfirmed(false); onNotice("User Preference removed from future Context; audit history remains."); },
    onError: (error) => onNotice(error instanceof ApiError || error instanceof Error ? error.message : "User Preference could not be forgotten.")
  });

  const candidates = detail.memoryItems.filter((memory) => memory.effectiveStatus === "candidate");
  const currentPreferences = (preferencesQuery.data?.preferences || []).filter((memory) => memory.effectiveStatus === "active");
  const requiresSources = ["episodic", "semantic", "procedural"].includes(memoryType);

  return <section className="workspace-section memory-governance-panel">
    <div className="section-heading compact-heading"><div><div className="section-kicker"><BrainCircuit size={15} /> Scoped continuity</div><h2>Memory Governance</h2></div><span className="count-label">{candidates.length} candidate</span></div>
    <div className="memory-governance-grid">
      <div className="memory-candidate-controls">
        <div className="run-budget-grid"><label className="field-group"><span>Scope</span><select value={scopeType} onChange={(event) => setScopeType(event.target.value as typeof scopeType)}><option value="agent-private">Agent private</option><option value="run-shared">Run shared</option><option value="project">Project candidate</option></select></label><label className="field-group"><span>Memory type</span><select value={memoryType} onChange={(event) => setMemoryType(event.target.value as typeof memoryType)}><option value="working">Working</option><option value="episodic">Episodic</option><option value="semantic">Semantic</option><option value="procedural">Procedural</option></select></label></div>
        <label className="field-group"><span>Bounded statement</span><textarea rows={3} value={statement} onChange={(event) => setStatement(event.target.value)} /></label>
        <label className="field-group"><span>Provenance references</span><textarea rows={2} value={sourceRefs} onChange={(event) => setSourceRefs(event.target.value)} placeholder="One Evidence, Source Span, Run or review ID per line" /></label>
        <div className="provider-toggle-group"><label><input type="checkbox" checked={deidentified} onChange={(event) => setDeidentified(event.target.checked)} /> De-identified</label><label><input type="checkbox" checked={shareable} onChange={(event) => setShareable(event.target.checked)} /> Program-shareable</label></div>
        <label className="researcher-confirmation"><input type="checkbox" checked={candidateConfirmed} onChange={(event) => setCandidateConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{candidateConfirmed && <Check size={14} />}</span><span>I confirm this bounded Candidate input.</span></label>
        <button className="button button-secondary" type="button" disabled={!candidateConfirmed || !statement.trim() || (requiresSources && !sourceRefs.trim()) || createCandidate.isPending} onClick={() => createCandidate.mutate()}><Plus size={15} /> Add Candidate</button>
      </div>
      <div className="compact-ledger memory-verification-ledger">{candidates.map((memory) => { const verification = detail.memoryVerifications.find((item) => item.memoryId === memory.id); return <div key={memory.id}><span>{memory.scopeType} · {memory.memoryType}</span><strong>{String(memory.content.statement || memory.id)}</strong><small>{verification ? `${label(verification.status)} · ${verification.findings.length} finding(s)` : "Verification required"}</small><div className="record-actions">{!verification && <button className="button button-secondary" type="button" disabled={verifyCandidate.isPending} onClick={() => verifyCandidate.mutate(memory)}><ShieldCheck size={14} /> Verify</button>}{verification?.status === "passed" && <><button className="button button-primary" type="button" disabled={promoteCandidate.isPending} onClick={() => promoteCandidate.mutate({ memory, target: "project" })}><CheckCircle2 size={14} /> Project</button>{memory.content.deidentified === true && memory.content.shareable === true && <button className="button button-secondary" type="button" disabled={promoteCandidate.isPending} onClick={() => promoteCandidate.mutate({ memory, target: "program" })}><Archive size={14} /> Program</button>}</>}</div></div>; })}{!candidates.length && <div className="ledger-empty">No pending Memory Candidate.</div>}</div>
    </div>

    <div className="section-heading compact-heading"><div><div className="section-kicker">Explicit researcher settings</div><h3>User Preferences</h3></div><span className="count-label">{currentPreferences.length}</span></div>
    <div className="memory-governance-grid"><div className="memory-candidate-controls"><label className="field-group"><span>Preference key</span><input value={preferenceKey} onChange={(event) => setPreferenceKey(event.target.value)} /></label><label className="field-group"><span>Preference value</span><textarea rows={2} value={preferenceValue} onChange={(event) => setPreferenceValue(event.target.value)} /></label><label className="field-group"><span>Applicability</span><textarea rows={2} value={preferenceApplicability} onChange={(event) => setPreferenceApplicability(event.target.value)} placeholder="all, a Role ID, or a Worker purpose" /></label><label className="field-group"><span>Reason</span><textarea rows={2} value={preferenceReason} onChange={(event) => setPreferenceReason(event.target.value)} /></label><label className="researcher-confirmation"><input type="checkbox" checked={preferenceConfirmed} onChange={(event) => setPreferenceConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{preferenceConfirmed && <Check size={14} />}</span><span>I explicitly confirm the next User Preference action.</span></label><button className="button button-secondary" type="button" disabled={!preferenceConfirmed || !preferenceKey.trim() || !preferenceValue.trim() || !preferenceReason.trim() || savePreference.isPending} onClick={() => savePreference.mutate()}>{preferenceEditId ? <RotateCcw size={15} /> : <Plus size={15} />} {preferenceEditId ? "Revise" : "Remember"}</button></div><div className="compact-ledger memory-verification-ledger">{currentPreferences.map((memory) => <div key={memory.id}><span>{String(memory.content.key || "Preference")}</span><strong>{String(memory.content.value || "")}</strong><small>{(memory.content.applicability as string[] || []).join(", ") || "all"}</small><div className="record-actions"><button className="button button-secondary" type="button" onClick={() => { setPreferenceEditId(memory.id); setPreferenceKey(String(memory.content.key || "")); setPreferenceValue(String(memory.content.value || "")); setPreferenceApplicability((memory.content.applicability as string[] || []).join("\n")); setPreferenceConfirmed(false); }}><RotateCcw size={14} /> Revise</button><button className="button button-danger" type="button" disabled={!preferenceConfirmed || forgetPreference.isPending} onClick={() => forgetPreference.mutate(memory)}><Ban size={14} /> Forget</button></div></div>)}{!currentPreferences.length && <div className="ledger-empty">No active User Preference.</div>}</div></div>
  </section>;
}
