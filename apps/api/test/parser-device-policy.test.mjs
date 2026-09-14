import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
const python=process.env.AUTO_R_PYTHON_EXECUTABLE||path.join(os.homedir(),'miniforge3/envs/autoresearch/bin/python');
test('parser accelerator policy probes CUDA/MPS and falls back without hiding non-GPU errors',{skip:!existsSync(python)},()=>{
 const result=spawnSync(python,['-m','unittest','discover','-s','services/document-parser','-p','test_device_policy.py'],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);
});
test('native PDF clipping preserves visible rotated copies and rejects unverified removal',{skip:!existsSync(python)},()=>{
 const result=spawnSync(python,['-m','unittest','discover','-s','services/document-parser','-p','test_native*.py'],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);
});
