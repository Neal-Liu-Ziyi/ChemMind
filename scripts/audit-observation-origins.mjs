import {mkdtemp,writeFile} from 'node:fs/promises';
import {currentProjectChunks} from '../apps/api/src/repositories/chunk-dense-repository.mjs';
import {query,closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {observationOrigin,observationOriginCues,SEMANTIC_CARD_VERSION} from '../apps/api/src/services/literature-semantic-policy.mjs';
import {buildLiteratureExperiments,EXPERIMENT_BINDING_VERSION} from '../apps/api/src/services/literature-experiment-policy.mjs';
const projectId=process.argv[2];if(!projectId)throw new Error('Supply the project ID for a read-only origin audit');
try{
 const chunks=await currentProjectChunks(projectId,{}),byId=new Map(chunks.map(c=>[c.id,c])),sets=[...new Set(chunks.map(c=>c.chunk_set_id||c.set_id))];
 const cards=sets.length?(await query('SELECT card FROM literature_knowledge_cards WHERE chunk_set_id=ANY($1::text[])',[sets])).rows.map(r=>r.card):[];
 const records=[];
 for(const card of cards)for(const record of card.observations?.records||[]){
  if(record.tableRows)continue;
  const {quote,chunkId,startUtf16,endUtf16}=record.evidence,chunk=byId.get(chunkId);
  if(!chunk||chunk.document_id!==card.documentId||chunk.retrieval_text.slice(startUtf16,endUtf16)!==quote)throw new Error('Stored observation is not bound to a current source');
  const origin=observationOrigin(quote),cues=observationOriginCues(quote);
  for(const cue of cues)if(quote.slice(cue.startUtf16,cue.endUtf16)!==cue.quote)throw new Error('Origin cue source range mismatch');
  records.push({id:record.id,documentId:card.documentId,title:card.title,source:record.evidence,before:record.origin,after:origin,cues});
 }
 const changes=records.filter(r=>r.before!==r.after),counts={};for(const r of changes){const key=`${r.before} -> ${r.after}`;counts[key]=(counts[key]||0)+1;}
 const candidateChanges=[];
 for(const card of cards){
  const issues=[],input=(card.observations?.records||[]).map(r=>r.tableRows?r:{...r,origin:observationOrigin(r.evidence.quote)}),current=buildLiteratureExperiments(input,issues,card.excerpts),previous=card.observations?.experiments||[];
  const added=current.filter(e=>!previous.some(old=>old.id===e.id)),removed=previous.filter(e=>!current.some(now=>now.id===e.id));
  if(added.length||removed.length||issues.some(i=>i.reason==='statement-observation-unconfirmed'))candidateChanges.push({documentId:card.documentId,title:card.title,added,removed,issues});
 }
 const summary={version:SEMANTIC_CARD_VERSION,bindingVersion:EXPERIMENT_BINDING_VERSION,projectId,papers:cards.length,textRecords:records.length,changed:changes.length,transitions:counts,addedCandidates:candidateChanges.reduce((n,c)=>n+c.added.length,0),removedCandidates:candidateChanges.reduce((n,c)=>n+c.removed.length,0),scope:'Read-only source-origin and candidate rule audit; no knowledge-card or experimental writes. Not independent semantic accuracy.'};
 const directory=await mkdtemp('runtime/evaluations/observation-origins-');
 await writeFile(`${directory}/records.json`,JSON.stringify(records,null,2));await writeFile(`${directory}/summary.json`,JSON.stringify(summary,null,2));
 await writeFile(`${directory}/candidate-changes.json`,JSON.stringify(candidateChanges,null,2));
 await writeFile(`${directory}/review.md`,['# 来源归属规则复核','',`文字记录 ${records.length} 条，变化 ${changes.length} 条。未更新知识卡或研究记录；不是独立语义准确率。`,'',...changes.flatMap(r=>[`## ${r.title}`,`${r.before} → ${r.after}；页码 ${r.source.pages.join(', ')}`,'',r.source.quote,'',`触发原句：${r.cues.map(c=>c.quote).join(' / ')}`,''])].join('\n'));
 console.log(JSON.stringify({directory,...summary}));
}finally{await closeDatabase();}
