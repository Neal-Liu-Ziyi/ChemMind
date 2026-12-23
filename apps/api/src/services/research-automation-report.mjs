import {AUTOMATION_STAGES,countAutomationCandidates} from './research-automation-policy.mjs';
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl=v=>{try{const u=new URL(v);return ['http:','https:'].includes(u.protocol)?u.href:'';}catch{return '';}};
const cell=v=>'"'+String(v??'').replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')+'"';
export function automationCandidateArchive(run){
  const records=[];
  for(const e of run.history||[]){const result=e.detail?.result||e.detail?.previous||e.detail?.checkpoint?.partialResult;if(result?.candidates)for(const c of result.candidates)records.push({...c,recordVersion:e.id,current:false});
    for(const c of e.detail?.steps?.substrates?.candidates||[])records.push({...c,recordVersion:e.id,current:false});}
  for(const c of run.steps.substrates?.candidates||[])records.push({...c,recordVersion:run.revision,current:true});
  const latest=new Map();for(const c of records)latest.set(c.id||JSON.stringify(c),c);return [...latest.values()];
}
export function exportAutomation(run,format='html'){
  const en=run.settings.language==='en',t=(a,b)=>en?a:b;
  const candidates=automationCandidateArchive(run),labels=[t('Reaction direction','反应类型推荐'),t('Conditions','条件优化'),t('Substrate expansion','底物扩展')];
  if(format==='json')return {type:'application/json; charset=utf-8',extension:'json',body:JSON.stringify({...run,candidateArchive:candidates},null,2)};
  if(format==='csv'){
    const columns=['id','origin','reference','current','recordVersion','name','canonicalSmiles','rawSmiles','disposition','duplicateOf','rationale','scopeReason','exclusionReasons','uncertainty','verification','evidence','transfer','matches'];
    return {type:'text/csv; charset=utf-8',extension:'csv',body:'\ufeff'+[columns.map(cell).join(','),...candidates.map(c=>columns.map(k=>cell(typeof c[k]==='object'?JSON.stringify(c[k]):c[k])).join(','))].join('\r\n')};
  }
  const note=t('This report records computational recommendations and researcher decisions. Workflow completion does not establish experimental success. Structure overlap with imported experiments does not establish prospective recommendation.','本报告记录计算推荐及研究人员决策。流程完成不代表实验成功；与导入实验的结构重合不代表平台事先推荐命中。');
  const count=countAutomationCandidates(run.steps.substrates?.candidates);
  const blocks=AUTOMATION_STAGES.map((stage,i)=>{const s=run.steps[stage];return {title:labels[i],summary:s?.summary||t('Not yet completed.','尚未完成。'),data:s};});
  const sourceText=e=>{const v=e.source||e;return `${v.title||v.sourceId||''}${safeUrl(v.url)?` (${safeUrl(v.url)})`:''}${e.quote?`: ${e.quote}`:''}`;};
  const candidateLines=c=>[
    `${c.name} | ${c.disposition}${c.current?'':' | earlier version'}`,
    `SMILES: ${c.canonicalSmiles||c.rawSmiles||''}`,
    ...(c.reference?[`${t('Required reference','必含参考底物')}: ${c.reference.id}. ${c.reference.source}`,`${t('Review completed','已评估')}: ${c.reference.reviewed? t('Yes','是'):t('No','否')}`]:[]),
    c.rationale,c.scopeReason,
    ...(c.reactionSites||[]).map(v=>`${t('Reaction site','反应位点')}: ${v}`),
    ...(c.evidence||[]).map(e=>`${t('Evidence','依据')}: ${sourceText(e)}`),
    ...(c.transfer||[]).map(v=>`${t('Knowledge-transfer basis','知识迁移依据')}: ${v.applicability}. ${t('Differences and limits','差异及局限')}: ${v.differences} [${v.experienceId}]`),
    ...(c.uncertainty||[]).map(v=>`${t('Uncertainty','不确定性')}: ${v}`),
    ...(c.exclusionReasons||[]).map(v=>`${t('Scope conflict','范围冲突')}: ${v}`)
  ].filter(Boolean);
  if(format==='markdown')return {type:'text/markdown; charset=utf-8',extension:'md',body:[
    `# ChemMind · ${t('Research workflow report','连续研究报告')}`,note,
    `${t('Status','状态')}: ${run.status} | ${t('Eligible structures','有效候选结构')}: ${count}`,
    `## ${t('Submitted brief','提交的简报')}`,...Object.entries(run.brief.fields).map(([key,v])=>`**${key}**: ${v.value}`),
    ...blocks.flatMap(b=>[`## ${b.title}`,b.summary,
      ...(b.data?.referenceCoverage?[`${t('Required references reviewed','必含底物已评估')}: ${b.data.referenceCoverage.reviewed}/${b.data.referenceCoverage.required}`]:[]),
      ...(b.data?.directions||[]).map(d=>`**${d.name}**: ${d.rationale}`),
      ...(b.data?.conditions||[]).map(c=>`**${c.id}**: ${c.description}\n\n${c.rationale}`),
      ...(b.data?.adoptedCondition?[`${t('Adopted condition','采用条件')} (${b.data.adoptedCondition.basis}): ${b.data.adoptedCondition.description||JSON.stringify(b.data.adoptedCondition.record)}`]:[]),
      ...(b.data?.limitations||[]).map(v=>`- ${v}`),
      ...(b.data?.sources||[]).map(v=>`- ${sourceText(v)} [${v.kind}]`)]),
    `## ${t('Complete candidate list','完整候选清单')}`,...candidates.flatMap(c=>[`### ${c.name}`,...candidateLines(c)]),
    `## ${t('Researcher decisions','研究人员决策')}`,...(run.feedback||[]).map(f=>`**${f.stage}**: ${f.text||''}\n\n${f.adoptCondition||''}${f.provisional?' (provisional; not optimized)':''}`),
    ...(run.gate?.questions||[])
  ].join('\n\n').replaceAll('\\n','\n')};
  if(format!=='html')throw Object.assign(new Error('Unsupported export format.'),{statusCode:400});
  const list=rows=>rows?.length?`<ul>${rows.map(v=>`<li>${escape(v)}</li>`).join('')}</ul>`:'';
  const evidence=entries=>(entries||[]).map(e=>{const v=e.source||e,url=safeUrl(v.url);return `<li>${url?`<a href="${escape(url)}">${escape(v.title||v.sourceId)}</a>`:escape(v.title||v.sourceId)}${e.quote?`<blockquote>${escape(e.quote)}</blockquote>`:''}</li>`;}).join('');
  const candidateHtml=c=>`<article><h3>${escape(c.name)} <small>${escape(c.disposition)}${c.current?'':t(' · earlier version',' · 历史版本')}</small></h3><div class="candidate-body">${c.svg?`<img alt="${escape(c.name)}" src="data:image/svg+xml;base64,${Buffer.from(typeof c.svg==='string'?c.svg:c.svg.svg||'').toString('base64')}">`:''}<p><code>${escape(c.canonicalSmiles||c.rawSmiles)}</code></p>
    ${c.reference?`<p class="reference"><b>${t('Required researcher-supplied reference','研究人员提供的必含参考底物')}: ${escape(c.reference.id)}</b><br>${escape(c.reference.source)}<br>${c.reference.reviewed?t('Assessment completed','已评估'):t('Assessment pending','待评估')}</p>`:''}
    <p>${escape(c.rationale)}</p><p>${escape(c.scopeReason)}</p>${list(c.reactionSites)}
    <p class="note">${t('Molecular structure','分子结构')}: ${escape(c.verification?.structure||'unresolved')} · ${t('Name–structure agreement','名称与结构对应')}: ${escape(c.verification?.nameStructure||'unverified')} · ${t('Computational assessment; no new experiment in this workflow.','计算评估；本轮未进行新的实验。')}</p>
    ${c.evidence?.length?`<h4>${t('Source evidence','文献依据')}</h4><ul>${evidence(c.evidence)}</ul>`:`<p>${t('No matching source quotation; the rationale is a hypothesis or interpretation of the supplied reference.','未绑定来源原句；理由属于假设或对所提供参考资料的解释。')}</p>`}
    ${c.transfer?.length?`<h4>${t('Knowledge-transfer basis and limits','知识迁移依据及局限')}</h4>${c.transfer.map(v=>`<p>${escape(v.applicability)}<br>${escape(v.differences)}<br><small>${escape(v.experienceId)} · ${escape(v.evidenceType||'research-hypothesis')}</small></p>`).join('')}`:''}
    ${c.exclusionReasons?.length?`<h4>${t('Scope conflicts','范围冲突')}</h4>${list(c.exclusionReasons)}`:''}
    ${c.uncertainty?.length?`<h4>${t('Uncertainties','不确定性')}</h4>${list(c.uncertainty)}`:''}
    ${c.matches?.length?`<p>${t('Exact structure matches in imported records','导入记录中的相同结构')}: ${c.matches.length}. ${t('Overlap is not prospective validation.','结构重合不等于前瞻验证。')}</p>`:''}</div></article>`;
  return {type:'text/html; charset=utf-8',extension:'html',body:`<!doctype html><html lang="${en?'en':'zh'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>ChemMind research report</title><style>body{font:14px/1.5 Arial,sans-serif;max-width:1000px;margin:36px auto;padding:0 24px;color:#152d38}h1,h2{color:#12645f}h2,h3,h4{break-after:avoid}h4{margin:10px 0 3px}section,article{border-top:1px solid #cddcd9;padding:14px 0}p{margin:8px 0}ul{padding-left:20px}li{margin:4px 0}code{overflow-wrap:anywhere;font-size:12px}img{max-width:220px;max-height:145px;float:right;margin:0 0 12px 18px}.candidate-body:after{content:'';display:block;clear:both}blockquote{margin:6px 0;color:#52636b}.note,small{color:#52636b}.reference{background:#edf5f2;padding:10px}a{color:#12645f;overflow-wrap:anywhere}@media print{body{margin:0;font-size:10pt}article{break-inside:auto}a{color:inherit}img{break-inside:avoid}p,li{orphans:3;widows:3}}</style>
    <h1>ChemMind · ${t('Research workflow report','连续研究报告')}</h1><p>${escape(note)}</p><p>${t('Status','状态')}: ${escape(run.status)} · ${t('Distinct eligible substrates','有效且不同的底物')}: ${count}</p><p class="note">${escape(run.id)} · ${escape(run.project_id||'')}</p>
    <section><h2>${t('Submitted brief','提交的简报')}</h2>${Object.entries(run.brief.fields).filter(([,v])=>v.value).map(([k,v])=>`<p><b>${escape(k)}</b>: ${escape(v.value)}</p>`).join('')}</section>
    ${blocks.map(b=>`<section><h2>${b.title}</h2><p>${escape(b.summary)}</p>${b.data?.referenceCoverage?`<p><b>${t('Required references reviewed','必含底物已评估')}: ${b.data.referenceCoverage.reviewed}/${b.data.referenceCoverage.required}</b></p>`:''}${b.data?`
      ${(b.data.directions||[]).map(d=>`<h3>${escape(d.name)}</h3><p>${escape(d.rationale)}</p><ul>${evidence(d.evidence)}</ul>`).join('')}
      ${(b.data.conditions||[]).map(c=>`<h3>${escape(c.id)}</h3><p>${escape(c.description)}</p><p>${escape(c.rationale)}</p><ul>${evidence(c.evidence)}</ul>`).join('')}
      ${b.data.adoptedCondition?`<h3>${t('Adopted condition and basis','采用条件及依据')}</h3><p>${escape(b.data.adoptedCondition.basis)}: ${escape(b.data.adoptedCondition.description||JSON.stringify(b.data.adoptedCondition.record))}</p>`:''}
      ${b.data.optimization?.recommendations?`<h3>${t('Computed optimization recommendations','已计算的优化建议')}</h3>${list(b.data.optimization.recommendations.map(r=>`${r.id}: ${JSON.stringify(r.values)}`))}`:''}
      ${list(b.data.limitations)}<h3>${t('Sources','文献来源')}</h3><ul>${evidence(b.data.sources)}</ul>`:''}</section>`).join('')}
    <section><h2>${t('Complete candidate list, including earlier versions','完整候选清单（含历史版本）')}</h2>${candidates.map(candidateHtml).join('')}</section>
    <section><h2>${t('Researcher decisions and pending questions','研究人员决策与待确认事项')}</h2>${(run.feedback||[]).map(f=>`<h3>${escape(f.stage)}</h3><p>${escape(f.text)}</p><p>${escape(f.adoptCondition)}</p>${f.provisional?`<p>${t('Explicit provisional continuation; not optimized.','明确按暂定条件继续，尚未优化。')}</p>`:''}`).join('')}${list(run.gate?.questions)}</section></html>`};
}
