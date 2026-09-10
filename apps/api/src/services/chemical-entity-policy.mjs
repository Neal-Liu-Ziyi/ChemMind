// A small, explicit identity dictionary. It is not fuzzy structure matching:
// salts, substituted acids and related alcohols are different entities.
export const CHEMICAL_ENTITY_VERSION='chemical-entities-v1';
export const CHEMICAL_ENTITIES=[
  {id:'benzoic-acid',name:'benzoic acid',role:'acid',aliases:['benzoic acid','苯甲酸','benzenecarboxylic acid']},
  {id:'ethanol',name:'ethanol',role:'alcohol',aliases:['ethanol','ethyl alcohol','EtOH','乙醇']},
  {id:'methanol',name:'methanol',role:'alcohol',aliases:['methanol','methyl alcohol','MeOH','甲醇']},
  {id:'acetic-acid',name:'acetic acid',role:'acid',aliases:['acetic acid','ethanoic acid','乙酸','醋酸']},
  {id:'oleic-acid',name:'oleic acid',role:'acid',aliases:['oleic acid','油酸']},
  {id:'levulinic-acid',name:'levulinic acid',role:'acid',aliases:['levulinic acid','4-oxopentanoic acid','乙酰丙酸']},
  {id:'lactic-acid',name:'lactic acid',role:'acid',aliases:['lactic acid','乳酸']},
  {id:'propanoic-acid',name:'propanoic acid',role:'acid',aliases:['propanoic acid','propionic acid','丙酸']},
  {id:'decanoic-acid',name:'decanoic acid',role:'acid',aliases:['decanoic acid','capric acid','癸酸']},
  {id:'benzyl-alcohol',name:'benzyl alcohol',role:'alcohol',aliases:['benzyl alcohol','phenylmethanol','苄醇','苯甲醇']},
  {id:'ethyl-benzoate',name:'ethyl benzoate',role:'product',aliases:['ethyl benzoate','苯甲酸乙酯']},
];
const escaped=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function entityMentions(text,entity){
  const found=[];
  for(const alias of entity.aliases||[entity.name]){
    // Flexible PDF whitespace and hyphenated line breaks, exact chemical words.
    const words=alias.normalize('NFKC').trim().split(/\s+/);
    const pattern=words.map(w=>/^[a-z]+$/i.test(w)?[...w].map(escaped).join('(?:[-‐]\\s*\\n\\s*)?'):escaped(w)).join('(?:\\s+|[-‐]\\s*\\n\\s*)');
    const latin=/^[a-z0-9]/i.test(alias);
    const re=new RegExp(`${latin?'(?<![\\p{L}\\p{N}_-])':''}${pattern}${latin?'(?![\\p{L}\\p{N}_-])':''}`,'giu');
    for(const m of String(text).matchAll(re)){
      const before=text.slice(Math.max(0,m.index-45),m.index);
      const after=text.slice(m.index+m[0].length,m.index+m[0].length+30);
      if(alias==='苯甲酸'&&(/^(?:甲酯|乙酯|苄酯|钠|钾|盐|衍生物)/.test(after)||/(?:羟基|硝基|氨基|氯代|溴代|氟代|甲氧基)$/.test(before)))continue;
      if(entity.id==='benzoic-acid'&&(/(?:\d[-,\s]*)?(?:amino|hydroxy|nitro|chloro|bromo|fluoro|iodo|methyl|methoxy|substituted)\s*$/i.test(before)||/^\s+(?:derivatives|salts)\b/i.test(after)))continue;
      if(!found.some(f=>f.start===m.index&&f.end===m.index+m[0].length))found.push({entityId:entity.id,alias,mention:m[0],start:m.index,end:m.index+m[0].length});
    }
  }
  return found.sort((a,b)=>a.start-b.start);
}
export function knownEntities(text){return CHEMICAL_ENTITIES.filter(e=>entityMentions(String(text),e).length).map(e=>({...e,aliases:[...e.aliases]}));}
export function normalizeEntityPlan(plan,question=''){
  const raw=Array.isArray(plan)?plan:(plan?.entities||plan?.terms||[]);
  const grouped=[];
  for(const value of raw){
    if(value==null||typeof value!=='string'&&typeof value!=='object')continue;
    const name=String(typeof value==='string'?value:value.name||'').trim();
    const known=knownEntities(name);
    if(known.length){grouped.push(...known);continue;}
    if(!name||name.length>100||/\b(with|and|versus|using)\b|[;；]/i.test(name))continue;
    const aliases=[name,...(typeof value==='object'&&Array.isArray(value.aliases)?value.aliases:[])].filter(a=>typeof a==='string'&&a.trim()&&a.length<=100);
    const identity=`entity-${name.toLowerCase().replace(/\s+/g,'-')}`;
    grouped.push({id:identity.slice(0,120),name,role:['acid','alcohol','product','catalyst'].includes(value.role)?value.role:'other',aliases:[...new Set(aliases)],aliasBasis:'model-proposed-unreviewed'});
  }
  const fromQuestion=plan?.entities?.length?[]:knownEntities(question);
  const entities=[...new Map([...grouped,...fromQuestion].map(e=>[e.id,e])).values()];
  return {version:CHEMICAL_ENTITY_VERSION,relation:'same-experiment',entities,valid:entities.length>0&&entities.length<=4};
}

export function localEntityPlan(question){
  const entities=knownEntities(question);
  if(entities.length<2||entities.length>4)return null;
  // Only short, explicit identity queries bypass the model. Complex conditions
  // and unresolved object references still need query understanding.
  if(question.length>140||/温度|收率|催化剂|溶剂|除外|除了|不是|不含|大于|小于|失活|浸出|循环|复用|测量|检测|定量|方法|机理|yield|temperature|catalyst|solvent|except|without|not |deactivat|leach|reus|recycl|measur|quantif|method|mechanis/i.test(question))return null;
  return normalizeEntityPlan({entities},question);
}
