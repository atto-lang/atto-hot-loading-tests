// Research draft: Model directional protocol compatibility for live actor upgrades
// Session-type inspired compatibility check for finite deterministic serial transition graphs; complements generation_inbox.py. No rollback or hot-load runtime claim.
// Host-only finite oracle; NOT guest/compiler/runtime evidence or a general proof.
// Run: node reference/research-protocol-upgrade-simulation-v1.mjs
// Wave 2: stronger finite model and regression assertions; not guest evidence.
(function suite(){
 const check=(x,m)=>{if(!x)throw Error(m)};
 // Explicit terminal observation; payload identifiers must be exactly equal in this slice.
 function compatible(oldG,newG,oldStart,newStart){const queue=[[oldStart,newStart]],seen=new Set();while(queue.length){
 const [a,b]=queue.pop(),k=JSON.stringify([a,b]);if(seen.has(k))continue;seen.add(k);
 if(!Object.hasOwn(oldG,a)||!Object.hasOwn(newG,b))return false;
 const x=oldG[a],y=newG[b];if(x.terminal!==y.terminal)return false;
 if((x.terminal&&Object.keys(x.edges).length)||(y.terminal&&Object.keys(y.edges).length))return false;
 for(const [tag,edge] of Object.entries(x.edges)){if(!Object.hasOwn(y.edges,tag))return false;const other=y.edges[tag];if(edge.payload!==other.payload)return false;queue.push([edge.to,other.to]);}
 }return true;}
 const state=(terminal,edges={})=>({terminal,edges});const edge=(to,payload="unit")=>({to,payload});
 const old={idle:state(false,{begin:edge("open")}),open:state(false,{write:edge("open","i32"),commit:edge("done")}),done:state(true)};
 const good={idle:state(false,{begin:edge("active")}),active:state(false,{write:edge("active","i32"),commit:edge("done"),audit:edge("active")}),done:state(true)};
 check(compatible(old,good,"idle","idle"),"old behavior included");
 check(!compatible(good,old,"idle","idle"),"directional");
 check(!compatible(old,{...good,done:state(false)},"idle","idle"),"terminal observation preserved");
 check(!compatible(old,{...good,active:state(false,{write:edge("active","i64"),commit:edge("done")})},"idle","idle"),"payload mismatch");
 check(!compatible(old,{...good,active:state(false,{commit:edge("done")})},"idle","idle"),"missing edge");
 check(!compatible(old,good,"open","done"),"incorrect migration mapping");
})();
console.log("host model assertions passed");
