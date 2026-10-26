import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {documentParserSettings} from './document-parser-settings.mjs';
import {normalizeQuote} from './procurement-policy.mjs';
const exec=promisify(execFile),script=fileURLToPath(new URL('../../../../services/document-parser/procurement_table.py',import.meta.url));
const aliases={name:['name','名称','化合物','化合物名称','试剂名称'],cas:['cas','cas号','cas编号'],smiles:['smiles'],supplier:['supplier','供应商','厂家'],sku:['sku','货号','产品编号'],lot:['lot','批次','批次编号','库存批次编号'],form:['form','形态','盐型','规格形态'],purity:['purity','纯度'],concentration:['concentration','浓度'],amount:['amount','包装量','包装数量','库存量','数量'],unit:['unit','单位'],price:['price','价格','单价','报价'],currency:['currency','币种'],country:['country','国家','发货国家'],shipsTo:['shipsto','可配送国家','配送地区'],date:['date','日期','报价日期','核对日期'],shipping:['shipping','运费'],tax:['tax','税费'],leadDays:['leaddays','交期','到货天数'],kind:['kind','类型'],url:['url','链接','报价链接']};
export const PROCUREMENT_COLUMNS=Object.keys(aliases);
export function mapProcurementTables(tables){
 const rows=[],errors=[];for(const table of tables){
  const headerIndex=table.rows.findIndex(r=>r.some(c=>aliases.cas.includes(String(c||'').trim().toLowerCase()))||r.some(c=>String(c||'').trim().toLowerCase()==='smiles'));
  if(headerIndex<0){errors.push(`${table.sheet}：未找到 CAS 或 SMILES 表头`);continue;}
  const headers=table.rows[headerIndex].map(h=>Object.keys(aliases).find(k=>aliases[k].includes(String(h||'').trim().toLowerCase())));
  if(new Set(headers.filter(Boolean)).size!==headers.filter(Boolean).length){errors.push(`${table.sheet}：重复字段需核对`);continue;}
  for(const [n,values] of table.rows.slice(headerIndex+1).entries()){
   if(!values.some(v=>v!==null&&String(v).trim()))continue;
   const row=Object.fromEntries(headers.flatMap((h,i)=>h?[[h,values[i]??'']]:[]));
   if(['库存','stock'].includes(row.kind))row.kind='inventory';
   if(!row.cas&&!row.smiles){errors.push(`${table.sheet}:${headerIndex+n+2}：缺少化合物身份`);continue;}
   const source={sheet:table.sheet,row:headerIndex+n+2};
   try{rows.push({...normalizeQuote(row,{source}),source});}catch(e){rows.push({...row,status:'unverified',source,issue:e.message});errors.push(`${table.sheet}:${headerIndex+n+2}：${e.message}`);}
  }
 }
 return {rows,errors,requiresReview:true};
}
export async function parseProcurementFile(filename,bytes){
 if(bytes.length>10*1024*1024)throw new Error('采购文件不能超过 10 MB。');const ext=path.extname(filename).toLowerCase();if(!['.csv','.tsv','.xlsx','.pdf'].includes(ext))throw new Error('支持 CSV、TSV、XLSX 或 PDF。');
 const dir=await mkdtemp(path.join(tmpdir(),'auto-r-procurement-')),file=path.join(dir,`source${ext}`);
 try{await writeFile(file,bytes,{mode:0o600});const running=exec(documentParserSettings().python,['-I','-B',script],{timeout:30000,maxBuffer:8*1024*1024});running.child.stdin.end(JSON.stringify({path:file}));let result;try{result=await running;}catch(e){let message;try{message=JSON.parse(e.stdout).error;}catch{}throw new Error(message||'文件解析失败，请检查共享 Python 环境或改用 CSV。');}return mapProcurementTables(JSON.parse(result.stdout).tables);}finally{await rm(dir,{recursive:true,force:true});}
}
