// MODEL_ONLY: no runtime, memory-order, crash or unbounded-liveness claim.
function verifyConcurrentComposition() {
  // Finite serialized-operation interleaving model: two writers with independent
  // optimistic plans, two retained request slots, one atomic publication authority.
  const initial={epoch:0,active:0,floor:0,plans:[null,null],pins:[null,null]};
  const actions=[];
  for(let i=0;i<2;i++){
    for(let m=0;m<4;m++)actions.push(["stage",i,m]);
    for(const a of ["commit","abort","begin","finish"])actions.push([a,i,0]);
  }
  actions.push(["floor",0,0]);
  const valid=(m,f)=>[0,2,3].includes(m)&&(!f||m>=2);
  const capacity=s=>new Set([s.epoch,...s.pins.filter(Boolean).map(p=>p.epoch)]).size;
  function step(s,[a,i,m],mutant){
    const n={...s,plans:[...s.plans],pins:[...s.pins]},p=s.plans[i];
    if(a==="stage"){
      if(p||s.epoch===3||m===s.active||!valid(m,s.floor))return null;
      n.plans[i]={base:s.epoch,mask:m};
    }else if(a==="abort"){
      if(!p)return null;n.plans[i]=null;
    }else if(a==="commit"){
      if(!p||s.epoch===3||(p.base!==s.epoch&&mutant!=="staleCAS")||
         (!valid(p.mask,s.floor)&&mutant!=="stalePolicy")||
         (new Set(s.pins.filter(Boolean).map(x=>x.epoch)).size+1>2&&mutant!=="skipCapacity"))return null;
      n.active=mutant==="tornPublication"?(s.active&2)|(p.mask&1):p.mask;
      n.epoch++;n.plans[i]=null;
      if(mutant==="repin")n.pins=n.pins.map(x=>x?{epoch:n.epoch,mask:n.active}:null);
    }else if(a==="begin"){
      if(s.pins[i])return null;n.pins[i]={epoch:s.epoch,mask:s.active};
    }else if(a==="finish"){
      if(!s.pins[i])return null;n.pins[i]=null;
    }else if(a==="floor"){
      if(s.floor||s.active<2||(s.pins.some(x=>x&&x.mask<2)&&mutant!=="floorIgnoresPins"))return null;
      n.floor=1;
    }else throw Error(a);
    return n;
  }
  function check(s,[a,i,m],n){
    if(!valid(n.active,n.floor)||n.pins.some(x=>x&&!valid(x.mask,n.floor)))return "incompatible published or retained composition";
    if(capacity(n)>2)return "logical epoch capacity exceeded";
    if(n.floor<s.floor||n.epoch<s.epoch||n.epoch>3)return "monotonicity";
    for(const p of n.pins)if(p&&(p.epoch>n.epoch||(p.epoch===n.epoch&&p.mask!==n.active)))return "pin identity mismatch";
    if(n.pins.every(Boolean)&&n.pins[0].epoch===n.pins[1].epoch&&n.pins[0].mask!==n.pins[1].mask)return "one epoch denotes two descriptors";
    if(a==="commit"){
      if(s.plans[i].base!==s.epoch)return "stale plan publication";
      if(!valid(s.plans[i].mask,s.floor)||n.active!==s.plans[i].mask||n.epoch!==s.epoch+1||n.plans[i]!==null)return "non-atomic or invalid publication";
      if(JSON.stringify(n.plans[1-i])!==JSON.stringify(s.plans[1-i]))return "other writer plan consumed";
    }else if(n.active!==s.active||n.epoch!==s.epoch)return "publication outside commit";
    for(let j=0;j<2;j++){
      if(j===i&&a==="begin"){if(n.pins[j]?.epoch!==s.epoch||n.pins[j]?.mask!==s.active)return "incorrect request pin";}
      else if(j===i&&a==="finish"){if(n.pins[j]!==null)return "finish failed";}
      else if(JSON.stringify(s.pins[j])!==JSON.stringify(n.pins[j]))return "retained pin changed";
    }
    return null;
  }
  function explore(mutant){
    const queue=[initial],seen=new Set([JSON.stringify(initial)]);
    let attempts=0,commits=0,staleDenials=0,capacityDenials=0,policyDenials=0,competingCommits=0;
    for(const s of queue)for(const a of actions){
      attempts++;const n=step(s,a,mutant);
      if(!n){
        if(a[0]==="commit"){const p=s.plans[a[1]];if(p){if(p.base!==s.epoch)staleDenials++;if(!valid(p.mask,s.floor))policyDenials++;if(new Set(s.pins.filter(Boolean).map(x=>x.epoch)).size+1>2)capacityDenials++;}}
        continue;
      }
      const bad=check(s,a,n);if(bad)return {bad,a,s,n};
      if(a[0]==="commit"){commits++;if(s.plans[1-a[1]]?.base===s.epoch)competingCommits++;}
      const k=JSON.stringify(n);if(!seen.has(k)){seen.add(k);queue.push(n);}
    }
    return {states:seen.size,attempts,commits,staleDenials,capacityDenials,policyDenials,competingCommits};
  }
  const result=explore("");
  if(result.bad||!result.commits||!result.staleDenials||!result.capacityDenials||!result.policyDenials||!result.competingCommits)throw Error(JSON.stringify(result));
  const mutants={};
  for(const m of ["staleCAS","stalePolicy","skipCapacity","tornPublication","repin","floorIgnoresPins"]){
    const r=explore(m);if(!r.bad)throw Error("surviving mutant "+m);mutants[m]=r.bad;
  }
  return {scope:"BOUNDED_INTERLEAVING_MODEL_ONLY",result,mutants};
}
console.log(JSON.stringify(verifyConcurrentComposition()));
