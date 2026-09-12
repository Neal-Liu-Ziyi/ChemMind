import {mkdtemp,writeFile} from 'node:fs/promises';
import {currentProjectChunks} from '../apps/api/src/repositories/chunk-dense-repository.mjs';
import {canonicalHybridRows} from '../apps/api/src/services/hybrid-chunk-policy.mjs';
import {assembleEvidenceSources} from '../apps/api/src/services/evidence-context-policy.mjs';
import {expandLiteratureEntryContext,verifyLiteratureEntryContext} from '../apps/api/src/services/literature-graph-service.mjs';
import {augmentEntryContext} from '../apps/api/src/services/literature-entry-context.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
const [projectId,documentId,chunkId]=process.argv.slice(2);if(!projectId||!documentId||!chunkId)throw new Error('Supply project, document and current anchor chunk IDs');
try{
 const rows=canonicalHybridRows(await currentProjectChunks(projectId,{documentIds:[documentId]}),{documentIds:[documentId]}),anchor=rows.find(r=>r.id===chunkId);if(!anchor)throw new Error('Anchor is no longer a current eligible source');
 const baseline=assembleEvidenceSources([anchor],5500,[],{contextRows:rows,maxUnits:3}),linked=await expandLiteratureEntryContext(projectId,[anchor],rows),enriched=augmentEntryContext(baseline,linked);await verifyLiteratureEntryContext(projectId,enriched.sources);
 for(const before of baseline.sources){const after=enriched.sources.find(s=>s.id===before.id);if(!after||JSON.stringify(after.evidenceUnits.slice(0,before.evidenceUnits.length))!==JSON.stringify(before.evidenceUnits))throw new Error('Original evidence was displaced');}
 const directory=await mkdtemp('runtime/evaluations/entry-context-');await writeFile(directory+'/comparison.json',JSON.stringify({projectId,documentId,chunkId,baseline,enriched,linked},null,2));
 await writeFile(directory+'/summary.md',['# 关联说明补读核查','',`锚点：${chunkId}`,`原证据 ${baseline.diagnostics.selectedUnits} 段，来源预算 ${baseline.diagnostics.selectedSourceTokens} tokens。`,`补充后 ${enriched.diagnostics.selectedUnits} 段，来源预算 ${enriched.diagnostics.selectedSourceTokens} tokens。`,`补入 ${enriched.diagnostics.entryContext.included} 项；已有原文覆盖 ${enriched.diagnostics.entryContext.covered} 项；未纳入 ${enriched.diagnostics.entryContext.omitted} 项。`,'','原有来源和片段均保留，论文数量与引用组数量分别计算。只补充来源关系明确的候选条目说明；适用范围、条目身份和化学解释仍需核查，未写入科学台账。',''].join('\n'));
 console.log(JSON.stringify({directory,baselineUnits:baseline.diagnostics.selectedUnits,enrichedUnits:enriched.diagnostics.selectedUnits,tokens:enriched.diagnostics.selectedSourceTokens,entryContext:enriched.diagnostics.entryContext}));
}finally{await closeDatabase();}
