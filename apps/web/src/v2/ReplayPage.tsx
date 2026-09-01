import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Database, History, Search, ShieldCheck, TriangleAlert } from "lucide-react";
import { api } from "./api";
import type { AuditEvent, Project } from "./types";
import { useTranslation } from "./localization";

type ScopeFilter = "all" | "project" | "program";
const formatTime = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "long" }).format(new Date(value));
const compact = (value: unknown) => { const text = typeof value === "string" ? value : JSON.stringify(value); return String(text ?? "").length > 180 ? `${String(text).slice(0,177)}...` : String(text ?? ""); };
const changeEntries = (event: AuditEvent) => Object.values(event.payload?.changes || {}).filter((change): change is Record<string, unknown> => Boolean(change && typeof change === "object"));

export function ReplayPage({ project }: { project: Project }) {
  const { t, term } = useTranslation();
  const stateQuery = useQuery({ queryKey: ["project-state", project.id], queryFn: () => api.projectState(project.id) });
  const [throughCycle, setThroughCycle] = useState("all");
  const [scope, setScope] = useState<ScopeFilter>("all");
  const [search, setSearch] = useState("");
  const state = stateQuery.data;
  const cycles = useMemo(() => [...new Set((state?.events || []).map((event) => event.cycle).filter((cycle): cycle is number => Number.isInteger(cycle)))].sort((a,b) => a-b), [state?.events]);
  const events = useMemo(() => {
    const projectEvents = (state?.events || []).filter((event) => throughCycle === "all" || Number(event.cycle) <= Number(throughCycle));
    const programEvents = throughCycle === "all" ? (state?.programEvents || []) : [];
    const query = search.trim().toLowerCase();
    return [...projectEvents, ...programEvents]
      .filter((event) => scope === "all" || (scope === "program" ? event.scope === "program" : event.scope !== "program"))
      .filter((event) => !query || [event.title,event.detail,event.type,event.entityType,event.entityId,event.actorType,event.modelVersion].some((value) => String(value || "").toLowerCase().includes(query)))
      .sort((a,b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime() || b.id.localeCompare(a.id));
  }, [state?.events, state?.programEvents, throughCycle, scope, search]);

  if (stateQuery.isLoading) return <div className="route-page"><div className="loading-row"><span className="spinner" /> {t("Loading Research Replay", "正在加载研究回放")}</div></div>;
  if (stateQuery.isError || !state) return <div className="route-page"><div className="error-row"><TriangleAlert size={18} /> {t("Research Replay could not be loaded.", "无法加载研究回放。")}</div></div>;

  return <div className="route-page replay-page"><header className="route-heading"><div><span className="page-kicker">{t("Auditable research history", "可审计的研究历史")}</span><h1>{t("Research Replay", "研究回放")}</h1><p>{project.name}</p></div><span className="status-badge status-approved"><ShieldCheck size={14} /> {t("Read only", "只读")}</span></header>
    <div className="replay-controls"><label className="field-group"><span>{t("Replay range", "回放范围")}</span><select value={throughCycle} onChange={(event) => setThroughCycle(event.target.value)}><option value="all">{t("Complete research record", "完整研究记录")}</option>{cycles.map((cycle) => <option key={cycle} value={cycle}>{t(`Through Cycle ${cycle}`, `截至第 ${cycle} 轮`)}</option>)}</select></label><div className="segmented-control" role="group" aria-label={t("Replay scope", "回放范围")}>{(["all","project","program"] as ScopeFilter[]).map((value) => <button type="button" key={value} className={scope === value ? "is-active" : ""} onClick={() => setScope(value)}>{value === "all" ? t("All", "全部") : value === "project" ? t("Project", "项目") : t("Program", "计划")}</button>)}</div><label className="replay-search"><Search size={15} /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Search title, entity or event type", "搜索标题、实体或事件类型")} /></label></div>
    <div className="replay-summary"><div><span>{t("Visible events", "可见事件")}</span><strong>{events.length}</strong></div><div><span>{t("Project events", "项目事件")}</span><strong>{events.filter((event) => event.scope !== "program").length}</strong></div><div><span>{t("Program events", "计划事件")}</span><strong>{events.filter((event) => event.scope === "program").length}</strong></div><div><span>{t("Cycles", "轮次")}</span><strong>{cycles.length}</strong></div></div>
    <section className="workspace-section replay-ledger"><div className="section-heading compact-heading"><div><div className="section-kicker"><History size={15} /> {t("Immutable timeline", "不可变时间线")}</div><h2>{t("Event Ledger", "事件台账")}</h2></div><span className="count-label">{t("Newest first", "最新优先")}</span></div><div>{events.map((event) => <ReplayEvent key={`${event.scope || "project"}-${event.id}`} event={event} />)}{!events.length && <div className="ledger-empty">{t("No event matches this Replay range and filter.", "没有事件符合当前回放范围和筛选条件。")}</div>}</div></section>
  </div>;
}

function ReplayEvent({ event }: { event: AuditEvent }) {
  const { t, term } = useTranslation();
  const program = event.scope === "program";
  const changes = changeEntries(event);
  return <article className={`replay-event ${program ? "is-program" : "is-project"}`}><div className="replay-marker">{program ? <Database size={15} /> : <History size={15} />}</div><div className="replay-event-body"><header><span>{program ? t("PROGRAM", "计划") : t(`CYCLE ${String(event.cycle ?? 0).padStart(2,"0")}`, `轮次 ${String(event.cycle ?? 0).padStart(2,"0")}`)}</span><time>{formatTime(event.timestamp)}</time></header><h3>{event.title}</h3><p>{event.detail}</p>{changes.length > 0 && <div className="replay-change-list">{changes.map((change,index) => <span key={`${event.id}-${index}`}><strong>{String(change.label || t("Field", "字段"))}</strong><em>{compact(change.before)}</em><i>{t("to", "变为")}</i><em>{compact(change.after)}</em></span>)}</div>}<footer><span>{term(event.type)}</span>{event.entityType && <span>{term(event.entityType)} · {event.entityId}</span>}<span>{t("Actor", "执行者")} · {term(event.actorType || "system")}</span>{event.modelVersion && <span>{t("Model", "模型")} · {event.modelVersion}</span>}<span>{t("Event", "事件")} · {event.id}</span></footer></div></article>;
}
