import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {parseProcurementFile,mapProcurementTables} from '../src/services/procurement-import.mjs';
import {documentParserSettings} from '../src/services/document-parser-settings.mjs';
const execute=promisify(execFile);
test('CSV Chinese headers retain original row and mark invalid rows for review',async()=>{
 const preview=await parseProcurementFile('库存.csv',Buffer.from('名称,CAS,形态,纯度,库存量,单位,类型,核对日期\n乙醇,64-17-5,液体,99%,10,g,库存,2026-10-22\n乙醇,64-17-5,,,10,g,库存,2026-10-22'));
 assert.equal(preview.rows.length,2);assert.equal(preview.rows[0].kind,'inventory');assert.equal(preview.rows[0].price,null);assert.equal(preview.rows[1].source.row,3);assert.ok(preview.rows[1].issue);
 const duplicate=mapProcurementTables([{sheet:'S',rows:[['CAS','价格','price'],['64-17-5',1,2]]}]);assert.match(duplicate.errors[0],/重复/);
});
test('shared Python reads real XLSX/PDF without executing formulas or dropping overflow rows',{timeout:30000},async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'auto-r-procurement-test-'));
 try{
  await execute(documentParserSettings().python,['-I','-B','-c',`import sys\nfrom openpyxl import Workbook\nfrom reportlab.pdfgen import canvas\np=sys.argv[1]\nw=Workbook();s=w.active\ns.append(['CAS','form','purity','amount','unit','kind','date','price','currency'])\ns.append([])\ns.append(['64-17-5','neat',0.99,10,'g','inventory','2026-10-22','=1+1','USD']);s['C3'].number_format='0%'\nw.save(p+'/stock.xlsx')\ns.cell(2002,1,'too far');w.save(p+'/overflow.xlsx')\nc=canvas.Canvas(p+'/quote.pdf',pagesize=(900,500));c.setFont('Courier',10)\nfor y,line in [(450,'CAS         form      purity    amount    unit    price    currency    date'),(430,'64-17-5     neat      99%       10        g       20       USD         2026-10-22')]:c.drawString(20,y,line)\nc.save()`,dir]);
  const x=await parseProcurementFile('stock.xlsx',await readFile(path.join(dir,'stock.xlsx')));assert.equal(x.rows[0].source.row,3);assert.equal(x.rows[0].purity,'99%');assert.ok(x.rows[0].issue);assert.match(String(x.rows[0].price),/核对/);
  await assert.rejects(parseProcurementFile('overflow.xlsx',await readFile(path.join(dir,'overflow.xlsx'))),/2000/);
  const pdf=await parseProcurementFile('quote.pdf',await readFile(path.join(dir,'quote.pdf')));assert.equal(pdf.rows.length,1);assert.equal(pdf.rows[0].cas,'64-17-5');assert.equal(pdf.rows[0].price,20);
 }finally{await rm(dir,{recursive:true,force:true});}
});
