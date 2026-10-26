// Keep scientific scope intact while keeping transport details out of model prompts.
// The full immutable contract remains server-side for access/provenance checks.
export function scientificConstraints(constraints=[]){
 return [...new Set(constraints.flatMap(value=>String(value).split(/[；;\n]+/)).map(s=>s.trim()).filter(Boolean))].filter(s=>
  !/^(?:resolvedSourceScope|localOnly|outputFormat)\s*[:=]/i.test(s)&&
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
 const rows=result.screenings||[],en=request.language==='en';
 const unavailable=/(?:无法|不能|不支持|没有|未提供|不可).{0,25}(?:生成|导出|创建|提供|下载).{0,25}(?:xlsx|excel)|(?:没有|未提供).{0,20}文件(?:生成|下载)工具|(?:xlsx|excel).{0,25}(?:无法|不能|不支持|不可).{0,10}(?:生成|导出|创建|下载)|(?:cannot|unable|no tool).{0,30}(?:generate|export|create|download).{0,30}(?:xlsx|excel)/i;
 const gaps=(result.gaps||[]).flatMap(g=>unavailable.test(g)?String(g).split(/[；;。\n]+/).map(s=>s.trim()).filter(s=>s&&!unavailable.test(s)):[g]);
 const summary=rows.length?(en?`Saved ${rows.length}${request.screeningCount?`/${request.screeningCount}`:''} screening rows. The saved plan can be downloaded as Excel. Proposed conditions and unresolved parameters are labelled separately.`:`已保存 ${rows.length}${request.screeningCount?`/${request.screeningCount}`:''} 组初筛条件，可下载已有方案的 Excel。建议条件与待确认参数已分别标注。`):result.summary;
 if(result.selectionProgress){const p=result.selectionProgress;return {...result,gaps,summary:en?`Processed ${p.processed}/${p.total} selected substrates; ${p.generated} have generated condition drafts. Unresolved entries are retained for review. Scores and charts follow when processing completes.`:`已处理 ${p.processed}/${p.total} 个所选底物，${p.generated} 项已生成条件草稿。其余条目保留并说明待确认原因；处理完成后自动评估并展示评分图。`};}
 return {...result,summary,gaps};
}
