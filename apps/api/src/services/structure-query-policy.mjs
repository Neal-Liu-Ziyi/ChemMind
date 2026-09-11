export function parseStructureQuery(queryText){
 const text=String(queryText||''),markers=[...text.matchAll(/\b(SMILES|SMARTS)\s*[:=：]\s*/gi)];if(!markers.length)return null;
 if(markers.length!==1)throw Object.assign(new Error('请为结构检索指定一个明确的 SMILES 或 SMARTS 查询。'),{code:'STRUCTURE_QUERY_AMBIGUOUS'});
 const m=markers[0],tail=text.slice(m.index+m[0].length),quote=['`','"',"'"].includes(tail[0])?tail[0]:null;
 const value=quote?tail.slice(1,tail.indexOf(quote,1)<0?tail.length:tail.indexOf(quote,1)):(tail.match(/^[^\s，。！？]+/)?.[0]||'').replace(/[;,]$/,'');
 if(!value||value.length>2000||quote&&tail.indexOf(quote,1)<0||value.includes('>'))throw Object.assign(new Error('结构检索需要完整的单分子 SMILES 或 SMARTS，不接受反应式。'),{code:'STRUCTURE_QUERY_INVALID'});
 return {type:m[1].toLowerCase(),value};
}
