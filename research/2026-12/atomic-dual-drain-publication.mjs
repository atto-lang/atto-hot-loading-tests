// Model-only: immutable descriptor publication after execution and mailbox drain.
function verify(){
  // Serialized finite reference: publication is a single immutable descriptor replacement.
  // No weak-memory, physical runtime, persistent-storage or liveness claims.
  const initial={epoch:1,route:1,code:1,receipt:1,checkpoint:0,ack:0,pins:0,mail:0,queue:0,frozen:false,staged:false};
  const actions=["pin","release","dispatch","complete","enqueue","prepare1","prepare2","prepare3","snapshot","publish","abort","coordinatorFail","observe"];
  const key=JSON.stringify;
  function step(s,a,fault){
    const n={...s};
    switch(a){
    case "pin":if(s.frozen||s.pins===2)return null;n.pins++;break;
    case "release":if(!s.pins)return null;n.pins--;break;
    case "dispatch":if(s.frozen||!s.queue||s.mail===2)return null;n.queue--;n.mail++;break;
    case "complete":if(!s.mail||s.ack===4)return null;n.mail--;n.ack++;break;
    case "enqueue":if(s.queue===2||s.ack+s.mail+s.queue===4)return null;n.queue++;break;
    case "prepare1":case "prepare2":case "prepare3":
      if(s.frozen||s.epoch===3||(+a.at(-1)!==s.epoch&&fault!=="stale"))return null;
      n.frozen=true;break;
    case "snapshot":
      if(!s.frozen||s.staged||((s.pins||s.mail)&&fault!=="earlySnapshot"))return null;
      n.staged=true;break;
    case "publish":
      if(!s.frozen||!s.staged||s.epoch===3||((s.pins||s.mail)&&fault!=="earlyPublish"))return null;
      n.epoch++;n.route=n.epoch;n.code=n.epoch;n.receipt=n.epoch;n.checkpoint=s.ack;
      if(fault==="split")n.route=s.route;
      if(fault==="staleCheckpoint")n.checkpoint=Math.max(0,s.ack-1);
      if(fault==="missingReceipt")n.receipt=s.receipt;
      n.frozen=false;n.staged=false;break;
    case "abort":case "coordinatorFail":
      if(!s.frozen)return null;
      n.frozen=false;n.staged=false;
      if(fault==="lostQueue"&&a==="coordinatorFail")n.queue=0;
      break;
    case "observe":return n;
    default:throw Error(a);
    }
    return n;
  }
  function violation(s,a,n){
    if(n.route!==n.epoch||n.code!==n.epoch||n.receipt!==n.epoch)return "torn descriptor";
    if(n.checkpoint>n.ack||n.epoch<s.epoch||n.ack<s.ack||n.staged&&!n.frozen)return "state conservation";
    if(n.ack+n.mail+n.queue>4||n.queue<0||n.pins<0||n.mail<0)return "bounded counters";
    if(a.startsWith("prepare")&&+a.at(-1)!==s.epoch)return "stale CAS";
    if(a==="snapshot"&&(s.pins||s.mail))return "snapshot before drain";
    if(a==="publish"){
      if(!s.frozen||!s.staged||s.pins||s.mail)return "publish before drain";
      if(n.epoch!==s.epoch+1||n.checkpoint!==s.ack||n.queue!==s.queue)return "publication conservation";
    }else if(n.epoch!==s.epoch||n.checkpoint!==s.checkpoint)return "unauthorized publication";
    if((a==="abort"||a==="coordinatorFail")&&(n.queue!==s.queue||n.mail!==s.mail||n.pins!==s.pins))return "abort lost accepted work";
    return null;
  }
  function explore(fault){
    const todo=[initial],seen=new Set([key(initial)]);let edges=0,accepted=0,commits=0,recoveries=0,queuedCommit=0,blocked=0;
    for(let i=0;i<todo.length;i++)for(const a of actions){
      const s=todo[i],n=step(s,a,fault);edges++;
      if(!n){if(a==="publish"&&s.frozen&&(s.pins||s.mail))blocked++;continue;}
      const bad=violation(s,a,n);if(bad)return {bad,a,states:seen.size,edges};
      accepted++;if(a==="publish"){commits++;if(s.queue)queuedCommit++;}if(a==="coordinatorFail"&&s.staged)recoveries++;
      const k=key(n);if(!seen.has(k)){seen.add(k);todo.push(n);}
    }
    return {states:seen.size,edges,accepted,commits,recoveries,queuedCommit,blocked};
  }
  const positive=explore(null);
  if(positive.bad||!positive.commits||!positive.recoveries||!positive.queuedCommit||!positive.blocked)throw Error(JSON.stringify(positive));
  // earlyPublish alone needs a prepared snapshot with live work; correct freeze and
  // snapshot rules make that state unreachable. Combine with earlySnapshot to test
  // the publication guard separately by constructing a fault-injected prestate.
  const mutants={};for(const f of ["stale","earlySnapshot","split","staleCheckpoint","missingReceipt","lostQueue"]){const r=explore(f);if(!r.bad)throw Error("undetected "+f);mutants[f]=r.bad;}
  const faultState={...initial,frozen:true,staged:true,pins:1};
  if(step(faultState,"publish",null)!==null||violation(faultState,"publish",step(faultState,"publish","earlyPublish"))!=="publish before drain")throw Error("defense in depth");
  mutants.earlyPublish="publish before drain (injected invalid prestate)";
  return {scope:"HOST_MODEL_SERIALIZED_ATOMIC_DESCRIPTOR",positive,mutants};
}
console.log(JSON.stringify(verify()));
