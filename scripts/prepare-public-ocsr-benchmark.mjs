import {DEFAULT_PYTHON_EXECUTABLE} from '@auto-r/agent';
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {compareMoleculeIdentity} from '@auto-r/chemistry';
import {validateMolecularEvaluationSuite,MOLECULAR_EVALUATION_VERSION} from '../apps/api/src/services/molecular-image-evaluation.mjs';

const root=process.cwd(),python=process.env.AUTO_R_PYTHON_EXECUTABLE||DEFAULT_PYTHON_EXECUTABLE;
const run=(mode,input)=>new Promise((resolve,reject)=>{
 const child=spawn(python,['-I','-B',path.join(root,'scripts/public-ocsr-data.py'),mode],{stdio:['pipe','pipe','pipe']});let out='',err='';
 child.stdout.on('data',b=>{out+=b;if(out.length>64*1024*1024)child.kill();});child.stderr.on('data',b=>err=(err+b).slice(-4000));child.on('error',reject);child.on('close',code=>{if(code!==0)return reject(new Error(err||`Dataset preparation exited ${code}`));try{resolve(JSON.parse(out));}catch(e){reject(e);}});child.stdin.end(input?JSON.stringify(input):'');
});
const hash=s=>createHash('sha256').update(s).digest('hex'),seed='auto-r-uob-public-2026-09-13-v1';
const data=await run('metadata'),eligible=[],excluded=[],seenIds=new Set();
for(const r of data.rows){
 if(seenIds.has(r.sourceId))throw new Error('Duplicate publisher case identity');seenIds.add(r.sourceId);
 if(typeof r.referenceSmiles!=='string'||r.referenceSmiles.length>2000||/[|*<>]/.test(r.referenceSmiles)||r.width*r.height>16000000){excluded.push({sourceId:r.sourceId,reason:'unsupported-reference-or-image'});continue;}
 const checked=await compareMoleculeIdentity(r.referenceSmiles,r.referenceMol);
 if(checked.status!=='exact'){excluded.push({sourceId:r.sourceId,reason:'mol-smiles-inconsistency',status:checked.status});continue;}
 eligible.push({...r,canonicalSmiles:checked.reference.canonicalSmiles,stereo:checked.reference.hasStereo,selectionKey:hash(seed+':'+r.sourceId+':'+r.imageSha256)});
}
const ordered=eligible.sort((a,b)=>a.selectionKey.localeCompare(b.selectionKey)),unique=[],images=new Map(),identities=new Set();
const conflictingImages=new Set(ordered.filter(r=>{const prior=images.get(r.imageSha256);images.set(r.imageSha256,r.canonicalSmiles);return prior&&prior!==r.canonicalSmiles;}).map(r=>r.imageSha256));
images.clear();
for(const r of ordered){
 const reason=conflictingImages.has(r.imageSha256)?'conflicting-image-labels':images.has(r.imageSha256)?'duplicate-image':identities.has(r.canonicalSmiles)?'duplicate-structure':null;
 if(reason){excluded.push({sourceId:r.sourceId,reason});continue;}
 images.set(r.imageSha256,r.canonicalSmiles);identities.add(r.canonicalSmiles);unique.push(r);
}
const stereo=unique.filter(r=>r.stereo),plain=unique.filter(r=>!r.stereo),chosen=[...stereo.slice(0,16),...plain.slice(0,64-Math.min(16,stereo.length))];
if(chosen.length!==64)throw new Error('Insufficient eligible public cases for the fixed sample');
const base=path.join(root,'runtime/evaluations');await mkdir(base,{recursive:true});const directory=await mkdtemp(path.join(base,'ocsr-quality-public-'));
const cases=chosen.map((r,i)=>({id:`UOB-${String(i+1).padStart(3,'0')}`,family:r.stereo?'stereo-bearing':'no-specified-stereo',imagePath:path.join(directory,`UOB-${String(i+1).padStart(3,'0')}.png`),imageSha256:r.imageSha256,referenceSmiles:r.referenceSmiles,source:{uri:`https://huggingface.co/datasets/hheiden/UOB_OCSR_benchmark/tree/${data.revision}`,datasetRevision:data.revision,datasetSha256:data.datasetSha256,datasetSplit:'train',rowIndex:r.index,publisherId:r.sourceId,molSha256:r.molSha256,labelOrigin:'Catalogue identifier to InChI/MOL; mirror SMILES converted from MOL. Not individual manual image annotations.'}}));
const sampling={seed,rule:'SHA-256 order; at most 16 stereo-bearing structures, fill remaining slots with non-stereo structures; exact MOL/SMILES agreement; unique image and canonical identity; selected before any prediction',totalRows:data.rows.length,eligibleUnique:unique.length,stereoEligible:stereo.length,selected:cases.length,selectedStereo:Math.min(16,stereo.length),excluded};
const suite={version:MOLECULAR_EVALUATION_VERSION,split:'held-out',sourceKind:'public-benchmark',trainingOverlap:'unknown',benchmark:{name:'UOB OCSR Benchmark',publisher:'hheiden / original UOB dataset',sourceUri:'https://huggingface.co/datasets/hheiden/UOB_OCSR_benchmark',revision:data.revision,sha256:data.datasetSha256,licenseAsDeclared:'mit',labelOrigin:'Identifier-derived labels; not manual image annotation',sampling},cases};
const seal=validateMolecularEvaluationSuite(suite);
await run('extract',{directory,cases:chosen.map((r,i)=>({id:cases[i].id,index:r.index,sourceId:r.sourceId,imageSha256:r.imageSha256}))});
await writeFile(path.join(directory,'frozen-input.json'),JSON.stringify(suite,null,2));await writeFile(path.join(directory,'sampling.json'),JSON.stringify({...sampling,...seal},null,2));
console.log(JSON.stringify({directory,suiteHash:seal.suiteHash,totalRows:data.rows.length,eligible:unique.length,stereoEligible:stereo.length,selected:cases.length,selectedStereo:sampling.selectedStereo,exclusions:excluded.length}));
