import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {evaluateMolecularImages,MOLECULAR_EVALUATION_VERSION} from '../src/services/molecular-image-evaluation.mjs';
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
test('quality status rejects inconsistent summaries and source rows even with a matching report hash',async t=>{
 const base=await mkdtemp(path.join(os.tmpdir(),'auto-r-quality-report-'));t.after(()=>rm(base,{recursive:true,force:true}));const directory='ocsr-quality-test';await mkdir(path.join(base,directory));
 const suite={version:MOLECULAR_EVALUATION_VERSION,split:'development',sourceKind:'synthetic',trainingOverlap:'unknown',cases:['CCO','F/C=C/F','[NH4+].[Cl-]'].map((referenceSmiles,i)=>({id:`C${i}`,family:`family-${i}`,imagePath:`image-${i}.png`,imageSha256:String(i).repeat(64),referenceSmiles,source:{uri:'synthetic:report-test'}}))};
 const backend={model:'UniParser/MolParser-Mobile',revision:'10017d84555dedc7e5fe897fe6ad80a448dd3be2',device:'cpu',workerHash:createHash('sha256').update(await readFile(new URL('../../../services/document-parser/molecular_region.py',import.meta.url))).digest('hex')};
 const original=await evaluateMolecularImages(suite,{backend,orientationCheck:true,verifyImage:async()=>{},predict:async batch=>({backend,predictions:batch.map((c,i)=>{const raw=i===1?'F/C=C\\F':c.id==='C0'?'CCO':'[NH4+].[Cl-]';return {id:c.id,raw,alternateRaw:raw};})})});
 await writeFile(path.join(base,directory,'frozen-input.json'),JSON.stringify(suite));
 const status=async report=>{const text=JSON.stringify(report);await writeFile(path.join(base,directory,'report.json'),text);await writeFile(path.join(base,'ocsr-quality-current.json'),JSON.stringify({directory,reportHash:createHash('sha256').update(text).digest('hex')}));return getMolecularQualityStatus(base);};
 assert.equal((await status(original)).available,true);
 for(const mutate of [r=>r.exact++,r=>r.rows[1].id=r.rows[0].id,r=>r.rows[0].referenceSmiles='CC',r=>r.rows[0].imageSha256='f'.repeat(64),r=>r.rows[0].raw='N',r=>r.rows[0].orientationGate.alternateRaw='N',r=>r.families[0].exact=0,r=>r.stereoTypes.tetrahedral=1,r=>r.orientationGate.incorrectAccepted=0,r=>r.sourceKind='researcher-reviewed']){
  const changed=structuredClone(original);mutate(changed);const result=await status(changed);assert.equal(result.available,false);assert.equal(result.reason,'report-unverified');
 }
});
