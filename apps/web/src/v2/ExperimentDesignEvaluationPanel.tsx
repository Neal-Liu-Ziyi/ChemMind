import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, FlaskConical, Play, Plus, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { api, ApiError } from "./api";
import { useTranslation } from "./localization";

function message(error: unknown) { return error instanceof ApiError || error instanceof Error ? error.message : "Experiment Design evaluation failed."; }

export function ExperimentDesignEvaluationPanel() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const runtimeQuery = useQuery({ queryKey: ["experiment-design-runtime"], queryFn: api.experimentDesignRuntime });
  const runtime = runtimeQuery.data;
  const [confirmed, setConfirmed] = useState(false);
  const [reason, setReason] = useState("Evaluate and deploy the exact source-grounded Experiment Design Generator for all three research modes.");
  const [notice, setNotice] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["experiment-design-runtime"] });
  const profile = runtime?.profile;
  const currentRuns = (runtime?.runs || []).filter((run) => run.profileId === profile?.profileId && run.profileVersion === profile?.version && run.profileHash === profile?.profileHash);
  const passingRuns = currentRuns.filter((run) => run.status === "passed");
  const passingSet = [...(runtime?.sets || [])].reverse().find((set) => set.status === "passed" && set.profileHash === profile?.profileHash) || null;

  const registerCases = useMutation({ mutationFn: () => api.registerCanonicalExperimentDesignEvaluationCases({ reason, idempotencyKey: "experiment-design-canonical-cases-v1" }), onSuccess: async () => { await refresh(); setConfirmed(false); setNotice("Six canonical held-out Cases are registered."); }, onError: (error) => setNotice(message(error)) });
  const runCases = useMutation({ mutationFn: async () => { if (!profile) throw new Error("Evaluated Provider Profile is unavailable."); const pending = (runtime?.cases || []).filter((evaluationCase) => !currentRuns.some((run) => run.caseId === evaluationCase.id)); return Promise.all(pending.map((evaluationCase) => api.runExperimentDesignEvaluationCase(evaluationCase.id, { profileId: profile.profileId, profileVersion: profile.version, reason, idempotencyKey: `experiment-design-run-v1:${evaluationCase.id}:${profile.profileHash.slice(-12)}` }))); }, onSuccess: async () => { await refresh(); setConfirmed(false); setNotice("Pending Experiment Design Cases executed."); }, onError: (error) => setNotice(message(error)) });
  const createSet = useMutation({ mutationFn: () => { if (!profile || passingRuns.length < 6) throw new Error("Six passing Runs are required."); return api.createExperimentDesignEvaluationSet({ profileId: profile.profileId, profileVersion: profile.version, profileHash: profile.profileHash, evaluationRunIds: passingRuns.slice(-6).map((run) => run.id), reason, idempotencyKey: `experiment-design-set-v1:${profile.profileHash.slice(-12)}` }); }, onSuccess: async () => { await refresh(); setConfirmed(false); setNotice("Mode-balanced Experiment Design Set created."); }, onError: (error) => setNotice(message(error)) });
  const deploy = useMutation({ mutationFn: () => { if (!profile || !passingSet) throw new Error("Passing Set is unavailable."); return api.decideExperimentDesignDeployment({ profileId: profile.profileId, profileVersion: profile.version, expectedProfileHash: profile.profileHash, evaluationSetId: passingSet.id, expectedSetHash: passingSet.setHash, action: "activate", reason, idempotencyKey: `experiment-design-deploy-v1:${passingSet.setHash.slice(-12)}` }); }, onSuccess: async () => { await refresh(); setConfirmed(false); setNotice("Exact Experiment Design Generator deployment activated."); }, onError: (error) => setNotice(message(error)) });

  return <section className="workspace-section operational-form-panel experiment-design-evaluation-panel">
    <div className="section-heading compact-heading"><div><div className="section-kicker"><FlaskConical size={15} /> {t("Model quality gate", "模型质量门控")}</div><h2>{t("Experiment Design Generator", "实验设计生成器")}</h2></div><span className={`record-status ${runtime?.ready ? "status-approved" : "status-pending"}`}>{runtime?.ready ? t("Ready", "就绪") : t("Gated", "受门控")}</span></div>
    <div className="runtime-boundary"><ShieldCheck size={17} /><div><strong>{profile ? `${profile.modelRef} · Profile v${profile.version}` : "Evaluated Provider required"}</strong><span>{runtime?.reason || "Loading exact Profile, Case, Run, Set and deployment bindings."}</span></div></div>
    <div className="compact-ledger">{(runtime?.cases || []).map((evaluationCase) => { const run = currentRuns.find((item) => item.caseId === evaluationCase.id); return <div key={evaluationCase.id}><span>{evaluationCase.researchMode} · {evaluationCase.name}</span><strong>{run ? `${run.status} · ${String(run.output.variable || "no variable")}` : "Not run"}</strong><small>{evaluationCase.definitionHash.slice(0, 18)}…{run ? ` · ${run.inputTokens ?? "--"}/${run.outputTokens ?? "--"} tokens · ${run.verification.findings.length} finding(s)` : ""}</small></div>; })}{!runtime?.cases.length && <div className="ledger-empty">No Experiment Design held-out Case.</div>}</div>
    {notice && <div className="connection-notice" role="status"><CheckCircle2 size={15} />{notice}</div>}
    <label className="field-group"><span>{t("Evaluation or deployment reason", "评估或部署原因")}</span><textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
    <label className="researcher-confirmation"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{confirmed && <Check size={14} />}</span><span>{t("I confirm this exact held-out evaluation or deployment action.", "我确认此精确留出评估或部署操作。")}</span></label>
    <div className="record-actions experiment-design-actions"><button className="button button-secondary" type="button" disabled={!confirmed || !reason.trim() || registerCases.isPending || (runtime?.cases.length || 0) >= 6} onClick={() => registerCases.mutate()}><Plus size={14} /> {t("Register 6 Cases", "注册 6 个 Cases")}</button><button className="button button-secondary" type="button" disabled={!confirmed || !profile || runCases.isPending || (runtime?.cases.length || 0) < 6 || currentRuns.length >= (runtime?.cases.length || 0)} onClick={() => runCases.mutate()}><Play size={14} /> {t("Run Pending Cases", "运行待处理 Cases")}</button><button className="button button-secondary" type="button" disabled={!confirmed || passingRuns.length < 6 || createSet.isPending || Boolean(passingSet)} onClick={() => createSet.mutate()}><ShieldCheck size={14} /> {t("Create Set", "创建集合")}</button><button className="button button-primary" type="button" disabled={!confirmed || !passingSet || runtime?.deployed || deploy.isPending} onClick={() => deploy.mutate()}><CheckCircle2 size={14} /> {t("Activate Exact Set", "激活精确集合")}</button></div>
  </section>;
}
