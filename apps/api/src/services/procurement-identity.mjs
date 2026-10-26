import {encodeMolecule,compareMoleculeIdentity} from '@auto-r/chemistry';
import {validCas} from './procurement-extraction.mjs';
import {schemeMoleculeName} from './scheme-structure-resolution.mjs';

export const isNoReagent=value=>/^(?:拟|暂拟|计划|本轮)?\s*(?:不(?:额外|外加|另行|另外|再)?(?:添加|加入|使用)?(?:催化剂|添加剂|配体|碱)?|无(?:需|外加|额外|另加)?(?:催化剂|添加剂|配体|碱)?|未添加|none|no\s+(?:added\s+)?(?:catalyst|additive|base|ligand))\s*[。.]?$/i.test(String(value||'').trim());
// Aliases guide queries only. CAS and structures still require public evidence.
const aliases=new Map([['mecn','acetonitrile'],['乙腈','acetonitrile'],['水','water'],['甲醇','methanol'],['苯胺','aniline'],['苯硫酚','thiophenol'],['苯乙烯','styrene'],['乙酸','acetic acid'],['二甲基二硫','dimethyl disulfide'],['二苯基膦氧化物','diphenylphosphine oxide'],['亚磷酸二甲酯','dimethyl phosphite'],['二叔丁基膦氧化物','di-tert-butylphosphine oxide']]);
aliases.set('双(4-甲氧基苯基)膦氧化物','bis(4-methoxyphenyl)phosphine oxide');
export function procurementName(value){
 return schemeMoleculeName(value).replace(/^(?:暂选|暂拟|拟用|候选)\s*/,'').replace(/(?:为候选主溶剂|作为.*|混合介质|混合溶剂)$/,'').replace(/\((?:暂拟|乙腈|待验证|候选)\)$/,'').trim();
}
export const procurementQueryName=value=>{const name=procurementName(value);return aliases.get(name)||name;};
export function normalizeProcurementRequirements(rows){
 return rows.flatMap(row=>{
  if(isNoReagent(row.name))return [];
  if(row.cas||row.smiles||row.canonicalSmiles)return [row];
  const name=procurementName(row.name),parts=name==='含水乙腈'?['乙腈','水']:name.split(/[／/＋+]/).map(s=>s.trim());
  const split=parts.length>1&&parts.every(s=>aliases.has(s));
  return (split?parts:[name]).map(n=>({...row,name:n,amount:split?null:row.amount,source:{...row.source,originalName:row.source?.originalName||row.name,...(split?{mixtureComponent:true,mixtureAmount:row.amount,mixtureUnit:row.unit}:{} )}}));
 });
}
export const procurementLookupKey=c=>c.canonicalSmiles||c.smiles||c.cas||procurementQueryName(c.name);
export function procurementTargets(requirements,candidates){
 const targets=new Map(),items=[...candidates,...normalizeProcurementRequirements(requirements)],known=new Map();
 for(const c of items){const structure=c.canonicalSmiles||c.smiles;if(!structure)continue;const name=procurementQueryName(c.name);if(!known.has(name))known.set(name,new Set());known.get(name).add(structure);}
 for(const item of items){
  const matches=known.get(procurementQueryName(item.name)),c=!item.cas&&!item.smiles&&!item.canonicalSmiles&&matches?.size===1?{...item,smiles:[...matches][0]}:item;
  if(c.disposition==='excluded'||isNoReagent(c.name))continue;
  const key=procurementLookupKey(c);if(!key)continue;
  const previous=targets.get(key);
  targets.set(key,{...previous,...c,name:procurementName(c.name),id:c.candidateId||c.id||previous?.id,lookupKey:key,lookupKeys:[...new Set([...(previous?.lookupKeys||[]),key,procurementLookupKey(item)])]});
 }
 return [...targets.values()];
}

