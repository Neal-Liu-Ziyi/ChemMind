import {updateChatProgress,checkpointChatJob} from '../repositories/research-chat-repository.mjs';
import {DEFAULT_CHAT_BUDGET,FRESH_TOKEN_ACCOUNTING,tokenUsage} from './chat-budget-policy.mjs';
import {scanForSensitiveData} from '@auto-r/agent';
import {renderLiteratureReview} from './literature-analysis-policy.mjs';
import {decorateChatResult} from './chat-literature-report.mjs';

const plain=value=>String(value||'').replace(/\[(S\d+)\]/g,'($1)').slice(0,1800);
const safeUrl=value=>/^https:\/\//i.test(value||'')||/^\/api\/projects\//.test(value||'')?value:null;
export function retainedResearchEvidence(job) {
  const saved=job.resumeState?.finishInput||{},progress=saved.progress||job.progress||{};
  const previous=saved.result||job.result||job.resumeState?.partialResult||{};
  const state=[progress.researchState,job.progress?.researchState,previous.researchState].find(s=>s?.papers?.length)||{papers:[],coverage:[],notes:[]};
  const acquisition=progress.literatureAcquisition||previous.literatureAcquisition||[];
  const sources=new Map();
  for(const paper of state.papers||[])for(const source of paper.readSources||[])if(source.text&&source.documentId&&source.pageNumber){
    const key=source.key||`${source.documentId}:p${source.pageNumber}:${source.start||0}`;
    if(!sources.has(key))sources.set(key,{...source,title:source.title||paper.title,kind:'full-text',url:safeUrl(source.url)||`/api/projects/${encodeURIComponent(job.projectId)}/literature/${encodeURIComponent(source.documentId)}/file#page=${source.pageNumber}`});
  }
  for(const source of previous.citations||[])if(source.text&&!sources.has(source.key||source.id))sources.set(source.key||source.id,{...source,url:safeUrl(source.url)});
  const groups=new Map();for(const source of sources.values()){const key=source.documentId||source.doi||source.title;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(source);}
  const balanced=[];for(let offset=0;balanced.length<50;offset++){let added=false;for(const group of groups.values())if(group[offset]&&balanced.length<50){balanced.push(group[offset]);added=true;}if(!added)break;}
  const list=balanced.map((source,i)=>({...source,originalId:source.id,id:`S${i+1}`,text:String(source.text)}));
  const papers=new Map();
  for(const paper of [...acquisition,...(state.papers||[])]){const key=paper.doi||paper.title;if(!key)continue;papers.set(key,{...papers.get(key),...paper});}
  const calls=[...Object.values(job.resumeState?.calls||{}),...(job.resumeState?.supersededCalls||[]).map(c=>({result:{usage:c.usage}}))];
  const usedTokens=Math.max(Number(saved.budgetRequest?.rawTokens??saved.budgetRequest?.usedTokens??0),Number(previous.budgetUsage?.tokens||0),calls.reduce((sum,c)=>sum+tokenUsage(c.result?.usage).total,0));
  const uncertainTokens=Object.values(job.resumeState?.uncertainReservations||{}).reduce((sum,n)=>sum+Number(n||0),0);
  const usedCalls=Math.max(Number(saved.budgetRequest?.usedCalls||0),calls.length+Object.keys(job.resumeState?.uncertainReservations||{}).length,(previous.modelCalls||[]).length);
  const freshMode=job.budget?.accounting===FRESH_TOKEN_ACCOUNTING;
  const chargedTokens=Math.max(Number(saved.budgetRequest?.usedTokens||0),Number(previous.budgetUsage?.chargedTokens??previous.budgetUsage?.tokens??0),(freshMode?calls.reduce((sum,c)=>sum+tokenUsage(c.result?.usage).fresh,0):usedTokens)+uncertainTokens);
  return {state,acquisition,sources:list,papers:[...papers.values()],previous,progress,usedTokens,usedCalls,chargedTokens,uncertainTokens,
    usageKnown:!!saved.budgetRequest?.usedTokens||!!previous.budgetUsage||calls.length>0,
    statistics:{...(progress.mode==='imported'?{mode:'imported',inspectedPapers:progress.inspectedPapers,chunks:progress.chunks}:{}),candidates:progress.candidates??previous.statistics?.candidates??papers.size,acquired:progress.acquired??previous.statistics?.acquired??0,pages:progress.pages??previous.statistics?.pages??new Set(list.filter(s=>s.kind==='full-text').map(s=>`${s.documentId}:${s.pageNumber}`)).size}};
}

