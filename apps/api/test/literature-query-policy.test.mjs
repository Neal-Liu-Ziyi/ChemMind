import test from 'node:test';
import assert from 'node:assert/strict';
import {compileLiteratureQueries,LITERATURE_QUERY_INSTRUCTIONS} from '../src/services/literature-query-policy.mjs';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';

test('concept plans keep full chemical names and produce short distinct queries',()=>{
  const plans=[{concepts:['"benzoic acid"','esterification'],purpose:'broad',gap:'direct reaction'},{concepts:['esterification','"benzoic acid"'],purpose:'broad',gap:'same concepts reordered'},{concepts:['Amberlyst','esterification'],purpose:'broad',gap:'catalyst family'}];
  assert.deepEqual(compileLiteratureQueries(plans),['"benzoic acid" esterification','Amberlyst esterification']);
  assert.match(LITERATURE_QUERY_INSTRUCTIONS,/two core concepts/);
});
test('known-paper lookups retain the whole title and overloaded plans are not silently truncated',()=>{
  const title='Esterification of benzoic acid in microwave tubular flow reactor';
  assert.deepEqual(compileLiteratureQueries([{concepts:[title],purpose:'known-paper',gap:'find this paper'}]),[title]);
  assert.deepEqual(compileLiteratureQueries([{concepts:['acid','ethanol','catalyst','water'],purpose:'broad',gap:'too many'}]),[]);
  assert.deepEqual(compileLiteratureQueries(undefined,['legacy checkpoint query']),['legacy checkpoint query']);
});
test('the research workflow executes the concept plan rather than a long duplicate query string',async()=>{
  let calls=0;const searched=[];
  const result=await executeChatWorkflow({id:'Q',projectId:'P',sessionId:'S',sequence:1,purpose:'research',language:'en',message:'Find catalyst studies',attachmentIds:[],onlineAllowed:true},{
    loadState:async()=>({project:{name:'Fixture'}}),getChatState:async()=>({jobs:[],files:[],documents:[],legacyMessages:[],intake:{version:0,mode:'paused',fields:{}}}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),fileInputs:async()=>({images:[],documents:[]}),progress:async()=>{},searchLocal:async()=>({results:[]}),searchDense:async()=>({candidates:[]}),capabilityStatus:async()=>({onlineLiterature:{providers:[{id:'crossref',configured:true}]}}),scholarAdapter:{search:async request=>{searched.push(request.query);return {candidates:[]};}},
    generate:async({context})=>({output:++calls===1?{intent:'research',queries:['benzoic acid ethanol esterification ethyl benzoate catalyst reusable water inhibition'],queryPlans:[{concepts:['"benzoic acid"','esterification'],purpose:'broad',gap:'direct reaction'}],fileIds:[],answer:'',researchNotes:''}:{answer:'No papers returned in this fixture.',citationIds:[],nextQueries:[],researchNotes:''}}),
  });
  assert.deepEqual(searched,['"benzoic acid" esterification']);assert.equal(result.statistics.queries,1);
});
