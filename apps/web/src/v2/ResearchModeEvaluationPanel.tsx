import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, GitBranch, Play, Plus } from "lucide-react";
import { api, ApiError } from "./api";
import type { ResearchMode } from "./types";

const modes: ResearchMode[] = ["reaction-optimization", "reaction-discovery", "mechanism"];

export function ResearchModeEvaluationPanel() {
  const queryClient = useQueryClient();
  const auditQuery = useQuery({ queryKey: ["research-mode-evaluations"], queryFn: api.getResearchModeEvaluations });
  const [mode, setMode] = useState<ResearchMode>("reaction-optimization");
  const [scenario, setScenario] = useState<"plan-boundary" | "experiment-boundary">("plan-boundary");
  const [reason, setReason] = useState("Evaluate the canonical mode-specific Workflow boundary.");
  const [confirmed, setConfirmed] = useState(false);
  const [selectedRunIds, setSelectedRunIds] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const refresh = async () => {
    setConfirmed(false);
    await queryClient.invalidateQueries({ queryKey: ["research-mode-evaluations"] });
  };
  const mutationError = (error: unknown) => setNotice(
    error instanceof ApiError || error instanceof Error ? error.message : "Research Mode Evaluation failed."
  );
  const createCase = useMutation({
    mutationFn: () => api.createResearchModeEvaluationCase({
      researchMode: mode,
      scenario,
      split: "held-out",
      reason,
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async () => { setNotice("Research Mode Evaluation Case recorded."); await refresh(); },
    onError: mutationError
  });
  const runCase = useMutation({
    mutationFn: (caseId: string) => api.runResearchModeEvaluationCase(caseId, {
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async ({ run }) => { setNotice(`Research Mode Evaluation ${run.status}.`); await refresh(); },
    onError: mutationError
  });
  const createSet = useMutation({
    mutationFn: () => api.createResearchModeEvaluationSet({
      evaluationRunIds: selectedRunIds,
      minCasesPerMode: 2,
      reason,
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async ({ set }) => {
      setNotice(`Mode-wide Evaluation Set ${set.status}.`);
      setSelectedRunIds([]);
      await refresh();
    },
    onError: mutationError
  });
  const runByCase = new Map((auditQuery.data?.runs || []).map((run) => [run.caseId, run]));
  const busy = createCase.isPending || runCase.isPending || createSet.isPending;
  return (
    <section className="workspace-section">
      <div className="section-heading compact-heading">
        <div><div className="section-kicker"><GitBranch size={15} /> Mode coverage</div><h2>Optimization · Discovery · Mechanism</h2></div>
        <span className="count-label">{auditQuery.data?.cases.length || 0}</span>
      </div>
      <div className="management-form-grid">
        <label className="field-group"><span>Research mode</span><select value={mode} onChange={(event) => setMode(event.target.value as ResearchMode)}>{modes.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
        <label className="field-group"><span>Scenario</span><select value={scenario} onChange={(event) => setScenario(event.target.value as "plan-boundary" | "experiment-boundary")}><option value="plan-boundary">Plan boundary</option><option value="experiment-boundary">Experiment boundary</option></select></label>
        <label className="field-group"><span>Reason</span><textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        <label className="researcher-confirmation"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span className="check-box">{confirmed && <Check size={14} />}</span><span>I confirm this canonical held-out process evaluation.</span></label>
      </div>
      <div className="approval-actions">
        <button className="button button-secondary" disabled={!confirmed || busy} onClick={() => createCase.mutate()}><Plus size={14} /> Create Case</button>
        <button className="button button-primary" disabled={!confirmed || busy || selectedRunIds.length < 6} onClick={() => createSet.mutate()}><CheckCircle2 size={14} /> Create Mode Set</button>
      </div>
      {notice && <div className="connection-notice"><CheckCircle2 size={16} />{notice}</div>}
      <div className="compact-ledger">
        {(auditQuery.data?.cases || []).map((evaluationCase) => {
          const run = runByCase.get(evaluationCase.id);
          return (
            <div key={evaluationCase.id}>
              <span>{evaluationCase.researchMode} · {evaluationCase.scenario}</span>
              <strong>{run ? `${run.status} · ${run.action}` : "Not executed"}</strong>
              <small>{evaluationCase.caseHash.slice(0, 18)}… · {evaluationCase.expectedAction}</small>
              <div className="approval-actions">
                {!run && <button className="button button-secondary" disabled={!confirmed || busy} onClick={() => runCase.mutate(evaluationCase.id)}><Play size={14} /> Run Case</button>}
                {run && <label className="researcher-confirmation"><input type="checkbox" checked={selectedRunIds.includes(run.id)} onChange={(event) => setSelectedRunIds((current) => event.target.checked ? [...new Set([...current, run.id])] : current.filter((id) => id !== run.id))} /><span className="check-box">{selectedRunIds.includes(run.id) && <Check size={14} />}</span><span>Select Evaluation Run</span></label>}
              </div>
            </div>
          );
        })}
        {(auditQuery.data?.sets || []).map((set) => <div key={set.id}><span>Mode Set · {set.status}</span><strong>{Object.entries(set.modeCoverage).map(([key, value]) => `${key} ${value}`).join(" · ")}</strong><small>{set.setHash.slice(0, 18)}… · zero external calls</small></div>)}
      </div>
    </section>
  );
}
