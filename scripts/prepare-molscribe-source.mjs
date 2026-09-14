import {access,mkdir,mkdtemp,readFile,rename} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import path from 'node:path';
if(process.argv.slice(2).some(arg=>!['--with-preprocessing-reference','--with-decoder-reference','--with-tokenizer-reference'].includes(arg)))throw new Error('Unknown source preparation option');
const revision='7296a30413eb55436702011efdff78131f66d162',parent=path.resolve('runtime/vendor'),directory=path.join(parent,'MolScribe-7296a304'),run=promisify(execFile);
const git=async(cwd,args)=>(await run('git',['-C',cwd,...args],{timeout:120000,maxBuffer:1000000})).stdout.trim();
const verify=async cwd=>{
 if(await git(cwd,['rev-parse','HEAD'])!==revision||await git(cwd,['status','--porcelain']))throw new Error('Pinned vendor checkout differs; existing files were not overwritten');
 const hash=createHash('sha256').update(await readFile(path.join(cwd,'molscribe/transformer/swin_transformer.py'))).digest('hex');
 if(hash!=='d2d8c253006a13aa95ad8a422c3982c44f6a5b22bab750f08d59836f43f44d5c')throw new Error('Unexpected Swin source');
 await access(path.join(cwd,'LICENSE'));return hash;
};
let exists=true;try{await access(directory);}catch(error){if(error.code!=='ENOENT')throw error;exists=false;}
if(!exists){await mkdir(parent,{recursive:true});const temporary=await mkdtemp(path.join(parent,'MolScribe-download-'));await git(temporary,['init']);await git(temporary,['remote','add','origin','https://github.com/thomas0809/MolScribe.git']);await git(temporary,['fetch','--depth','1','origin',revision]);await git(temporary,['checkout','--detach',revision]);await verify(temporary);await rename(temporary,directory);}
console.log(JSON.stringify({directory,revision,sourceHash:await verify(directory),dependenciesInstalled:false,weightsDownloaded:false}));
if(process.argv.includes('--with-tokenizer-reference')){
 const reference=path.join(parent,'SmilesPE-e5f27dfe'),referenceRevision='e5f27dfea0778966818ac0a9dd23ac646c62707d';
 const check=async cwd=>{if(await git(cwd,['rev-parse','HEAD'])!==referenceRevision||await git(cwd,['status','--porcelain']))throw new Error('Tokenizer reference checkout differs; existing files were not overwritten');await access(path.join(cwd,'LICENSE'));const sha=createHash('sha256').update(await readFile(path.join(cwd,'SmilesPE/pretokenizer.py'))).digest('hex');if(sha!=='a62087b5ccbb84a3abf90a1f7474656f7875a1a9daec3875bb13fd3b13e32f4b')throw new Error('Tokenizer reference source changed');return sha;};
 let present=true;try{await access(reference);}catch(error){if(error.code!=='ENOENT')throw error;present=false;}
 if(!present){const temp=await mkdtemp(path.join(parent,'SmilesPE-reference-'));await git(temp,['init']);await git(temp,['remote','add','origin','https://github.com/XinhaoLi74/SmilesPE.git']);await git(temp,['fetch','--depth','1','origin',referenceRevision]);await git(temp,['checkout','--detach',referenceRevision]);await check(temp);await rename(temp,reference);}
 console.log(JSON.stringify({reference,revision:referenceRevision,sourceHash:await check(reference),installed:false}));
}
if(process.argv.includes('--with-preprocessing-reference')){
 const reference=path.join(parent,'Albumentations-1.1.0'),referenceRevision='dd0c5dbf1b28d7e78f1fbd93139089e04144cfd3';
 const check=async cwd=>{if(await git(cwd,['rev-parse','HEAD'])!==referenceRevision||await git(cwd,['status','--porcelain']))throw new Error('Reference checkout differs; existing files were not overwritten');const sha=createHash('sha256').update(await readFile(path.join(cwd,'albumentations/augmentations/functional.py'))).digest('hex');if(sha!=='2bf08c95ecf75d2065d2f1ea3544977cf5b5af446b956fca848ad3331db80870')throw new Error('Reference preprocessing source changed');return sha;};
 let present=true;try{await access(reference);}catch(error){if(error.code!=='ENOENT')throw error;present=false;}
 if(!present){const temp=await mkdtemp(path.join(parent,'Albumentations-reference-'));await git(temp,['init']);await git(temp,['remote','add','origin','https://github.com/albumentations-team/albumentations.git']);await git(temp,['fetch','--depth','1','origin',referenceRevision]);await git(temp,['checkout','--detach',referenceRevision]);await check(temp);await rename(temp,reference);}
 console.log(JSON.stringify({reference,revision:referenceRevision,sourceHash:await check(reference),installed:false}));
}
if(process.argv.includes('--with-decoder-reference')){
 const reference=path.join(parent,'OpenNMT-py-2.2.0'),referenceRevision='9f5abd1cea8915f4d6cc74d8a68791acd6f5acc1';
 const check=async cwd=>{if(await git(cwd,['rev-parse','HEAD'])!==referenceRevision||await git(cwd,['status','--porcelain']))throw new Error('Decoder reference checkout differs; existing files were not overwritten');await access(path.join(cwd,'LICENSE.md'));const sha=createHash('sha256').update(await readFile(path.join(cwd,'onmt/modules/multi_headed_attn.py'))).digest('hex');if(sha!=='2faa727affb34409da736cbb0090f9a8863ff474c41ac89e33b034a269e7e15d')throw new Error('Decoder reference source changed');return sha;};
 let present=true;try{await access(reference);}catch(error){if(error.code!=='ENOENT')throw error;present=false;}
 if(!present){const temp=await mkdtemp(path.join(parent,'OpenNMT-reference-'));await git(temp,['init']);await git(temp,['remote','add','origin','https://github.com/OpenNMT/OpenNMT-py.git']);await git(temp,['fetch','--depth','1','origin',referenceRevision]);await git(temp,['checkout','--detach',referenceRevision]);await check(temp);await rename(temp,reference);}
 console.log(JSON.stringify({reference,revision:referenceRevision,sourceHash:await check(reference),installed:false}));
}
