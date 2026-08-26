import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, NavLink, Route, Routes, useLocation, useSearchParams } from "react-router-dom";
import {
  Archive,
  Bot,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Database,
  ExternalLink,
  FileCheck2,
  FileClock,
  FlaskConical,
  FolderKanban,
  Library,
  Layers3,
  LockKeyhole,
  MessageSquareText,
  Network,
  Save,
  Search,
  Send,
  ShieldCheck,
  TriangleAlert,
  UsersRound
} from "lucide-react";
import { api, ApiError } from "./api";
import type {
  ApprovedSource,
  Project,
  RequestedOutput,
  ResearchBrief,
  ResearchBriefPayload,
  ResearchBriefStatus,
  ResearchMode
} from "./types";
import { ManagementPage } from "./ManagementPage";

const PUBLIC_PROJECT_ID = "PRJ-PUBLIC-001";

function ContextLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const { search } = useLocation();
  return <Link to={{ pathname: to, search }} className={className}>{children}</Link>;
}

const sourceOptions: Array<{ value: ApprovedSource; label: string }> = [
  { value: "project-library", label: "Project library" },
  { value: "program-library", label: "Program library" },
  { value: "researcher-upload", label: "Researcher uploads" },
  { value: "open-access-web", label: "Open-access web" },
  { value: "licensed-provider", label: "Licensed provider" }
];

const outputOptions: Array<{ value: RequestedOutput; label: string }> = [
  { value: "literature-review", label: "Literature review" },
  { value: "structured-reaction-records", label: "Structured reactions" },
  { value: "evidence-drafts", label: "Evidence drafts" },
  { value: "hypothesis-drafts", label: "Hypothesis drafts" },
  { value: "experiment-proposals", label: "Experiment proposals" },
  { value: "result-analysis", label: "Result analysis" }
];

interface BriefFormState {
  title: string;
  researchMode: ResearchMode;
  objective: string;
  scope: string;
  exclusions: string;
  successCriteria: string;
  maxLiteratureSources: number;
  maxAgentSteps: number;
  maxToolCalls: number;
  maxRuntimeMinutes: number;
  budgetNotes: string;
  safetyBoundaries: string;
  approvedSources: ApprovedSource[];
  requestedOutputs: RequestedOutput[];
  informationCutoff: string;
  changeReason: string;
}

function localDateTime(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function blankBrief(project?: Project): BriefFormState {
  return {
    title: project ? `${project.name} research brief` : "",
    researchMode: "reaction-optimization",
    objective: project?.objective || "",
    scope: "",
    exclusions: "",
    successCriteria: "",
    maxLiteratureSources: 30,
    maxAgentSteps: 60,
    maxToolCalls: 120,
    maxRuntimeMinutes: 90,
    budgetNotes: "",
    safetyBoundaries: "Researcher approval before every proposed experiment",
    approvedSources: ["project-library", "program-library", "researcher-upload"],
    requestedOutputs: [
      "literature-review",
      "structured-reaction-records",
      "evidence-drafts",
      "hypothesis-drafts",
      "experiment-proposals"
    ],
    informationCutoff: localDateTime(new Date(Date.now() - 60_000)),
    changeReason: "Initial Research Brief."
  };
}

function formFromBrief(brief: ResearchBrief): BriefFormState {
  return {
    title: brief.title,
    researchMode: brief.researchMode,
    objective: brief.objective,
    scope: brief.scope.join("\n"),
    exclusions: brief.exclusions.join("\n"),
    successCriteria: brief.successCriteria.join("\n"),
    maxLiteratureSources: brief.resourceLimits.maxLiteratureSources,
    maxAgentSteps: brief.resourceLimits.maxAgentSteps,
    maxToolCalls: brief.resourceLimits.maxToolCalls,
    maxRuntimeMinutes: brief.resourceLimits.maxRuntimeMinutes,
    budgetNotes: brief.budgetNotes,
    safetyBoundaries: brief.safetyBoundaries.join("\n"),
    approvedSources: brief.approvedSources,
    requestedOutputs: brief.requestedOutputs,
    informationCutoff: localDateTime(brief.informationCutoff),
    changeReason: ""
  };
}

const lines = (value: string) => value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);

