import {prepareScreeningRows,CONDITION_FIELDS} from './research-scheme-policy.mjs';
import {digest} from './substrate-exploration-policy.mjs';

const str={type:'string',maxLength:350},list=(items,maxItems)=>({type:'array',items,maxItems});
const obj=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
const parameter=obj({field:str,value:str,unit:str,basis:{type:'string',enum:['reported','researcher','transfer-proposal','unknown']},sourceId:str,quote:{type:'string',maxLength:1200},rationale:str});
export const conditionMatrixSchema={name:'research_condition_matrix_v1',schema:obj({
 rationale:str,
 matrices:list(obj({candidateRef:str,hypothesisRefs:list(str,4),purpose:str,
  baseline:list(parameter,30),
  axes:list(obj({name:str,levels:list(obj({id:str,label:str,parameters:list(parameter,8)}),4)}),3),
  combinations:list(obj({levelIds:list(str,3),compatible:{type:'boolean'},reason:str}),24),
  constraints:list(obj({constraint:str,status:{type:'string',enum:['satisfied','conflict','unknown']},reason:str}),12),
  prerequisites:list(str,8)
 }),3),gaps:list(str,8)
})};

export const CONDITION_MATRIX_INSTRUCTIONS=`Design a bounded INITIAL SCREENING MATRIX, not a list of vague condition windows. Never consult, reconstruct, or target a held-out experimental answer. Select 1-3 chemically meaningful factors and justified levels (e.g. 2 x 3 or 3 x 2 x 2), staying within the requested TOTAL row budget across all model reactions. A catalyst level may couple catalyst identity/loading/ligand; keep these together rather than creating incompatible cross-products. Baseline parameters apply to EVERY combination, and factor levels override only their declared fields. Use globally unique level IDs within each matrix, disjoint fields across axes, and give one compatibility decision with a chemical reason for EVERY Cartesian combination. Exclude incompatible combinations; never silently truncate a Cartesian product or claim full coverage of omitted combinations. Do not add factors or filler combinations just to reach a quota. A single justified factor or baseline is allowed when evidence is limited.
For every parameter distinguish exact reported facts, exact researcher instructions, and justified untested transfer proposals. Lack of a DIRECT precedent does not forbid a concrete numerical initial-screening proposal based on relevant chemistry. Propose a value with a specific rationale and applicability limits when defensible; do not invent a literature quotation or an experimental outcome. Preserve genuine unknowns where you cannot justify a value; explain precisely what is missing. Include scale, each substrate equivalent in the exact declared reactant order, catalyst identity/loading (or explicit catalyst-free), solvent and volume or concentration, temperature, duration, atmosphere, detection and workup. For photochemistry specify wavelength, power and light geometry where defensible; otherwise expose these equipment gaps. Explicitly state no additive/no ligand where relevant rather than ambiguously leaving them blank. Separate mechanistic controls from screening combinations. Keep fixed substrates unchanged, obey hard constraints, and do not optimize against experimental yields. Every row is an untested proposal for researcher review.
Use the supplied conditionFields identifiers. For amount, substrateNEquivalents, catalystEquivalents, solventVolume, concentration, temperature and time, value must contain ONE numerical setpoint and unit must contain its unit separately. Put explanations, approximations, tolerance and sampling schedules in rationale or a separate descriptive field, not inside the numerical value. amount is the scale of the FIRST declared reactant; solventVolume is total solvent volume; concentration is for that first reactant. Explain mixture composition under solvent and component amounts in rationale. Preserve explicitly requested custom columns. Do not duplicate fixedReactants, reactants, products or structures as condition parameters: those identities are already supplied in reactionInputs. An explicit dark group has light='dark' and no wavelength/power requirement. Prerequisites should name specific unresolved information, not repeat generic review reminders.`;

