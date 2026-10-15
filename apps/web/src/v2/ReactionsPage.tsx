import { FormEvent, ReactNode, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, FlaskConical, Pencil, Plus, RefreshCw, Trash2, TriangleAlert, X } from "lucide-react";
import { api, ApiError } from "./api";
import type { EvidenceRecord, Project, ProjectResearchState, ReactionComponent, ReactionComponentRole, ReactionOutcome, ReactionPayload, ReactionRecord } from "./types";
import { useTranslation } from "./localization";

const PUBLIC_PROJECT_ID = "PRJ-PUBLIC-001";
const roles: ReactionComponentRole[] = ["reactant", "product", "reagent", "catalyst", "ligand", "base", "additive", "solvent"];
const outcomes: ReactionOutcome[] = ["unknown", "success", "failure", "inconclusive"];
const formatTime = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const localDateTime = (value = new Date()) => { const local = new Date(value.getTime() - value.getTimezoneOffset() * 60_000); return local.toISOString().slice(0, 16); };
const errorMessage = (error: unknown) => error instanceof ApiError || error instanceof Error ? error.message : "Reaction action failed.";
const numberOrNull = (value: string) => value.trim() === "" ? null : Number(value);

interface ComponentDraft { key: string; role: ReactionComponentRole; name: string; smiles: string; amountValue: string; amountUnit: string; equivalents: string }
const componentDraft = (role: ReactionComponentRole, source?: Partial<ReactionComponent>): ComponentDraft => ({ key: crypto.randomUUID(), role, name: source?.name || "", smiles: source?.smiles || "", amountValue: source?.amountValue == null ? "" : String(source.amountValue), amountUnit: source?.amountUnit || "", equivalents: source?.equivalents == null ? "" : String(source.equivalents) });

function DialogShell({ title, kicker, children, onClose }: { title: string; kicker: string; children: ReactNode; onClose: () => void }) {
  const { t } = useTranslation();
  return <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="confirmation-dialog reaction-dialog-v2" role="dialog" aria-modal="true" aria-labelledby="reaction-dialog-title"><header className="dialog-heading"><div><span className="page-kicker">{kicker}</span><h2 id="reaction-dialog-title">{title}</h2></div><button className="icon-button dialog-close" type="button" aria-label={t("Close", "关闭")} onClick={onClose}><X size={17} /></button></header>{children}</section></div>;
}

