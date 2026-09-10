import {readFile} from 'node:fs/promises';
export async function loadPaperEvaluationSuite(file){
 if(file)return JSON.parse(await readFile(file,'utf8'));
 const seeds=JSON.parse(await readFile(new URL('../../../../tests/fixtures/research-foundation-baseline.json',import.meta.url),'utf8'));
 const suite=JSON.parse(await readFile(new URL('../../../../tests/fixtures/paper-retrieval-topics.json',import.meta.url),'utf8'));
 const annotations=seeds.realLiteratureCases.map(c=>({title:c.title,page:c.page,quote:c.quote,relevance:'relevant',relation:'confirmed'}));
 suite.cases.unshift(...seeds.realLiteratureCases.map((c,i)=>({id:`PAIR-QUERY-${i+1}`,groupId:'benzoic-acid-ethanol',mode:'pair',question:c.question,split:'development',reviewStatus:'proposed',judgmentCoverage:'partial',annotations})));
 for(const c of suite.cases){c.exposure='development-used';c.groupId||=c.id==='TOPIC-CALIBRATION'?'external-calibration':'catalyst-deactivation';}
 return suite;
}