// Resolve the exact saved structure, never a model-guessed CAS or a synonym's
// first number. PubChem standardization must preserve the original structure.
export async function resolveProcurementIdentity(candidate,{read,signal}){
 const smiles=candidate.canonicalSmiles||candidate.smiles;
 const original=smiles?await encodeMolecule(smiles):null;if(smiles&&original.status!=='validated')throw new Error('保存结构无效，未自动匹配报价');
 const name=candidate.cas||procurementQueryName(candidate.name);if(!smiles&&!name)return {...candidate};
 let propertyUrl=`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/${smiles?'smiles':'name'}/${encodeURIComponent(smiles||name)}/property/IsomericSMILES/JSON`;
 const r=await read(propertyUrl,{signal});if(r.status!==200)throw new Error('公开结构身份查询暂不可用');
 const properties=JSON.parse(r.text).PropertyTable?.Properties;
 if(properties?.length!==1)throw new Error('公开结构身份存在多个匹配，未自动选取 CAS');
 let p=properties[0],returned=await encodeMolecule(p.SMILES||p.IsomericSMILES||'');
 if(returned.status!=='validated')throw new Error('公开数据库结构无法验证');
 let equivalence=null;
 if(original&&returned.canonicalSmiles!==original.canonicalSmiles){
  equivalence=await compareMoleculeIdentity(original.canonicalSmiles,returned.canonicalSmiles);
  if(!equivalence.standardInchiExact&&name){
   // PUG SMILES standardization can change radicals or explicit P-H notation.
   // A name lookup is only a second candidate generator, never permission to overwrite the saved structure.
   const alternativeUrl=`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(name)}/property/IsomericSMILES/JSON`;
   const response=await read(alternativeUrl,{signal}),alternatives=response.status===200?JSON.parse(response.text).PropertyTable?.Properties:[];
   if(alternatives?.length===1){
    const alternative=alternatives[0],match=await compareMoleculeIdentity(original.canonicalSmiles,alternative.SMILES||alternative.IsomericSMILES||'');
    if(match.exact||match.standardInchiExact){p=alternative;returned=await encodeMolecule(alternative.SMILES||alternative.IsomericSMILES);equivalence=match;propertyUrl=alternativeUrl;}
   }
  }
  if(!equivalence.exact&&!equivalence.standardInchiExact)throw new Error('公开数据库结构与保存结构不一致，未自动匹配报价');
 }
 if(!Number.isSafeInteger(p.CID)||p.CID<=0)throw new Error('公开结构编号无效');
 const url=`https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/compound/${p.CID}/JSON?heading=CAS`;
 const response=await read(url,{signal});if(response.status!==200)throw new Error('公开 CAS 标识查询暂不可用');
 const body=JSON.parse(response.text);if(body.Record?.RecordNumber!==p.CID)throw new Error('公开 CAS 记录不匹配');
 const values=new Set(),authoritative=new Set(),support=new Map(),references=new Map((body.Record.Reference||[]).map(r=>[r.ReferenceNumber,r]));
 const visit=sections=>{for(const s of sections||[]){if(s.TOCHeading==='CAS')for(const info of s.Information||[])for(const value of info.Value?.StringWithMarkup||[])if(validCas(value.String)){
  values.add(value.String);const ref=references.get(info.ReferenceNumber);
  if(info.ReferenceNumber){if(!support.has(value.String))support.set(value.String,new Set());support.get(value.String).add(ref?.SourceName||info.ReferenceNumber);}
  if(/^https:\/\/commonchemistry\.cas\.org\//i.test(info.URL||'')||ref?.SourceName==='CAS Common Chemistry')authoritative.add(value.String);
 }visit(s.Section);}};
 visit(body.Record.Section);
 const ranked=[...authoritative].map(cas=>({cas,count:support.get(cas)?.size||0})).sort((a,b)=>b.count-a.count);
 const consensus=ranked.length>1&&ranked[0].count>=3&&ranked[0].count>=2*ranked[1].count?ranked[0].cas:null;
 const selected=values.size===1?[...values][0]:authoritative.size===1?[...authoritative][0]:consensus;
 if(!selected)throw new Error('CAS 标识缺失或有歧义，未自动选择报价身份');
 if(candidate.cas&&candidate.cas!==selected)throw new Error('提供的 CAS 与公开结构身份不一致');
 let reverseUrl=null;
 if(values.size>1){
  reverseUrl=`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${selected}/property/IsomericSMILES/JSON`;
  const reverse=await read(reverseUrl,{signal}),matches=reverse.status===200?JSON.parse(reverse.text).PropertyTable?.Properties:[];
  if(matches?.length!==1||matches[0].CID!==p.CID)throw new Error('CAS 反向核对不唯一，未自动绑定报价');
 }
 const canonical=original?.canonicalSmiles||returned.canonicalSmiles;
 return {...candidate,canonicalSmiles:canonical,cas:selected,identitySource:{kind:original?'pubchem-exact-structure':'pubchem-name-resolved',cas:selected,url,propertyUrl,reverseUrl,cid:p.CID,smiles:canonical,publicSmiles:returned.canonicalSmiles,standardInchiEquivalent:!!equivalence?.standardInchiExact,casAlternatives:[...values],casSelection:consensus?'authoritative-source-consensus-and-reverse-cid':'unique-authoritative-or-single-cas',casSupport:ranked,observedAt:new Date().toISOString()}};
}
