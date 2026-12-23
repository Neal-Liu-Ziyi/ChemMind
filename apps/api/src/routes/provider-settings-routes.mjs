import {providerSettings} from '../services/provider-settings.mjs';
import {scholarlyApiSettings} from '../services/scholarly-api-settings.mjs';
import {emailDeliverySettings} from '../services/email-delivery-settings.mjs';
// Called only after the workspace's researcher authentication check (email-delivery is admin-only on the gateway).
export async function handleProviderSettings(req,res,url,service=providerSettings,scholarlyService=scholarlyApiSettings,emailService=emailDeliverySettings){
 const modelRoute=['/api/settings/model-provider','/api/settings/model-provider/check'].includes(url.pathname);
 const scholarlyRoute=['/api/settings/scholarly-apis','/api/settings/scholarly-apis/check'].includes(url.pathname);
 const emailRoute=['/api/settings/email-delivery','/api/settings/email-delivery/check'].includes(url.pathname);
 if(!modelRoute&&!scholarlyRoute&&!emailRoute)return false;
 const target=modelRoute?service:scholarlyRoute?scholarlyService:emailService;
 const send=(code,body)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));return true;};
 if(req.method==='GET'&&!url.pathname.endsWith('/check')){
  try{return send(200,target.status());}catch{return send(500,{error:'无法读取当前账号的 API 配置。'});}
 }
 if(req.method!=='POST')return send(405,{error:'Method not allowed'});
 let origin;try{origin=new URL(req.headers.origin).host;}catch{}
 if(!origin||origin!==req.headers.host||!req.headers['content-type']?.startsWith('application/json'))return send(403,{error:'请从本工作台的设置页面提交。'});
 const chunks=[];let length=0;
 try{
  for await(const chunk of req){length+=Buffer.byteLength(chunk);if(length>16000)return send(413,{error:'配置内容过长。'});chunks.push(Buffer.from(chunk));}
  const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  return send(200,await(url.pathname.endsWith('/check')?target.check(input):target.save(input)));
 }catch(error){return send(400,{error:error.providerSettingsError?error.message:error instanceof SyntaxError?'配置格式无效。':'无法读取或保存当前账号的 API 配置。'});}
}
