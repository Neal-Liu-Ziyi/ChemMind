import {chromium} from 'playwright';
import {resolveAndAuthorizeNetworkEgress} from '@auto-r/agent';
import {acquisitionLinks,publicPaperUrl,MAX_ACQUISITION_BYTES,validateAcquiredPdf} from '../services/literature-acquisition-policy.mjs';

export async function authorizeBrowserUrl(value) {
  const safe=publicPaperUrl(value);if(!safe)throw new Error('Unsupported browser URL');
  return resolveAndAuthorizeNetworkEgress({url:safe,method:'GET',dataClass:'public'},[{baseUrl:new URL(safe).origin,methods:['GET'],dataClasses:['public']}]);
}

// This is a bounded, isolated public-page browser worker. It never inherits a
// researcher's cookies and never submits forms, solves challenges or buys access.
export async function acquireWithBrowser(paper,{signal,launch,authorize=authorizeBrowserUrl,onEvent=async()=>{}}={}) {
  const browser=await (launch?launch():chromium.launch({headless:true,...(process.env.AUTO_R_BROWSER_CHANNEL?{channel:process.env.AUTO_R_BROWSER_CHANNEL}:process.platform==='darwin'?{channel:'chrome'}:{} )}));
  const abort=()=>void browser.close().catch(()=>{});
  signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,75000);timer.unref();
  try {
    signal?.throwIfAborted();
    const context=await browser.newContext({acceptDownloads:true,serviceWorkers:'block'});
    await context.routeWebSocket('**/*',socket=>socket.close());
    let requests=0,result=null,reason='browser-no-full-text';const downloads=[];
    await context.route('**/*',async route=>{
      const request=route.request();
      try {
        if(++requests>100||request.method()!=='GET'||['image','media','font','websocket'].includes(request.resourceType()))return await route.abort();
        await authorize(request.url());
        await route.fallback();
      }catch{await route.abort().catch(()=>{});}
    });
    const handleDownload=download=>{
      const work=(async()=>{
        await authorize(download.url());
        const stream=await download.createReadStream();if(!stream)return;
        const chunks=[];let size=0;
        for await(const chunk of stream){size+=chunk.length;if(size>MAX_ACQUISITION_BYTES){await download.cancel();throw new Error('file-too-large');}chunks.push(chunk);}
        const bytes=Buffer.concat(chunks);await validateAcquiredPdf(bytes,paper);
        result={bytes,url:download.url()};
      })().catch(async error=>{reason=error.code==='PAPER_IDENTITY_UNCONFIRMED'?'source-mismatch':'browser-download-failed';await onEvent(reason,download.url(),String(error.message).slice(0,180));});
      downloads.push(work);
    };
    const page=await context.newPage();page.on('download',handleDownload);
    // Popup downloads are accepted, but popup pages get the same network policy.
    context.on('page',popup=>{if(popup!==page)popup.on('download',handleDownload);});
    const pending=acquisitionLinks(paper).slice(0,6),visited=new Set();
    while(pending.length&&visited.size<8&&!result){
      signal?.throwIfAborted();const url=pending.shift();if(visited.has(url))continue;visited.add(url);
      await onEvent('browser-opening',url);
      try {
        await authorize(url);
        const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:12000});
        if([401,403,429].includes(response?.status())){reason=response.status()===429?'rate-limited':'browser-access-denied';if(response.status()===429)break;continue;}
        if(response?.ok()&&/application\/pdf/i.test(response.headers()['content-type']||'')){
          if(Number(response.headers()['content-length']||0)>MAX_ACQUISITION_BYTES){reason='file-too-large';continue;}
          const bytes=await response.body();await validateAcquiredPdf(bytes,paper);result={bytes,url:response.url()};break;
        }
        const body=(await page.locator('body').innerText({timeout:2000}).catch(()=>'' )).slice(0,6000);
        if(/verify (?:you are|that you)|captcha|checking your browser|sign in to (?:access|continue)|log in to (?:access|continue)/i.test(body)){reason='browser-login-or-challenge';continue;}
        const links=await page.locator('meta[name="citation_pdf_url"],a[href]').evaluateAll(nodes=>nodes.flatMap(node=>{
          const href=node.tagName==='META'?node.getAttribute('content'):node.getAttribute('href');
          if(!href||!(node.tagName==='META'||/\.pdf(?:[?#]|$)|\/download\/|article-file|bitstream|full.?text|download|view pdf/i.test(href+' '+node.textContent)))return [];
          try{return [new URL(href,document.baseURI).href];}catch{return [];}
        }));
        pending.unshift(...links.map(publicPaperUrl).filter(link=>link&&!visited.has(link)).slice(0,5));
      }catch(error){if(error.code==='PAPER_IDENTITY_UNCONFIRMED')reason='source-mismatch'; /* PDF navigation can throw while emitting a download. */ }
      await Promise.all(downloads);
    }
    await Promise.all(downloads);
    signal?.throwIfAborted();
    return result?{...result,reason:'browser-downloaded'}:{reason};
  } finally {clearTimeout(timer);signal?.removeEventListener('abort',abort);await browser.close().catch(()=>{});}
}
