import {createAutomation,controlAutomation,getAutomation,listAutomations} from '../repositories/research-automation-repository.mjs';
import {exportAutomation} from '../services/research-automation-report.mjs';
export async function handleResearchAutomationRoutes(req,res,url,{json,readBinaryBody}){
  const match=url.pathname.match(/^\/api\/projects\/([^/]+)\/research-automation(?:\/([^/]+)(?:\/(control|export))?)?$/);
  if(!match)return false;
  try{
    const projectId=decodeURIComponent(match[1]),id=match[2]?decodeURIComponent(match[2]):null;
    if(req.method==='POST'){
      let origin;try{origin=new URL(req.headers.origin).host;}catch{}
      if(origin!==req.headers.host||!req.headers['content-type']?.startsWith('application/json')){json(res,403,{error:'Use this workspace to submit research workflow changes.'});return true;}
      const input=JSON.parse((await readBinaryBody(req,240000)).toString('utf8'));
      if(!input||typeof input!=='object'||Array.isArray(input)){json(res,400,{error:'Expected a research workflow request.'});return true;}
      if(!id)json(res,201,await createAutomation(projectId,input));
      else if(match[3]==='control')json(res,200,await controlAutomation(projectId,id,input));
      else json(res,405,{error:'Unsupported operation.'});
    }else if(req.method==='GET'){
      if(!id&&url.searchParams.get('history')==='1'){json(res,200,await listAutomations(projectId));return true;}
      const run=await getAutomation(projectId,id);
      if(match[3]==='export'){
        const output=exportAutomation(run,url.searchParams.get('format')||'html');
        res.writeHead(200,{'Content-Type':output.type,'Content-Disposition':`attachment; filename="${run.id}.${output.extension}"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'"});res.end(output.body);
      }else if(match[3])json(res,405,{error:'Unsupported operation.'});
      else json(res,200,run);
    }else json(res,405,{error:'Unsupported operation.'});
  }catch(error){json(res,error.statusCode|| (error instanceof SyntaxError?400:500),{error:error.statusCode||error instanceof SyntaxError?error.message:'Research workflow could not be loaded or updated.'});}
  return true;
}
