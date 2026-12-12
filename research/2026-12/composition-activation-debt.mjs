// MODEL_ONLY: serialized abstract obligations; not OS completion or native refinement.
function checkEpochDrain(){
  // The record includes an immutable activation epoch even when two activations
  // have identical descriptor content. Closure and physical reclaim are distinct.
  const start={active:0,records:[{epoch:0,digest:0}],pins:[null,null]};
  const actions=[];
  for(let i=0;i<2;i++){for(const op of ["begin","io","cancel","complete","callback","finish"])actions.push([op,i]);}
  for(let i=0;i<3;i++)actions.push(["reclaim",i]);
  for(let i=0;i<2;i++)actions.push(["publish",i]);
  function debt(s,e){return s.pins.some(p=>p&&p.epoch===e);}
  function step(s,[op,i],mut){
    const n={active:s.active,records:s.records.slice(),pins:s.pins.map(p=>p&&({...p}))};
    const p=s.pins[i];
    if(op==="publish"){
      if(s.active>=2||(s.records.length>=2&&mut!=="skipPhysicalCapacity"))return null;
      n.active++;n.records.push({epoch:n.active,digest:i});
      if(mut==="repin")n.pins=n.pins.map(p=>p?{...p,epoch:n.active}:null);
    }else if(op==="reclaim"){
      const r=s.records.find(r=>r.epoch===i);
      if(!r||i===s.active||(debt(s,i)&&mut!=="reclaimPinned"))return null;
      n.records=n.records.filter(r=>r.epoch!==i);
    }else if(op==="begin"){
      if(p)return null;
      n.pins[i]={epoch:s.active,stage:"handler"};
      if(mut==="beginOld"&&s.records.length>1)n.pins[i].epoch=s.records[0].epoch;
    }else if(op==="io"){
      if(!p||p.stage!=="handler")return null;
      n.pins[i].stage="io";
    }else if(op==="cancel"){
      if(!p||p.stage!=="io")return null;
      if(mut==="cancelDropsDebt")n.pins[i]=null;
      else n.pins[i].stage="cancel";
    }else if(op==="complete"){
      if(!p||!["io","cancel"].includes(p.stage))return null;
      n.pins[i].stage="callback";
    }else if(op==="callback"){
      if(!p||p.stage!=="callback")return null;
      n.pins[i].stage="handler";
    }else if(op==="finish"){
      if(!p||p.stage!=="handler")return null;
      n.pins[i]=null;
    }else throw Error(op);
    return n;
  }
  const drain=(s,replace,mut)=>{
    const activeDigest=s.records.find(r=>r.epoch===s.active).digest;
    return s.records.filter(r=>debt(s,r.epoch)&&(mut==="digestDrain"?r.digest!==activeDigest:replace||r.epoch!==s.active)).map(r=>r.epoch);
  };
  function violation(s,a,n,mut){
    const [op,i]=a;
    if(n.records.length>2||!n.records.some(r=>r.epoch===n.active))return "physical epoch capacity or active root";
    if(n.pins.some(p=>p&&!n.records.some(r=>r.epoch===p.epoch)))return "live pin lost its physical image";
    if(op==="begin"&&n.pins[i]?.epoch!==s.active)return "new work entered inactive epoch";
    if(op==="cancel"&&(!n.pins[i]||n.pins[i].stage!=="cancel"))return "cancellation prematurely discharged debt";
    for(let j=0;j<2;j++)if(s.pins[j]&&n.pins[j]&&s.pins[j].epoch!==n.pins[j].epoch)return "retained pin repointed";
    for(const replace of [false,true]){
      // Independent oracle computes from occupied obligation slots rather than records.
      const expected=[...new Set(n.pins.filter(p=>p&&(replace||p.epoch!==n.active)).map(p=>p.epoch))].sort((a,b)=>a-b);
      if(JSON.stringify(drain(n,replace,mut))!==JSON.stringify(expected))return "drain omitted activation debt";
    }
    return null;
  }
  function explore(mut){
    const queue=[start],seen=new Set([JSON.stringify(start)]);
    let attempts=0,publications=0,reclaims=0,cancel=0,oldSame=0,blockedPhysical=0;
    for(const s of queue)for(const a of actions){
      attempts++;const n=step(s,a,mut);
      if(!n){if(a[0]==="publish"&&s.active<2&&s.records.length===2)blockedPhysical++;continue;}
      const bad=violation(s,a,n,mut);if(bad)return {bad,a,s,n};
      if(a[0]==="publish")publications++;
      if(a[0]==="reclaim")reclaims++;
      if(a[0]==="cancel")cancel++;
      if(n.records.some(r=>r.epoch!==n.active&&r.digest===n.records.find(x=>x.epoch===n.active).digest&&debt(n,r.epoch)))oldSame++;
      const k=JSON.stringify(n);if(!seen.has(k)){seen.add(k);queue.push(n);}
    }
    return {states:seen.size,attempts,publications,reclaims,cancel,oldSame,blockedPhysical};
  }
  const result=explore("");
  if(result.bad||!result.publications||!result.reclaims||!result.cancel||!result.oldSame||!result.blockedPhysical)throw Error(JSON.stringify(result));
  const mutants={};
  for(const m of ["skipPhysicalCapacity","repin","reclaimPinned","beginOld","cancelDropsDebt","digestDrain"]){
    const r=explore(m);if(!r.bad)throw Error("surviving mutation "+m);mutants[m]=r.bad;
  }
  return {scope:"BOUNDED_ACTIVATION_DEBT_MODEL_ONLY",result,mutants};
}
console.log(JSON.stringify(checkEpochDrain()));
