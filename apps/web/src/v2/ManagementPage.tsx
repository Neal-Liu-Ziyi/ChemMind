import { FormEvent, useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  CheckCircle2,
  FolderKanban,
  Layers3,
  LockKeyhole,
  Plus,
  RotateCcw,
  Trash2,
  TriangleAlert,
  X
} from "lucide-react";
import { api, ApiError } from "./api";
import type { Program, Project, ProjectPayload } from "./types";
import { ProgramGraphLandscapePanel } from "./ProgramGraphLandscapePanel";
import {ProgramExperiencePanel} from "./ProgramExperiencePanel";
import { useTranslation } from "./localization";

const PUBLIC_PROJECT_ID = "PRJ-PUBLIC-001";
const lines = (value: string) => value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);

type LifecycleFilter = "active" | "archived" | "all";
type LifecycleAction = "archive" | "restore" | "delete";

interface LifecycleTarget {
  entityType: "program" | "project";
  action: LifecycleAction;
  id: string;
  name: string;
  programId?: string;
  counts?: Record<string, number>;
}

interface ManagementPageProps {
  mode: "programs" | "projects";
  programs: Program[];
  projects: Project[];
  activeProgramId: string;
  activeProjectId: string;
  onSelect: (programId: string, projectId?: string) => void;
}

const initialProjectForm = {
  name: "",
  objective: "",
  constraints: "",
  successCriteria: "",
  budgetNotes: "",
  safetyConstraints: "Researcher approval before every proposed experiment",
  stopConditions: "Stop when the success criteria are met or a safety boundary is reached"
};

function researchModeLabel(project: Project, t: (english: string, chinese: string) => string) {
  if (project.id === PUBLIC_PROJECT_ID) return t("Public sandbox", "公共沙盒");
  if (project.researchMode === "reaction-optimization") return t("Reaction Optimization", "反应优化");
  if (project.researchMode === "reaction-discovery") return t("Reaction Discovery", "新反应发现");
  if (project.researchMode === "mechanism") return t("Mechanism", "机理研究");
  return t("Brief not set", "未设置简报");
}

function SegmentedFilter({ value, onChange }: {
  value: LifecycleFilter;
  onChange: (value: LifecycleFilter) => void;
}) {
  const { t, term } = useTranslation();
  return (
    <div className="segmented-control" role="group" aria-label={t("Lifecycle filter", "生命周期筛选")}>
      {(["active", "archived", "all"] as LifecycleFilter[]).map((option) => (
        <button
          type="button"
          key={option}
          className={value === option ? "is-active" : ""}
          onClick={() => onChange(option)}
        >
          {option === "all" ? t("All", "全部") : term(option)}
        </button>
      ))}
    </div>
  );
}

function LifecycleDialog({ target, busy, error, onClose, onConfirm }: {
  target: LifecycleTarget | null;
  busy: boolean;
  error: string;
  onClose: () => void;
  onConfirm: (confirmationName: string) => void;
}) {
  const [confirmationName, setConfirmationName] = useState("");

  useEffect(() => {
    setConfirmationName("");
    if (!target) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [target, busy, onClose]);

  if (!target) return null;
  const deleting = target.action === "delete";
  const actionLabel = target.action[0].toUpperCase() + target.action.slice(1);
  const entityLabel = target.entityType === "program" ? "Program" : "Project";
  const countEntries = Object.entries(target.counts || {}).filter(([, count]) => count > 0);

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) onClose();
    }}>
      <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="lifecycle-dialog-title">
        <div className="dialog-heading">
          <div>
            <span className="section-kicker">Lifecycle control</span>
            <h2 id="lifecycle-dialog-title">{actionLabel} {entityLabel}</h2>
          </div>
          <button className="icon-button dialog-close" type="button" onClick={onClose} disabled={busy} title="Close dialog" aria-label="Close dialog"><X size={18} /></button>
        </div>
        <div className="dialog-content">
          <strong>{target.name}</strong>
          {target.action === "archive" && <p>The record becomes read-only. Existing research records are preserved.</p>}
          {target.action === "restore" && <p>The record returns to active use under its existing Program boundary.</p>}
          {deleting && <p>This permanently removes the archived local record. The server will reject deletion if retained provenance depends on it.</p>}
          {!!countEntries.length && deleting && (
            <div className="deletion-counts">
              {countEntries.map(([label, count]) => <span key={label}><strong>{count}</strong>{label}</span>)}
            </div>
          )}
          {deleting && (
            <label className="field-group confirmation-field">
              <span>Type the exact name to confirm</span>
              <input value={confirmationName} onChange={(event) => setConfirmationName(event.target.value)} autoFocus disabled={busy} />
            </label>
          )}
          {error && <div className="dialog-error"><TriangleAlert size={17} />{error}</div>}
        </div>
        <div className="dialog-actions">
          <button className="button button-secondary" type="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button
            className={`button ${deleting ? "button-danger" : "button-primary"}`}
            type="button"
            onClick={() => onConfirm(confirmationName)}
            disabled={busy || (deleting && confirmationName !== target.name)}
          >
            {target.action === "archive" && <Archive size={16} />}
            {target.action === "restore" && <RotateCcw size={16} />}
            {deleting && <Trash2 size={16} />}
            {busy ? "Working" : `${actionLabel} ${entityLabel}`}
          </button>
        </div>
      </section>
    </div>
  );
}

