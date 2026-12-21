// Nhà cung cấp OpenAI (Chat Completions + function calling).
// Trình duyệt giữ hội thoại theo định dạng khối chung (text / tool_use / tool_result); module này chuyển đổi hai chiều.
import OpenAI, { toFile } from 'openai';
import { SYSTEM, TOOLS } from '../ai.mjs';

export const MODEL = process.env.OPENAI_MODEL || 'gpt-6-sol';
// Agent dùng Responses để giữ reasoning qua các lượt gọi function tool.
const EFFORT = process.env.OPENAI_REASONING_EFFORT || 'medium';
// Nhiều key: OPENAI_API_KEY (chính) rồi OPENAI_API_KEY_BACKUP (dự phòng, nên ở tài khoản thanh toán khác).
// Key bị từ chối (401/403: chết, hết hạn) hoặc chạm hạn mức (429) → thử key sau; key lỗi bị xếp xuống cuối 10 phút.
const KEYS = () => [...new Set([process.env.OPENAI_API_KEY, process.env.OPENAI_API_KEY_BACKUP].map((k) => String(k || '').trim()).filter(Boolean))];
export const configured = () => KEYS().length > 0;
const benched = new Map();
const BENCH_MS = 10 * 60 * 1000;
export const switchable = (r) => !!r && (r.status === 429 || (r.status === 503 && r.body?.error === 'auth'));
async function rotate(call) {
  const all = KEYS(), now = Date.now();
  const ks = [...all.filter((k) => !(benched.get(k) > now)), ...all.filter((k) => benched.get(k) > now)];
  if (!ks.length) return call(undefined);
  let r;
  for (let i = 0; i < ks.length; i++) {
    r = await call(ks[i]);
    if (!switchable(r)) { if (i > 0) console.warn('[openai] đang chạy bằng key dự phòng'); return r; }
    benched.set(ks[i], Date.now() + BENCH_MS);
    console.error(`[openai] key ${all.indexOf(ks[i]) === 0 ? 'chính' : 'dự phòng'} lỗi ${r.status} ${r.body?.error}${i < ks.length - 1 ? ' → thử key khác' : ''}`);
  }
  return r;
}

const FN_TOOLS = TOOLS.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema, strict: true } }));

function toOpenAI(messages) {
  const out = [{ role: 'system', content: SYSTEM }];
  for (const m of messages) {
    const blocks = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content;
    if (m.role === 'assistant') {
      const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
      const calls = blocks.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
      out.push({ role: 'assistant', content: text || null, ...(calls.length ? { tool_calls: calls } : {}) });
    } else {
      for (const b of blocks) {
        if (b.type === 'tool_result') out.push({ role: 'tool', tool_call_id: b.tool_use_id, content: typeof b.content === 'string' ? b.content : JSON.stringify(b.content) });
      }
      const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
      if (text) out.push({ role: 'user', content: text });
    }
  }
  return out;
}

function fromOpenAI(choice) {
  const msg = choice.message;
  if (msg.refusal) return { content: [], stop_reason: 'refusal', stop_details: { explanation: msg.refusal } };
  const content = [];
  if (msg.content) content.push({ type: 'text', text: msg.content });
  for (const c of msg.tool_calls || []) {
    if (c.type !== 'function') continue;
    let input;
    try { input = JSON.parse(c.function.arguments || '{}'); } catch { input = {}; }
    content.push({ type: 'tool_use', id: c.id, name: c.function.name, input });
  }
  const stop = choice.finish_reason === 'tool_calls' || content.some((b) => b.type === 'tool_use') ? 'tool_use' : choice.finish_reason === 'length' ? 'max_tokens' : 'end_turn';
  return { content, stop_reason: stop, stop_details: null };
}

