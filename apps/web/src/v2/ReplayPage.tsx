import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Database, History, Search, ShieldCheck, TriangleAlert } from "lucide-react";
import { api } from "./api";
import type { AuditEvent, Project } from "./types";

type ScopeFilter = "all" | "project" | "program";
const label = (value: string) => value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const formatTime = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "long" }).format(new Date(value));
const compact = (value: unknown) => { const text = typeof value === "string" ? value : JSON.stringify(value); return String(text ?? "").length > 180 ? `${String(text).slice(0,177)}...` : String(text ?? ""); };
const changeEntries = (event: AuditEvent) => Object.values(event.payload?.changes || {}).filter((change): change is Record<string, unknown> => Boolean(change && typeof change === "object"));

export function ReplayPage({ project }: { project: Project }) {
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

  if (stateQuery.isLoading) return <div className="route-page"><div className="loading-row"><span className="spinner" /> Loading Research Replay</div></div>;
  if (stateQuery.isError || !state) return <div className="route-page"><div className="error-row"><TriangleAlert size={18} /> Research Replay could not be loaded.</div></div>;

  return <div className="route-page replay-page"><header className="route-heading"><div><span className="page-kicker">Auditable research history</span><h1>Research Replay</h1><p>{project.name}</p></div><span className="status-badge status-approved"><ShieldCheck size={14} /> Read only</span></header>
    <div className="replay-controls"><label className="field-group"><span>Replay range</span><select value={throughCycle} onChange={(event) => setThroughCycle(event.target.value)}><option value="all">Complete research record</option>{cycles.map((cycle) => <option key={cycle} value={cycle}>Through Cycle {cycle}</option>)}</select></label><div className="segmented-control" role="group" aria-label="Replay scope">{(["all","project","program"] as ScopeFilter[]).map((value) => <button type="button" key={value} className={scope === value ? "is-active" : ""} onClick={() => setScope(value)}>{label(value)}</button>)}</div><label className="replay-search"><Search size={15} /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search title, entity or event type" /></label></div>
    <div className="replay-summary"><div><span>Visible events</span><strong>{events.length}</strong></div><div><span>Project events</span><strong>{events.filter((event) => event.scope !== "program").length}</strong></div><div><span>Program events</span><strong>{events.filter((event) => event.scope === "program").length}</strong></div><div><span>Cycles</span><strong>{cycles.length}</strong></div></div>
    <section className="workspace-section replay-ledger"><div className="section-heading compact-heading"><div><div className="section-kicker"><History size={15} /> Immutable timeline</div><h2>Event Ledger</h2></div><span className="count-label">Newest first</span></div><div>{events.map((event) => <ReplayEvent key={`${event.scope || "project"}-${event.id}`} event={event} />)}{!events.length && <div className="ledger-empty">No event matches this Replay range and filter.</div>}</div></section>
  </div>;
}

function ReplayEvent({ event }: { event: AuditEvent }) {
  const program = event.scope === "program";
  const changes = changeEntries(event);
  return <article className={`replay-event ${program ? "is-program" : "is-project"}`}><div className="replay-marker">{program ? <Database size={15} /> : <History size={15} />}</div><div className="replay-event-body"><header><span>{program ? "PROGRAM" : `CYCLE ${String(event.cycle ?? 0).padStart(2,"0")}`}</span><time>{formatTime(event.timestamp)}</time></header><h3>{event.title}</h3><p>{event.detail}</p>{changes.length > 0 && <div className="replay-change-list">{changes.map((change,index) => <span key={`${event.id}-${index}`}><strong>{String(change.label || "Field")}</strong><em>{compact(change.before)}</em><i>to</i><em>{compact(change.after)}</em></span>)}</div>}<footer><span>{label(event.type)}</span>{event.entityType && <span>{label(event.entityType)} · {event.entityId}</span>}<span>Actor · {label(event.actorType || "system")}</span>{event.modelVersion && <span>Model · {event.modelVersion}</span>}<span>Event · {event.id}</span></footer></div></article>;
}
