import {readFile,mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {evaluateMolecularImages,validateMolecularEvaluationSuite,molecularEvaluationMarkdown} from '../apps/api/src/services/molecular-image-evaluation.mjs';
const source=process.argv[2];if(!source||process.argv.length!==3)throw new Error('Supply one frozen OCSR evaluation directory');
const directory=path.resolve(source),hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const suiteBytes=await readFile(path.join(directory,'frozen-input.json')),reportBytes=await readFile(path.join(directory,'report.json')),suite=JSON.parse(suiteBytes),prior=JSON.parse(reportBytes);
if(validateMolecularEvaluationSuite(suite).suiteHash!==prior.suiteHash||!prior.backendVerified||!prior.backend)throw new Error('Original evaluation binding is incomplete');
const predictions=new Map(),inputs=[];
for(let offset=0;offset<suite.cases.length;offset+=16){
 const batch=suite.cases.slice(offset,offset+16),file=path.join(directory,`predictions-${batch[0].id}.json`),bytes=await readFile(file),raw=JSON.parse(bytes);
 if(['model','revision','device'].some(key=>raw[key]!==prior.backend[key])||!Array.isArray(raw.predictions))throw new Error('Original prediction backend mismatch');
 const seen=new Set();for(const p of raw.predictions){if(!Number.isInteger(p.imageIndex)||!batch[p.imageIndex]||seen.has(p.imageIndex)||typeof p.raw!=='string'||typeof p.truncated!=='boolean'||typeof p.unknownTokens!=='boolean')throw new Error('Invalid original prediction binding');seen.add(p.imageIndex);const id=batch[p.imageIndex].id;if(prior.rows.find(r=>r.id===id)?.raw!==p.raw)throw new Error('Original report and raw prediction disagree');predictions.set(id,{...p,id});}
 inputs.push({file,sha256:hash(bytes)});
}
const report=await evaluateMolecularImages(suite,{backend:prior.backend,orientationCheck:!!prior.orientationGate,verifyImage:async(file,expected)=>{if(hash(await readFile(file))!==expected)throw new Error('Frozen image changed');},predict:async batch=>({backend:prior.backend,predictions:batch.map(c=>predictions.get(c.id)).filter(Boolean)})});
report.replay={sourceDirectory:directory,sourceReportHash:hash(reportBytes),sourceSuiteHash:hash(suiteBytes),predictionFiles:inputs,inferencePerformed:false};
await mkdir('runtime/evaluations',{recursive:true});const output=await mkdtemp('runtime/evaluations/ocsr-quality-replay-');
await writeFile(path.join(output,'frozen-input.json'),suiteBytes);await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2));await writeFile(path.join(output,'report.md'),molecularEvaluationMarkdown(report)+'\n\n本次重放已有冻结图像和原始预测，没有重新运行模型，也没有替换当前界面的评估报告。\n');
console.log(JSON.stringify({directory:output,total:report.total,exact:report.exact,stereoTypes:report.stereoTypes,stereoExact:report.stereoExact,families:report.families,currentReportReplaced:false}));
