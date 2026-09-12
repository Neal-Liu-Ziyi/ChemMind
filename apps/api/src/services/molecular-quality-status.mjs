import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateMolecularEvaluationSuite,MOLECULAR_EVALUATION_VERSION} from './molecular-image-evaluation.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..'),digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function getMolecularQualityStatus(base=path.join(root,'runtime/evaluations')){
 try{
  const marker=JSON.parse(await readFile(path.join(base,'ocsr-quality-current.json'),'utf8'));if(!/^ocsr-quality-[a-zA-Z0-9_-]{1,60}$/.test(marker.directory))throw new Error('Invalid report path');
  const directory=path.join(base,marker.directory),bytes=await readFile(path.join(directory,'report.json'));if(digest(bytes)!==marker.reportHash)throw new Error('Evaluation report changed');
  const report=JSON.parse(bytes),suite=JSON.parse(await readFile(path.join(directory,'frozen-input.json'),'utf8')),validated=validateMolecularEvaluationSuite(suite);
  if(report.version!==MOLECULAR_EVALUATION_VERSION||validated.suiteHash!==report.suiteHash||report.total!==suite.cases.length||report.rows.length!==report.total||!report.backendVerified)throw new Error('Evaluation binding mismatch');
  for(const key of ['parseable','exact','connectivityExact','stereoCases','stereoExact','stereoOnlyErrors'])if(!Number.isInteger(report[key])||report[key]<0||report[key]>report.total)throw new Error('Invalid evaluation counts');
  const currentBackend=report.backend?.workerHash===digest(await readFile(path.join(root,'services/document-parser/molecular_region.py')));
  return {available:true,currentBackend,referenceStructures:new Set(suite.cases.map(c=>c.referenceSmiles)).size,sourceKind:suite.sourceKind,split:suite.split,trainingOverlap:suite.trainingOverlap,total:report.total,parseable:report.parseable,exact:report.exact,connectivityExact:report.connectivityExact,stereoCases:report.stereoCases,stereoExact:report.stereoExact,stereoOnlyErrors:report.stereoOnlyErrors,families:report.families,independentAcceptance:false,scope:'Global development test on fixed crops; not this project’s paper accuracy, detection coverage or scientific validation.'};
 }catch(error){return {available:false,reason:error.code==='ENOENT'?'not-run':'report-unverified'};}
}
