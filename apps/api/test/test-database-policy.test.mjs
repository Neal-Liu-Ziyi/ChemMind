import test from 'node:test';
import assert from 'node:assert/strict';
import {assertTestDatabaseTarget} from '../src/services/database-test-policy.mjs';
test('database suites reject default/admin pools and connections captured before test setup',()=>{
 const prefix='postgresql://fixture:fixture@127.0.0.1/',isolated=prefix+'auto_r_xlsx_1789263000000';
 for(const flag of ['RUN_CHAT_DATABASE_TESTS','RUN_DATABASE_TESTS','RUN_PGVECTOR_TESTS','RUN_REAL_PADDLE_OCR_TESTS']){
  assert.doesNotThrow(()=>assertTestDatabaseTarget(isolated,{[flag]:'1',DATABASE_URL:isolated}));
  for(const name of ['auto_r','postgres','user_project','auto_r_xlsx'])assert.throws(()=>assertTestDatabaseTarget(prefix+name,{[flag]:'1',DATABASE_URL:prefix+name}),/isolated/);
  assert.throws(()=>assertTestDatabaseTarget(prefix+'auto_r',{[flag]:'1',DATABASE_URL:isolated}),/stale/);
 }
 assert.doesNotThrow(()=>assertTestDatabaseTarget(prefix+'auto_r',{}),'Ordinary application use is unaffected');
 const random=prefix+'auto_r_test_0a1234fedc567890';assert.doesNotThrow(()=>assertTestDatabaseTarget(random,{RUN_DATABASE_TESTS:'1',DATABASE_URL:random}));
});