// The streaming SDK adds parsed_arguments/parsed locally; the API rejects these on replay.
const replayItem=item=>JSON.parse(JSON.stringify(item,(key,value)=>['parsed_arguments','parsed'].includes(key)?undefined:value));
export function toResponses(messages) {
  return messages.flatMap(m=>{
    const blocks=typeof m.content==='string'?[{type:'text',text:m.content}]:m.content;
    if(m.role==='assistant' && blocks.some(b=>b.type==='response_item')) return blocks.filter(b=>b.type==='response_item').map(b=>replayItem(b.item));
    return blocks.flatMap(b=>b.type==='text'?[{role:m.role,content:b.text}]:b.type==='image' && m.role==='user'?[{role:'user',content:[{type:'input_image',image_url:`data:${b.source.media_type};base64,${b.source.data}`,detail:'auto'}]}]:b.type==='tool_use'?[{type:'function_call',call_id:b.id,name:b.name,arguments:JSON.stringify(b.input||{})}]:b.type==='tool_result'?[{type:'function_call_output',call_id:b.tool_use_id,output:typeof b.content==='string'?b.content:JSON.stringify(b.content)}]:[]);
  });
}
export function fromResponses(r) {
  const content=[];
  for(const item of r.output||[]) {
    content.push({type:'response_item',item:replayItem(item)});
    if(item.type==='message') for(const c of item.content||[]) {
      if(c.type==='refusal')return {content:[],stop_reason:'refusal'};
      if(c.type==='output_text')content.push({type:'text',text:c.text});
    }
    if(item.type==='function_call')content.push({type:'tool_use',id:item.call_id,name:item.name,input:JSON.parse(item.arguments)});
  }
  return {content,stop_reason:r.status==='incomplete'?'max_tokens':content.some(c=>c.type==='tool_use')?'tool_use':'end_turn'};
}
export const step = (messages, onText, system = SYSTEM) => rotate((apiKey) => stepWith(apiKey, messages, onText, system));
async function stepWith(apiKey, messages, onText, system) {
  try {
    const client=new OpenAI({apiKey,maxRetries:0,timeout:60000});
    const parameters={model:MODEL,instructions:system,input:toResponses(messages),
      tools:TOOLS.map(t=>({type:'function',name:t.name,description:t.description,parameters:t.input_schema,strict:true})),
      tool_choice:'auto',parallel_tool_calls:false,reasoning:{effort:EFFORT},max_output_tokens:6000,
      store:false,include:['reasoning.encrypted_content']};
    const r=onText ? await client.responses.stream(parameters).on('response.output_text.delta',event=>onText(event.delta)).finalResponse() : await client.responses.create(parameters);
    if(r.status!=='completed')return {status:502,body:{error:'incomplete',message:'Lượt tư vấn chưa hoàn tất. Chưa áp dụng thao tác dở dang.'}};
    return {status:200,body:{...fromResponses(r),model:r.model,usage:r.usage}};
  } catch(e) {
    console.error('[copilot-provider]',{status:e.status,code:e.code,param:e.param,message:String(e.message || '').replace(/sk-[\w-]+/g,'[redacted]').slice(0,700)});
    if(e instanceof OpenAI.AuthenticationError || e instanceof OpenAI.PermissionDeniedError)return {status:503,body:{error:'auth',message:'Không truy cập được model bằng cấu hình hiện tại.'}};
    if(e instanceof OpenAI.RateLimitError)return {status:429,body:{error:'rate_limit',message:'AI đang quá tải hoặc hết hạn mức. Bạn thử lại sau nhé.'}};
    if(e instanceof OpenAI.BadRequestError || e instanceof OpenAI.NotFoundError)return {status:400,body:{error:'bad_request',message:'Cấu hình model hoặc yêu cầu tool chưa hợp lệ.'}};
    return {status:502,body:{error:'network',message:'Chưa nhận được phản hồi AI; dữ liệu của bạn vẫn được giữ.'}};
  }
}

export { toOpenAI, fromOpenAI };

