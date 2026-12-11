// Finite specification, not a production refinement proof.
function verifyCohort(){
  // Two members, at most two routing changes, one synchronous turn per member.
  // A descriptor defines the route for NEW turns; existing turns retain image pins.
  const start={epoch:0,mask:0,live:3,p0:-1,p1:-1,prepared:-1,ready:0,baseLive:0,baseEpoch:-1};
  const actions=["prepare0","prepare1","prepare2","prepare3","reserve0","reserve1","commit","abort","stop0","stop1","enter0","enter1","finish0","finish1"];
  const bit=(i)=>1<<i;
  const pin=(s,i)=>s["p"+i];
  const key=JSON.stringify;
  function step(s,a,mutant){
    const n={...s};const i=Number(a.at(-1));
    if(a.startsWith("prepare")){
      if(s.prepared!==-1||s.epoch===2||s.live!==3||i===s.mask)return null;
      n.prepared=i;n.ready=0;n.baseLive=s.live;n.baseEpoch=s.epoch;
    }else if(a.startsWith("reserve")){
      if(s.prepared===-1||!(s.live&bit(i))||s.ready&bit(i))return null;
      n.ready|=bit(i);
      if(mutant==="earlyPublish")n.mask=(s.mask&~bit(i))|(s.prepared&bit(i));
    }else if(a==="commit"){
      if(s.prepared===-1||s.baseEpoch!==s.epoch||s.epoch===2||
         (s.ready!==s.baseLive&&mutant!=="partialCommit")||
         (s.live!==s.baseLive&&mutant!=="stoppedCommit"))return null;
      n.epoch++;n.mask=s.prepared;n.prepared=-1;n.ready=0;n.baseEpoch=-1;n.baseLive=0;
    }else if(a==="abort"){
      if(s.prepared===-1)return null;
      n.prepared=-1;n.ready=0;n.baseEpoch=-1;n.baseLive=0;
      if(mutant==="abortChangesRoute")n.mask=s.prepared;
    }else if(a.startsWith("stop")){
      if(!(s.live&bit(i)))return null;
      n.live&=~bit(i); // a STOP does not claim physical turn retirement
      if(mutant==="stopDropsPin")n["p"+i]=-1;
    }else if(a.startsWith("enter")){
      if(!(s.live&bit(i))||pin(s,i)!==-1)return null;
      n["p"+i]=(s.mask&bit(i))?1:0;
      if(mutant==="uncommittedEnter"&&s.prepared!==-1)n["p"+i]=(s.prepared&bit(i))?1:0;
    }else if(a.startsWith("finish")){
      if(pin(s,i)===-1)return null;
      n["p"+i]=-1;
    }else throw Error(a);
    return n;
  }
  function violation(s,a,n){
    if(a==="commit"){
      if(s.prepared===-1||s.ready!==s.baseLive||s.live!==s.baseLive||s.baseEpoch!==s.epoch)return "invalid cohort commit";
      if(n.mask!==s.prepared||n.epoch!==s.epoch+1)return "descriptor disagreement";
    }else if(n.mask!==s.mask||n.epoch!==s.epoch)return "uncommitted route visible";
    for(let i=0;i<2;i++){
      if(a==="enter"+i){
        if(pin(s,i)!==-1||!(s.live&bit(i))||pin(n,i)!==((s.mask&bit(i))?1:0))return "wrong image for new turn";
      }else if(a!=="finish"+i&&pin(s,i)!==pin(n,i))return "live pin lost";
    }
    return null;
  }
  function explore(mutant){
    const q=[start],seen=new Set([key(start)]);let edges=0,accepted=0,commits=0,aborts=0,livePinCommits=0,stoppedDenied=0;
    for(let k=0;k<q.length;k++)for(const a of actions){
      const s=q[k],n=step(s,a,mutant);edges++;
      if(!n){if(a==="commit"&&s.prepared!==-1&&s.ready===s.baseLive&&s.live!==s.baseLive)stoppedDenied++;continue}
      const bad=violation(s,a,n);if(bad)return {bad,action:a,states:seen.size,edges};
      accepted++;if(a==="commit"){commits++;if(s.p0!==-1||s.p1!==-1)livePinCommits++}if(a==="abort")aborts++;
      const k2=key(n);if(!seen.has(k2)){seen.add(k2);q.push(n)}
    }
    return {states:seen.size,edges,accepted,commits,aborts,livePinCommits,stoppedDenied};
  }
  const good=explore(null);
  if(good.bad||!good.commits||!good.aborts||!good.livePinCommits||!good.stoppedDenied)throw Error(JSON.stringify(good));
  const mutants={};for(const m of ["earlyPublish","partialCommit","stoppedCommit","abortChangesRoute","stopDropsPin","uncommittedEnter"]){const x=explore(m);if(!x.bad)throw Error("mutant survived "+m);mutants[m]=x.bad}
  return {scope:"SERIALIZED_COHORT_DESCRIPTOR_REFERENCE",good,mutants};
}
console.log(JSON.stringify(verifyCohort()));
