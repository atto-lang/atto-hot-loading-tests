import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { classifySkew } from './composition-git-skew.mjs';

// Trusted disposable repository only; no network, existing repository or credentials.
const dir = mkdtempSync(join(tmpdir(),'atto-composition-git-'));
const env = {...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_NO_REPLACE_OBJECTS:'1'};
for (const k of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES','GIT_COMMON_DIR','GIT_NAMESPACE','GIT_CONFIG_COUNT','GIT_CONFIG_PARAMETERS']) delete env[k];
const git = (cwd,...args) => execFileSync('git',args,{cwd,env,encoding:'utf8',timeout:10000,stdio:['ignore','pipe','pipe']}).trim();
function snapshot(cwd) {
  // rev-list can hide real parent links at shallow boundaries: refuse before counting.
  if (git(cwd,'rev-parse','--is-shallow-repository') !== 'false') return [];
  const lines = git(cwd,'rev-list','--all','--parents','--max-count=4097').split('\n');
  if (lines.length>4096) throw Error('graph bound');
  return lines.map(line=>{const [id,...parents]=line.split(' ');return {id,parents};});
}
try {
  const repo=join(dir,'repo'), shallow=join(dir,'shallow');
  git(dir,'init','--initial-branch=main',repo);
  git(repo,'config','user.name','Atto fixture');git(repo,'config','user.email','fixture@example.invalid');
  const commit = name => {git(repo,'-c','commit.gpgsign=false','commit','--allow-empty','-m',name);return git(repo,'rev-parse','HEAD');};
  const root=commit('root'), linear=[root];
  for(let i=1;i<=6;i++)linear.push(commit('linear '+i));
  git(repo,'switch','-c','side',linear[2]);const side1=commit('side 1'),side2=commit('side 2');
  git(repo,'switch','main');git(repo,'-c','commit.gpgsign=false','merge','--no-ff','--no-edit','side');
  const merge=git(repo,'rev-parse','HEAD');
  const graph=snapshot(repo), ids=[...linear,side1,side2,merge];
  function ancestor(a,b) {
    const r=spawnSync('git',['merge-base','--is-ancestor',a,b],{cwd:repo,env,timeout:10000});
    assert.ok(r.status===0||r.status===1);return r.status===0;
  }
  let pairs=0;
  for(const r of ids)for(const t of ids){
    const status=r===t?'EXACT':ancestor(r,t)?'ANCESTOR':ancestor(t,r)?'AHEAD':'DIVERGENT';
    const behind=status==='EXACT'?0:status==='ANCESTOR'?Number(git(repo,'rev-list','--count',r+'..'+t)):null;
    assert.deepEqual(classifySkew(graph,r,t),{status,behind,warn:behind===null?null:behind>5});pairs++;
  }
  assert.equal(classifySkew(graph,root,linear[5]).warn,false);
  assert.equal(classifySkew(graph,root,linear[6]).warn,true);
  assert.equal(classifySkew(graph,linear[2],merge).behind,7);
  git(dir,'clone','--depth=1','--no-local',pathToFileURL(repo).href,shallow);
  assert.equal(git(shallow,'rev-parse','--is-shallow-repository'),'true');
  assert.deepEqual(classifySkew(snapshot(shallow),merge,merge),{status:'UNKNOWN',behind:null,warn:null});
  console.log(JSON.stringify({realGitPairs:pairs,thresholdControls:2,mergeControl:1,shallowControl:1}));
} finally {rmSync(dir,{recursive:true,force:true});}
