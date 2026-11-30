import {validateRows,mcpError,digest} from './validation.mjs';
import {csvCell} from './csv.mjs';
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export const ANALYSIS_VERSION='descriptive-yield-v1';
export function analyzeRows(rows,{groupColumn,valueColumn,unit='percent',language='zh'}={}){
 validateRows(rows,language);
 const en=language==='en';
 if(!groupColumn||!valueColumn||!['percent','fraction','numeric'].includes(unit))throw mcpError(en?'Specify a group column, value column and valid unit.':'请指定分类列、数值列和数值单位。');
 if(!rows.some(r=>Object.hasOwn(r,groupColumn))||!rows.some(r=>Object.hasOwn(r,valueColumn)))throw mcpError(en?'The selected analysis columns are not present in the data.':'分析列不在当前数据中。');
 const groups=new Map(),excluded=[],duplicates=[],seen=new Set();
 rows.forEach((r,index)=>{
  const fingerprint=digest(r);if(seen.has(fingerprint))duplicates.push(index+1);seen.add(fingerprint);
  const group=String(r[groupColumn]??'').trim(),raw=r[valueColumn],text=String(raw??'').trim(),percent=text.endsWith('%');
  let value=typeof raw==='number'?raw:/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?%?$/i.test(text)?Number(text.replace('%','')):NaN;
  if(unit==='fraction'&&!percent)value*=100;
  if(!group||!text||!Number.isFinite(value)||Math.abs(value)>1e100||(unit!=='numeric'&&(value<0||value>100))||unit==='numeric'&&percent){excluded.push({row:index+1,reason:!group?(en?'Missing group':'分类缺失'):(en?'Missing value, inconsistent unit or value outside the allowed range':'数值缺失、单位不一致或超出范围')});return;}
  if(!groups.has(group))groups.set(group,[]);groups.get(group).push(value);
 });
 const summaries=[...groups].map(([group,values])=>{const n=values.length,sorted=[...values].sort((a,b)=>a-b),mean=values.reduce((a,b)=>a+b,0)/n;return {group,n,mean,median:n%2?sorted[(n-1)/2]:(sorted[n/2-1]+sorted[n/2])/2,min:sorted[0],max:sorted.at(-1),sd:n>1?Math.sqrt(values.reduce((sum,v)=>sum+(v-mean)**2,0)/(n-1)):null};}).sort((a,b)=>a.group.localeCompare(b.group));
 return {method:ANALYSIS_VERSION,inputHash:digest(rows),parameters:{groupColumn,valueColumn,unit},totalRows:rows.length,includedRows:rows.length-excluded.length,excluded,duplicateRows:duplicates,groups:summaries,limitations:en?['Descriptive statistics do not establish causal effects or reaction success probabilities.','Duplicate rows are flagged and retained; a researcher must determine whether they represent independent replicates.','Experimental confounding is not adjusted for, and no significance testing is performed.']:['描述性统计，不证明因果影响或反应成功概率。','重复行已标记但未自动删除；是否为独立重复实验需研究人员确认。','未调整实验条件混杂，未进行显著性检验。'],verification:{status:'recomputed',checks:en?['Row count conservation','Group sample sizes','Mean bounds']:['行数守恒','各组样本量','均值范围'],scientificConclusion:'descriptive-only'}};
}
export function analysisFiles(result,{language='en'}={}){
 const title=language==='zh'?'各组均值':'Group means';
 const valueLabel=language==='zh'?'数值':'value';
 const table=['group,n,mean,median,min,max,sd',...result.groups.map(g=>[g.group,g.n,g.mean,g.median,g.min,g.max,g.sd].map(csvCell).join(','))].join('\n');
 const height=Math.max(180,100+result.groups.length*42),max=Math.max(1,...result.groups.map(g=>Math.abs(g.mean))),zero=420;
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${height}" viewBox="0 0 900 ${height}"><rect width="900" height="${height}" fill="white"/><text x="24" y="28" font-family="Arial, sans-serif" font-size="18">${title} (${escape(result.parameters.unit==='numeric'?valueLabel:'%')})</text><line x1="${zero}" x2="${zero}" y1="45" y2="${height-20}" stroke="#aaa"/>${result.groups.map((g,i)=>{const y=70+i*42,w=Math.abs(g.mean)/max*260;return `<text x="24" y="${y}" font-family="Arial, sans-serif" font-size="13">${escape(g.group.slice(0,35))} (n=${g.n})</text><rect x="${g.mean<0?zero-w:zero}" y="${y-15}" width="${w}" height="22" fill="#4E79A7"/><text x="710" y="${y}" font-family="Arial, sans-serif" font-size="13">${g.mean.toFixed(2)}</text>`;}).join('')}</svg>`;
 return [{name:'analysis.json',mediaType:'application/json',text:JSON.stringify(result,null,2)},{name:'group-summary.csv',mediaType:'text/csv',text:'\ufeff'+table},{name:'group-means.svg',mediaType:'image/svg+xml',text:svg}];
}

export function checkData(rows,{language='zh'}={}){
 validateRows(rows,language);
 const columns=[...new Set(rows.flatMap(Object.keys))];
 return {totalRows:rows.length,columns,missingCells:rows.reduce((count,row)=>count+columns.filter(key=>!Object.hasOwn(row,key)||row[key]===null||typeof row[key]==='string'&&!row[key].trim()).length,0),duplicateRows:rows.length-new Set(rows.map(digest)).size};
}
