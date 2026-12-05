// Research draft: Model directional protocol compatibility for live actor upgrades
// Session-type inspired compatibility check for finite deterministic serial transition graphs; complements generation_inbox.py. No rollback or hot-load runtime claim.
// Host-only finite oracle; NOT guest/compiler/runtime evidence or a general proof.
// Run: node reference/research-protocol-upgrade-simulation-v1.mjs
(function suite(){
 const check=(v,m)=>{if(!v)throw Error(m)};
 function compatible(oldG,newG,oldStart,newStart){const queue=[[oldStart,newStart]],seen=new Set();while(queue.length){const [a,b]=queue.pop(),k=JSON.stringify([a,b]);if(seen.has(k))continue;seen.add(k);if(!Object.hasOwn(oldG,a)||!Object.hasOwn(newG,b))return false;for(const [tag,dst] of Object.entries(oldG[a])){if(!Object.hasOwn(newG[b],tag))return false;queue.push([dst,newG[b][tag]]);}}return true;}
 const old={idle:{begin:"open"},open:{write:"open",commit:"done"},done:{}};
 const good={idle:{begin:"active"},active:{write:"active",commit:"done",audit:"active"},done:{}};
 const bad={...good,active:{commit:"done"}};
 check(compatible(old,good,"idle","idle"),"renamed state, extended receiver");
 check(!compatible(old,bad,"idle","idle"),"missing accepted tag");
 check(!compatible(good,old,"idle","idle"),"directional compatibility");
 check(!compatible(old,good,"open","done"),"migration state mismatch");
 check(!compatible(old,{...good,active:{write:"missing",commit:"done"}},"idle","idle"),"missing target");
})();
console.log("host model assertions passed");
