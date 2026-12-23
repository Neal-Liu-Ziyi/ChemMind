import {useTranslation} from './localization';

type Fields=Record<string,{value?:string}>;
type Feedback={id:string;stage:string;text?:string;adoptCondition?:string;provisional?:boolean;cohortChoice?:{datasetId:string;groupId:string};referenceIds?:string[];createdAt:string};
type Reference={id:string;name:string;smiles?:string};
type Result={summary?:string;questions?:string[];waitForResults?:boolean;needsFullText?:boolean;referenceCoverage?:{reviewed:number;required:number};candidates?:unknown[];adoptedCondition?:{basis:string;description?:string};sources?:{title:string;url?:string}[]};
type Detail={stage?:string;status?:string;result?:Result;gate?:{questions?:string[]};feedback?:Feedback;references?:Reference[];referenceIds?:string[];parentProjectId?:string;parentAutomationId?:string;brief?:{fields?:Fields};settings?:{requiredCandidates?:Reference[]}};
type Event={id:string;event:string;created_at:string;detail?:Detail};
export type TimelineRun={id:string;status:string;created_at?:string;brief:{fields?:Fields};history?:Event[];feedback?:Feedback[]};

export function ResearchWorkflowTimeline({run,onResults}:{run:TimelineRun;onResults:()=>void}){
  const {t,interfaceLanguage}=useTranslation();
  const stage=(s?:string)=>({'reaction-types':t('Reaction recommendation','反应类型推荐'),conditions:t('Condition optimization','条件优化'),substrates:t('Substrate expansion','底物扩展')}[s||'']||'');
  const field=(s:string)=>({question:t('Research question','研究问题'),objective:t('Research goal','研究目标'),objects:t('Research objects','研究对象'),background:t('Prior work and results','已有工作与结果'),conditions:t('Existing conditions','已有条件'),constraints:t('Constraints','约束'),successCriteria:t('Success criteria','成功标准'),hypotheses:t('Initial hypotheses','初始假设'),researchMode:t('Research mode','研究模式')}[s]||s);
  const brief=(fields?:Fields)=><details><summary>{t('Submitted research brief','提交的研究简报')}</summary>{Object.entries(fields||{}).filter(([,v])=>v.value).map(([key,v])=><p key={key}><strong>{field(key)}</strong><br/>{v.value}</p>)}</details>;
  const references=(rows?:Reference[])=>rows?.length?<details><summary>{t('Supplied reference candidates','提供的参考底物')} · {rows.length}</summary><ul>{rows.map(r=><li key={r.id}>{r.id} · {r.name}{r.smiles&&<code>{r.smiles}</code>}</li>)}</ul></details>:null;
  const events=run.history||[];
  const feedback=new Map<string,Feedback>();
  for(const e of events)if(e.detail?.feedback)feedback.set(e.detail.feedback.id,e.detail.feedback);
  for(const f of run.feedback||[])feedback.set(f.id,f);
  const rows=[...events.filter(e=>!e.detail?.feedback).map(e=>({key:`event-${e.id}`,date:e.created_at,event:e,feedback:undefined as Feedback|undefined})),...[...feedback.values()].map(f=>({key:`feedback-${f.id}`,date:f.createdAt,event:undefined as Event|undefined,feedback:f}))].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  const labels:Record<string,string>={started:t('Research brief submitted','研究简报已提交'),'started-from-direction':t('Related project created from a research recommendation','已根据研究建议创建关联项目'),'stage-saved':t('Stage result saved','阶段结果已保存'),stopped:t('Workflow paused for attention','流程暂停，等待处理'),pause:t('Workflow paused','已暂停流程'),resume:t('Workflow resumed','已继续流程'),cancel:t('Workflow ended','已结束流程'),budget:t('Additional model calls authorized','已增加模型调用额度'),references:t('Reference panel applied','已采用参考底物清单'),'reference-candidates-supplied':t('Reference candidates supplied','已提供参考底物'),'stage-revised':t('Previous stage result retained before revision','修订前的阶段结果已保留'),'reference-review-revised':t('Previous reference assessments retained','复评前的底物评估已保留'),'reference-review':t('Targeted reference reassessment requested','已请求底物定向复评'),'interrupted-call-retry':t('Interrupted model call retried','已重试中断的模型调用'),'interrupted-call':t('Model call interrupted','模型调用中断'),'inputs-refreshed':t('Research inputs refreshed','已刷新研究依据'),'material-arrived':t('New research material received','已收到新的研究资料'),superseded:t('Earlier workflow state retained','此前流程状态已保留'),restart:t('Workflow restarted with updated brief','已按更新后的简报重启流程')};
  const initialBrief=events.find(e=>e.event==='superseded'&&e.detail?.brief)?.detail?.brief||run.brief;
  return <section className="workflow-timeline" aria-label={t('Research history','研究历史')}>
    <p className="automation-note">{t('Recorded inputs, automatic stage results and researcher decisions in time order. These are workflow records, not reconstructed chat messages.','按时间展示已保存的输入、自动阶段结果及研究人员决策；这些是流程记录，不是补写的聊天消息。')}</p>
    {!rows.length&&<><p>{t('No detailed event history is available for this workflow.','此流程尚无可显示的详细事件记录。')}</p>{brief(run.brief.fields)}</>}
    <ol>{rows.map(({key,date,event:e,feedback:f})=>{
      const d=e?.detail||{},result=d.result;
      const submitted=!!f||['started','pause','resume','cancel','budget','references','reference-candidates-supplied','reference-review','restart'].includes(e?.event||'');
      return <li key={key} className={submitted?'workflow-input':'workflow-output'}>
        <header><span>{f?t('Submitted feedback / confirmation','提交的反馈 / 确认'):submitted?t('Submitted input','提交的输入'):t('ChemMind workflow','ChemMind 研究流程')}</span><time dateTime={date}>{new Date(date).toLocaleString(interfaceLanguage==='en'?'en-GB':'zh-CN')}</time></header>
        <h4>{f?stage(f.stage):`${labels[e?.event||'']||e?.event}${d.stage?' · '+stage(d.stage):''}`}</h4>
        {f?<>{f.text&&<p>{f.text}</p>}{f.adoptCondition&&<p><strong>{t('Confirmed condition','确认采用的条件')}</strong><br/>{f.adoptCondition}</p>}{f.provisional&&<p>{t('Provisional expansion authorized; conditions are not optimized.','已确认按暂定条件继续；条件尚未优化。')}</p>}{f.referenceIds?.length&&<p>{f.referenceIds.join(', ')}</p>}{f.cohortChoice&&<p>{f.cohortChoice.datasetId} · {f.cohortChoice.groupId}</p>}</>:<>
          {['started','started-from-direction'].includes(e?.event||'')&&<><p>{initialBrief.fields?.objective?.value||initialBrief.fields?.question?.value}</p>{brief(initialBrief.fields)}{references(d.settings?.requiredCandidates)}</>}
          {d.parentProjectId&&<p><a href={`/v2/workspace?${new URLSearchParams({projectId:d.parentProjectId,...(d.parentAutomationId?{workflowId:d.parentAutomationId}:{})})}`}>{t('View the originating research workflow','查看来源研究流程')}</a></p>}
          {e?.event==='restart'&&brief(events.slice(events.indexOf(e)+1).find(v=>v.event==='superseded')?.detail?.brief?.fields||run.brief.fields)}
          {e?.event==='stage-saved'&&<>{result?.summary&&<p>{result.summary}</p>}{result?.adoptedCondition&&<p><strong>{t('Adopted condition','采用条件')}</strong><br/>{result.adoptedCondition.description||result.adoptedCondition.basis}</p>}{result?.referenceCoverage&&<p>{t('Required references reviewed','必含底物已评估')}: {result.referenceCoverage.reviewed}/{result.referenceCoverage.required}</p>}{result?.candidates?.length? <p>{t('Candidate records retained','已保留候选记录')}: {result.candidates.length}</p>:null}{d.status==='awaiting-results'&&<p className="workflow-decision">{t('Paused pending experimental results or confirmation of a condition.','已暂停，等待实验结果或确认采用条件。')}</p>}{d.status==='awaiting-input'&&<p className="workflow-decision">{t('Paused pending clarification.','已暂停，等待补充说明。')}</p>}{result?.questions?.map((q,i)=><p key={i}>{q}</p>)}{d.status==='completed'&&<p>{t('This workflow revision completed; recommendations still require experimental validation.','此版本流程已完成；研究建议仍需实验验证。')}</p>}</>}
          {d.gate?.questions?.map((q,i)=><p key={i}>{q}</p>)}
          {references(d.references)}
          {d.referenceIds?.length&&<p>{d.referenceIds.join(', ')}</p>}
        </>}
      </li>;
    })}</ol>
    <button type="button" onClick={onResults}>{t('View current results and all candidates','查看当前结果和完整候选清单')}</button>
  </section>;
}
