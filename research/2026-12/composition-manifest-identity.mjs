import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// HOST_REFERENCE only: canonical descriptor identity, not authenticated provenance.
const digest = x => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x) && !/^0+$/.test(x);
const oid = x => typeof x === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(x) && !/^0+$/.test(x);
const label = x => typeof x === 'string' && /^[a-z][a-z0-9_.-]{0,63}$/.test(x);
const u64 = x => typeof x === 'string' && /^(0|[1-9][0-9]{0,19})$/.test(x) && BigInt(x) <= 18446744073709551615n;
const fields = ['id','repository','commit','tree','artifact','dependencies','abi','state','protocol','control','capability','profile','featureVersion'];
function canonicalize(components) {
  if (!Array.isArray(components) || components.length < 1 || components.length > 256) throw Error('component bound');
  const seen = new Set();
  const rows = components.map(c => {
    if (!c || Object.keys(c).length !== fields.length || !fields.every(k => Object.hasOwn(c,k))) throw Error('descriptor shape');
    if (!label(c.id) || seen.has(c.id) || !u64(c.repository) || c.repository === '0' || !oid(c.commit) || !oid(c.tree) || c.commit.length !== c.tree.length || !label(c.profile) || !u64(c.featureVersion)) throw Error('descriptor identity');
    for (const k of ['artifact','dependencies','abi','state','protocol','control','capability']) if (!digest(c[k])) throw Error('descriptor digest');
    seen.add(c.id);
    return fields.map(k => c[k]);
  });
  rows.sort((a,b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  return JSON.stringify(['atto-composition-v1',rows]);
}
function identity(components) {
  return createHash('sha256').update(canonicalize(components),'utf8').digest('hex');
}
const a = {id:'api',repository:'42',commit:'a'.repeat(40),tree:'b'.repeat(40),artifact:'1'.repeat(64),dependencies:'2'.repeat(64),abi:'3'.repeat(64),state:'4'.repeat(64),protocol:'5'.repeat(64),control:'6'.repeat(64),capability:'7'.repeat(64),profile:'llvm-linux',featureVersion:'18446744073709551615'};
const b = {...a,id:'db',repository:'43',commit:'c'.repeat(40),artifact:'8'.repeat(64),featureVersion:'2'};
const c = {...a,id:'root',artifact:'9'.repeat(64),featureVersion:'0'};
const baseline = identity([a,b,c]);
for (const xs of [[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]]) assert.equal(identity(xs),baseline);
assert.equal(identity([Object.fromEntries(Object.entries(a).reverse()),b,c]),baseline);
const changes = {id:'api2',repository:'44',commit:'d'.repeat(40),tree:'e'.repeat(40),artifact:'f'.repeat(64),dependencies:'f'.repeat(64),abi:'f'.repeat(64),state:'f'.repeat(64),protocol:'f'.repeat(64),control:'f'.repeat(64),capability:'f'.repeat(64),profile:'java-jvm',featureVersion:'18446744073709551614'};
for (const k of fields) assert.notEqual(identity([{...a,[k]:changes[k]},b,c]),baseline,k);
for (const bad of [[],[a,a],[{...a,repository:'042'}],[{...a,featureVersion:'18446744073709551616'}],[{...a,featureVersion:2}],[{...a,artifact:'0'.repeat(64)}],[{...a,commit:'A'.repeat(40)}],[{...a,unknown:'x'}],[{...a,tree:'b'.repeat(64)}],[{...a,id:'a\n'}]]) assert.throws(()=>identity(bad));
assert.notEqual(identity([a,b]),baseline);
console.log(JSON.stringify({permutations:6,fieldOrder:1,fieldChanges:13,invalid:10,removed:1,identity:baseline,canonical:canonicalize([a,b,c])}));
