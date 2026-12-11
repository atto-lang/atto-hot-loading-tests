// HOST_MODEL; finite protocol trace inclusion and deployment graph admission.
// Consolidates #11 and #12; no guest or production concurrency proof.
function run(){
 const require=(v,msg)=>{if(!v)throw Error(msg)};
 // Finite, deterministic graphs; all declared states and edges well formed.
 function valid(g,start){
  if(!g||!Object.hasOwn(g,start))return false;
  return Object.values(g).every(s=>s&&typeof s.terminal==="boolean"&&s.edges&&typeof s.edges==="object"&&(!s.terminal||Object.keys(s.edges).length===0)&&Object.values(s.edges).every(e=>e&&typeof e.payload==="string"&&Object.hasOwn(g,e.to)));
 }
 function compatible(oldG,newG,oldStart,newStart,fault="none"){
  if(!valid(oldG,oldStart)||!valid(newG,newStart))return false;
  const work=[[oldStart,newStart]],seen=new Set();
  while(work.length){const [a,b]=work.pop(),key=JSON.stringify([a,b]);if(seen.has(key))continue;seen.add(key);
   const x=oldG[a],y=newG[b];
   if(fault!=="terminal"&&x.terminal!==y.terminal)return false;
   for(const [tag,e] of Object.entries(x.edges)){
    if(!Object.hasOwn(y.edges,tag)){if(fault==="missing")continue;return false;}
    const next=y.edges[tag];if(fault!=="payload"&&e.payload!==next.payload)return false;
    work.push([e.to,next.to]);
   }
  }
  return true;
 }
 const state=(terminal,edges={})=>({terminal,edges}),edge=(to,payload="unit")=>({to,payload});
 const old={idle:state(false,{begin:edge("open")}),open:state(false,{write:edge("open","i32"),commit:edge("done")}),done:state(true)};
 const good={idle:state(false,{begin:edge("active")}),active:state(false,{write:edge("active","i32"),commit:edge("done"),audit:edge("active")}),done:state(true)};
 const terminal={...good,done:state(false)},payload={...good,active:state(false,{write:edge("active","i64"),commit:edge("done")})},missing={...good,active:state(false,{commit:edge("done")})};
 const cases=[
 [old,old,"idle","idle",true],[old,good,"idle","idle",true],[good,old,"idle","idle",false],
 [old,terminal,"idle","idle",false],[old,payload,"idle","idle",false],[old,missing,"idle","idle",false],
 [old,good,"open","done",false],[old,{...good,dead:state(false,{bad:edge("unknown")})},"idle","idle",false],
 [old,{...good,done:state(true,{bad:edge("done")})},"idle","idle",false],[old,good,"missing","idle",false]
 ];
 for(const [a,b,x,y,want] of cases)require(compatible(a,b,x,y)===want,"protocol fixture");
 for(const [fault,graph] of [["terminal",terminal],["payload",payload],["missing",missing]])require(compatible(old,graph,"idle","idle",fault),"mutation must be detected");
 // Two independently compatible deployments can be incompatible together.
 // Actor versions A1/B1 can coexist with either A2 or B2, but not both.
 const admissible=(a,b)=>!(a===2&&b===2);
 const clone=s=>({...s});
 const initial={epoch:0,a:1,b:1,owner:1,schema:1,commits:0};
 const actions=[];for(let epoch=0;epoch<=3;epoch++)for(const actor of ["a","b"])for(const version of [1,2])actions.push({kind:"route",epoch,actor,version});
 for(let token=1;token<=4;token++)actions.push({kind:"write",token});
 for(let epoch=0;epoch<=3;epoch++)for(const schema of [1,2])actions.push({kind:"handover",epoch,schema});
 const key=s=>JSON.stringify(s);
 function transition(s,a,fault){
  const n=clone(s);
  if(a.kind==="route"){
   if(s.epoch>=3||(a.epoch!==s.epoch&&fault!=="stale"))return s;
   n[a.actor]=a.version;if(!admissible(n.a,n.b)&&fault!=="edge")return s;
   if(a.actor==="a"&&a.version<s.schema&&fault!=="rollback")return s;
   n.epoch++;return n;
  }
  if(a.kind==="write"){
   if(s.commits>=2||(a.token!==s.owner&&fault!=="fence"))return s;
   n.commits++;return n;
  }
  if(s.epoch>=3||a.epoch!==s.epoch||a.schema<s.schema||a.schema>s.a)return s;
  n.owner++;n.epoch++;n.schema=a.schema;return n;
 }
 function invariant(s,n,a){
  if(!admissible(n.a,n.b)||n.schema>n.a||n.epoch<s.epoch||n.owner<s.owner)return false;
  if(key(s)===key(n))return true;
  if(a.kind==="write")return a.token===s.owner&&n.commits===s.commits+1&&n.epoch===s.epoch&&n.owner===s.owner;
  if(a.epoch!==s.epoch||n.epoch!==s.epoch+1||n.commits!==s.commits)return false;
  if(a.kind==="handover")return n.owner===s.owner+1&&n.schema>=s.schema;
  return n.owner===s.owner&&n.schema===s.schema;
 }
 function explore(fault){
  const seen=new Set([key(initial)]),todo=[initial];let edges=0,accepted=0;
  while(todo.length){const s=todo.pop();for(const a of actions){const n=transition(s,a,fault);edges++;if(!invariant(s,n,a))return {ok:false};const k=key(n);if(k!==key(s))accepted++;if(!seen.has(k)){seen.add(k);todo.push(n);}}}
  return {ok:true,states:seen.size,edges,accepted};
 }
 const result=explore("none");require(result.ok&&result.accepted>0,"bounded graph invariants");
 for(const fault of ["stale","edge","fence","rollback"])require(!explore(fault).ok,"graph mutant "+fault);
 return {protocolCases:cases.length,protocolMutants:3,graphStates:result.states,graphEdges:result.edges,graphAccepted:result.accepted,graphMutants:4,scope:"HOST_MODEL; finite sequential interleavings only"};
}
console.log(JSON.stringify(run()));
