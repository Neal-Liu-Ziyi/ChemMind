import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {generateLiteratureNetwork} from '../apps/api/src/services/literature-network-service.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';

// node --env-file-if-exists=.env scripts/export-literature-network.mjs PROJECT_ID [OUTPUT_DIR] [title-abstract|body]
const [projectId,output='runtime/outputs/literature-network',scope='title-abstract']=process.argv.slice(2);
try {
  if(!projectId)throw new Error('Usage: export-literature-network.mjs PROJECT_ID [OUTPUT_DIR] [title-abstract|body]');
  const result=await generateLiteratureNetwork(projectId,{scope});
  const destination=path.resolve(output,`${result.graph.corpusHash.slice(0,12)}-${scope}`);
  await mkdir(destination,{recursive:true});
  await Promise.all(Object.entries({'literature-network.svg':result.svg,'network-audit.json':JSON.stringify(result.graph,null,2),'nodes.csv':result.nodesCsv,'edges.csv':result.edgesCsv}).map(([name,content])=>writeFile(path.join(destination,name),content)));
  console.log(JSON.stringify({destination,coverage:result.graph.coverage,warnings:result.graph.warnings},null,2));
} finally {await closeDatabase();}
