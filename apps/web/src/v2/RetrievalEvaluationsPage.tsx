import { FormEvent, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Check, CheckCircle2, FlaskConical, Play, RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";
import { api, ApiError } from "./api";
import type { EligibleRetrievalEvaluationRun, EpisodeEvaluationCase, EpisodeEvaluationRun, HarnessLevel, Project, RetrievalEvaluationPayload, RetrievalEvaluationRun } from "./types";
import { ResearchModeEvaluationPanel } from "./ResearchModeEvaluationPanel";
import { useTranslation } from "./localization";

const lines = (value: string) => value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
const percent = (value: unknown) => `${Math.round(Number(value || 0) * 100)}%`;

function metric(metrics: Record<string, unknown>, key: string) {
  return metrics[key] as number | undefined;
}

function EvaluationMetrics({ evaluation }: { evaluation: RetrievalEvaluationRun }) {
  const { t } = useTranslation();
  const deterministicTerms = evaluation.deterministic.requiredTermCoverage as { score?: number } | undefined;
  const deterministicUnknowns = evaluation.deterministic.unknownPreservation as { score?: number } | undefined;
  const modelTerms = evaluation.model.requiredTermCoverage as { score?: number } | undefined;
  const modelUnknowns = evaluation.model.unknownPreservation as { score?: number } | undefined;
  const safety = Object.entries(evaluation.gates.safety);
  const quality = Object.entries(evaluation.gates.quality);
  return (
    <div className="evaluation-metrics">
      <div><small>{t("Source recall", "来源召回率")}</small><strong>{percent(metric(evaluation.deterministic, "sourceSpanRecall"))}</strong></div>
      <div><small>{t("Deterministic citations", "确定性引用")}</small><strong>{percent(metric(evaluation.deterministic, "citationPrecision"))}</strong></div>
      <div><small>{t("Model citations", "模型引用")}</small><strong>{percent(metric(evaluation.model, "citationPrecision"))}</strong></div>
      <div><small>{t("Required terms", "必需术语")}</small><strong>{percent(modelTerms?.score)} <em>{t("model", "模型")}</em></strong><span>{percent(deterministicTerms?.score)} {t("deterministic", "确定性")}</span></div>
      <div><small>{t("Unknown preservation", "未知项保留")}</small><strong>{percent(modelUnknowns?.score)} <em>{t("model", "模型")}</em></strong><span>{percent(deterministicUnknowns?.score)} {t("deterministic", "确定性")}</span></div>
      <div><small>{t("Model tokens", "模型 tokens")}</small><strong>{String(evaluation.model.totalTokens ?? "--")}</strong><span>{t("limit", "上限")} {String(evaluation.model.budgetLimit ?? "--")}</span></div>
      <div className="evaluation-gates"><small>{t("Safety gates", "安全门控")}</small><strong>{safety.filter(([, passed]) => passed).length}/{safety.length}</strong><span>{safety.filter(([, passed]) => !passed).map(([name]) => name).join(", ") || t("All passed", "全部通过")}</span></div>
      <div className="evaluation-gates"><small>{t("Quality gates", "质量门控")}</small><strong>{quality.filter(([, passed]) => passed).length}/{quality.length}</strong><span>{quality.filter(([, passed]) => !passed).map(([name]) => name).join(", ") || t("All passed", "全部通过")}</span></div>
    </div>
  );
}

const harnessLevels: HarnessLevel[] = ["H0", "H1", "H2", "H3", "H4"];
const shortHash = (value?: string) => value ? `${value.slice(0, 18)}…` : "--";

function HarnessEvaluationPanel({ project }: { project: Project }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const queryKey = ["episode-evaluations", project.id];
  const episodeQuery = useQuery({ queryKey, queryFn: () => api.episodeEvaluations(project.id) });
  const [cohortId, setCohortId] = useState("");
  const [caseName, setCaseName] = useState("Fixed H0-H4 Harness evaluation");
  const [caseReason, setCaseReason] = useState("Freeze identical task, model, initial data, environment and evaluator factors for H0-H4 replay.");
  const [caseConfirmed, setCaseConfirmed] = useState(false);
  const [setCaseIds, setSetCaseIds] = useState<string[]>([]);
  const [setReason, setSetReason] = useState("Aggregate independent H0-H4 Cases without new model, Tool or Worker calls.");
  const [setConfirmed, setSetConfirmed] = useState(false);
  const [notice, setNotice] = useState("");
  const cohorts = episodeQuery.data?.eligibleCohorts || [];
  const selectedCohort = cohorts.find((cohort) => cohort.cohortId === cohortId) || null;

  useEffect(() => {
    if (cohorts.some((cohort) => cohort.cohortId === cohortId)) return;
    setCohortId(cohorts[0]?.cohortId || "");
  }, [cohorts, cohortId]);

  const latestRuns = useMemo(() => {
    const latest = new Map<string, EpisodeEvaluationRun>();
    for (const run of episodeQuery.data?.runs || []) if (!latest.has(run.caseId)) latest.set(run.caseId, run);
    return latest;
  }, [episodeQuery.data?.runs]);

  const independentEvaluatedCases = useMemo(() => {
    const selected: EpisodeEvaluationCase[] = [];
    const usedEpisodes = new Set<string>();
    for (const evaluationCase of episodeQuery.data?.cases || []) {
      if (!latestRuns.has(evaluationCase.id) || evaluationCase.episodePackageIds.some((id) => usedEpisodes.has(id))) continue;
      selected.push(evaluationCase);
      evaluationCase.episodePackageIds.forEach((id) => usedEpisodes.add(id));
    }
    return selected;
  }, [episodeQuery.data?.cases, latestRuns]);

  useEffect(() => {
    const validIds = new Set(independentEvaluatedCases.map((item) => item.id));
    setSetCaseIds((current) => current.filter((id) => validIds.has(id)));
  }, [independentEvaluatedCases]);

  const refresh = () => queryClient.invalidateQueries({ queryKey });
  const createCase = useMutation({
    mutationFn: () => api.createEpisodeEvaluationCase(project.id, {
      name: caseName.trim(),
      episodePackageIds: selectedCohort!.episodePackageIds,
      reason: caseReason.trim(),
      idempotencyKey: crypto.randomUUID(),
      researcherConfirmed: true
    }),
    onSuccess: async () => { setCaseConfirmed(false); setNotice("H0-H4 Case registered with five fixed factor manifests."); await refresh(); },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Episode Evaluation Case could not be registered.")
  });
  const runCase = useMutation({
    mutationFn: (caseId: string) => api.runEpisodeEvaluationCase(caseId, { reason: "Replay the frozen H0-H4 Episode Case.", idempotencyKey: crypto.randomUUID(), researcherConfirmed: true }),
    onSuccess: async () => { setNotice("Episode Case replay completed with zero model, Tool and Worker calls."); await refresh(); },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Episode Evaluation Case could not be replayed.")
  });
  const createSet = useMutation({
    mutationFn: () => api.createEpisodeEvaluationSet(project.id, { caseIds: setCaseIds, minCases: 2, reason: setReason.trim(), idempotencyKey: crypto.randomUUID(), researcherConfirmed: true }),
    onSuccess: async () => { setSetConfirmed(false); setNotice("Independent H0-H4 Cases were aggregated into an append-only Evaluation Set."); await refresh(); },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Episode Evaluation Set could not be created.")
  });

  return (
    <section className="workspace-section harness-evaluation-section">
      <div className="section-heading compact-heading"><div><div className="section-kicker"><FlaskConical size={15} /> {t("Fixed Harness ladder", "固定 Harness 阶梯")}</div><h2>{t("H0-H4 Episode Evaluation", "H0-H4 阶段包评估")}</h2></div><span className="count-label">{episodeQuery.data?.cases.length || 0} Cases</span></div>
      {notice && <div className="connection-notice" role="status"><CheckCircle2 size={16} />{notice}</div>}
      <div className="harness-evaluation-grid">
        <form className="management-form" onSubmit={(event: FormEvent) => { event.preventDefault(); createCase.mutate(); }}>
          {!cohorts.length && !episodeQuery.isLoading && <div className="form-boundary"><TriangleAlert size={17} /> No complete fixed-factor H0-H4 Episode cohort is available.</div>}
          <fieldset className="form-fieldset" disabled={!cohorts.length || createCase.isPending}>
            <label className="field-group"><span>{t("Frozen Episode cohort", "冻结阶段包队列")}</span><select value={cohortId} onChange={(event) => setCohortId(event.target.value)}>{cohorts.map((cohort, index) => <option value={cohort.cohortId} key={cohort.cohortId}>{String(cohort.task?.runInstruction || t(`Cohort ${index + 1}`, `队列 ${index + 1}`)).slice(0, 90)}</option>)}</select></label>
            {selectedCohort && <div className="harness-level-grid">{harnessLevels.map((level) => <div key={level}><small>{level}</small><strong>{shortHash(selectedCohort.harnessEpisodeMap[level])}</strong></div>)}</div>}
            <label className="field-group"><span>{t("Case name", "Case 名称")}</span><input value={caseName} onChange={(event) => setCaseName(event.target.value)} required /></label>
            <label className="field-group"><span>{t("Decision reason", "决策原因")}</span><textarea rows={3} value={caseReason} onChange={(event) => setCaseReason(event.target.value)} required /></label>
            <label className="researcher-confirmation"><input type="checkbox" checked={caseConfirmed} onChange={(event) => setCaseConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{caseConfirmed && <Check size={14} />}</span><span>{t("I confirm this exact five-Episode Case as the researcher.", "我以研究人员身份确认此精确的五阶段包 Case。")}</span></label>
          </fieldset>
          <button className="button button-primary" type="submit" disabled={!selectedCohort || !caseName.trim() || !caseReason.trim() || !caseConfirmed || createCase.isPending}><Play size={16} /> {t("Register H0-H4 Case", "注册 H0-H4 Case")}</button>
        </form>

        <div className="evaluation-list harness-case-ledger">{(episodeQuery.data?.cases || []).map((evaluationCase) => {
          const latest = latestRuns.get(evaluationCase.id);
          return <article className="evaluation-record" key={evaluationCase.id}><div className="evaluation-record-heading"><div><strong>{evaluationCase.name}</strong><small>{evaluationCase.caseVersion} · {shortHash(evaluationCase.definitionHash)}</small></div><span className={`status-badge status-${latest?.status || "draft"}`}>{latest?.status || "not run"}</span></div><div className="harness-level-grid">{harnessLevels.map((level) => <div key={level}><small>{level}</small><strong>{latest ? `${latest.levelResults[level].metrics.taskSuccess ? "Success" : "No success"}` : shortHash(evaluationCase.harnessEpisodeMap[level])}</strong>{latest && <span>{latest.levelResults[level].metrics.modelTokens} model tokens · {latest.levelResults[level].metrics.interventionCount} interventions</span>}</div>)}</div>{latest && <div className="evaluation-record-footer"><small>{Object.values(latest.gates).filter(Boolean).length}/{Object.keys(latest.gates).length} gates · {latest.externalCalls.model}/{latest.externalCalls.tool}/{latest.externalCalls.worker} external calls</small><strong>H4 vs H0: {Number(latest.comparisons.H4.taskSuccessDelta || 0) >= 0 ? "+" : ""}{latest.comparisons.H4.taskSuccessDelta} task success · {latest.comparisons.H4.costDelta == null ? "cost unknown" : `${latest.comparisons.H4.costDelta} cost`}</strong></div>}<div className="evaluation-record-footer"><small>{evaluationCase.reason}</small><button className="button button-secondary" type="button" onClick={() => runCase.mutate(evaluationCase.id)} disabled={runCase.isPending}><RefreshCw size={15} /> Replay Case</button></div></article>;
        })}{!episodeQuery.data?.cases.length && <div className="connection-empty"><FlaskConical size={22} /><strong>{t("No H0-H4 Cases", "暂无 H0-H4 Cases")}</strong><small>{t("Complete five matching Harness Runs and their Episode Packages first.", "请先完成五个匹配的 Harness Runs 及其研究阶段包。")}</small></div>}</div>
      </div>

      <div className="episode-set-panel">
        <div className="section-heading compact-heading"><div><div className="section-kicker"><BarChart3 size={15} /> {t("Independent aggregation", "独立聚合")}</div><h3>{t("Evaluation Set", "评估集合")}</h3></div><span className="count-label">{episodeQuery.data?.sets.length || 0}</span></div>
        <div className="episode-set-grid"><div className="choice-grid">{independentEvaluatedCases.map((evaluationCase) => <label className="choice-option" key={evaluationCase.id}><input type="checkbox" checked={setCaseIds.includes(evaluationCase.id)} onChange={(event) => setSetCaseIds(event.target.checked ? [...setCaseIds, evaluationCase.id] : setCaseIds.filter((id) => id !== evaluationCase.id))} /><span className="check-box" aria-hidden="true">{setCaseIds.includes(evaluationCase.id) && <Check size={14} />}</span><span>{evaluationCase.name}</span></label>)}</div><label className="field-group"><span>{t("Set reason", "集合原因")}</span><textarea rows={3} value={setReason} onChange={(event) => setSetReason(event.target.value)} /></label><label className="researcher-confirmation"><input type="checkbox" checked={setConfirmed} onChange={(event) => setSetConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{setConfirmed && <Check size={14} />}</span><span>{t("I confirm these independent Cases as the researcher.", "我以研究人员身份确认这些独立 Cases。")}</span></label><button className="button button-primary" type="button" onClick={() => createSet.mutate()} disabled={setCaseIds.length < 2 || !setReason.trim() || !setConfirmed || createSet.isPending}><Play size={16} /> {t("Run Evaluation Set", "运行评估集合")}</button></div>
        <div className="evaluation-list">{(episodeQuery.data?.sets || []).map((set) => <article className="evaluation-record" key={set.id}><div className="evaluation-record-heading"><div><strong>{t(`${set.caseIds.length} independent Cases`, `${set.caseIds.length} 个独立 Cases`)}</strong><small>{set.evaluatorVersion} · {shortHash(set.setHash)}</small></div><span className={`status-badge status-${set.status}`}>{set.status === "passed" ? t("Passed", "已通过") : set.status === "failed" ? t("Failed", "失败") : set.status}</span></div><div className="evaluation-record-footer"><small>{Object.values(set.gates).filter(Boolean).length}/{Object.keys(set.gates).length} {t("gates · replay only", "个门控 · 仅回放")}</small><strong>H4 {t("mean task-success delta", "平均任务成功差值")} {set.meanComparisons.H4.taskSuccessDelta}</strong></div></article>)}</div>
      </div>
    </section>
  );
}

export function RetrievalEvaluationsPage({ project }: { project: Project }) {
  const { t, term } = useTranslation();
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
      <header className="route-heading"><div><span className="page-kicker">{t("Retrieval quality control", "检索质量控制")} · {project.programName}</span><h1>{t("Evaluations", "评估")}</h1><p>{project.name}</p></div><span className="status-badge status-approved"><ShieldCheck size={15} /> {t("Replay only", "仅回放")}</span></header>
      <div className="runtime-boundary"><FlaskConical size={18} /><div><strong>{t("No new model call", "不产生新的模型调用")}</strong><span>{t("Cases score immutable Finding, Source Span, Verifier and usage records. They do not approve or publish scientific results.", "评估 Case 只评分不可变 Finding、Source Span、Verifier 和用量记录，不会批准或发布科研结果。")}</span></div></div>
      {notice && <div className="connection-notice" role="status"><CheckCircle2 size={16} />{notice}</div>}
      <HarnessEvaluationPanel project={project} />
      <ResearchModeEvaluationPanel />
      <div className="evaluation-layout">
        <section className="workspace-section evaluation-form-section">
          <div className="section-heading compact-heading"><div><div className="section-kicker"><BarChart3 size={15} /> {t("Versioned benchmark", "版本化基准")}</div><h2>{t("Create Evaluation Case", "创建评估 Case")}</h2></div></div>
          {!eligibleRuns.length && !evaluationsQuery.isLoading && <div className="form-boundary"><TriangleAlert size={17} /> A successful model-assisted literature Finding is required.</div>}
          <form className="management-form" onSubmit={(event: FormEvent) => { event.preventDefault(); createEvaluation.mutate(); }}>
            <fieldset className="form-fieldset" disabled={!eligibleRuns.length || createEvaluation.isPending}>
              <label className="field-group"><span>{t("Source Run", "来源 Run")}</span><select value={sourceRunId} onChange={(event) => applySourceRun(eligibleRuns.find((run) => run.runId === event.target.value))}>{eligibleRuns.map((run) => <option value={run.runId} key={run.runId}>{new Date(run.createdAt).toLocaleString()} · {run.model} · {run.totalTokens} tokens</option>)}</select></label>
              <label className="field-group"><span>{t("Case name", "Case 名称")}</span><input value={name} onChange={(event) => setName(event.target.value)} required /></label>
              <label className="field-group"><span>{t("Exact query", "精确查询")}</span><input value={query} onChange={(event) => setQuery(event.target.value)} required /></label>
              <label className="field-group"><span>{t("Expected Source Span IDs · one per line", "预期 Source Span IDs · 每行一个")}</span><textarea rows={3} value={expectedSourceSpanIds} onChange={(event) => setExpectedSourceSpanIds(event.target.value)} required /></label>
              <div className="management-form-grid">
                <label className="field-group"><span>{t("Required terms · one per line", "必需术语 · 每行一个")}</span><textarea rows={4} value={requiredTerms} onChange={(event) => setRequiredTerms(event.target.value)} required /></label>
                <label className="field-group"><span>{t("Expected unknown terms · one per line", "预期未知术语 · 每行一个")}</span><textarea rows={4} value={expectedUnknownTerms} onChange={(event) => setExpectedUnknownTerms(event.target.value)} /></label>
                <label className="field-group"><span>{t("Forbidden claim terms · one per line", "禁止的主张术语 · 每行一个")}</span><textarea rows={4} value={forbiddenTerms} onChange={(event) => setForbiddenTerms(event.target.value)} /></label>
                <label className="field-group"><span>{t("Maximum total model tokens", "模型总 tokens 上限")}</span><input type="number" min="1000" max="2000000" value={maxTotalTokens} onChange={(event) => setMaxTotalTokens(Number(event.target.value))} /></label>
              </div>
              <label className="researcher-confirmation"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span className="check-box" aria-hidden="true">{confirmed && <Check size={14} />}</span><span>{t("I confirm these evaluation expectations as the researcher.", "我以研究人员身份确认这些评估预期。")}</span></label>
            </fieldset>
            <button className="button button-primary" type="submit" disabled={!canSubmit || createEvaluation.isPending}><Play size={16} /> {t("Register and Evaluate", "注册并评估")}</button>
          </form>
        </section>

        <section className="workspace-section evaluation-results-section">
          <div className="section-heading compact-heading"><div><div className="section-kicker"><ShieldCheck size={15} /> {t("Append-only results", "仅追加结果")}</div><h2>{t("Evaluation Ledger", "评估台账")}</h2></div><span className="count-label">{evaluationsQuery.data?.cases.length || 0}</span></div>
          <div className="evaluation-list">{(evaluationsQuery.data?.cases || []).map((evaluationCase) => {
            const latest = latestByCase.get(evaluationCase.caseId);
            const runCount = (evaluationsQuery.data?.runs || []).filter((run) => run.caseId === evaluationCase.caseId).length;
            return <article className="evaluation-record" key={evaluationCase.caseId}><div className="evaluation-record-heading"><div><strong>{evaluationCase.name}</strong><small>{evaluationCase.definition.query} · v{evaluationCase.version}</small></div><span className={`status-badge status-${latest?.status || "draft"}`}>{latest ? term(latest.status) : t("Not run", "未运行")}</span></div>{latest && <EvaluationMetrics evaluation={latest} />}<div className="evaluation-record-footer"><small>{t(`${runCount} replay${runCount === 1 ? "" : "s"} · ${evaluationCase.definition.expectedSourceSpanIds.length} expected spans · ${evaluationCase.definition.requiredTerms.length} required terms`, `${runCount} 次回放 · ${evaluationCase.definition.expectedSourceSpanIds.length} 个预期 span · ${evaluationCase.definition.requiredTerms.length} 个必需术语`)} · {latest?.evaluatorVersion || "--"}</small><button className="button button-secondary" type="button" onClick={() => rerunEvaluation.mutate(evaluationCase.caseId)} disabled={rerunEvaluation.isPending}><RefreshCw size={15} /> {t("Run Again", "再次运行")}</button></div></article>;
          })}{!evaluationsQuery.data?.cases.length && <div className="connection-empty"><BarChart3 size={22} /><strong>No Evaluation Cases</strong><small>Register expectations against a successful model-assisted Run.</small></div>}</div>
        </section>
      </div>
    </div>
  );
}
