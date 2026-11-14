// Explicit local import. Usage: node --env-file-if-exists=.env scripts/import-final-experiments.mjs PROJECT_ID FILE.xlsx
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {parseMcpDataset} from '../apps/api/src/services/mcp-dataset.mjs';
import {analyzeExperiments} from '../apps/api/src/services/experimental-results.mjs';
import {addExperimentalDataset,projectAccess} from '../apps/api/src/repositories/mcp-repository.mjs';
import {submitAnalysis} from '../apps/api/src/services/mcp-service.mjs';
import {adminPrincipal} from '../apps/api/src/services/mcp-policy.mjs';
import {closeDatabase} from '../apps/api/src/repositories/database.mjs';
const [projectId,file]=process.argv.slice(2);
try{
 if(!projectId||!file)throw new Error('Provide PROJECT_ID and FILE.xlsx explicitly.');
 const principal=adminPrincipal(process.env.AUTO_R_LOGIN_USERNAME||'researcher1');
 const project=await projectAccess(principal,projectId,true);
 const data=await parseMcpDataset({filename:path.basename(file),base64:(await readFile(file)).toString('base64')},{experimental:true});
 const report=analyzeExperiments(data.rows);
 const dataset=await addExperimentalDataset(principal,projectId,{name:path.basename(file),...data});
 const task=await submitAnalysis(principal,projectId,{kind:'experimental',datasetId:dataset.id,requestKey:`experimental:${dataset.id}`});
 console.log(JSON.stringify({project:project.name,projectId,datasetId:dataset.id,taskId:task.id,total:report.totalRows,included:report.includedRows,review:report.reviewRows,duplicateRows:report.duplicateRows}));
}finally{await closeDatabase();}
