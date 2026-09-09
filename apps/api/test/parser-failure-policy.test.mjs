import test from 'node:test';
import assert from 'node:assert/strict';
import {parserFailure} from '../src/services/parser-failure-policy.mjs';
test('timeout and cancellation explain null exit status without blaming dependencies',()=>{
  const timeout=parserFailure({timedOut:true,exitCode:null,signal:'SIGKILL'});
  assert.equal(timeout.code,'parser-timeout');assert.match(timeout.message,/15 分钟/);assert.doesNotMatch(timeout.message,/null|依赖/);
  assert.equal(parserFailure({aborted:true,signal:'SIGKILL'}).code,'parser-cancelled');
  assert.equal(parserFailure({outputExceeded:true,signal:'SIGKILL'}).code,'parser-output-limit');
  assert.equal(parserFailure({signal:'SIGKILL'}).code,'parser-terminated');
  assert.equal(parserFailure({exitCode:1,stderr:'RuntimeError: incorrect PDF'}).code,'parser-failed');
});
