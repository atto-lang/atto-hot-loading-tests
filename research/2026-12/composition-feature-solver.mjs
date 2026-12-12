// HOST_MODEL: finite advisory solver; no general SemVer, artifact loading or runtime authority.
function solveComposition(problem) {
  // Bounded, finite version domains. Advisory only; no deployment authority.
  if(!problem||!Array.isArray(problem.components)||problem.components.length<1||problem.components.length>8||!Array.isArray(problem.edges)||problem.edges.length>64)
    throw Error("invalid problem bounds");
  const domains=new Map(),names=[];
  const version=x=>Number.isSafeInteger(x)&&x>=0;
  for(const c of problem.components){
    if(!c||typeof c.id!=="string"||!/^[a-z][a-z0-9_]{0,31}$/.test(c.id)||domains.has(c.id)||!Array.isArray(c.versions)||c.versions.length<1||c.versions.length>4||!c.versions.every(version)||new Set(c.versions).size!==c.versions.length||!c.versions.includes(c.current))
      throw Error("invalid component");
    if(c.pinned!==undefined&&typeof c.pinned!=="boolean")throw Error("invalid pin");
    domains.set(c.id,{current:c.current,choices:c.pinned?[c.current]:[...c.versions].sort((a,b)=>b-a)});names.push(c.id);
  }
  names.sort();
  const edges=problem.edges;
  for(const e of edges) {
    if(!e||!domains.has(e.consumer)||!domains.has(e.provider)||!version(e.when)||!version(e.min)||!version(e.max)||e.min>e.max||!["requires","conflicts"].includes(e.kind))throw Error("invalid feature edge");
  }
  let best=null,bestChanges=Infinity,visits=0;
  const assignment=new Map();
  function feasible(){
    for(const e of edges){
      if(!assignment.has(e.consumer)||!assignment.has(e.provider)||assignment.get(e.consumer)!==e.when)continue;
      const v=assignment.get(e.provider),inside=v>=e.min&&v<=e.max;
      if((e.kind==="requires"&&!inside)||(e.kind==="conflicts"&&inside))return false;
    }
    return true;
  }
  function visit(i,changes){
    visits++;
    if(changes>bestChanges||!feasible())return;
    if(i===names.length){
      // Descending domains and sorted names give deterministic tie breaking.
      if(changes<bestChanges){bestChanges=changes;best=Object.fromEntries(assignment);}
      return;
    }
    const n=names[i],d=domains.get(n);
    for(const v of d.choices){assignment.set(n,v);visit(i+1,changes+Number(v!==d.current));}
    assignment.delete(n);
  }
  visit(0,0);
  return best===null?{status:"UNSAT",assignment:null,changes:null,visits}:{status:"SAT",assignment:best,changes:bestChanges,visits};
}
function verifySolver(){
  const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b), check=(x,m)=>{if(!x)throw Error(m)};
  const names=["a","b","c"],rules=[];
  for(let i=0;i<3;i++)for(let j=0;j<3;j++)if(i!==j)rules.push({consumer:names[i],provider:names[j],when:1,min:1,max:1,kind:"requires"});
  // independent exhaustive bitset oracle: requires means implication, conflict means exclusion.
  let cases=0,sat=0,unsat=0;
  for(let r=0;r<64;r++)for(let kind=0;kind<2;kind++)for(let pinned=0;pinned<8;pinned++)for(let current=0;current<8;current++){
    const cs=names.map((id,i)=>({id,versions:[0,1],current:(current>>i)&1,pinned:!!(pinned&(1<<i))}));
    const es=rules.filter((_,i)=>r&(1<<i)).map(e=>({...e,kind:kind?"conflicts":"requires"}));
    let best=null,cost=4;
    // Lexical descending binary tuple: a is most significant in tie order.
    for(let t=7;t>=0;t--){
      const v=[(t>>2)&1,(t>>1)&1,t&1];
      if(cs.some((c,i)=>c.pinned&&c.current!==v[i]))continue;
      if(es.some(e=>v[names.indexOf(e.consumer)]===1&&(kind?v[names.indexOf(e.provider)]===1:v[names.indexOf(e.provider)]===0)))continue;
      const c=cs.filter((x,i)=>x.current!==v[i]).length;
      if(c<cost){cost=c;best=Object.fromEntries(names.map((n,i)=>[n,v[i]]));}
    }
    const got=solveComposition({components:cs,edges:es});
    check(eq(got.assignment,best)&&got.status===(best?"SAT":"UNSAT")&&got.changes===(best?cost:null),"oracle mismatch");
    if(best)sat++;else unsat++;
    cases++;
  }
  const cs=[{id:"a",versions:[1,2],current:2,pinned:true},{id:"b",versions:[1,2,3],current:1}];
  const es=[{consumer:"a",provider:"b",when:2,min:2,max:3,kind:"requires"}];
  const a=solveComposition({components:cs,edges:es});
  check(eq(a.assignment,{a:2,b:3})&&a.changes===1,"range/tie");
  check(eq(a.assignment,solveComposition({components:[...cs].reverse(),edges:[...es].reverse()}).assignment),"order independence");
  const b=solveComposition({components:cs,edges:[...es,{consumer:"a",provider:"b",when:2,min:2,max:3,kind:"conflicts"}]});
  check(b.status==="UNSAT","contradictory");
  let bad=false;try{solveComposition({components:cs,edges:[{...es[0],provider:"missing"}]});}catch{bad=true;}check(bad,"unknown provider");
  return {cases,sat,unsat,extraControls:4};
}
console.log(JSON.stringify(verifySolver()));
