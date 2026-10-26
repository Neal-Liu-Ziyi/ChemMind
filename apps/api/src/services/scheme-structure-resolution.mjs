import {encodeMolecule} from '@auto-r/chemistry';
import {createHash} from 'node:crypto';

// Only remove UI role annotations, never substituents, stereochemistry or an
// unspecified class name. All donors come from this selected project snapshot.
export const schemeMoleculeName=name=>String(name||'').normalize('NFKC').trim()
 .replace(/\((?:假定)?(?:模型底物|模型烯烃|固定组分|第三组分)\)$/u,'')
 .replace(/[,，]\s*(?:假定)?(?:模型底物|模型烯烃|固定组分|第三组分)$/u,'').trim().toLowerCase();
const specific=name=>name&&!/未指定|未知|待定|unspecified|unknown/iu.test(name)&&!['酸','醇','胺','烯烃','羧酸','磺酰叠氮','acid','alcohol','amine','alkene','sulfonyl azide'].includes(name);

export async function resolveSchemeReactants(candidates,{encode=encodeMolecule}={}){
 const cache=new Map(),byName=new Map();
 const parsed=smiles=>{
  if(!smiles||smiles.includes('*'))return Promise.resolve(null);
  if(!cache.has(smiles))cache.set(smiles,encode(smiles).then(r=>r.status==='validated'?r.canonicalSmiles:null).catch(()=>null));
  return cache.get(smiles);
 };
 for(const candidate of candidates)for(const [index,m] of (candidate.reactants||[]).entries()){
  const name=schemeMoleculeName(m.name);
  if(!specific(name)||!m.canonicalSmiles)continue;
  const canonical=await parsed(m.canonicalSmiles);if(!canonical)continue;
  const matches=byName.get(name)||new Map();
  matches.set(canonical,{candidateId:candidate.id,reactantIndex:index});byName.set(name,matches);
 }
 const repaired=[];
 for(const original of candidates){
  const candidate=structuredClone(original),repairs=[];
  for(const [index,m] of (candidate.reactants||[]).entries()){
   if(m.canonicalSmiles)continue;
   let canonical=await parsed(m.smiles),donor=null;
   if(!canonical){
    const matches=byName.get(schemeMoleculeName(m.name));
    if(matches?.size===1){[canonical,donor]=[...matches][0];}
   }
   if(!canonical)continue;
   const resolution={method:donor?'same-project-exact-name':'validate-original-smiles',originalSmiles:m.smiles||'',originalStatus:m.status||'missing',donor,canonicalSmiles:canonical};
   Object.assign(m,{smiles:canonical,canonicalSmiles:canonical,status:'validated',structureResolution:resolution});
   repairs.push({reactantIndex:index,name:m.name,...resolution});
  }
  if(repairs.length){
   candidate.structureRepairs=repairs;
   const index=candidate.scoringTarget?.reactantIndex;
   if(Number.isInteger(index)&&candidate.reactants[index]){
    candidate.canonicalSmiles=candidate.reactants[index].canonicalSmiles;
    const fixedReactants=candidate.reactants.filter((_,i)=>i!==index),backgroundVerified=fixedReactants.length>0&&fixedReactants.every(m=>!!m.canonicalSmiles);
    const contextKey=backgroundVerified?createHash('sha256').update(JSON.stringify(fixedReactants.map(m=>m.canonicalSmiles).sort())).digest('hex').slice(0,24):candidate.scoringTarget.contextKey;
    candidate.scoringTarget={...candidate.scoringTarget,fixedReactants,backgroundVerified,contextKey,originalContextKey:candidate.scoringTarget.contextKey};
   }
  }
  repaired.push(candidate);
 }
 return repaired;
}
