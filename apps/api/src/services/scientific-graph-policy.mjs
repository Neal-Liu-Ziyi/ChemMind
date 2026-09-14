import crypto from 'node:crypto';
export const SCIENTIFIC_GRAPH_VERSION='scientific-record-v3';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export const scientificGraphHash=v=>`sha256:${crypto.createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex')}`;
const before=(time,cutoff)=>!!time&&Number.isFinite(Date.parse(time))&&Date.parse(time)<=Date.parse(cutoff);
export function buildScientificGraph(state,informationCutoff){
 if(!Number.isFinite(Date.parse(informationCutoff)))throw new Error('Graph cutoff is required');
 const nodes=[],edges=[],nodeKeys=new Set(),evidence=new Map();
 const resultByEvidence=new Map((state.experimentResults||[]).map(r=>[r.evidenceId,r]));
 const planned=e=>e?.provenance?.recordContract==='planned-reaction-v1';
 const evidenceUnusable=e=>{if(planned(e))return true;if(e.provenance?.recordContract!=='measurement-result-v1')return false;const r=resultByEvidence.get(e.id);return !e.provenance.measurementChecks?.length||e.provenance.measurementChecks.some(c=>!c.usable)||r?.provenance?.measurementAnalysis?.requiresReconciliation||r?.provenance?.measurementInput?.conditionsMode==='unknown';};
 const add=(entityType,key,label,properties,record,refs,trustLevel='researcher-confirmed')=>{
  const sourceRefs=[...new Set(refs.filter(Boolean))];if(!sourceRefs.length)return;
  const dated=Array.isArray(record)?record[0]:record,availableToSystemAt=dated.availableToSystemAt||dated.lastUpdated||dated.createdAt;
  const sourceRecordHash=scientificGraphHash(record),p={...properties,projectionContract:SCIENTIFIC_GRAPH_VERSION,projectId:state.project.id,sourceRecordHash,availableToSystemAt};
  nodes.push({entityType,entityKey:key,label:label||key,properties:p,sourceRefs,trustLevel});nodeKeys.add(key);
 };
 for(const e of state.evidence||[]){if(!before(e.availableToSystemAt,informationCutoff)||e.supersededByEvidenceId)continue;evidence.set(e.id,e);
  const bad=evidenceUnusable(e);
  add('evidence',`evidence:${e.id}`,e.title,{summary:e.summary,evidenceBasis:e.evidenceBasis,sourceType:e.sourceType,sourceLocator:e.sourceLocator,recordPurpose:planned(e)?'planned-target':'evidence',measurementChecks:e.provenance?.measurementChecks||null,recordingMode:e.provenance?.recordingMode||null,scientificValidation:planned(e)?'planned-target-not-an-observation':'not-established-by-projection'},e,[e.id,e.sourceLocator],planned(e)?'agent-derived':bad?'untrusted':e.evidenceBasis==='inferred'?'agent-derived':'researcher-confirmed');
 }
 const hypotheses=new Map((state.hypotheses||[]).filter(h=>h.status!=='retired'&&before(h.lastUpdated||h.createdAt,informationCutoff)).map(h=>[h.id,h]));
 for(const h of hypotheses.values()){
  add('hypothesis',`hypothesis:${h.id}`,h.title,{statement:h.statement,status:h.status,currentVersion:h.currentVersion,claimStatus:'testable-hypothesis-not-established'},h,[h.id]);
  for(const [ids,type] of [[h.supportingEvidence,'supports'],[h.opposingEvidence,'contradicts'],[h.contextEvidence,'mentions']])for(const id of ids||[]){const e=evidence.get(id);if(!e)continue;const quality=evidenceUnusable(e);edges.push({source:`evidence:${id}`,target:`hypothesis:${h.id}`,type:quality?'mentions':type,refs:[id],properties:{recordedRelationship:type,interpretation:planned(e)?'planned-target-context-only':quality?'measurement-quality-unresolved':'researcher-recorded-relationship',hypothesisVersion:h.currentVersion}});}
 }
 const reactions=(state.reactions||[]).filter(r=>before(r.availableToSystemAt,informationCutoff)&&evidence.has(r.sourceEvidenceId));
 for(const r of reactions){
  const isPlanned=planned(evidence.get(r.sourceEvidenceId));
  add('reaction',`reaction:${r.id}`,r.title,{reactionSmiles:r.canonicalReactionSmiles||r.reactionSmiles,recordPurpose:isPlanned?'planned-target':'reaction-record',outcome:isPlanned?'unknown':r.outcome,yieldPercent:isPlanned?null:r.yieldPercent,encodingStatus:r.encodingStatus,scientificValidation:isPlanned?'planned-target-not-an-observed-reaction':'recorded-outcome-not-reverified'},[r,evidence.get(r.sourceEvidenceId)],[r.sourceEvidenceId],isPlanned?'agent-derived':'researcher-confirmed');
  edges.push({source:`reaction:${r.id}`,target:`evidence:${r.sourceEvidenceId}`,type:'derived-from',refs:[r.sourceEvidenceId]});
  for(const c of r.components||[]){const key=`molecule:${r.id}:${c.id||scientificGraphHash([c.role,c.smiles]).slice(7,31)}`;
   add('molecule',key,c.name||c.role,{role:c.role,roleBasis:isPlanned?'proposed-role':'recorded-role',smiles:c.smiles,canonicalSmiles:c.canonicalSmiles,structureStatus:c.structureStatus,verificationScope:'structure-validation-is-not-reaction-validation'},[r,c,evidence.get(r.sourceEvidenceId)],[r.sourceEvidenceId],isPlanned?'agent-derived':c.structureStatus==='validated'?'verified':'untrusted');
   edges.push({source:`reaction:${r.id}`,target:key,type:isPlanned?'mentions':c.role==='product'?'produces':'uses',refs:[r.sourceEvidenceId],properties:{role:c.role,interpretation:isPlanned?'planned-participant-not-observed':'recorded-participant'}});
  }
 }
 for(const r of state.experimentResults||[]){if(!before(r.availableToSystemAt,informationCutoff)||!evidence.has(r.evidenceId))continue;
  const analysis=r.provenance?.measurementAnalysis,input=r.provenance?.measurementInput,measurement=r.provenance?.recordContract==='measurement-result-v1';
  const bad=evidenceUnusable(evidence.get(r.evidenceId))||measurement&&(!analysis?.checks?.some(c=>c.usable)||analysis.requiresReconciliation||input?.conditionsMode==='unknown');
  add('experiment',`experiment:${r.id}`,r.summary,{resultVersion:r.currentVersion||1,experimentId:r.experimentId,hypothesisOutcome:r.hypothesisOutcome,reactionOutcome:r.reactionOutcome,measurementChecks:analysis?.checks||null,recordingMode:r.provenance?.recordingMode||null,scientificValidation:'reviewed-record-not-an-independent-confirmation'},r,[r.evidenceId],bad?'untrusted':'researcher-confirmed');
  edges.push({source:`experiment:${r.id}`,target:`evidence:${r.evidenceId}`,type:'derived-from',refs:[r.evidenceId]});
  if(r.reactionId)edges.push({source:`reaction:${r.reactionId}`,target:`experiment:${r.id}`,type:'tested-by',refs:[r.evidenceId]});
  const applications=measurement?(analysis?.hypothesisApplications||[]):[{hypothesisId:r.hypothesisId,effect:r.hypothesisOutcome==='supported'?'supports':r.hypothesisOutcome==='contradicted'?'challenges':'inconclusive',applied:r.researcherConfirmed===true}];
  for(const a of applications){const h=hypotheses.get(a.hypothesisId);if(!h)continue;const impact=input?.impacts?.find(i=>i.hypothesisId===a.hypothesisId),validImpact=!measurement||!!impact?.metricNames.length&&impact.metricNames.every(n=>analysis.checks.some(c=>c.metricName===n&&c.usable));
   const current=a.applied&&(!measurement||a.afterVersion===h.currentVersion)&&!bad&&validImpact;
   const type=current&&a.effect==='supports'?'supports':current&&a.effect==='challenges'?'contradicts':'mentions';
   edges.push({source:`experiment:${r.id}`,target:`hypothesis:${h.id}`,type,refs:[r.evidenceId],properties:{resultVersion:r.currentVersion||1,hypothesisVersion:h.currentVersion,reviewedEffect:a.effect,applied:!!current,interpretation:type==='mentions'?'context-only':'researcher-reviewed-effect'}});
  }
 }
 return {version:SCIENTIFIC_GRAPH_VERSION,nodes,edges:edges.filter(e=>nodeKeys.has(e.source)&&nodeKeys.has(e.target))};
}
export function currentScientificGraphNode(node,graph){
 if(!String(node.idempotency_key||node.idempotencyKey||'').startsWith('graph-projection-node:'))return true;
 const properties=node.properties||{};if(properties.projectionContract!==SCIENTIFIC_GRAPH_VERSION)return false;
 return graph.nodes.some(n=>n.entityKey===(node.entity_key||node.entityKey)&&n.entityType===(node.entity_type||node.entityType)&&n.label===node.label&&n.trustLevel===(node.trust_level||node.trustLevel)&&scientificGraphHash(n.properties)===scientificGraphHash(properties)&&scientificGraphHash(n.sourceRefs)===scientificGraphHash(node.source_refs||node.sourceRefs));
}
export function traverseScientificGraph(graph,{queryText,maxHops=2,maxNodes=40}){
 if(typeof queryText!=='string'||queryText.length>2000||!Number.isInteger(maxHops)||maxHops<0||maxHops>3||!Number.isInteger(maxNodes)||maxNodes<1||maxNodes>100)throw new Error('Invalid scientific graph query');
 const q=queryText.toLowerCase().trim(),terms=[...new Set(q.match(/[a-z0-9][a-z0-9-]{3,}|[\p{Script=Han}]{2,}/gu)||[])].filter(t=>!['what','which','does','with','from','that','this','evidence','result','results','supports','support','hypothesis','research','please'].includes(t));
 if(!q)return {nodes:[],edges:[],paths:[]};
 const ranked=graph.nodes.map(n=>{const label=n.label.toLowerCase(),body=JSON.stringify(n.properties).toLowerCase(),key=n.entityKey.toLowerCase(),recordId=key.slice(key.indexOf(':')+1);return {n,score:(label.length>=3&&q.includes(label)?100:0)+(q.includes(key)||recordId.length>=3&&q.includes(recordId)?100:0)+terms.filter(t=>label.includes(t)||body.includes(t)||key.includes(t)).length};}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.n.entityKey.localeCompare(b.n.entityKey)).slice(0,6);
 const byKey=new Map(graph.nodes.map(n=>[n.entityKey,n])),adj=new Map();for(const e of graph.edges)for(const [from,to]of[[e.source,e.target],[e.target,e.source]]){if(!adj.has(from))adj.set(from,[]);adj.get(from).push({to,edge:e});}
 const selected=new Map(),queue=ranked.map(({n})=>({key:n.entityKey,path:[],depth:0}));
 while(queue.length&&selected.size<maxNodes){const item=queue.shift();if(selected.has(item.key)||!byKey.has(item.key))continue;selected.set(item.key,item);if(item.depth<maxHops)for(const next of adj.get(item.key)||[])queue.push({key:next.to,path:[...item.path,{source:next.edge.source,target:next.edge.target,relationship:next.edge.type}],depth:item.depth+1});}
 return {nodes:graph.nodes.filter(n=>selected.has(n.entityKey)),edges:graph.edges.filter(e=>selected.has(e.source)&&selected.has(e.target)),paths:[...selected.values()].map(p=>({target:p.key,hops:p.depth,edges:p.path}))};
}
