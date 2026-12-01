import {useState} from 'react';
import {BookOpen,Search,FileCheck2,FolderDown,ClipboardPen,ArrowLeft,ArrowUpRight,FlaskConical} from 'lucide-react';
import {useTranslation} from './localization';
import {LiteratureAcquisitionDesk} from './LiteratureAcquisitionDesk';
import {DocumentStructurePanel} from './DocumentStructurePanel';
import './research-functions.css';

export interface ResearchFunctionsProps {
  projectId:string;editable:boolean;busy:boolean;loading:boolean;failed:boolean;readableCount:number;documentCount:number;hasResults:boolean;
  onAnalyze:()=>void;onSearch:()=>void;onSummarize:()=>void;onBrief:()=>void;
}
export function ResearchFunctionsPanel(props:ResearchFunctionsProps) {
  const {t}=useTranslation();const [downloads,setDownloads]=useState(false);
  const blocked=!props.editable?t('This project is read-only.','当前项目只读。'):props.loading?t('Loading project state…','正在读取项目状态…'):props.failed?t('Project state is unavailable. Refresh and retry.','暂时无法读取项目状态，请刷新重试。'):props.busy?t('A task is running. Wait for it to finish or pause.','任务正在处理，请等待完成或暂停。'):'';
  const items=[
    {id:'analyze',title:t('Analyze imported papers','分析已导入文献'),description:t('Read existing project papers and extract evidence. No new online search.','阅读项目已有论文，提取证据，不新增联网搜索。'),icon:BookOpen,action:props.onAnalyze,reason:blocked||(!props.readableCount?t('No readable full text yet. Import a PDF or complete OCR first.','尚无可读全文，请先导入 PDF 或完成 OCR。'):'')},
    {id:'search',title:t('Find more literature','补充搜索文献'),description:t('Search online for evidence missing from the project.','根据项目已有证据的缺口，继续联网查找。'),icon:Search,action:props.onSearch,reason:blocked},
    {id:'summary',title:t('Compile current results','整理当前结果'),description:t('Summarize retained findings, citations and unresolved questions.','汇总已有研究判断、引用和未解决问题。'),icon:FileCheck2,action:props.onSummarize,reason:blocked||(!props.hasResults?t('No research results to compile yet.','暂时没有可整理的研究结果。'):'')},
    {id:'downloads',title:t('Downloads and imports','下载与导入'),description:t('Manage acquisition, the download folder and PDF uploads.','管理全文获取、下载文件夹和 PDF 上传。'),icon:FolderDown,action:()=>setDownloads(true),reason:''},
    {id:'brief',title:t('Complete the project brief','完善项目简报'),description:t('Review the objective, constraints and evaluation criteria.','查看和补充研究目标、限制与评价标准。'),icon:ClipboardPen,action:props.onBrief,reason:''},
  ];
  if(downloads)return <div className="research-functions-panel"><button className="research-functions-back" onClick={()=>setDownloads(false)}><ArrowLeft size={17}/>{t('Back to functions','返回功能')}</button><LiteratureAcquisitionDesk projectId={props.projectId} editable={props.editable}/><DocumentStructurePanel projectId={props.projectId} editable={props.editable}/></div>;
  return <div className="research-functions-panel">
    <p className="research-functions-intro">{t('Choose the next step for this project.','选择这个项目的下一步操作。')}</p>
    <p className="research-functions-count">{t(`${props.documentCount} project papers · ${props.readableCount} readable full texts`,`${props.documentCount} 篇项目文献 · ${props.readableCount} 篇可读全文`)}</p>
    <div className="research-functions-list">{items.map(item=><div key={item.id}>
      <button className="research-function-card" disabled={!!item.reason} onClick={item.action} aria-describedby={item.reason?`function-${item.id}-reason`:undefined}>
        <item.icon size={23}/><span><strong>{item.title}</strong><small>{item.description}</small></span><ArrowUpRight size={17}/>
      </button>
      {item.reason&&<p className="research-function-reason" id={`function-${item.id}-reason`}>{item.reason}</p>}
    </div>)}<a className="research-function-card" style={{textDecoration:'none'}} href={`/v2/mcp?projectId=${encodeURIComponent(props.projectId)}&view=experiments`}><FlaskConical size={23}/><span><strong>{t('Experimental results','实验结果')}</strong><small>{t('Review recorded yields, compare conditions and plan the next round.','查看真实产率、比较反应条件，并将结果用于下一轮研究。')}</small></span><ArrowUpRight size={17}/></a><a className="research-function-card" style={{textDecoration:'none'}} href={`/v2/mcp?projectId=${encodeURIComponent(props.projectId)}&view=optimization`}><FlaskConical size={23}/><span><strong>{t('Bayesian optimization','贝叶斯优化')}</strong><small>{t('Select untested conditions or replay historical experimental data.','选择未测条件，或使用历史实验数据评估选点策略。')}</small></span><ArrowUpRight size={17}/></a></div>
  </div>;
}
