import assert from 'node:assert/strict';
import {mock} from 'node:test';
import {jobWindowMs} from '../server/v1/workspace-jobs.mjs';

assert.ok(jobWindowMs('render') === 275000);
assert.equal(jobWindowMs('space'),150000);
let elapsed=0, applied=0, posts=0;
mock.method(Date,'now',()=>elapsed);
mock.method(globalThis,'setTimeout',(fn,ms)=>{elapsed+=ms;queueMicrotask(fn)});
mock.module('../public/js/store.js',{namedExports:{touch(){},pushChat(){}}});
mock.module('../public/js/files.js',{namedExports:{putFile(){}}});
mock.module('../public/js/api.js',{namedExports:{net:{},ensureSession(){},async api(path,opts){
  if(elapsed>10000) assert.match(path,/seenTop=1/);
  if(opts?.method==='POST') posts++;
  return {ok:true,data:elapsed<268000?{state:'running',stage:'rooms',preview:path.includes('seenTop=1')?undefined:'top'}:{state:'done',output:{images:['top','rooms']}}};
}}});
const {retryJob,registerJobResult}=await import('../public/js/remote-jobs.js');
registerJobResult('render',async(home,job,output)=>{assert.equal(output.images.length,2);applied++});
const job={kind:'render',id:'test',remoteId:'old',state:'interrupted',application:{}};
await retryJob(job.id,{docs:[],jobs:[job]});
assert.equal(job.state,'done');
assert.equal(posts,0);
assert.equal(applied,1);
console.log('Render resumed at',elapsed,'ms without duplicate generation');
