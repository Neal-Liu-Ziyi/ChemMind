import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {transformWithOxc} from 'vite';
const source=await readFile(new URL('../../web/src/v2/download-inbox-state.ts',import.meta.url),'utf8');
const compiled=(await transformWithOxc(source,'download-inbox-state.ts')).code;
const {inboxSignature,inboxEligible,observeInboxFile}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const file={name:'paper.pdf',size:1000,lastModified:100};
test('download inbox waits for stable size and modification time',()=>{
  const first=observeInboxFile(file,undefined,0);assert.equal(first.stable,false);
  assert.equal(observeInboxFile(file,first,2500).stable,false);assert.equal(observeInboxFile(file,first,4000).stable,true);
  const changed=observeInboxFile({...file,size:1200},first,4000);assert.equal(changed.stable,false);assert.equal(changed.seenAt,4000);
});
test('existing PDFs, completed imports and partial downloads are skipped',()=>{
  assert.equal(inboxEligible(file,new Set([inboxSignature(file)]),new Set()),false);
  assert.equal(inboxEligible(file,new Set(),new Set([inboxSignature(file)])),false);
  assert.equal(inboxEligible({...file,name:'paper.pdf.crdownload'},new Set(),new Set()),false);
  assert.equal(inboxEligible({...file,size:0},new Set(),new Set()),false);
  assert.equal(inboxEligible({...file,size:26*1024*1024},new Set(),new Set()),false);
  assert.equal(inboxEligible({...file,lastModified:200},new Set([inboxSignature(file)]),new Set()),true);
});
