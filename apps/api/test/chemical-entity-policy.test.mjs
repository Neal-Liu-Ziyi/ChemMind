import test from 'node:test';
import assert from 'node:assert/strict';
import {CHEMICAL_ENTITIES,knownEntities,entityMentions,localEntityPlan} from '../src/services/chemical-entity-policy.mjs';

test('every curated alias identifies its complete molecule without embedded shorter identities',()=>{
 for(const entity of CHEMICAL_ENTITIES)for(const alias of entity.aliases){
  assert.deepEqual(knownEntities(alias).map(e=>e.id),[entity.id],alias);
 }
});
test('Chinese full-name precedence preserves distinct explicit mentions and original offsets',()=>{
 const text='苯甲醇与甲醇分别记录，乙酰丙酸和丙酸分别记录。';
 assert.deepEqual(knownEntities(text).map(e=>e.id).sort(),['benzyl-alcohol','methanol','levulinic-acid','propanoic-acid'].sort());
 for(const id of ['methanol','propanoic-acid']){
  const entity=CHEMICAL_ENTITIES.find(e=>e.id===id),mentions=entityMentions(text,entity);
  assert.equal(mentions.length,1);assert.equal(text.slice(mentions[0].start,mentions[0].end),id==='methanol'?'甲醇':'丙酸');
  assert.equal(mentions[0].start,text.lastIndexOf(mentions[0].mention));
 }
 assert.equal(localEntityPlan('苯甲醇'),null,'One named molecule must not become a fabricated two-entity experiment query');
 assert.deepEqual(localEntityPlan('苯甲醇与甲醇').entities.map(e=>e.id).sort(),['benzyl-alcohol','methanol']);
});
test('explicit Chinese ester, salt and substitution names do not become parent reactants',()=>{
 for(const text of ['乙酸乙酯','乙酸乙烯酯','乙酸钠','乳酸乙酯','甲醇钠','乙醇钾','乙醇胺','氯乙醇','氟乙酸','甲氧基苯甲酸','聚乳酸'])assert.deepEqual(knownEntities(text),[],text);
 assert.deepEqual(knownEntities('苯甲酸乙酯').map(e=>e.id),['ethyl-benzoate'],'A known complete ester retains its product identity');
 const text='乙酸乙酯与乙醇混合，乙酸另行记录；甲醇钠和甲醇分别列出。';
 assert.deepEqual(knownEntities(text).map(e=>e.id).sort(),['ethanol','acetic-acid','methanol'].sort());
 for(const id of ['acetic-acid','methanol']){const mentions=entityMentions(text,CHEMICAL_ENTITIES.find(e=>e.id===id));assert.equal(mentions.length,1);assert.equal(mentions[0].start,text.lastIndexOf(mentions[0].mention));}
 assert.deepEqual(knownEntities('甲醇作溶剂，乙酸用于对照。').map(e=>e.id).sort(),['acetic-acid','methanol']);
});
test('isotope-labelled analogues do not inherit the ordinary molecular identity',()=>{
 for(const text of ['deuterated methanol','perdeuterated ethanol','tritiated acetic acid','13C-labelled methanol','13C labeled methanol','isotopically labelled ethanol','isotope-labeled benzoic acid','氘代甲醇','全氘代乙醇','13C标记的甲醇','甲醇 - d4'])assert.deepEqual(knownEntities(text),[],text);
 for(const text of ['methanol','unlabelled methanol','non-deuterated methanol'])assert.deepEqual(knownEntities(text).map(e=>e.id),['methanol'],text);
 const text='NMR spectra were recorded using deuterated methanol as the solvent. Methanol was separately added to the reaction.';
 const mentions=entityMentions(text,CHEMICAL_ENTITIES.find(e=>e.id==='methanol'));
 assert.equal(mentions.length,1);assert.equal(mentions[0].start,text.indexOf('Methanol'));
 assert.equal(localEntityPlan('benzoic acid with deuterated methanol'),null);
});
