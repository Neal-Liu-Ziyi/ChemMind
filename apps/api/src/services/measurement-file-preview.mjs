import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {documentParserSettings} from './document-parser-settings.mjs';
import {RESULT_REQUIRED_COLUMNS,parseMeasurementCsv,measurementTableRows,measurementImportPreview} from './measurement-csv.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..'),exec=promisify(execFile),hash=b=>createHash('sha256').update(b).digest('hex');

export async function previewMeasurementFile(file,experiments,{sheet}={}){
 if(!Buffer.isBuffer(file.contents)||file.contents.length>25*1024*1024||hash(file.contents)!==file.sha256)throw new Error('原始文件与保存版本不一致。');
 const format=path.extname(file.filename).slice(1).toLowerCase();
 let rows,metadata={format,selectedSheet:null,sheets:[],requiresSheetSelection:false};
 if(['csv','tsv'].includes(format))rows=parseMeasurementCsv(new TextDecoder('utf-8',{fatal:true}).decode(file.contents),format==='tsv'?'\t':',');
 else if(format==='xlsx'){
  if(sheet!==undefined&&(typeof sheet!=='string'||!sheet.length||sheet.length>31))throw new Error('工作表名称无效。');
  const scratch=await mkdtemp(path.join(os.tmpdir(),'auto-r-result-table-')),filename=path.join(scratch,'source.xlsx');
  try{
   await writeFile(filename,file.contents,{mode:0o600});
   let output;
   try{
    const running=exec(documentParserSettings().python,['-I','-B',path.join(root,'services/document-parser/measurement_workbook.py')],{timeout:20000,maxBuffer:13*1024*1024,env:{PATH:process.env.PATH},encoding:'utf8'});
    running.child.stdin.end(JSON.stringify({path:filename,sheet,requiredColumns:RESULT_REQUIRED_COLUMNS}));
    output=await running;
   }catch(error){
    let reason;try{reason=JSON.parse(String(error.stdout||'').trim().split('\n').at(-1)).error;}catch{}
    throw new Error(reason||(error.killed?'Excel 解析超时或内容过大，请拆分结果表。':error.code==='ENOENT'||String(error.stderr).includes('ModuleNotFoundError')?'Excel 读取组件不可用，请检查项目共享 Python 环境。':'Excel 无法解析，请核对文件格式与内容。'));
   }
   if(hash(await readFile(filename))!==file.sha256)throw new Error('解析期间原始文件发生变化。');
   const parsed=JSON.parse(output.stdout.trim().split('\n').at(-1));
   metadata={format,sheets:parsed.sheets,selectedSheet:parsed.selectedSheet,requiresSheetSelection:parsed.requiresSheetSelection};
   if(parsed.requiresSheetSelection)return {...metadata,drafts:[],errors:parsed.errors||[],warnings:[],formalRecordsWritten:false};
   rows=measurementTableRows(parsed.headers,parsed.rows);
  }finally{await rm(scratch,{recursive:true,force:true});}
 }else return {...metadata,drafts:[],errors:['原文件已保存；此格式尚未自动解析。'],warnings:[],formalRecordsWritten:false};
 const result=measurementImportPreview(rows,experiments,file),ignored=[...new Set(rows.flatMap(r=>r.unmappedColumns||[]))];
 return {...metadata,...result,warnings:[...result.warnings,...(ignored.length?[`未预填的额外列：${ignored.join('、')}；其内容保留在原文件中。`]:[])]};
}
