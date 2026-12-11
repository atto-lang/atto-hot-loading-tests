// Bounded serialized process-crash model, not a filesystem/power-loss proof.
function verify(){
 const check=(ok,m)=>{if(!ok)throw Error(m)}, key=JSON.stringify;
 const initial={active:{epoch:1,artifact:0,ids:[]},temp:null,phase:"idle"};
 const ops=["begin","write","rename","ack","crash","recover"];
 const mutations=["torn-publication","recover-temp","reuse-epoch","duplicate-id"];
 const killed=Object.fromEntries(mutations.map(m=>[m,0]));
 let states=0,edges=0,accepted=0,crashes=0,rollbacks=0,duplicateDenials=0;
 function step(s,op,id,mut=""){
  let n=JSON.parse(key(s));
  if(op==="begin"){
   if(s.phase!=="idle"||s.active.ids.length>=2||
      (s.active.ids.includes(id)&&mut!=="duplicate-id")||id<(s.active.ids.at(-1)??0))return null;
   n.temp={epoch:s.active.epoch+1,artifact:1-s.active.artifact,ids:[...s.active.ids,id]};
   n.phase="building";
  }else if(op==="write"){
   if(s.phase!=="building")return null;n.phase="written";
  }else if(op==="rename"){
   if(s.phase!=="written")return null;
   n.active={...s.temp,ids:[...s.temp.ids]};
   if(mut==="torn-publication")n.active.ids=s.active.ids.slice();
   if(mut==="reuse-epoch"&&n.active.artifact===0)n.active.epoch=1;
   n.temp=null;n.phase="published";
  }else if(op==="ack"){
   if(s.phase!=="published")return null;n.phase="idle";
  }else if(op==="crash"){
   if(s.phase==="idle"||s.phase==="offline")return null;n.phase="offline";
  }else if(op==="recover"){
   if(s.phase!=="offline")return null;
   if(mut==="recover-temp"&&s.temp)n.active=s.temp;
   n.temp=null;n.phase="idle";
  }else throw Error(op);
  return n;
 }
 function recordValid(a){
  const ids=a.ids;
  return a.epoch===1+ids.length&&a.artifact===ids.length%2&&ids.length<=2&&new Set(ids).size===ids.length&&ids.every((id,i)=>id>=1&&id<=3&&(i===0||id>ids[i-1]));
 }
 function valid(s,op,n){
  const a=n.active;
  if(!recordValid(a))return false;
  if(n.temp&&(!recordValid(n.temp)||n.temp.epoch!==a.epoch+1||key(n.temp.ids.slice(0,-1))!==key(a.ids)))return false;
  if(op!=="rename"&&key(s.active)!==key(a))return false;
  if(op==="rename"&&(s.phase!=="written"||key(s.temp)!==key(a)))return false;
  if(op==="recover"&&(n.temp!==null||n.phase!=="idle"))return false;
  return true;
 }
 const todo=[initial],seen=new Set([key(initial)]);
 for(let j=0;j<todo.length;j++){
  const s=todo[j];states++;
  for(const op of ops)for(const id of op==="begin"?[1,2,3]:[0]){
   edges++;
   const n=step(s,op,id);
   if(n){accepted++;check(valid(s,op,n),"transition "+op);
    if(op==="crash")crashes++;
    if(op==="rename"&&n.active.artifact===0)rollbacks++;
    const k=key(n);if(!seen.has(k)){seen.add(k);todo.push(n);}
   }else if(op==="begin"&&s.phase==="idle"&&s.active.ids.includes(id))duplicateDenials++;
   for(const m of mutations){const bad=step(s,op,id,m);if(bad&&!valid(s,op,bad))killed[m]++;}
  }
 }
 for(const m of mutations)check(killed[m]>0,"surviving "+m);
 check(crashes&&rollbacks&&duplicateDenials,"missing witness");
 return {states,edges,accepted,crashes,rollbacks,duplicateDenials,mutationWitnesses:killed};
}
console.log(JSON.stringify(verify()));
