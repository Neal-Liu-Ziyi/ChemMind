import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {getDocument,version} from 'pdfjs-dist/legacy/build/pdf.mjs';

const [manifestPath,outputPath]=process.argv.slice(2);
if(!manifestPath||!outputPath)throw new Error('Usage: node scripts/evaluate-pdfjs-baseline.mjs manifest.json output-directory');
const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
for(const item of manifest.cases){
  const started=performance.now(),bytes=await readFile(item.path);
  const task=getDocument({data:new Uint8Array(bytes),useWorkerFetch:false,isEvalSupported:false,useSystemFonts:true});
  const out=path.resolve(outputPath,'pdfjs',item.id);await mkdir(out,{recursive:true});
  try{
    const pdf=await task.promise,pages=[];
    for(let number=item.pages[0];number<=item.pages[1];number++){
      const page=await pdf.getPage(number),content=await page.getTextContent();
      let text='';
      // Match the current literature-service pageText baseline, including spacing.
      for(const token of content.items){if(!token.str)continue;if(text&&!text.endsWith('\n')&&!text.endsWith('-')&&!/^\s/.test(token.str))text+=' ';text+=token.str;if(token.hasEOL)text+='\n';}
      text=text.replaceAll('\u0000','').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
      pages.push({pageNumber:number,text,items:content.items.filter(i=>i.str).map(i=>({text:i.str,x:i.transform[4],y:i.transform[5],width:i.width,height:i.height}))});
      page.cleanup();
    }
    await writeFile(path.join(out,'pages.json'),JSON.stringify(pages,null,2));
    await writeFile(path.join(out,'document.txt'),pages.map(p=>`PAGE ${p.pageNumber}\n${p.text}`).join('\n\n'));
    const receipt={case:item.id,parser:'pdfjs',version,source_sha256:crypto.createHash('sha256').update(bytes).digest('hex'),pages:item.pages,status:'completed',elapsed_seconds_including_model_setup:(performance.now()-started)/1000,characters:pages.reduce((n,p)=>n+p.text.length,0),configuration:{source:'current literature-service pageText equivalent',ocr:false,table_structure:false,formula_recognition:false}};
    await writeFile(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
  }finally{await task.destroy();}
}
