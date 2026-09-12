import {mkdtemp,writeFile} from 'node:fs/promises';
import {currentProjectChunks} from '../apps/api/src/repositories/chunk-dense-repository.mjs';
import {getProjectKnowledgeCards} from '../apps/api/src/repositories/literature-card-repository.mjs';
import {buildLiteratureSourceGraph,traverseLiteratureSourceGraph} from '../apps/api/src/services/literature-graph-policy.mjs';
import {canonicalHybridRows} from '../apps/api/src/services/hybrid-chunk-policy.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
const projectId=process.argv[2];if(!projectId)throw new Error('Supply the project ID for a local source-graph audit');
try{
 const rows=canonicalHybridRows(await currentProjectChunks(projectId,{})),{cards}=rows.length?await getProjectKnowledgeCards(projectId,[...new Set(rows.map(r=>r.document_id))]):{cards:[]};
 const graph=buildLiteratureSourceGraph(cards,rows),byId=new Map(rows.map(r=>[r.id,r]));
 const invalidEdges=graph.edges.filter(e=>{const r=byId.get(e.evidence.chunkId);return !r||r.retrieval_text.slice(e.evidence.startUtf16,e.evidence.endUtf16)!==e.evidence.quote;});
 if(invalidEdges.length)throw new Error('Graph edge quote/range verification failed');
 const queries=['benzoic acid','ethanol','methanol','levulinic acid','oleic acid'];
 const comparisons=queries.map(queryText=>{const walk=traverseLiteratureSourceGraph(graph,{queryText,maxSeeds:1,maxHops:3,maxNodes:200});return {queryText,...walk,multiHopSources:walk.paths.filter(p=>p.hops>1&&p.id.startsWith('chunk:')).map(p=>({chunkId:p.id.slice(6),hops:p.hops,path:p.path,text:byId.get(p.id.slice(6)).retrieval_text}))};});
 const directory=await mkdtemp('runtime/evaluations/literature-graph-'),summary={projectId,documents:cards.length,sourceChunks:rows.length,nodes:graph.nodes.length,edges:graph.edges.length,candidateEntries:graph.nodes.filter(n=>n.kind==='candidate-entry').length,issues:graph.issues,invalidEdges:invalidEdges.length,comparisons:comparisons.map(c=>({query:c.queryText,sources:c.sourceIds.length,multiHopSources:c.multiHopSources.length,limited:c.limited})),scope:'Development provenance/path audit. No independent relevance labels, chemical entailment validation or automatic retrieval enablement.'};
 await writeFile(directory+'/graph.json',JSON.stringify(graph,null,2));await writeFile(directory+'/paths.json',JSON.stringify(comparisons,null,2));await writeFile(directory+'/summary.json',JSON.stringify(summary,null,2));
 await writeFile(directory+'/summary.md',['# 文献来源关系图开发核查','',`文献 ${summary.documents} 篇；当前片段 ${summary.sourceChunks} 个；候选条目 ${summary.candidateEntries} 个。`,`图节点 ${summary.nodes} 个，来源连接 ${summary.edges} 条；原句范围错误 ${summary.invalidEdges} 条。`,'','这里只核查名称提及和条目来源路径，没有证明化学实体同实验配对，也没有独立相关性金标准。默认检索未启用这层图。','','| 查询 | 返回来源 | 多跳来源 | 达到遍历上限 |','| --- | ---: | ---: | --- |',...summary.comparisons.map(c=>`| ${c.query} | ${c.sources} | ${c.multiHopSources} | ${c.limited?'是':'否'} |`),'','多跳只沿单个候选条目的明确来源扩展，不允许经过另一化学名称或另一条目拼接关系。',''].join('\n'));
 console.log(JSON.stringify({directory,...summary}));
}finally{await closeDatabase();}
