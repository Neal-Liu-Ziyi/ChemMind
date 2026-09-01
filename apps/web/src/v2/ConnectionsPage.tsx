import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRightLeft,
  Check,
  CheckCircle2,
  FileInput,
  GitBranch,
  Link2,
  Network,
  Plus,
  ShieldCheck,
  TriangleAlert,
  X
} from "lucide-react";
import { api, ApiError } from "./api";
import type {
  AvailableInheritedRecord,
  ConnectionsResponse,
  InheritedRecordType,
  KnowledgeReturnAction,
  KnowledgeReturnPayload,
  KnowledgeReturnTargetType,
  Project,
  ProjectRelation,
  ProjectRelationshipType
} from "./types";
import { useTranslation } from "./localization";

type ConnectionDialog = "create" | "end" | "return" | null;

const relationshipOptions: Array<{ value: ProjectRelationshipType; label: string }> = [
  { value: "parent", label: "Parent of current Project" },
  { value: "child", label: "Child of current Project" },
  { value: "follow-up", label: "Current Project follows selected Project" },
  { value: "parallel", label: "Parallel Project" }
];

const recordLabels: Record<InheritedRecordType, string> = {
  evidence: "Evidence",
  hypothesis: "Hypothesis",
  reaction: "Reaction"
};

const recordKey = (record: AvailableInheritedRecord) => `${record.recordType}:${record.recordId}`;

function formatTime(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })
    .format(new Date(value));
}

function relationLabel(relation: ProjectRelation) {
  if (relation.relationshipType === "parent") return "Parent Project";
  if (relation.relationshipType === "child") return "Child Project";
  if (relation.relationshipType === "parallel") return "Parallel Project";
  return relation.direction === "follows" ? "Follows" : "Continued By";
}

function DialogFrame({ title, kicker, busy, onClose, children, actions }: {
  title: string;
  kicker: string;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) onClose();
    }}>
      <section className="confirmation-dialog connection-dialog" role="dialog" aria-modal="true" aria-labelledby="connection-dialog-title">
        <div className="dialog-heading">
          <div><span className="section-kicker">{kicker}</span><h2 id="connection-dialog-title">{title}</h2></div>
          <button className="icon-button dialog-close" type="button" onClick={onClose} disabled={busy} title="Close dialog" aria-label="Close dialog"><X size={18} /></button>
        </div>
        <div className="dialog-content connection-dialog-content">{children}</div>
        <div className="dialog-actions">{actions}</div>
      </section>
    </div>
  );
}