export function ReactionsPage({ project }: { project: Project }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const stateQuery = useQuery({ queryKey: ["project-state", project.id], queryFn: () => api.projectState(project.id) });
  const [editing, setEditing] = useState<ReactionRecord | null | undefined>(undefined);
  const [notice, setNotice] = useState("");
  const state = stateQuery.data;
  const editable = state?.project.mode !== "public-sandbox" && state?.project.status === "active" && project.id !== PUBLIC_PROJECT_ID;
  const reactions = [...(state?.reactions || [])].reverse();
  const unencoded = reactions.filter((reaction) => reaction.encodingStatus === "unvalidated").length;
  const refresh = async (next: ProjectResearchState, message: string) => { queryClient.setQueryData(["project-state", project.id], next); setEditing(undefined); await Promise.all([queryClient.invalidateQueries({ queryKey: ["project-state", project.id] }), queryClient.invalidateQueries({ queryKey: ["projects"] })]); setNotice(message); };
  const encode = useMutation({ mutationFn: () => api.encodeReactions(project.id), onSuccess: (next) => refresh(next, t("Existing structures were encoded with the fixed RDKit profile.", "已完成现有反应记录的结构编码。")), onError: (error) => setNotice(errorMessage(error)) });

  if (stateQuery.isLoading) return <div className="route-page"><div className="loading-row"><span className="spinner" /> {t("Loading Reaction Dataset", "正在加载反应数据集")}</div></div>;
  if (stateQuery.isError || !state) return <div className="route-page"><div className="error-row"><TriangleAlert size={18} /> {t("Reaction Dataset could not be loaded.", "无法加载反应数据集。")}</div></div>;

  return <div className="route-page reactions-page"><header className="route-heading"><div><span className="page-kicker">{t("Structured chemistry records", "结构化化学记录")}</span><h1>{t("Reaction Dataset", "反应数据集")}</h1><p>{project.name}</p></div><div className="record-actions">{editable && <button className="button button-secondary" type="button" disabled={!unencoded || encode.isPending} onClick={() => encode.mutate()}><RefreshCw size={15} /> {unencoded ? t(`Encode Existing (${unencoded})`, `编码现有记录（${unencoded}）`) : t("All Encoded", "已全部编码")}</button>}<a className={`button button-secondary ${reactions.length ? "" : "is-disabled"}`} href={reactions.length ? api.reactionExportUrl(project.id) : undefined} download aria-disabled={!reactions.length}><Download size={15} /> {t("Export CSV", "导出 CSV")}</a>{editable && <button className="button button-primary" type="button" disabled={!state.evidence.length} title={state.evidence.length ? t("Record Reaction", "记录反应") : t("Add source Evidence first", "请先添加来源证据")} onClick={() => setEditing(null)}><Plus size={16} /> {t("New Reaction", "新建反应")}</button>}</div></header>
    {notice && <div className="conversation-notice" role="status">{notice}</div>}
    <div className="reaction-summary"><div><span>{t("Total", "总数")}</span><strong>{reactions.length}</strong></div><div><span>{t("Successful", "成功")}</span><strong>{reactions.filter((item) => item.outcome === "success").length}</strong></div><div><span>{t("Failed", "失败")}</span><strong>{reactions.filter((item) => item.outcome === "failure").length}</strong></div><div><span>{t("Chemistry ready", "化学编码就绪")}</span><strong>{reactions.filter((item) => item.encodingStatus === "validated").length}</strong></div></div>
    <section className="reaction-list">{reactions.map((reaction) => <ReactionRow key={reaction.id} reaction={reaction} planned={state.evidence.find(e=>e.id===reaction.sourceEvidenceId)?.provenance?.recordContract==='planned-reaction-v1'} editable={editable} onEdit={() => setEditing(reaction)} />)}{!reactions.length && <div className="workspace-section ledger-empty"><strong>{t("No structured Reaction recorded", "尚未记录结构化反应")}</strong><span>{editable ? t("Add source Evidence, then record at least one reactant and product SMILES.", "请先添加来源证据，然后至少记录一个反应物和产物 SMILES。") : t("This Project has no formal Reaction record.", "此项目没有正式反应记录。")}</span></div>}</section>
    {editing !== undefined && <ReactionDialog project={project} evidence={state.evidence} reaction={editing || undefined} onClose={() => setEditing(undefined)} onSaved={(next) => refresh(next, editing ? t("A superseding immutable Reaction revision was recorded.", "已保存反应修正版本，原记录保留。") : t("The Reaction and RDKit validation receipt were recorded.", "已保存反应记录及结构验证结果。"))} />}
  </div>;
}

