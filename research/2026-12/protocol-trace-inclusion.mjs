// Research prototype; NOT normative or guest evidence.
// Multiparty Session Types for Safe Runtime Adaptation, https://arxiv.org/abs/2105.06973
// atto-hot-loading-tests#6, atto-source.java#871 and atto-source.llvm#428 own publication and lifecycle. This checks finite deterministic protocol trace inclusion only, not epoch retirement or multiparty progress.
// Run: node research/2026-12/protocol-trace-inclusion.mjs
function test(){
 const assert=(v,m)=>{if(!v)throw Error(m)};
 function includes(old,next){
  const todo=[["s","s"]],seen=new Set();while(todo.length){const [a,b]=todo.pop();const key=JSON.stringify([a,b]);if(seen.has(key))continue;seen.add(key);
  if(!old[a]||!next[b])return false; if(old[a].terminal&&!next[b].terminal)return false;
  for(const [msg,dest] of Object.entries(old[a].edges)){if(!Object.hasOwn(next[b].edges,msg))return false;todo.push([dest,next[b].edges[msg]])}}
  return true;
 }
 const old={s:{edges:{request:"w"},terminal:false},w:{edges:{reply:"s",close:"d"},terminal:false},d:{edges:{},terminal:true}};
 const good={...old,w:{...old.w,edges:{...old.w.edges,cancel:"d"}}};
 const missing={...old,w:{...old.w,edges:{close:"d"}}};
 const wrongTerminal={...old,d:{edges:{},terminal:false}};
 assert(includes(old,old),"reflexivity");assert(includes(old,good),"extension");assert(!includes(good,old),"direction");assert(!includes(old,missing),"remove old message");assert(!includes(old,wrongTerminal),"terminal compatibility");
 assert(!includes(old,{...old,w:{...old.w,edges:{reply:"missing",close:"d"}}}),"unknown state");
 return {cases:6,scope:"finite DFA inclusion with terminal acceptance; no actual hot loading"};
}
console.log(JSON.stringify(test()));
