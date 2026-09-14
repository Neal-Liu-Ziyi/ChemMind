import {mkdtemp,writeFile,appendFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {currentProjectChunks} from '../apps/api/src/repositories/chunk-dense-repository.mjs';
import {getProjectKnowledgeCards} from '../apps/api/src/repositories/literature-card-repository.mjs';
import {buildLiteratureSourceGraph,traverseLiteratureSourceGraph} from '../apps/api/src/services/literature-graph-policy.mjs';
import {canonicalHybridRows} from '../apps/api/src/services/hybrid-chunk-policy.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
import {retrieveLiteratureGraphChunks,verifyLiteratureGraphBindings} from '../apps/api/src/services/literature-graph-service.mjs';
import {currentReviewedSemanticRoles} from '../apps/api/src/services/semantic-role-service.mjs';
import {attachCurrentRoleEntryBindings} from '../apps/api/src/services/semantic-role-entry-service.mjs';
const projectId=process.argv[2];if(!projectId)throw new Error('Supply the project ID for a local source-graph audit');
try{
 const rows=canonicalHybridRows(await currentProjectChunks(projectId,{})),{cards}=rows.length?await getProjectKnowledgeCards(projectId,[...new Set(rows.map(r=>r.document_id))]):{cards:[]};
 const reviewedRoles=await attachCurrentRoleEntryBindings(projectId,await currentReviewedSemanticRoles(projectId,[...new Set(rows.map(r=>r.document_id))]),cards,rows);
 const graph=buildLiteratureSourceGraph(cards,rows,reviewedRoles),byId=new Map(rows.map(r=>[r.id,r]));
 const invalidEdges=graph.edges.filter(e=>{const r=byId.get(e.evidence.chunkId);return !r||r.retrieval_text.slice(e.evidence.startUtf16,e.evidence.endUtf16)!==e.evidence.quote;});
 if(invalidEdges.length)throw new Error('Graph edge quote/range verification failed');
 const queries=['benzoic acid','ethanol','methanol','levulinic acid','oleic acid'];
 const comparisons=queries.map(queryText=>{const walk=traverseLiteratureSourceGraph(graph,{queryText,maxSeeds:1,maxHops:3,maxNodes:200});return {queryText,...walk,multiHopSources:walk.paths.filter(p=>p.hops>1&&p.id.startsWith('chunk:')).map(p=>({chunkId:p.id.slice(6),hops:p.hops,path:p.path,text:byId.get(p.id.slice(6)).retrieval_text}))};});
 const roleChecks=graph.nodes.filter(n=>n.kind==='stated-role').map(role=>{
  const queryText=`${role.properties.subjectText} ${role.properties.statedRole.replaceAll('-',' ')}`;
  const walk=traverseLiteratureSourceGraph(graph,{queryText,maxSeeds:6,maxHops:3,maxNodes:200});
  const expected=graph.edges.filter(e=>e.source===role.id&&e.relationship==='has-role-source').map(e=>e.target.slice(6));
  return {roleId:role.id,queryText,expectedSourceIds:expected,sourceFound:expected.every(id=>walk.sourceIds.includes(id)),roleSeeded:walk.seeds.includes(role.id),walk};
 });
 // Match the actual workspace adapter: six seeds, provenance-only output and
 // at most 100 candidates. Single-seed entity walks alone do not cover it.
 const workspace=[];
 for(const queryText of queries){
  const result=await retrieveLiteratureGraphChunks(projectId,{queryText,maxResults:100,provenanceOnly:true},{rows:async()=>rows,cards:async()=>({cards,reviewedRoles})});
  await verifyLiteratureGraphBindings(projectId,result.rows,null,{load:async()=>({rows,graph})});
  const paths=result.rows.map(row=>({chunkId:row.id,documentId:row.document_id,text:row.retrieval_text,binding:row.graphBinding}));
  for(const {chunkId,binding} of paths){
   let cursor=binding.path.seed;const visited=new Set([cursor]),entryIds=new Set();
   if(cursor.startsWith('entry:'))entryIds.add(cursor);
   for(const edgeId of binding.path.path){const edge=graph.edges.find(e=>e.id===edgeId);if(!edge||![edge.source,edge.target].includes(cursor))throw new Error('Disconnected workspace graph path');cursor=edge.source===cursor?edge.target:edge.source;if(visited.has(cursor))throw new Error('Cyclic workspace graph path');visited.add(cursor);if(cursor.startsWith('entry:'))entryIds.add(cursor);}
   if(cursor!==`chunk:${chunkId}`||entryIds.size!==1||!entryIds.has(binding.path.entryId))throw new Error('Workspace path merged or omitted an entry');
  }
  workspace.push({queryText,returned:paths.length,limited:result.trace.limited,trace:result.trace,paths});
 }
 const directory=await mkdtemp('runtime/evaluations/literature-graph-'),summary={projectId,documents:cards.length,sourceChunks:rows.length,nodes:graph.nodes.length,edges:graph.edges.length,candidateEntries:graph.nodes.filter(n=>n.kind==='candidate-entry').length,issues:graph.issues,invalidEdges:invalidEdges.length,comparisons:comparisons.map(c=>({query:c.queryText,sources:c.sourceIds.length,multiHopSources:c.multiHopSources.length,limited:c.limited})),scope:'Development provenance/path audit. No independent relevance labels, chemical entailment validation or automatic retrieval enablement.'};
 await writeFile(directory+'/graph.json',JSON.stringify(graph,null,2));await writeFile(directory+'/paths.json',JSON.stringify(comparisons,null,2));
 summary.graphVersion=graph.version;summary.graphHash=graph.hash;summary.workspaceComparisons=workspace.map(w=>({query:w.queryText,sources:w.returned,limited:w.limited}));summary.workspaceBoundaryViolations=0;
 summary.roleCoverage={cases:roleChecks.length,sourceFound:roleChecks.filter(c=>c.sourceFound).length,roleSeeded:roleChecks.filter(c=>c.roleSeeded).length,scope:'Queries derived from encoded role claims; implementation coverage only, not independent relevance or chemical accuracy.'};
 summary.codeHashes=Object.fromEntries(await Promise.all(['scripts/evaluate-literature-source-graph.mjs','apps/api/src/services/literature-graph-policy.mjs','apps/api/src/services/literature-graph-service.mjs','apps/api/src/services/evidence-context-policy.mjs','apps/api/src/services/literature-role-policy.mjs'].map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')])));
 await writeFile(directory+'/role-paths.json',JSON.stringify(roleChecks,null,2));
 summary.codeHashes['apps/api/src/services/semantic-role-service.mjs']=createHash('sha256').update(await readFile('apps/api/src/services/semantic-role-service.mjs')).digest('hex');
 for(const file of ['apps/api/src/services/semantic-role-entry-service.mjs','apps/api/src/services/semantic-role-entry-policy.mjs'])summary.codeHashes[file]=createHash('sha256').update(await readFile(file)).digest('hex');
 await writeFile(directory+'/workspace-paths.json',JSON.stringify(workspace,null,2));await writeFile(directory+'/summary.json',JSON.stringify(summary,null,2));
 await writeFile(directory+'/summary.md',['# 文献来源关系图开发核查','',`文献 ${summary.documents} 篇；当前片段 ${summary.sourceChunks} 个；候选条目 ${summary.candidateEntries} 个。`,`图节点 ${summary.nodes} 个，来源连接 ${summary.edges} 条；原句范围错误 ${summary.invalidEdges} 条。`,'','这里只核查名称提及和条目来源路径，没有证明化学实体同实验配对，也没有独立相关性金标准。默认检索未启用这层图。','','| 查询 | 返回来源 | 多跳来源 | 达到遍历上限 |','| --- | ---: | ---: | --- |',...summary.comparisons.map(c=>`| ${c.query} | ${c.sources} | ${c.multiHopSources} | ${c.limited?'是':'否'} |`),'','多跳只沿单个候选条目的明确来源扩展，不允许经过另一化学名称或另一条目拼接关系。',''].join('\n'));
 await appendFile(directory+'/summary.md',['','## 实际工作台配置','',`图版本：${graph.version}。六个起点、最多 100 条来源、仅沿条目来源路径返回。循环、断开的路径或跨条目拼接会使评估失败；本次未发现这些问题。`,'','| 查询 | 条目关联来源 | 达到上限 |','| --- | ---: | --- |',...summary.workspaceComparisons.map(c=>`| ${c.query} | ${c.sources} | ${c.limited?'是':'否'} |`),'','空结果不证明论文没有相关内容；达到上限也不是已穷尽全部证据。来源路径文件为 workspace-paths.json。',''].join('\n'));
 console.log(JSON.stringify({directory,...summary}));
}finally{await closeDatabase();}
