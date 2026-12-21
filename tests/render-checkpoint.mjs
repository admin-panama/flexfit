import assert from 'node:assert/strict';
import { mock } from 'node:test';
import * as gemini from '../server/providers/gemini.mjs';
for (const key of ['AI_PROVIDER','RENDER_LAYOUT_PROVIDER','RENDER_LAYOUT_MODEL','DATABASE_URL']) delete process.env[key];
let saved, calls = [], analyses = 0;
const image = 'data:image/jpeg;base64,' + 'A'.repeat(160);
mock.module('../server/providers/gemini.mjs', {namedExports:{
  ...gemini, configured:()=>true,
  async image(prompt, refs, options) {
    calls.push([refs[0].data[0],options.timeoutMs]);
    return calls.length === 2 ? {status:502,body:{error:'timeout'}} : {status:200,body:{image,model:'mock'}};
  },
  async extract(...args) {
    analyses++;
    assert.ok(args.at(-1).timeoutMs <= 40000);
    return {status:200,body:{rooms:[]}};
  }
}});
const {render} = await import('../server/api.mjs');
const input = {plan:{mime:'image/jpeg',data:'B'.repeat(160),w:100,h:100},style:'Farmhouse'};
const stages = [];
function checkpoint(top,stage){ saved = top; stages.push(stage); }
const first = await render(input,'test',{checkpoint});
assert.equal(first.status,502,JSON.stringify(first.body));
assert.deepEqual(stages,['layout','rooms']);
assert.equal(saved.image,image);
const retry = await render(input,'test',{checkpoint,resume:saved});
assert.equal(retry.body.images.length,2);
assert.equal(analyses,1);
assert.deepEqual(calls,[['B',100000],['A',100000],['A',100000]]);
console.log('Room retry reused cutaway and analysis');
