import {conditionReadiness} from './condition-matrix.mjs';
export const isFixedConditionScreen=contract=>contract?.inputKind==='confirmed-fixed-reaction';
// Keep scientific scope intact while keeping transport details out of model prompts.
// The full immutable contract remains server-side for access/provenance checks.
export function scientificConstraints(constraints=[]){
 return [...new Set(constraints.flatMap(value=>String(value).split(/[；;\n]+/)).map(s=>s.trim()).filter(Boolean))].filter(s=>
  !/^(?:resolvedSourceScope|localOnly|outputFormat)\s*[:=]/i.test(s)&&
  !/^不同固定组分下的分数有不同适用范围，不能解释为化合物的通用质量[。.]?$/.test(s)&&
  !/^(?:输出|导出|生成|提供|下载)(?:为|成|一个|一份|可下载的|实际的|真正的|真实的|\s)*(?:Excel|xlsx|\.xlsx)(?:文件|表格|工作簿)?[。.!！]?$/i.test(s)&&
  !/^(?:无需|不需要|不要)(?:先|再)?(?:创建|启动|完成)?底物探索(?:任务|记录)?[。.!！]?$/.test(s));
}

export function schemeModelContract(contract){
 const {documentIds,categories,representativeStructures,...scope}=contract;
 return {...scope,constraints:scientificConstraints(contract.constraints),documentScope:{mode:documentIds?'selected-project-documents':'project',count:documentIds?.length??null},
  ...(representativeStructures?{representativeStructures}:{} )};
}

export function schemeModelRequest(request){
 const {selectedIds,userContext,...rest}=request;
 return {...rest,userContext:[...new Set((userContext||[]).map(s=>s.trim()).filter(Boolean))]};
}

// Every later row is a delta from a named baseline, not another copy of every
// parameter/rationale. Unknowns are explicit and never inherited as known values.
export function compactScreeningHistory(rows,candidates){
 const baseline=new Map();
 return rows.map(row=>{
  const parameters=Object.fromEntries(Object.entries(row.parameters).map(([key,p])=>[key,[p.value,p.unit,p.basis]]));
  const first=baseline.get(row.candidateId);
  if(!first)baseline.set(row.candidateId,{label:row.label,parameters});
  return {label:row.label,candidateRef:`C${candidates.findIndex(c=>c.id===row.candidateId)+1}`,difference:row.difference,
   ...(first?{sameAs:first.label,changes:Object.fromEntries(Object.entries(parameters).filter(([key,value])=>JSON.stringify(value)!==JSON.stringify(first.parameters[key])))}:{parameters})};
 });
}

export function conditionEvidenceScore(text=''){
 const body=String(text).trim();
 if(body.length<35||/^(?:data (?:availability|sharing)|associated content|author information|acknowledg|conflicts? of interest)/i.test(body))return 0;
 const units=body.match(/\b\d+(?:\.\d+)?\s*(?:mmol|mol\s*%|equiv|mL|μL|mg|°\s*C|h\b|min\b)/gi)||[];
 const procedure=/\b(?:stirr?ed|heated|irradiat\w*|added|dissolved|reaction mixture|general procedure|experimental procedure|reaction conditions)\b/i.test(body);
 return units.length&&(procedure||units.length>=3)?2+Math.min(units.length,6):procedure?1:0;
}

export function usefulSchemeExcerpt(text=''){
 const body=String(text).trim();
 return (body.length>=100||conditionEvidenceScore(body)>=4)&&!/^(?:data (?:availability|sharing)|associated content|author information|acknowledg|conflicts? of interest)/i.test(body)&&
  !(/(?:\bNMR\b|\bHRMS\b)/.test(body)&&conditionEvidenceScore(body)===0);
}

// The application, not generated prose, owns progress and file availability.
export function schemePresentation(result,request={}){
 const rows=(result.screenings||[]).map(row=>({...row,readiness:conditionReadiness(row)})),en=request.language==='en';
 const conditionCoverage={total:rows.length,specified:rows.filter(r=>!r.selectionPlaceholder&&!r.readiness.missing.length&&r.readiness.status!=='conflict').length,needsDetails:rows.filter(r=>r.selectionPlaceholder||r.readiness.missing.length).length,conflicts:rows.filter(r=>r.readiness.status==='conflict').length,pendingReview:rows.filter(r=>!r.readiness.missing.length&&r.readiness.status==='needs-details').length};
 const fixedConditions=isFixedConditionScreen(result.contract);
 result={...result,screenings:rows,conditionCoverage,comparisonMode:fixedConditions?'conditions':'substrates'};
 const unavailable=/(?:无法|不能|不支持|没有|未提供|不可).{0,25}(?:生成|导出|创建|提供|下载).{0,25}(?:xlsx|excel)|(?:没有|未提供).{0,20}文件(?:生成|下载)工具|(?:xlsx|excel).{0,25}(?:无法|不能|不支持|不可).{0,10}(?:生成|导出|创建|下载)|(?:cannot|unable|no tool).{0,30}(?:generate|export|create|download).{0,30}(?:xlsx|excel)/i;
 const gaps=(result.gaps||[]).flatMap(g=>unavailable.test(g)?String(g).split(/[；;。\n]+/).map(s=>s.trim()).filter(s=>s&&!unavailable.test(s)):[g]);
 const completeness=en?`${conditionCoverage.specified} have all required parameters; ${conditionCoverage.needsDetails} need details; ${conditionCoverage.conflicts} have constraint conflicts. All remain untested drafts for researcher review.`:`${conditionCoverage.specified} 组必需参数齐全，${conditionCoverage.needsDetails} 组仍缺细节，${conditionCoverage.conflicts} 组存在约束冲突；均为待科研人员审阅的未验证方案。`;
 const summary=rows.length?(en?`Saved ${rows.length}${request.screeningCount?`/${request.screeningCount}`:''} screening rows. ${completeness} Excel is available.`:`已保存 ${rows.length}${request.screeningCount?`/${request.screeningCount}`:''} 组初筛条件。${completeness} 可下载 Excel。`):result.summary;
 if(result.selectionProgress){const p=result.selectionProgress;return {...result,gaps,summary:en?`Processed ${p.processed}/${p.total} ${fixedConditions?'fixed reactant combinations':'selected substrates'}; ${rows.length} condition rows saved. ${completeness}`:`已处理 ${p.processed}/${p.total} ${fixedConditions?'套固定底物组合':'个所选底物'}，已保存 ${rows.length} 组条件。${completeness}`};}
 return {...result,summary,gaps};
}
