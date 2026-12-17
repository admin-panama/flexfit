// Nhà cung cấp Claude (Anthropic Messages API). Hội thoại nội bộ dùng đúng định dạng khối của Anthropic.
import Anthropic from '@anthropic-ai/sdk';
import { SYSTEM, TOOLS } from '../ai.mjs';

export const MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
export const configured = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE);

// Trả về trạng thái để trình duyệt hiển thị lỗi dễ hiểu và quay về Copilot luật cố định khi cần.
export async function step(messages, onText, system = SYSTEM) {
  const client = new Anthropic();
  try {
    const parameters = {
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low' },
      cache_control: { type: 'ephemeral' },
      system,
      tools: TOOLS,
      messages,
    };
    const r = onText ? await client.beta.messages.stream(parameters).on('text',onText).finalMessage() : await client.beta.messages.create(parameters);
    return { status: 200, body: { content: r.content, stop_reason: r.stop_reason, stop_details: r.stop_details ?? null, model: r.model, usage: r.usage } };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { status: 503, body: { error: 'auth', message: 'Server chưa có khóa AI hợp lệ.' } };
    if (e instanceof Anthropic.RateLimitError) return { status: 429, body: { error: 'rate_limit', message: 'Copilot đang quá tải, thử lại sau ít phút.' } };
    if (e instanceof Anthropic.BadRequestError) return { status: 400, body: { error: 'bad_request', message: e.message } };
    if (e instanceof Anthropic.APIError && e.status) return { status: 502, body: { error: 'api', message: `Lỗi dịch vụ AI (${e.status}).` } };
    if (e instanceof Anthropic.APIConnectionError) return { status: 502, body: { error: 'network', message: 'Không kết nối được dịch vụ AI.' } };
    // Lỗi phía SDK trước khi gửi (vd chưa có thông tin xác thực).
    if (e instanceof Anthropic.AnthropicError) return { status: 503, body: { error: 'config', message: 'Server chưa cấu hình khóa AI.' } };
    throw e;
  }
}


// Bóc tách bản vẽ: ảnh → khối image, PDF → khối document (Claude đọc cả chữ lẫn hình của từng trang); đầu ra theo JSON schema.
export async function extract(system, parts, schema) {
  const client = new Anthropic();
  const content = parts.map((p) => p.type === 'text' ? { type: 'text', text: p.text }
    : p.type === 'pdf' ? { type: 'document', title: p.name, source: { type: 'base64', media_type: p.mime, data: p.data } }
    : { type: 'image', source: { type: 'base64', media_type: p.mime, data: p.data } });
  try {
    const r = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      system,
      messages: [{ role: 'user', content }],
    });
    if (r.stop_reason === 'refusal') return { status: 422, body: { error: 'refusal', message: 'AI từ chối đọc hồ sơ này.' } };
    return { status: 200, body: { text: r.content.filter((b) => b.type === 'text').map((b) => b.text).join(''), model: r.model, usage: r.usage } };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { status: 503, body: { error: 'auth', message: 'Server chưa có khóa AI hợp lệ.' } };
    if (e instanceof Anthropic.RateLimitError) return { status: 429, body: { error: 'rate_limit', message: 'Dịch vụ AI đang quá tải, thử lại sau ít phút.' } };
    if (e instanceof Anthropic.BadRequestError) { console.error(e.message); return { status: 400, body: { error: 'bad_request', message: 'AI không đọc được tệp (định dạng hoặc kích thước).' } }; }
    if (e instanceof Anthropic.APIError && e.status) return { status: 502, body: { error: 'api', message: `Lỗi dịch vụ AI (${e.status}).` } };
    if (e instanceof Anthropic.APIConnectionError) return { status: 502, body: { error: 'network', message: 'Không kết nối được dịch vụ AI.' } };
    if (e instanceof Anthropic.AnthropicError) return { status: 503, body: { error: 'config', message: 'Server chưa cấu hình khóa AI.' } };
    throw e;
  }
}
