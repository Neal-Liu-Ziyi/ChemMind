import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveProcurementIdentity,procurementTargets,normalizeProcurementRequirements,procurementQueryName} from '../src/services/procurement-identity.mjs';
import {discoverSupplierOffers} from '../src/services/procurement-online.mjs';

const json=v=>({status:200,text:JSON.stringify(v)});
function reader({smiles='CO',cas=['67-56-1']}={}){return async url=>url.includes('/property/')?json({PropertyTable:{Properties:[{CID:887,SMILES:smiles}]}}):json({Record:{RecordNumber:887,Section:[{TOCHeading:'CAS',Information:cas.map(String=>({Value:{StringWithMarkup:[{String}]}}))},{TOCHeading:'Deprecated CAS',Information:[{Value:{StringWithMarkup:[{String:'77810-22-1'}]}}]}]}});}
test('exact-structure lookup uses the unambiguous CAS section and preserves traceable identity',async()=>{
 const c=await resolveProcurementIdentity({name:'甲醇',smiles:'CO'},{read:reader()});assert.equal(c.cas,'67-56-1');assert.equal(c.identitySource.smiles,'CO');assert.match(c.identitySource.url,/heading=CAS/);
 await assert.rejects(resolveProcurementIdentity({smiles:'CO'},{read:reader({smiles:'CCO'})}),/不一致/);
 await assert.rejects(resolveProcurementIdentity({smiles:'CO'},{read:reader({cas:['67-56-1','64-17-5']})}),/歧义/);
});
test('procurement targets cover more than eight identities and deduplicate fixed components',()=>{
 const c=Array.from({length:12},(_,i)=>({id:`C${i}`,name:`candidate ${i}`,smiles:'C'.repeat(i+1)}));
 const targets=procurementTargets([{candidateId:'C0',name:'甲醇（第三组分）',smiles:'CO'},{candidateId:'C1',name:'甲醇',smiles:'CO'}],c);
 assert.equal(targets.length,13);assert.equal(targets.find(t=>t.smiles==='CO').name,'甲醇');assert.equal(targets.at(-1).lookupKey,'CO');
});
test('CAS pages provide prices despite unavailable general search; FX retains original price',async()=>{
 let searches=0;const result=await discoverSupplierOffers({cas:'67-56-1'},{onlineQuotes:true,country:'CN',currency:'USD'}, {search:{search:async()=>{searches++;throw new Error('CAPTCHA');}},read:async url=>url.includes('robots.txt')?{status:200,text:'User-agent: *'}:url.includes('frankfurter')?json({base:'CNY',date:'2026-10-23',rates:{USD:.14}}):{status:200,text:'<table><tr><th>名称</th><th>CAS</th><th>包装</th><th>价格</th></tr><tr><td>甲醇</td><td>67-56-1</td><td>500ml</td><td>80元</td></tr></table>'}});
 assert.equal(searches,0);assert.equal(result.rows[0].price,80);assert.equal(result.rows[0].currency,'CNY');assert.equal(result.fx[0].rate,.14);assert.match(result.rows[0].url,/CAS_67-56-1/);
});
test('multiple CAS identifiers require authoritative evidence and reverse CID verification',async()=>{
 const read=async url=>url.includes('/property/')?json({PropertyTable:{Properties:[{CID:6115,SMILES:'Nc1ccccc1'}]}}):json({Record:{RecordNumber:6115,Section:[{TOCHeading:'CAS',Information:[{URL:'https://commonchemistry.cas.org/detail?cas_rn=62-53-3',Value:{StringWithMarkup:[{String:'62-53-3'}]}},{Value:{StringWithMarkup:[{String:'18960-62-8'}]}}]}]}});
 const c=await resolveProcurementIdentity({smiles:'Nc1ccccc1'},{read});assert.equal(c.cas,'62-53-3');assert.match(c.identitySource.reverseUrl,/62-53-3/);assert.equal(c.identitySource.casAlternatives.length,2);
 await assert.rejects(resolveProcurementIdentity({smiles:'Nc1ccccc1'},{read:async url=>url.includes('/name/')?json({PropertyTable:{Properties:[{CID:887,SMILES:'CO'}]}}):read(url)}),/反向核对/);
});
test('condition aliases deduplicate and mixtures split without inventing component amounts',()=>{
 const needs=normalizeProcurementRequirements([{name:'乙腈／水混合介质',amount:2,unit:'ml'},{name:'MeCN（乙腈）'},{name:'含水乙腈作为待验证候选'},{name:'拟不外加催化剂'}]);
 assert.deepEqual(needs.map(r=>r.name),['乙腈','水','mecn','乙腈','水']);assert.equal(needs[0].amount,null);assert.equal(needs[0].source.mixtureAmount,2);
 assert.equal(procurementTargets(needs,[]).length,2);assert.equal(procurementQueryName('暂选MeCN'),'acetonitrile');
 const merged=procurementTargets([{name:'水'}],[{id:'C1',name:'水',canonicalSmiles:'O'}]);assert.equal(merged.length,1);assert.deepEqual(merged[0].lookupKeys,['O','water']);
});
test('name-only lookup resolves observed structure before binding a price identity',async()=>{
 const c=await resolveProcurementIdentity({name:'MeCN（乙腈）'},{read:async url=>url.includes('/property/')?json({PropertyTable:{Properties:[{CID:6342,SMILES:'CC#N'}]}}):json({Record:{RecordNumber:6342,Section:[{TOCHeading:'CAS',Information:[{Value:{StringWithMarkup:[{String:'75-05-8'}]}}]}]}})});
 assert.equal(c.cas,'75-05-8');assert.equal(c.canonicalSmiles,'CC#N');assert.equal(c.identitySource.kind,'pubchem-name-resolved');
});
test('name fallback repairs PubChem SMILES standardization only when original structure matches',async()=>{
 const read=async url=>url.includes('/property/')?json({PropertyTable:{Properties:[{CID:url.includes('/name/')?2724126:549976,SMILES:url.includes('/name/')?'CC1(C)CCCC(C)(C)N1[O]':'CC1(C)CCCC(C)(C)N1O'}]}}):json({Record:{RecordNumber:2724126,Section:[{TOCHeading:'CAS',Information:[{Value:{StringWithMarkup:[{String:'2564-83-2'}]}}]}]}});
 const result=await resolveProcurementIdentity({name:'TEMPO',smiles:'CC1(C)CCCC(C)(C)N1[O]'},{read});
 assert.equal(result.cas,'2564-83-2');assert.match(result.identitySource.propertyUrl,/name\/tempo/);
 await assert.rejects(resolveProcurementIdentity({name:'TEMPO',smiles:'CCO'},{read}),/不一致/);
});
test('multiple authoritative identifiers need distinct source consensus and exact reverse CID',async()=>{
 const read=async url=>url.includes('/property/')?json({PropertyTable:{Properties:[{CID:8125,SMILES:'C=CCCCCCC'}]}}):json({Record:{RecordNumber:8125,Section:[{TOCHeading:'CAS',Information:[1,2,3,4].map(n=>({ReferenceNumber:n,URL:n===1?'https://commonchemistry.cas.org/detail?cas_rn=111-66-0':undefined,Value:{StringWithMarkup:[{String:'111-66-0'}]}})).concat([{ReferenceNumber:5,URL:'https://commonchemistry.cas.org/detail?cas_rn=25377-83-7',Value:{StringWithMarkup:[{String:'25377-83-7'}]}}])}]}});
 const c=await resolveProcurementIdentity({name:'1-辛烯',smiles:'C=CCCCCCC'},{read});assert.equal(c.cas,'111-66-0');assert.equal(c.identitySource.casSupport[0].count,4);assert.ok(c.identitySource.reverseUrl);
 await assert.rejects(resolveProcurementIdentity({smiles:'C=CCCCCCC'},{read:async url=>url.includes('/name/')?json({PropertyTable:{Properties:[{CID:1,SMILES:'C'}]}}):read(url)}),/反向核对/);
});
