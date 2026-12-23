import {useAuth} from './AuthGate';
import { Check, Copy, Database, FileText, FolderOpen, HardDrive, Languages, RefreshCw, Settings, X } from "lucide-react";
import {ProviderSettings} from './ProviderSettings';
import {EmailDeliverySettings} from './EmailDeliverySettings';
import {ProcurementSettings} from './ProcurementSettings';
import {Link,useLocation} from 'react-router-dom';
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "./api";
import type { SystemStatus } from "./types";
import { localized, useLocale, type ConversationLanguage, type InterfaceLanguage } from "./localization";

export type TextSizePreference = "standard" | "comfortable" | "large";

const TEXT_SIZES: Array<{ value: TextSizePreference; english: string; chinese: string; scale: string }> = [
  { value: "standard", english: "Standard", chinese: "标准", scale: "100%" },
  { value: "comfortable", english: "Comfortable", chinese: "舒适", scale: "112%" },
  { value: "large", english: "Large", chinese: "大号", scale: "125%" }
];

const message = (error: unknown) => error instanceof ApiError || error instanceof Error ? error.message : "Settings action failed.";
const bytes = (value: number) => value < 1024 ? `${value} B` : value < 1024 ** 2 ? `${(value / 1024).toFixed(1)} KB` : value < 1024 ** 3 ? `${(value / 1024 ** 2).toFixed(1)} MB` : `${(value / 1024 ** 3).toFixed(1)} GB`;