// Bóc tách bản vẽ: ảnh gửi dạng image_url, PDF dạng file; đầu ra ép đúng JSON schema (strict).
const BOQ_EFFORT = process.env.OPENAI_BOQ_REASONING_EFFORT ?? (EFFORT ? 'low' : '');
// opts.model / opts.effort: cho từng việc chọn model riêng (vd đọc ảnh 3D dùng model nhẹ); effort '' = không gửi.
export const extract = (system, parts, schema, name = 'boq', opts = {}) => rotate((apiKey) => extractWith(apiKey, system, parts, schema, name, opts));
async function extractWith(apiKey, system, parts, schema, name, opts) {
  const client = new OpenAI({ apiKey });
  const model = opts.model || MODEL, effort = opts.effort ?? BOQ_EFFORT;
  const content = parts.map((p) => p.type === 'text' ? { type: 'text', text: p.text }
    : p.type === 'pdf' ? { type: 'file', file: { filename: p.name, file_data: `data:${p.mime};base64,${p.data}` } }
    : { type: 'image_url', image_url: { url: `data:${p.mime};base64,${p.data}`, detail: 'high' } });
  try {
    const r = await client.chat.completions.create({
      model,
      messages: [{ role: 'system', content: system }, { role: 'user', content }],
      response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } },
      max_completion_tokens: 16000,
      ...(effort ? { reasoning_effort: effort } : {}),
    });
    const msg = r.choices[0].message;
    if (msg.refusal) return { status: 422, body: { error: 'refusal', message: 'AI từ chối đọc hồ sơ này.' } };
    return { status: 200, body: { text: msg.content, model: r.model, usage: r.usage } };
  } catch (e) {
    if (e instanceof OpenAI.AuthenticationError || e instanceof OpenAI.PermissionDeniedError) return { status: 503, body: { error: 'auth', message: 'Khóa dịch vụ AI không hợp lệ.' } };
    if (e instanceof OpenAI.RateLimitError) return { status: 429, body: { error: 'rate_limit', message: 'Dịch vụ AI đang quá tải, thử lại sau.' } };
    if (e instanceof OpenAI.BadRequestError) { console.error(e.message); return { status: 400, body: { error: 'bad_request', message: 'AI không đọc được tệp (định dạng hoặc kích thước).' } }; }
    if (e instanceof OpenAI.APIConnectionError) return { status: 502, body: { error: 'network', message: 'Không kết nối được dịch vụ AI.' } };
    if (e instanceof OpenAI.APIError) return { status: 502, body: { error: 'api', message: `Lỗi dịch vụ AI (${e.status}).` } };
    if (e instanceof OpenAI.OpenAIError) return { status: 503, body: { error: 'config', message: 'Server chưa cấu hình khóa AI.' } };
    throw e;
  }
}

// Ảnh phối cảnh 3D minh họa (bước "Tạo ảnh 3D"). Chỉ OpenAI có model tạo ảnh; Claude không có nên endpoint trả 503 và trình duyệt dùng ảnh tham khảo.
export const IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2';
// refs: ảnh tham chiếu [{ mime, data(base64) }] (vd mặt bằng) → dùng images.edit để model nhìn thấy ảnh.
export const image = (prompt, refs = [], { timeoutMs } = {}) => rotate((apiKey) => imageWith(apiKey, prompt, refs, timeoutMs));
async function imageWith(apiKey, prompt, refs, timeoutMs) {
  const client = new OpenAI({ apiKey, ...(timeoutMs ? { timeout: timeoutMs, maxRetries: 0 } : {}) });
  try {
    const opts = { model: IMAGE_MODEL, prompt, size: '1536x1024', quality: process.env.OPENAI_IMAGE_QUALITY || 'medium', n: 1 };
    const r = refs.length
      ? await client.images.edit({ ...opts, image: await Promise.all(refs.map((x, i) => toFile(Buffer.from(x.data, 'base64'), `ref-${i}.${x.mime.split('/')[1] || 'png'}`, { type: x.mime }))) })
      : await client.images.generate(opts);
    const b64 = r.data?.[0]?.b64_json;
    if (!b64) return { status: 502, body: { error: 'empty', message: 'Dịch vụ tạo ảnh chưa trả ảnh.' } };
    return { status: 200, body: { image: `data:image/png;base64,${b64}`, model: IMAGE_MODEL, usage: r.usage } };
  } catch (e) {
    if (e instanceof OpenAI.AuthenticationError || e instanceof OpenAI.PermissionDeniedError) return { status: 503, body: { error: 'auth', message: 'Khóa dịch vụ AI không hợp lệ hoặc chưa bật tạo ảnh.' } };
    if (e instanceof OpenAI.RateLimitError) return { status: 429, body: { error: 'rate_limit', message: 'Dịch vụ tạo ảnh đang quá tải, thử lại sau.' } };
    if (e instanceof OpenAI.BadRequestError) { console.error(e.message); return { status: 400, body: { error: 'bad_request', message: 'Yêu cầu tạo ảnh không hợp lệ.' } }; }
    if (e instanceof OpenAI.APIError) return { status: 502, body: { error: 'api', message: `Lỗi dịch vụ tạo ảnh (${e.status}).` } };
    if (e instanceof OpenAI.OpenAIError) return { status: 503, body: { error: 'config', message: 'Server chưa cấu hình khóa AI.' } };
    throw e;
  }
}
