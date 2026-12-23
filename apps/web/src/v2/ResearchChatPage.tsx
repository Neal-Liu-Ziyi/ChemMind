import {ResearchAutomationPanel,type ResearchAutomationHandle} from './ResearchAutomationPanel';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {ProjectResultCoverage} from './ProjectResultCoverage';
import {McpTaskCard} from './McpPanel';
import {WorkspaceRecordGraph} from './WorkspaceRecordGraph';
import {
  Archive,
  PanelsTopLeft,
  Activity,
  ArrowUp,
  Bot,
  NotebookPen,
  Check,
  Copy,
  Download,
  FileText,
  FolderOpen,
  Globe2,
  Image as ImageIcon,
  LoaderCircle,
  Paperclip,
  Plus,
  RefreshCw,
  Square,
  X,
} from "lucide-react";
import {CitationMarkdown} from './CitationMarkdown';
import {ReactionCandidateCards} from './ReactionCandidateCards';
import {RecommendationCollectionPanel} from './RecommendationCollectionPanel';
import {SubstrateExplorationCard,type SubstrateCandidate} from './SubstrateExplorationCard';
import {ResearchSchemeCard} from './ResearchSchemeCard';
import {ResearchSchemeOutputs} from './ResearchSchemeOutputs';
import {ResearchDirectionSuggestions} from './ResearchDirectionSuggestions';
import {ResearchProposalCard} from './ResearchProposalCard';
import {CitationEvidencePreview} from './CitationEvidencePreview';
import {StructureSearchSummary} from './StructureSearchSummary';
import {ImageStructureLeads} from './ImageStructureLeads';
import {AgenticRetrievalTrace} from './AgenticRetrievalTrace';
import {ResearchDecisionCard} from './ResearchDecisionCard';
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  researchChatApi,
  type ChatCitation,
  type ChatFile,
  type ChatJob,
} from "./research-chat-api";
import { ChatFilePreview } from "./ChatFilePreview";
import {ChatActivityPanel, chatActivityPhaseLabel} from './ChatActivityPanel';
import {ChatBudgetPrompt} from './ChatBudgetPrompt';
import {ResearchStateSummary} from './ResearchStateSummary';
import { ProjectMemoryPanel } from './ProjectMemoryPanel';
import { ProjectBriefPanel } from './ProjectBriefPanel';
import {ResearchProgressPanel} from './ResearchProgressPanel';
import {ChatCitations,LiteratureNumbers,LiteratureUsageBadge,SearchExecutionSummary} from './ChatLiteratureSummary';
import {ResearchFunctionsPanel} from './ResearchFunctionsPanel';
import {IntakeGuidanceCard,BriefSavedNotice} from './IntakeGuidanceCard';
import type { Project } from "./types";
import { useLocale, useTranslation } from "./localization";
import {useScrollMemory,useViewState} from './view-memory';

