import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {encodeMolecule} from '@auto-r/chemistry';
import {documentParserSettings} from './document-parser-settings.mjs';
import {CONDITION_FIELDS} from './research-scheme-policy.mjs';

const exec=promisify(execFile);
const script=fileURLToPath(new URL('../../../../services/document-parser/experiment_workbook.py',import.meta.url));
const labels=Object.fromEntries(CONDITION_FIELDS);
const basisLabels={reported:'文献报道',researcher:'用户指定','transfer-proposal':'迁移建议（未验证）',unknown:'待确认'};
const numeric=value=>/^[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?$/.test(String(value).trim())&&Number.isFinite(Number(value))?Number(value):value;
const current=p=>!!p&&p.basis!=='unknown'&&p.evidence?.source?.available!==false&&p.value!=='';
const chemical=m=>m?.canonicalSmiles||(m?.status==='validated'?m.smiles:'')||'';
const parameterValue=p=>current(p)?numeric(p.value):'待确认';
const comments=p=>[basisLabels[p?.basis]||'待确认',p?.evidence?.source?.available===false?'原文已变化，不再作为当前数值依据':'',p?.rationale,p?.userQuote,p?.evidence?.quote].filter(Boolean).join('\n');

// Pure conversion of saved records: export never asks a model for new facts.
// Columns follow the actual reaction arity, products and relevant conditions.
export async function schemeWorkbookData(run){
 const r=run.result||{},screens=r.screenings||[];
 if(!screens.length)throw Object.assign(new Error('还没有可导出的实验条件行，请等待方案生成或补充缺失的底物信息。'),{statusCode:409});
 const allProducts=r.products||[],candidates=r.candidates||[],requested=run.request?.tableColumns||[];
 const experiments=screens.map(s=>{
  const products=allProducts.filter(p=>p.candidateId===s.candidateId),valid=products.filter(p=>p.usable),candidate=candidates.find(c=>c.id===s.candidateId);
  const proposed=r.conversationReactions?.find(c=>c.candidateId===s.candidateId);
  const reactants=proposed?.reactants.map(m=>({name:m.name,canonicalSmiles:m.smiles}))||valid[0]?.reactants||products[0]?.reactants||candidate?.reactants||[candidate?{name:candidate.name,canonicalSmiles:candidate.canonicalSmiles}:{}];
  return {screen:s,products,valid,reactants,proposed,candidate};
 });
 const columns=[{id:'label',title:'实验编号',width:14},{id:'purpose',title:'实验目的 / 本组变化',width:38}];
 for(let i=0;i<Math.max(...experiments.map(e=>e.reactants.length));i++){
  columns.push({id:`reactant${i}`,title:`底物 ${i+1}`,width:24});
  columns.push({id:`smiles${i}`,title:`底物 ${i+1} SMILES`,width:30});
 }
 const essential=['amount','equivalents','solvent','temperature','time','workup','measurement'];
 const fields=[...new Set(screens.flatMap(s=>Object.keys(s.parameters||{})))].filter(field=>essential.includes(field)||
   requested.some(name=>name===field||name.includes(labels[field]||field))||screens.some(s=>{const p=s.parameters?.[field];return current(p)||p?.rationale||p?.userQuote||p?.evidence;}));
 // Unknown optional conditions omitted by every row do not become empty columns.
 // Explicitly requested fields and the saved scheme's essential unknowns remain.
 for(const field of fields){
  const values=screens.map(s=>s.parameters?.[field]).filter(Boolean),units=[...new Set(values.filter(current).map(p=>p.unit||''))];
  const unit=units.length===1?units[0]:'';
  columns.push({id:`parameter:${field}`,title:`${labels[field]||field}${unit?` (${unit})`:''}`,width:['workup','measurement'].includes(field)?38:24,field,unit,mixedUnits:units.length>1});
 }
 const productCount=Math.max(1,...experiments.map(e=>e.valid.length));
 for(let i=0;i<productCount;i++){
  columns.push({id:`product${i}`,title:productCount===1?'可能产物（预测）':`可能产物 ${i+1}（竞争预测）`,width:28});
  columns.push({id:`productSmiles${i}`,title:`产物 ${i+1} SMILES（预测）`,width:32});
 }
 // CAS and exact mass are optional requested data, never inferred from a name.
 const wantMass=requested.some(v=>/E\.M\.|精确质量|exact.mass/i.test(v)),wantCas=requested.some(v=>/CAS/i.test(v));
 for(let i=0;i<Math.max(...experiments.map(e=>e.reactants.length));i++){
  if(wantCas)columns.push({id:`cas${i}`,title:`底物 ${i+1} CAS（待核对）`,width:23});
  if(wantMass)columns.push({id:`mass${i}`,title:`底物 ${i+1} 精确质量 (Da)`,width:24});
 }
 if(wantMass)columns.push({id:'productMass',title:'产物 1 精确质量 (Da)',width:24});
 for(const name of requested){
  if(/条件|底物|产物|结构|smiles|cas|E\.M\.|精确质量|exact.mass|substrate|product|condition/i.test(name))continue;
  if(columns.some(c=>c.title.includes(name)||name.includes(labels[c.field]||c.title)))continue;
  columns.push({id:`requested:${name}`,title:name,width:25});
 }
 columns.push({id:'status',title:'方案状态',width:28},{id:'gaps',title:'执行前待确认',width:50});
 const provenance=[['实验编号','参数 / 对象','保存值','单位','依据类型','来源 / 位置','原文或用户指定','解释 / 待核对']];
 const rows=[];
 const massCache=new Map();
 const mass=async smiles=>{if(!smiles)return null;if(!massCache.has(smiles)){const encoded=await encodeMolecule(smiles);massCache.set(smiles,encoded.status==='validated'?encoded.descriptors.exactMolecularWeight:null);}return massCache.get(smiles);};
 for(const e of experiments){
  const {screen:s,reactants,valid,products}=e,cells={label:s.label,purpose:[s.purpose,s.difference].filter(Boolean).join('\n')};
  for(const [i,m] of reactants.entries()){cells[`reactant${i}`]=m.name||'名称待确认';cells[`smiles${i}`]=chemical(m)||'结构待确认';if(wantMass)cells[`mass${i}`]=await mass(chemical(m))??'待确认';if(wantCas)cells[`cas${i}`]='待核对';}
  for(const [i,p] of valid.entries()){cells[`product${i}`]=p.product?.name||p.title;cells[`productSmiles${i}`]=chemical(p.product)||'结构待确认';}
  if(!valid.length){cells.product0='产物结构待确认';cells.productSmiles0='待确认';}
  if(wantMass)cells.productMass=valid[0]?await mass(chemical(valid[0].product))??'待确认':'待确认';
  const notes={};
  for(const column of columns.filter(c=>c.field)){
   const p=s.parameters?.[column.field];
   cells[column.id]=p?parameterValue(p):'未指定';
   if(current(p)&&column.mixedUnits)cells[column.id]=`${p.value} ${p.unit||''}`.trim();
   notes[column.id]=comments(p);
   if(p)provenance.push([s.label,labels[column.field]||column.field,p.value||'未知',p.unit||'',p.evidence?.source?.available===false?'历史依据已变化':basisLabels[p.basis]||p.basis,
    [p.evidence?.source?.title,p.evidence?.source?.url,p.evidence?.source?.documentId,p.evidence?.source?.pages?.join(', ')].filter(Boolean).join('\n'),p.userQuote||p.evidence?.quote||'',p.rationale||'']);
  }
  const invalid=products.filter(p=>!p.usable).flatMap(p=>p.warnings||[]),gaps=[...(s.prerequisites||[]),...invalid,...(run.sourceWarnings||[]),...(run.scopeCurrent===false?['这是历史研究范围，请核对当前范围']:[]),...(!valid.length?['产物尚未明确']:[]),...(e.proposed?[e.proposed.uncertainty]:[])];
  cells.status=run.scopeCurrent===false?'历史草稿，需重新核对':gaps.length?'研究草稿，存在待确认项':'研究草稿，待实验人员审阅';
  cells.gaps=[...new Set(gaps)].join('；');
  provenance.push([s.label,'底物与产物',reactants.map(m=>m.name).join(' + '),'','研究假设（未实验验证）','',e.proposed?.selectionReason||e.candidate?.rationale||'',products.flatMap(p=>p.uncertainties||[]).join('；')]);
  rows.push({values:columns.map(c=>cells[c.id]??(c.id.startsWith('requested:')?'待确认':'')),comments:columns.map(c=>notes[c.id]||'')});
 }
 const controls=(r.controls||[]).map(c=>[c.purpose,c.change,c.expectedObservation,c.alternativeObservation,c.interpretation,(c.limitations||[]).join('；')]);
 return {version:run.version,title:r.contract?.goal||'实验方案',status:run.status,columns,rows,provenance,controls,
  notes:['根据本方案实际底物数量、产物和条件动态生成列；未指定不表示无需该条件，未知不等于 0。','预测产物和建议条件未经过实验验证；条件来源见“依据与待确认”。','SMILES 仅表示结构，不等于反应可行性验证。',...(wantMass?['精确质量由 RDKit 根据 SMILES 计算（Da，非平均摩尔质量），不能直接用来换算称量质量。']:[]),...(wantCas?['CAS 不根据名称或 SMILES 猜测，当前没有已核验注册号时保留待核对。']:[]),...(run.sourceWarnings||[])]};
}

export async function researchSchemeWorkbook(run){
 const data=await schemeWorkbookData(run);
 try{
  const running=exec(documentParserSettings().python,['-I','-B',script],{timeout:20000,maxBuffer:8*1024*1024,encoding:'buffer',env:{PATH:process.env.PATH}});
  running.child.stdin.end(JSON.stringify(data));
  const {stdout}=await running;
  if(stdout.length<100||stdout.subarray(0,2).toString()!=='PK')throw new Error('invalid workbook');
  return stdout;
 }catch(error){throw new Error(error.code==='ENOENT'||String(error.stderr).includes('ModuleNotFoundError')?'Excel 导出组件不可用，请检查共享 Python 环境中的 openpyxl。':'实验方案 Excel 生成失败，请重试；已保存的方案未改变。');}
}
