import crypto from 'node:crypto';
import {encodeMolecule,depictMolecule,matchSmarts,moleculeScaffoldSignature,tanimotoSimilarity,compareMoleculeIdentity,moleculeElementInventory} from '@auto-r/chemistry';
import {CHEMICAL_ENTITIES} from './chemical-entity-policy.mjs';

const str={type:'string'},arr=(items,maxItems)=>({type:'array',items,maxItems});
const obj=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
export const digest=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const clean=(value,max=800)=>String(value||'').trim().slice(0,max);
const knownNameSmiles={'benzoic-acid':'O=C(O)c1ccccc1',ethanol:'CCO',methanol:'CO','acetic-acid':'CC(=O)O','levulinic-acid':'CC(=O)CCC(=O)O','lactic-acid':'CC(O)C(=O)O','propanoic-acid':'CCC(=O)O','decanoic-acid':'CCCCCCCCCC(=O)O','benzyl-alcohol':'OCc1ccccc1','ethyl-benzoate':'CCOC(=O)c1ccccc1'};
export const SUBSTRATE_CATEGORIES=[
  {id:'alcohols',name:'醇与酚',english:'alcohols and phenols',smarts:'[OX2H][#6;!$(C=O)]'},
  {id:'acids',name:'羧酸',english:'carboxylic acids',smarts:'[CX3](=O)[OX2H,OX1-]'},
  {id:'amines',name:'胺与酰胺',english:'amines and amides',smarts:'[NX3;!$(N=*)]'},
  {id:'n-heterocycles',name:'含氮杂环',english:'nitrogen heterocycles',smarts:'[#7;R]'},
  {id:'sulfur',name:'含硫化合物',english:'sulfur compounds',smarts:'[#16]'},
  {id:'phosphorus',name:'含磷化合物',english:'phosphorus compounds',smarts:'[#15]'},
  {id:'other',name:'其他潜在类别',english:'other reaction partners',smarts:''},
  {id:'aryl-alkenes',name:'芳基烯烃',english:'aryl alkenes',smarts:'[c]-[CX3]=[CX3]'},
  {id:'aliphatic-alkenes',name:'脂肪族烯烃',english:'aliphatic alkenes',smarts:'[CX3;!$(C-c)]=[CX3;!$(C-c)]'},
  {id:'cyclic-alkenes',name:'环状烯烃',english:'cyclic alkenes',smarts:'[C;R]=[C;R]'},
  {id:'dienes',name:'共轭二烯',english:'conjugated dienes',smarts:'C=C-C=C'},
  {id:'electron-poor-alkenes',name:'电子缺陷烯烃',english:'electron deficient alkenes',smarts:'C=C-[C](=O)'},
];
export function substrateCategoryName(category,language='zh'){
  if(language!=='en')return category.name;
  const label=SUBSTRATE_CATEGORIES.find(c=>c.id===category.id)?.english||category.english||category.name;
  return label?label[0].toUpperCase()+label.slice(1):'';
}
const englishDiagnostics=new Map([
  ['名称与本地已知化合物结构不一致','Name does not match the locally known molecular structure'],
  ['结构缺失、含通配符或无法解析','Structure is missing, contains wildcards or cannot be parsed'],
  ['与本轮目标不符','Outside the current research scope'],
  ['与固定组分或目标的适用关系待核实','Applicability to the fixed components or target remains unverified'],
  ['结构未通过本类别规则检查','Structure does not match the category rule'],
  ['骨架或指纹覆盖集中，需要优先查找不同核心结构','Scaffold or fingerprint coverage is concentrated; prioritize different core structures'],
  ['部分候选缺少可解析的具体结构','Some candidates lack a parseable concrete structure'],
  ['部分候选只有假设，缺少可核对的原文依据','Some candidates are hypotheses without verifiable source passages'],
  ['已隔离偏离范围或结构类别不符的候选','Candidates outside the scope or structural category have been excluded'],
  ['存在反对证据，需要人工审阅适用边界','Contrary evidence requires review of its applicability'],
  ['项目原文检索失败','Project full-text retrieval failed'],
  ['在线文献检索失败','Online literature retrieval failed'],
]);
// Translate only known system diagnostics when presenting older saved runs.
// Researcher text, model findings and literal evidence quotations stay intact.
export function substrateDiagnosticText(value,language='zh'){
  const text=String(value||'');
  if(language!=='en')return text;
  if(englishDiagnostics.has(text))return englishDiagnostics.get(text);
  const count=text.match(/^具体有效候选 (\d+)\/(\d+)；数量目标不是凑数配额$/);
  if(count)return `Eligible concrete candidates: ${count[1]}/${count[2]}; the target is not a quota`;
  const element=text.match(/^含已排除元素 ([A-Z][a-z]?)$/);
  if(element)return `Contains excluded element ${element[1]}`;
  if(text.startsWith('工具未完成：'))return `Tool did not complete: ${substrateDiagnosticText(text.slice(6),language)}`;
  return text;
}
export const explorationRequestSchema={anyOf:[{type:'null'},obj({
  action:{type:'string',enum:['start','refine','pause','resume','summarize','status']},intentQuote:str,
  goal:str,fixedComponents:arr(str,6),variableComponent:str,transformation:str,
  componentCount:{type:'integer',enum:[0,2,3]},categories:arr(obj({id:str,name:str,english:str}),12),
  excludedCategories:arr(str,12),constraints:arr(str,12),excludedElements:arr(str,10),
  sourceScope:{type:'string',enum:['project','online']},output:str,missingEssentials:arr(str,2),
  targetPerCategory:{type:'integer',minimum:5,maximum:10},repairRounds:{type:'integer',minimum:0,maximum:4},
  affectedCategories:arr(str,12),
})]};
export const SUBSTRATE_INSTRUCTIONS=`Substrate exploration is a separate durable workflow. Set substrateExploration only for an explicit request to explore/find/expand substrate or reaction-partner candidates, or an explicit adjustment/status/pause/report of the supplied exploration. A question about a condition, mechanism, or selected molecule is a focused ordinary answer: set null. Do not silently launch exploration for general literature research. Copy intentQuote verbatim from the latest user message. Reuse current project brief, user statements, selected molecule and previous exploration; latest corrections win. Resolve 'these two' and 'third component' from that context, not invented structures. Preserve two- versus three-component identity. Set missingEssentials only for ambiguous fixed identity or research goal that changes execution, not unknown yields/conditions. For refinements return a COMPLETE updated contract, with affectedCategories identifying ONLY the categories needing new work; retain unchanged categories. 'Only acids' retains only acids; 'no sulfur' also adds S to excludedElements. A category is search coverage, not demonstrated reactivity. Use the supplied category IDs and English search labels, or custom IDs for user additions. Default to the seven reaction-partner classes, or the five alkene classes when the variable is an alkene. Deliver concrete named molecules, SMILES/2D structures, rationale, quoted evidence and uncertainty without waiting for separate requests. Keep task summaries brief and scoped. sourceScope=online only if internetSearchAllowed and user has not restricted sources. Never expand a paper subset or ignore paperScope. Default target=5 and repairRounds=2. Background work has its own card; do not fabricate its results in this reply.`;