const Markdown = CitationMarkdown;
export function ResearchChatPage({ project }: { project: Project }) {
  const { t } = useTranslation();
  const { conversationLanguage } = useLocale();
  const queryClient = useQueryClient();
  const automationRef=useRef<ResearchAutomationHandle>(null);
  const [params] = useSearchParams(),navigate=useNavigate();
  const sessionId = params.get("sessionId") || undefined;
  const workflowId=params.get("workflowId")||undefined;
  const anchorJobId=window.location.hash.startsWith('#chat-CHAT-')?window.location.hash.slice(6):undefined;
  const key = ["research-chat", project.id, sessionId, anchorJobId];
  const state = useQuery({
    queryKey: key,
    queryFn: () => researchChatApi.state(project.id, sessionId, anchorJobId),
    refetchInterval: 2000,
  });
  useEffect(() => {
    if (!workflowId && !sessionId && state.data?.sessionId){
      const next=new URLSearchParams(params);next.set('sessionId',state.data.sessionId);
      navigate({search:next.toString(),hash:window.location.hash},{replace:true});
    }
  }, [workflowId,sessionId,state.data?.sessionId,navigate,params]);
  const [message, setMessage] = useState("");
  const experimentalDraftKey=useRef('');
  useEffect(()=>{
    const dataset=params.get('experimentDataset'),group=params.get('experimentGroup');
    if(!dataset||!group||experimentalDraftKey.current===`${project.id}:${dataset}:${group}`)return;
    experimentalDraftKey.current=`${project.id}:${dataset}:${group}`;
    setMessage(`[experiment-feedback:${dataset}:${group}]\n请根据这组实验数据分析结果，保持原有底物不变，建议下一轮值得开展的条件比较。区分已测结果与新建议，说明需要补齐的条件，不把已有实验解释为平台事先推荐命中。`);
  },[project.id,params]);
  const [selectedSubstrate,setSelectedSubstrate]=useState<SubstrateCandidate|null>(null);
  useEffect(()=>setSelectedSubstrate(null),[project.id,sessionId]);
  const [selected, setSelected] = useState<ChatFile[]>([]);
  const [uploads, setUploads] = useState<
    Array<{ id: string; name: string; file: File; error?: string }>
  >([]);
  const [online, setOnline] = useState(() => {
    try {
      return (
        localStorage.getItem(`auto-r-chat-online:${project.id}`) !== "false"
      );
    } catch {
      return true;
    }
  });
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [guidanceBusy,setGuidanceBusy]=useState(false);
  const [error, setError] = useState("");
  const [pane, setPane] = useViewState<"functions" | "files" | "results" | "memory" | "brief" | "progress" | null>(`chat-pane:${project.id}:${sessionId||'latest'}`,null);
  const [preview, setPreview] = useState<{
    url: string;
    title: string;
    kind: string;
    citation?: ChatCitation;
    jobId?:string;
  } | null>(null);
  const [copied, setCopied] = useState("");
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const messageInput = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const viewMemory=useScrollMemory(scroll,`chat:${project.id}:${workflowId||sessionId||state.data?.sessionId||'latest'}:${anchorJobId||''}`,state.isSuccess);
  const nearBottom = useRef(!viewMemory.hasSavedPosition);
  const resizeComposer = useCallback(() => {
    const input = messageInput.current;
    if (!input) return;
    const previousScrollTop = input.scrollTop;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight}px`;
    input.scrollTop =
      document.activeElement === input && input.selectionStart === input.value.length
        ? input.scrollHeight
        : previousScrollTop;
    if (nearBottom.current && !viewMemory.restoring.current && scroll.current)
      scroll.current.scrollTop = scroll.current.scrollHeight;
  }, []);
  useLayoutEffect(resizeComposer, [message, resizeComposer]);
  useEffect(() => {
    const input = messageInput.current;
    if (!input) return;
    let previousWidth = input.clientWidth;
    const observer = new ResizeObserver(() => {
      if (input.clientWidth === previousWidth) return;
      previousWidth = input.clientWidth;
      resizeComposer();
    });
    observer.observe(input);
    window.addEventListener("resize", resizeComposer);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resizeComposer);
    };
  }, [resizeComposer]);
  const draftKey = useRef("");
  const jobs = state.data?.jobs || [];
  const lastAnswer=[...jobs].reverse().find(job=>job.result?.kind==='research'||job.result?.citations.length);
  const fileReport=useQuery({queryKey:['answer-literature',project.id,lastAnswer?.id],queryFn:()=>researchChatApi.literatureReport(project.id,lastAnswer!.id),enabled:pane==='files'&&!!lastAnswer,refetchInterval:pane==='files'?5000:false});
  const files = state.data?.files || [];
  const previewDocument=preview?.citation?.doi?state.data?.documents.find(document=>document.doi?.toLowerCase()===preview.citation!.doi!.toLowerCase()):undefined;
  const intake=state.data?.intake;
  const guided=(intake?.mode==='offered'||intake?.mode==='guided')&&!jobs.some(j=>j.purpose==='research'&&['queued','running'].includes(j.state));
  const editable =
    project.status === "active" && project.mode !== "public-sandbox";
  const active = jobs.filter((j) => ["queued", "running"].includes(j.state));
  const generating = active.length > 0;
  const stopPending = stopping || (generating && active.every((job) => job.cancelRequested));
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: key });
  };
  useEffect(() => {
    if(viewMemory.restoring.current)return;
    const anchor=window.location.hash.slice(1);
    if(anchor.startsWith('chat-')&&document.getElementById(anchor)) {
      document.getElementById(anchor)?.scrollIntoView({block:'start'});
      nearBottom.current=false;
      return;
    }
    if (nearBottom.current)
      scroll.current?.scrollTo({
        top: scroll.current.scrollHeight,
        behavior: "smooth",
      });
  }, [jobs.length, jobs.at(-1)?.state, uploads.length]);
  useEffect(() => {
    try {
      localStorage.setItem(`auto-r-chat-online:${project.id}`, String(online));
    } catch {}
  }, [online, project.id]);
  useEffect(() => {
    if (!preview) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [preview]);
  const sourcePreview = (citation: ChatCitation,jobId?:string) =>
    setPreview({
      url: citation.url,
      title: citation.title,
      kind: citation.kind === "full-text" ? "literature" : "citation",
      citation,
      jobId,
    });
  const upload = async (file: File) => {
    if (!editable) return;
    const id = crypto.randomUUID();
    setUploads((rows) => [...rows, { id, name: file.name, file }]);
    try {
      const attached = await researchChatApi.upload(project.id, file);
      setSelected((rows) =>
        rows.some((r) => r.id === attached.id) ? rows : [...rows, attached],
      );
      setUploads((rows) => rows.filter((r) => r.id !== id));
      await refresh();
    } catch (e) {
      setUploads((rows) =>
        rows.map((r) =>
          r.id === id ? { ...r, error: (e as Error).message } : r,
        ),
      );
    }
  };
  const uploadFiles = async (list: File[]) => {
    for (const file of list.slice(0, 8)) await upload(file);
  };
  const [scopePrompt,setScopePrompt]=useState(false);
  const send = async (override?:{message:string;purpose:'intake'|'research'|'question';onlineAllowed?:boolean;sourceMode?:'imported'},chosenScope?:'local'|'online') => {
    const content=override?.message??message.trim();
    if (
      sending ||
      generating ||
      stopping ||
      !editable ||
      (!content && !selected.length) ||
      uploads.some((u) => !u.error)
    )
      return;
    const noLiteratureSearch=/(?:不|不要|无需|不需要|禁止)(?:再|重新)?\s*(?:搜索|检索|查找|查阅)\s*(?:文献|论文)|(?:do not|don't|without)\s+(?:search(?:ing)?|look(?:ing)? up)\s+(?:the\s+)?(?:literature|papers)/i.test(content);
    const literatureRequest=!noLiteratureSearch&&/论文|文献|检索|研究资料|papers?|literature|studies|articles?/i.test(content);
    const forbidOnline=noLiteratureSearch||/(?:不要|禁止|不允许|不需要|无需).{0,8}(?:联网|在线|网上)|do not.*(?:web|online)/i.test(content);
    const explicitOnline=!forbidOnline&&/联网|在线搜索|网上|新论文|online|web search|new papers/i.test(content);
    const explicitLocal=forbidOnline||!explicitOnline&&/本地|已导入|已有文献|已有论文|项目文献|已上传|imported|existing.*papers|local.*papers/i.test(content);
    const scopeKey=`auto-r-paper-scope:${project.id}:${state.data?.sessionId||'new'}`;
    let remembered:string|null=null;try{remembered=localStorage.getItem(scopeKey);}catch{}
    const scope=chosenScope||(explicitLocal?'local':explicitOnline?'online':remembered);
    if(!override&&literatureRequest&&!scope&&!selected.some(f=>f.kind!=='literature')){setScopePrompt(true);return;}
    if(chosenScope){try{localStorage.setItem(scopeKey,chosenScope);}catch{}setOnline(chosenScope==='online');setScopePrompt(false);}
    setSending(true);
    setError("");
    if(!override)draftKey.current ||= crypto.randomUUID();
    const requestKey=override?crypto.randomUUID():draftKey.current;
    nearBottom.current = true;
    try {
      const queuedJob = await researchChatApi.send(project.id, {
        message: content,
        purpose:override?.purpose||'auto',
        attachmentIds: override?[]:selected.slice(0, 8).map((f) => f.id),
        ...(!override&&selectedSubstrate?{selectedSubstrateId:selectedSubstrate.id}:{}),
        language: conversationLanguage,
        onlineAllowed: override?.onlineAllowed??(scope==='local'?false:scope==='online'?true:online),
        ...(override?.sourceMode?{sourceMode:override.sourceMode}:!override&&literatureRequest&&scope==='local'&&!selected.length?{sourceMode:'imported' as const}:{}),
        requestKey,
        sessionId: state.data?.sessionId,
      });
      queryClient.setQueryData<typeof state.data>(key, (previous) => previous ? {
        ...previous,
        jobs: previous.jobs.some((job) => job.id === queuedJob.id)
          ? previous.jobs.map((job) => job.id === queuedJob.id ? queuedJob : job)
          : [...previous.jobs, queuedJob],
      } : previous);
      if(!override){setMessage("");setSelected([]);setSelectedSubstrate(null);draftKey.current = "";}
      await refresh();
      await queryClient.invalidateQueries({
        queryKey: ["chat-sessions", project.id],
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };
  const setGuidance=async(action:'guide'|'skip'|'defer-stage')=>{
    if(!intake||guidanceBusy)return false;
    setGuidanceBusy(true);
    try {await researchChatApi.changeBrief(project.id,{action,expectedVersion:intake.version,...(action==='defer-stage'?{stageId:intake.guidance?.stageId}:{})});await refresh();await queryClient.invalidateQueries({queryKey:['project-intake',project.id]});await queryClient.invalidateQueries({queryKey:['project-chat-memory',project.id]});return true;}
    catch(e){setError((e as Error).message);}
    finally{setGuidanceBusy(false);}
    return false;
  };
  const continueGuidance=async()=>{
    if(!await setGuidance('guide'))return;
    if(message.trim()||selected.length){setPane('brief');return;}
    await send({message:t('Please continue helping me complete the project brief. Ask only one or two questions from the current incomplete stage; keep already provided or explicitly unknown information.','请继续引导我完善项目简报。只询问当前步骤中尚未回答的一两个问题；已经提供或明确表示暂无、待确定的信息请保留。'),purpose:'intake'});
  };
  const startResearch=()=>void send({message:t('Start literature research using the current project brief and memory. Search global English literature when Web is enabled; otherwise use the project files. Distinguish direct precedent, related evidence and unresolved questions, with verifiable sources.','请根据当前项目简报和记忆开始文献调研。联网开启时检索全球英文文献，否则使用项目已有资料。区分直接先例、相关证据与待解决问题，提供可核对的来源。'),purpose:'research'});
  const analyzeImported=()=>void send({message:t('Analyze the imported project papers. Identify relevant studies, extract supporting and contrary evidence, and list gaps with page citations. Do not search online or download new papers.','分析项目已导入的论文，判断相关性，提取支持和相反证据，列出缺口并标注页码。不要联网搜索或下载新论文。'),purpose:'research',sourceMode:'imported',onlineAllowed:false});
  const summarizeRetained=async()=>{
    const latest=[...jobs].reverse().find(job=>job.purpose==='research'||job.result?.kind==='research'||job.progress.candidates);
    const pending=latest&&['awaiting-budget','cancelled','failed'].includes(latest.state)?latest:null;
    if(pending){setSending(true);try{await researchChatApi.finish(project.id,pending.id,pending.budgetRequest?.id);await refresh();}catch(cause){setError((cause as Error).message);}finally{setSending(false);}return;}
    await send({message:t('Summarize the retained research findings, citations and unresolved questions. Do not start new searches.','整理项目已有研究判断、引用和未解决问题，不要新增搜索。'),purpose:'research',onlineAllowed:false});
  };
  const control = async (job: ChatJob, action: "cancel" | "retry") => {
    try {
      await researchChatApi.control(project.id, job.id, action);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const stopGeneration = async () => {
    if (stopPending || !generating) return;
    setStopping(true);
    setError("");
    try {
      const targets = active.filter((job) => !job.cancelRequested);
      const results = await Promise.allSettled(
        targets.map((job) => researchChatApi.control(project.id, job.id, "cancel")),
      );
      const latest = await researchChatApi.state(project.id, state.data?.sessionId || sessionId, anchorJobId);
      queryClient.setQueryData(key, latest);
      const failed = results.find((result, index) => result.status === "rejected"
        && latest.jobs.some((job) => job.id === targets[index].id
          && ["queued", "running"].includes(job.state) && !job.cancelRequested));
      if (failed?.status === "rejected") throw failed.reason;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStopping(false);
    }
  };
  const downloadReport = (job: ChatJob) => {
    const citations = (job.result?.citations || [])
      .map(
        (c) =>
          `- [${c.id}] ${c.title}${c.pageNumber ? ` · p.${c.pageNumber}` : ""} · ${c.kind}\n  ${new URL(c.url, location.origin).href}`,
      )
      .join("\n");
    const blob = new Blob(
      [
        job.result?.answer || "",
        citations ? `\n\n${t("Sources", "来源")}\n\n${citations}` : "",
      ],
      { type: "text/markdown;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.name}-research.md`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div
      className={`chat-workspace ${pane ? "has-panel" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node))
          setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void uploadFiles([...event.dataTransfer.files]);
      }}
    >
      <header className="chat-header">
        <div>
          <h1>{project.name}</h1>
          {active.length > 0 && (
            <span>
              <LoaderCircle className="chat-spin" size={13} />
              {chatActivityPhaseLabel(active[0].phase, t)}
            </span>
          )}
        </div>
        <div className="chat-header-actions">
          <button className={pane==='brief'?'is-active':''} title={t('Project brief','项目简报')} aria-label={t('Project brief','项目简报')} onClick={()=>setPane(pane==='brief'?null:'brief')}><FileText size={18}/><span>{t('Brief','项目简报')}</span></button>
          <button className={pane==='memory'?'is-active':''} title={t('Project memory','项目记忆')} aria-label={t('Project memory','项目记忆')} onClick={()=>setPane(pane==='memory'?null:'memory')}><NotebookPen size={18}/><span>{t('Memory','记忆')}</span></button>
          <button
            className={pane === "files" ? "is-active" : ""}
            title={t("Project files", "项目文件")}
            aria-label={t("Project files", "项目文件")}
            onClick={() => setPane(pane === "files" ? null : "files")}
          >
            <FolderOpen size={18} />
            <span>{t("Files", "文件")}</span>
          </button>
          <button
            className={pane === "results" ? "is-active" : ""}
            title={t("Research outputs", "研究成果")}
            aria-label={t("Research outputs", "研究成果")}
            onClick={() => setPane(pane === "results" ? null : "results")}
          >
            <FileText size={18} />
            <span>{t("Outputs", "成果")}</span>
          </button>
          <button className={pane==='progress'?'is-active':''} title={t('Research progress','研究进展')} aria-label={t('Research progress','研究进展')} onClick={()=>setPane(pane==='progress'?null:'progress')}><Activity size={18}/><span>{t('Progress','研究进展')}</span></button>
          <button className={`chat-functions-tab${pane==='functions'?' is-active':''}`} title={t('Project functions','项目功能')} aria-label={t('Project functions','项目功能')} onClick={()=>setPane(pane==='functions'?null:'functions')}><PanelsTopLeft size={18}/><span>{t('Functions','功能')}</span></button>
        </div>
      </header>
      <div className="chat-main">
        <div
          className="chat-timeline"
          ref={scroll}
          onScroll={(event) => {
            if(viewMemory.restoring.current)return;
            const el = event.currentTarget;
            nearBottom.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 100;
          }}
        >
          {state.isPending && (
            <div className="chat-empty">
              <LoaderCircle className="chat-spin" />
              {t("Loading conversation", "正在加载对话")}
            </div>
          )}
          {state.isError && (
            <div role="alert">
              {(state.error as Error).message}
              <button onClick={() => void state.refetch()}>
                {t("Retry", "重试")}
              </button>
            </div>
          )}
          {editable&&<ResearchAutomationPanel ref={automationRef} key={`automation:${project.id}`} projectId={project.id} workflowId={workflowId} onSelectWorkflow={id=>{const next=new URLSearchParams(params);next.delete('sessionId');if(id)next.set('workflowId',id);else next.delete('workflowId');navigate({search:next.toString()});}} intake={intake} editable={editable} onBrief={()=>setPane('brief')} onFiles={()=>setPane('files')} onResults={()=>setPane('functions')}/>}
          {editable&&guided&&<IntakeGuidanceCard intake={intake} busy={guidanceBusy||sending||!!active.length} onContinue={()=>void continueGuidance()} onDefer={()=>void setGuidance('defer-stage')} onResearch={startResearch} onView={()=>setPane('brief')} onSkip={()=>void setGuidance('skip')}/>}
          {!workflowId && !state.isPending &&
            !jobs.length &&
            !state.data?.legacyMessages.length && (
              <div className={`chat-empty ${guided?'is-guided-empty':''}`}>
                <Bot size={34} />
                <h2>
                  {t("What would you like to investigate?", "今天想研究什么？")}
                </h2>
                <div className="chat-suggestions">
                  {[
                    t("Explore a reaction pathway", "讨论一个反应路径"),
                    t("Review the project literature", "整理项目中的文献"),
                    t("Analyze experiment results", "分析实验结果"),
                  ].map((prompt) => (
                    <button key={prompt} onClick={() => setMessage(prompt)}>
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}
          {!!state.data?.legacyMessages.length && (
            <section
              className="chat-legacy"
              aria-label={t("Previous conversation", "此前的对话")}
            >
              {state.data.legacyMessages.map((m) => (
                <article
                  key={m.id}
                  id={`chat-${m.id}`}
                  className={`chat-message ${m.role === "researcher" ? "from-user" : "from-assistant"}`}
                >
                  <Markdown text={m.content} />
                </article>
              ))}
            </section>
          )}
          {jobs.map((job) => (
            <div className="chat-turn" key={job.id} id={`chat-${job.id}`}>
              <article className="chat-message from-user">
                <p>{job.message}</p>
                {job.attachmentIds.length > 0 && (
                  <div className="chat-file-chips">
                    {job.attachmentIds.map((id) => {
                      const f = files.find((f) => f.id === id);
                      return f ? (
                        <button
                          key={id}
                          onClick={() =>
                            setPreview({
                              url: f.previewUrl,
                              title: f.filename,
                              kind: f.kind,
                            })
                          }
                        >
                          {f.kind === "image" ? (
                            <img src={f.previewUrl} alt={f.filename} />
                          ) : (
                            <FileText size={18} />
                          )}
                          <span>{f.filename}</span>
                        </button>
                      ) : null;
                    })}
                  </div>
                )}
              </article>
              <ChatActivityPanel job={job} programId={project.programId}/>
              {job.result && (job.state !== "cancelled" || job.result.partial) && (
                <article className="chat-message from-assistant">
                  <div className="chat-assistant-name">
                    <Bot size={18} />
                    ChemMind
                    {job.result.partial && (
                      <span>{t("Current report", "当前阶段报告")}</span>
                    )}
                  </div>
                  {!job.result.citations.length && !job.result.substrateExplorationId && !job.result.researchSchemeId && (
                    <small className="chat-answer-basis">
                      {job.result.kind==='intake'?t('Research brief setup','研究简报整理'):job.result.memoryContext?.items || job.result.memoryContext?.history
                        ? t('Using project memory and relevant history', '已参考项目记忆和相关历史')
                        : job.attachmentIds.length
                        ? t("Based on the supplied materials", "基于提供的材料")
                        : t(
                            "General analysis · no literature cited",
                            "一般分析 · 未引用文献",
                          )}
                    </small>
                  )}
                  {job.result.searchExecution&&<SearchExecutionSummary execution={job.result.searchExecution}/>}
                  {job.result.paperScope&&<details className="chat-answer-basis"><summary>{t('Paper scope','本轮文献范围')} · {job.result.paperScope.documentIds.length} {t('papers','篇')}{job.result.paperScope.excludeDocumentIds.length>0&&` · ${t('Excluded','已排除')} ${job.result.paperScope.excludeDocumentIds.length}`}</summary>{job.result.paperScope.scopeQuote&&<p>{t('Scope request','范围要求')}：{job.result.paperScope.scopeQuote}</p>}<ul>{job.result.paperScope.documents.map(d=><li key={d.id}>{d.title||t('Untitled paper','未命名论文')}</li>)}</ul><p>{t('This records which documents were selected, not whether every page was read.','这里记录选定的论文，不代表已逐页阅读全文。')}</p></details>}
                  {job.result.contextManagement&&(job.result.contextManagement.olderEntries>0||!!job.result.contextManagement.pendingRequests)&&<p className="chat-answer-basis">{t('Conversation context','对话上下文')}：{job.result.contextManagement.recentMessages} {t('recent messages','条近期原文')} · {job.result.contextManagement.summaryEntries} {t('history excerpts','条历史摘要')} · {job.result.contextManagement.protectedStatements} {t('retained constraints/corrections','条保留约束／纠正')}{!!job.result.contextManagement.pendingRequests&&<> · {job.result.contextManagement.pendingRequests} {t('interrupted or pending requests','条中断／待完成请求')}</>}{!!job.result.contextManagement.omittedPendingRequests&&<> · {t(`${job.result.contextManagement.omittedPendingRequests} additional historical states not expanded`,`${job.result.contextManagement.omittedPendingRequests} 条其他历史状态未展开`)}</>}</p>}
                  {!!job.result.chunkRetrieval?.length&&<p className="chat-answer-basis">{job.result.chunkRetrieval.some(r=>r.used)?t('Local semantic retrieval was used alongside existing source checks.','本轮已调用本地语义检索，并保留原文证据核查。'):t('Semantic retrieval was unavailable; existing retrieval was used.','本轮语义检索不可用，已回退到现有检索。')}{job.result.chunkRetrieval.some(r=>r.partial)&&' '+t('The vector index currently covers only part of the eligible chunks.','当前向量索引尚未覆盖全部可用片段。')}</p>}
                  {job.result.chunkRetrieval?.filter(r=>r.reranker&&r.reranker.status!=='disabled'&&r.reranker.status!=='not-applicable').map((r,i)=><p key={`reranker-${i}`} className="chat-answer-basis">{r.reranker!.status==='unavailable'?t('Local reranking was unavailable; the existing evidence order was retained.','本地重排序未完成，已保留原有证据排序。'):r.reranker!.applied?t(`Local model reranked ${r.reranker!.candidates} candidate passages; source verification is still required.`,`本地模型已对 ${r.reranker!.candidates} 个候选片段重排序，仍需核查原文。`):t('Local reranking ran for comparison; this answer kept the existing evidence order.','本轮重排序仅用于效果对比，回答仍使用原有证据排序。')}</p>)}
                  {job.result.chunkRetrieval?.some(r=>r.fusion)&&<details className="chat-answer-basis"><summary>{t('Retrieval channels and fusion','检索通道与融合')}</summary><p>{t('Valid candidates were combined by channel rank using RRF. Chemical relations still require source verification.','有效候选按各路名次进行 RRF 融合，化学关系仍需原文核查。')}</p>{job.result.chunkRetrieval.filter(r=>r.fusion).map((r,i)=><ul key={i}>{Object.entries(r.fusion!.channels).map(([name,c])=><li key={name}>{({keyword:t('Keywords','关键词'),dense:t('Semantic vectors','语义向量'),entity:t('Chemical entities','化学实体'),structure:t('Structure context','结构关联原文'),graph:t('Source graph','来源关系图')} as Record<string,string>)[name]||name}：{c.status==='not-selected'?t('Not selected','本轮未选择'):c.status==='not-applicable'?t('Not applicable','不适用'):c.status==='unavailable'?t('Unavailable; other channels retained','不可用，已保留其他通道'):t(`${c.returned} valid chunks`,`${c.returned} 个有效片段`)}{c.filtered>0&&t(`; ${c.filtered} invalid or stale entries excluded`,`；已排除 ${c.filtered} 个无效或过期条目`)}</li>)}</ul>)}</details>}
                  {job.result.budgetUsage?.exceeded&&<p className="chat-answer-basis">{t('The completed reply is shown. Actual model usage exceeded the estimate; no extra work was started.','已有回复已展示。模型实际用量超过原额度，未因此自动开始额外工作。')}</p>}
                  {job.result.budgetUsage?.usageKnown===false?<p className="chat-answer-basis">{t('Prior model usage could not be recovered. This compilation made no new model request.','历史模型用量未恢复；本次整理未新增模型请求。')}</p>:job.result.budgetUsage?.mode==='uncached-input-output-v1'&&<p className="chat-answer-basis">{t('Total input/output','完整输入及输出')} {job.result.budgetUsage.tokens.toLocaleString()} · {t('Reported cache reads','已报告缓存读取')} {job.result.budgetUsage.cachedTokens?.toLocaleString()??t('not reported','未报告')} · {t('New tokens charged to allowance','扣除新增额度')} {(job.result.budgetUsage.chargedTokens??job.result.budgetUsage.tokens).toLocaleString()} tokens</p>}
                  {!!job.result.budgetUsage?.uncertainTokens&&<p className="chat-answer-basis">{t('Allowance still reserved for unconfirmed requests','结果未确认的请求仍预留额度')}：{job.result.budgetUsage.uncertainTokens.toLocaleString()} tokens</p>}
                  {!!job.result.partial && (
                    <p className="chat-answer-basis">
                      {t(
                        "The completed analysis is preserved. You can continue with a follow-up question.",
                        "已保留完成的分析，可以继续追问。",
                      )}
                    </p>
                  )}
                  {job.result.stopReason&&['no-new-evidence','research-round-limit','evidence-gaps-remain','researcher-finished'].includes(job.result.stopReason)&&<p className="chat-answer-basis">{({
                    'no-new-evidence':t('Search stopped after two rounds without new full-text evidence.','连续两轮未增加全文证据，已停止扩展搜索并整理结果。'),
                    'research-round-limit':t('The search round limit was reached; current results are preserved.','已达到本轮搜索步数上限，已整理当前结果。'),
                    'evidence-gaps-remain':t('Available actions are complete; evidence gaps remain.','当前检索与阅读已完成，但证据仍有缺口。'),
                    'researcher-finished':t('This round ended at your request. Findings and literature records are retained.','已按你的选择结束本轮，保留研究判断和文献记录。'),
                  } as Record<string,string>)[job.result.stopReason]}</p>}
                  <ProjectResultCoverage coverage={job.result.projectResultCoverage}/>
                  {job.result.researchDecision&&<ResearchDecisionCard decision={job.result.researchDecision} citations={job.result.citations} onPreview={citation=>sourcePreview(citation,job.id)}/>}
                  {job.result.structureSearch&&<StructureSearchSummary trace={job.result.structureSearch} sources={job.result.structureMatches||job.result.citations} onPreview={citation=>sourcePreview(citation,job.id)}/>}
                  {!!job.result.imageStructureLeads?.length&&<ImageStructureLeads leads={job.result.imageStructureLeads}/>}
                  {job.result.projectRecordGraph?.used&&<p className="chat-answer-basis">{t('Project record relationships helped select related results. This is not a validated literature reaction graph.','本轮沿项目正式记录的关系选取相关结果；这不代表已建成经核实的文献反应图谱。')}</p>}
                  {job.result.projectRecordGraph?.used&&job.result.projectRecordGraph.snapshotId&&<WorkspaceRecordGraph key={job.result.projectRecordGraph.snapshotId} projectId={job.projectId} initialSnapshotId={job.result.projectRecordGraph.snapshotId}/>}
                  {job.result.chunkRetrieval?.filter(r=>r.agentic).map((r,i)=><AgenticRetrievalTrace key={i} trace={r.agentic!}/>)}
                  <div className="chat-markdown">
                    <Markdown
                      text={job.result.answer}
                      citations={job.result.citations}
                      onPreview={citation=>sourcePreview(citation,job.id)}
                    />
                  </div>
                  {!!job.result.memoryWrite?.conflicts && <p className="chat-answer-basis">{t('Some notes changed while this answer was being prepared. The newer memory versions were kept.', '回答期间部分记忆已有更新，已保留较新的记忆版本。')}</p>}
                  {!!job.result.memoryContext?.programExperiences&&<p className="chat-answer-basis">{t(`Considered ${job.result.memoryContext.programExperiences} conditional lessons from other projects; applicability to this project is not established.`,`本轮参考 ${job.result.memoryContext.programExperiences} 条有条件的跨项目经验，尚未证明适用于当前项目。`)}</p>}
                  {!!job.result.reactionCandidates?.length&&<ReactionCandidateCards projectId={project.id} jobId={job.id} cards={job.result.reactionCandidates} citations={job.result.citations} onPreview={citation=>sourcePreview(citation,job.id)}/>}
                  {job.result.mcpTaskId&&<McpTaskCard projectId={project.id} taskId={job.result.mcpTaskId}/>}
                  {job.result.candidateCollection&&<RecommendationCollectionPanel projectId={project.id} anchorId={job.result.candidateCollection.anchorId} initialScope={job.result.candidateCollection.scope} purpose={job.result.candidateCollection.purpose} editable={editable}/>}
                  {job.result.substrateExplorationId&&<SubstrateExplorationCard key={`${project.id}:${job.result.substrateExplorationId}`} projectId={project.id} runId={job.result.substrateExplorationId} editable={editable} showScheme={!job.result.researchSchemeId} onSelect={candidate=>{setSelectedSubstrate(candidate);document.querySelector<HTMLTextAreaElement>('.research-chat-composer textarea')?.focus();}}/>}
                  {job.result.researchSchemeId&&<ResearchSchemeCard key={`${project.id}:${job.result.researchSchemeId}`} projectId={project.id} schemeId={job.result.researchSchemeId} editable={editable} feedbackDraft={job.result.schemeFeedbackDraft}/>}
                  {job.result.researchProposal&&<ResearchProposalCard proposal={job.result.researchProposal} projectId={project.id} jobId={job.id} citations={job.result.citations} onPreview={citation=>sourcePreview(citation,job.id)}/>}
                  {!!job.result.intakeWrite?.conflict&&<p className="chat-answer-basis">{t('The brief changed while this reply was being prepared. The newer version was kept.','回复期间简报已有更新，已保留较新的版本。')}</p>}
                  <BriefSavedNotice receipt={job.result.intakeWrite}/>
                  <ResearchStateSummary summary={job.result.researchSummary}/>
                  {job.result.statistics&&(job.result.statistics.candidates>0||job.result.statistics.pages>0)&&<p className="chat-answer-basis"><LiteratureNumbers counts={job.result.statistics} imported={job.sourceMode==='imported'}/></p>}
                  {job.result.citations.length>0&&<ChatCitations job={job} projectId={project.id} programId={project.programId} onPreview={citation=>sourcePreview(citation,job.id)}/>}
                  {job.result.kind==='research'&&!job.result.citations.length&&<Link className="answer-literature-link" to={{pathname:'/sources',search:new URLSearchParams({projectId:project.id,programId:project.programId,answerId:job.id}).toString()}}>{t('View acquisition results','查看文献获取结果')}</Link>}
                  <div className="chat-message-tools">
                    <Link className="chat-activity-link" title={t('View research activity','查看研究活动')} aria-label={t('View research activity','查看研究活动')} to={{pathname:'/team',search:new URLSearchParams({projectId:project.id,programId:project.programId,jobId:job.id}).toString()}}><Activity size={15}/></Link>
                    <button
                      title={t("Copy answer", "复制回答")}
                      aria-label={t("Copy answer", "复制回答")}
                      onClick={() =>
                        void navigator.clipboard
                          .writeText(job.result!.answer)
                          .then(() => setCopied(job.id))
                      }
                    >
                      {copied === job.id ? (
                        <Check size={15} />
                      ) : (
                        <Copy size={15} />
                      )}
                    </button>
                    <button
                      title={t("Download report", "下载报告")}
                      aria-label={t("Download report", "下载报告")}
                      onClick={() => downloadReport(job)}
                    >
                      <Download size={15} />
                    </button>
                  </div>
                </article>
              )}
              {job.budget?.continueAutomatically&&['running','queued'].includes(job.state)&&<p className="chat-answer-basis">{t('Automatic continuation enabled for this task. Usage is recorded in activity; you can stop at any time.','本任务已开启自动续额度，用量持续记录在活动中；可随时停止。')}</p>}
              {job.state==='awaiting-budget'&&job.budgetRequest&&!job.cycleId&&<ChatBudgetPrompt key={job.budgetRequest.id} job={job} editable={editable} onChange={refresh}/>}
              {job.cycleId&&['failed','cancelled','awaiting-budget'].includes(job.state)&&<p className="chat-answer-basis">{t('This round belongs to continuous research. View its limits and stop reason in Research progress.','本轮属于连续推进任务，请在研究进展中查看总额度和停止原因。')}</p>}
              {job.progress.finishRequested&&['queued','running'].includes(job.state)&&<p role="status" className="chat-answer-basis">{t('Compiling the retained evidence and literature list. No further search is being started.','正在整理已有证据和文献清单，不再扩展搜索。')}</p>}
              {["failed", "cancelled"].includes(job.state) && (
                <div className="chat-task-error" role="status">
                  <span>
                    {job.state === "cancelled"
                      ? t("Stopped", "已停止")
                      : job.error}
                  </span>
                  {!job.cycleId&&(job.purpose==='research'||!!job.progress.candidates)&&<button disabled={!editable||sending||!!active.length} onClick={()=>void researchChatApi.finish(project.id,job.id).then(refresh).catch(e=>setError((e as Error).message))}>{t('Compile retained results','整理已保留结果')}</button>}
                  {!job.cycleId&&<button
                    title={/concurrency|capacity|temporarily unavailable|429/i.test(job.error||'') ? t("Requeue this task when the model service is available", "重新排队，等待模型服务可用后继续") : t("Retry", "重试")}
                    aria-label={t("Retry task", "重试任务")}
                    onClick={() => void control(job, "retry")}
                  >
                    <RefreshCw size={15} />
                    {/concurrency|capacity|temporarily unavailable|429/i.test(job.error||'') ? t("Requeue and retry", "重新排队重试") : t("Retry", "重试")}
                  </button>}
                </div>
              )}
            </div>
          ))}
          <ResearchDirectionSuggestions key={`directions:${project.id}`} projectId={project.id} editable={editable}/>
        </div>
        <div className="chat-composer-wrap">
          {selectedSubstrate&&<div className="substrate-selection"><span>{t('Selected molecule','已选分子')}：{selectedSubstrate.name} · {selectedSubstrate.canonicalSmiles}</span><button type="button" aria-label={t('Clear selected molecule','取消选中分子')} onClick={()=>setSelectedSubstrate(null)}><X size={16}/></button></div>}
          {error && (
            <div className="chat-inline-error" role="alert">
              {error}
              <button
                aria-label={t("Dismiss", "关闭")}
                onClick={() => setError("")}
              >
                <X size={14} />
              </button>
            </div>
          )}
          <form
            className="research-chat-composer"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            {scopePrompt&&<div role="dialog" aria-modal="true" aria-label={t('Choose literature scope','选择文献范围')} className="chat-budget-prompt">
              <p>{t('Where should this literature request look?','这次希望从哪里查找文献？')}</p>
              <button type="button" onClick={()=>void send(undefined,'local')}>{t('Only project papers','仅项目已有论文')}</button>
              <button type="button" onClick={()=>void send(undefined,'online')}>{t('Allow online search','允许联网补充')}</button>
              <button type="button" onClick={()=>setScopePrompt(false)}>{t('Cancel','取消')}</button>
              <small>{t('This choice is remembered for this conversation. An explicit scope in a later message takes priority.','选择会用于本对话后续请求；消息中明确指定的范围优先。')}</small>
            </div>}
            {(selected.length > 0 || uploads.length > 0) && (
              <div className="chat-pending-files">
                {selected.map((f) => (
                  <div key={f.id}>
                    {f.kind === "image" ? (
                      <img src={f.previewUrl} alt="" />
                    ) : (
                      <FileText size={20} />
                    )}
                    <span>{f.filename}</span>
                    <button
                      type="button"
                      title={t("Remove attachment", "移除附件")}
                      aria-label={t("Remove attachment", "移除附件")}
                      onClick={() => {
                        setSelected((list) =>
                          list.filter((item) => item.id !== f.id),
                        );
                        draftKey.current = "";
                      }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
                {uploads.map((u) => (
                  <div key={u.id}>
                    {u.error ? (
                      <button
                        type="button"
                        title={t("Retry upload", "重试上传")}
                        onClick={() => {
                          setUploads((rows) =>
                            rows.filter((r) => r.id !== u.id),
                          );
                          void upload(u.file);
                        }}
                      >
                        <RefreshCw size={15} />
                      </button>
                    ) : (
                      <LoaderCircle className="chat-spin" size={16} />
                    )}
                    <span>{u.error || u.name}</span>
                    <button
                      type="button"
                      title={t("Dismiss", "关闭")}
                      onClick={() =>
                        setUploads((rows) => rows.filter((r) => r.id !== u.id))
                      }
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <textarea
              ref={messageInput}
              aria-label={t("Research message", "研究消息")}
              placeholder={t("Ask ChemMind", "向 ChemMind 提问")}
              value={message}
              disabled={!editable}
              rows={1}
              onChange={(event) => {
                setMessage(event.target.value);
                draftKey.current = "";
              }}
              onPaste={(event) => {
                const pasted = [...event.clipboardData.files];
                if (pasted.length) {
                  event.preventDefault();
                  void uploadFiles(pasted);
                }
              }}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  void send();
                }
              }}
            />
            <div className="chat-composer-tools">
              <input
                ref={fileInput}
                type="file"
                hidden
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv,.tsv"
                onChange={(event) => {
                  void uploadFiles([...(event.target.files || [])]);
                  event.target.value = "";
                }}
              />
              <button
                type="button"
                className="chat-tool"
                disabled={!editable}
                aria-label={t("Attach files", "添加附件")}
                title={t("Attach files", "添加附件")}
                onClick={() => fileInput.current?.click()}
              >
                <Paperclip size={19} />
              </button>
              <label
                className={`chat-online ${online ? "is-active" : ""}`}
                title={t(
                  "Search public English literature when needed",
                  "需要时检索公开英文文献",
                )}
              >
                <input
                  type="checkbox"
                  checked={online}
                  onChange={(event) => {
                    setOnline(event.target.checked);
                    try{localStorage.setItem(`auto-r-paper-scope:${project.id}:${state.data?.sessionId||'new'}`,event.target.checked?'online':'local');}catch{}
                    draftKey.current = "";
                  }}
                />
                <Globe2 size={16} />
                <span>{t("Web", "联网")}</span>
              </label>
              <button
                className={`chat-send ${generating ? "is-stop" : ""}`}
                type={generating ? "button" : "submit"}
                aria-label={generating ? (stopPending ? t("Stopping generation", "正在停止生成") : t("Stop generating", "停止生成")) : t("Send", "发送")}
                title={generating ? (stopPending ? t("Stopping generation", "正在停止生成") : t("Stop generating", "停止生成")) : t("Send", "发送")}
                aria-busy={stopPending || sending}
                onClick={generating ? () => void stopGeneration() : undefined}
                disabled={
                  generating ? stopPending : !editable ||
                  sending ||
                  (!message.trim() && !selected.length) ||
                  uploads.some((u) => !u.error)
                }
              >
                {stopPending || sending ? (
                  <LoaderCircle className="chat-spin" size={18} />
                ) : generating ? (
                  <Square size={15} fill="currentColor" strokeWidth={0} aria-hidden="true" />
                ) : (
                  <ArrowUp size={20} />
                )}
              </button>
            </div>
          </form>
          {!editable && (
            <p className="chat-readonly">
              {t(
                "Create a project to start a conversation.",
                "新建项目后即可开始对话。",
              )}
              <Link to="/projects">{t("Projects", "项目")}</Link>
            </p>
          )}
        </div>
      </div>
      {pane && (
        <aside className="chat-side-panel">
          <header>
            <h2>
              {pane==='progress'?t('Research progress','研究进展'):pane === 'functions'?t('Functions','功能'):pane === "brief" ? t('Project brief','项目简报') : pane === "memory" ? t('Project memory','项目记忆') : pane === "files"
                ? t("Project files", "项目文件")
                : t("Research outputs", "研究成果")}
            </h2>
            <button
              aria-label={t("Close panel", "关闭面板")}
              onClick={() => setPane(null)}
            >
              <X size={18} />
            </button>
          </header>
          {pane==='progress'?<ResearchProgressPanel key={project.id} projectId={project.id} editable={editable}/>:pane==='functions'?<ResearchFunctionsPanel key={project.id} projectId={project.id} editable={editable} busy={sending||!!active.length} loading={state.isPending} failed={state.isError} documentCount={state.data?.documents.length||0} readableCount={(state.data?.documents||[]).filter(doc=>doc.status==='ready'||doc.status==='ocr-required'&&doc.ocrSearchable).length} hasResults={jobs.some(job=>!!job.result||!!job.progress.candidates)} onAnalyze={analyzeImported} onSearch={()=>void send({message:t('Search for additional literature to fill the project evidence gaps, reusing previous work.','根据项目证据缺口补充搜索文献，复用已有检索和阅读记录。'),purpose:'research',onlineAllowed:true})} onSummarize={()=>void summarizeRetained()} onBrief={()=>setPane('brief')}/>:pane === "brief" ? <ProjectBriefPanel projectId={project.id} editable={editable} taskBusy={sending||!!active.length} onOpenResults={()=>setPane('results')} onStart={startResearch} onAutomate={()=>{setPane(null);automationRef.current?.start();document.getElementById(`research-automation-${project.id}`)?.scrollIntoView({behavior:'smooth',block:'start'});}} onGuide={()=>void setGuidance('guide')}/> : pane === "memory" ? <ProjectMemoryPanel projectId={project.id} editable={editable}/> : pane === "files" ? (
            <>
              {lastAnswer&&<p className="chat-answer-basis">{t('Citation labels refer to the latest research answer in this conversation.','引用标记对应当前会话最近一份研究回答。')}<Link to={{pathname:'/sources',search:new URLSearchParams({projectId:project.id,programId:project.programId,answerId:lastAnswer.id}).toString()}}>{t('View all acquisition results','查看完整获取情况')}</Link></p>}
              <button
                className="chat-add-file"
                disabled={!editable}
                onClick={() => fileInput.current?.click()}
              >
                <Plus size={16} />
                {t("Add files", "添加文件")}
              </button>
              {files
                .filter((f) => !f.archived)
                .map((f) => (
                  <div className="chat-file-row" key={f.id}>
                    <button
                      className="chat-file-open"
                      onClick={() =>
                        setPreview({
                          url: f.previewUrl,
                          title: f.filename,
                          kind: f.kind,
                        })
                      }
                    >
                      {f.kind === "image" ? (
                        <img src={f.previewUrl} alt="" />
                      ) : (
                        <FileText size={21} />
                      )}
                      <span>
                        <strong>{f.filename}</strong>
                        {f.documentId&&<LiteratureUsageBadge report={fileReport.data} documentId={f.documentId}/>}
                        <small>
                          {(f.bytes / 1024).toFixed(0)} KB ·{" "}
                          {f.status === "ready"
                            ? t("Ready", "已就绪")
                            : f.status}
                        </small>
                      </span>
                    </button>
                    <button
                      aria-label={t(
                        `Attach ${f.filename}`,
                        `引用 ${f.filename}`,
                      )}
                      title={t("Attach to message", "添加到消息")}
                      onClick={() =>
                        setSelected((rows) =>
                          rows.some((r) => r.id === f.id) ? rows : [...rows, f],
                        )
                      }
                    >
                      <Paperclip size={15} />
                    </button>
                    <button
                      aria-label={t(
                        `Archive ${f.filename}`,
                        `归档 ${f.filename}`,
                      )}
                      title={t("Archive file", "归档文件")}
                      onClick={() => {
                        void researchChatApi
                          .archive(project.id, f.id)
                          .then(refresh)
                          .catch((e) => setError(e.message));
                      }}
                    >
                      <Archive size={15} />
                    </button>
                  </div>
                ))}
              {state.data?.documents
                .filter((d) => !files.some((f) => f.documentId === d.id))
                .map((d) => (
                  <button
                    className="chat-file-open library"
                    key={d.id}
                    onClick={() =>
                      setPreview({
                        url: d.url,
                        title: d.title,
                        kind: "literature",
                      })
                    }
                  >
                    <FileText size={21} />
                    <span>
                      <strong>{d.title}</strong>
                      <LiteratureUsageBadge report={fileReport.data} documentId={d.id}/>
                      <small>
                        {d.pageCount} {t("pages", "页")}
                      </small>
                    </span>
                  </button>
                ))}
              {!files.length && !state.data?.documents.length && (
                <p>{t("No files yet", "暂无文件")}</p>
              )}
            </>
          ) : (
            <>
              <ResearchSchemeOutputs key={project.id} projectId={project.id} editable={editable}/>
              {state.data?.researchNotes && (
                <details open>
                  <summary>{t("Research notes", "研究笔记")}</summary>
                  <Markdown text={state.data.researchNotes} />
                </details>
              )}
              {jobs
                .filter(
                  (j) =>
                    j.result?.kind === "research" ||
                    j.result?.kind === "analysis",
                )
                .reverse()
                .map((j) => (
                  <div className="chat-output" key={j.id}>
                    <strong>{j.message.slice(0, 100)}</strong>
                    <button
                      onClick={() => downloadReport(j)}
                      title={t("Download report", "下载报告")}
                    >
                      <Download size={16} />
                    </button>
                  </div>
                ))}
            </>
          )}
        </aside>
      )}
      {dragging && (
        <div className="chat-drop-target">
          <Paperclip size={30} />
          {t("Drop files here", "拖放文件到这里")}
        </div>
      )}
      {preview && (
        <div className="chat-preview-backdrop" onClick={() => setPreview(null)}>
          <section
            className="chat-preview"
            role="dialog"
            aria-modal="true"
            aria-label={preview.title}
            onClick={(e) => e.stopPropagation()}
          >
            <header>
              <h2>{preview.title}</h2>
              <a
                href={preview.url}
                target="_blank"
                rel="noreferrer"
                title={t("Open original", "打开原文件")}
              >
                <FolderOpen size={18} />
              </a>
              <button
                aria-label={t("Close preview", "关闭预览")}
                onClick={() => setPreview(null)}
              >
                <X size={20} />
              </button>
            </header>
            {preview.citation&&preview.jobId?<CitationEvidencePreview key={`${preview.jobId}-${preview.citation.id}`} projectId={project.id} jobId={preview.jobId} citation={preview.citation}/>:preview.kind === "image" ? (
              <img
                className="chat-preview-image"
                src={preview.url}
                alt={preview.title}
              />
            ) : preview.kind === "citation" ? (
              <div className="chat-citation-detail">
                <p className="chat-answer-basis">{preview.citation?.kind==='abstract'?t('Abstract reference · this citation does not represent full-text reading','摘要引用 · 这条引用不代表已阅读全文'):t('Bibliographic record · full text was not used for this citation','文献信息引用 · 这条引用未使用全文')}</p>
                <p>{preview.citation?.text}</p>
                {previewDocument&&<p><button type="button" onClick={()=>setPreview({title:preview.title,kind:'literature',url:`/api/projects/${encodeURIComponent(project.id)}/literature/${encodeURIComponent(previewDocument.id)}/file`})}>{t('Read the full text now available in this project','查看项目中已获取的全文')}</button></p>}
                <a href={preview.url} target="_blank" rel="noreferrer">
                  {t("Open article", "打开论文页面")}
                </a>
              </div>
            ) : (
              <ChatFilePreview
                key={preview.url}
                url={preview.url}
                kind={preview.kind}
              />
            )}
          </section>
        </div>
      )}
    </div>
  );
}
