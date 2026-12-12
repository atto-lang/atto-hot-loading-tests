// Finite reference only: no runtime, signature, durability, unbounded liveness or compiler proof.
function verifyComposition(){
  // Two components, v0/v1; C1 needs P1, P1 supports C0.
  // A retained request pins its entire immutable composition. One slot, max 3 publications.
  const valid=(mask,floor)=> (!(mask&1)||!!(mask&2)) && (!floor||!!(mask&2));
  const initial={epoch:0,mask:0,floor:0,plan:-1,base:-1,pin:-1,pinEpoch:-1};
  const actions=["plan0","plan1","plan2","plan3","commit","abort","begin","finish","raiseFloor"];
  const key=JSON.stringify;
  function transition(s,a,mutant){
    const n={...s};
    if(a.startsWith("plan")){
      const mask=Number(a.at(-1));
      if(s.plan!==-1||s.epoch===3||s.mask===mask||!valid(mask,s.floor))return null;
      n.plan=mask;n.base=s.epoch;
    }else if(a==="commit"){
      if(s.plan===-1||s.epoch===3||s.base!==s.epoch||
         (!valid(s.plan,s.floor)&&mutant!=="skipRevalidate"))return null;
      n.mask=mutant==="partialPublish"?(s.mask&2)|(s.plan&1):s.plan;
      n.epoch++;n.plan=-1;n.base=-1;
      if(mutant==="repin"&&s.pin!==-1){n.pin=n.mask;n.pinEpoch=n.epoch;}
    }else if(a==="abort"){
      if(s.plan===-1)return null;n.plan=-1;n.base=-1;
    }else if(a==="begin"){
      if(s.pin!==-1)return null;
      n.pin=mutant==="stageVisible"&&s.plan!==-1?s.plan:s.mask;n.pinEpoch=s.epoch;
    }else if(a==="finish"){
      if(s.pin===-1)return null;n.pin=-1;n.pinEpoch=-1;
    }else if(a==="raiseFloor"){
      // Policy activation refuses to invalidate active or retained work.
      if(s.floor||!(s.mask&2)||(s.pin!==-1&&!(s.pin&2)&&mutant!=="ignoreRetained"))return null;
      n.floor=1;
    }else throw Error(a);
    return n;
  }
  function violation(s,a,n){
    const compatible=(m,f)=>[0,2,3].includes(m)&&(!f||[2,3].includes(m));
    if(!compatible(n.mask,n.floor)||n.pin!==-1&&!compatible(n.pin,n.floor))return "incompatible active or retained composition";
    if(a==="commit"){
      if(n.mask!==s.plan||n.epoch!==s.epoch+1||!compatible(s.plan,s.floor))return "publication was not exact validated plan";
    }else if(n.mask!==s.mask||n.epoch!==s.epoch)return "publication outside commit";
    if(a==="begin"&&(n.pin!==s.mask||n.pinEpoch!==s.epoch))return "request observed staged route";
    if(a!=="begin"&&a!=="finish"&&(n.pin!==s.pin||n.pinEpoch!==s.pinEpoch))return "request pin changed";
    if(n.floor<s.floor)return "rollback floor decreased";
    return null;
  }
  function explore(mutant){
    const queue=[initial],seen=new Set([key(initial)]);
    let edges=0,commits=0,mixed=0,retained=0,stalePolicy=0,floors=0;
    for(const s of queue)for(const a of actions){
      edges++;
      const n=transition(s,a,mutant);
      if(!n){if(a==="commit"&&s.plan!==-1&&!valid(s.plan,s.floor))stalePolicy++;continue;}
      const bad=violation(s,a,n);if(bad)return {bad,a,s,n};
      if(a==="commit"){commits++;if(n.mask===2)mixed++;if(s.pin!==-1)retained++;}
      if(a==="raiseFloor")floors++;
      const k=key(n);if(!seen.has(k)){seen.add(k);queue.push(n);}
    }
    return {states:seen.size,edges,commits,mixed,retained,stalePolicy,floors};
  }
  const result=explore("");
  if(result.bad||!result.commits||!result.mixed||!result.retained||!result.stalePolicy||!result.floors)throw Error(JSON.stringify(result));
  const mutants={};
  for(const m of ["skipRevalidate","partialPublish","repin","stageVisible","ignoreRetained"]){
    const r=explore(m);if(!r.bad)throw Error("survived "+m);mutants[m]=r.bad;
  }
  return {scope:"BOUNDED_SERIALIZED_COMPOSITION_MODEL_ONLY",result,mutants};
}
console.log(JSON.stringify(verifyComposition()));