export function normalizeExplorationRequest(request,{message,previous,onlineAllowed=false,documentIds=null,language=previous?.contract?.language||'zh'}={}){
  if(!request)return null;
  const en=language==='en';
  if(!clean(request.intentQuote)||!String(message||'').includes(request.intentQuote))throw new Error(en?'The exploration request could not be tied to your latest message. Please retry.':'底物探索未能对应本轮原话，请重试。');
  if(!['start','refine','pause','resume','summarize','status'].includes(request.action))throw new Error(en?'Unknown substrate exploration action.':'未知的底物探索操作。');
  if(['pause','resume','summarize','status'].includes(request.action))return {action:request.action};
  const defaults=/烯烃|alkene/i.test(request.variableComponent||'')?SUBSTRATE_CATEGORIES.slice(7):SUBSTRATE_CATEGORIES.slice(0,7);
  const categories=(request.categories?.length?request.categories:defaults).map(c=>{
    const known=SUBSTRATE_CATEGORIES.find(k=>k.id===c.id);
    const id=clean(c.id,60);if(!/^[a-z][a-z0-9-]*$/.test(id))throw new Error(en?'Invalid category identifier.':'类别编号无效。');
    const category=known?{...known}:{id,name:clean(c.name,80),english:clean(c.english,100),smarts:''};
    return {...category,name:substrateCategoryName(category,language)};
  });
  const unique=[...new Map(categories.map(c=>[c.id,c])).values()].filter(c=>!(request.excludedCategories||[]).includes(c.id));
  if(!unique.length||unique.length>12||unique.some(c=>!c.name||!c.english))throw new Error(en?'Retain between one and twelve valid exploration categories.':'至少保留一个有效探索类别，最多十二个。');
  const contract={goal:clean(request.goal),fixedComponents:(request.fixedComponents||[]).map(v=>clean(v,400)),variableComponent:clean(request.variableComponent,400),transformation:clean(request.transformation,400),componentCount:[2,3].includes(request.componentCount)?request.componentCount:0,
    categories:unique,excludedCategories:(request.excludedCategories||[]).slice(0,12),constraints:(request.constraints||[]).map(v=>clean(v,400)).slice(0,12),
    excludedElements:[...new Set([...(request.excludedElements||[]),...(request.excludedCategories?.includes('sulfur')?['S']:[]),...(request.excludedCategories?.includes('phosphorus')?['P']:[])])].filter(v=>/^[A-Z][a-z]?$/.test(v)).slice(0,10),
    sourceScope:onlineAllowed&&request.sourceScope==='online'?'online':'project',documentIds,language:en?'en':'zh',
    output:clean(request.output)||(en?'Concrete molecules, 2D structures, evidence and unresolved questions':'具体分子、二维结构、依据与未决问题'),missingEssentials:(request.missingEssentials||[]).map(v=>clean(v,300)).slice(0,2),
    targetPerCategory:Math.max(5,Math.min(10,Number(request.targetPerCategory)||5)),repairRounds:Math.max(0,Math.min(4,Number.isInteger(request.repairRounds)?request.repairRounds:2))};
  if(!contract.goal||!contract.variableComponent)contract.missingEssentials.push(en?'Please specify the reaction goal and the component to explore.':'请说明本轮反应目标和需要探索的组分。');
  if(contract.componentCount&&contract.fixedComponents.length<contract.componentCount-1)contract.missingEssentials.push(en?'Please identify the fixed components so the intended reaction scope is preserved.':'请明确需要固定的组分身份；不会擅自更换反应。');
  const affected=[...new Set(request.affectedCategories||[])].filter(id=>unique.some(c=>c.id===id));
  return {action:request.action,contract,affectedCategories:request.action==='start'?unique.map(c=>c.id):affected,previousId:previous?.id||null};
}
export function categoryInputHash(contract,category){
  const {categories,excludedCategories,missingEssentials,output,targetPerCategory,repairRounds,...scope}=contract;
  // Preserve hashes of saved known categories when only their display label changes.
  const known=SUBSTRATE_CATEGORIES.find(c=>c.id===category.id);
  return digest({scope,category:known?{...category,name:known.name}:category});
}
export function explorationContext(run){return run?{id:run.id,version:run.version,status:run.status,contract:run.contract,categories:run.tasks?.map(t=>({id:t.category.id,state:t.state,coverage:t.result?.coverage})),authority:'Versioned task scope; candidates and scientific conclusions remain provisional.'}:null;}

