import {CONDITION_FIELDS} from './research-scheme-policy.mjs';
import {feedbackFact} from './scheme-feedback-policy.mjs';
import {schemePresentation} from './scheme-generation-context.mjs';
import {savedResearchBranches} from './recommendation-record-context.mjs';

const label={reported:'文献报道',researcher:'用户指定','transfer-proposal':'迁移建议',unknown:'未知',continue:'继续探索','seek-evidence':'补充证据',pause:'暂缓',reassess:'重新评估',supporting:'支持解释',opposing:'反对解释',context:'背景/类比'};
const flat=value=>String(value||'').replace(/\r?\n/g,' ').replace(/\|/g,'\\|');
const escape=value=>String(value||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl=url=>/^(https?:\/\/|\/api\/)/.test(url||'')?url:'';
const sourceLine=e=>`${e.source.available===false?'历史来源已失效；':''}${e.source.title||'来源'}${e.source.pageNumber?`，p.${e.source.pageNumber}`:''}（${e.source.kind==='full-text'?'原文片段':e.source.kind==='abstract'?'仅摘要':'元数据'}；${label[e.relation]||e.relation}，适用性待审阅）：“${e.quote}” ${safeUrl(e.source.url)}`;
export function schemeReport(run){
 const r=schemePresentation(run.result||{},run.request),contract=r.contract||{},candidates=r.allCandidates||r.candidates||[];
 const name=id=>candidates.find(c=>c.id===id)?.name||id;
 const lines=[`# ${contract.goal||'研究方案与阶段简报'}`,
  `方案版本：${run.version}；底物范围版本：${run.explorationVersion||r.explorationVersion||'待读取'}；方案状态：${run.status}；阶段：${run.stage}`,
  '本简报由已保存记录整理。产物、机理和实验方案均为待审阅建议，不代表已完成实验或已验证结论。',
  ...(!run.scopeCurrent&&run.scopeCurrent!==undefined?['底物范围已有新版，本简报保留历史范围，不能作为当前方案直接使用。']:[]),
  ...(run.sourceWarnings||[]),'',
  '## 研究目标与范围',`固定组分：${(contract.fixedComponents||[]).join('；')||'尚未读取'}`,
  `探索组分：${contract.variableComponent||'尚未读取'}`,`目标转化：${contract.transformation||'待明确'}`,
  `约束：${(contract.constraints||[]).join('；')||'无额外约束'}`,
  `资料范围：${contract.sourceScope==='online'?'项目资料及获准在线检索':'限定项目资料'}；排除元素：${(contract.excludedElements||[]).join('、')||'无'}`,'',
  '## 阶段结论',r.summary||'任务尚未完成，以下只展示已保存成果。','',
  '## 关键文献与证据'];
 const evidence=[...(r.hypotheses||[]),...(r.lessons||[]),...(r.products||[]),...(r.controls||[]),...candidates].flatMap(x=>x.evidence||[]);
 for(const s of r.screenings||[])for(const p of Object.values(s.parameters))if(p.evidence)evidence.push(p.evidence);
 const unique=[...new Map(evidence.map(e=>[`${e.source.key||e.source.documentId||e.source.title}:${e.quote}`,e])).values()];
 if(!unique.length)lines.push('尚无可核对原文；以下推断不能视为文献证实。');
 unique.forEach((e,i)=>lines.push(`${i+1}. ${sourceLine(e)}`));
 lines.push('','## 假设、经验与下一步决策');
 for(const [i,h] of (r.hypotheses||[]).entries())lines.push(`### H${i+1} ${h.statement}`,
  `假设编号：${h.id}，修订 ${h.revision}；${h.state==='paused'?'已暂缓':'待检验'}；决策：${label[h.decision]||h.decision}`,
  `适用条件：${h.conditions.join('；')||'待核对'}`,`对应分子：${h.candidateIds.map(name).join('；')}`,
  `预测：${h.prediction}`,`竞争解释：${h.alternative||'尚未明确'}`,`区分性观察：${h.discriminatingObservation}`,
  `决策理由：${h.reason}`,`适用边界：${h.boundary||'尚待明确，不作整类推广'}`,`修改依据：${h.changeReason}`,
  ...h.evidence.map(e=>`- ${sourceLine(e)}`),'');
 for(const l of r.lessons||[])lines.push(`- 来源事实：${l.fact||'未形成可引用的事实记录'}`,`  解释：${l.interpretation}`,`  边界：${l.boundary}`,`  后续行动：${l.nextAction}`);
 lines.push('','## 代表性底物与模型反应');
 for(const m of r.modelReactions||[])lines.push(`- ${name(m.candidateId)}：${m.selectionReason}`);
 if(!r.modelReactions?.length)lines.push('尚未选定模型反应。');
 lines.push('','## 可能产物与竞争路径');
 for(const p of r.products||[])lines.push(`### ${name(p.candidateId)} · ${p.title}`,`产物 SMILES：${p.product.canonicalSmiles||p.product.smiles||'未知'}`,
  `结构状态：${p.structureStatus}；固定组分身份仍需核对；反应未经验证。`,`潜在反应位点：${p.reactionSites.join('；')}`,
  `依据：${p.rationale}`,`竞争路径：${p.competingPathway}`,`不确定性：${p.uncertainties.join('；')}`,
  ...p.warnings.map(w=>`- 检查：${w}`),...p.evidence.map(e=>`- ${sourceLine(e)}`));
 if(!r.products?.length)lines.push('尚无产物方案；不补造结构。');
 const branches=savedResearchBranches(r);
 if(branches.length){
  lines.push('','## 关联的历史机理与对照设想','以下为保留的研究假设，不作为独立底物评分，也不是已验证结论。');
  for(const b of branches)lines.push(`### ${b.title||b.recordId}`,`类型：${b.kind==='control'?'对照设想':'机理分支'}`,`反应背景：${b.contextLink?.label||'待关联具体反应'}`,`预测产物：${b.proposedProduct?.name||'待明确'}`,`推理：${b.rationale||'见历史记录'}`,`不确定性：${(b.uncertainties||[]).join('；')||'需实验验证'}`,`来源：${(b.origins||[]).map(o=>`${o.jobId}/${o.candidateId||''}`).join('；')}`);
 }
 for(const s of r.branchPlanArchive?.screenings||[])lines.push(`### 历史分支条件归档：${s.label||s.candidateId}`,'保留旧方案记录，不计入底物初筛或独立评分。',...Object.entries(s.parameters||{}).map(([key,p])=>`- ${CONDITION_FIELDS.find(([field])=>field===key)?.[1]||key}：${p.value||'待明确'} ${p.unit||''}（${label[p.basis]||'未知'}）`));
 lines.push('','## 初筛条件',`已保存 ${r.screenings?.length||0} 组；${r.conditionCoverage?.specified||0} 组参数已列明。缺项保持未知，所有方案均需科研人员审阅。`);
 for(const m of r.conditionMatrices||[])lines.push(`### 条件矩阵：${name(m.candidateId)}`,m.rationale,`${m.axes.map(a=>`${a.levels.length} 种${a.name}`).join(' × ')||'基线'}；计划 ${m.plannedCount} 组，生成 ${m.generatedCount} 组。`,...m.excluded.map(e=>`- 排除 ${e.levels.join(' × ')}：${e.reason}`),...(m.unreviewed.length?[`- ${m.unreviewed.length} 个组合尚未完成兼容性判断。`]:[]));
 for(const s of r.screenings||[]){
  lines.push(`### ${s.label} · ${name(s.candidateId)}`,`目的：${s.purpose}`,`与其他组差异：${s.difference}`,'','| 参数 | 数值/内容 | 来源类型 | 依据与限制 |','| --- | --- | --- | --- |');
  for(const [key,p] of Object.entries(s.parameters)){const title=CONDITION_FIELDS.find(([field])=>field===key)?.[1]||key;lines.push(`| ${title} | ${flat(p.value?`${p.value} ${p.unit}`:'待明确')} | ${label[p.basis]} | ${flat(p.evidence?sourceLine(p.evidence):p.userQuote||p.rationale)} |`);}
  lines.push(...s.constraintChecks.map(c=>`- 约束检查（${c.status}，待审阅）：${c.constraint}；${c.reason}`),...s.prerequisites.map(x=>`- 执行前待明确：${x}`),...s.warnings.map(w=>`- ${w}`),'');
 }
 lines.push('## 机理对照（独立于初筛）');
 for(const c of r.controls||[])lines.push(`### ${c.purpose}`,`对象：${name(c.candidateId)}`,`改变：${c.change}`,`预期观察：${c.expectedObservation}`,`另一可能观察：${c.alternativeObservation}`,`如何区分解释：${c.interpretation}`,`限制：${c.limitations.join('；')}`,...c.evidence.map(e=>`- ${sourceLine(e)}`));
 if(!r.controls?.length)lines.push('尚无具备明确区分目的的对照草稿。');
 lines.push('','## 主要缺口与下一步',...(r.gaps?.length?r.gaps.map(g=>`- ${g}`):['- 由科研人员核对分子身份、产物路径、参数来源和实验可行性。']),
  ...(run.error?[`- 当前阻塞：${run.error}`]:[]),'','## 分类覆盖与完整候选清单');
 for(const t of r.coverage||[])lines.push(`- ${t.category.name}：${t.state}；${t.result?.summary||''}`,...(t.result?.coverage?.gaps||[]).map(g=>`  - ${g}`));
 for(const c of candidates)lines.push(`- ${c.name} [${c.id}]；类别 ${c.categoryId||c.categoryIds?.join('、')}；${c.disposition==='excluded'?'已隔离':'待验证候选'}；SMILES：${c.canonicalSmiles||'结构待明确'}`,`  ${c.rationale||''}`,...(c.exclusionReasons||[]).map(g=>`  排除原因：${g}`));
 lines.push('','## 实验反馈与局部更新');
 for(const f of r.feedback||[])lines.push(`### ${f.input.sampleId} · ${f.binding.rowLabel} · 反馈 v${f.revision}`,
  feedbackFact(f),`绑定方案 v${f.binding.schemeVersion}；候选：${f.binding.candidateName}；条件指纹：${f.binding.conditionHash}`,
  `实际条件：${f.input.conditionsMode}；${f.input.actualConditions||'未另行说明'}`,
  `校准：${f.input.metric.calibration||'待核对'}；检出限：${f.input.metric.limitOfDetection??'未知'} ${f.input.metric.unit}；不确定性：${f.input.metric.uncertainty??'未知'}`,
  `研究人员解释：${f.input.interpretation||'尚未确定'}`,`适用边界：${f.input.boundary}`,`例外：${f.input.exceptions||'尚未提供'}`,`未决解释：${f.input.unresolved||'尚未提供'}`,
  `后续判断：${f.assessment.nextAction}`,`本次修订原因：${f.reason}`,`来源状态：${f.sourceState?.available===false?f.sourceState.reason:f.input.source?'关联正式测量版本，详见系统记录':'研究人员确认的观察，未独立验证'}`);
 if(!r.feedback?.length)lines.push('尚无绑定到本方案的实际实验反馈。');
 if(r.feedbackUpdate)lines.push(`最近一次更新涉及 ${r.feedbackUpdate.affected.candidateIds.length} 个候选、${r.feedbackUpdate.affected.hypothesisIds.length} 个假设、${r.feedbackUpdate.affected.rowIds.length} 组条件/对照；未重新运行无关类别，额外模型调用 0。`);
 lines.push('','## 跨项目经验与迁移边界');
 for(const l of r.sharedLessons||[])lines.push(`- 来源：${l.originProjectName}；反馈 v${l.feedbackSource.revision}`,`  事实：${l.fact}`,`  原解释：${l.interpretation}`,`  当前体系适用性：${l.applicability}`,`  差异与不能迁移部分：${l.differences}`,`  例外与待验证：${l.exceptions}`,`  来源状态：${l.sourceState?.available===false?l.sourceState.reason:'获准共享并已核对适用边界；当前体系仍待验证。'}`);
 if(!r.sharedLessons?.length)lines.push('未引入其他项目经验。');
 lines.push('','## 版本与过程入口',`方案编号：${run.id}；来源探索：${run.explorationId}；上一方案：${run.parentId||'无'}`,
  '原始对话和检索过程保留在系统中；正文不插入中间提问。引用匹配仅证明可追溯，不证明科学解释成立。');
 return lines.join('\n');
}
export function schemeReportHtml(run){
 const r=run.result||{},candidates=[...new Map((r.allCandidates||r.candidates||[]).map(c=>[c.id,c])).values()];
 const figures=candidates.filter(c=>c.svg).map(c=>`<figure><img alt="${escape(c.name)}" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(c.svg)}"><figcaption>${escape(c.name)} · ${escape(c.id)}</figcaption></figure>`).join('');
 const products=(r.products||[]).filter(p=>p.product.svg).map(p=>`<figure><img alt="${escape(p.title)}" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(p.product.svg)}"><figcaption>${escape(p.title)} · 预测产物，未验证</figcaption></figure>`).join('');
 // No model HTML is interpreted. Embedded RDKit images make this a standalone
 // shareable document; the system sends it to no external recipient.
 const blocks=[];let table=false;
 for(const line of schemeReport(run).split('\n')){
  if(line.startsWith('|')){
   if(/^\|[\s|:-]+\|$/.test(line))continue;
   if(!table){blocks.push('<div class="table"><table>');table=true;}
   blocks.push(`<tr>${line.slice(1,-1).split(/(?<!\\)\|/).map((c,i)=>`<td${i<3?` style="width:${[11,15,14][i]}%"`:''}>${escape(c.replace(/\\\|/g,'|').trim())}</td>`).join('')}</tr>`);continue;
  }
  if(table){blocks.push('</table></div>');table=false;}
  const heading=/^(#{1,3}) (.+)$/.exec(line);
  blocks.push(heading?`<h${heading[1].length}>${escape(heading[2])}</h${heading[1].length}>`:line.trim()?`<p>${escape(line)}</p>`:'');
 }
 if(table)blocks.push('</table></div>');
 return `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>研究方案 v${run.version}</title><style>body{max-width:1080px;margin:32px auto;padding:0 24px;font:16px/1.7 system-ui;color:#20252c;overflow-wrap:anywhere}h1{font-size:28px}h2{font-size:22px;border-bottom:1px solid #ddd;padding-top:20px}h3{font-size:18px}p{margin:8px 0}.table{overflow-x:auto}table{border-collapse:collapse;font:inherit;width:100%;margin:16px 0}td{border:1px solid #ddd;padding:8px;vertical-align:top}.figures{display:flex;flex-wrap:wrap;gap:16px}figure{margin:0;border:1px solid #ddd;padding:12px;width:280px;break-inside:avoid}img{width:100%;height:190px;object-fit:contain}figcaption{overflow-wrap:anywhere}@media print{body{margin:0;font-size:11pt}figure{width:220px}h2,h3{break-after:avoid}}</style><body>${blocks.join('\n')}<h2>底物二维结构</h2><div class="figures">${figures}</div><h2>预测产物二维结构</h2><div class="figures">${products}</div></body></html>`;
}
