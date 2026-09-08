import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';

// Use the system's download client for public literature. No browser sessions,
// publisher credentials, curlrc options or automatic redirects are inherited.
// The caller authorizes each URL before invoking this transport.
export async function fetchPublicLiterature(input,{signal,headers={}}={}) {
  const url=new URL(input);
  if(url.protocol!=='https:'||url.username||url.password)throw new Error('Invalid public literature URL');
  signal?.throwIfAborted();
  const directory=await mkdtemp(path.join(tmpdir(),'auto-r-public-download-'));
  const bodyPath=path.join(directory,'body'),headerPath=path.join(directory,'headers');
  try {
    const status=await new Promise((resolve,reject)=>{
      const child=spawn('curl',['-q','--proto','=https','--silent','--show-error','--connect-timeout','8','--max-time','25','--max-filesize',String(25*1024*1024),'--max-redirs','0','--header',`Accept: ${headers.accept||'application/pdf'}`,'--dump-header',headerPath,'--output',bodyPath,'--write-out','%{http_code}','--url',url.toString()],{stdio:['ignore','pipe','ignore'],signal});
      let output='';child.stdout.on('data',chunk=>{output+=chunk.toString();});
      child.on('error',reject);
      child.on('close',code=>code===0&&/^\d{3}$/.test(output)?resolve(Number(output)):reject(Object.assign(new Error('Public download transport failed'),{code:code===63?'OPEN_ACCESS_PDF_TOO_LARGE':'OPEN_ACCESS_PROVIDER_FAILED'})));
    });
    signal?.throwIfAborted();
    const [bytes,rawHeaders]=await Promise.all([readFile(bodyPath),readFile(headerPath,'utf8')]);
    const responseHeaders=new Headers();
    const finalHeaders=rawHeaders.trim().split(/\r?\n\r?\n/).at(-1)||'';
    for(const line of finalHeaders.split(/\r?\n/)){
      const separator=line.indexOf(':');if(separator<1)continue;
      const key=line.slice(0,separator).trim().toLowerCase();
      if(['content-type','content-length','location','retry-after'].includes(key))responseHeaders.set(key,line.slice(separator+1).trim());
    }
    return new Response([204,205,304].includes(status)?null:bytes,{status,headers:responseHeaders});
  } finally {await rm(directory,{recursive:true,force:true});}
}
