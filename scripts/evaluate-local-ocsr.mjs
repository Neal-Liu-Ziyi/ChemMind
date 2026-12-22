import {DEFAULT_PYTHON_EXECUTABLE} from '@auto-r/agent';
import {mkdir,writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import path from 'node:path';
import sharp from 'sharp';
import {depictMolecule,encodeMolecule} from '@auto-r/chemistry';
const root=path.resolve('runtime/evaluations/ocsr-synthetic');await mkdir(root,{recursive:true});
const smiles=['CCO','CC(=O)Oc1ccccc1C(=O)O','O=C(O)c1ccccc1','Cn1c(=O)c2c(ncn2C)n(C)c1=O','N[C@@H](C)C(=O)O'];
const images=[];for(const [i,s]of smiles.entries()){const file=path.join(root,`molecule-${i}.png`);await sharp(Buffer.from(await depictMolecule(s))).flatten({background:'white'}).png().toFile(file);images.push(file);}
const result=await new Promise((resolve,reject)=>{const c=spawn(process.env.AUTO_R_PYTHON_EXECUTABLE||DEFAULT_PYTHON_EXECUTABLE,['-I','-B','services/document-parser/molecular_region.py'],{env:{PATH:process.env.PATH,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',TOKENIZERS_PARALLELISM:'false'},stdio:['pipe','pipe','pipe']});let out='',err='';c.stdout.on('data',b=>out+=b);c.stderr.on('data',b=>err+=b);c.on('error',reject);c.on('exit',code=>{if(code!==0)return reject(new Error(err));try{resolve(JSON.parse(out.trim().split('\n').at(-1)));}catch(e){reject(e);}});c.stdin.end(JSON.stringify({images}));});
const rows=[];for(const [i,p]of result.predictions.entries()){const raw=p.raw.replace(/<sep>$/,'');const got=await encodeMolecule(raw),expected=await encodeMolecule(smiles[i]);rows.push({expected:expected.canonicalSmiles,raw:p.raw,parsed:got.status==='validated',exact:got.canonicalSmiles===expected.canonicalSmiles,truncated:p.truncated});}
const report={...result,predictions:rows,scope:'Five synthetic RDKit drawings; software/compatibility smoke test, not independent OCSR accuracy.'};await writeFile(path.join(root,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
