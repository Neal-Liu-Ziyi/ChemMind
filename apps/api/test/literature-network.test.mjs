import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLiteratureNetwork,networkDocument,networkOptions,networkCsv,clusterNetwork,recoverNetworkAbstract} from '../src/services/literature-network.mjs';
import {renderLiteratureNetworkSvg} from '../src/services/literature-network-svg.mjs';

const vocabulary=[{id:'acid',label:'Carboxylic acids',aliases:['carboxylic acid']},{id:'alkene',label:'Alkenes',aliases:['alkene','olefin']},{id:'photo',label:'Photoredox catalysis',aliases:['photoredox']}];
const doc=(id,text,extra={})=>({id,title:text,parsed:true,sources:[{id:`${id}:title`,documentId:id,kind:'title',text,pages:[]}],...extra});
const options={minDocuments:1,minCooccurrence:1};
test('synonyms and repeated mentions count once per DOI; edge weights retain auditable documents',()=>{
  const g=buildLiteratureNetwork([doc('a','Alkenes olefin alkene carboxylic acid',{doi:'https://doi.org/10.1/A'}),doc('b','Alkenes',{doi:'10.1/a'}),doc('c','Photoredox alkene'),doc('d','Carboxylic acid')],options,vocabulary);
  assert.equal(g.coverage.uniqueDocuments,3);assert.equal(g.coverage.duplicatesMerged,1);
  assert.equal(g.nodes.find(n=>n.id==='alkene').documentFrequency,2);
  const edge=g.allEdges.find(e=>new Set([e.source,e.target]).has('acid'));
  assert.equal(edge.documentCount,1);assert.equal(edge.weight,0.5);assert.deepEqual(edge.documentIds,['a']);
  assert.equal(g.nodes.find(n=>n.id==='alkene').occurrences[0].sources[0].sourceId,'a:title');
});
test('exact SHA duplicates, not similar titles, are merged; unparsed files are visible exclusions',()=>{
  const g=buildLiteratureNetwork([doc('a','Alkenes',{sha256:'same'}),doc('b','Alkenes',{sha256:'same'}),doc('c','Alkenes'),doc('d','Alkenes',{parsed:false})],options,vocabulary);
  assert.equal(g.coverage.uniqueDocuments,2);assert.equal(g.coverage.excludedDocuments.length,1);assert.equal(g.nodes[0].documentFrequency,2);
});
const chunk=(id,text,extra={})=>({id,eligible:true,kind:'paragraph',section_path:[],segments:[{role:'content',member:{exactText:text,blockId:id,locators:[{pageNumber:1}]}}],...extra});
test('abstract extraction does not silently include introduction, reference sections or context copies',()=>{
  const d=networkDocument({id:'a',title:'Alkenes'},[chunk('a','Abstract: Photoredox reaction'),chunk('b','Carboxylic acid introduction'),chunk('c','Abstract: acid references',{section_path:['References']}),chunk('d','Alkenes',{segments:[{role:'context',member:{exactText:'Carboxylic acid'}}]})],'title-abstract');
  assert.equal(d.sources.length,2);assert.equal(d.hasAbstract,true);assert.equal(d.sources[1].id,'a');
  const noAbstract=networkDocument({id:'b',title:'Alkenes'},[chunk('a','Photoredox introduction')],'title-abstract');
  assert.equal(noAbstract.hasAbstract,false);assert.equal(noAbstract.sources.length,1);
});
test('body omits bibliography following an explicit heading and ignores ineligible text',()=>{
  const d=networkDocument({id:'a',title:'Alkenes'},[chunk('a','Carboxylic acid'),chunk('b','Photoredox',{eligible:false}),chunk('r','References',{kind:'heading'}),chunk('r1','Photoredox')],'body');
  assert.deepEqual(d.sources.map(s=>s.id),['a:title','a']);
});
test('original blocks recover separate abstract headings and paragraphs, with boundaries and provenance',()=>{
  const block=(id,text,kind='paragraph',pageNumber=1)=>({id,kind,content:{text},locators:[{pageNumber}],section_path:[]});
  const blocks=[block('title','A chemistry paper','section'),block('h','Abstract','section'),block('a','Alkenes and photoredox catalysis.'),block('b','Carboxylic acids provide another component.'),block('f','Journal footer','page_furniture'),block('i','1. Introduction','section'),block('intro','Unrelated body text.')];
  const d=networkDocument({id:'paper',title:'A paper'},[chunk('eligible','Introduction only')],'title-abstract',blocks);
  assert.equal(d.hasAbstract,true);assert.equal(d.abstractRecovered,true);assert.deepEqual(d.sources.map(s=>s.id),['paper:title','a','b']);assert.equal(d.sources[1].blockId,'a');assert.deepEqual(d.sources[1].pages,[1]);
  assert.equal(recoverNetworkAbstract({id:'x'},[block('a','This is an unlabelled introduction.')]).length,0);
  assert.equal(recoverNetworkAbstract({id:'x'},[block('h','Abstract','section',8),block('a','A cited abstract.', 'paragraph',8)]).length,0);
  assert.deepEqual(recoverNetworkAbstract({id:'x'},[block('a','ABSTRACT: Alkenes.\nKeywords: catalysis\nIntroduction: other stuff')]).map(s=>s.text),['ABSTRACT: Alkenes.']);
});
test('community explanations and missing abstracts retain countable source documents',()=>{
  const g=buildLiteratureNetwork([doc('a','Alkenes carboxylic acid',{hasAbstract:true}),doc('b','Alkenes'),doc('c','Photoredox')],options,vocabulary);
  for(const c of g.interpretation.communities){const ids=new Set(g.nodes.filter(n=>n.community===c.id).flatMap(n=>n.occurrences.map(o=>o.corpusId)));assert.equal(c.documentCount,ids.size);assert.ok(c.representativeDocumentIds.every(id=>ids.has(id)));assert.ok(c.label);}
  assert.deepEqual(g.interpretation.missingAbstractDocuments.map(d=>d.id),['b','c']);assert.equal(g.interpretation.density,1/3);
});
test('longer overlapping phrases do not manufacture cooccurrence from a single mention',()=>{
  const g=buildLiteratureNetwork([doc('a','terminal alkynes')],options,[{id:'alkynes',label:'Alkynes',aliases:[]},{id:'terminal',label:'Terminal alkynes',aliases:[]}]);
  assert.deepEqual(g.nodes.map(n=>n.id),['terminal']);assert.equal(g.edges.length,0);
});
test('Chinese terms are recognised in continuous prose, without imposing Latin word boundaries',()=>{
  const graph=buildLiteratureNetwork([doc('a','研究磺酰叠氮与烯烃的反应')],options);
  assert.ok(graph.nodes.some(n=>n.id==='sulfonyl-azides'));assert.ok(graph.nodes.some(n=>n.id==='alkenes'));
});
test('communities reflect graph topology and are independent of display pruning',()=>{
  const nodes=['a','b','c','d'].map(id=>({id})),edges=[{source:'a',target:'b',weight:1},{source:'c',target:'d',weight:1},{source:'b',target:'c',weight:0.01}];
  const clusters=clusterNetwork(nodes,edges);assert.equal(clusters[0].community,clusters[1].community);assert.equal(clusters[2].community,clusters[3].community);assert.notEqual(clusters[0].community,clusters[2].community);
  const documents=[doc('a','Alkenes carboxylic acid photoredox'),doc('b','Alkenes carboxylic acid')];
  const a=buildLiteratureNetwork(documents,{...options,maxEdges:1},vocabulary),b=buildLiteratureNetwork(documents,{...options,maxEdges:5},vocabulary);
  assert.deepEqual(a.nodes,b.nodes);assert.equal(a.edges.length,1);assert.equal(a.allEdges.length,3);assert.equal(networkCsv(a,'edges').split('\r\n').length,4);
});
test('deterministic graph, non-empty editable SVG, escaped scientific labels, bounded inputs',()=>{
  const documents=[doc('b','Photoredox alkenes'),doc('a','Alkenes carboxylic acid')],a=buildLiteratureNetwork(documents,options,vocabulary),b=buildLiteratureNetwork([...documents].reverse(),options,vocabulary);
  assert.equal(a.corpusHash,b.corpusHash);assert.deepEqual(a.nodes,b.nodes);assert.equal(renderLiteratureNetworkSvg(a),renderLiteratureNetworkSvg(b));
  a.nodes[0].label='<script>&';const svg=renderLiteratureNetworkSvg(a);assert.ok(svg.includes('&lt;script&gt;&amp;'));assert.ok(!svg.includes('<script>'));assert.ok(svg.includes('<text'));assert.ok(!svg.includes('NaN'));
  assert.throws(()=>networkOptions({maxNodes:800}));assert.throws(()=>networkOptions({minDocuments:0}));assert.throws(()=>networkOptions({scope:'all-projects'}));
});