export function retainedResearchReport(job,evidence) {
  const zh=job.language!=='en',t=(en,cn)=>zh?cn:en;
  const lines=[t('## Research closed · retained evidence','## 本轮研究已结束 · 已有证据整理'),t('No further search or downloads were started by this report. The records below are retained observations, not new experimental conclusions.','已结束本轮搜索。本报告整理已保存的观察，不把候选数量当作已读论文，也不补造实验结论。'),
    evidence.statistics.mode==='imported'?t(`Project library: ${evidence.statistics.candidates} papers; selected excerpts span ${evidence.statistics.pages} pages, not complete full-paper reading.`,`项目已有 ${evidence.statistics.candidates} 篇文献；选定片段涉及 ${evidence.statistics.pages} 页，不代表逐篇通读全文。`):t(`Found ${evidence.statistics.candidates} candidates; acquired ${evidence.statistics.acquired} full texts; recorded ${evidence.statistics.pages} read pages.`,`发现 ${evidence.statistics.candidates} 个候选；获取 ${evidence.statistics.acquired} 篇全文；记录已读 ${evidence.statistics.pages} 页。`)];
  const notes=(evidence.state.notes||[]).slice(0,50);
  if(evidence.previous.answer)lines.push(t('### Previously saved analysis','### 此前已保存的分析'),String(evidence.previous.answer).replace(/\[(S\d+)\]/g,'($1)').slice(0,8000));
  if(notes.length)lines.push(t('### Saved research findings','### 已保存的研究判断'),...notes.map(note=>`- ${plain(note.reason)}`));
  if(evidence.sources.length)lines.push(t('### Retained reading excerpts','### 已保存的阅读摘录'),...evidence.sources.slice(0,12).map(source=>`**${plain(source.title)}**${source.kind==='full-text'?` · p. ${source.pageNumber}`:t(' · abstract / metadata',' · 摘要 / 元数据')} [${source.id}]\n\n> ${plain(source.text).slice(0,850).replaceAll('\n','\n> ')}`));
  else lines.push(evidence.statistics.pages>0?t('Only reading counts and the file list could be recovered; the source excerpts were not restored. This is a recovery problem, not proof that the papers were unread.','目前只恢复了阅读统计与文件目录，原文摘录未恢复。这是记录恢复问题，不代表文献没有读过。'):t('No verifiable reading excerpts were retained for this task. Downloaded files remain available; no full-text findings are inferred.','本任务未保留可核对的阅读摘录。已下载文件仍可使用，但这里不能据此编造全文结论。'));
  const gaps=(evidence.state.coverage||[]).filter(item=>item.status!=='supported');
  if(gaps.length)lines.push(t('### Unresolved questions','### 尚未解决的问题'),...gaps.map(gap=>`- ${plain(gap.dimension)}：${plain(gap.note)||gap.status}`));
  const prioritized=[...evidence.papers].sort((a,b)=>Number(!!b.documentId)-Number(!!a.documentId));
  lines.push(t('### Literature list','### 文献清单'),...prioritized.slice(0,60).map(paper=>{
    const url=paper.documentId?`/api/projects/${encodeURIComponent(job.projectId)}/literature/${encodeURIComponent(paper.documentId)}/file`:safeUrl(paper.url||paper.landingUrl)||(paper.doi?`https://doi.org/${encodeURIComponent(paper.doi)}`:null);
    const title=plain(paper.title).replace(/[\[\]]/g,'');
    return `- ${url?`[${title}](${url})`:title} — ${paper.documentId?t('file retained; see reading excerpts above','文件已保留；阅读情况见上方摘录'):t('candidate / abstract; full text not confirmed','候选或摘要；未确认取得全文')}`;
  }));
  lines.push(`[${t('View all selection and acquisition records','查看完整筛选与文献获取记录')}](/v2/sources?projectId=${encodeURIComponent(job.projectId)}&answerId=${encodeURIComponent(job.id)})`);
  return lines.join('\n\n');
}