export const categoryPlanSchema={name:'substrate_category_queries_v1',schema:obj({queries:arr(str,3),focus:str})};
export const categoryAnswerSchema={name:'substrate_category_candidates_v1',schema:obj({
  summary:str,candidates:arr(obj({name:str,smiles:str,rationale:str,reactionSites:arr(str,4),uncertainty:arr(str,4),scopeFit:{type:'string',enum:['fits','uncertain','outside']},scopeReason:str,
    evidence:arr(obj({sourceId:str,quote:str,relation:{type:'string',enum:['direct','analogous','contrary']},useClaim:str}),4)}),10),
  gaps:arr(str,6),
})};

export async function prepareSubstrateCandidates(drafts,sources,contract,category){
  const records=[],en=contract.language==='en';
  for(const draft of (drafts||[]).slice(0,10)){
    if(!clean(draft.name,160))continue;
    const rawSmiles=clean(draft.smiles,2000),encoding=await encodeMolecule(rawSmiles);
    const concrete=encoding.status==='validated'&&!/[*>|]/.test(rawSmiles);
    const rejected=[];
    let nameStructure='unverified';
    const known=CHEMICAL_ENTITIES.find(e=>e.aliases.some(a=>a.toLowerCase()===clean(draft.name,160).toLowerCase()));
    if(concrete&&knownNameSmiles[known?.id]){
      const comparison=await compareMoleculeIdentity(knownNameSmiles[known.id],encoding.canonicalSmiles);
      nameStructure=comparison.exact?'known-name-match':comparison.connectivityExact?'stereochemistry-unverified':'mismatch';
      if(nameStructure==='mismatch')rejected.push(en?'Name does not match the locally known molecular structure':'名称与本地已知化合物结构不一致');
    }
    if(!concrete)rejected.push(en?'Structure is missing, contains wildcards or cannot be parsed':'结构缺失、含通配符或无法解析');
    const evidence=(draft.evidence||[]).slice(0,4).flatMap(e=>{
      const source=sources.find(s=>s.id===e.sourceId),quote=clean(e.quote,1200);
      if(!source||quote.length<8||!source.text?.includes(quote))return [];
      return [{source:{...source,text:undefined,members:undefined},quote,relation:e.relation,useClaim:clean(e.useClaim,500),verification:'quote-matched; applicability-unreviewed'}];
    });
    if(draft.scopeFit!=='fits')rejected.push(draft.scopeFit==='outside'?(en?'Outside the current research scope':'与本轮目标不符'):(en?'Applicability to the fixed components or target remains unverified':'与固定组分或目标的适用关系待核实'));
    if(concrete){
      if(category.smarts&&!(await matchSmarts(encoding.canonicalSmiles,category.smarts)).matched)rejected.push(en?'Structure does not match the category rule':'结构未通过本类别规则检查');
      const inventory=contract.excludedElements?.length?await moleculeElementInventory(encoding.canonicalSmiles):null;
      for(const element of contract.excludedElements||[])if(inventory?.elements.some(e=>e.symbol===element))rejected.push(en?`Contains excluded element ${element}`:`含已排除元素 ${element}`);
    }
    const scaffold=concrete?await moleculeScaffoldSignature(encoding.canonicalSmiles):null;
    const contrary=evidence.some(e=>e.relation==='contrary');
    const identityKey=concrete?digest(encoding.canonicalSmiles):digest({invalid:rawSmiles,name:clean(draft.name)});
    records.push({identityKey,name:clean(draft.name,160),rawSmiles,canonicalSmiles:concrete?encoding.canonicalSmiles:'',svg:concrete?await depictMolecule(encoding.canonicalSmiles):null,
      fingerprint:concrete?encoding.morganFingerprint:'',scaffold:scaffold?{method:scaffold.method,key:digest(scaffold.signature),label:en?({'环及连接骨架分组':'Ring and linker scaffold grouping','无环重原子图分组':'Acyclic heavy-atom graph grouping'}[scaffold.label]||scaffold.label):scaffold.label}:null,
      categoryId:category.id,rationale:clean(draft.rationale),reactionSites:(draft.reactionSites||[]).map(v=>clean(v,120)),uncertainty:(draft.uncertainty||[]).map(v=>clean(v,300)),scopeReason:clean(draft.scopeReason,500),evidence,
      verification:{structure:concrete?'parsed':'invalid',nameStructure,useEvidence:contrary?'contrary':evidence.length?'quoted-unreviewed':'hypothesis-only',experiment:'not-tested'},
      disposition:rejected.length?'excluded':contrary?'caution':'candidate',exclusionReasons:rejected});
  }
  return records;
}

