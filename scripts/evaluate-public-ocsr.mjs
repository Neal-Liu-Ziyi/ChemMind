import {DEFAULT_PYTHON_EXECUTABLE} from '@auto-r/agent';
import {readFile,writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {evaluateMolecularImages,molecularEvaluationMarkdown,validateMolecularEvaluationSuite} from '../apps/api/src/services/molecular-image-evaluation.mjs';
import {MOLECULAR_IMAGE_PROFILE} from '../apps/api/src/services/molecular-image-policy.mjs';
import {scientificGraphHash} from '../apps/api/src/services/scientific-graph-policy.mjs';
const input=process.argv[2],replay=process.argv.includes('--replay');if(!input)throw new Error('Supply a frozen public benchmark suite');
const root=process.cwd(),suitePath=path.resolve(input),directory=path.dirname(suitePath),suite=JSON.parse(await readFile(suitePath,'utf8'));
if(!directory.startsWith(path.join(root,'runtime/evaluations')+path.sep)||suite.sourceKind!=='public-benchmark')throw new Error('Use a frozen public suite in the local evaluation directory');
const validation=validateMolecularEvaluationSuite(suite);
const previousCheckpoint=replay?JSON.parse(await readFile(path.join(directory,'checkpoint.json'),'utf8')):null;
if(replay&&(previousCheckpoint.suiteHash!==validation.suiteHash||previousCheckpoint.completed!==suite.cases.length||previousCheckpoint.rows.length!==suite.cases.length||previousCheckpoint.rows.some((r,i)=>r.id!==suite.cases[i].id||r.imageSha256!==suite.cases[i].imageSha256||r.referenceSmiles!==suite.cases[i].referenceSmiles)))throw new Error('Cached predictions belong to a different or incomplete suite');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),backend={model:'UniParser/MolParser-Mobile',revision:'10017d84555dedc7e5fe897fe6ad80a448dd3be2',device:'cpu',workerHash:hash(await readFile('services/document-parser/molecular_region.py')),orientationProfile:MOLECULAR_IMAGE_PROFILE,consistency:true};
if(replay){const previous=JSON.parse(await readFile(path.join(directory,'backend.json'),'utf8'));if(scientificGraphHash(previous)!==scientificGraphHash(backend))throw new Error('Cannot replay predictions under a changed backend');}else await writeFile(path.join(directory,'backend.json'),JSON.stringify(backend,null,2));
const report=await evaluateMolecularImages(suite,{backend,orientationCheck:true,verifyImage:async(file,digest)=>{if(hash(await readFile(file))!==digest)throw new Error('Frozen image changed');},checkpoint:async state=>{await writeFile(path.join(directory,'checkpoint.json'),JSON.stringify(state,null,2));console.log(JSON.stringify({phase:'scored',completed:state.completed,total:suite.cases.length}));},predict:async batch=>{
 const rawFile=path.join(directory,`predictions-${batch[0].id}.json`);
 const raw=replay?JSON.parse(await readFile(rawFile,'utf8')):await new Promise((resolve,reject)=>{
  const child=spawn(process.env.AUTO_R_PYTHON_EXECUTABLE||DEFAULT_PYTHON_EXECUTABLE,['-I','-B',path.join(root,'services/document-parser/molecular_region.py')],{cwd:directory,env:{PATH:process.env.PATH,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',TOKENIZERS_PARALLELISM:'false'},stdio:['pipe','pipe','pipe']});let out='',err='';
  const timer=setTimeout(()=>child.kill('SIGTERM'),300000);child.stdout.on('data',b=>{out+=b;if(out.length>2000000)child.kill('SIGTERM');});child.stderr.on('data',b=>err=(err+b).slice(-4000));child.on('error',reject);child.on('close',code=>{clearTimeout(timer);if(code!==0)return reject(new Error(err||'Local recognition failed'));try{resolve(JSON.parse(out.trim().split('\n').at(-1)));}catch(e){reject(e);}});
  child.stdin.end(JSON.stringify({images:batch.map(c=>c.imagePath),consistency:true}));
 });
 if(raw.model!==backend.model||raw.revision!==backend.revision||raw.device!==backend.device||raw.consistencyRequested!==true)throw new Error('Unexpected prediction backend');
 if(!Array.isArray(raw.predictions)||raw.predictions.length!==batch.length||raw.predictions.some((p,i)=>p.imageIndex!==i))throw new Error('Prediction batch does not match frozen image order');
 if(!replay)await writeFile(rawFile,JSON.stringify(raw,null,2));
 const predictions=raw.predictions.map(p=>({id:batch[p.imageIndex]?.id,raw:p.raw,truncated:p.truncated,unknownTokens:p.unknownTokens,alternateRaw:p.alternateRaw,alternateTruncated:p.alternateTruncated,alternateUnknownTokens:p.alternateUnknownTokens}));
 if(replay)for(const p of predictions){
  const prior=previousCheckpoint.rows.find(r=>r.id===p.id);
  if(!prior)throw new Error('Cached prediction identity changed');
  if(prior.predictionHash){if(prior.predictionHash!==scientificGraphHash(p))throw new Error('Cached prediction changed');}
  else if(prior.raw!==p.raw||prior.orientationGate?.alternateRaw!==p.alternateRaw||!!p.truncated!==(prior.status==='truncated')||!!p.unknownTokens!==(prior.status==='unknown-token')||p.alternateTruncated||p.alternateUnknownTokens||!['agrees','disagrees'].includes(prior.orientationGate?.consistency))throw new Error('Legacy prediction receipt cannot be rebound safely');
 }
 return {backend,predictions};
}});
await writeFile(path.join(directory,'report.json'),JSON.stringify(report,null,2));await writeFile(path.join(directory,'report.md'),molecularEvaluationMarkdown(report));
if(!process.argv.includes('--no-publish'))await writeFile(path.join(root,'runtime/evaluations/ocsr-quality-current.json'),JSON.stringify({directory:path.basename(directory),reportHash:hash(await readFile(path.join(directory,'report.json')))}));
console.log(JSON.stringify({directory,replay,total:report.total,exact:report.exact,connectivityExact:report.connectivityExact,standardInchiExact:report.standardInchiExact,stereoTypes:report.stereoTypes,stereoCases:report.stereoCases,stereoExact:report.stereoExact,orientationGate:report.orientationGate}));
