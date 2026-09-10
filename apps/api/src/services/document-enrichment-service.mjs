import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {realpath,unlink} from 'node:fs/promises';
import {query} from '../repositories/database.mjs';
import {authorizeStructure,getDocumentStructure} from '../repositories/literature-structure-repository.mjs';
import {classifyDocumentEnrichment,linkFormulaDefinitions} from './document-enrichment-policy.mjs';
import {documentParserSettings,readStructureAsset} from './literature-structure-service.mjs';
import {prepareLiteratureChunks} from '../repositories/literature-chunk-repository.mjs';
import {getLiteratureStorageRoot} from './literature-service.mjs';
const exec=promisify(execFile),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const work=new Map();
async function assetPath(structure,filename){
  if(!/^asset-\d+\.png$/.test(filename))throw new Error('Invalid region asset');
  const base=path.resolve(path.dirname(getLiteratureStorageRoot()),'structure'),target=path.resolve(base,structure.storage_path,filename);
  if(!target.startsWith(base+path.sep)||await realpath(target)!==target)throw new Error('Invalid region path');
  return target;
}
export async function enrichDocumentContent(projectId,documentId,extractionId,{ocr}={}){
  await authorizeStructure(projectId,documentId,undefined,true);
  const cached=(await query('SELECT * FROM literature_document_enrichments WHERE extraction_id=$1',[extractionId])).rows[0];if(cached)return cached;
  const structure=await getDocumentStructure(projectId,documentId,extractionId);
  if(structure.state!=='completed')throw new Error('Finish parsing first');
  const candidates=structure.blocks.filter(b=>b.kind==='figure'&&b.locators.some(l=>l.pageNumber===1)&&!structure.links.some(l=>l.to_block_id===b.id&&l.relation==='caption_of'));
  const paths={};for(const b of candidates)for(const a of b.content.assets||[])paths[a.filename]=await assetPath(structure,a.filename);
  let recognized={};
  if(ocr)recognized=await ocr(paths);
  else if(process.platform==='darwin'&&Object.keys(paths).length){
    const response=await exec('/usr/bin/swift',[path.join(root,'services/document-parser/decoration-ocr.swift'),...Object.values(paths)],{timeout:90000,maxBuffer:1024*1024,env:{...process.env,CLANG_MODULE_CACHE_PATH:'/tmp/auto-r-swift-cache'}});
    const texts=JSON.parse(response.stdout);recognized=Object.fromEntries(Object.entries(paths).map(([k,v])=>[k,texts[v]||'']));
  }
  const result=classifyDocumentEnrichment(structure.blocks,structure.links,recognized);
  await query('INSERT INTO literature_document_enrichments(extraction_id,metadata,removed_blocks) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[extractionId,{...result.metadata,recognition:process.platform==='darwin'?'apple-vision-local':'text-only'},JSON.stringify(result.removedBlocks)]);
  await prepareLiteratureChunks(projectId,documentId,extractionId);
  // Delete only confirmed derived decoration PNGs. The source PDF and immutable
  // parser provenance remain available for rebuilding an incorrectly removed crop.
  for(const item of result.removedBlocks){const block=structure.blocks.find(b=>b.id===item.blockId);for(const asset of block.content.assets||[])await unlink(paths[asset.filename]).catch(error=>{if(error.code!=='ENOENT')throw error;});}
  return result;
}
export async function transcribeFormulaRegion(projectId,documentId,extractionId,blockId,{run,signal}={}){
  await authorizeStructure(projectId,documentId,undefined,true);
  const structure=await getDocumentStructure(projectId,documentId,extractionId),block=structure.blocks.find(b=>b.id===blockId);
  if(block?.kind!=='equation'||!block.content.assets?.length)throw new Error('Formula region not found');
  const asset=block.content.assets[0];await readStructureAsset(projectId,documentId,extractionId,asset.filename);
  const cached=(await query('SELECT result FROM literature_formula_transcriptions WHERE extraction_id=$1 AND block_id=$2 AND asset_hash=$3',[extractionId,blockId,asset.sha256])).rows[0];if(cached)return {...cached.result,...linkFormulaDefinitions(cached.result.latex,cached.result.context||[])};
  const key=extractionId+':'+blockId;if(work.has(key))return work.get(key);if(work.size)throw new Error('另一处公式正在本地识别，请完成后重试。');
  const promise=(async()=>{
    const filename=await assetPath(structure,asset.filename),settings=documentParserSettings();
    const parsed=run?await run(filename):JSON.parse((await exec(settings.python,['-I','-B',path.join(root,'services/document-parser/formula_region.py'),filename],{timeout:90000,signal,maxBuffer:1024*1024,env:{...process.env,HF_HOME:settings.modelCache,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',OMP_NUM_THREADS:'4',TOKENIZERS_PARALLELISM:'false'}})).stdout.trim().split('\n').at(-1));
    if(typeof parsed.latex!=='string'||!parsed.latex.trim()||parsed.latex.length>8000)throw new Error('No usable formula transcription returned');
    const index=structure.blocks.indexOf(block),context=structure.blocks.slice(Math.max(0,index-3),index+4).filter(b=>b.id!==blockId&&b.content.text).map(b=>({blockId:b.id,text:b.content.text,locators:b.locators}));
    const result={...parsed,reviewStatus:'unreviewed',context,...linkFormulaDefinitions(parsed.latex,context),source:{blockId,asset:asset.filename,assetHash:asset.sha256,locators:block.locators}};
    await query('INSERT INTO literature_formula_transcriptions(extraction_id,block_id,asset_hash,result) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[extractionId,blockId,asset.sha256,result]);
    return result;
  })();work.set(key,promise);try{return await promise;}finally{work.delete(key);}
}