function formatStatus(status?: ResearchBriefStatus) {
  if (!status) return "Not started";
  if (status === "ready-for-review") return "Ready for review";
  return status[0].toUpperCase() + status.slice(1);
}

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

function ToggleList<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled
}: {
  label: string;
  options: Array<{ value: T; label: string }>;
  value: T[];
  onChange: (next: T[]) => void;
  disabled: boolean;
}) {
  return (
    <fieldset className="field-group choice-fieldset" disabled={disabled}>
      <legend>{label}</legend>
      <div className="choice-grid">
        {options.map((option) => {
          const checked = value.includes(option.value);
          return (
            <label className="choice-option" key={option.value}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onChange(
                  checked
                    ? value.filter((item) => item !== option.value)
                    : [...value, option.value]
                )}
              />
              <span className="check-box" aria-hidden="true">{checked && <Check size={14} />}</span>
              <span>{option.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function ResearchBriefEditor({ project }: { project: Project }) {
  const queryClient = useQueryClient();
  const editable = project.status === "active" && project.id !== PUBLIC_PROJECT_ID;
  const queryKey = ["research-brief", project.id];
  const briefQuery = useQuery({
    queryKey,
    queryFn: () => api.researchBrief(project.id)
  });
  const [form, setForm] = useState<BriefFormState>(() => blankBrief(project));
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setForm(briefQuery.data?.brief ? formFromBrief(briefQuery.data.brief) : blankBrief(project));
    setNotice("");
  }, [briefQuery.data?.brief, project.id]);

  const saveMutation = useMutation({
    mutationFn: ({ status, researcherConfirmed }: {
      status: ResearchBriefStatus;
      researcherConfirmed: boolean;
    }) => {
      const payload: ResearchBriefPayload = {
        title: form.title,
        researchMode: form.researchMode,
        objective: form.objective,
        scope: lines(form.scope),
        exclusions: lines(form.exclusions),
        successCriteria: lines(form.successCriteria),
        resourceLimits: {
          maxLiteratureSources: Number(form.maxLiteratureSources),
          maxAgentSteps: Number(form.maxAgentSteps),
          maxToolCalls: Number(form.maxToolCalls),
          maxRuntimeMinutes: Number(form.maxRuntimeMinutes)
        },
        budgetNotes: form.budgetNotes,
        safetyBoundaries: lines(form.safetyBoundaries),
        approvedSources: form.approvedSources,
        requestedOutputs: form.requestedOutputs,
        informationCutoff: new Date(form.informationCutoff).toISOString(),
        approvalPolicy: "researcher-gated",
        status,
        changeReason: form.changeReason,
        researcherConfirmed
      };
      return api.saveResearchBrief(project.id, payload);
    },
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data);
      setNotice(`Version ${data.brief?.version} saved as ${formatStatus(data.brief?.status)}.`);
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Research Brief could not be saved.")
  });

  const save = (status: ResearchBriefStatus, researcherConfirmed = false) => {
    setNotice("");
    saveMutation.mutate({ status, researcherConfirmed });
  };

  const submitDraft = (event: FormEvent) => {
    event.preventDefault();
    save("draft");
  };

  const brief = briefQuery.data?.brief;
  const disabled = !editable || saveMutation.isPending;

  return (
    <section className="workspace-section brief-section" id="brief" aria-labelledby="brief-title">
      <div className="section-heading">
        <div>
          <div className="section-kicker"><FileCheck2 size={15} /> Research contract</div>
          <h2 id="brief-title">Research Brief</h2>
        </div>
        <div className={`status-badge status-${brief?.status || "missing"}`}>
          {brief?.status === "approved" && <CheckCircle2 size={15} />}
          {formatStatus(brief?.status)}{brief ? ` · v${brief.version}` : ""}
        </div>
      </div>

      {!editable && (
        <div className="boundary-notice">
          <LockKeyhole size={18} />
          <span>{project.id === PUBLIC_PROJECT_ID
            ? "Public simulation data is read-only. Select a private Project to create a Research Brief."
            : "Archived Projects are read-only."}</span>
        </div>
      )}

      {briefQuery.isLoading ? (
        <div className="loading-row"><span className="spinner" /> Loading Research Brief</div>
      ) : briefQuery.isError ? (
        <div className="error-row"><TriangleAlert size={18} /> Research Brief could not be loaded.</div>
      ) : (
        <form className="brief-form" onSubmit={submitDraft}>
          <div className="form-grid form-grid-primary">
            <label className="field-group field-span-2">
              <span>Brief title</span>
              <input
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                disabled={disabled}
                required
              />
            </label>
            <label className="field-group">
              <span>Research mode</span>
              <select
                value={form.researchMode}
                onChange={(event) => setForm({ ...form, researchMode: event.target.value as ResearchMode })}
                disabled={disabled}
              >
                <option value="reaction-optimization">Reaction optimization</option>
                <option value="reaction-discovery">Reaction discovery</option>
                <option value="mechanism">Mechanism</option>
              </select>
            </label>
            <label className="field-group">
              <span>Information cutoff</span>
              <input
                type="datetime-local"
                value={form.informationCutoff}
                max={localDateTime(new Date())}
                onChange={(event) => setForm({ ...form, informationCutoff: event.target.value })}
                disabled={disabled}
                required
              />
            </label>
            <label className="field-group field-span-2">
              <span>Objective</span>
              <textarea
                rows={3}
                value={form.objective}
                onChange={(event) => setForm({ ...form, objective: event.target.value })}
                disabled={disabled}
                required
              />
            </label>
            <label className="field-group">
              <span>Scope · one item per line</span>
              <textarea
                rows={4}
                value={form.scope}
                onChange={(event) => setForm({ ...form, scope: event.target.value })}
                disabled={disabled}
                required
              />
            </label>
            <label className="field-group">
              <span>Exclusions · one item per line</span>
              <textarea
                rows={4}
                value={form.exclusions}
                onChange={(event) => setForm({ ...form, exclusions: event.target.value })}
                disabled={disabled}
              />
            </label>
            <label className="field-group">
              <span>Success criteria · one item per line</span>
              <textarea
                rows={4}
                value={form.successCriteria}
                onChange={(event) => setForm({ ...form, successCriteria: event.target.value })}
                disabled={disabled}
                required
              />
            </label>
            <label className="field-group">
              <span>Safety boundaries · one item per line</span>
              <textarea
                rows={4}
                value={form.safetyBoundaries}
                onChange={(event) => setForm({ ...form, safetyBoundaries: event.target.value })}
                disabled={disabled}
                required
              />
            </label>
          </div>

          <div className="form-subsection">
            <h3>Run limits</h3>
            <div className="limits-grid">
              <label className="field-group"><span>Literature sources</span><input type="number" min="1" max="500" value={form.maxLiteratureSources} onChange={(event) => setForm({ ...form, maxLiteratureSources: Number(event.target.value) })} disabled={disabled} /></label>
              <label className="field-group"><span>Agent steps</span><input type="number" min="1" max="1000" value={form.maxAgentSteps} onChange={(event) => setForm({ ...form, maxAgentSteps: Number(event.target.value) })} disabled={disabled} /></label>
              <label className="field-group"><span>Tool calls</span><input type="number" min="1" max="5000" value={form.maxToolCalls} onChange={(event) => setForm({ ...form, maxToolCalls: Number(event.target.value) })} disabled={disabled} /></label>
              <label className="field-group"><span>Runtime minutes</span><input type="number" min="1" max="10080" value={form.maxRuntimeMinutes} onChange={(event) => setForm({ ...form, maxRuntimeMinutes: Number(event.target.value) })} disabled={disabled} /></label>
            </div>
            <label className="field-group">
              <span>Budget notes</span>
              <input value={form.budgetNotes} onChange={(event) => setForm({ ...form, budgetNotes: event.target.value })} disabled={disabled} />
            </label>
          </div>

          <div className="form-grid">
            <ToggleList label="Approved sources" options={sourceOptions} value={form.approvedSources} onChange={(approvedSources) => setForm({ ...form, approvedSources })} disabled={disabled} />
            <ToggleList label="Requested outputs" options={outputOptions} value={form.requestedOutputs} onChange={(requestedOutputs) => setForm({ ...form, requestedOutputs })} disabled={disabled} />
          </div>

          <label className="field-group">
            <span>Change reason</span>
            <input
              value={form.changeReason}
              onChange={(event) => setForm({ ...form, changeReason: event.target.value })}
              disabled={disabled}
              required
              placeholder={brief ? "What changed in this version?" : "Why is this brief being created?"}
            />
          </label>

          <div className="form-actions">
            <div className={`save-notice ${saveMutation.isError ? "is-error" : ""}`} role="status">
              {notice}
            </div>
            <button className="button button-secondary" type="submit" disabled={disabled}>
              <Save size={16} /> Save draft
            </button>
            <button className="button button-secondary" type="button" disabled={disabled} onClick={() => save("ready-for-review")}>
              <FileClock size={16} /> Send to review
            </button>
            <button className="button button-primary" type="button" disabled={disabled} onClick={() => save("approved", true)}>
              <CheckCircle2 size={16} /> Approve brief
            </button>
          </div>
        </form>
      )}

      {!!briefQuery.data?.versions.length && (
        <div className="version-history">
          <h3>Version history</h3>
          <div className="version-list">
            {briefQuery.data.versions.map((version) => (
              <div className="version-row" key={`${version.id}-${version.version}`}>
                <span className="version-number">v{version.version}</span>
                <div><strong>{formatStatus(version.status)}</strong><small>{version.changeReason}</small></div>
                <time>{formatTimestamp(version.createdAt)}</time>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function ConversationPanel({ agentLabel }: { agentLabel: string }) {
  return (
    <section className="workspace-section conversation-section" id="conversation" aria-labelledby="conversation-title">
      <div className="section-heading compact-heading">
        <div>
          <div className="section-kicker"><MessageSquareText size={15} /> Research conversation</div>
          <h2 id="conversation-title">Agent workspace</h2>
        </div>
        <div className="status-badge status-offline"><span className="status-dot" />{agentLabel}</div>
      </div>
      <div className="conversation-body">
        <div className="system-message">
          <Bot size={19} />
          <div>
            <strong>Agent runtime is not connected</strong>
            <p>Research Brief editing and version review remain available.</p>
          </div>
        </div>
      </div>
      <div className="composer">
        <textarea rows={3} disabled aria-label="Message Agent" placeholder="Agent runtime required" />
        <button className="icon-button" type="button" disabled title="Send message">
          <Send size={18} />
        </button>
      </div>
    </section>
  );
}

function OperationsPanel({ project, brief }: { project: Project; brief?: ResearchBrief | null }) {
  const steps = [
    { label: "Research Brief", state: brief?.status === "approved" ? "complete" : "current" },
    { label: "Workflow plan", state: "pending" },
    { label: "Literature search", state: "pending" },
    { label: "Structured extraction", state: "pending" },
    { label: "Researcher review", state: "pending" }
  ];
  return (
    <section className="operations-grid" id="operations" aria-label="Research operations">
      <div className="workspace-section team-section">
        <div className="section-heading compact-heading"><div><div className="section-kicker"><UsersRound size={15} /> Agent team</div><h2>Roles</h2></div></div>
        <div className="role-list">
          {["Supervisor / Planner", "Literature Researcher", "Chemistry Extractor", "Verifier / Auditor"].map((role) => (
            <div className="role-row" key={role}><span>{role}</span><small>Planned</small></div>
          ))}
        </div>
      </div>
      <div className="workspace-section timeline-section">
        <div className="section-heading compact-heading"><div><div className="section-kicker"><Clock3 size={15} /> Run timeline</div><h2>Current workflow</h2></div></div>
        <div className="timeline-list">
          {steps.map((step, index) => (
            <div className={`timeline-row is-${step.state}`} key={step.label}>
              <span className="timeline-index">{String(index + 1).padStart(2, "0")}</span>
              <span>{step.label}</span>
              <small>{step.state === "complete" ? "Complete" : step.state === "current" ? "Active" : "Waiting"}</small>
            </div>
          ))}
        </div>
      </div>
      <div className="workspace-section review-section" id="reviews">
        <div className="section-heading compact-heading"><div><div className="section-kicker"><ShieldCheck size={15} /> Researcher control</div><h2>Review queue</h2></div></div>
        <div className="review-state">
          {brief?.status === "ready-for-review" ? <FileClock size={22} /> : <CheckCircle2 size={22} />}
          <div>
            <strong>{brief?.status === "ready-for-review" ? "Research Brief awaiting approval" : "No pending review"}</strong>
            <small>{brief ? `${brief.title} · version ${brief.version}` : project.name}</small>
          </div>
        </div>
      </div>
      <div className="workspace-section source-section" id="sources">
        <div className="section-heading compact-heading"><div><div className="section-kicker"><Library size={15} /> Retrieval boundary</div><h2>Approved sources</h2></div></div>
        <div className="source-list">
          {(brief?.approvedSources || []).length
            ? brief!.approvedSources.map((source) => <span key={source}>{sourceOptions.find((item) => item.value === source)?.label}</span>)
            : <small>No source scope approved.</small>}
        </div>
      </div>
    </section>
  );
}

function RouteHeading({ kicker, title, subtitle }: { kicker: string; title: string; subtitle: string }) {
  return (
    <header className="route-heading">
      <div><span className="page-kicker">{kicker}</span><h1>{title}</h1><p>{subtitle}</p></div>
    </header>
  );
}

function ProjectRequired({ project, children }: { project?: Project; children: ReactNode }) {
  if (project) return children;
  return (
    <section className="empty-workspace">
      <Archive size={24} />
      <h1>No Project selected</h1>
      <ContextLink to="/projects">Open Projects <FolderKanban size={15} /></ContextLink>
    </section>
  );
}

function CommandCenterPage({
  project,
  brief,
  providerModel,
  providerConfigured,
  storageLabel
}: {
  project?: Project;
  brief?: ResearchBrief | null;
  providerModel?: string | null;
  providerConfigured: boolean;
  storageLabel?: string;
}) {
  return (
    <ProjectRequired project={project}>
      <div className="route-page">
        <section className="page-heading">
          <div><div className="page-kicker">Research operations · {project?.programName}</div><h1>Command Center</h1><p>{project?.name}</p></div>
          <div className="page-state"><span className="status-dot online" /><div><strong>API connected</strong><small>{storageLabel || "Checking storage"}</small></div></div>
        </section>
        <section className="metric-strip" aria-label="Project status">
          <div><small>Brief status</small><strong>{formatStatus(brief?.status)}</strong></div>
          <div><small>Brief version</small><strong>{brief ? `v${brief.version}` : "--"}</strong></div>
          <div><small>Evidence</small><strong>{project?.evidenceCount}</strong></div>
          <div><small>Hypotheses</small><strong>{project?.hypothesisCount}</strong></div>
          <div><small>Model provider</small><strong className={providerConfigured ? "text-positive" : "text-warning"}>{providerModel || "Not configured"}</strong></div>
          <div><small>Agent runtime</small><strong className="text-warning">Not connected</strong></div>
        </section>
        <div className="command-grid">
          <section className="workspace-section command-summary">
            <div className="section-heading compact-heading"><div><div className="section-kicker"><FileCheck2 size={15} /> Research contract</div><h2>Research Brief</h2></div><span className={`status-badge status-${brief?.status || "missing"}`}>{formatStatus(brief?.status)}</span></div>
            <div className="command-body"><strong>{brief?.title || "No Brief recorded"}</strong><p>{brief?.objective || project?.objective}</p><ContextLink className="inline-command" to="/brief">Open Research Brief <ChevronRight size={15} /></ContextLink></div>
          </section>
          <section className="workspace-section command-summary">
            <div className="section-heading compact-heading"><div><div className="section-kicker"><MessageSquareText size={15} /> Research conversation</div><h2>Agent workspace</h2></div><span className="status-badge status-offline">Offline</span></div>
            <div className="command-body"><strong>Harness not connected</strong><p>Provider configuration is separate from Agent execution.</p><ContextLink className="inline-command" to="/conversation">Open conversation <ChevronRight size={15} /></ContextLink></div>
          </section>
          <section className="workspace-section command-summary">
            <div className="section-heading compact-heading"><div><div className="section-kicker"><UsersRound size={15} /> Workflow control</div><h2>Agent Team</h2></div></div>
            <div className="command-body"><strong>4 planned roles</strong><p>Supervisor, Literature Researcher, Chemistry Extractor and Verifier.</p><ContextLink className="inline-command" to="/team">Open Agent Team <ChevronRight size={15} /></ContextLink></div>
          </section>
          <section className="workspace-section command-summary">
            <div className="section-heading compact-heading"><div><div className="section-kicker"><ShieldCheck size={15} /> Researcher control</div><h2>Review Queue</h2></div></div>
            <div className="command-body"><strong>{brief?.status === "ready-for-review" ? "1 pending item" : "No pending review"}</strong><p>{brief ? `${brief.title} · version ${brief.version}` : project?.name}</p><ContextLink className="inline-command" to="/reviews">Open Review Queue <ChevronRight size={15} /></ContextLink></div>
          </section>
        </div>
      </div>
    </ProjectRequired>
  );
}

function ReviewPage({ project, brief }: { project?: Project; brief?: ResearchBrief | null }) {
  return (
    <ProjectRequired project={project}>
      <div className="route-page">
        <RouteHeading kicker="Researcher control" title="Review Queue" subtitle={project?.name || ""} />
        <section className="workspace-section route-content-panel">
          <div className="review-state">
            {brief?.status === "ready-for-review" ? <FileClock size={22} /> : <CheckCircle2 size={22} />}
            <div><strong>{brief?.status === "ready-for-review" ? "Research Brief awaiting approval" : "No pending review"}</strong><small>{brief ? `${brief.title} · version ${brief.version}` : "No Research Brief"}</small></div>
          </div>
          {brief?.status === "ready-for-review" && <ContextLink className="inline-command panel-command" to="/brief">Review Brief <ChevronRight size={15} /></ContextLink>}
        </section>
      </div>
    </ProjectRequired>
  );
}

function SourcesPage({ project, brief }: { project?: Project; brief?: ResearchBrief | null }) {
  return (
    <ProjectRequired project={project}>
      <div className="route-page">
        <RouteHeading kicker="Retrieval boundary" title="Sources" subtitle={project?.name || ""} />
        <section className="workspace-section route-content-panel">
          <div className="section-heading compact-heading"><div><div className="section-kicker"><Library size={15} /> Research Brief scope</div><h2>Approved sources</h2></div></div>
          <div className="source-list large-source-list">{brief?.approvedSources?.length ? brief.approvedSources.map((source) => <span key={source}>{sourceOptions.find((item) => item.value === source)?.label}</span>) : <small>No source scope approved.</small>}</div>
          <a className="inline-command panel-command" href="/#literature">Open V1 Literature <ExternalLink size={15} /></a>
        </section>
      </div>
    </ProjectRequired>
  );
}

function ConnectionsPage({ project }: { project?: Project }) {
  return (
    <ProjectRequired project={project}>
      <div className="route-page">
        <RouteHeading kicker="Cross-project continuity" title="Connections" subtitle={project?.name || ""} />
        <section className="workspace-section migration-panel"><Network size={24} /><div><strong>V1 workspace active</strong><p>Relationships, inherited records and Program knowledge returns remain in the verified V1 workspace.</p></div><a className="button button-primary" href="/#connections">Open Connections <ExternalLink size={15} /></a></section>
      </div>
    </ProjectRequired>
  );
}

export function App() {
  const [searchParams, setSearchParams] = useSearchParams();
  const programsQuery = useQuery({ queryKey: ["programs"], queryFn: api.programs });
  const projectsQuery = useQuery({ queryKey: ["projects"], queryFn: api.projects });
  const statusQuery = useQuery({ queryKey: ["system-status"], queryFn: api.systemStatus });
  const programs = programsQuery.data?.programs || [];
  const projects = projectsQuery.data?.projects || [];
  const requestedProgramId = searchParams.get("programId") || "";
  const requestedProjectId = searchParams.get("projectId") || "";

  useEffect(() => {
    if (!programs.length) return;
    const currentProgram = programs.find((program) => program.id === requestedProgramId);
    if (currentProgram) {
      const currentProject = projects.find((project) => project.id === requestedProjectId && project.programId === currentProgram.id);
      if (currentProject || (!requestedProjectId && !projects.some((project) => project.programId === currentProgram.id))) return;
      const nextProject = projects.find((project) => project.programId === currentProgram.id && project.status === "active" && project.id !== PUBLIC_PROJECT_ID)
        || projects.find((project) => project.programId === currentProgram.id && project.status === "active")
        || projects.find((project) => project.programId === currentProgram.id);
      setSearchParams({ programId: currentProgram.id, ...(nextProject ? { projectId: nextProject.id } : {}) }, { replace: true });
      return;
    }
    const preferred = projects.find((project) => project.status === "active" && project.id !== PUBLIC_PROJECT_ID)
      || projects.find((project) => project.status === "active")
      || projects[0];
    const programId = preferred?.programId || programs.find((program) => program.status === "active")?.id || programs[0].id;
    setSearchParams({ programId, ...(preferred ? { projectId: preferred.id } : {}) }, { replace: true });
  }, [projects, programs, requestedProjectId, requestedProgramId, setSearchParams]);

  const availableProjects = useMemo(() => projects.filter((project) => project.programId === requestedProgramId), [projects, requestedProgramId]);
  const project = projects.find((item) => item.id === requestedProjectId);
  const overviewBriefQuery = useQuery({ queryKey: ["research-brief", project?.id], queryFn: () => api.researchBrief(project!.id), enabled: Boolean(project) });
  const brief = overviewBriefQuery.data?.brief;

  const selectContext = (programId: string, projectId?: string) => setSearchParams({ programId, ...(projectId ? { projectId } : {}) });
  const changeProgram = (programId: string) => {
    const nextProject = projects.find((item) => item.programId === programId && item.status === "active" && item.id !== PUBLIC_PROJECT_ID)
      || projects.find((item) => item.programId === programId && item.status === "active")
      || projects.find((item) => item.programId === programId);
    selectContext(programId, nextProject?.id);
  };
  const contextSearch = searchParams.toString();
  const routeTo = (pathname: string) => ({ pathname, search: contextSearch });
  const navigation = [
    { path: "/", label: "Command Center", icon: Database, end: true },
    { path: "/programs", label: "Programs", icon: Layers3 },
    { path: "/projects", label: "Projects", icon: FolderKanban },
    { path: "/conversation", label: "Conversation", icon: MessageSquareText },
    { path: "/brief", label: "Research Brief", icon: FileCheck2 },
    { path: "/team", label: "Agent Team", icon: UsersRound },
    { path: "/reviews", label: "Review Queue", icon: ShieldCheck },
    { path: "/sources", label: "Sources", icon: Search },
    { path: "/connections", label: "Connections", icon: Network }
  ];

  if (programsQuery.isLoading || projectsQuery.isLoading) return <main className="initial-loading"><span className="spinner" /> Loading Auto R</main>;

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" to={routeTo("/")} aria-label="Auto R V2 home"><span className="brand-mark"><FlaskConical size={20} /></span><span><strong>AUTO R</strong><small>V2 Research Operations</small></span></Link>
        <div className="context-controls">
          <label><span>Program</span><select value={requestedProgramId} onChange={(event) => changeProgram(event.target.value)}>{programs.map((program) => <option key={program.id} value={program.id}>{program.name}</option>)}</select></label>
          <ChevronRight size={16} aria-hidden="true" />
          <label><span>Project</span><select value={requestedProjectId} disabled={!availableProjects.length} onChange={(event) => selectContext(requestedProgramId, event.target.value)}>{!availableProjects.length && <option value="">No Projects</option>}{availableProjects.map((item) => <option key={item.id} value={item.id}>{item.name}{item.status === "archived" ? " · Archived" : ""}</option>)}</select></label>
        </div>
        <a className="legacy-link" href="/#overview"><ExternalLink size={15} /> V1 workspaces</a>
      </header>

      <aside className="sidebar" aria-label="V2 navigation">
        <nav>{navigation.map(({ path, label, icon: Icon, end }) => <NavLink key={path} to={routeTo(path)} end={end} title={label}><Icon size={18} /><span>{label}</span></NavLink>)}</nav>
        <div className="sidebar-state"><span className="status-dot" /><div><strong>Agent offline</strong><small>Harness not connected</small></div></div>
      </aside>

      <main className="main-content">
        <Routes>
          <Route index element={<CommandCenterPage project={project} brief={brief} providerModel={statusQuery.data?.modelProvider.model} providerConfigured={statusQuery.data?.modelProvider.status === "configured"} storageLabel={statusQuery.data?.storage.label} />} />
          <Route path="programs" element={<ManagementPage mode="programs" programs={programs} projects={projects} activeProgramId={requestedProgramId} activeProjectId={requestedProjectId} onSelect={selectContext} />} />
          <Route path="projects" element={<ManagementPage mode="projects" programs={programs} projects={projects} activeProgramId={requestedProgramId} activeProjectId={requestedProjectId} onSelect={selectContext} />} />
          <Route path="conversation" element={<ProjectRequired project={project}><div className="route-page"><RouteHeading kicker="Research conversation" title="Agent Workspace" subtitle={project?.name || ""} /><ConversationPanel agentLabel={statusQuery.data?.agent.label || "Not configured"} /></div></ProjectRequired>} />
          <Route path="brief" element={<ProjectRequired project={project}><div className="route-page"><RouteHeading kicker="Research contract" title="Research Brief" subtitle={project?.name || ""} /><ResearchBriefEditor project={project!} /></div></ProjectRequired>} />
          <Route path="team" element={<ProjectRequired project={project}><div className="route-page"><RouteHeading kicker="Workflow control" title="Agent Team" subtitle={project?.name || ""} /><OperationsPanel project={project!} brief={brief} /></div></ProjectRequired>} />
          <Route path="reviews" element={<ReviewPage project={project} brief={brief} />} />
          <Route path="sources" element={<SourcesPage project={project} brief={brief} />} />
          <Route path="connections" element={<ConnectionsPage project={project} />} />
          <Route path="*" element={<Navigate to={routeTo("/")} replace />} />
        </Routes>
      </main>
    </div>
  );
}
