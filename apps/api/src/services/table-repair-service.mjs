import {execFile} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {nativeTableCandidates,validateTableImage,tableRepairHash,repairedTableAnnotation} from './table-repair-policy.mjs';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
async function recognizeCells(filename,cells,signal){
 return new Promise((resolve,reject)=>{
  const child=execFile('/usr/bin/swift',[path.join(root,'services/document-parser/table-cell-ocr.swift'),filename],{timeout:90000,maxBuffer:2*1024*1024,signal,env:{PATH:process.env.PATH,HOME:process.env.HOME,CLANG_MODULE_CACHE_PATH:'/tmp/auto-r-swift-cache'}},(error,stdout)=>{if(error)return reject(Object.assign(new Error('Local table image check failed'),{code:'TABLE_IMAGE_CHECK_FAILED'}));try{resolve(JSON.parse(stdout));}catch{reject(new Error('Invalid table image output'));}});
  child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify(cells));
 });
}
export async function inspectTableRegion(block,pdfBytes,filename,{ocr=recognizeCells,signal}={}){
 signal?.throwIfAborted();const task=getDocument({data:new Uint8Array(pdfBytes),useWorkerFetch:false,isEvalSupported:false,useSystemFonts:true});
 let candidates;
 try{
  const doc=await task.promise,page=await doc.getPage(block.locators[0].pageNumber),viewport=page.getViewport({scale:1});if(page.rotate)throw new Error('Rotated table page requires separate validation');
  const content=await page.getTextContent();const items=content.items.filter(i=>i.str?.trim()).map(i=>{const [x,y]=viewport.convertToViewportPoint(i.transform[4],i.transform[5]);return {text:i.str,font:i.fontName,x:x/viewport.width,y:y/viewport.height,width:i.width/viewport.width,height:i.height/viewport.height};});
  if(items.length>20000)throw new Error('Table page text exceeds local repair limit');
  candidates=nativeTableCandidates(block,items);
 }finally{await task.destroy();}
 const results=[];
 if(candidates.length>3)return {state:'needs-review',reason:'too-many-native-text-layers',reviewStatus:'unreviewed'};
 for(const candidate of candidates){
  signal?.throwIfAborted();const region=block.content.assets[0].bbox;
  const cells=candidate.rows.flat().filter(c=>/^\s*(?:[<>≤≥]\s*)?\d+(?:\.\d+)?\s*$/.test(c.text)).map(c=>({row:c.row,column:c.column,bbox:[(c.bbox[0]-region[0])/(region[2]-region[0]),(c.bbox[1]-region[1])/(region[3]-region[1]),(c.bbox[2]-region[0])/(region[2]-region[0]),(c.bbox[3]-region[1])/(region[3]-region[1])]}));
  if(cells.some(c=>c.bbox.some(n=>!Number.isFinite(n)||n<0||n>1))){results.push({candidate,verification:{accepted:false,reason:'cell-outside-source-image'}});continue;}
  const checks=await ocr(filename,cells,signal),verification=validateTableImage(candidate,checks);results.push({candidate,verification,checks});
 }
 const accepted=results.filter(r=>r.verification.accepted);
 if(accepted.length!==1)return {state:'needs-review',reason:!candidates.length?'native-grid-not-recovered':accepted.length?'multiple-valid-text-layers':'image-text-disagreement',candidates:results.map(r=>({rows:r.candidate.rows.length,...r.verification})),reviewStatus:'unreviewed'};
 const {candidate,verification,checks}=accepted[0],hash=tableRepairHash({candidate,checks});
 return {state:'accepted',reason:'unique-native-grid-image-agreement',rows:candidate.rows.length,checked:verification.checked,annotation:repairedTableAnnotation(block,candidate,hash),checks,reviewStatus:'unreviewed',sourceImageHash:block.content.assets[0].sha256};
}
