import {useEffect, useRef, useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {ResearchSchemeCard} from './ResearchSchemeCard';
import {downloadResearchSchemeReport, getResearchSchemeOutput} from './research-scheme-api';
import {useTranslation} from './localization';

export function ResearchSchemeOutputs({projectId, editable}: {
  projectId: string; editable: boolean;
}) {
  const {t} = useTranslation();
  const query = useQuery({queryKey: ['research-scheme-output', projectId], queryFn: () => getResearchSchemeOutput(projectId), refetchInterval: 5000});
  const [opened, setOpened] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!opened) return;
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, [opened]);
  const scheme = query.data?.scheme;
  const download = async (format: 'html' | 'markdown' | 'xlsx') => {
    if (!scheme) return;
    setDownloading(true); setError('');
    try { await downloadResearchSchemeReport(projectId, scheme.id, scheme.version, format); }
    catch (cause) { setError((cause as Error).message); }
    finally { setDownloading(false); }
  };
  const downloadSummary = async (format: 'html' | 'markdown') => {
    setDownloading(true); setError('');
    try { const {downloadProjectResearchReport}=await import('./research-report-download'); await downloadProjectResearchReport(projectId, t('en', 'zh') as 'en' | 'zh', format); }
    catch (cause) { setError((cause as Error).message); }
    finally { setDownloading(false); }
  };
  const status = scheme && (!scheme.scopeCurrent ? t('Historical scope', '历史范围') : ({
    queued: t('Queued', '等待生成'), running: t('Preparing', '生成中'), paused: t('Paused', '已暂停'),
    'awaiting-budget': t('Waiting to continue', '等待继续'), completed: t('Draft ready', '草稿已完成'),
    failed: t('Interrupted', '执行中断'), superseded: t('Historical version', '历史版本'),
  } as Record<string, string>)[scheme.status] || scheme.status);
  return <section className="scheme-output" aria-label={t('Download research summary', '研究汇总下载')}>
    <h3>{t('Download research summary', '研究汇总下载')}</h3>
    <p>{t('Download the saved project background, analyses, sources and structure diagrams. Intermediate questions are omitted.', '将本项目已有背景、研究分析、引用与结构图整理成文件，不包含中间提问。')}</p>
    <div className="brief-panel-actions">
      <button className="button button-primary" disabled={downloading} onClick={() => void downloadSummary('html')}>{downloading ? t('Preparing download…', '正在整理下载…') : t('Download illustrated summary', '下载研究汇总（图文）')}</button>
      <button className="button button-secondary" disabled={downloading} onClick={() => void downloadSummary('markdown')}>{t('Download Markdown', '下载 Markdown')}</button>
    </div>
    <p>{t('Download directly, without starting new research or asking further questions. Open the HTML file in a browser, or print to PDF.', '点击即整理下载，不启动新研究、不再追问。图文文件为 HTML，可用浏览器打开或打印为 PDF。')}</p>
    {error && <p role="alert">{error}</p>}
    <h4>{t('Saved research scheme', '已保存研究方案')}</h4>
    {query.isPending ? <p role="status">{t('Loading scheme…', '正在读取方案…')}</p> : query.isError ? <>
      <p role="alert">{t('Could not load the saved scheme. Please retry.', '暂时无法读取已保存方案，请重试。')}</p>
      <button className="button button-secondary" onClick={() => void query.refetch()}>{t('Retry', '重试')}</button>
    </> : scheme ? <>
      <strong>{t(`Latest scheme · v${scheme.version}`, `最新方案 · v${scheme.version}`)}</strong>
      <p role="status">{status}</p>
      {scheme.summary && <p className="scheme-output-summary">{scheme.summary}</p>}
      <div className="brief-panel-actions">
        <button className="button button-primary" onClick={() => setOpened(scheme.id)}>{t('View scheme', '查看研究方案')}</button>
        <button className="button button-secondary" disabled={downloading} onClick={() => void download('xlsx')}>{t('Download experiment plan (Excel)', '下载实验方案 Excel')}</button>
        <button className="button button-secondary" disabled={downloading} onClick={() => void download('html')}>{t('Export illustrated brief', '导出图文简报')}</button>
        <button className="button button-secondary" disabled={downloading} onClick={() => void download('markdown')}>{t('Export Markdown', '导出 Markdown')}</button>
      </div>
      <p>{scheme.status === 'completed' ? t('The illustrated brief is an HTML file. Open it in a browser or print to PDF.', '图文简报为 HTML 文件，可用浏览器打开或打印为 PDF。') : t('Export includes the results saved so far.', '导出包含目前已保存的阶段成果。')}</p>
    </> : <>
      <p>{t('No separate scheme has been saved. You can still download the existing research summary above.', '尚无独立研究方案，仍可通过上方按钮下载已有研究内容。')}</p>
    </>}
    {opened && <dialog ref={dialog} className="scheme-output-dialog" aria-label={t('Research scheme details', '研究方案详情')} onClose={() => {setOpened(null); void query.refetch();}}>
      <div className="scheme-output-dialog-toolbar"><button className="button button-secondary" onClick={() => dialog.current?.close()}>{t('Close scheme', '关闭方案')}</button></div>
      <ResearchSchemeCard key={opened} projectId={projectId} schemeId={opened} editable={editable}/>
    </dialog>}
  </section>;
}
