export const LITERATURE_QUERY_INSTRUCTIONS=`Plan short scholarly queries from concepts, not a compressed copy of the entire project brief. Start broad with two core concepts: a complete chemical entity plus a reaction, or a catalyst class plus a reaction. Each concept is one entity, material class or process; do not hide an entity-plus-reaction or a chain of conditions inside one concept. A chemical name can contain several words; do not split or truncate it. Quote only a genuine exact phrase, such as a compound name, never the whole exploratory query. For example, use '"benzoic acid" esterification', 'Amberlyst esterification', or '"sulfonated silica" esterification' as separate discovery queries rather than combining acid, alcohol, product, catalyst, reuse, solvent and water effects into one query. These are examples, not fixed project keywords.
Return queryPlans with concepts, purpose and gap. Broad plans normally use two concepts; add a third only to target an identified gap after examining results. Put experimental preferences, equipment limits and outcome criteria into screening rather than requiring all of them in search. Exact known-paper title/DOI lookups are different: preserve the full title or DOI and mark purpose=known-paper. When prior long queries produced few relevant results, simplify them by removing constraints rather than appending more keywords. When a broad query is noisy, narrow one aspect at a time. Prefer distinct evidence goals over near-duplicate word rearrangements. Do not rerun an already completed query without an explicit refresh. Keep queries/nextQueries consistent with queryPlans; the application executes the concept-based plans.`;

export function queryPlansSchema(maxItems=3) {
  return {type:'array',maxItems,items:{type:'object',additionalProperties:false,required:['concepts','purpose','gap'],properties:{concepts:{type:'array',minItems:1,maxItems:3,items:{type:'string',minLength:1,maxLength:350}},purpose:{type:'string',enum:['broad','targeted','known-paper']},gap:{type:'string',maxLength:600}}}};
}
export function compileLiteratureQueries(plans,fallback=[]) {
  if(!Array.isArray(plans)||!plans.length)return fallback;
  const seen=new Set(),queries=[];
  for(const plan of plans){
    if(!['broad','targeted','known-paper'].includes(plan.purpose)||!Array.isArray(plan.concepts)||plan.concepts.length<1||plan.concepts.length>3)continue;
    const concepts=plan.concepts.map(value=>typeof value==='string'?value.trim().replace(/\s+/g,' '):'');
    if(concepts.some(value=>!value||/[\r\n]/.test(value)))continue;
    const query=concepts.join(' '),identity=concepts.map(value=>value.toLowerCase()).sort().join('\u0000');
    if(query.length>350||seen.has(identity))continue;
    seen.add(identity);queries.push(query);
  }
  return queries;
}