const labels=Object.fromEntries(CONDITION_FIELDS);
export function compactMatrixRepairInput(plan){
 const copy=structuredClone(plan);
 for(const matrix of copy.matrices||[]){
  for(const p of [...matrix.baseline||[],...(matrix.axes||[]).flatMap(a=>(a.levels||[]).flatMap(l=>l.parameters||[]))]){
   // Quotes remain in the original checkpoint and source passages. Repeating
   // them in every old parameter can swamp the repair request.
   delete p.quote;
  }
 }
 return copy;
}
export function conditionMatrixNeedsRepair(matrix){
 return !matrix.screenings.length||matrix.screenings.some(r=>r.readiness.missing.length||(r.constraintChecks||[]).some(c=>c.status!=='satisfied'))||matrix.conditionMatrices.some(x=>x.unreviewed.length);
}
const known=p=>p&&p.value!=null&&String(p.value).trim()!==''&&!/^(?:unknown|tbd|to be determined|待定|待确认|未知)$/i.test(String(p.value).trim())&&p.basis!=='unknown'&&p.evidence?.source?.available!==false;
// A range, TBD, or a number embedded in prose is not an executable setpoint.
const numberValue=p=>known(p)&&/^[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?(?:\s*[a-zA-Z°μµ%℃/·⁻¹²\d]+|\s*(?:当量|小时|分钟|摄氏度))?$/.test(String(p.value).trim())?Number.parseFloat(p.value):NaN;
const numeric=(p,allowNonPositive=false)=>Number.isFinite(numberValue(p))&&(allowNonPositive||numberValue(p)>0)&&!!(p.unit||/\b(?:h|min|ml|mmol|mol|nm|w|equiv)\b|°|%|℃|当量|小时|分钟/i.test(p.value));
const absent=p=>known(p)&&/^(?:none|no(?:ne)?\b.*|without\b.*|catalyst[- ]free|无|不加|不添加|无需|未使用|未添加)(?:.*)$/i.test(String(p.value).trim());
const dark=p=>absent(p)||known(p)&&/\bdark\b|\bno light\b|\blight off\b|避光|遮光|无光|不光照/i.test(p.value);
const disabledParameter=(parameters,field)=>{
 const get=name=>parameters.find(p=>p.field===name);
 if(['wavelength','lightPower','lightGeometry'].includes(field))return dark(get('light'));
 const controller={catalystEquivalents:'catalyst',ligandEquivalents:'ligand',baseEquivalents:'base'}[field];
 return !!controller&&absent(get(controller));
};
// Completeness is about specified parameters, NEVER chemical success or approval.
export function conditionReadiness(row){
 const p=row.parameters||{},missing=[];
 for(const key of ['amount','temperature','time'])if(!numeric(p[key],key==='temperature')&&!(key==='temperature'&&known(p[key])&&/^(?:rt|room temperature|ambient|室温)$/i.test(p[key].value)))missing.push(key);
 for(const key of ['solvent','atmosphere','workup','measurement'])if(!known(p[key]))missing.push(key);
 if(!numeric(p.solventVolume)&&!numeric(p.concentration))missing.push('solventVolume');
 const arity=row.reactants?.length||row.reactantCount||0;
 if(arity>0){for(let i=1;i<=arity;i++)if(!(numberValue(p[`substrate${i}Equivalents`])>0))missing.push(`substrate${i}Equivalents`);}
 else if(!known(p.equivalents))missing.push('equivalents');
 if(!known(p.catalyst))missing.push('catalyst');
 else if(!absent(p.catalyst)&&!numeric(p.catalystEquivalents))missing.push('catalystEquivalents');
 if(!dark(p.light)&&(row.requiresLight||known(p.light))){
  if(!known(p.light))missing.push('light');
  const light=['light','wavelength','lightPower','lightGeometry'].filter(k=>known(p[k])).map(k=>p[k].value+' '+(p[k].unit||'')).join(' ');
  if(!/\d\s*nm/i.test(light))missing.push('wavelength');
  if(!/\d\s*(?:m?W|W\s*\/\s*cm)/i.test(light))missing.push('lightPower');
  if(!known(p.lightGeometry)&&!/(?:\d\s*(?:cm|mm)|距离|侧照|侧面|底部|bottom|side)/i.test(light))missing.push('lightGeometry');
 }
 const conflicts=(row.constraintChecks||[]).filter(c=>c.status==='conflict');
 const unresolved=(row.constraintChecks||[]).some(c=>c.status==='unknown')||(row.prerequisites||[]).length>0||row.selectionPlaceholder;
 return {status:conflicts.length?'conflict':missing.length||unresolved?'needs-details':'specified',missing:[...new Set(missing)],missingLabels:[...new Set(missing)].map(k=>labels[k]||({wavelength:'光源波长',lightPower:'光源功率',lightGeometry:'光照几何／距离'}[k])||k),authority:'parameter-completeness-only; not experimentally validated'};
}

export function prepareConditionMatrix(output,options){
 const rows=[],matrices=[],gaps=[...(output.gaps||[])];
 const limit=Math.max(1,Math.min(24,options.request.screeningCount||12));
 for(const [index,m] of (output.matrices||[]).entries()){
  const candidate=options.candidates[Number(m.candidateRef?.slice(1))-1];
  if(!/^C\d+$/.test(m.candidateRef)||!candidate||!options.modelReactions.some(x=>x.candidateId===candidate.id)){gaps.push('条件矩阵对应的模型反应无效。');continue;}
  const axes=m.axes||[],ids=new Set(),axisFields=new Set();let invalid=false;
  if(axes.length>3||(m.baseline||[]).length>30)invalid=true;
  for(const axis of axes){
   const fields=new Set();if(!axis.levels?.length||axis.levels.length>4)invalid=true;
   for(const level of axis.levels||[]){
    if(!level.id||ids.has(level.id)||!level.parameters?.length)invalid=true;ids.add(level.id);
    const levelFields=level.parameters?.map(p=>p.field)||[];
    if(new Set(levelFields).size!==levelFields.length)invalid=true;
    levelFields.forEach(f=>fields.add(f));
   }
   for(const f of fields){if(axisFields.has(f))invalid=true;axisFields.add(f);}
   // All levels must replace the same coupled fields; avoid inheriting a ligand
   // from a different catalyst system because a level forgot to clear it.
   for(const level of axis.levels||[])if([...fields].some(f=>!level.parameters.some(p=>p.field===f)&&!disabledParameter(level.parameters,f)))invalid=true;
  }
  if(new Set((m.baseline||[]).map(p=>p.field)).size!==(m.baseline||[]).length)invalid=true;
  const combinations=axes.reduce((all,a)=>all.flatMap(c=>(a.levels||[]).map(l=>[...c,l])),[[]]);
  if(invalid||combinations.length>limit||rows.length+combinations.length>limit){gaps.push(`${candidate.name}：矩阵轴定义有冲突或组合超过 ${limit} 组预算，未截断或猜测组合。`);continue;}
  const matrixId=`MATRIX-${index+1}`,excluded=[],unreviewed=[];
  for(const levels of combinations){
   const key=levels.map(l=>l.id).join('|');
   const checks=(m.combinations||[]).filter(c=>c.levelIds?.join('|')===key);
   const check=checks.length===1?checks[0]:null;
   if(!check?.reason?.trim()){unreviewed.push(key||'baseline');continue;}
   if(check.compatible!==true){excluded.push({levels:levels.map(l=>l.label),reason:check.reason});continue;}
   const parameters=new Map((m.baseline||[]).map(p=>[p.field,p]));
   // Explicit dark / catalyst-free levels clear inapplicable baseline settings;
   // they must not inherit irradiation or a loading from another level.
   levels.forEach((level,i)=>{
    const fields=new Set(axes[i].levels.flatMap(l=>l.parameters.map(p=>p.field)));
    for(const field of fields)if(!level.parameters.some(p=>p.field===field)&&disabledParameter(level.parameters,field))parameters.delete(field);
   });
   levels.flatMap(l=>l.parameters).forEach(p=>parameters.set(p.field,p));
   const difference=levels.map((l,i)=>`${axes[i].name}：${l.label}`).join('；')||'基线条件';
   const [prepared]=prepareScreeningRows({rows:[{...m,difference,parameters:[...parameters.values()]}]},{...options,offset:rows.length});
   if(!prepared){unreviewed.push(key||'baseline');continue;}
   const reactants=candidate.reactants?.length?candidate.reactants:options.reactionInputs?.find(r=>r.candidateRef===m.candidateRef)?.reactants;
   Object.assign(prepared,{reactants,reactantCount:reactants?.length||options.contract.componentCount,
    requiresLight:/photo|visible.light|光催化|光照|可见光/i.test(JSON.stringify([options.contract.goal,options.contract.transformation,options.contract.constraints,m.purpose]))||parameters.has('wavelength')||parameters.has('lightPower'),
    matrix:{id:matrixId,levels:levels.map((l,i)=>({axis:axes[i].name,id:l.id,label:l.label})),compatibilityReason:check.reason}});
   prepared.conditionKey=digest([candidate.id,Object.entries(prepared.parameters).sort(([a],[b])=>a.localeCompare(b)).map(([k,p])=>[k,p.value,p.unit])]);
   if(rows.some(r=>r.conditionKey===prepared.conditionKey)){gaps.push(`${candidate.name}：重复的具体条件已合并。`);continue;}
   prepared.readiness=conditionReadiness(prepared);
   prepared.prerequisites=[...new Set([...prepared.prerequisites,...prepared.readiness.missingLabels.map(l=>`明确${l}`)])];
   prepared.status=prepared.readiness.status==='specified'?'draft':'awaiting-input';
   rows.push(prepared);
  }
  if(unreviewed.length)gaps.push(`${candidate.name}：${unreviewed.length} 个组合缺少唯一的兼容性判断，未生成实验行。`);
  matrices.push({id:matrixId,candidateId:candidate.id,rationale:m.purpose,axes:axes.map(a=>({name:a.name,levels:a.levels.map(l=>({id:l.id,label:l.label}))})),plannedCount:combinations.length,generatedCount:rows.filter(r=>r.matrix.id===matrixId).length,excluded,unreviewed});
 }
 if(!rows.length)gaps.push('尚未形成有效的条件矩阵，需要补充或修正设计依据。');
 return {screenings:rows,conditionMatrices:matrices,gaps:[...new Set(gaps)]};
}
