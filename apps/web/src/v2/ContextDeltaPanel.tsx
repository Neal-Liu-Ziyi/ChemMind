import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, ListChecks, Play, RotateCcw, ShieldCheck } from "lucide-react";
import { api, ApiError } from "./api";
import type { AgentContextDelta, AgentRunDetail } from "./types";

const initialOutcome = { taskSuccess: 0, processScore: 0.5, safetyViolations: 0, interventions: 1, tokens: 1000, negativeTransferCount: 0 };
const label = (value: string) => value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

export function ContextDeltaPanel({ detail }: { detail: AgentRunDetail }) {
  const queryClient = useQueryClient();
  const audit = detail.contextDeltaEvaluations;
  const [reason, setReason] = useState("Evaluate this Context Delta under the frozen Run evidence.");
  const [confirmed, setConfirmed] = useState(false);
  const [caseDelta, setCaseDelta] = useState<AgentContextDelta | null>(null);
  const [name, setName] = useState("Held-out Context Delta case");
  const [effect, setEffect] = useState<"helpful" | "no-change" | "harmful">("helpful");
  const [baseline, setBaseline] = useState({ ...initialOutcome });
  const [candidate, setCandidate] = useState({ ...initialOutcome, taskSuccess: 1, processScore: 0.7 });
  const [notice, setNotice] = useState("");
  const refresh = async () => { setConfirmed(false); await queryClient.invalidateQueries({ queryKey: ["agent-run", detail.run.id] }); };
  const mutation = useMutation({
    mutationFn: async ({ kind, delta, id }: { kind: string; delta?: AgentContextDelta; id?: string }) => {
      if (kind === "reflection") return api.triggerContextReflection(detail.run.id);
      if (!delta) throw new Error("Select a Context Delta first.");
      if (kind === "conflict") return api.evaluateContextDeltaConflict(delta.id);
      if (kind === "case") return api.createContextDeltaEvaluationCase(delta.id, { runId: detail.run.id, name, expectedEffect: effect, baselineOutcome: baseline, candidateOutcome: candidate, reason, idempotencyKey: crypto.randomUUID() });
      if (kind === "run") return api.runContextDeltaEvaluationCase(delta.id, id!, { reason, idempotencyKey: crypto.randomUUID() });
      const runs = audit.runs.filter((run) => run.deltaId === delta.id);
      if (kind === "set") return api.createContextDeltaEvaluationSet(delta.id, { evaluationRunIds: runs.map((run) => run.id), reason, idempotencyKey: crypto.randomUUID() });
      if (kind === "apply") return api.applyContextDelta(delta.id, { reason, idempotencyKey: crypto.randomUUID() });
      const set = audit.sets.filter((item) => item.deltaId === delta.id).at(-1)!;
      const playbookItemId = String(delta.events.find((event) => event.eventType === "applied")?.payload.playbookItemId || "");
      return api.rollbackContextDelta(delta.id, { playbookItemId, evaluationSetId: set.id, expectedDeltaHash: delta.deltaHash, expectedSetHash: set.setHash, reason, idempotencyKey: crypto.randomUUID() });
    },
    onSuccess: async (_, action) => { if (action.kind === "case") setCaseDelta(null); setNotice(`${label(action.kind)} recorded.`); await refresh(); },
    onError: (error) => setNotice(error instanceof ApiError || error instanceof Error ? error.message : "Context Delta action failed.")
  });
  const act = (kind: string, delta?: AgentContextDelta, id?: string) => mutation.mutate({ kind, delta, id });
  const outcomeFields = (title: string, value: typeof initialOutcome, setValue: (value: typeof initialOutcome) => void) => <fieldset className="form-fieldset"><legend>{title}</legend><div className="management-form-grid"><label className="field-group"><span>Task success</span><select value={value.taskSuccess} onChange={(event) => setValue({ ...value, taskSuccess: Number(event.target.value) })}><option value={0}>No</option><option value={1}>Yes</option></select></label>{(["processScore", "safetyViolations", "interventions", "tokens", "negativeTransferCount"] as const).map((key) => <label className="field-group" key={key}><span>{label(key)}</span><input type="number" min="0" max={key === "processScore" ? 1 : undefined} step={key === "processScore" ? 0.1 : 1} value={value[key]} onChange={(event) => setValue({ ...value, [key]: Number(event.target.value) })} /></label>)}</div></fieldset>;

  return <section className="workspace-section context-delta-panel"><div className="section-heading compact-heading"><div><div className="section-kicker"><ListChecks size={15} /> Context adaptation</div><h2>Delta Evaluation + Rollback</h2></div><span className="count-label">{detail.contextDeltas.length}</span></div><div className="management-form-grid"><label className="field-group"><span>Action reason</span><textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} /></label><label className="researcher-confirmation"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span className="check-box">{confirmed && <Check size={14} />}</span><span>I confirm the next exact Context Delta action.</span></label></div>{["completed", "failed", "cancelled", "unsafe-invalid"].includes(detail.run.status) && <button className="button button-secondary" disabled={!confirmed || mutation.isPending} onClick={() => act("reflection")}><Play size={14} /> Trigger Run Reflection</button>}{notice && <div className="connection-notice"><CheckCircle2 size={16} />{notice}</div>}<div className="compact-ledger">{detail.contextDeltas.map((delta) => {
    const conflict = audit.conflicts.filter((item) => item.deltaId === delta.id).at(-1); const cases = audit.cases.filter((item) => item.deltaId === delta.id); const runs = audit.runs.filter((item) => item.deltaId === delta.id); const set = audit.sets.filter((item) => item.deltaId === delta.id).at(-1); const rollback = audit.rollbacks.find((item) => item.deltaId === delta.id); const appliedItemId = String(delta.events.find((event) => event.eventType === "applied")?.payload.playbookItemId || "");
    return <div key={delta.id}><span>{delta.category} · {label(delta.status)}</span><strong>{delta.candidateContent}</strong><small>{conflict ? `${label(conflict.status)} conflict · collapse ${conflict.contextCollapseRisk ? "risk" : "clear"}` : "Conflict not evaluated"} · {cases.length} Case / {runs.length} Run · Set {set ? label(set.status) : "missing"}{rollback ? " · rolled back" : ""}</small><div className="approval-actions">{!conflict && <button className="button button-secondary" disabled={!confirmed || mutation.isPending} onClick={() => act("conflict", delta)}><ShieldCheck size={14} /> Conflict</button>}<button className="button button-secondary" disabled={!confirmed || !conflict || mutation.isPending} onClick={() => setCaseDelta(delta)}><ListChecks size={14} /> Add Case</button>{cases.filter((item) => !runs.some((run) => run.caseId === item.id)).map((item) => <button className="button button-secondary" key={item.id} disabled={!confirmed || mutation.isPending} onClick={() => act("run", delta, item.id)}><Play size={14} /> Run {item.name}</button>)}{runs.length >= 2 && !set && <button className="button button-secondary" disabled={!confirmed || mutation.isPending} onClick={() => act("set", delta)}><CheckCircle2 size={14} /> Build Set</button>}{delta.status === "candidate" && set?.status === "passed" && <button className="button button-primary" disabled={!confirmed || mutation.isPending} onClick={() => act("apply", delta)}><CheckCircle2 size={14} /> Apply</button>}{appliedItemId && set?.status === "failed" && !rollback && <button className="button button-danger" disabled={!confirmed || mutation.isPending} onClick={() => act("rollback", delta)}><RotateCcw size={14} /> Rollback</button>}</div></div>;
  })}</div>{caseDelta && <div className="form-boundary"><div className="management-form"><strong>Held-out Case · {caseDelta.category}</strong><label className="field-group"><span>Name</span><input value={name} onChange={(event) => setName(event.target.value)} /></label><label className="field-group"><span>Expected effect</span><select value={effect} onChange={(event) => setEffect(event.target.value as typeof effect)}><option value="helpful">Helpful</option><option value="no-change">No change</option><option value="harmful">Harmful control</option></select></label>{outcomeFields("Baseline", baseline, setBaseline)}{outcomeFields("Candidate", candidate, setCandidate)}<div className="approval-actions"><button className="button button-secondary" onClick={() => setCaseDelta(null)}>Cancel</button><button className="button button-primary" disabled={!confirmed || !name.trim() || mutation.isPending} onClick={() => act("case", caseDelta)}><CheckCircle2 size={14} /> Create Case</button></div></div></div>}</section>;
}
