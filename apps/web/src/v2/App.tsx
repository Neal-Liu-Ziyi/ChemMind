import {AccountDialog} from './AccountDialog';
import {UserRound} from 'lucide-react';
import {ResearchWorkflowHistory} from './ResearchWorkflowHistory';
import { FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Archive,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronRight,
  Database,
  FileCheck2,
  FileClock,
  Files,
  FolderKanban,
  Layers3,
  LockKeyhole,
  Lightbulb,
  LogOut,
  MapPinned,
  MessageSquareText,
  ChartNoAxesCombined,
  ListChecks,
  History,
  Network,
  Save,
  TableProperties,
  Search,
  Settings as SettingsIcon,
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
import { ConnectionsPage } from "./ConnectionsPage";
import { AgentRuntimePage } from "./AgentRuntimePage";
import {ResearchActivityPage} from './ResearchActivityPage';
import { EvaluationsPage } from "./PaperQualityPage";
import { ResearchChatPage } from './ResearchChatPage';
import { researchChatApi } from './research-chat-api';
import { ProjectBriefPanel } from './ProjectBriefPanel';
import { SourcesPage } from "./SourcesPage";
import { LandscapePage } from "./LandscapePage";
import { EvidencePage } from "./EvidencePage";
import { HypothesesPage } from "./HypothesesPage";
import { ReactionsPage } from "./ReactionsPage";
import { ModelingPage } from "./ModelingPage";
import { ExperimentsPage } from "./ExperimentsPage";
import { ReplayPage } from "./ReplayPage";
import { SettingsDialog, type TextSizePreference } from "./SettingsDialog";
import chemMindMarkUrl from "./assets/chemmind-mark-dark.svg";
import { LocaleProvider, localized, useLocale, useTranslation, type ConversationLanguage, type InterfaceLanguage } from "./localization";
import { useAuth } from "./AuthGate";
import {useScrollMemory} from './view-memory';
import {McpPanel} from './McpPanel';

const PUBLIC_PROJECT_ID = "PRJ-PUBLIC-001";
const TEXT_SIZE_KEY = "auto-r-text-size";
const INTERFACE_LANGUAGE_KEY = "auto-r-interface-language";
const CONVERSATION_LANGUAGE_KEY = "auto-r-conversation-language";

function initialTextSize(): TextSizePreference {
  try {
    const value = localStorage.getItem(TEXT_SIZE_KEY);
    return value === "standard" || value === "comfortable" || value === "large" ? value : "comfortable";
  } catch {
    return "comfortable";
  }
}

function initialInterfaceLanguage(): InterfaceLanguage {
  try { return localStorage.getItem(INTERFACE_LANGUAGE_KEY) === "zh" ? "zh" : "en"; } catch { return "en"; }
}

function initialConversationLanguage(): ConversationLanguage {
  try {
    const value = localStorage.getItem(CONVERSATION_LANGUAGE_KEY);
    return value === "zh" || value === "en" ? value : "auto";
  } catch { return "auto"; }
}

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

function formFromBriefPayload(brief: ResearchBriefPayload | ResearchBrief): BriefFormState {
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

function formFromBrief(brief: ResearchBrief): BriefFormState {
  return formFromBriefPayload(brief);
}

const lines = (value: string) => value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);

function formatStatus(status?: ResearchBriefStatus) {
  if (!status) return "Not started";
  if (status === "ready-for-review") return "Ready for review";
  return status[0].toUpperCase() + status.slice(1);
}

function formatAgentStatus(status: string) {
  return status.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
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
  const intake=useQuery({queryKey:['project-intake',project.id],queryFn:()=>researchChatApi.brief(project.id),refetchInterval:5000});
  const {t}=useTranslation();
  if(intake.isPending)return <p>{t('Loading brief…','正在读取简报…')}</p>;
  if(intake.data&&(intake.data.version>0||intake.data.mode==='offered'))return <section className="workspace-section guided-brief-route"><ProjectBriefPanel projectId={project.id} editable={project.status==='active'&&project.mode!=='public-sandbox'}/></section>;
  return <LegacyResearchBriefEditor project={project}/>;
}

function LegacyResearchBriefEditor({ project }: { project: Project }) {
  const { t, term } = useTranslation();
  const queryClient = useQueryClient();
  const editable = project.status === "active" && project.id !== PUBLIC_PROJECT_ID;
  const queryKey = ["research-brief", project.id];
  const briefQuery = useQuery({
    queryKey,
    queryFn: () => api.researchBrief(project.id)
  });
  const conversationQuery = useQuery({
    queryKey: ["project-conversation", project.id],
    queryFn: () => api.projectConversation(project.id),
    enabled: editable
  });
  const [form, setForm] = useState<BriefFormState>(() => blankBrief(project));
  const [notice, setNotice] = useState("");

  const activeIntake = conversationQuery.data?.latestIntake || null;
  const intakeBriefPending = Boolean(activeIntake && !activeIntake.events.some((event) => event.eventType === "brief-approved"));
  const activeRun = conversationQuery.data?.runDetail?.run || null;
  const runInProgress = Boolean(activeRun && !["completed", "failed", "cancelled"].includes(activeRun.status));
  const conversationBriefLocked = intakeBriefPending || runInProgress;

  useEffect(() => {
    setForm(briefQuery.data?.brief ? formFromBrief(briefQuery.data.brief) : activeIntake?.draftBrief ? formFromBriefPayload(activeIntake.draftBrief) : blankBrief(project));
    setNotice("");
  }, [briefQuery.data?.brief, activeIntake?.id, project.id]);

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
  const displayedBriefStatus = brief?.status || (intakeBriefPending ? "ready-for-review" : "missing");
  const disabled = !editable || saveMutation.isPending || conversationBriefLocked;

  return (
    <section className="workspace-section brief-section" id="brief" aria-labelledby="brief-title">
      <div className="section-heading">
        <div>
          <div className="section-kicker"><FileCheck2 size={15} /> {t("Research contract", "研究契约")}</div>
          <h2 id="brief-title">{t("Research Brief", "研究简报")}</h2>
        </div>
        <div className={`status-badge status-${displayedBriefStatus}`}>
          {brief?.status === "approved" && <CheckCircle2 size={15} />}
          {brief ? term(brief.status) : intakeBriefPending ? t("Candidate ready for review", "候选稿待审阅") : t("Missing", "缺失")}{brief ? ` · v${brief.version}` : ""}
        </div>
      </div>

      {!editable && (
        <div className="boundary-notice">
          <LockKeyhole size={18} />
          <span>{project.id === PUBLIC_PROJECT_ID
            ? t("Public simulation data is read-only. Select a private Project to create a Research Brief.", "公共模拟数据只读。请选择私有项目以创建研究简报。")
            : t("Archived Projects are read-only.", "已归档项目只读。")}</span>
        </div>
      )}

      {intakeBriefPending && (
        <div className="boundary-notice is-info">
          <MessageSquareText size={18} />
          <span>{t("A Research Workspace Brief Candidate is awaiting review. Edit and approve that exact Candidate there to keep one source of truth.", "研究工作台中有一份待审阅的简报候选稿。请在那里编辑并批准同一份候选稿，以保持唯一事实来源。")}
            <ContextLink to="/workspace" className="button button-secondary">{t("Open Research Workspace", "打开研究工作台")}</ContextLink>
          </span>
        </div>
      )}

      {runInProgress && !intakeBriefPending && (
        <div className="boundary-notice is-info">
          <LockKeyhole size={18} />
          <span>{t(`The active Run is bound to Research Brief v${activeRun?.researchBriefVersion}. Finish it before creating a new Brief version.`, `当前 Run 已绑定研究简报 v${activeRun?.researchBriefVersion}。请先完成此 Run，再创建新的简报版本。`)}</span>
        </div>
      )}

      {briefQuery.isLoading ? (
        <div className="loading-row"><span className="spinner" /> {t("Loading Research Brief", "正在加载研究简报")}</div>
      ) : briefQuery.isError ? (
        <div className="error-row"><TriangleAlert size={18} /> {t("Research Brief could not be loaded.", "无法加载研究简报。")}</div>
      ) : (
        <form className="brief-form" onSubmit={submitDraft}>
          <div className="form-grid form-grid-primary">
            <label className="field-group field-span-2">
              <span>{t("Brief title", "简报标题")}</span>
              <input
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                disabled={disabled}
                required
              />
            </label>
            <label className="field-group">
              <span>{t("Research mode", "研究模式")}</span>
              <select
                value={form.researchMode}
                onChange={(event) => setForm({ ...form, researchMode: event.target.value as ResearchMode })}
                disabled={disabled}
              >
                <option value="reaction-optimization">{t("Reaction optimization", "反应优化")}</option>
                <option value="reaction-discovery">{t("Reaction discovery", "新反应发现")}</option>
                <option value="mechanism">{t("Mechanism", "机理研究")}</option>
              </select>
            </label>
            <label className="field-group">
              <span>{t("Information cutoff", "信息截止时间")}</span>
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
              <span>{t("Objective", "研究目标")}</span>
              <textarea
                rows={3}
                value={form.objective}
                onChange={(event) => setForm({ ...form, objective: event.target.value })}
                disabled={disabled}
                required
              />
            </label>
            <label className="field-group">
              <span>{t("Scope · one item per line", "范围 · 每行一项")}</span>
              <textarea
                rows={4}
                value={form.scope}
                onChange={(event) => setForm({ ...form, scope: event.target.value })}
                disabled={disabled}
                required
              />
            </label>
            <label className="field-group">
              <span>{t("Exclusions · one item per line", "排除项 · 每行一项")}</span>
              <textarea
                rows={4}
                value={form.exclusions}
                onChange={(event) => setForm({ ...form, exclusions: event.target.value })}
                disabled={disabled}
              />
            </label>
            <label className="field-group">
              <span>{t("Success criteria · one item per line", "成功标准 · 每行一项")}</span>
              <textarea
                rows={4}
                value={form.successCriteria}
                onChange={(event) => setForm({ ...form, successCriteria: event.target.value })}
                disabled={disabled}
                required
              />
            </label>
            <label className="field-group">
              <span>{t("Safety boundaries · one item per line", "安全边界 · 每行一项")}</span>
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
            <h3>{t("Run limits", "Run 限制")}</h3>
            <div className="limits-grid">
              <label className="field-group"><span>{t("Literature sources", "文献来源数")}</span><input type="number" min="1" max="500" value={form.maxLiteratureSources} onChange={(event) => setForm({ ...form, maxLiteratureSources: Number(event.target.value) })} disabled={disabled} /></label>
              <label className="field-group"><span>{t("Agent steps", "Agent 步数")}</span><input type="number" min="1" max="1000" value={form.maxAgentSteps} onChange={(event) => setForm({ ...form, maxAgentSteps: Number(event.target.value) })} disabled={disabled} /></label>
              <label className="field-group"><span>{t("Tool calls", "工具调用数")}</span><input type="number" min="1" max="5000" value={form.maxToolCalls} onChange={(event) => setForm({ ...form, maxToolCalls: Number(event.target.value) })} disabled={disabled} /></label>
              <label className="field-group"><span>{t("Runtime minutes", "运行分钟数")}</span><input type="number" min="1" max="10080" value={form.maxRuntimeMinutes} onChange={(event) => setForm({ ...form, maxRuntimeMinutes: Number(event.target.value) })} disabled={disabled} /></label>
            </div>
            <label className="field-group">
              <span>{t("Budget notes", "预算备注")}</span>
              <input value={form.budgetNotes} onChange={(event) => setForm({ ...form, budgetNotes: event.target.value })} disabled={disabled} />
            </label>
          </div>

          <div className="form-grid">
            <ToggleList label={t("Approved sources", "已批准来源")} options={sourceOptions.map((option) => ({ ...option, label: option.value === "project-library" ? t("Project library", "项目文献库") : option.value === "program-library" ? t("Program library", "计划文献库") : option.value === "researcher-upload" ? t("Researcher uploads", "研究人员上传") : option.value === "open-access-web" ? t("Open-access web", "开放获取网络") : t("Licensed provider", "授权提供方") }))} value={form.approvedSources} onChange={(approvedSources) => setForm({ ...form, approvedSources })} disabled={disabled} />
            <ToggleList label={t("Requested outputs", "所需产出")} options={outputOptions.map((option) => ({ ...option, label: option.value === "literature-review" ? t("Literature review", "文献综述") : option.value === "structured-reaction-records" ? t("Structured reactions", "结构化反应") : option.value === "evidence-drafts" ? t("Evidence drafts", "证据草稿") : option.value === "hypothesis-drafts" ? t("Hypothesis drafts", "假设草稿") : option.value === "experiment-proposals" ? t("Experiment proposals", "实验方案") : t("Result analysis", "结果分析") }))} value={form.requestedOutputs} onChange={(requestedOutputs) => setForm({ ...form, requestedOutputs })} disabled={disabled} />
          </div>

          <label className="field-group">
            <span>{t("Change reason", "修改原因")}</span>
            <input
              value={form.changeReason}
              onChange={(event) => setForm({ ...form, changeReason: event.target.value })}
              disabled={disabled}
              required
              placeholder={brief ? t("What changed in this version?", "此版本发生了什么变化？") : t("Why is this brief being created?", "为什么创建此简报？")}
            />
          </label>

          <div className="form-actions">
            <div className={`save-notice ${saveMutation.isError ? "is-error" : ""}`} role="status">
              {notice}
            </div>
            <button className="button button-secondary" type="submit" disabled={disabled}>
              <Save size={16} /> {t("Save draft", "保存草稿")}
            </button>
            <button className="button button-secondary" type="button" disabled={disabled} onClick={() => save("ready-for-review")}>
              <FileClock size={16} /> {t("Send to review", "发送审阅")}
            </button>
            <button className="button button-primary" type="button" disabled={disabled} onClick={() => save("approved", true)}>
              <CheckCircle2 size={16} /> {t("Approve brief", "批准简报")}
            </button>
          </div>
        </form>
      )}

      {!!briefQuery.data?.versions.length && (
        <div className="version-history">
          <h3>{t("Version history", "版本历史")}</h3>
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

function RouteHeading({ kicker, title, subtitle }: { kicker: string; title: string; subtitle: string }) {
  return (
    <header className="route-heading">
      <div><span className="page-kicker">{kicker}</span><h1>{title}</h1><p>{subtitle}</p></div>
    </header>
  );
}

function ProjectRequired({ project, children }: { project?: Project; children: ReactNode }) {
  const { interfaceLanguage } = useLocale();
  const t = (english: string, chinese: string) => localized(interfaceLanguage, english, chinese);
  if (project) return children;
  return (
    <section className="empty-workspace">
      <Archive size={24} />
      <h1>{t("No Project selected", "尚未选择项目")}</h1>
      <ContextLink to="/projects">{t("Open Projects", "打开项目")} <FolderKanban size={15} /></ContextLink>
    </section>
  );
}

function CommandCenterPage({
  project,
  brief,
  providerModel,
  providerConfigured,
  storageLabel,
  agentLabel,
  runCount,
  pendingApprovalCount,
  latestRunStatus
}: {
  project?: Project;
  brief?: ResearchBrief | null;
  providerModel?: string | null;
  providerConfigured: boolean;
  storageLabel?: string;
  agentLabel: string;
  runCount: number;
  pendingApprovalCount: number;
  latestRunStatus?: string;
}) {
  const { interfaceLanguage } = useLocale();
  const t = (english: string, chinese: string) => localized(interfaceLanguage, english, chinese);
  return (
    <ProjectRequired project={project}>
      <div className="route-page">
        <section className="page-heading">
          <div><div className="page-kicker">{t("Research operations", "研究运行")} · {project?.programName}</div><h1>{t("Command Center", "指挥中心")}</h1><p>{project?.name}</p></div>
          <div className="page-state"><span className="status-dot online" /><div><strong>{t("API connected", "API 已连接")}</strong><small>{storageLabel || t("Checking storage", "正在检查存储")}</small></div></div>
        </section>
        <section className="metric-strip" aria-label={t("Project status", "项目状态")}>
          <div><small>{t("Brief status", "简报状态")}</small><strong>{brief ? localized(interfaceLanguage, formatStatus(brief.status), brief.status === "approved" ? "已批准" : brief.status === "draft" ? "草稿" : brief.status === "ready-for-review" ? "等待审阅" : formatStatus(brief.status)) : t("Missing", "缺失")}</strong></div>
          <div><small>{t("Brief version", "简报版本")}</small><strong>{brief ? `v${brief.version}` : "--"}</strong></div>
          <div><small>{t("Evidence", "证据")}</small><strong>{project?.evidenceCount}</strong></div>
          <div><small>{t("Hypotheses", "假设")}</small><strong>{project?.hypothesisCount}</strong></div>
          <div><small>{t("Model provider", "模型提供方")}</small><strong className={providerConfigured ? "text-positive" : "text-warning"}>{providerModel || t("Not configured", "未配置")}</strong></div>
          <div><small>{t("Agent runtime", "Agent 运行时")}</small><strong className="text-positive">{t("Foundation ready", "基础运行环境就绪")}</strong></div>
        </section>
        <div className="command-grid">
          <section className="workspace-section command-summary">
            <div className="section-heading compact-heading"><div><div className="section-kicker"><FileCheck2 size={15} /> {t("Research contract", "研究契约")}</div><h2>{t("Research Brief", "研究简报")}</h2></div><span className={`status-badge status-${brief?.status || "missing"}`}>{brief ? localized(interfaceLanguage, formatStatus(brief.status), brief.status === "approved" ? "已批准" : brief.status === "draft" ? "草稿" : brief.status === "ready-for-review" ? "等待审阅" : formatStatus(brief.status)) : t("Missing", "缺失")}</span></div>
            <div className="command-body"><strong>{brief?.title || t("No Brief recorded", "尚无研究简报")}</strong><p>{brief?.objective || project?.objective}</p><ContextLink className="inline-command" to="/brief">{t("Open Research Brief", "打开研究简报")} <ChevronRight size={15} /></ContextLink></div>
          </section>
          <section className="workspace-section command-summary">
            <div className="section-heading compact-heading"><div><div className="section-kicker"><MessageSquareText size={15} /> {t("Research conversation", "研究对话")}</div><h2>{t("Agent workspace", "Agent 工作台")}</h2></div><span className="status-badge status-approved">{t("Ready", "就绪")}</span></div>
            <div className="command-body"><strong>{agentLabel}</strong><p>{t("Research conversation, live progress and researcher decisions share one governed workspace.", "研究对话、实时进度和研究人员决策集中在同一个受控工作台中。")}</p><ContextLink className="inline-command" to="/workspace">{t("Open Research Workspace", "打开研究工作台")} <ChevronRight size={15} /></ContextLink></div>
          </section>
          <section className="workspace-section command-summary">
            <div className="section-heading compact-heading"><div><div className="section-kicker"><UsersRound size={15} /> {t("Project execution", "项目执行情况")}</div><h2>{t("Research activity", "研究活动")}</h2></div></div>
            <div className="command-body"><strong>{t('Conversations, research tasks and model requests','对话、研究任务与模型请求')}</strong><p>{t('Inspect real task stages, source counts, duration and end reasons. Existing multi-agent runs remain in Advanced details.','查看真实执行阶段、来源数量、耗时和结束原因。原有多 Agent Run 保留在高级详情中。')}</p><ContextLink className="inline-command" to="/team">{t("Open research activity", "打开研究活动")} <ChevronRight size={15} /></ContextLink></div>
          </section>
          <section className="workspace-section command-summary">
            <div className="section-heading compact-heading"><div><div className="section-kicker"><ShieldCheck size={15} /> {t("Researcher control", "研究人员控制")}</div><h2>{t("Review Queue", "审批队列")}</h2></div></div>
            <div className="command-body"><strong>{pendingApprovalCount ? t(`${pendingApprovalCount} pending approval${pendingApprovalCount === 1 ? "" : "s"}`, `${pendingApprovalCount} 项待审批`) : t("No pending review", "暂无待审批事项")}</strong><p>{brief ? `${brief.title} · ${t("version", "版本")} ${brief.version}` : project?.name}</p><ContextLink className="inline-command" to="/reviews">{t("Open Review Queue", "打开审批队列")} <ChevronRight size={15} /></ContextLink></div>
          </section>
        </div>
      </div>
    </ProjectRequired>
  );
}

export function App() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [newProjectName,setNewProjectName] = useState('');
  const [newProjectOpen,setNewProjectOpen] = useState(false);
  const [advancedOpen,setAdvancedOpen] = useState(false);
  const [mobileMenuOpen,setMobileMenuOpen] = useState(false);
  const auth = useAuth();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [textSize, setTextSize] = useState<TextSizePreference>(initialTextSize);
  const [interfaceLanguage, setInterfaceLanguage] = useState<InterfaceLanguage>(initialInterfaceLanguage);
  const [conversationLanguage, setConversationLanguage] = useState<ConversationLanguage>(initialConversationLanguage);
  const programsQuery = useQuery({ queryKey: ["programs"], queryFn: api.programs });
  const projectsQuery = useQuery({ queryKey: ["projects"], queryFn: api.projects });
  const statusQuery = useQuery({ queryKey: ["system-status"], queryFn: api.systemStatus });
  const programs = programsQuery.data?.programs || [];
  const projects = projectsQuery.data?.projects || [];
  const requestedProgramId = searchParams.get("programId") || "";
  const requestedProjectId = searchParams.get("projectId") || "";
  const requestedSessionId = searchParams.get('sessionId')||'';
  const requestedWorkflowId=searchParams.get('workflowId')||'';
  const project = projects.find((item) => item.id === requestedProjectId);
  const chatSessions=useQuery({queryKey:['chat-sessions',requestedProjectId],queryFn:()=>researchChatApi.sessions(requestedProjectId),enabled:Boolean(project && project.mode !== 'public-sandbox'),refetchInterval:5000});
  const newConversation=useMutation({mutationFn:()=>researchChatApi.createSession(requestedProjectId),onSuccess:async(session)=>{
    await queryClient.invalidateQueries({queryKey:['chat-sessions',requestedProjectId]});setMobileMenuOpen(false);
    navigate({pathname:'/workspace',search:new URLSearchParams({projectId:requestedProjectId,programId:requestedProgramId,sessionId:session.id}).toString()});
  }});
  const isResearchWorkspace = ["/", "/workspace", "/conversation"].includes(location.pathname);
  const mainRef=useRef<HTMLElement>(null);
  useScrollMemory(mainRef,location.pathname+location.search+location.hash,!isResearchWorkspace&&projectsQuery.isSuccess&&programsQuery.isSuccess,true);
  const t = (english: string, chinese: string) => localized(interfaceLanguage, english, chinese);

  useEffect(() => {
    document.documentElement.dataset.textSize = textSize;
    try { localStorage.setItem(TEXT_SIZE_KEY, textSize); } catch { /* Session-only preference. */ }
  }, [textSize]);

  useEffect(() => {
    document.documentElement.lang = interfaceLanguage === "zh" ? "zh-CN" : "en";
    try { localStorage.setItem(INTERFACE_LANGUAGE_KEY, interfaceLanguage); } catch { /* Session-only preference. */ }
  }, [interfaceLanguage]);

  useEffect(() => {
    try { localStorage.setItem(CONVERSATION_LANGUAGE_KEY, conversationLanguage); } catch { /* Session-only preference. */ }
  }, [conversationLanguage]);

  useEffect(() => {
    if (!programsQuery.isSuccess || !projectsQuery.isSuccess || !programs.length) return;
    const currentProgram = programs.find((program) => program.id === requestedProgramId);
    if (currentProgram) {
      const currentProject = projects.find((project) => project.id === requestedProjectId && project.programId === currentProgram.id);
      if (currentProject || (!requestedProjectId && !requestedSessionId && !requestedWorkflowId && !projects.some((project) => project.programId === currentProgram.id))) return;
      const nextProject = projects.find((project) => project.programId === currentProgram.id && project.status === "active" && project.id !== PUBLIC_PROJECT_ID)
        || projects.find((project) => project.programId === currentProgram.id && project.status === "active")
        || projects.find((project) => project.programId === currentProgram.id);
      setSearchParams({ programId: currentProgram.id, ...(nextProject ? { projectId: nextProject.id } : {}) }, { replace: true });
      return;
    }
    const preferred = projects.find((project) => project.id === requestedProjectId)
      || projects.find((project) => project.status === "active" && project.id !== PUBLIC_PROJECT_ID)
      || projects.find((project) => project.status === "active")
      || projects[0];
    const programId = preferred?.programId || programs.find((program) => program.status === "active")?.id || programs[0].id;
    setSearchParams({ programId, ...(preferred ? { projectId: preferred.id } : {}) }, { replace: true });
  }, [projects, programs, projectsQuery.isSuccess, programsQuery.isSuccess, requestedProjectId, requestedProgramId, requestedSessionId, requestedWorkflowId, setSearchParams]);

  const availableProjects = useMemo(() => projects.filter((project) => project.programId === requestedProgramId), [projects, requestedProgramId]);
  const program = programs.find((item) => item.id === requestedProgramId);
  const overviewBriefQuery = useQuery({ queryKey: ["research-brief", project?.id], queryFn: () => api.researchBrief(project!.id), enabled: Boolean(project) });
  const brief = overviewBriefQuery.data?.brief;
  const commandRunsQuery = useQuery({ queryKey: ["agent-runs", project?.id], queryFn: () => api.agentRuns(project!.id), enabled: Boolean(project) });
  const commandRuns = commandRunsQuery.data?.runs || [];
  const pendingApprovalCount = commandRuns.reduce((sum, run) => sum + run.pendingApprovalCount, 0);

  const selectContext = (programId: string, projectId?: string) => setSearchParams({ programId, ...(projectId ? { projectId } : {}) });
  const changeProgram = (programId: string) => {
    const nextProject = projects.find((item) => item.programId === programId && item.status === "active" && item.id !== PUBLIC_PROJECT_ID)
      || projects.find((item) => item.programId === programId && item.status === "active")
      || projects.find((item) => item.programId === programId);
    selectContext(programId, nextProject?.id);
  };
  const contextSearch = searchParams.toString();
  const routeTo = (pathname: string) => ({ pathname, search: contextSearch });
  const quickCreate = useMutation({mutationFn:()=>api.createProject({name:newProjectName.trim(),programId:requestedProgramId,objective:'',constraints:[],successCriteria:[],budgetNotes:'',safetyConstraints:[],stopConditions:[]}),onSuccess:async(next)=>{
    await Promise.all(['projects','programs'].map(key=>queryClient.invalidateQueries({queryKey:[key]})));
    setNewProjectName('');setNewProjectOpen(false);
    navigate({pathname:'/workspace',search:new URLSearchParams({programId:next.project.programId,projectId:next.project.id}).toString()});
  }});
  const navigation = [
    { path: "/", label: t("Command Center", "指挥中心"), icon: Database, end: true },
    { path: "/programs", label: t("Programs", "研究计划"), icon: Layers3 },
    { path: "/projects", label: t("Projects", "项目"), icon: FolderKanban },
    { path: "/landscape", label: t("Landscape", "研究全景"), icon: MapPinned },
    { path: "/connections", label: t("Connections", "项目关联"), icon: Network, nested: true },
    { path: "/brief", label: t("Research Brief", "研究简报"), icon: FileCheck2 },
    { path: "/team", label: t("Research activity", "研究活动"), icon: UsersRound },
    { path: "/reviews", label: t("Review Queue", "审批队列"), icon: ShieldCheck },
    { path: "/evaluations", label: t("Evaluations", "评估"), icon: BarChart3 },
    { path: "/sources", label: t("Literature & Sources", "文献与来源"), icon: Search },
    { path: "/evidence", label: t("Evidence Ledger", "证据台账"), icon: Files },
    { path: "/hypotheses", label: t("Hypotheses", "研究假设"), icon: Lightbulb },
    { path: "/reactions", label: t("Reaction Dataset", "反应数据集"), icon: TableProperties },
    { path: "/modeling", label: t("Modeling", "建模"), icon: ChartNoAxesCombined },
    { path: "/experiments", label: t("Experiment Decisions", "实验决策"), icon: ListChecks },
    { path: "/replay", label: t("Research Replay", "研究回放"), icon: History }
  ];

  if (programsQuery.isLoading || projectsQuery.isLoading) return <main className="initial-loading"><span className="spinner" /> {t("Loading ChemMind", "正在加载 ChemMind")}</main>;

  const workspace = project
    ? <ResearchChatPage key={`${project.id}:${requestedSessionId}`} project={project} />
    : <section className="chat-empty empty-project-workspace">
        <h2>{t("No projects yet", "暂无项目")}</h2>
        <button type="button" className="button button-primary" onClick={() => setNewProjectOpen(true)}>
          <FolderKanban size={17} aria-hidden="true" />{t("New project", "新建项目")}
        </button>
      </section>;

  return (
    <LocaleProvider interfaceLanguage={interfaceLanguage} conversationLanguage={conversationLanguage}>
    <div className={`app-shell chat-first-shell ${isResearchWorkspace ? "is-chat-route" : ""}`}>
      <header className="topbar">
        <Link className="brand" to={routeTo("/")} aria-label={t("ChemMind home", "ChemMind 首页")}><span className="brand-mark"><img src={chemMindMarkUrl} alt="" /></span><span><strong>ChemMind</strong><small>{t("AI Chemistry Research", "AI 化学研究")}</small></span></Link>
        <div className="context-controls">
          <label><span>{t("Program", "研究计划")}</span><select aria-label={t("Current program", "当前研究计划")} title={program?.name} value={requestedProgramId} onChange={(event) => changeProgram(event.target.value)}>{programs.map((item) => <option key={item.id} value={item.id}>{item.name}{item.status === "archived" ? ` · ${t("Archived", "已归档")}` : ""}</option>)}</select></label>
          <ChevronRight size={16} aria-hidden="true" />
          <label><span>{t("Project", "项目")}</span><select aria-label={t("Current project", "当前项目")} title={project?.name} value={requestedProjectId} disabled={!availableProjects.length} onChange={(event) => selectContext(requestedProgramId, event.target.value)}>{!availableProjects.length && <option value="">{t("No Projects", "无项目")}</option>}{availableProjects.map((item) => <option key={item.id} value={item.id}>{item.name}{item.status === "archived" ? ` · ${t("Archived", "已归档")}` : ""}</option>)}</select></label>
        </div>
        <div className="topbar-actions"><button className="topbar-icon-button chat-mobile-menu" title={t('Projects','项目')} aria-label={t('Projects','项目')} onClick={()=>setMobileMenuOpen(!mobileMenuOpen)}><ListChecks size={18}/></button><button className="topbar-icon-button" title={t('New project','新建项目')} aria-label={t('New project','新建项目')} onClick={()=>setNewProjectOpen(true)}><FolderKanban size={18}/></button><button className="topbar-icon-button" type="button" aria-label={t("Open Settings", "打开设置")} title={t("Settings", "设置")} onClick={() => setSettingsOpen(true)}><SettingsIcon size={19} /></button><button className="topbar-icon-button" type="button" aria-label={t("Your account", "我的账号")} title={t("Your account", "我的账号")} onClick={()=>setAccountOpen(true)}><UserRound size={18}/></button><button className="topbar-icon-button" type="button" aria-label={t("Sign out", "退出登录")} title={t(`Sign out ${auth.username}`, `退出 ${auth.username}`)} onClick={() => void auth.logout()}><LogOut size={18} /></button></div>
      </header>

      <aside className={`sidebar ${mobileMenuOpen?'mobile-open':''}`} aria-label={t("V2 navigation", "V2 导航")}>
        <button className="chat-new-project" type="button" disabled={!project||project.status!=='active'||project.mode==='public-sandbox'||newConversation.isPending} onClick={()=>newConversation.mutate()}><MessageSquareText size={18}/><span>{t('New conversation','新对话')}</span></button>
        {newConversation.isError&&<p role="alert">{(newConversation.error as Error).message}</p>}
        <div className="chat-project-list">{project?.status==='active'&&project.mode!=='public-sandbox'&&<ResearchWorkflowHistory projectId={requestedProjectId} programId={requestedProgramId} selectedId={requestedWorkflowId} onSelect={()=>setMobileMenuOpen(false)}/>} {!!chatSessions.data?.sessions.length&&<h3 className="sidebar-history-heading">{t('Conversations','对话')}</h3>}{(chatSessions.data?.sessions||[]).map((session,index)=><Link key={session.id} title={session.title||t('Conversation','对话')} onClick={()=>setMobileMenuOpen(false)} className={!requestedWorkflowId&&session.id===(requestedSessionId||chatSessions.data?.sessions[0]?.id)?'active':''} to={{pathname:'/workspace',search:new URLSearchParams({programId:requestedProgramId,projectId:requestedProjectId,sessionId:session.id}).toString()}}><MessageSquareText size={16}/><span>{session.title||(session.includesLegacy?t('Previous conversation','历史对话'):t(`New conversation ${index+1}`,`新对话 ${index+1}`))}</span></Link>)}</div>
        <button className="chat-advanced-toggle" type="button" aria-expanded={advancedOpen} onClick={()=>setAdvancedOpen(!advancedOpen)}><SettingsIcon size={16}/><span>{t('Advanced','高级设置')}</span></button>
        {advancedOpen&&<nav>{navigation.map(({ path, label, icon: Icon, end, nested }) => <NavLink key={path} to={routeTo(path==='/'?'/dashboard':path)} end={end} title={label} className={({ isActive }) => `${isActive ? "active" : ""}${nested ? " is-subnav" : ""}`.trim()}><Icon size={18} /><span>{label}</span></NavLink>)}</nav>}
      </aside>

      <main className="main-content" ref={mainRef}>
        <Routes>
          <Route path="mcp" element={<McpPanel key={requestedProjectId} initialProjectId={requestedProjectId||project?.id}/>}/>
          <Route index element={workspace} />
          <Route path="dashboard" element={<CommandCenterPage project={project} brief={brief} providerModel={statusQuery.data?.modelProvider.model} providerConfigured={statusQuery.data?.modelProvider.status === "configured"} storageLabel={statusQuery.data?.storage.label} agentLabel={statusQuery.data?.agent.label || "Harness foundation ready"} runCount={commandRuns.length} pendingApprovalCount={pendingApprovalCount} latestRunStatus={commandRuns[0]?.status} />} />
          <Route path="overview" element={<Navigate to={routeTo("/")} replace />} />
          <Route path="programs" element={<ManagementPage mode="programs" programs={programs} projects={projects} activeProgramId={requestedProgramId} activeProjectId={requestedProjectId} onSelect={selectContext} />} />
          <Route path="projects" element={<ManagementPage mode="projects" programs={programs} projects={projects} activeProgramId={requestedProgramId} activeProjectId={requestedProjectId} onSelect={selectContext} />} />
          <Route path="landscape" element={program ? <LandscapePage program={program} /> : <Navigate to={routeTo("/programs")} replace />} />
          <Route path="workspace" element={workspace} />
          <Route path="workflow" element={<Navigate to={routeTo("/workspace")} replace />} />
          <Route path="conversation" element={<Navigate to={routeTo("/workspace")} replace />} />
          <Route path="brief" element={<ProjectRequired project={project}><div className="route-page"><RouteHeading kicker={t("Research contract", "研究契约")} title={t("Research Brief", "研究简报")} subtitle={project?.name || ""} /><ResearchBriefEditor project={project!} /></div></ProjectRequired>} />
          <Route path="team" element={<ProjectRequired project={project}>{project ? <ResearchActivityPage key={project.id} project={project} brief={brief} /> : null}</ProjectRequired>} />
          <Route path="reviews" element={<ProjectRequired project={project}>{project ? <AgentRuntimePage project={project} brief={brief} view="reviews" /> : null}</ProjectRequired>} />
          <Route path="evaluations" element={<ProjectRequired project={project}>{project ? <EvaluationsPage project={project} /> : null}</ProjectRequired>} />
          <Route path="sources" element={<ProjectRequired project={project}>{project ? <SourcesPage project={project} brief={brief} /> : null}</ProjectRequired>} />
          <Route path="evidence" element={<ProjectRequired project={project}>{project ? <EvidencePage project={project} /> : null}</ProjectRequired>} />
          <Route path="hypotheses" element={<ProjectRequired project={project}>{project ? <HypothesesPage project={project} /> : null}</ProjectRequired>} />
          <Route path="reactions" element={<ProjectRequired project={project}>{project ? <ReactionsPage project={project} /> : null}</ProjectRequired>} />
          <Route path="modeling" element={<ProjectRequired project={project}>{project ? <ModelingPage project={project} /> : null}</ProjectRequired>} />
          <Route path="experiments" element={<ProjectRequired project={project}>{project ? <ExperimentsPage project={project} /> : null}</ProjectRequired>} />
          <Route path="replay" element={<ProjectRequired project={project}>{project ? <ReplayPage project={project} /> : null}</ProjectRequired>} />
          <Route path="connections" element={<ProjectRequired project={project}>{project ? <ConnectionsPage project={project} /> : null}</ProjectRequired>} />
          <Route path="*" element={<Navigate to={routeTo("/")} replace />} />
        </Routes>
      </main>
      {accountOpen && <AccountDialog language={interfaceLanguage} onClose={()=>setAccountOpen(false)}/>}
      {settingsOpen && <SettingsDialog status={statusQuery.data} textSize={textSize} onTextSize={setTextSize} interfaceLanguage={interfaceLanguage} onInterfaceLanguage={setInterfaceLanguage} conversationLanguage={conversationLanguage} onConversationLanguage={setConversationLanguage} onClose={() => setSettingsOpen(false)} />}
      {newProjectOpen&&<div className="dialog-backdrop"><section className="confirmation-dialog" role="dialog" aria-modal="true" aria-label={t('New project','新建项目')}><form className="dialog-content" onSubmit={event=>{event.preventDefault();quickCreate.mutate();}}><h2>{t('New project','新建项目')}</h2><label className="field-group"><span>{t('Project name','项目名称')}</span><input autoFocus maxLength={120} value={newProjectName} onChange={event=>setNewProjectName(event.target.value)} required/></label>{quickCreate.isError&&<p role="alert">{(quickCreate.error as Error).message}</p>}<div className="approval-actions"><button type="button" className="button button-secondary" onClick={()=>setNewProjectOpen(false)}>{t('Cancel','取消')}</button><button className="button button-primary" disabled={!newProjectName.trim()||quickCreate.isPending}>{t('Create','创建')}</button></div></form></section></div>}
    </div>
    </LocaleProvider>
  );
}
