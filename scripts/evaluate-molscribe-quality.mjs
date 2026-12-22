import {DEFAULT_PYTHON_EXECUTABLE} from '@auto-r/agent';
import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {evaluateMolecularImages,validateMolecularEvaluationSuite,molecularEvaluationMarkdown} from '../apps/api/src/services/molecular-image-evaluation.mjs';
const source=process.argv[2];if(!source||process.argv.length!==3)throw new Error('Supply the frozen baseline evaluation directory');
const root=process.cwd(),original=path.resolve(source),suite=JSON.parse(await readFile(path.join(original,'frozen-input.json'),'utf8')),baseline=JSON.parse(await readFile(path.join(original,'report.json'),'utf8'));
if(validateMolecularEvaluationSuite(suite).suiteHash!==baseline.suiteHash)throw new Error('Baseline binding mismatch');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const adapterFiles=['molscribe_region.py','molscribe_neural_compat.py','molscribe_swin_compat.py','molscribe_decoder_compat.py','molscribe_tokenizer_compat.py','molscribe_preprocess.py','molscribe_graph_compat.py'],adapterHashes={};
for(const name of adapterFiles)adapterHashes[name]=hash(await readFile(path.join(root,'services/document-parser',name)));
await mkdir('runtime/evaluations',{recursive:true});const directory=await mkdtemp('runtime/evaluations/molscribe-quality-');await writeFile(path.join(directory,'frozen-input.json'),JSON.stringify(suite,null,2));console.log(JSON.stringify({directory,cases:suite.cases.length,state:'frozen'}));
await writeFile(path.join(directory,'expected-backend.json'),JSON.stringify({model:'yujieq/MolScribe',revision:'a0189776b7415b82795c7ee81eed311bf5c8724b',weightsSha256:'32821fa4ba8d17f9a92e374601438c5e757947dbf1141e9ad0ef51cccfa1c501',adapterHashes},null,2));
let backend=null;
const report=await evaluateMolecularImages(suite,{orientationCheck:!!baseline.orientationGate,verifyImage:async(file,expected)=>{if(hash(await readFile(file))!==expected)throw new Error('Frozen image changed');},checkpoint:async value=>writeFile(path.join(directory,'checkpoint.json'),JSON.stringify(value,null,2)),predict:async batch=>{
 const raw=await new Promise((resolve,reject)=>{const child=spawn(process.env.AUTO_R_PYTHON_EXECUTABLE||DEFAULT_PYTHON_EXECUTABLE,['-I','-B',path.join(root,'services/document-parser/molscribe_region.py')],{cwd:root,env:{PATH:process.env.PATH},stdio:['pipe','pipe','pipe']});let out='',err='';const timer=setTimeout(()=>child.kill('SIGKILL'),180000);child.stdout.on('data',b=>{out+=b;if(out.length>4000000)child.kill('SIGKILL');});child.stderr.on('data',b=>err=(err+b).slice(-8000));child.on('error',error=>{clearTimeout(timer);reject(error);});child.on('close',code=>{clearTimeout(timer);if(code!==0)return reject(new Error(err||'Worker failed'));try{resolve(JSON.parse(out.trim().split('\n').at(-1)));}catch(error){reject(error);}});child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify({images:batch.map(c=>c.imagePath),consistency:!!baseline.orientationGate}));});
 if(!backend){backend=raw.backend;await writeFile(path.join(directory,'backend.json'),JSON.stringify(backend,null,2));}
 if(JSON.stringify(backend)!==JSON.stringify(raw.backend)||backend.model!=='yujieq/MolScribe'||backend.revision!=='a0189776b7415b82795c7ee81eed311bf5c8724b'||backend.weightsSha256!=='32821fa4ba8d17f9a92e374601438c5e757947dbf1141e9ad0ef51cccfa1c501'||JSON.stringify(backend.adapterHashes)!==JSON.stringify(adapterHashes))throw new Error('Unexpected or changed backend');
 await writeFile(path.join(directory,`predictions-${batch[0].id}.json`),JSON.stringify(raw,null,2));console.log(JSON.stringify({batch:batch[0].id,completed:batch.length}));
 return raw.predictions.map(p=>({...p,id:batch[p.imageIndex]?.id}));
}});
const comparison={baselineDirectory:original,baselineExact:baseline.exact,exact:report.exact,gained:report.rows.filter(r=>r.exact&&!baseline.rows.find(b=>b.id===r.id)?.exact).map(r=>r.id),lost:report.rows.filter(r=>!r.exact&&baseline.rows.find(b=>b.id===r.id)?.exact).map(r=>r.id)};
report.backend=backend;report.backendVerified=true;report.comparison=comparison;
await writeFile(path.join(directory,'report.json'),JSON.stringify(report,null,2));await writeFile(path.join(directory,'report.md'),molecularEvaluationMarkdown(report)+`\n\n同一固定输入对照：原模型 ${baseline.exact}/${report.total}，MolScribe ${report.exact}/${report.total}。改善：${comparison.gained.join(', ')||'无'}；退化：${comparison.lost.join(', ')||'无'}。生产模型与当前报告选择未改变。\n`);
console.log(JSON.stringify({directory,exact:report.exact,total:report.total,comparison,families:report.families}));