export function SettingsDialog({ status, textSize, onTextSize, interfaceLanguage, onInterfaceLanguage, conversationLanguage, onConversationLanguage, onClose }: {
  status?: SystemStatus;
  textSize: TextSizePreference;
  onTextSize: (value: TextSizePreference) => void;
  interfaceLanguage: InterfaceLanguage;
  onInterfaceLanguage: (value: InterfaceLanguage) => void;
  conversationLanguage: ConversationLanguage;
  onConversationLanguage: (value: ConversationLanguage) => void;
  onClose: () => void;
}) {
  const { interfaceLanguage: currentLanguage } = useLocale();
  const {search}=useLocation();
  const t = (english: string, chinese: string) => localized(currentLanguage, english, chinese);
  const queryClient = useQueryClient();
  const isAdmin=useAuth().user?.role==='admin';
  const locations = status?.storage.locations;
  const maintenance = status?.storage.maintenance;
  const storageLabel = (value: string | undefined, english: string, chinese: string) => currentLanguage === "zh" && (!value || value === english) ? chinese : value || english;
  const storageCheck = useMutation({ mutationFn: api.checkLiteratureStorage, onSuccess: async () => queryClient.invalidateQueries({ queryKey: ["system-status"] }) });
  const openFolder = useMutation({ mutationFn: api.openLiteratureFolder });
  const copyPath = async () => { if (locations?.literature.path) await navigator.clipboard.writeText(locations.literature.path); };
  const maintenanceSummary = maintenance?.status === "ok"
    ? t(`${maintenance.referencedFileCount} referenced PDFs · ${maintenance.orphanFileCount} unreferenced preserved (${bytes(maintenance.orphanBytes)}) · ${maintenance.missingReferencedFileCount} missing`, `${maintenance.referencedFileCount} 个已引用 PDF · ${maintenance.orphanFileCount} 个未引用文件已保留（${bytes(maintenance.orphanBytes)}）· ${maintenance.missingReferencedFileCount} 个缺失`)
    : maintenance?.status === "failed" ? maintenance.errorMessage || t("Storage verification failed without deleting files.", "存储验证失败，未删除任何文件。") : t("Storage check has not run.", "尚未运行存储检查。");

  return <div className="dialog-backdrop settings-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="confirmation-dialog v2-settings-dialog" role="dialog" aria-modal="true" aria-labelledby="v2-settings-title"><header className="dialog-heading"><div><span className="page-kicker"><Settings size={15} /> {t("Account workspace preferences", "当前账号独立工作台设置")}</span><h2 id="v2-settings-title">{t("Settings", "设置")}</h2></div><button className="icon-button dialog-close" type="button" aria-label={t("Close Settings", "关闭设置")} onClick={onClose}><X size={17} /></button></header><div className="dialog-content settings-dialog-content">
    <ProviderSettings />
    {isAdmin&&<EmailDeliverySettings />}
    <section className="settings-group"><h3>MCP</h3><p>{t('Connect laboratory tools, analyze data and manage external project access.','接入实验室工具、分析数据，并管理外部客户端的项目访问。')}</p><Link className="button button-secondary" to={{pathname:'/mcp',search}} onClick={onClose}>{t('Open MCP tools and analysis','打开 MCP 工具与数据分析')}</Link></section>
    <ProcurementSettings />
    <section className="settings-group" aria-labelledby="language-settings-title"><div className="settings-group-heading"><div><h3 id="language-settings-title"><Languages size={16} /> {t("Language", "语言")}</h3><p>{t("Interface and Supervisor reply languages are stored only in this browser.", "界面语言和 Supervisor 回复语言仅保存在当前浏览器。")}</p></div></div><label className="settings-choice-label">{t("Interface language", "界面语言")}</label><div className="settings-text-size settings-language-choice is-two" role="radiogroup" aria-label={t("Interface language", "界面语言")}>{(["zh", "en"] as InterfaceLanguage[]).map((value) => <button key={value} type="button" role="radio" aria-checked={interfaceLanguage === value} className={interfaceLanguage === value ? "is-selected" : ""} onClick={() => onInterfaceLanguage(value)}><span>{interfaceLanguage === value && <Check size={14} />}</span><strong>{value === "zh" ? "中文" : "English"}</strong><small>{value === "zh" ? "简体中文" : "English"}</small></button>)}</div><label className="settings-choice-label">{t("Conversation language", "对话语言")}</label><div className="settings-text-size settings-language-choice" role="radiogroup" aria-label={t("Conversation language", "对话语言")}>{(["auto", "zh", "en"] as ConversationLanguage[]).map((value) => <button key={value} type="button" role="radio" aria-checked={conversationLanguage === value} className={conversationLanguage === value ? "is-selected" : ""} onClick={() => onConversationLanguage(value)}><span>{conversationLanguage === value && <Check size={14} />}</span><strong>{value === "auto" ? "Auto" : value === "zh" ? "中文" : "English"}</strong><small>{value === "auto" ? t("Match latest message", "跟随最新消息") : value === "zh" ? "简体中文" : "English"}</small></button>)}</div><p className="settings-note">{t("Auto uses the latest researcher message. Chemical formulae, SMILES, DOI values, units and proper names are preserved.", "Auto 根据研究人员的最新消息选择语言；化学式、SMILES、DOI、单位和专有名词保持原样。")}</p></section>
    <section className="settings-group" aria-labelledby="appearance-settings-title"><div className="settings-group-heading"><div><h3 id="appearance-settings-title">{t("Appearance", "外观")}</h3><p>{t("Text size applies immediately and is remembered in this browser.", "文字大小立即生效，并保存在当前浏览器中。")}</p></div></div><div className="settings-text-size" role="radiogroup" aria-label={t("Text size", "文字大小")}>{TEXT_SIZES.map((option) => <button key={option.value} type="button" role="radio" aria-checked={textSize === option.value} className={textSize === option.value ? "is-selected" : ""} onClick={() => onTextSize(option.value)}><span>{textSize === option.value && <Check size={14} />}</span><strong>{t(option.english, option.chinese)}</strong><small>{option.scale}</small></button>)}</div></section>
    <section className="settings-group" aria-labelledby="local-data-settings-title"><div className="settings-group-heading"><div><h3 id="local-data-settings-title">{t("Local Data", "存储与数据")}</h3><p>{t("Research records and original files remain in separate durable locations.", "研究记录与原始文件分别保存在独立的持久化空间中。")}</p></div></div><div className="settings-storage-list"><div><Database size={17} /><span><strong>{storageLabel(locations?.database.label, "Docker-managed PostgreSQL volume", "Docker 管理的 PostgreSQL 数据卷")}</strong><code>{locations?.database.name || t("Isolated workspace", "独立隔离空间")}</code></span></div><div><HardDrive size={17} /><span><strong>{storageLabel(locations?.literature.label, "Original literature PDFs", "原始文献 PDF")}</strong><code>{locations?.literature.path || (isAdmin ? t("Unavailable", "不可用") : t("Private isolated account storage", "当前账号私有隔离目录"))}</code></span></div><div><FileText size={17} /><span><strong>{storageLabel(locations?.logs.label, "Local service log", "服务运行日志")}</strong><code>{locations?.logs.path || (isAdmin ? t("Unavailable", "不可用") : t("Private isolated workspace log", "当前账号独立运行日志"))}</code></span></div></div><div className={`settings-maintenance ${maintenance?.status === "failed" ? "is-failed" : maintenance?.status === "ok" ? "is-complete" : ""}`}><span /><div><strong>{maintenance?.status === "ok" ? t("Storage verified", "存储已验证") : maintenance?.status === "failed" ? t("Storage check stopped", "存储检查已停止") : t("Storage not checked", "尚未检查存储")}</strong><p>{maintenanceSummary}</p></div></div>{(storageCheck.isError || openFolder.isError) && <div className="management-notice is-error">{message(storageCheck.error || openFolder.error)}</div>}<div className="settings-actions"><button className="button button-secondary" type="button" disabled={storageCheck.isPending} onClick={() => storageCheck.mutate()}><RefreshCw size={15} /> {t("Check Storage", "检查存储")}</button>{isAdmin && <><button className="button button-secondary" type="button" disabled={!locations?.literature.path} onClick={copyPath}><Copy size={15} /> {t("Copy PDF Path", "复制 PDF 路径")}</button><button className="button button-secondary" type="button" disabled={!locations?.literature.path || openFolder.isPending} onClick={() => openFolder.mutate()}><FolderOpen size={15} /> {t("Open PDF Folder", "打开 PDF 文件夹")}</button></>}</div><p className="settings-note">{t("Storage paths are read-only. Changing the data home requires a separately verified database and file migration.", "存储空间受系统隔离保护。更改数据目录必须经过单独验证的数据库与文件迁移。")}</p></section>
  </div></section></div>;
}