function ReactionRow({ reaction, editable, onEdit, planned }: { reaction: ReactionRecord; planned: boolean; editable: boolean; onEdit: () => void }) {
  const { t, term } = useTranslation();
  const conditions = [reaction.temperatureC == null ? null : `${reaction.temperatureC} C`, reaction.durationHours == null ? null : `${reaction.durationHours} h`, reaction.yieldPercent == null ? null : t(`${reaction.yieldPercent}% yield`, `收率 ${reaction.yieldPercent}%`), reaction.selectivityPercent == null ? null : t(`${reaction.selectivityPercent}% selectivity`, `选择性 ${reaction.selectivityPercent}%`)].filter(Boolean);
  return <article className="reaction-record-v2"><header><div><code>{reaction.id}</code><h2>{reaction.title}</h2></div><div className="record-actions">{editable && <button className="icon-button" type="button" title={t("Create corrected revision", "创建修正版本")} onClick={onEdit}><Pencil size={15} /></button>}<span className={`record-status outcome-${reaction.outcome}`}>{term(reaction.outcome)}</span><span className={`record-status encoding-${reaction.encodingStatus}`}>{term(reaction.encodingStatus)}</span></div></header>{planned&&<p className="conversation-notice">{t("Planned reaction target · inferred · no experiment performed","待验证反应目标 · 推断 · 未执行实验")}</p>}<div className="reaction-structure"><span>{t("Recorded SMILES", "记录的 SMILES")}</span><code>{reaction.reactionSmiles}</code>{reaction.canonicalReactionSmiles && <><span>{t("Canonical reaction", "标准化反应")}</span><code>{reaction.canonicalReactionSmiles}</code></>}{reaction.encodingError && <strong>{reaction.encodingError}</strong>}</div><div className="reaction-component-groups"><div><span>{t("Inputs", "输入")}</span>{reaction.components.filter((component) => component.role !== "product").map((component) => <em key={component.id}><b>{term(component.role)}</b>{component.name || component.smiles}</em>)}</div><div><span>{t("Products", "产物")}</span>{reaction.components.filter((component) => component.role === "product").map((component) => <em key={component.id}><b>{t("Product", "产物")}</b>{component.name || component.smiles}</em>)}</div></div><div className="reaction-meta">{conditions.map((condition) => <span key={condition}>{condition}</span>)}<span>{t("Source", "来源")}: {reaction.sourceEvidenceTitle}</span>{reaction.encodingToolkit && <span>{reaction.encodingToolkit} {reaction.encodingToolkitVersion} · {reaction.encodingProfile}</span>}<span>{t("Available", "系统可用于")} {formatTime(reaction.availableToSystemAt)}</span><span>{t("Revision", "版本")} {reaction.revisionNumber}{reaction.supersedesReactionId ? ` · ${t("supersedes", "取代")} ${reaction.supersedesReactionId}` : ""}</span></div><details><summary>{t("Structure encoding details", "结构编码详情")}</summary><div className="reaction-encoding-list">{reaction.components.map((component) => <ComponentEncoding key={component.id} component={component} />)}</div></details></article>;
}

function ComponentEncoding({ component }: { component: ReactionComponent }) {
  const { t, term } = useTranslation();
  const descriptors = component.descriptors || {};
  return <div><span><strong>{component.name || term(component.role)}</strong><small>{term(component.role)} · {term(component.structureStatus)}</small></span><code>{component.structureStatus === "validated" ? component.canonicalSmiles : component.smiles || t("Name-only component", "仅记录名称的组分")}</code><span>{component.structureStatus === "validated" && <>{Number.isFinite(descriptors.molecularWeight) && <em>MW {descriptors.molecularWeight!.toFixed(2)}</em>}{Number.isFinite(descriptors.cLogP) && <em>cLogP {descriptors.cLogP!.toFixed(2)}</em>}{Number.isFinite(descriptors.topologicalPolarSurfaceArea) && <em>tPSA {descriptors.topologicalPolarSurfaceArea!.toFixed(2)}</em>}{component.fingerprintBits && <em>Morgan r{component.fingerprintRadius}, {component.fingerprintBits} bits</em>}</>}{component.encodingError && <em className="encoding-error">{component.encodingError}</em>}</span></div>;
}

