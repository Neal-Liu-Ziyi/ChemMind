// User-authorized runtime deployment validation, not scientific source approval.
// Run from the repository with --env-file and an existing rasterized-paper manifest.
import {readFile,writeFile,access} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {createResearchProgram,createResearchProject} from '../../apps/api/src/services/research-service.mjs';
import {ingestLiteratureDocument} from '../../apps/api/src/services/literature-service.mjs';
import {getPaddleOcrStatus,createPaddleOcrEvaluationCase,executePaddleOcrEvaluationCase,createPaddleOcrEvaluationSet,decidePaddleOcrDeployment} from '../../apps/api/src/services/paddle-ocr-service.mjs';
import {closeDatabase} from '../../apps/api/src/repositories/database.mjs';
const [manifestFile,receiptFile]=process.argv.slice(2);
if(!manifestFile||!receiptFile)throw new Error('Supply frozen fixture manifest and new deployment receipt path');
try{await access(receiptFile);throw new Error('Receipt already exists');}catch(e){if(e.code!=='ENOENT')throw e;}
const manifest=JSON.parse(await readFile(manifestFile,'utf8'));
if(manifest.kind!=='rasterized-paper-regression'||manifest.fixtures?.length!==2||manifest.independentScanQualityValidated!==false)throw new Error('Invalid regression manifest');
const hash=b=>createHash('sha256').update(b).digest('hex');
for(const f of manifest.fixtures)if(hash(await readFile(f.path))!==f.sha256||hash(await readFile(f.source))!==f.sourceSha256)throw new Error('Fixture source hash mismatch');
try{
 const status=await getPaddleOcrStatus();if(!status.installed)throw new Error('Runtime is not installed');
 const {program}=await createResearchProgram({name:'系统运行验证（非科研项目）',description:'Server Python/OCR compatibility checks; not experimental evidence or independent scan-quality evaluation.'});
 const state=await createResearchProject({programId:program.id,name:'Python 3.11 OCR 部署验证',objective:'验证服务器 OCR 的来源、隔离和运行版本。',constraints:['仅使用服务器现有文献生成的回归扫描页。'],successCriteria:['两个固定页面通过 OCR 来源校验。'],budgetNotes:'Local CPU only.',safetyConstraints:['No network or scientific-record authority.'],stopConditions:['Stop on source, runtime or verification mismatch.']});
 const ids=[],evaluations=[];
 await writeFile(receiptFile,JSON.stringify({state:'running',projectId:state.project.id,programId:program.id,independentScanQualityValidated:false}),{flag:'wx',mode:0o600});
 for(const [i,f] of manifest.fixtures.entries()){
  const doc=await ingestLiteratureDocument(state.project.id,{title:f.title,doi:'',originalFilename:`server-ocr-regression-${i+1}.pdf`},await readFile(f.path));ids.push(doc.id);
  const c=await createPaddleOcrEvaluationCase({name:f.title,projectId:state.project.id,documentId:doc.id,expectedPageCount:1,expectedTerms:f.expectedTerms,researcherConfirmed:true,idempotencyKey:`server-${status.profile.profileHash}-${i}`});
  const r=await executePaddleOcrEvaluationCase(c.case.id,{reason:'User-authorized server runtime installation regression; not independent scientific evaluation.',researcherConfirmed:true,idempotencyKey:`server-${c.case.id}`});
  if(r.evaluation.status!=='passed')throw new Error('OCR evaluation did not pass');evaluations.push(r.evaluation);
 }
 const {set}=await createPaddleOcrEvaluationSet({evaluationRunIds:evaluations.map(e=>e.id),researcherConfirmed:true,idempotencyKey:`server-${status.profile.profileHash}`});
 if(set.status!=='passed')throw new Error('OCR set did not pass');
 await decidePaddleOcrDeployment({evaluationSetId:set.id,action:'activate',expectedSetHash:set.setHash,expectedProfileHash:set.profileHash,expectedModelDigest:set.modelDigest,expectedRuntimeHash:set.runtimeHash,reason:'User requested synchronization and activation of server Python/OCR runtime. Rasterized development-page regression passed; independent scan/scientific quality is not established.',researcherConfirmed:true,idempotencyKey:`server-activate-${set.id}`});
 const current=await getPaddleOcrStatus();if(!current.ready)throw new Error('Activated runtime is not ready');
 const result={state:'completed',projectId:state.project.id,programId:program.id,documents:ids,evaluationSetId:set.id,profileHash:set.profileHash,ready:current.ready,versions:current.versions,independentScanQualityValidated:false};
 await writeFile(receiptFile,JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result));
}finally{await closeDatabase();}
