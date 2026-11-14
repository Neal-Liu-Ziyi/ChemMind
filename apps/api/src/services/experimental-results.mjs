import {digest,mcpError,validateRows} from './mcp-policy.mjs';
import {depictMolecule} from '../../../../packages/chemistry/src/rdkit-encoder.mjs';

export const EXPERIMENT_VERSION='experimental-results-v1';
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const eligible=r=>r.yieldStatus==='recorded'&&!r.duplicateStatus&&typeof r.yieldPercent==='number'&&Number.isFinite(r.yieldPercent)&&r.yieldPercent>=0&&r.yieldPercent<=100;
const substrates=r=>[1,2,3].map(i=>r[`substrate${i}Smiles`]||'');
const comparable=r=>substrates(r).filter(Boolean).length>=2&&[1,2,3].every(i=>!r[`substrate${i}Raw`]||r[`substrate${i}Smiles`]);
export function analyzeExperiments(rows){
 validateRows(rows);
 if(rows.some(r=>r.schemaVersion!=='chemistry-final-v1'||!r.recordId||!r.sourceHash||!r.identity))throw mcpError('请先通过实验汇总导入入口整理数据。');
 const included=rows.filter(eligible),groups=new Map();
 for(const r of included.filter(comparable)){
  // Same structure set and source section only. Never pool unrelated reactions or impute fixed conditions.
  const key=JSON.stringify([r.section,[...substrates(r)].filter(Boolean).sort()]);
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);
 }
 const comparisons=[...groups.values()].filter(g=>g.length>1).map(g=>{
  const factors=['solvent','ligand','catalyst'].filter(k=>g.every(r=>r[k])&&new Set(g.map(r=>r[k])).size>1);
  const sorted=[...g].sort((a,b)=>b.yieldPercent-a.yieldPercent);
  return {id:digest([g[0].section,substrates(g[0]).filter(Boolean).sort()]).slice(0,16),plate:g[0].plate,section:g[0].section,substrates:substrates(g[0]).filter(Boolean),
   factors,count:g.length,min:sorted.at(-1).yieldPercent,max:sorted[0].yieldPercent,best:sorted[0].experimentId,
   records:g.map(({recordId,experimentId,yieldPercent,solvent,ligand,catalyst,temperature,time,sourceSheet,sourceRow,yieldMethod})=>({recordId,experimentId,yieldPercent,solvent,ligand,catalyst,temperature,time,sourceSheet,sourceRow,yieldMethod})),
   limitations:['按底物结构和原表区段分组；同组不等于所有其他条件已控制。','时间、光源功率、用量等不完整，不能据此宣称因果影响或完整最优配方。','未确认独立重复实验，不生成误差线或显著性结论。']};
 }).sort((a,b)=>b.factors.length-a.factors.length||b.count-a.count);
 const excluded=rows.filter(r=>!eligible(r)).map(r=>({row:r.sourceRow,recordId:r.recordId,experimentId:r.experimentId,sourceSheet:r.sourceSheet,sourceRow:r.sourceRow,reason:r.duplicateStatus?'实验编号重复，需确认是否同一次实验':`产率待核对：${r.yieldRaw||'空白'}`}));
 const plates=[...new Set(rows.map(r=>r.plate))];
 const feedback=comparisons.map(g=>({groupId:g.id,plate:g.plate,summary:`${g.plate} 同一底物组合记录 ${g.count} 组结果，产率范围 ${g.min}–${g.max}%。已测最高为 ${g.best}（${g.max}%）。`,
  actions:[`优先独立复测 ${g.best}，同时保留一组低产率条件作为对照。`,
   '复测前补齐原记录缺失的时间、光照和用量；沿用本组固定底物，不自动替换或添加底物。',
   g.factors.length?`以 ${g.factors.map(k=>({solvent:'溶剂',ligand:'配体',catalyst:'催化剂'}[k])).join('、')} 为候选考察因素，其他条件固定后安排下一轮。`:'先核对两次实验改变了哪些条件，再设计单因素比较。'],
  status:'proposed-not-validated'}));
 return {method:EXPERIMENT_VERSION,inputHash:digest(rows),totalRows:rows.length,includedRows:included.length,
  reviewRows:rows.filter(r=>r.yieldStatus!=='recorded').length,duplicateRows:rows.filter(r=>r.duplicateStatus).length,
  structureRows:rows.filter(comparable).length,productStructureRows:rows.filter(r=>r.productSmiles).length,
  excluded,plates,comparisons,feedback,limitations:['描述性回顾分析；不能将实验完成后的建议称为事先命中。','源表产率类型未统一；纯谱标记不代表分离收率。','产物图仅使用源表结构并标记待确认，不从质量数或推荐方案推断。'],
  verification:{status:'recomputed',scientificConclusion:'descriptive-only'}};
}

export function experimentalSummary(report){
 return {method:report.method,totalRows:report.totalRows,includedRows:report.includedRows,reviewRows:report.reviewRows,duplicateRows:report.duplicateRows,
  comparisons:report.comparisons.slice(0,12).map(({records,...g})=>({...g,records:[...records].sort((a,b)=>b.yieldPercent-a.yieldPercent).slice(0,3)})),
  feedback:report.feedback.slice(0,12),limitations:report.limitations};
}

