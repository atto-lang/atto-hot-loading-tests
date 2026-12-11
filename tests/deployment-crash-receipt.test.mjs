// HOST_WITNESS: single-writer local process exit, not power-loss or Atto guest proof.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const child = "import { readFileSync, openSync, writeFileSync, fsyncSync, closeSync, renameSync, rmSync } from 'node:fs';\nimport { join } from 'node:path';\nconst [dir, json, cut] = process.argv.slice(1);\nconst req = JSON.parse(json), file = join(dir, 'active.json'), temp = join(dir, 'active.next');\nconst current = JSON.parse(readFileSync(file, 'utf8'));\nconst quit = point => { if (cut === point) process.exit(42); };\nconst reply = outcome => console.log(JSON.stringify(outcome));\nconst old = current.receipts.find(x => x.id === req.id);\nif (old) {\n  reply(old.expected === req.expected && old.artifact === req.artifact\n    ? { status: 'existing', epoch: old.epoch } : { status: 'conflict' });\n} else if (req.id <= current.highwater || current.receipts.length >= 2) {\n  reply({ status: 'expired_or_capacity' });\n} else if (req.expected !== current.epoch || req.artifact === current.artifact ||\n           !['v1','v2'].includes(req.artifact)) {\n  reply({ status: 'stale_or_invalid' });\n} else {\n  // Single trusted writer only. An unreferenced temporary is never committed.\n  rmSync(temp, { force: true });\n  const epoch = current.epoch + 1;\n  const next = { ...current, epoch, artifact: req.artifact, highwater: req.id,\n    receipts: [...current.receipts, { ...req, epoch }] };\n  quit('before_write');\n  const fd = openSync(temp, 'wx', 0o600);\n  try { writeFileSync(fd, JSON.stringify(next)); fsyncSync(fd); } finally { closeSync(fd); }\n  quit('after_temp_sync');\n  renameSync(temp, file);\n  quit('after_rename');\n  const d = openSync(dir, 'r');\n  try { fsyncSync(d); } finally { closeSync(d); }\n  quit('after_dir_sync');\n  reply({ status: 'committed', epoch });\n}\n";
const initial = {epoch:1,artifact:'v1',state:{value:17},highwater:0,receipts:[]};
const request = {id:1,expected:1,artifact:'v2'};
const rollback = {id:2,expected:2,artifact:'v1'};
function read(dir) { return JSON.parse(readFileSync(join(dir,'active.json'),'utf8')); }
function invoke(dir, req, cut='none') {
  const p = spawnSync(process.execPath, ['--input-type=module','-e',child,dir,JSON.stringify(req),cut],
    { encoding:'utf8', timeout:5000, maxBuffer:65536, env:{PATH:process.env.PATH||''} });
  assert.ifError(p.error);
  assert.equal(p.signal,null);
  assert.equal(p.stderr,'');
  if(cut!=='none') { assert.equal(p.status,42); assert.equal(p.stdout,''); return null; }
  assert.equal(p.status,0); return JSON.parse(p.stdout);
}
for(const cut of ['before_write','after_temp_sync','after_rename','after_dir_sync']) {
  test('reconcile lost acknowledgement at '+cut,()=>{
    const dir=mkdtempSync(join(tmpdir(),'atto-upgrade-receipt-'));
    try {
      writeFileSync(join(dir,'active.json'),JSON.stringify(initial),{mode:0o600});
      assert.equal(invoke(dir,request,cut),null);
      const observed=read(dir);
      const committed=['after_rename','after_dir_sync'].includes(cut);
      assert.equal(observed.epoch,committed?2:1);
      assert.equal(observed.artifact,committed?'v2':'v1');
      assert.equal(observed.receipts.length,committed?1:0);
      assert.deepEqual(observed.state,initial.state);
      assert.deepEqual(invoke(dir,request),{status:committed?'existing':'committed',epoch:2});
      assert.equal(read(dir).receipts.length,1);
      assert.deepEqual(invoke(dir,{...request,artifact:'v1'}),{status:'conflict'});
      assert.deepEqual(invoke(dir,{id:2,expected:1,artifact:'v1'}),{status:'stale_or_invalid'});
      assert.deepEqual(invoke(dir,rollback),{status:'committed',epoch:3});
      assert.deepEqual(invoke(dir,request),{status:'existing',epoch:2});
      assert.deepEqual(invoke(dir,rollback),{status:'existing',epoch:3});
      assert.deepEqual(invoke(dir,{id:3,expected:3,artifact:'v2'}),{status:'expired_or_capacity'});
      assert.deepEqual(read(dir),{epoch:3,artifact:'v1',state:{value:17},highwater:2,receipts:[
        {...request,epoch:2},{...rollback,epoch:3}]});
    } finally { rmSync(dir,{recursive:true,force:true}); }
  });
}