export function ConnectionsPage({ project }: { project: Project }) {
  const { t, term } = useTranslation();
  const queryClient = useQueryClient();
  const queryKey = ["connections", project.id];
  const connectionsQuery = useQuery({ queryKey, queryFn: () => api.connections(project.id) });
  const data = connectionsQuery.data;
  const [dialog, setDialog] = useState<ConnectionDialog>(null);
  const [notice, setNotice] = useState("");
  const [dialogError, setDialogError] = useState("");
  const [relationForm, setRelationForm] = useState({
    relatedProjectId: "",
    relationshipType: "follow-up" as ProjectRelationshipType,
    selectedRecords: [] as string[],
    inheritanceRationale: ""
  });
  const [endTarget, setEndTarget] = useState<ProjectRelation | null>(null);
  const [endReason, setEndReason] = useState("");
  const [returnForm, setReturnForm] = useState({
    evidenceId: "",
    title: "",
    summary: "",
    targetType: "program" as KnowledgeReturnTargetType,
    targetId: "",
    action: "none" as KnowledgeReturnAction,
    researcherConfirmed: false
  });

  useEffect(() => {
    setDialog(null);
    setNotice("");
    setDialogError("");
  }, [project.id]);

  useEffect(() => {
    if (!dialog) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDialog(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [dialog]);

  const candidateProjects = useMemo(
    () => (data?.availableProjects || []).filter((item) => !item.alreadyConnected),
    [data?.availableProjects]
  );
  const candidateRecords = useMemo(
    () => (data?.availableRecords || []).filter(
      (record) => record.sourceProjectId === relationForm.relatedProjectId
    ),
    [data?.availableRecords, relationForm.relatedProjectId]
  );
  const selectedEvidence = data?.availableResults.find((item) => item.id === returnForm.evidenceId);
  const returnTargets = returnForm.targetType === "landscape-claim"
    ? data?.landscapeTargets || []
    : returnForm.targetType === "opportunity"
      ? data?.opportunityTargets || []
      : [];

  const updateData = async (next: ConnectionsResponse) => {
    queryClient.setQueryData(queryKey, next);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["projects"] }),
      queryClient.invalidateQueries({ queryKey: ["programs"] })
    ]);
  };

  const createRelation = useMutation({
    mutationFn: () => {
      const selected = candidateRecords.filter((record) =>
        relationForm.selectedRecords.includes(recordKey(record))
      );
      return api.createConnection(project.id, {
        relatedProjectId: relationForm.relatedProjectId,
        relationshipType: relationForm.relationshipType,
        inheritedRecords: selected.map((record) => ({
          recordType: record.recordType,
          recordId: record.recordId,
          ...(record.recordType === "hypothesis" && record.sourceVersion
            ? { sourceVersion: record.sourceVersion }
            : {})
        })),
        inheritanceRationale: relationForm.inheritanceRationale
      });
    },
    onSuccess: async (next) => {
      await updateData(next);
      setDialog(null);
      setDialogError("");
      setNotice("Project relationship recorded.");
    },
    onError: (error) => setDialogError(
      error instanceof ApiError ? error.message : "Project relationship could not be recorded."
    )
  });

  const endRelation = useMutation({
    mutationFn: () => api.endConnection(project.id, endTarget!.id, endReason),
    onSuccess: async (next) => {
      await updateData(next);
      setDialog(null);
      setEndTarget(null);
      setEndReason("");
      setDialogError("");
      setNotice("Relationship ended. Inherited provenance was retained.");
    },
    onError: (error) => setDialogError(
      error instanceof ApiError ? error.message : "Relationship could not be ended."
    )
  });

  const returnKnowledge = useMutation({
    mutationFn: () => {
      const payload: KnowledgeReturnPayload = {
        evidenceId: returnForm.evidenceId,
        targetType: returnForm.targetType,
        targetId: returnForm.targetType === "program" ? null : returnForm.targetId,
        action: returnForm.action,
        title: returnForm.title,
        summary: returnForm.summary,
        researcherConfirmed: true
      };
      return api.returnKnowledge(project.id, payload);
    },
    onSuccess: async (next) => {
      await updateData(next);
      setDialog(null);
      setDialogError("");
      setNotice("Observed result returned to the Program.");
    },
    onError: (error) => setDialogError(
      error instanceof ApiError ? error.message : "Knowledge could not be returned."
    )
  });

  const openCreateDialog = () => {
    const candidate = candidateProjects[0];
    if (!candidate) return;
    setRelationForm({
      relatedProjectId: candidate.id,
      relationshipType: "follow-up",
      selectedRecords: [],
      inheritanceRationale: ""
    });
    setDialogError("");
    setDialog("create");
  };

  const openEndDialog = (relation: ProjectRelation) => {
    setEndTarget(relation);
    setEndReason("");
    setDialogError("");
    setDialog("end");
  };

  const openReturnDialog = () => {
    const evidence = data?.availableResults[0];
    if (!evidence) return;
    setReturnForm({
      evidenceId: evidence.id,
      title: evidence.title,
      summary: evidence.summary,
      targetType: "program",
      targetId: "",
      action: "none",
      researcherConfirmed: false
    });
    setDialogError("");
    setDialog("return");
  };

  const changeReturnEvidence = (evidenceId: string) => {
    const evidence = data?.availableResults.find((item) => item.id === evidenceId);
    setReturnForm({
      ...returnForm,
      evidenceId,
      title: evidence?.title || "",
      summary: evidence?.summary || ""
    });
  };

  const changeReturnTargetType = (targetType: KnowledgeReturnTargetType) => {
    const targets = targetType === "landscape-claim"
      ? data?.landscapeTargets || []
      : targetType === "opportunity"
        ? data?.opportunityTargets || []
        : [];
    setReturnForm({
      ...returnForm,
      targetType,
      targetId: targets[0]?.id || "",
      action: "none"
    });
  };

  const submitCreateRelation = (event: FormEvent) => {
    event.preventDefault();
    createRelation.mutate();
  };

  const submitEndRelation = (event: FormEvent) => {
    event.preventDefault();
    endRelation.mutate();
  };

  const submitKnowledgeReturn = (event: FormEvent) => {
    event.preventDefault();
    returnKnowledge.mutate();
  };

  if (connectionsQuery.isLoading) {
    return <div className="route-page"><div className="loading-row"><span className="spinner" /> Loading Connections</div></div>;
  }
  if (connectionsQuery.isError || !data) {
    return <div className="route-page"><div className="error-row"><TriangleAlert size={18} /> Connections could not be loaded.</div></div>;
  }

  const relationBusy = createRelation.isPending || endRelation.isPending || returnKnowledge.isPending;
  const createDisabled = !data.editable || !candidateProjects.length;
  const returnDisabled = !data.editable || !data.availableResults.length;
  const selectedRecordsRequireRationale = relationForm.selectedRecords.length > 0
    && !relationForm.inheritanceRationale.trim();
  const targetRequired = returnForm.targetType !== "program" && !returnForm.targetId;

  return (
    <div className="route-page">
      <header className="route-heading connection-route-heading">
        <div><span className="page-kicker">{t("Cross-project continuity", "跨项目连续性")} · {project.programName}</span><h1>{t("Connections", "项目关联")}</h1><p>{project.name}</p></div>
        <div className="route-actions">
          <button className="button button-secondary" type="button" onClick={openReturnDialog} disabled={returnDisabled} title={returnDisabled ? t("No unreturned observed result is available", "没有可返回的未处理观察结果") : t("Return observed result to Program", "将观察结果返回研究计划")}><FileInput size={16} /> {t("Return Result", "返回结果")}</button>
          <button className="button button-primary" type="button" onClick={openCreateDialog} disabled={createDisabled} title={createDisabled ? t("No unconnected active Project is available", "没有尚未关联的有效项目") : t("Create Project relationship", "创建项目关系")}><Plus size={16} /> {t("Connect Project", "关联项目")}</button>
        </div>
      </header>

      {!data.editable && <div className="boundary-notice connection-boundary"><ShieldCheck size={18} /> {t("Restore this private Project and its Program before changing Connections.", "更改项目关联前，请先恢复此私有项目及其研究计划。")}</div>}
      {notice && <div className="connection-notice" role="status"><CheckCircle2 size={16} />{notice}</div>}

      <section className="connection-metrics" aria-label={t("Connection metrics", "关联指标")}>
        <div><small>{t("Active relations", "有效关系")}</small><strong>{data.metrics.activeRelations}</strong></div>
        <div><small>{t("Inherited records", "继承记录")}</small><strong>{data.metrics.inheritedRecords}</strong></div>
        <div><small>{t("Knowledge returns", "知识返回")}</small><strong>{data.metrics.knowledgeReturns}</strong></div>
      </section>

      <div className="connections-grid">
        <section className="workspace-section relation-section" aria-labelledby="relation-list-title">
          <div className="section-heading compact-heading"><div><div className="section-kicker"><Network size={15} /> {t("Relationship ledger", "关系台账")}</div><h2 id="relation-list-title">{t("Project relationships", "项目关系")}</h2></div><span className="count-label">{t(`${data.relations.length} total`, `共 ${data.relations.length} 个`)}</span></div>
          <div className="relation-list">
            {data.relations.map((relation) => {
              const inherited = data.inheritedRecords.filter((record) => record.relationId === relation.id);
              return (
                <article className={`relation-record relation-${relation.status}`} key={relation.id}>
                  <div className="relation-heading"><span className="relation-kind"><GitBranch size={14} />{relationLabel(relation)}</span><span className={`record-status status-${relation.status}`}>{term(relation.status)}</span></div>
                  <h3>{relation.relatedProjectName}</h3>
                  <div className="relation-meta"><time>{formatTime(relation.createdAt)}</time><span>{t(`${inherited.length} inherited`, `继承 ${inherited.length} 条`)}</span></div>
                  {!!inherited.length && (
                    <div className="inherited-list">
                      {inherited.map((record) => (
                        <div className="inherited-row" key={record.id}>
                          <span>{recordLabels[record.recordType]}</span>
                          <div><strong>{record.title}</strong><small>{record.sourceProjectName}{record.sourceVersion ? ` · v${record.sourceVersion}` : ""} · {record.status}</small></div>
                        </div>
                      ))}
                    </div>
                  )}
                  {relation.status === "ended" && <p className="end-reason">{relation.endReason}</p>}
                  {data.editable && relation.status === "active" && <button className="text-command" type="button" onClick={() => openEndDialog(relation)}>{t("End relationship", "结束关系")} <ArrowRightLeft size={14} /></button>}
                </article>
              );
            })}
            {!data.relations.length && <div className="connection-empty"><Network size={20} /><strong>{t("No Project relationships", "暂无项目关系")}</strong><small>{t("This Project currently stands alone in its Program.", "此项目当前在研究计划中独立存在。")}</small></div>}
          </div>
        </section>

        <section className="workspace-section return-section" aria-labelledby="return-list-title">
          <div className="section-heading compact-heading"><div><div className="section-kicker"><FileInput size={15} /> {t("Program learning", "计划学习")}</div><h2 id="return-list-title">{t("Knowledge returns", "知识返回")}</h2></div><span className="count-label">{t(`${data.knowledgeReturns.length} total`, `共 ${data.knowledgeReturns.length} 条`)}</span></div>
          <div className="return-list">
            {data.knowledgeReturns.map((returned) => (
              <article className="return-record" key={returned.id}>
                <div className="relation-heading"><span className="relation-kind"><Link2 size={14} />{returned.targetType.replaceAll("-", " ")}</span><time>{formatTime(returned.createdAt)}</time></div>
                <h3>{returned.title}</h3>
                <p>{returned.summary}</p>
                <dl><div><dt>{t("Evidence", "证据")}</dt><dd>{returned.evidenceTitle}</dd></div><div><dt>{t("Destination", "目标")}</dt><dd>{returned.targetTitle}</dd></div><div><dt>{t("Action", "操作")}</dt><dd>{term(returned.action)}</dd></div></dl>
              </article>
            ))}
            {!data.knowledgeReturns.length && <div className="connection-empty"><FileInput size={20} /><strong>{t("No approved returns", "暂无已批准返回")}</strong><small>{t("Observed results remain Project-scoped until researcher confirmation.", "观察结果在研究人员确认前保持项目范围。")}</small></div>}
          </div>
        </section>
      </div>

      {dialog === "create" && (
        <DialogFrame title="Connect Project" kicker="Project relationship" busy={relationBusy} onClose={() => setDialog(null)} actions={<><button className="button button-secondary" type="button" onClick={() => setDialog(null)} disabled={relationBusy}>Cancel</button><button className="button button-primary" type="submit" form="create-connection-form" disabled={relationBusy || !relationForm.relatedProjectId || selectedRecordsRequireRationale}><Plus size={16} /> Record Connection</button></>}>
          <form id="create-connection-form" className="connection-form" onSubmit={submitCreateRelation}>
            <div className="form-grid">
              <label className="field-group"><span>Related Project</span><select value={relationForm.relatedProjectId} onChange={(event) => setRelationForm({ ...relationForm, relatedProjectId: event.target.value, selectedRecords: [] })} required>{candidateProjects.map((candidate) => <option value={candidate.id} key={candidate.id}>{candidate.name} · {candidate.evidenceCount}E · {candidate.hypothesisCount}H · {candidate.reactionCount}R</option>)}</select></label>
              <label className="field-group"><span>Relationship</span><select value={relationForm.relationshipType} onChange={(event) => setRelationForm({ ...relationForm, relationshipType: event.target.value as ProjectRelationshipType })}>{relationshipOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
            </div>
            <fieldset className="inheritance-fieldset">
              <legend>Records inherited by reference</legend>
              <div className="inheritance-choice-list">
                {candidateRecords.map((record) => {
                  const key = recordKey(record);
                  const checked = relationForm.selectedRecords.includes(key);
                  return (
                    <label className="inheritance-choice" key={key}>
                      <input type="checkbox" checked={checked} onChange={() => setRelationForm({ ...relationForm, selectedRecords: checked ? relationForm.selectedRecords.filter((item) => item !== key) : [...relationForm.selectedRecords, key] })} />
                      <span className="check-box" aria-hidden="true">{checked && <Check size={14} />}</span>
                      <span className="inheritance-type">{recordLabels[record.recordType]}</span>
                      <span className="inheritance-copy"><strong>{record.title}</strong><small>{record.sourceVersion ? `Version ${record.sourceVersion} · ` : ""}{record.status}</small></span>
                    </label>
                  );
                })}
                {!candidateRecords.length && <div className="connection-empty compact-empty"><strong>No eligible records</strong><small>The relationship can still be recorded without inheritance.</small></div>}
              </div>
            </fieldset>
            <label className="field-group"><span>Inheritance rationale {relationForm.selectedRecords.length ? "· required" : "· optional"}</span><textarea rows={3} value={relationForm.inheritanceRationale} onChange={(event) => setRelationForm({ ...relationForm, inheritanceRationale: event.target.value })} required={relationForm.selectedRecords.length > 0} /></label>
            {dialogError && <div className="dialog-error"><TriangleAlert size={17} />{dialogError}</div>}
          </form>
        </DialogFrame>
      )}

      {dialog === "end" && endTarget && (
        <DialogFrame title="End Relationship" kicker="Relationship lifecycle" busy={relationBusy} onClose={() => setDialog(null)} actions={<><button className="button button-secondary" type="button" onClick={() => setDialog(null)} disabled={relationBusy}>Cancel</button><button className="button button-primary" type="submit" form="end-connection-form" disabled={relationBusy || !endReason.trim()}><ArrowRightLeft size={16} /> End Relationship</button></>}>
          <form id="end-connection-form" className="connection-form" onSubmit={submitEndRelation}>
            <strong>{relationLabel(endTarget)} · {endTarget.relatedProjectName}</strong>
            <label className="field-group"><span>Reason</span><textarea rows={4} value={endReason} onChange={(event) => setEndReason(event.target.value)} autoFocus required /></label>
            {dialogError && <div className="dialog-error"><TriangleAlert size={17} />{dialogError}</div>}
          </form>
        </DialogFrame>
      )}

      {dialog === "return" && selectedEvidence && (
        <DialogFrame title="Return Result to Program" kicker="Researcher-approved knowledge" busy={relationBusy} onClose={() => setDialog(null)} actions={<><button className="button button-secondary" type="button" onClick={() => setDialog(null)} disabled={relationBusy}>Cancel</button><button className="button button-primary" type="submit" form="knowledge-return-form" disabled={relationBusy || !returnForm.researcherConfirmed || targetRequired}><FileInput size={16} /> Return to Program</button></>}>
          <form id="knowledge-return-form" className="connection-form" onSubmit={submitKnowledgeReturn}>
            <label className="field-group"><span>Observed Result Evidence</span><select value={returnForm.evidenceId} onChange={(event) => changeReturnEvidence(event.target.value)}>{data.availableResults.map((evidence) => <option value={evidence.id} key={evidence.id}>{evidence.title} · {evidence.type}</option>)}</select></label>
            <label className="field-group"><span>Return title</span><input value={returnForm.title} onChange={(event) => setReturnForm({ ...returnForm, title: event.target.value })} required /></label>
            <label className="field-group"><span>Program summary</span><textarea rows={4} value={returnForm.summary} onChange={(event) => setReturnForm({ ...returnForm, summary: event.target.value })} required /></label>
            <div className="form-grid">
              <label className="field-group"><span>Destination</span><select value={returnForm.targetType} onChange={(event) => changeReturnTargetType(event.target.value as KnowledgeReturnTargetType)}><option value="program">Program record</option><option value="landscape-claim">Landscape claim</option><option value="opportunity">Opportunity</option></select></label>
              {returnForm.targetType !== "program" && <label className="field-group"><span>Target</span><select value={returnForm.targetId} onChange={(event) => setReturnForm({ ...returnForm, targetId: event.target.value })} required><option value="" disabled>No target selected</option>{returnTargets.map((target) => <option value={target.id} key={target.id}>{target.title}</option>)}</select></label>}
            </div>
            <label className="field-group"><span>Status action</span><select value={returnForm.action} onChange={(event) => setReturnForm({ ...returnForm, action: event.target.value as KnowledgeReturnAction })}><option value="none">Record without status change</option>{returnForm.targetType === "landscape-claim" && <option value="retire-claim">Retire resolved Landscape claim</option>}{returnForm.targetType === "opportunity" && <option value="close-opportunity">Close resolved Opportunity</option>}</select></label>
            <label className="researcher-confirmation"><input type="checkbox" checked={returnForm.researcherConfirmed} onChange={(event) => setReturnForm({ ...returnForm, researcherConfirmed: event.target.checked })} required /><span className="check-box" aria-hidden="true">{returnForm.researcherConfirmed && <Check size={14} />}</span><span>I confirm this result and its Program-level interpretation.</span></label>
            {dialogError && <div className="dialog-error"><TriangleAlert size={17} />{dialogError}</div>}
          </form>
        </DialogFrame>
      )}
    </div>
  );
}
