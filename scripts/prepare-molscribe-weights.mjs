import {mkdir,mkdtemp,open,rename,stat,writeFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
const model={repository:'yujieq/MolScribe',revision:'a0189776b7415b82795c7ee81eed311bf5c8724b',file:'swin_base_char_aux_1m680k.pth',bytes:1134173494,sha256:'32821fa4ba8d17f9a92e374601438c5e757947dbf1141e9ad0ef51cccfa1c501',license:'MIT'};
const directory=path.resolve('runtime/models/MolScribe-a0189776'),destination=path.join(directory,model.file);
async function verify(file){const info=await stat(file);if(!info.isFile()||info.size!==model.bytes)throw new Error('Unexpected checkpoint size');const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);if(hash.digest('hex')!==model.sha256)throw new Error('Checkpoint SHA-256 mismatch');}
let exists=true;try{await stat(destination);}catch(error){if(error.code!=='ENOENT')throw error;exists=false;}
if(!exists){
 await mkdir(directory,{recursive:true});const temporary=await mkdtemp(path.join(directory,'download-')),file=path.join(temporary,model.file);
 const url=`https://huggingface.co/${model.repository}/resolve/${model.revision}/${model.file}`;
 const response=await fetch(url,{signal:AbortSignal.timeout(600000)});if(!response.ok||!response.body)throw new Error(`Model download HTTP ${response.status}`);
 const output=await open(file,'wx'),reader=response.body.getReader(),hash=createHash('sha256');let bytes=0,reported=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>model.bytes)throw new Error('Checkpoint exceeds expected size');hash.update(value);let offset=0;while(offset<value.length){const {bytesWritten}=await output.write(value,offset,value.length-offset);if(!bytesWritten)throw new Error('Checkpoint write made no progress');offset+=bytesWritten;}if(bytes-reported>=134217728){console.log(JSON.stringify({downloadedBytes:bytes,totalBytes:model.bytes}));reported=bytes;}}}finally{await output.close();await reader.cancel();}
 if(bytes!==model.bytes||hash.digest('hex')!==model.sha256)throw new Error('Downloaded checkpoint does not match the pinned LFS object');
 await rename(file,destination);
}
await verify(destination);await writeFile(path.join(directory,'source.json'),JSON.stringify(model,null,2));
console.log(JSON.stringify({...model,path:destination,verified:true,loaded:false}));
