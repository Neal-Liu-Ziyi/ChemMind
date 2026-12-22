import {DEFAULT_PYTHON_EXECUTABLE} from '@auto-r/agent';
import {readFile,writeFile,mkdtemp,mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';
import {evaluateMolecularImages,validateMolecularEvaluationSuite,molecularEvaluationMarkdown} from '../apps/api/src/services/molecular-image-evaluation.mjs';
const source=process.argv[2];if(!source||process.argv.length!==3)throw new Error('Supply the original frozen OCSR evaluation directory');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),root=process.cwd(),original=path.resolve(source),suite=JSON.parse(await readFile(path.join(original,'frozen-input.json'),'utf8')),baseline=JSON.parse(await readFile(path.join(original,'report.json'),'utf8'));
if(validateMolecularEvaluationSuite(suite).suiteHash!==baseline.suiteHash)throw new Error('Original suite/report mismatch');
const worker=path.join(root,'services/document-parser/molecular_region.py'),workerHash=hash(await readFile(worker));
if(baseline.backend?.workerHash!==workerHash)throw new Error('Baseline used a different worker; this is not a matched preprocessing comparison');
await mkdir('runtime/evaluations',{recursive:true});const directory=await mkdtemp('runtime/evaluations/ocsr-grayscale-'),cases=[];
for(const c of suite.cases){const bytes=await readFile(c.imagePath);if(hash(bytes)!==c.imageSha256)throw new Error('Original image changed');const transformed=await sharp(bytes).greyscale().normalize().png().toBuffer(),imagePath=path.resolve(directory,c.id+'.png');await writeFile(imagePath,transformed);cases.push({...c,imagePath,imageSha256:hash(transformed),source:{...c.source,originalImagePath:c.imagePath,originalImageSha256:c.imageSha256,transformation:'sharp-grayscale-normalize-v1'}});}
const input={...suite,split:'development',cases};await writeFile(path.join(directory,'frozen-input.json'),JSON.stringify(input,null,2));
const backend={...baseline.backend,preprocessing:'sharp-grayscale-normalize-v1'};await writeFile(path.join(directory,'backend.json'),JSON.stringify(backend,null,2));console.log(JSON.stringify({directory,state:'frozen',cases:cases.length}));
const report=await evaluateMolecularImages(input,{backend,orientationCheck:!!baseline.orientationGate,verifyImage:async(file,expected)=>{if(hash(await readFile(file))!==expected)throw new Error('Transformed input changed');},checkpoint:async state=>{await writeFile(path.join(directory,'checkpoint.json'),JSON.stringify(state,null,2));},predict:async batch=>{
 const raw=await new Promise((resolve,reject)=>{const child=spawn(process.env.AUTO_R_PYTHON_EXECUTABLE||DEFAULT_PYTHON_EXECUTABLE,['-I','-B',worker],{cwd:path.resolve(directory),env:{PATH:process.env.PATH,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',TOKENIZERS_PARALLELISM:'false'},stdio:['pipe','pipe','pipe']});let out='',err='';const timer=setTimeout(()=>child.kill('SIGKILL'),120000);child.stdout.on('data',b=>{out+=b;if(out.length>1000000)child.kill('SIGKILL');});child.stderr.on('data',b=>err=(err+b).slice(-5000));child.once('error',error=>{clearTimeout(timer);reject(error);});child.once('close',code=>{clearTimeout(timer);if(code!==0)return reject(new Error(err||'OCSR process failed'));try{resolve(JSON.parse(out.trim().split('\n').at(-1)));}catch(error){reject(error);}});child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify({images:batch.map(c=>c.imagePath),consistency:!!baseline.orientationGate}));});
 if(hash(await readFile(worker))!==workerHash||['model','revision','device'].some(key=>raw[key]!==backend[key]))throw new Error('Backend changed during comparison');
 await writeFile(path.join(directory,`predictions-${batch[0].id}.json`),JSON.stringify(raw,null,2));console.log(JSON.stringify({batch:batch[0].id,completed:batch.length}));
 return {backend,predictions:raw.predictions.map(p=>({...p,id:batch[p.imageIndex]?.id}))};
}});
const comparison={baselineDirectory:original,baselineExact:baseline.exact,exact:report.exact,gained:report.rows.filter(r=>r.exact&&!baseline.rows.find(b=>b.id===r.id)?.exact).map(r=>r.id),lost:report.rows.filter(r=>!r.exact&&baseline.rows.find(b=>b.id===r.id)?.exact).map(r=>r.id),scope:'Development ablation on all original frozen cases; not an independent holdout or an activation decision.'};
await writeFile(path.join(directory,'report.json'),JSON.stringify({...report,comparison},null,2));await writeFile(path.join(directory,'report.md'),molecularEvaluationMarkdown(report)+`\n\n灰度对照：原始 ${baseline.exact}/${report.total}，灰度 ${report.exact}/${report.total}。改善案例：${comparison.gained.join(', ')||'无'}；退化案例：${comparison.lost.join(', ')||'无'}。当前报告选择及生产预处理未变。\n`);
console.log(JSON.stringify({directory,comparison,families:report.families}));
