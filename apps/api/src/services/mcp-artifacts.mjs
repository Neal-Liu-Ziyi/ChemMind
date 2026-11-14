import {mcpError} from './mcp-policy.mjs';
const types={'text/plain':'txt','text/csv':'csv','application/json':'json','image/svg+xml':'svg','image/png':'png','image/jpeg':'jpg','application/pdf':'pdf'};
export function externalArtifacts(output){
 const files=[];
 for(const item of output.content||[]){
  const resource=item.type==='resource'?item.resource:item.type==='image'?{blob:item.data,mimeType:item.mimeType}:null;
  if(!resource||!types[resource.mimeType])continue;
  const bytes=resource.text!==undefined?Buffer.from(resource.text):typeof resource.blob==='string'?Buffer.from(resource.blob,'base64'):null;
  if(!bytes)continue;if(bytes.length>10_000_000||files.length>=20)throw mcpError('外部成果数量或大小超过限制。');
  // Downloads are attachments with a sandbox policy; never execute embedded SVG/HTML.
  files.push({name:`external-artifact-${files.length+1}.${types[resource.mimeType]}`,mediaType:resource.mimeType,bytes});
 }
 return files;
}