export function ManagementPage({
  mode,
  programs,
  projects,
  activeProgramId,
  activeProjectId,
  onSelect
}: ManagementPageProps) {
  const { t, term } = useTranslation();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState("");
  const [programForm, setProgramForm] = useState({ name: "", description: "" });
  const [projectForm, setProjectForm] = useState(initialProjectForm);
  const [filter, setFilter] = useState<LifecycleFilter>("active");
  const [lifecycleTarget, setLifecycleTarget] = useState<LifecycleTarget | null>(null);
  const [lifecycleError, setLifecycleError] = useState("");
  const program = programs.find((item) => item.id === activeProgramId);
  const programProjects = projects.filter((item) => item.programId === activeProgramId);
  const filteredPrograms = programs.filter((item) => filter === "all" || item.status === filter);
  const filteredProjects = programProjects.filter((item) => filter === "all" || item.status === filter);
  const canCreateProject = Boolean(program && program.status === "active");

  const refreshLists = async () => {
    const [programPayload, projectPayload] = await Promise.all([api.programs(), api.projects()]);
    queryClient.setQueryData(["programs"], programPayload);
    queryClient.setQueryData(["projects"], projectPayload);
    return { programs: programPayload.programs, projects: projectPayload.projects };
  };

  const createProgram = useMutation({
    mutationFn: api.createProgram,
    onSuccess: async ({ program: created }) => {
      await refreshLists();
      setProgramForm({ name: "", description: "" });
      setNotice(`${created.name} created.`);
      setFilter("active");
      onSelect(created.id);
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Program could not be created.")
  });

  const createProject = useMutation({
    mutationFn: api.createProject,
    onSuccess: async ({ project: created }) => {
      await refreshLists();
      setProjectForm(initialProjectForm);
      setNotice(`${created.name} created and selected.`);
      setFilter("active");
      onSelect(created.programId, created.id);
    },
    onError: (error) => setNotice(error instanceof ApiError ? error.message : "Project could not be created.")
  });

  const lifecycleMutation = useMutation({
    mutationFn: async ({ target, confirmationName }: {
      target: LifecycleTarget;
      confirmationName: string;
    }) => {
      if (target.entityType === "program") {
        if (target.action === "archive") return api.archiveProgram(target.id);
        if (target.action === "restore") return api.restoreProgram(target.id);
        return api.deleteProgram(target.id, confirmationName);
      }
      if (target.action === "archive") return api.archiveProject(target.id);
      if (target.action === "restore") return api.restoreProject(target.id);
      return api.deleteProject(target.id, confirmationName);
    },
    onSuccess: async (_, { target }) => {
      const fresh = await refreshLists();
      setLifecycleTarget(null);
      setLifecycleError("");
      setNotice(`${target.name} ${target.action === "delete" ? "deleted" : `${target.action}d`}.`);
      setFilter(target.action === "restore" ? "active" : target.action === "archive" ? "archived" : filter);

      if (target.entityType === "program") {
        if (target.action === "restore") {
          const restoredProject = fresh.projects.find((item) => item.programId === target.id && item.status === "active");
          onSelect(target.id, restoredProject?.id);
        } else if (activeProgramId === target.id) {
          const fallbackProgram = fresh.programs.find((item) => item.status === "active" && item.id !== target.id)
            || fresh.programs.find((item) => item.id !== target.id);
          const fallbackProject = fresh.projects.find((item) => item.programId === fallbackProgram?.id && item.status === "active");
          if (fallbackProgram) onSelect(fallbackProgram.id, fallbackProject?.id);
        }
        return;
      }

      if (target.action === "restore") {
        onSelect(target.programId!, target.id);
      } else if (activeProjectId === target.id) {
        const fallbackProject = fresh.projects.find((item) =>
          item.programId === target.programId && item.status === "active" && item.id !== target.id
        );
        onSelect(target.programId!, fallbackProject?.id);
      }
    },
    onError: (error) => setLifecycleError(
      error instanceof ApiError ? error.message : "Lifecycle action could not be completed."
    )
  });

  const openLifecycle = (target: LifecycleTarget) => {
    setLifecycleError("");
    setLifecycleTarget(target);
  };

  const submitProgram = (event: FormEvent) => {
    event.preventDefault();
    setNotice("");
    createProgram.mutate(programForm);
  };

  const submitProject = (event: FormEvent) => {
    event.preventDefault();
    setNotice("");
    const payload: ProjectPayload = {
      programId: activeProgramId,
      name: projectForm.name,
      objective: projectForm.objective,
      constraints: lines(projectForm.constraints),
      successCriteria: lines(projectForm.successCriteria),
      budgetNotes: projectForm.budgetNotes,
      safetyConstraints: lines(projectForm.safetyConstraints),
      stopConditions: lines(projectForm.stopConditions)
    };
    createProject.mutate(payload);
  };

  const isError = createProgram.isError || createProject.isError;

  if (mode === "programs") {
    return (
      <div className="route-page">
        <header className="route-heading">
          <div><span className="page-kicker">{t("Research portfolio", "研究组合")}</span><h1>{t("Programs", "研究计划")}</h1><p>{t("Chemistry research directions", "化学研究方向")}</p></div>
          <span className="count-label">{t(`${programs.length} total`, `共 ${programs.length} 个`)}</span>
        </header>
        <div className="management-grid">
          <section className="workspace-section management-list" aria-labelledby="program-list-title">
            <div className="section-heading compact-heading management-heading">
              <div><div className="section-kicker"><Layers3 size={15} /> {t("Program registry", "计划注册表")}</div><h2 id="program-list-title">{t("Programs", "研究计划")}</h2></div>
              <SegmentedFilter value={filter} onChange={setFilter} />
            </div>
            <div className="record-list">
              {filteredPrograms.map((item) => {
                const deleteBlocked = item.projectCount > 0 || item.literatureCount > 0
                  || item.landscapeCount > 0 || item.opportunityCount > 0;
                const archiveBlocked = item.activeProjectCount > 0;
                return (
                  <div className={`record-row ${item.id === activeProgramId ? "is-selected" : ""}`} key={item.id}>
                    <button className="record-main" type="button" onClick={() => onSelect(item.id)} aria-label={`Select ${item.name}`}>
                      <span className="record-icon"><Layers3 size={17} /></span>
                      <span className="record-copy"><strong>{item.name}</strong><small>{item.description || t("No description", "无描述")}</small></span>
                      <span className="record-meta"><strong>{item.projectCount}</strong><small>{t("Projects", "项目")}</small></span>
                      <span className={`record-status status-${item.status}`}>{term(item.status)}</span>
                    </button>
                    <div className="record-actions">
                      {item.protected ? (
                        <button className="record-action" type="button" disabled title="Default Chemistry Program is protected" aria-label={`${item.name} is protected`}><LockKeyhole size={16} /></button>
                      ) : item.status === "active" ? (
                        <button className="record-action" type="button" disabled={archiveBlocked} title={archiveBlocked ? "Archive every active Project first" : "Archive Program"} aria-label={`Archive ${item.name}`} onClick={() => openLifecycle({ entityType: "program", action: "archive", id: item.id, name: item.name })}><Archive size={16} /></button>
                      ) : (
                        <>
                          <button className="record-action" type="button" title="Restore Program" aria-label={`Restore ${item.name}`} onClick={() => openLifecycle({ entityType: "program", action: "restore", id: item.id, name: item.name })}><RotateCcw size={16} /></button>
                          <button className="record-action danger-action" type="button" disabled={deleteBlocked} title={deleteBlocked ? "Program must be empty before deletion" : "Delete Program"} aria-label={`Delete ${item.name}`} onClick={() => openLifecycle({ entityType: "program", action: "delete", id: item.id, name: item.name, counts: { Projects: item.projectCount, Literature: item.literatureCount, Landscape: item.landscapeCount, Opportunities: item.opportunityCount } })}><Trash2 size={16} /></button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {!filteredPrograms.length && <div className="empty-records"><TriangleAlert size={18} /> {t(`No ${filter} Programs.`, `没有${term(filter)}的研究计划。`)}</div>}
            </div>
          </section>
          <section className="workspace-section create-panel" aria-labelledby="create-program-title">
            <div className="section-heading compact-heading"><div><div className="section-kicker"><Plus size={15} /> {t("New direction", "新研究方向")}</div><h2 id="create-program-title">{t("Create Program", "创建研究计划")}</h2></div></div>
            <form className="management-form" onSubmit={submitProgram}>
              <label className="field-group"><span>{t("Name", "名称")}</span><input value={programForm.name} onChange={(event) => setProgramForm({ ...programForm, name: event.target.value })} required /></label>
              <label className="field-group"><span>{t("Description", "描述")}</span><textarea rows={5} value={programForm.description} onChange={(event) => setProgramForm({ ...programForm, description: event.target.value })} /></label>
              <div className={`management-notice ${isError ? "is-error" : ""}`}>{notice}</div>
              <button className="button button-primary" type="submit" disabled={createProgram.isPending}><Plus size={16} /> {t("Create Program", "创建研究计划")}</button>
            </form>
          </section>
        </div>
        <ProgramGraphLandscapePanel program={program} projects={projects} />
        <ProgramExperiencePanel program={program} projects={projects}/>
        <LifecycleDialog target={lifecycleTarget} busy={lifecycleMutation.isPending} error={lifecycleError} onClose={() => setLifecycleTarget(null)} onConfirm={(confirmationName) => lifecycleMutation.mutate({ target: lifecycleTarget!, confirmationName })} />
      </div>
    );
  }

  return (
    <div className="route-page">
      <header className="route-heading">
        <div><span className="page-kicker">{program?.name || t("Research Program", "研究计划")}</span><h1>{t("Projects", "项目")}</h1><p>{t("Research workspaces and mission boundaries", "研究工作空间与任务边界")}</p></div>
        <span className="count-label">{t(`${programProjects.length} in Program`, `计划内 ${programProjects.length} 个`)}</span>
      </header>
      <div className="management-grid project-management-grid">
        <section className="workspace-section management-list" aria-labelledby="project-list-title">
          <div className="section-heading compact-heading management-heading">
            <div><div className="section-kicker"><FolderKanban size={15} /> {t("Project registry", "项目注册表")}</div><h2 id="project-list-title">{program?.name || t("Projects", "项目")}</h2></div>
            <SegmentedFilter value={filter} onChange={setFilter} />
          </div>
          <div className="record-list">
            {filteredProjects.map((item) => (
              <div className={`record-row ${item.id === activeProjectId ? "is-selected" : ""}`} key={item.id}>
                <button className="record-main" type="button" onClick={() => onSelect(item.programId, item.id)} aria-label={`Select ${item.name}`}>
                  <span className="record-icon"><FolderKanban size={17} /></span>
                  <span className="record-copy"><span className="record-title-line"><strong>{item.name}</strong><em className={`project-mode-tag ${item.researchMode ? "has-mode" : ""}`}>{researchModeLabel(item, t)}</em></span><small>{item.objective}</small></span>
                  <span className="record-meta"><strong>{item.evidenceCount}</strong><small>{t("Evidence", "证据")}</small></span>
                  <span className={`record-status status-${item.status}`}>{term(item.status)}</span>
                </button>
                <div className="record-actions">
                  {item.id === PUBLIC_PROJECT_ID ? (
                    <button className="record-action" type="button" disabled title="Public simulation sandbox is protected" aria-label={`${item.name} is protected`}><LockKeyhole size={16} /></button>
                  ) : item.status === "active" ? (
                    <button className="record-action" type="button" title="Archive Project" aria-label={`Archive ${item.name}`} onClick={() => openLifecycle({ entityType: "project", action: "archive", id: item.id, name: item.name, programId: item.programId })}><Archive size={16} /></button>
                  ) : (
                    <>
                      <button className="record-action" type="button" disabled={program?.status !== "active"} title={program?.status !== "active" ? "Restore the Program first" : "Restore Project"} aria-label={`Restore ${item.name}`} onClick={() => openLifecycle({ entityType: "project", action: "restore", id: item.id, name: item.name, programId: item.programId })}><RotateCcw size={16} /></button>
                      <button className="record-action danger-action" type="button" title="Delete Project" aria-label={`Delete ${item.name}`} onClick={() => openLifecycle({ entityType: "project", action: "delete", id: item.id, name: item.name, programId: item.programId, counts: { Evidence: item.evidenceCount, Hypotheses: item.hypothesisCount, Literature: item.literatureCount, Experiments: item.experimentCount } })}><Trash2 size={16} /></button>
                    </>
                  )}
                </div>
              </div>
            ))}
            {!filteredProjects.length && <div className="empty-records"><TriangleAlert size={18} /> {t(`No ${filter} Projects in this Program.`, `此计划中没有${term(filter)}的项目。`)}</div>}
          </div>
        </section>
        <section className="workspace-section create-panel" aria-labelledby="create-project-title">
          <div className="section-heading compact-heading"><div><div className="section-kicker"><Plus size={15} /> {t("New workspace", "新工作空间")}</div><h2 id="create-project-title">{t("Create Project", "创建项目")}</h2></div></div>
          <form className="management-form" onSubmit={submitProject}>
            {!canCreateProject && <div className="form-boundary"><LockKeyhole size={17} /> {t("Select or restore an active Program before creating a Project.", "创建项目前，请选择或恢复一个有效研究计划。")}</div>}
            <fieldset className="form-fieldset" disabled={!canCreateProject || createProject.isPending}>
              <label className="field-group"><span>{t("Program", "研究计划")}</span><select value={canCreateProject ? activeProgramId : ""} onChange={(event) => onSelect(event.target.value)} required><option value="" disabled>{t("Select active Program", "选择有效研究计划")}</option>{programs.filter((item) => item.status === "active").map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label className="field-group"><span>{t("Name", "名称")}</span><input value={projectForm.name} onChange={(event) => setProjectForm({ ...projectForm, name: event.target.value })} required /></label>
              <label className="field-group"><span>{t("Objective", "目标")}</span><textarea rows={3} value={projectForm.objective} onChange={(event) => setProjectForm({ ...projectForm, objective: event.target.value })} required /></label>
              <div className="management-form-grid">
                <label className="field-group"><span>{t("Constraints · one per line", "约束条件 · 每行一项")}</span><textarea rows={4} value={projectForm.constraints} onChange={(event) => setProjectForm({ ...projectForm, constraints: event.target.value })} required /></label>
                <label className="field-group"><span>{t("Success criteria · one per line", "成功标准 · 每行一项")}</span><textarea rows={4} value={projectForm.successCriteria} onChange={(event) => setProjectForm({ ...projectForm, successCriteria: event.target.value })} required /></label>
                <label className="field-group"><span>{t("Safety constraints · one per line", "安全约束 · 每行一项")}</span><textarea rows={4} value={projectForm.safetyConstraints} onChange={(event) => setProjectForm({ ...projectForm, safetyConstraints: event.target.value })} required /></label>
                <label className="field-group"><span>{t("Stop conditions · one per line", "停止条件 · 每行一项")}</span><textarea rows={4} value={projectForm.stopConditions} onChange={(event) => setProjectForm({ ...projectForm, stopConditions: event.target.value })} required /></label>
              </div>
              <label className="field-group"><span>{t("Budget notes", "预算备注")}</span><input value={projectForm.budgetNotes} onChange={(event) => setProjectForm({ ...projectForm, budgetNotes: event.target.value })} /></label>
            </fieldset>
            <div className={`management-notice ${isError ? "is-error" : ""}`}>{notice}</div>
            <button className="button button-primary" type="submit" disabled={!canCreateProject || createProject.isPending}><CheckCircle2 size={16} /> {t("Create Project", "创建项目")}</button>
          </form>
        </section>
      </div>
      <LifecycleDialog target={lifecycleTarget} busy={lifecycleMutation.isPending} error={lifecycleError} onClose={() => setLifecycleTarget(null)} onConfirm={(confirmationName) => lifecycleMutation.mutate({ target: lifecycleTarget!, confirmationName })} />
    </div>
  );
}
