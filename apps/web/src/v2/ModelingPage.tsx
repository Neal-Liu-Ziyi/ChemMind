import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Check, Download, Eye, LockKeyhole, Play, RefreshCw, Save, ShieldCheck, TriangleAlert } from "lucide-react";
import { api, ApiError } from "./api";
import type { BaselineModelRun, BaselineReadiness, ModelingDataset, ModelingDatasetRow, ModelingTarget, Project } from "./types";

const PUBLIC_PROJECT_ID = "PRJ-PUBLIC-001";
const label = (value: string) => value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const formatTime = (value?: string) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "--";
const localDateTime = () => { const date = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000); return date.toISOString().slice(0, 16); };
const errorMessage = (error: unknown) => error instanceof ApiError || error instanceof Error ? error.message : "Modeling action failed.";
const metric = (value: unknown, digits = 3) => Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : "N/A";
const targetLabel = (target: ModelingTarget) => target === "outcome" ? "Outcome class" : "Yield (%)";
const algorithmFor = (target: ModelingTarget) => target === "outcome" ? "multinomial-logistic-regression" : "ridge-regression";
const jsonRecord = (value: unknown) => value && typeof value === "object" ? value as Record<string, unknown> : {};

export function ModelingPage({ project }: { project: Project }) {
  const queryClient = useQueryClient();
  const editable = project.id !== PUBLIC_PROJECT_ID && project.status === "active";
  const snapshotsQuery = useQuery({ queryKey: ["modeling-snapshots", project.id], queryFn: () => api.modelingSnapshots(project.id) });
  const runsQuery = useQuery({ queryKey: ["baseline-runs", project.id], queryFn: () => api.baselineRuns(project.id) });
  const snapshots = snapshotsQuery.data?.snapshots || [];
  const runs = runsQuery.data?.runs || [];
  const [target, setTarget] = useState<ModelingTarget>("yield-percent");
  const [cutoff, setCutoff] = useState(localDateTime());
  const [testFraction, setTestFraction] = useState(0.2);
  const [snapshotName, setSnapshotName] = useState(`${project.name} yield snapshot`);
  const [preview, setPreview] = useState<ModelingDataset | null>(null);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState("");
  const [readiness, setReadiness] = useState<BaselineReadiness | null>(null);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [runName, setRunName] = useState(`${project.name} baseline`);
  const [seed, setSeed] = useState(20260822);
  const [regularization, setRegularization] = useState(1);
  const [freezeConfirmed, setFreezeConfirmed] = useState(false);
  const [trainConfirmed, setTrainConfirmed] = useState(false);
  const [notice, setNotice] = useState("");
  const selectedSnapshotQuery = useQuery({ queryKey: ["modeling-snapshot", project.id, selectedSnapshotId], queryFn: () => api.modelingSnapshot(project.id, selectedSnapshotId), enabled: Boolean(selectedSnapshotId) });
  const selectedRunQuery = useQuery({ queryKey: ["baseline-run", project.id, selectedRunId], queryFn: () => api.baselineRun(project.id, selectedRunId), enabled: Boolean(selectedRunId) });
  const displayedDataset = preview || selectedSnapshotQuery.data?.snapshot || null;
  const selectedSnapshot = snapshots.find((snapshot) => snapshot.id === selectedSnapshotId) || null;
  const selectedRun = selectedRunQuery.data?.run || null;

  useEffect(() => { setPreview(null); setSelectedSnapshotId(""); setSelectedRunId(""); setReadiness(null); setNotice(""); }, [project.id]);
  useEffect(() => { setSnapshotName(`${project.name} ${target === "outcome" ? "outcome" : "yield"} snapshot`); setPreview(null); }, [project.name, target]);
  useEffect(() => { if (selectedSnapshot) { setRunName(`${project.name} ${selectedSnapshot.target === "outcome" ? "outcome" : "yield"} baseline`); setReadiness(null); setSelectedRunId(""); } }, [project.name, selectedSnapshotId]);

  const config = () => ({ target, informationCutoff: new Date(cutoff).toISOString(), splitStrategy: "temporal-grouped" as const, testFraction });
  const previewMutation = useMutation({ mutationFn: () => api.previewModelingDataset(project.id, config()), onSuccess: (next) => { setPreview(next); setSelectedSnapshotId(""); setNotice(next.metrics.includedCount ? `${next.metrics.includedCount} eligible row(s) ready for review.` : "No eligible row; inspect every exclusion reason below."); }, onError: (error) => setNotice(errorMessage(error)) });
  const freezeMutation = useMutation({ mutationFn: () => api.freezeModelingDataset(project.id, { name: snapshotName, ...config() }), onSuccess: async ({ snapshot }) => { setPreview(null); setSelectedSnapshotId(snapshot.id || ""); setFreezeConfirmed(false); await Promise.all([queryClient.invalidateQueries({ queryKey: ["modeling-snapshots", project.id] }), queryClient.invalidateQueries({ queryKey: ["project-state", project.id] })]); setNotice("The immutable modeling snapshot and exclusions were recorded."); }, onError: (error) => setNotice(errorMessage(error)) });
  const readinessMutation = useMutation({ mutationFn: (snapshotId: string) => api.baselineReadiness(project.id, snapshotId), onSuccess: ({ readiness: next }) => { setReadiness(next); setSelectedRunId(""); setNotice(next.ready ? "The immutable snapshot passed every Baseline ML gate." : `Training is blocked by ${next.blockers.length} check(s).`); }, onError: (error) => setNotice(errorMessage(error)) });
  const trainMutation = useMutation({ mutationFn: () => api.trainBaselineRun(project.id, { name: runName, snapshotId: selectedSnapshotId, algorithm: readiness!.algorithm, regularization, randomSeed: seed }), onSuccess: async ({ run }) => { setSelectedRunId(run.id); setTrainConfirmed(false); await queryClient.invalidateQueries({ queryKey: ["baseline-runs", project.id] }); setNotice("The immutable baseline Run, held-out evaluation, artifact and predictions were recorded."); }, onError: (error) => setNotice(errorMessage(error)) });

  const metrics = displayedDataset?.metrics;
  const primaryMetric = selectedRun ? baselinePrimaryMetric(selectedRun) : "--";
  const busy = snapshotsQuery.isLoading || runsQuery.isLoading;
  if (snapshotsQuery.isError || runsQuery.isError) return <div className="route-page"><div className="error-row"><TriangleAlert size={18} /> Modeling records could not be loaded.</div></div>;

  return <div className="route-page modeling-page"><header className="route-heading"><div><span className="page-kicker">Leakage-aware chemistry modeling</span><h1>Modeling Dataset & Baseline ML</h1><p>{project.name}</p></div><span className="status-badge status-approved"><LockKeyhole size={14} /> Researcher-triggered only</span></header>
    {notice && <div className="conversation-notice" role="status">{notice}</div>}
    {busy ? <div className="loading-row"><span className="spinner" /> Loading Modeling records</div> : <>
      <section className="workspace-section modeling-config"><div className="section-heading compact-heading"><div><div className="section-kicker"><BarChart3 size={15} /> Dataset contract</div><h2>Preview & Freeze</h2></div><span className="count-label">{snapshots.length} snapshots</span></div><div className="modeling-config-grid"><label className="field-group"><span>Snapshot name</span><input value={snapshotName} onChange={(event) => setSnapshotName(event.target.value)} /></label><label className="field-group"><span>Target</span><select value={target} onChange={(event) => setTarget(event.target.value as ModelingTarget)}><option value="yield-percent">Yield percent</option><option value="outcome">Outcome class</option></select></label><label className="field-group"><span>Information cutoff</span><input type="datetime-local" value={cutoff} onChange={(event) => { setCutoff(event.target.value); setPreview(null); }} /></label><label className="field-group"><span>Held-out fraction</span><select value={testFraction} onChange={(event) => { setTestFraction(Number(event.target.value)); setPreview(null); }}>{[0.1,0.2,0.25,0.3,0.4,0.5].map((value) => <option key={value} value={value}>{Math.round(value*100)}%</option>)}</select></label></div><div className="modeling-actions"><button className="button button-secondary" type="button" disabled={previewMutation.isPending} onClick={() => previewMutation.mutate()}><Eye size={15} /> Preview Rows</button><label className="researcher-confirmation"><input type="checkbox" checked={freezeConfirmed} onChange={(event) => setFreezeConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{freezeConfirmed && <Check size={14} />}</span><span>I reviewed this exact preview, cutoff, exclusions and split.</span></label><button className="button button-primary" type="button" disabled={!editable || !preview?.metrics.includedCount || !freezeConfirmed || freezeMutation.isPending} onClick={() => freezeMutation.mutate()}><Save size={15} /> Freeze Snapshot</button></div></section>
      <div className="modeling-metrics"><div><span>Frozen snapshots</span><strong>{snapshots.length}</strong></div><div><span>Eligible rows</span><strong>{metrics?.includedCount ?? "--"}</strong></div><div><span>Excluded rows</span><strong>{metrics?.excludedCount ?? "--"}</strong></div><div><span>Split status</span><strong>{metrics ? metrics.splitReady ? `${metrics.trainCount}/${metrics.testCount}` : "Train only" : "--"}</strong></div></div>
      <div className="modeling-dataset-layout"><section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><ShieldCheck size={15} /> Current review</div><h2>{preview ? "Unfrozen Preview" : selectedSnapshotId ? "Frozen Snapshot" : "Dataset Rows"}</h2></div><span className="record-id">{displayedDataset?.id || "NO SNAPSHOT"}</span></div><DatasetRows dataset={displayedDataset} /></section><section className="workspace-section"><div className="section-heading compact-heading"><div><div className="section-kicker"><LockKeyhole size={15} /> Immutable history</div><h2>Snapshots</h2></div></div><div className="modeling-snapshot-list">{snapshots.map((snapshot) => <article key={snapshot.id} className={selectedSnapshotId === snapshot.id ? "is-selected" : ""}><h3>{snapshot.name}</h3><p>{targetLabel(snapshot.target)} · cutoff {formatTime(snapshot.informationCutoff)}</p><span>{snapshot.metrics.includedCount} included · {snapshot.metrics.excludedCount} excluded · {snapshot.metrics.splitReady ? `${snapshot.metrics.trainCount}/${snapshot.metrics.testCount}` : "train only"}</span><div className="record-actions"><button className="button button-secondary" type="button" onClick={() => { setPreview(null); setSelectedSnapshotId(snapshot.id || ""); }}>Inspect</button><a className="button button-secondary" href={api.modelingSnapshotExportUrl(project.id, snapshot.id || "")} download><Download size={14} /> CSV</a></div></article>)}{!snapshots.length && <div className="ledger-empty">No frozen snapshot. Later Reaction corrections cannot change a frozen snapshot.</div>}</div></section></div>
      <section className="workspace-section baseline-panel"><div className="section-heading compact-heading"><div><div className="section-kicker"><Play size={15} /> Deterministic baseline</div><h2>Baseline Model Runs</h2></div><span className="count-label">{runs.length} completed</span></div><div className="baseline-config-grid"><label className="field-group"><span>Frozen snapshot</span><select value={selectedSnapshotId} onChange={(event) => { setPreview(null); setSelectedSnapshotId(event.target.value); }}><option value="">Select snapshot</option>{snapshots.map((snapshot) => <option key={snapshot.id} value={snapshot.id}>{snapshot.name} · {targetLabel(snapshot.target)}</option>)}</select></label><label className="field-group"><span>Algorithm</span><input value={selectedSnapshot ? label(algorithmFor(selectedSnapshot.target)) : "Select snapshot"} readOnly /></label><label className="field-group"><span>Run name</span><input value={runName} onChange={(event) => setRunName(event.target.value)} /></label><label className="field-group"><span>Random seed</span><input type="number" min="1" value={seed} onChange={(event) => setSeed(Number(event.target.value))} /></label><label className="field-group"><span>Regularization</span><input type="number" min="0.0001" max="100" step="0.0001" value={regularization} onChange={(event) => setRegularization(Number(event.target.value))} /></label><button className="button button-secondary" type="button" disabled={!selectedSnapshotId || readinessMutation.isPending} onClick={() => readinessMutation.mutate(selectedSnapshotId)}><RefreshCw size={15} /> Check Readiness</button></div>{readiness && <ReadinessPanel readiness={readiness} />}<div className="modeling-actions"><label className="researcher-confirmation"><input type="checkbox" checked={trainConfirmed} onChange={(event) => setTrainConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{trainConfirmed && <Check size={14} />}</span><span>I approve training only this immutable snapshot with this exact algorithm, seed and regularization.</span></label><button className="button button-primary" type="button" disabled={!editable || !readiness?.ready || !trainConfirmed || trainMutation.isPending} onClick={() => trainMutation.mutate()}><Play size={15} /> Train Baseline</button></div><div className="baseline-review-layout"><section><h3>Readiness & Evaluation</h3>{selectedRun ? <RunDetail run={selectedRun} /> : <div className="ledger-empty">{readiness ? `${readiness.blockers.length} blockers · ${readiness.warnings.length} warnings` : "Check one frozen snapshot before training."}</div>}</section><section><h3>Immutable Run History</h3><div className="baseline-run-list">{runs.map((run) => <button key={run.id} type="button" className={selectedRunId === run.id ? "is-selected" : ""} onClick={() => { setSelectedRunId(run.id); setSelectedSnapshotId(run.snapshotId); setReadiness(run.readiness); }}><strong>{run.name}</strong><span>{run.snapshotName} · {targetLabel(run.target)}</span><small>{baselinePrimaryMetric(run)} · seed {run.randomSeed} · {formatTime(run.createdAt)}</small></button>)}{!runs.length && <div className="ledger-empty">No immutable Baseline Run.</div>}</div></section></div><div className="modeling-metrics baseline-metrics"><div><span>Completed runs</span><strong>{runs.length}</strong></div><div><span>Selected target</span><strong>{selectedSnapshot ? targetLabel(selectedSnapshot.target) : "--"}</strong></div><div><span>Evaluation gate</span><strong>{readiness ? readiness.ready ? "Ready" : `${readiness.blockers.length} blocked` : "Unchecked"}</strong></div><div><span>Held-out result</span><strong>{primaryMetric}</strong></div></div></section>
    </>}
  </div>;
}

function DatasetRows({ dataset }: { dataset: ModelingDataset | null }) {
  if (!dataset) return <div className="ledger-empty">Choose a target and cutoff, preview every row and exclusion, then freeze explicitly.</div>;
  if (!dataset.rows.length) return <div className="ledger-empty">No Reaction row is available at this cutoff.</div>;
  return <div className="modeling-row-list">{dataset.rows.map((row) => <DatasetRow key={`${row.sourceReactionId}-${row.reactionRevisionNumber}`} row={row} />)}</div>;
}

function DatasetRow({ row }: { row: ModelingDatasetRow }) {
  const included = row.eligibilityStatus === "included";
  const details = included ? [row.partition === "test" ? "Test partition" : "Train partition", `Target: ${String(row.targetValue)}`, row.groupKey, String(row.features?.canonicalReactionSmiles || "")].filter(Boolean) : row.exclusionReasons.map((reason) => reason.message || reason.code);
  return <article className={included ? "is-included" : "is-excluded"}><div><strong>{row.reactionTitle || row.sourceReactionId}</strong><small>Revision {row.reactionRevisionNumber} · Evidence {row.sourceEvidenceTitle || row.sourceEvidenceId} · available {formatTime(row.reactionAvailableAt)}</small></div><span>{included ? "Included" : "Excluded"}</span><p>{details.join(" · ")}</p></article>;
}

function ReadinessPanel({ readiness }: { readiness: BaselineReadiness }) {
  return <div className={`baseline-readiness ${readiness.ready ? "is-ready" : "is-blocked"}`}><header><strong>{readiness.ready ? "Ready for baseline evaluation" : "Training is blocked"}</strong><span>{readiness.snapshotName} · {label(readiness.algorithm)} · {readiness.counts.train} train / {readiness.counts.test} test</span></header><div>{readiness.checks.map((check) => <article key={check.code} className={check.passed ? "is-passed" : "is-failed"}><span>{check.passed ? "OK" : "!"}</span><div><strong>{check.label}</strong><small>{check.detail}</small></div></article>)}</div>{readiness.warnings.map((warning) => <p key={warning.code}><strong>{warning.code}</strong> {warning.message}</p>)}</div>;
}

function baselinePrimaryMetric(run: BaselineModelRun) {
  const model = jsonRecord(jsonRecord(run.metrics).model);
  const test = jsonRecord(model.test);
  return run.target === "outcome" ? `${metric(test.accuracy)} accuracy` : `${metric(test.mae)} MAE`;
}

function RunDetail({ run }: { run: BaselineModelRun }) {
  const metrics = jsonRecord(run.metrics);
  const modelTest = jsonRecord(jsonRecord(metrics.model).test);
  const comparatorTest = jsonRecord(jsonRecord(metrics.comparator).test);
  const diagnostic = jsonRecord(jsonRecord(run.diagnostics).comparatorImprovement);
  const uncertaintyMetrics = jsonRecord(jsonRecord(run.uncertainty).metrics);
  const predictions = (run.predictions || []).filter((prediction) => prediction.partition === "test");
  return <div className="baseline-run-detail"><header><div><strong>{run.name}</strong><span>{run.snapshotName} · {label(run.algorithm)}</span></div><span>Completed</span></header><div className="baseline-metric-grid">{run.target === "outcome" ? <><span><small>Held-out accuracy</small><strong>{metric(modelTest.accuracy)}</strong></span><span><small>Held-out macro F1</small><strong>{metric(modelTest.macroF1)}</strong></span><span><small>Held-out log loss</small><strong>{metric(modelTest.logLoss)}</strong></span><span><small>Majority accuracy</small><strong>{metric(comparatorTest.accuracy)}</strong></span></> : <><span><small>Held-out MAE</small><strong>{metric(modelTest.mae)}</strong></span><span><small>Held-out RMSE</small><strong>{metric(modelTest.rmse)}</strong></span><span><small>Held-out R2</small><strong>{metric(modelTest.r2)}</strong></span><span><small>Mean baseline MAE</small><strong>{metric(comparatorTest.mae)}</strong></span></>}</div><div className="baseline-diagnostic"><strong>Comparator check</strong><span>{String(diagnostic.interpretation || "Comparator analysis unavailable.")}</span></div><div className="baseline-intervals">{Object.entries(uncertaintyMetrics).map(([name,value]) => { const interval=jsonRecord(value); return <span key={name}>{name.toUpperCase()}: {metric(interval.lower)} to {metric(interval.upper)}</span>; })}</div>{predictions.length > 0 && <div className="baseline-predictions"><header><span>Reaction</span><span>Observed</span><span>Predicted</span></header>{predictions.map((prediction,index) => <div key={String(prediction.sourceReactionId || index)}><span>{String(prediction.reactionTitle || prediction.sourceReactionId || "Reaction")}</span><span>{String(prediction.observed)}</span><span>{String(prediction.predicted)}</span></div>)}</div>}<details><summary>Model provenance</summary><div><span>Algorithm {run.algorithmVersion}</span><span>Features {run.featureProfile}</span><span>Protocol {run.evaluationProtocol}</span><span>Seed {run.randomSeed}</span></div></details></div>;
}
