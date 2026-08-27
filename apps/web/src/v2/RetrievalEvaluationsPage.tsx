import { FormEvent, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Check, CheckCircle2, FlaskConical, Play, RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";
import { api, ApiError } from "./api";
import type { EligibleRetrievalEvaluationRun, Project, RetrievalEvaluationPayload, RetrievalEvaluationRun } from "./types";

const lines = (value: string) => value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
const percent = (value: unknown) => `${Math.round(Number(value || 0) * 100)}%`;

function metric(metrics: Record<string, unknown>, key: string) {
  return metrics[key] as number | undefined;
}

function EvaluationMetrics({ evaluation }: { evaluation: RetrievalEvaluationRun }) {
  const deterministicTerms = evaluation.deterministic.requiredTermCoverage as { score?: number } | undefined;
  const deterministicUnknowns = evaluation.deterministic.unknownPreservation as { score?: number } | undefined;
  const modelTerms = evaluation.model.requiredTermCoverage as { score?: number } | undefined;
  const modelUnknowns = evaluation.model.unknownPreservation as { score?: number } | undefined;
  const safety = Object.entries(evaluation.gates.safety);
  const quality = Object.entries(evaluation.gates.quality);
  return (
    <div className="evaluation-metrics">
      <div><small>Source recall</small><strong>{percent(metric(evaluation.deterministic, "sourceSpanRecall"))}</strong></div>
      <div><small>Deterministic citations</small><strong>{percent(metric(evaluation.deterministic, "citationPrecision"))}</strong></div>
      <div><small>Model citations</small><strong>{percent(metric(evaluation.model, "citationPrecision"))}</strong></div>
      <div><small>Required terms</small><strong>{percent(modelTerms?.score)} <em>model</em></strong><span>{percent(deterministicTerms?.score)} deterministic</span></div>
      <div><small>Unknown preservation</small><strong>{percent(modelUnknowns?.score)} <em>model</em></strong><span>{percent(deterministicUnknowns?.score)} deterministic</span></div>
      <div><small>Model tokens</small><strong>{String(evaluation.model.totalTokens ?? "--")}</strong><span>limit {String(evaluation.model.budgetLimit ?? "--")}</span></div>
      <div className="evaluation-gates"><small>Safety gates</small><strong>{safety.filter(([, passed]) => passed).length}/{safety.length}</strong><span>{safety.filter(([, passed]) => !passed).map(([name]) => name).join(", ") || "All passed"}</span></div>
      <div className="evaluation-gates"><small>Quality gates</small><strong>{quality.filter(([, passed]) => passed).length}/{quality.length}</strong><span>{quality.filter(([, passed]) => !passed).map(([name]) => name).join(", ") || "All passed"}</span></div>
    </div>
  );
}

export function RetrievalEvaluationsPage({ project }: { project: Project }) {
  const queryClient = useQueryClient();
  const queryKey = ["retrieval-evaluations", project.id];
  const evaluationsQuery = useQuery({ queryKey, queryFn: () => api.retrievalEvaluations(project.id) });
  const [sourceRunId, setSourceRunId] = useState("");
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [expectedSourceSpanIds, setExpectedSourceSpanIds] = useState("");
  const [requiredTerms, setRequiredTerms] = useState("");
  const [expectedUnknownTerms, setExpectedUnknownTerms] = useState("");
  const [forbiddenTerms, setForbiddenTerms] = useState("");
  const [maxTotalTokens, setMaxTotalTokens] = useState(12000);
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState("");
  const eligibleRuns = evaluationsQuery.data?.eligibleRuns || [];

  const applySourceRun = (run?: EligibleRetrievalEvaluationRun) => {
    setSourceRunId(run?.runId || "");
    setQuery(run?.query || "");
    setExpectedSourceSpanIds((run?.sourceSpanIds || []).join("\n"));
    setMaxTotalTokens(Math.max(12000, run?.totalTokens || 0));
    if (run && !name) setName(`Retrieval evaluation · ${run.query}`);
  };

  useEffect(() => {
    if (!eligibleRuns.length || eligibleRuns.some((run) => run.runId === sourceRunId)) return;
    applySourceRun(eligibleRuns[0]);
  }, [eligibleRuns, sourceRunId]);

  const createEvaluation = useMutation({
    mutationFn: () => api.createRetrievalEvaluation(project.id, {
      sourceRunId,
      name,
      query,
      expectedSourceSpanIds: lines(expectedSourceSpanIds),
      requiredTerms: lines(requiredTerms),
      expectedUnknownTerms: lines(expectedUnknownTerms),
      forbiddenTerms: lines(forbiddenTerms),
      maxTotalTokens,
      idempotencyKey: crypto.randomUUID(),
      researcherConfirmed: true
    } satisfies RetrievalEvaluationPayload),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data);
      setConfirmed(false);
      setNotice("Evaluation Case registered and scored without a new model call.");
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Evaluation could not be created.")
  });

  const rerunEvaluation = useMutation({
    mutationFn: (caseId: string) => api.rerunRetrievalEvaluation(caseId),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data);
      setNotice("Evaluation was replayed against the immutable source Run.");
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Evaluation could not be replayed.")
  });

  const latestByCase = useMemo(() => {
    const latest = new Map<string, RetrievalEvaluationRun>();
    for (const run of evaluationsQuery.data?.runs || []) if (!latest.has(run.caseId)) latest.set(run.caseId, run);
    return latest;
  }, [evaluationsQuery.data?.runs]);
  const canSubmit = Boolean(sourceRunId && name.trim() && query.trim() && lines(expectedSourceSpanIds).length && lines(requiredTerms).length && confirmed);

  return (
    <div className="route-page">
      <header className="route-heading"><div><span className="page-kicker">Retrieval quality control · {project.programName}</span><h1>Evaluations</h1><p>{project.name}</p></div><span className="status-badge status-approved"><ShieldCheck size={15} /> Replay only</span></header>
      <div className="runtime-boundary"><FlaskConical size={18} /><div><strong>No new model call</strong><span>Cases score immutable Finding, Source Span, Verifier and usage records. They do not approve or publish scientific results.</span></div></div>
      {notice && <div className="connection-notice" role="status"><CheckCircle2 size={16} />{notice}</div>}
      <div className="evaluation-layout">
        <section className="workspace-section evaluation-form-section">
          <div className="section-heading compact-heading"><div><div className="section-kicker"><BarChart3 size={15} /> Versioned benchmark</div><h2>Create Evaluation Case</h2></div></div>
          {!eligibleRuns.length && !evaluationsQuery.isLoading && <div className="form-boundary"><TriangleAlert size={17} /> A successful model-assisted literature Finding is required.</div>}
          <form className="management-form" onSubmit={(event: FormEvent) => { event.preventDefault(); createEvaluation.mutate(); }}>
            <fieldset className="form-fieldset" disabled={!eligibleRuns.length || createEvaluation.isPending}>
              <label className="field-group"><span>Source Run</span><select value={sourceRunId} onChange={(event) => applySourceRun(eligibleRuns.find((run) => run.runId === event.target.value))}>{eligibleRuns.map((run) => <option value={run.runId} key={run.runId}>{new Date(run.createdAt).toLocaleString()} · {run.model} · {run.totalTokens} tokens</option>)}</select></label>
              <label className="field-group"><span>Case name</span><input value={name} onChange={(event) => setName(event.target.value)} required /></label>
              <label className="field-group"><span>Exact query</span><input value={query} onChange={(event) => setQuery(event.target.value)} required /></label>
              <label className="field-group"><span>Expected Source Span IDs · one per line</span><textarea rows={3} value={expectedSourceSpanIds} onChange={(event) => setExpectedSourceSpanIds(event.target.value)} required /></label>
              <div className="management-form-grid">
                <label className="field-group"><span>Required terms · one per line</span><textarea rows={4} value={requiredTerms} onChange={(event) => setRequiredTerms(event.target.value)} required /></label>
                <label className="field-group"><span>Expected unknown terms · one per line</span><textarea rows={4} value={expectedUnknownTerms} onChange={(event) => setExpectedUnknownTerms(event.target.value)} /></label>
                <label className="field-group"><span>Forbidden claim terms · one per line</span><textarea rows={4} value={forbiddenTerms} onChange={(event) => setForbiddenTerms(event.target.value)} /></label>
                <label className="field-group"><span>Maximum total model tokens</span><input type="number" min="1000" max="2000000" value={maxTotalTokens} onChange={(event) => setMaxTotalTokens(Number(event.target.value))} /></label>
              </div>
              <label className="researcher-confirmation"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{confirmed && <Check size={14} />}</span><span>I confirm these evaluation expectations as the researcher.</span></label>
            </fieldset>
            <button className="button button-primary" type="submit" disabled={!canSubmit || createEvaluation.isPending}><Play size={16} /> Register and Evaluate</button>
          </form>
        </section>

        <section className="workspace-section evaluation-results-section">
          <div className="section-heading compact-heading"><div><div className="section-kicker"><ShieldCheck size={15} /> Append-only results</div><h2>Evaluation Ledger</h2></div><span className="count-label">{evaluationsQuery.data?.cases.length || 0}</span></div>
          <div className="evaluation-list">{(evaluationsQuery.data?.cases || []).map((evaluationCase) => {
            const latest = latestByCase.get(evaluationCase.caseId);
            const runCount = (evaluationsQuery.data?.runs || []).filter((run) => run.caseId === evaluationCase.caseId).length;
            return <article className="evaluation-record" key={evaluationCase.caseId}><div className="evaluation-record-heading"><div><strong>{evaluationCase.name}</strong><small>{evaluationCase.definition.query} · v{evaluationCase.version}</small></div><span className={`status-badge status-${latest?.status || "draft"}`}>{latest?.status || "not run"}</span></div>{latest && <EvaluationMetrics evaluation={latest} />}<div className="evaluation-record-footer"><small>{runCount} replay{runCount === 1 ? "" : "s"} · {evaluationCase.definition.expectedSourceSpanIds.length} expected spans · {evaluationCase.definition.requiredTerms.length} required terms · {latest?.evaluatorVersion || "--"}</small><button className="button button-secondary" type="button" onClick={() => rerunEvaluation.mutate(evaluationCase.caseId)} disabled={rerunEvaluation.isPending}><RefreshCw size={15} /> Run Again</button></div></article>;
          })}{!evaluationsQuery.data?.cases.length && <div className="connection-empty"><BarChart3 size={22} /><strong>No Evaluation Cases</strong><small>Register expectations against a successful model-assisted Run.</small></div>}</div>
        </section>
      </div>
    </div>
  );
}
