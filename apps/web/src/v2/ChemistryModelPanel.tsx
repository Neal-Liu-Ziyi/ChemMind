import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Atom, Check, CheckCircle2, Play, Plus } from "lucide-react";
import { api, ApiError } from "./api";
import type { AgentRunDetail } from "./types";

const lines = (value: string) => value.split("\n").map((item) => item.trim()).filter(Boolean);
const profileKey = (profileId: string, version: number) => `${profileId}@${version}`;

export function ChemistryModelPanel({ detail }: { detail: AgentRunDetail }) {
  const queryClient = useQueryClient();
  const runtimeQuery = useQuery({ queryKey: ["chemistry-model-runtime"], queryFn: api.getChemistryModelRuntime });
  const auditQuery = useQuery({
    queryKey: ["chemistry-model-run", detail.run.id],
    queryFn: () => api.getRunChemistryModelAudit(detail.run.id)
  });
  const [selectedProfile, setSelectedProfile] = useState("");
  const [reactants, setReactants] = useState("");
  const [reagents, setReagents] = useState("");
  const [expectedProducts, setExpectedProducts] = useState("");
  const [split, setSplit] = useState<"calibration" | "held-out">("held-out");
  const [topK, setTopK] = useState(5);
  const [reason, setReason] = useState("Evaluate this exact local Chemistry Model Profile.");
  const [confirmed, setConfirmed] = useState(false);
  const [selectedRunIds, setSelectedRunIds] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const profiles = runtimeQuery.data?.profiles || [];
  useEffect(() => {
    if (!selectedProfile && profiles.length) {
      const preferred = profiles.find((profile) => profile.currentDeployment) || profiles[0];
      setSelectedProfile(profileKey(preferred.profileId, preferred.version));
    }
  }, [profiles, selectedProfile]);
  const profile = profiles.find((item) => profileKey(item.profileId, item.version) === selectedProfile);
  const refresh = async () => {
    setConfirmed(false);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["chemistry-model-runtime"] }),
      queryClient.invalidateQueries({ queryKey: ["chemistry-model-run", detail.run.id] })
    ]);
  };
  const mutationError = (error: unknown) => setNotice(
    error instanceof ApiError || error instanceof Error ? error.message : "Chemistry Model action failed."
  );
  const createCase = useMutation({
    mutationFn: () => {
      if (!profile) throw new Error("Select a Chemistry Model Profile.");
      return api.createChemistryModelEvaluationCase(detail.run.id, {
        profileId: profile.profileId,
        profileVersion: profile.version,
        split,
        reactants: lines(reactants),
        reagents: lines(reagents),
        expectedProductSmiles: lines(expectedProducts),
        reason,
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async () => { setNotice("Chemistry Model Evaluation Case recorded."); await refresh(); },
    onError: mutationError
  });
  const runCase = useMutation({
    mutationFn: (caseId: string) => api.runChemistryModelEvaluationCase(detail.run.id, caseId, {
      topK,
      reason,
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async ({ run }) => {
      setNotice(`Chemistry Model Evaluation ${run.status}.`);
      await refresh();
    },
    onError: mutationError
  });
  const createSet = useMutation({
    mutationFn: () => api.createChemistryModelEvaluationSet({
      evaluationRunIds: selectedRunIds,
      minHeldOutCases: 2,
      minTop1Accuracy: 0,
      minTopKAccuracy: 1,
      reason,
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async ({ set }) => {
      setNotice(`Chemistry Model Evaluation Set ${set.status}.`);
      setSelectedRunIds([]);
      await refresh();
    },
    onError: mutationError
  });
  const predict = useMutation({
    mutationFn: () => {
      if (!profile) throw new Error("Select a Chemistry Model Profile.");
      return api.createChemistryModelPrediction(detail.run.id, {
        profileId: profile.profileId,
        profileVersion: profile.version,
        reactants: lines(reactants),
        reagents: lines(reagents),
        topK,
        reason,
        idempotencyKey: crypto.randomUUID()
      });
    },
    onSuccess: async () => { setNotice("Draft-only Chemistry Model Prediction recorded."); await refresh(); },
    onError: mutationError
  });
  const busy = createCase.isPending || runCase.isPending || createSet.isPending || predict.isPending;
  const runForCase = new Map((auditQuery.data?.runs || []).map((run) => [run.caseId, run]));

  return (
    <section className="workspace-section">
      <div className="section-heading compact-heading">
        <div>
          <div className="section-kicker"><Atom size={15} /> Chemistry model</div>
          <h2>Forward Prediction Evaluation</h2>
        </div>
        <span className="count-label">{auditQuery.data?.predictions.length || 0}</span>
      </div>
      <div className="management-form-grid">
        <label className="field-group">
          <span>Profile</span>
          <select value={selectedProfile} onChange={(event) => setSelectedProfile(event.target.value)}>
            <option value="">No Chemistry Model Profile</option>
            {profiles.map((item) => (
              <option key={profileKey(item.profileId, item.version)} value={profileKey(item.profileId, item.version)}>
                {item.modelRef} · v{item.version} · {item.evaluationStatus}
              </option>
            ))}
          </select>
        </label>
        <label className="field-group"><span>Reactant SMILES</span><textarea rows={3} value={reactants} onChange={(event) => setReactants(event.target.value)} /></label>
        <label className="field-group"><span>Reagent SMILES</span><textarea rows={3} value={reagents} onChange={(event) => setReagents(event.target.value)} /></label>
        <label className="field-group"><span>Expected product SMILES</span><textarea rows={3} value={expectedProducts} onChange={(event) => setExpectedProducts(event.target.value)} /></label>
        <label className="field-group"><span>Split</span><select value={split} onChange={(event) => setSplit(event.target.value as "calibration" | "held-out")}><option value="held-out">Held out</option><option value="calibration">Calibration</option></select></label>
        <label className="field-group"><span>Top K</span><input type="number" min="1" max="10" value={topK} onChange={(event) => setTopK(Number(event.target.value))} /></label>
        <label className="field-group"><span>Reason</span><textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        <label className="researcher-confirmation">
          <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          <span className="check-box">{confirmed && <Check size={14} />}</span>
          <span>I confirm this exact draft-only Chemistry Model action.</span>
        </label>
      </div>
      <div className="approval-actions">
        <button className="button button-secondary" disabled={!confirmed || busy || !profile} onClick={() => createCase.mutate()}><Plus size={14} /> Create Case</button>
        <button className="button button-secondary" disabled={!confirmed || busy || selectedRunIds.length < 2} onClick={() => createSet.mutate()}><CheckCircle2 size={14} /> Create Set</button>
        <button className="button button-primary" disabled={!confirmed || busy || profile?.evaluationStatus !== "passed"} onClick={() => predict.mutate()}><Atom size={14} /> Predict Draft</button>
      </div>
      {notice && <div className="connection-notice"><CheckCircle2 size={16} />{notice}</div>}
      <div className="compact-ledger">
        {(auditQuery.data?.cases || []).map((item) => {
          const run = runForCase.get(item.id);
          return (
            <div key={item.id}>
              <span>{item.split} · {item.id}</span>
              <strong>{run ? `${run.status} · top1 ${run.top1Correct ? "yes" : "no"} · topK ${run.topKCorrect ? "yes" : "no"}` : "Not executed"}</strong>
              <small>{item.caseHash.slice(0, 18)}… · {item.expectedProductSmiles.join(" · ")}</small>
              <div className="approval-actions">
                {!run && <button className="button button-secondary" disabled={!confirmed || busy} onClick={() => runCase.mutate(item.id)}><Play size={14} /> Run Case</button>}
                {run?.split === "held-out" && (
                  <label className="researcher-confirmation">
                    <input
                      type="checkbox"
                      checked={selectedRunIds.includes(run.id)}
                      onChange={(event) => setSelectedRunIds((current) => event.target.checked
                        ? [...new Set([...current, run.id])]
                        : current.filter((id) => id !== run.id))}
                    />
                    <span className="check-box">{selectedRunIds.includes(run.id) && <Check size={14} />}</span>
                    <span>Select Evaluation Run</span>
                  </label>
                )}
              </div>
            </div>
          );
        })}
        {(auditQuery.data?.predictions || []).map((prediction) => (
          <div key={prediction.id}>
            <span>{prediction.modelRef} · {prediction.status}</span>
            <strong>{prediction.predictions.map((item) => item.canonicalProductSmiles || item.productSmiles).join(" · ")}</strong>
            <small>{prediction.outputHash.slice(0, 18)}… · draft only</small>
          </div>
        ))}
      </div>
    </section>
  );
}