export async function finishRetainedResearch(job,{progress,checkpoint}={},signal) {
  signal?.throwIfAborted();
  const evidence=retainedResearchEvidence(job),zh=job.language!=='en';
  const limits={...DEFAULT_CHAT_BUDGET,...job.budget};
  const savedProgress={...evidence.progress,finishRequested:true,finalizationStarted:true};
  const update=progress||(job.leaseToken?((phase,value)=>updateChatProgress(job,phase,value)):async()=>{});
  await update('writing',savedProgress);
  let result={answer:retainedResearchReport(job,evidence),citations:evidence.sources.slice(0,12),researchNotes:'',nextQueries:[]};
  if(evidence.statistics.mode==='imported'&&evidence.sources.length){
    const resolve=id=>{const matches=evidence.sources.filter(s=>s.originalId===id);return matches.length===1?matches[0]:null;};
    const records=evidence.state.facts||evidence.state.notes?.map(n=>({sourceId:n.sourceId,claim:String(n.reason||'').replace(/\[S\d+\]/g,''),quote:n.quote,stance:'context',evidenceOrigin:'unclear'}))||[];
    const facts=records.flatMap(f=>{const s=resolve(f.sourceId);return s&&f.quote&&s.text.includes(f.quote)?[{...f,sourceId:s.id,title:s.title,documentId:s.documentId,pages:f.pages||s.pages||[s.pageNumber]}]:[];});
    const documents=evidence.papers.map(p=>({...p,id:p.documentId}));
    const states=evidence.state.papers.map(p=>{const state=p.analysisState||{documentId:p.documentId,status:'review-omitted'},source=resolve(state.review?.sourceId);return {...state,review:source?{...state.review,sourceId:source.id}:null};});
    const rendered=renderLiteratureReview({output:{gaps:[zh?'本报告直接整理保存的证据；尚未完成的判断和缺口保持待核对。':'Saved evidence was compiled directly; unfinished assessments and gaps remain open.']},documents,sources:evidence.sources,facts,paperStates:states,language:job.language});
    result={...rendered,citations:evidence.sources.filter(s=>rendered.citationIds.includes(s.id)),nextQueries:[],analysisNotebook:{version:'retained-records-v2',facts,paperStates:states,paperReviews:states.flatMap(s=>s.review?[s.review]:[]),gaps:[],unreadPapers:[]}};
  }
  // This is an explicit finish action, so compile retained records immediately
  // even when there is enough allowance for another model request.
  const mode='retained-records';
  const warnings=[zh?'已按你的选择结束本轮；保留文献、阅读记录和未解决问题。':'This round ended at your request; papers, reading records and unresolved questions were retained.'];
  if(mode==='retained-records')warnings.push(zh?'未新增模型分析，已直接汇编现有阅读摘录、研究判断和文献清单。':'No new model analysis was performed; saved excerpts, research notes and the literature list were compiled directly.');
  if(!scanForSensitiveData(result).safe)throw new Error('Retained report contains sensitive content');
  const total=evidence.usedTokens;
  const chargedTokens=evidence.chargedTokens;
  if(job.resumeState?.paperScope)result.paperScope=job.resumeState.paperScope;
  const finished=decorateChatResult({...result,kind:'research',partial:true,stopReason:'researcher-finished',closingMode:mode,warnings,statistics:evidence.statistics,researchState:evidence.state,literatureAcquisition:evidence.acquisition,projectMemoryUpdates:[],budgetUsage:{tokens:total,chargedTokens,usageKnown:evidence.usageKnown,uncertainTokens:evidence.uncertainTokens,mode:limits.accounting||'all-input-output-v1',limits,exceeded:chargedTokens>limits.totalTokens},searchExecution:evidence.previous.searchExecution||null},evidence.papers.map(p=>({...p,id:p.documentId})));
  await (checkpoint||(job.leaseToken?(value=>checkpointChatJob(job,value)):async()=>{}))(finished);
  return finished;
}
