import test from 'node:test';
import assert from 'node:assert/strict';
import {groupChatCitations,buildLiteratureReport} from '../src/services/chat-literature-report.mjs';
const docs=[1,2,3,4].map(i=>({id:`LIT-${i}`,title:`Paper ${i}`,doi:`10.123/p${i}`,linkedToProject:true}));
const cite=(doc,page,id)=>({id,kind:'full-text',title:`Paper ${doc}`,pageNumber:page,key:`LIT-${doc}:p${page}`,url:`/api/projects/P1/literature/LIT-${doc}/file#page=${page}`});
const seven=[cite(1,1,'S64'),cite(1,2,'S65'),cite(2,1,'S67'),cite(2,2,'S68'),cite(2,3,'S75'),cite(3,1,'S61'),cite(3,2,'S62')];
test('seven page citations from three papers do not become seven documents',()=>{
  const result=groupChatCitations(seven,docs);
  assert.deepEqual(result.summary,{papers:3,pageReferences:7,otherReferences:0});
  assert.deepEqual(result.groups.map(g=>g.pages),[[1,2],[1,2,3],[1,2]]);
});
test('full text and metadata of the same DOI group together; repeated pages count once',()=>{
  const sources=[...seven,cite(1,1,'S90'),{id:'S1',kind:'abstract',doi:'https://doi.org/10.123%2Fp1',title:'Different metadata title',url:'https://doi.org/10.123%2Fp1'}];
  const r=groupChatCitations(sources,docs);
  assert.deepEqual(r.summary,{papers:3,pageReferences:7,otherReferences:1});
  assert.equal(r.groups[0].citations.length,4);
  assert.equal(groupChatCitations([{id:'a',title:'Same title',doi:'10.1/a'},{id:'b',title:'Same title',doi:'10.1/b'}]).summary.papers,2);
});
test('legacy reports show the fourth acquired paper as uncited without inventing failed acquisition reasons',()=>{
  const job={id:'J1',state:'completed',message:'Research',result:{citations:seven,statistics:{candidates:60,acquired:4,pages:20},acquisitionReceipts:docs.map(d=>({documentId:d.id}))}};
  const report=buildLiteratureReport(job,docs);
  assert.equal(report.historyAvailable,false);assert.deepEqual(report.acquisition,[]);
  assert.equal(report.documents.filter(d=>d.cited).length,3);
  assert.equal(report.documents[3].status,'acquired-not-cited');assert.equal(report.documents[3].reasonCode,null);
  assert.equal(buildLiteratureReport({...job,result:{citations:[]}},docs).documents.every(d=>!d.cited&&!d.acquiredForAnswer),true);
});
test('latest failed-task acquisition progress is not hidden by an earlier report checkpoint',()=>{
  const job={id:'J1',state:'failed',result:{citations:[],statistics:{candidates:1,acquired:0,pages:0},literatureAcquisition:[]},progress:{candidates:2,acquired:0,pages:0,literatureAcquisition:[{title:'Failed source',status:'failed',reasonCode:'provider-unavailable',events:[]}]}};
  const report=buildLiteratureReport(job,[]);
  assert.equal(report.historyAvailable,true);assert.equal(report.acquisition[0].status,'failed');assert.equal(report.job.statistics.candidates,2);
});
test('reused papers with missing or null event history expose empty histories without inventing attempts',()=>{
 const records=[{title:'Imported one',status:'reused'},{title:'Imported two',status:'reused',events:null}];
 const report=buildLiteratureReport({id:'J',state:'completed',result:{literatureAcquisition:records}},[]);
 assert.deepEqual(report.acquisition.map(r=>r.events),[[],[]]);assert.equal(report.historyAvailable,true);
 assert.equal(records[0].events,undefined);assert.equal(records[1].events,null);
});