export function heatmapSvg(group){
 if(!group)throw mcpError('请选择条件比较组。');
 const solvents=[...new Set(group.records.map(r=>r.solvent||'Not recorded'))];
 const combinations=[...new Set(group.records.map(r=>`${r.catalyst||'Not recorded'} | ${r.ligand||'Not recorded'}`))];
 const w=980,left=420,cw=(w-left-40)/solvents.length,h=120+combinations.length*52;
 const cells=combinations.flatMap((combo,i)=>solvents.map((solvent,j)=>{
  const rs=group.records.filter(r=>`${r.catalyst||'Not recorded'} | ${r.ligand||'Not recorded'}`===combo&&(r.solvent||'Not recorded')===solvent);
  // Multiple observations are displayed separately rather than averaged as confirmed replicates.
  const value=rs.length===1?rs[0].yieldPercent:null;
  const color=value===null?'#edf0f3':`hsl(195 55% ${95-value*.55}%)`;
  return `<g><title>${escape(rs.map(r=>`${r.experimentId}: ${r.yieldPercent}%`).join('; ')||'No observation')}</title><rect x="${left+j*cw}" y="${70+i*52}" width="${cw-3}" height="49" rx="4" fill="${color}"/><text x="${left+(j+.5)*cw}" y="${102+i*52}" text-anchor="middle" font-size="19" fill="${value>65?'white':'#173f52'}">${value!==null?`${value}%`:rs.length?`${rs.length} records`:'—'}</text></g>`;
 })).join('');
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="white"/><g font-family="Arial, sans-serif" fill="#263b45"><text x="24" y="28" font-size="20" font-weight="bold">${escape(group.plate)} · Recorded yields (%)</text>${solvents.map((s,j)=>`<text x="${left+(j+.5)*cw}" y="57" text-anchor="middle" font-size="17" font-weight="bold">${escape(s)}</text>`).join('')}${combinations.map((s,i)=>`<text x="20" y="${102+i*52}" font-size="15">${escape(s)}</text>`).join('')}${cells}<text x="24" y="${h-12}" font-size="12">Source observations only; unrecorded conditions are not assumed equal. No replicate averaging.</text></g></svg>`;
}

export async function depictExperiment(r){
 const molecules=[];
 for(let i=1;i<=3;i++)if(r[`substrate${i}Raw`])molecules.push({label:`底物 ${i}`,raw:r[`substrate${i}Raw`],smiles:r[`substrate${i}Smiles`],svg:r[`substrate${i}Smiles`]?await depictMolecule(r[`substrate${i}Smiles`]):null});
 if(r.productSmiles)molecules.push({label:'原表产物结构（待确认）',raw:r.productSmiles,smiles:r.productSmiles,svg:await depictMolecule(r.productSmiles)});
 return {...r,molecules};
}

export async function scopeSvg(rows){
 if(rows.length>60)throw mcpError('请先选择一个实验批次，结构图每次最多导出 60 条。');
 const width=1200,cw=600,ch=390,height=Math.max(ch,Math.ceil(rows.length/2)*ch);
 let content='';
 for(const [i,r] of rows.entries()){
  const x=i%2*cw,y=Math.floor(i/2)*ch;
  let molecules='';
  for(let j=1;j<=4;j++){
   if(j===4&&!r.productSmiles)continue;
   const smiles=j===4?r.productSmiles:r[`substrate${j}Smiles`],raw=j===4?r.productRaw:r[`substrate${j}Raw`];
   if(!raw&&!smiles)continue;
   const svg=smiles?await depictMolecule(smiles):null,mx=j===4?20:20+(j-1)*190,my=j===4?208:58;
   molecules+=`<text x="${mx}" y="${my+14}" font-size="12">${j===4?'Source product (unconfirmed)':`Substrate ${j}`}</text>${svg?`<svg x="${mx}" y="${my+20}" width="180" height="118" viewBox="0 0 280 180">${svg.replace(/^<svg[^>]*>/,'').replace(/<\/svg>\s*$/,'')}</svg>`:`<text x="${mx}" y="${my+70}" font-size="12">Structure unavailable</text>`}`;
  }
  if(!r.productSmiles)molecules+='<text x="20" y="270" font-size="13">Product structure not supplied</text>';
  content+=`<g transform="translate(${x} ${y})" font-family="Arial" fill="#253b48"><rect x="6" y="6" width="588" height="378" rx="8" fill="white" stroke="#d8e1e7"/><text x="20" y="32" font-size="16">${escape(r.experimentId)}</text>${molecules}<text x="350" y="270" font-weight="bold" font-size="28" fill="#1f7181">${eligible(r)?`${r.yieldPercent}%`:'Review'}</text><text x="20" y="370" font-size="12">${escape(r.sourceSheet)} row ${r.sourceRow} · ${r.yieldMethod==='NMR'?'NMR yield':'Yield method unspecified'}</text></g>`;
 }
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/>${content}</svg>`;
}
export function experimentsCsv(rows){
 const fields=['experimentId','plate','yieldPercent','yieldRaw','yieldUnit','yieldStatus','yieldMethod','duplicateStatus','solvent','catalyst','ligand','temperature','time','substrate1Smiles','substrate2Smiles','substrate3Smiles','productSmiles','productStatus','sourceFile','sourceSheet','sourceRow','yieldCell','mappingNote'];
 const cell=v=>`"${String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')}"`;
 return '\ufeff'+[fields.join(','),...rows.map(r=>fields.map(k=>cell(r[k])).join(','))].join('\r\n');
}
export function experimentFiles(rows,report){
 return [{name:'experimental-results.json',mediaType:'application/json',text:JSON.stringify({report,records:rows},null,2)},
  {name:'experimental-results.csv',mediaType:'text/csv',text:experimentsCsv(rows)},
  {name:'experimental-feedback.md',mediaType:'text/markdown',text:report.feedback.map(f=>`${f.summary}\n\n${f.actions.map(a=>`- ${a}`).join('\n')}`).join('\n\n')+'\n\n'+report.limitations.join('\n')},
  ...report.comparisons.slice(0,1).map(g=>({name:'condition-comparison.svg',mediaType:'image/svg+xml',text:heatmapSvg(g)}))];
}