export function assessCoverage(records,contract,{searched=true,toolErrors=[],modelGaps=[]}={}){
  const en=contract.language==='en';
  const unique=[...new Map(records.map(c=>[c.identityKey,c])).values()],valid=unique.filter(c=>c.disposition==='candidate'&&c.verification.structure==='parsed');
  const groups=new Set(valid.map(c=>c.scaffold?.key).filter(Boolean));
  const diverse=[];for(const c of [...valid].sort((a,b)=>Number(b.evidence?.length>0)-Number(a.evidence?.length>0)))if(!diverse.some(d=>d.scaffold?.key===c.scaffold?.key&&tanimotoSimilarity(d.fingerprint,c.fingerprint)>=.8))diverse.push(c);
  const gaps=[...modelGaps];
  if(valid.length<contract.targetPerCategory)gaps.push(en?`Eligible concrete candidates: ${valid.length}/${contract.targetPerCategory}; the target is not a quota`:`具体有效候选 ${valid.length}/${contract.targetPerCategory}；数量目标不是凑数配额`);
  if(valid.length>2&&(groups.size<Math.min(3,valid.length)||diverse.length<Math.min(3,valid.length)))gaps.push(en?'Scaffold or fingerprint coverage is concentrated; prioritize different core structures':'骨架或指纹覆盖集中，需要优先查找不同核心结构');
  if(unique.some(c=>c.verification.structure==='invalid'))gaps.push(en?'Some candidates lack a parseable concrete structure':'部分候选缺少可解析的具体结构');
  if(valid.some(c=>!c.evidence?.length))gaps.push(en?'Some candidates are hypotheses without verifiable source passages':'部分候选只有假设，缺少可核对的原文依据');
  if(unique.some(c=>c.disposition==='excluded'))gaps.push(en?'Candidates outside the scope or structural category have been excluded':'已隔离偏离范围或结构类别不符的候选');
  if(unique.some(c=>c.verification.useEvidence==='contrary'))gaps.push(en?'Contrary evidence requires review of its applicability':'存在反对证据，需要人工审阅适用边界');
  if(toolErrors.length)gaps.push(...toolErrors.map(e=>en?`Tool did not complete: ${e}`:`工具未完成：${e}`));
  return {status:toolErrors.length?'tool-failure':!searched?'unexplored':unique.some(c=>c.verification.useEvidence==='contrary')?'contrary':gaps.length?'insufficient':'covered',uniqueMolecules:valid.length,scaffoldGroups:groups.size,diverseRepresentatives:diverse.length,representativeKeys:diverse.map(c=>c.identityKey),gaps:[...new Set(gaps)].slice(0,14)};
}
