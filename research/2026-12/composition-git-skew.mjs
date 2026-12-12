// HOST_MODEL: no live Git access, trusted single-repository complete snapshot required.
function classifySkew(graph, running, target, threshold=5) {
  // A finite, trusted, single-repository commit snapshot, not a Git client.
  if (!Number.isSafeInteger(threshold)||threshold<0||!Array.isArray(graph)||graph.length>4096)
    throw Error("invalid graph bounds");
  const oid=x=>typeof x==="string"&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(x);
  if(!oid(running)||!oid(target)||running.length!==target.length)throw Error("invalid commit IDs");
  const parents=new Map();
  for(const node of graph){
    if(!node||!oid(node.id)||node.id.length!==target.length||parents.has(node.id)||!Array.isArray(node.parents)||node.parents.length>64||
       new Set(node.parents).size!==node.parents.length||node.parents.some(p=>!oid(p)||p.length!==target.length))
      throw Error("invalid commit record");
    parents.set(node.id,node.parents);
  }
  // Iterative DFS, cycle detection and incomplete ancestry detection.
  function closure(root){
    const seen=new Set(),active=new Set(),stack=[[root,0]];
    let complete=true;
    while(stack.length){
      const frame=stack.at(-1), [id,index]=frame;
      if(index===0){
        if(active.has(id))throw Error("cyclic commit graph");
        if(seen.has(id)){stack.pop();continue;}
        if(!parents.has(id)){complete=false;stack.pop();continue;}
        active.add(id);seen.add(id);
      }
      const ps=parents.get(id);
      if(index===ps.length){active.delete(id);stack.pop();continue;}
      frame[1]++;
      const p=ps[index];
      if(active.has(p))throw Error("cyclic commit graph");
      if(!seen.has(p))stack.push([p,0]);
    }
    return {seen,complete};
  }
  const r=closure(running),t=closure(target);
  if(!r.complete||!t.complete)return {status:"UNKNOWN",behind:null,warn:null};
  if(running===target)return {status:"EXACT",behind:0,warn:false};
  if(t.seen.has(running)){
    let behind=0;for(const x of t.seen)if(!r.seen.has(x))behind++;
    return {status:"ANCESTOR",behind,warn:behind>threshold};
  }
  return {status:r.seen.has(target)?"AHEAD":"DIVERGENT",behind:null,warn:null};
}
function verifySkew(){
 const check=(x,msg)=>{if(!x)throw Error(msg);};
 const id=n=>n.toString(16).padStart(40,"0");
 const eq=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
 const pairs=[];for(let j=0;j<5;j++)for(let i=0;i<j;i++)pairs.push([j,i]);
 let graphs=0,cases=0;
 for(let m=0;m<1<<pairs.length;m++){
   const g=Array.from({length:5},(_,i)=>({id:id(i+1),parents:[]}));
   const reach=Array.from({length:5},(_,i)=>Array.from({length:5},(_,j)=>i===j));
   pairs.forEach(([j,i],k)=>{if(m&(1<<k)){g[j].parents.push(id(i+1));reach[j][i]=true;}});
   for(let k=0;k<5;k++)for(let i=0;i<5;i++)for(let j=0;j<5;j++)reach[i][j] ||= reach[i][k]&&reach[k][j];
   for(let r=0;r<5;r++)for(let t=0;t<5;t++){
     let want=r===t?{status:"EXACT",behind:0,warn:false}:reach[t][r]?{status:"ANCESTOR",behind:reach[t].filter((v,k)=>v&&!reach[r][k]).length,warn:false}:{status:reach[r][t]?"AHEAD":"DIVERGENT",behind:null,warn:null};
     if(want.behind!==null)want.warn=want.behind>2;
     check(eq(classifySkew(g,id(r+1),id(t+1),2),want),"oracle mismatch");cases++;
   }graphs++;
 }
 const chain=Array.from({length:7},(_,i)=>({id:id(i+1),parents:i?[id(i)]:[]}));
 check(eq(classifySkew(chain,id(1),id(6)),{status:"ANCESTOR",behind:5,warn:false}),"five");
 check(eq(classifySkew(chain,id(1),id(7)),{status:"ANCESTOR",behind:6,warn:true}),"six");
 check(eq(classifySkew(chain.slice(1),id(2),id(7)),{status:"UNKNOWN",behind:null,warn:null}),"shallow");
 check(eq(classifySkew([],id(1),id(1)),{status:"UNKNOWN",behind:null,warn:null}),"unknown equal");
 for(const bad of [[{id:id(1),parents:[id(1)]}],[{id:id(1),parents:[]},{id:id(1),parents:[]}],[{id:id(1),parents:[id(2),id(2)]}]]){
   let rejected=false;try{classifySkew(bad,id(1),id(1));}catch{rejected=true;}check(rejected,"malformed accepted");
 }
 return {graphs,cases,thresholdAndUnknownControls:4,invalidControls:3};
}
console.log(JSON.stringify(verifySkew()));
export { classifySkew };
