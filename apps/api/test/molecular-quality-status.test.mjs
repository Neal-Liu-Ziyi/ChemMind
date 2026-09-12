import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {evaluateMolecularImages} from '../src/services/molecular-image-evaluation.mjs';
import {getMolecularQualityStatus} from '../src/services/molecular-quality-status.mjs';

test('quality status binds the frozen suite, report and current worker and never grants independent acceptance',async t=>{
 const base=await mkdtemp(path.join(os.tmpdir(),'auto-r-quality-'));
 t.after(()=>rm(base,{recursive:true,force:true}));
 assert.deepEqual(await getMolecularQualityStatus(base),{available:false,reason:'not-run'});
 const directory=path.join(base,'ocsr-quality-fixture');await mkdir(directory);
 const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
 const backend={workerHash:digest(await readFile(new URL('../../../services/document-parser/molecular_region.py',import.meta.url)))};
 const suite={version:'molecular-image-evaluation-v1',split:'development',sourceKind:'synthetic',trainingOverlap:'unknown',cases:[{id:'C1',family:'plain',imagePath:'/fixture/image.png',imageSha256:'a'.repeat(64),referenceSmiles:'CCO',source:{uri:'synthetic-fixture'}}]};
 const report=await evaluateMolecularImages(suite,{backend,verifyImage:async()=>{},predict:async()=>({backend,predictions:[{id:'C1',raw:'OCC'}]})});
 const save=async value=>{const bytes=JSON.stringify(value);await writeFile(path.join(directory,'report.json'),bytes);await writeFile(path.join(base,'ocsr-quality-current.json'),JSON.stringify({directory:'ocsr-quality-fixture',reportHash:digest(bytes)}));};
 await writeFile(path.join(directory,'frozen-input.json'),JSON.stringify(suite));await save(report);
 let status=await getMolecularQualityStatus(base);assert.equal(status.available,true);assert.equal(status.currentBackend,true);assert.equal(status.referenceStructures,1);assert.equal(status.independentAcceptance,false);
 await save({...report,backend:{workerHash:'old'}});status=await getMolecularQualityStatus(base);assert.equal(status.available,true);assert.equal(status.currentBackend,false);
 await writeFile(path.join(directory,'report.json'),JSON.stringify(report));assert.equal((await getMolecularQualityStatus(base)).reason,'report-unverified');
 await save(report);await writeFile(path.join(directory,'frozen-input.json'),JSON.stringify({...suite,split:'held-out'}));assert.equal((await getMolecularQualityStatus(base)).reason,'report-unverified');
 await writeFile(path.join(base,'ocsr-quality-current.json'),JSON.stringify({directory:'../outside'}));assert.equal((await getMolecularQualityStatus(base)).reason,'report-unverified');
});