function ReactionDialog({ project, evidence, reaction, onClose, onSaved }: { project: Project; evidence: EvidenceRecord[]; reaction?: ReactionRecord; onClose: () => void; onSaved: (next: ProjectResearchState) => Promise<void> }) {
  const { t, term } = useTranslation();
  const now = new Date();
  const [form, setForm] = useState({ title: reaction?.title || "", sourceEvidenceId: reaction?.sourceEvidenceId || evidence[0]?.id || "", outcome: reaction?.outcome || "unknown" as ReactionOutcome, temperatureC: reaction?.temperatureC == null ? "" : String(reaction.temperatureC), durationHours: reaction?.durationHours == null ? "" : String(reaction.durationHours), yieldPercent: reaction?.yieldPercent == null ? "" : String(reaction.yieldPercent), selectivityPercent: reaction?.selectivityPercent == null ? "" : String(reaction.selectivityPercent), observedAt: localDateTime(reaction ? new Date(reaction.observedAt) : now), availableAt: localDateTime(reaction ? new Date(reaction.availableToSystemAt) : now), notes: reaction?.notes || "", confirmed: false });
  const [components, setComponents] = useState<ComponentDraft[]>(reaction ? reaction.components.map((component) => componentDraft(component.role, component)) : [componentDraft("reactant"), componentDraft("product")]);
  const save = useMutation({ mutationFn: () => { const payload: ReactionPayload = { title: form.title, sourceEvidenceId: form.sourceEvidenceId, outcome: form.outcome, temperatureC: numberOrNull(form.temperatureC), durationHours: numberOrNull(form.durationHours), yieldPercent: numberOrNull(form.yieldPercent), selectivityPercent: numberOrNull(form.selectivityPercent), observedAt: new Date(form.observedAt).toISOString(), availableToSystemAt: new Date(form.availableAt).toISOString(), notes: form.notes, components: components.map((component) => ({ role: component.role, name: component.name, smiles: component.smiles, amountValue: numberOrNull(component.amountValue), amountUnit: component.amountUnit, equivalents: numberOrNull(component.equivalents) })) }; return reaction ? api.reviseReaction(project.id, reaction.id, payload) : api.createReaction(project.id, payload); }, onSuccess: onSaved });
  const set = <K extends keyof typeof form>(key: K, value: typeof form[K]) => setForm({ ...form, [key]: value });
  const updateComponent = (key: string, update: Partial<ComponentDraft>) => setComponents(components.map((component) => component.key === key ? { ...component, ...update } : component));
  const structuralValid = components.some((component) => component.role === "reactant" && component.smiles.trim()) && components.some((component) => component.role === "product" && component.smiles.trim()) && components.every((component) => component.name.trim() || component.smiles.trim());
  return <DialogShell
    title={reaction ? t("Revise Reaction", "修正反应") : t("Record Reaction", "新建反应")}
    kicker={reaction ? t("Traceable correction", "可追溯的记录修正") : t("Traceable structured record", "可追溯的结构化记录")}
    onClose={onClose}
  >
    <form className="dialog-content" onSubmit={(event: FormEvent) => { event.preventDefault(); save.mutate(); }}>
      <p>{reaction
        ? t(`Saving creates revision ${reaction.revisionNumber + 1} and leaves ${reaction.id} immutable.`, `保存后将生成第 ${reaction.revisionNumber + 1} 个版本，原记录 ${reaction.id} 保持不变。`)
        : t("Structures are validated and standardized for later analysis.", "系统会验证并标准化分子结构，供后续分析使用。")}</p>
      <label className="field-group"><span>{t("Reaction title", "反应名称")}</span><input maxLength={240} value={form.title} onChange={(event) => set("title", event.target.value)} required /></label>
      <div className="reaction-form-grid">
        <label className="field-group"><span>{t("Source Evidence", "来源证据")}</span><select aria-label={t("Source Evidence", "来源证据")} value={form.sourceEvidenceId} onChange={(event) => set("sourceEvidenceId", event.target.value)}>{evidence.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <label className="field-group"><span>{t("Outcome", "反应结果")}</span><select aria-label={t("Outcome", "反应结果")} value={form.outcome} onChange={(event) => set("outcome", event.target.value as ReactionOutcome)}>{outcomes.map((outcome) => <option key={outcome} value={outcome}>{term(outcome)}</option>)}</select></label>
      </div>
      <section className="reaction-component-editor-v2">
        <header><div><h3>{t("Components", "反应组分")}</h3><p>{t("At least one reactant and one product SMILES are required.", "请至少填写一个反应物和一个产物的 SMILES。")}</p></div><button className="button button-secondary" type="button" onClick={() => setComponents([...components, componentDraft("reagent")])}><Plus size={14} /> {t("Add component", "添加组分")}</button></header>
        <div className="reaction-component-rows-v2">
          {components.map((component) => <div key={component.key}>
            <select aria-label={t("Component role", "组分类型")} value={component.role} onChange={(event) => updateComponent(component.key, { role: event.target.value as ReactionComponentRole })}>{roles.map((role) => <option key={role} value={role}>{term(role)}</option>)}</select>
            <input aria-label={t("Component name", "组分名称")} value={component.name} onChange={(event) => updateComponent(component.key, { name: event.target.value })} placeholder={t("Name", "名称")} />
            <input aria-label={t("Component SMILES", "组分 SMILES")} value={component.smiles} onChange={(event) => updateComponent(component.key, { smiles: event.target.value })} placeholder={["reactant", "product"].includes(component.role) ? t("Required SMILES", "SMILES（必填）") : t("Optional SMILES", "SMILES（选填）")} required={["reactant", "product"].includes(component.role)} />
            <input aria-label={t("Component amount", "用量")} type="number" min="0" step="any" value={component.amountValue} onChange={(event) => updateComponent(component.key, { amountValue: event.target.value })} placeholder={t("Amount", "用量")} />
            <input aria-label={t("Amount unit", "用量单位")} value={component.amountUnit} onChange={(event) => updateComponent(component.key, { amountUnit: event.target.value })} placeholder="mmol" />
            <input aria-label={t("Equivalents", "当量")} type="number" min="0" step="any" value={component.equivalents} onChange={(event) => updateComponent(component.key, { equivalents: event.target.value })} placeholder={t("Equiv.", "当量")} />
            <button className="icon-button danger-action" type="button" aria-label={t("Remove component", "删除组分")} disabled={components.length <= 2} onClick={() => setComponents(components.filter((item) => item.key !== component.key))}><Trash2 size={14} /></button>
          </div>)}
        </div>
      </section>
      <div className="reaction-form-grid reaction-condition-grid-v2">
        <label className="field-group"><span>{t("Temperature °C", "温度（°C）")}</span><input type="number" value={form.temperatureC} onChange={(event) => set("temperatureC", event.target.value)} /></label>
        <label className="field-group"><span>{t("Duration hours", "反应时间（小时）")}</span><input type="number" min="0" value={form.durationHours} onChange={(event) => set("durationHours", event.target.value)} /></label>
        <label className="field-group"><span>{t("Yield %", "收率（%）")}</span><input type="number" min="0" max="100" value={form.yieldPercent} onChange={(event) => set("yieldPercent", event.target.value)} /></label>
        <label className="field-group"><span>{t("Selectivity %", "选择性（%）")}</span><input type="number" min="0" max="100" value={form.selectivityPercent} onChange={(event) => set("selectivityPercent", event.target.value)} /></label>
        <label className="field-group"><span>{t("Observed at", "观测时间")}</span><input type="datetime-local" value={form.observedAt} onChange={(event) => set("observedAt", event.target.value)} required /></label>
        <label className="field-group"><span>{t("Available to system", "系统可用时间")}</span><input type="datetime-local" value={form.availableAt} onChange={(event) => set("availableAt", event.target.value)} required /></label>
      </div>
      <label className="field-group"><span>{t("Notes", "备注")}</span><textarea rows={3} maxLength={8000} value={form.notes} onChange={(event) => set("notes", event.target.value)} /></label>
      <label className="researcher-confirmation"><input type="checkbox" checked={form.confirmed} onChange={(event) => set("confirmed", event.target.checked)} /><span className="check-box" aria-hidden="true">{form.confirmed && <Check size={14} />}</span><span>{t("I confirm the exact Evidence, components, structures, conditions and timestamps.", "我已核对来源证据、反应组分、分子结构、反应条件和时间信息。")}</span></label>
      {save.isError && <div className="management-notice is-error" role="alert">{save.error instanceof Error ? save.error.message : t("Reaction action failed.", "反应记录操作失败。")}</div>}
      <div className="approval-actions">
        <button className="button button-secondary" type="button" onClick={onClose}>{t("Cancel", "取消")}</button>
        <button className="button button-primary" type="submit" disabled={!form.confirmed || !structuralValid || save.isPending}><FlaskConical size={15} /> {save.isPending ? t("Saving…", "正在保存…") : reaction ? t("Save Corrected Revision", "保存修正版本") : t("Record & Validate", "保存并验证")}</button>
      </div>
    </form>
  </DialogShell>;
}
