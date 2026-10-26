import {encodeMolecule,matchSmarts} from '@auto-r/chemistry';

export const COMPOUND_CLASSIFICATION_VERSION='functional-groups-v1';
// These are structural tags, not inferred reaction roles or reactivity claims.
const rules=[
 ['acids','羧酸／羧酸盐','Carboxylic acids / carboxylates','[CX3](=O)[OX2H,OX1-]'],
 ['alcohols','醇','Alcohols','[OX2H][CX4]'],
 ['phenols','酚','Phenols','[OX2H][c]'],
 ['amines','胺／铵盐','Amines / ammonium salts','[NX3,NX4+;!$(N-C=O);!$(N-S(=O));!$(N-P(=O));!$(N-[N,O]);!$(N=*)]-[#6]'],
 ['amides','酰胺','Amides','[CX3](=O)[NX3]'],
 ['esters','酯','Esters','[CX3](=O)[OX2][#6]'],
 ['aldehydes','醛','Aldehydes','[CX3H1](=O)[#6]'],
 ['ketones','酮','Ketones','[#6][CX3](=O)[#6]'],
 ['alkenes','烯烃','Alkenes','[CX3]=[CX3]'],
 ['alkynes','炔烃','Alkynes','[CX2]#[CX2]'],
 ['nitriles','腈','Nitriles','[C]#[N]'],
 ['ethers','醚','Ethers','[#6;!$(C=O)]-[OX2]-[#6;!$(C=O)]'],
 ['thiols','硫醇／硫酚','Thiols','[#6][SX2H]'],
 ['disulfides','二硫化物','Disulfides','[#6][SX2][SX2][#6]'],
 ['sulfonyl-azides','磺酰叠氮','Sulfonyl azides','[SX4](=O)(=O)[N]=[N+]=[N-]'],
 ['azides','叠氮化合物','Azides','[N]=[N+]=[N-]'],
 ['sulfonamides','磺酰胺','Sulfonamides','[SX4](=O)(=O)[NX3;!$(N=*)]'],
 ['sulfones','砜','Sulfones','[#6][SX4](=O)(=O)[#6]'],
 ['sulfonic-acids','磺酸／磺酸盐','Sulfonic acids / sulfonates','[SX4](=O)(=O)[OX2H,OX1-]'],
 ['sulfonyl-halides','磺酰卤','Sulfonyl halides','[SX4](=O)(=O)[F,Cl,Br,I]'],
 ['acyl-halides','酰卤','Acyl halides','[CX3](=O)[F,Cl,Br,I]'],
 ['organoboron','有机硼化合物','Organoboron compounds','[#6]-[#5]'],
 ['organic-halides','有机卤化物','Organic halides','[#6;!$(C=O)]-[F,Cl,Br,I]'],
];
const label=(id,name,english)=>({id,name,english});
const unknown=()=>({status:'unknown',canonicalSmiles:'',tags:[],group:label('unknown','结构待核实','Structure unverified')});
const cache=new Map();
export async function classifyRecommendationCompound(smiles){
 if(!smiles)return unknown();
 if(cache.has(smiles))return cache.get(smiles);
 const encoded=await encodeMolecule(smiles);
 if(encoded.status!=='validated')return unknown();
 const tags=[];
 for(const [id,name,english,smarts] of rules){
  const match=await matchSmarts(encoded.canonicalSmiles,smarts);
  if(match.status!=='validated')throw new Error('Chemical classification rule failed');
  if(match.matched)tags.push(label(id,name,english));
 }
 // A specialized class subsumes its parent rather than fabricating two functions.
 const filtered=tags.filter(x=>x.id!=='azides'||!tags.some(y=>y.id==='sulfonyl-azides'));
 const group=filtered.length>1?label('multifunctional','多官能团化合物','Multifunctional compounds'):filtered[0]||label('other','其他结构（未命中当前规则）','Other structures (no rule match)');
 const result={status:'classified',canonicalSmiles:encoded.canonicalSmiles,tags:filtered,group};
 if(cache.size>=256)cache.delete(cache.keys().next().value);
 cache.set(smiles,result);return result;
}

export async function recommendationCompoundSummary(run){
 const selected=run.result?.portfolio?.selectedIds||[],assessments=run.result?.assessments||[],compounds=new Map();
 for(const [index,id] of selected.entries()){
  const assessment=assessments.find(a=>a.candidateId===id),candidate=run.input?.candidates?.find(c=>c.id===id);
  if(!assessment)continue;
  const chemistry=await classifyRecommendationCompound(assessment.canonicalSmiles||candidate?.canonicalSmiles||candidate?.smiles||'');
  // Preserve stereochemistry, salts and unknown identities; never dedupe by name.
  const identity=chemistry.canonicalSmiles||`unknown:${id}`;
  let compound=compounds.get(identity);
  if(!compound){compound={...chemistry,name:assessment.name||candidate?.name||`C${index+1}`,aliases:[],candidateIds:[],references:[]};compounds.set(identity,compound);}
  if(assessment.name&&!compound.aliases.includes(assessment.name))compound.aliases.push(assessment.name);
  compound.candidateIds.push(id);compound.references.push(`C${assessments.findIndex(a=>a.candidateId===id)+1}`);
 }
 const list=[...compounds.values()],groups=new Map();
 for(const compound of list){const g=compound.group;if(!groups.has(g.id))groups.set(g.id,{...g,count:0});groups.get(g.id).count++;}
 return {version:COMPOUND_CLASSIFICATION_VERSION,basis:'RDKit SMARTS; saved recommended structures; not reaction roles',selectedRecordCount:selected.length,uniqueCompoundCount:list.length,compounds:list,groups:[...groups.values()]};
}

export function compoundSummaryCsv(summary){
 const cell=v=>`"${String(v??'').replace(/^[\s]*[=+@\-]/,"'$&").replaceAll('"','""')}"`;
 return '\uFEFF'+[['compound','chemical_class','functional_groups','recommendation_refs','canonical_smiles','classification_version'],...summary.compounds.map(c=>[c.name,c.group.name,c.tags.map(t=>t.name).join(' / '),c.references.join(' / '),c.canonicalSmiles,summary.version])].map(r=>r.map(cell).join(',')).join('\r\n');
}
