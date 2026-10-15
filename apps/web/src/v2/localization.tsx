import { createContext, ReactNode, useContext } from "react";

export type InterfaceLanguage = "en" | "zh";
export type ConversationLanguage = "auto" | "en" | "zh";

interface LocaleState {
  interfaceLanguage: InterfaceLanguage;
  conversationLanguage: ConversationLanguage;
}

const LocaleContext = createContext<LocaleState>({ interfaceLanguage: "en", conversationLanguage: "auto" });

export function LocaleProvider({ interfaceLanguage, conversationLanguage, children }: LocaleState & { children: ReactNode }) {
  return <LocaleContext.Provider value={{ interfaceLanguage, conversationLanguage }}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  return useContext(LocaleContext);
}

export function localized(language: InterfaceLanguage, english: string, chinese: string) {
  return language === "zh" ? chinese : english;
}

const CHINESE_TERMS: Record<string, string> = {
  reactant: "反应物", product: "产物", reagent: "试剂", catalyst: "催化剂", ligand: "配体",
  base: "碱", additive: "添加剂", solvent: "溶剂", success: "成功", failure: "失败",
  validated: "已验证", unvalidated: "未验证", invalid: "无效", "name-only": "仅名称",
  active: "有效", approved: "已批准", archived: "已归档", blocked: "已阻塞", cancelled: "已取消",
  completed: "已完成", configured: "已配置", created: "已创建", current: "当前", deployed: "已部署",
  disabled: "已禁用", draft: "草稿", eligible: "符合条件", enabled: "已启用", failed: "失败",
  inactive: "未启用", inconclusive: "无明确结论", limited: "受限", missing: "缺失", passed: "已通过", pending: "待处理",
  planned: "已计划", processing: "处理中", ready: "就绪", rejected: "已拒绝", reported: "文献报告",
  required: "必需", resolved: "已解决", running: "运行中", searchable: "可检索", selected: "已选择",
  stopped: "已停止", unavailable: "不可用", unknown: "未知", unchecked: "未检查", verified: "已验证",
  "awaiting-review": "等待审阅", "in-progress": "进行中", "ready-for-review": "等待审阅",
  "waiting-for-adapter": "等待 Adapter", "waiting-for-researcher": "等待研究人员", "unsafe-invalid": "不安全或无效",
  "reaction-optimization": "反应优化", "reaction-discovery": "新反应发现", mechanism: "机理研究",
  "research-supervisor": "Research Supervisor", "retrieval-worker": "检索 Worker", "chemistry-extractor": "化学提取器",
  "verifier-auditor": "验证与审计", planner: "规划", retrieval: "检索", extraction: "提取", verifier: "验证",
  "task-plan": "任务计划", finding: "研究发现", "evidence-draft": "证据草稿", "hypothesis-draft": "假设草稿",
  "structured-extraction": "结构化提取", "experiment-proposal": "实验方案", "result-analysis": "结果分析",
  "scientific-record": "科研记录", "run-plan": "Run 计划", "worker-audit": "Worker 审计",
  "review-finding-draft": "审阅 Finding 草稿", "review-evidence-draft": "审阅证据草稿",
  "review-hypothesis-draft": "审阅假设草稿", "review-reaction-mechanism-draft": "审阅反应草稿",
  "approve-run-plan": "批准 Run 计划", "approve-source-selection": "批准来源选择",
  "brief-review": "简报审阅", "source-review": "来源审阅", "request-created": "需求已创建",
  "brief-approved": "简报已批准", "plan-created": "计划已创建", "discovery-completed": "检索已完成",
  "local-retrieval-completed": "本地来源提取已完成", "workflow-advanced": "科研循环已推进"
};

export function term(language: InterfaceLanguage, value: string) {
  if (language !== "zh") return value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
  return CHINESE_TERMS[value.toLowerCase()] || value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function useTranslation() {
  const locale = useLocale();
  return {
    ...locale,
    t: (english: string, chinese: string) => localized(locale.interfaceLanguage, english, chinese),
    term: (value: string) => term(locale.interfaceLanguage, value)
  };
}
