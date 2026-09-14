import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {evaluateMolecularImages} from '../src/services/molecular-image-evaluation.mjs';
import {MOLECULAR_IMAGE_PROFILE} from '../src/services/molecular-image-policy.mjs';

test('cached public benchmark predictions remain bound to image identity and raw output without publishing test results',async t=>{
 const root=path.resolve(new URL('../../..',import.meta.url).pathname),base=path.join(root,'runtime/evaluations');await mkdir(base,{recursive:true});const directory=await mkdtemp(path.join(base,'ocsr-quality-replay-test-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const hash=b=>createHash('sha256').update(b).digest('hex'),bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/f9sAAAAASUVORK5CYII=','base64'),imagePath=path.join(directory,'case.png');await writeFile(imagePath,bytes);
 const backend={model:'UniParser/MolParser-Mobile',revision:'10017d84555dedc7e5fe897fe6ad80a448dd3be2',device:'cpu',workerHash:hash(await readFile(path.join(root,'services/document-parser/molecular_region.py'))),orientationProfile:MOLECULAR_IMAGE_PROFILE,consistency:true};
 const suite={version:'molecular-image-evaluation-v1',split:'development',sourceKind:'public-benchmark',trainingOverlap:'unknown',cases:[{id:'C1',family:'fixture',imagePath,imageSha256:hash(bytes),referenceSmiles:'CCO',source:{uri:'test:replay-only'}}]};
 const prediction={id:'C1',raw:'OCC<sep>',truncated:false,unknownTokens:false,alternateRaw:'CCO<sep>',alternateTruncated:false,alternateUnknownTokens:false};let checkpoint;
 await evaluateMolecularImages(suite,{backend,orientationCheck:true,verifyImage:async()=>{},predict:async()=>({backend,predictions:[prediction]}),checkpoint:async s=>{checkpoint=s;}});
 const raw={...backend,consistencyRequested:true,predictions:[{...prediction,id:undefined,imageIndex:0}]};
 const paths={suite:path.join(directory,'frozen-input.json'),backend:path.join(directory,'backend.json'),checkpoint:path.join(directory,'checkpoint.json'),raw:path.join(directory,'predictions-C1.json')};
 for(const [key,value]of Object.entries({suite,backend,checkpoint,raw}))await writeFile(paths[key],JSON.stringify(value));
 const marker=path.join(base,'ocsr-quality-current.json'),before=await readFile(marker).catch(e=>e.code==='ENOENT'?null:Promise.reject(e));
 const run=()=>promisify(execFile)(process.execPath,[path.join(root,'scripts/evaluate-public-ocsr.mjs'),paths.suite,'--replay','--no-publish'],{cwd:root,timeout:15000});
 await run();assert.equal(JSON.parse(await readFile(path.join(directory,'report.json'))).exact,1);assert.deepEqual(await readFile(marker).catch(e=>e.code==='ENOENT'?null:Promise.reject(e)),before);
 await writeFile(paths.raw,JSON.stringify({...raw,predictions:[{...raw.predictions[0],raw:'CCN<sep>'}]}));await assert.rejects(run(),/Cached prediction changed/);
 await writeFile(paths.raw,JSON.stringify(raw));await writeFile(imagePath,Buffer.from('changed'));await assert.rejects(run(),/Frozen image changed/);
 await writeFile(imagePath,bytes);await writeFile(paths.suite,JSON.stringify({...suite,trainingOverlap:'known-training'}));await assert.rejects(run(),/different or incomplete suite/);
});
