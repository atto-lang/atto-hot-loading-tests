// HOST_WITNESS only: real Node module loads, not compiled Atto artifacts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
const urls=[new URL('./canary-fixtures/v1.mjs',import.meta.url),new URL('./canary-fixtures/v2.mjs',import.meta.url)];
async function image(url){
 const digest=createHash('sha256').update(await readFile(url)).digest('hex');
 const code=await import(url.href);
 return Object.freeze({digest,code,manifest:code.manifest});
}
function witness(old){
 let epoch=0,weight=0;
 const images=new Map([[1,old]]), live=new Map(), pending=new Map();
 const reference=Object.freeze({id:"counter",incarnation:1});
 const select=key=>key<weight?2:1;
 const compatible=im=>im.manifest.protocol===old.manifest.protocol&&im.manifest.supervisor===old.manifest.supervisor&&im.manifest.schema===old.manifest.schema;
 return {
  reference, epoch:()=>epoch,
  stage(im){if(!compatible(im)||images.has(im.manifest.version))return false;images.set(im.manifest.version,im);return true;},
  traffic(expected,w){if(expected!==epoch||![0,100,10000].includes(w)||(w&&!images.has(2))||(!images.has(1)&&w<10000))return false;weight=w;epoch++;return true;},
  select,
  begin(key,delta){
   if(!Number.isInteger(key)||key<0||key>=10000||pending.has(key))return null;
   const version=select(key), im=images.get(version);if(!im)return null;
   const lease=Object.freeze({key,delta,version,epoch,im});pending.set(key,lease);return lease;
  },
  settle(lease){if(!lease||pending.get(lease.key)!==lease)return null;
   const value=lease.im.code.update(live.get(lease.key)??0,lease.delta);
   live.set(lease.key,value);pending.delete(lease.key);return value;},
  retire(version){if((version===1&&weight<10000)||(version===2&&weight>0)||[...pending.values()].some(p=>p.version===version))return false;return images.delete(version);},
  value:key=>live.get(key)??0
 };
}
test('same-process dynamic module canary, stale CAS, pinned drain and state-preserving traffic rollback',async()=>{
 const pid=process.pid, v1=await image(urls[0]),v2=await image(urls[1]);
 assert.notEqual(v1.digest,v2.digest);
 const w=witness(v1),ref=w.reference;
 assert.equal(w.settle(w.begin(17,3)),3);
 assert.equal(w.stage({...v2,manifest:{...v2.manifest,supervisor:"control-v2"}}),false);
 assert.equal(w.stage({...v2,manifest:{...v2.manifest,schema:2}}),false);
 assert.equal(w.stage(v2),true);
 assert.equal(w.traffic(0,100),true);
 const cohort=Array.from({length:10000},(_,i)=>w.select(i));
 assert.equal(cohort.filter(v=>v===2).length,100);
 assert.deepEqual(Array.from({length:10000},(_,i)=>w.select(i)),cohort);
 assert.equal(w.traffic(0,10000),false);
 const pin=w.begin(17,4);assert.equal(pin.version,2);
 assert.equal(w.begin(17,999),null);
 assert.equal(w.settle(w.begin(5000,7)),7);
 assert.equal(w.traffic(1,0),true);
 assert.equal(w.retire(2),false);
 assert.equal(w.settle(pin),11);
 assert.equal(w.settle(pin),null);
 assert.equal(w.retire(2),true);
 assert.equal(w.settle(w.begin(17,5)),16);
 assert.equal(w.value(5000),7);
 assert.equal(w.reference,ref);
 assert.equal(process.pid,pid);
 console.log('HOST_WITNESS_PASS buckets=10000 candidate=100 rollback_value=16 pid_unchanged=true');
});
