// POST /chat: 접속 코드를 확인하고 대화를 Claude에 전달한다. 대화는 저장하지 않는다.
// 필요한 secret: ANTHROPIC_API_KEY, ACCESS_CODE(아무나 API 비용을 쓰지 못하게 막는 접속 코드)
import Anthropic from '@anthropic-ai/sdk';

const MAX_HISTORY = 19; // Claude에 보내는 최근 메시지 수. 홀수여야 첫 메시지가 user가 된다
const MAX_LENGTH = 4000; // 메시지 하나의 최대 글자 수
const fail = (status, error) => Response.json({ error }, { status });

async function sameCode(a, b) {
  const hash = v => crypto.subtle.digest('SHA-256', new TextEncoder().encode(v));
  return crypto.subtle.timingSafeEqual(await hash(a), await hash(b));
}

function readMessages(body) {
  if (!Array.isArray(body?.messages)) return null;
  const messages = body.messages.slice(-MAX_HISTORY).map(m => ({ role: m?.role, content: m?.content }));
  // user와 assistant가 번갈아 나오고 user로 시작해 user로 끝나야 한다
  const valid = messages.length % 2 === 1 && messages.every((m, i) =>
    m.role === (i % 2 ? 'assistant' : 'user') && typeof m.content === 'string' && m.content.trim());
  return valid ? messages : null;
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/chat') return fail(404, '없는 주소예요.');
    if (request.method !== 'POST') return fail(405, 'POST만 사용할 수 있어요.');
    if (!env.ANTHROPIC_API_KEY || !env.ACCESS_CODE) return fail(500, 'Cloudflare에 ANTHROPIC_API_KEY와 ACCESS_CODE를 설정해 주세요.');
    if (!await sameCode(request.headers.get('x-access-code') || '', encodeURIComponent(env.ACCESS_CODE))) return fail(401, '접속 코드가 맞지 않아요.');

    const messages = readMessages(await request.json().catch(() => null));
    if (!messages) return fail(400, '요청 형식이 잘못됐어요.');
    if (messages.some(m => m.role === 'user' && m.content.length > MAX_LENGTH)) return fail(413, `메시지는 ${MAX_LENGTH}자까지 보낼 수 있어요.`);

    try {
      const response = await new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }).messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 1024,
        system: '답변은 간결하게 3줄 이내로 해. 불필요한 나열은 하지 마.',
        messages
      });
      const reply = response.content.filter(b => b.type === 'text').map(b => b.text).join('');
      if (response.stop_reason === 'refusal' || !reply) return fail(502, '이 질문에는 답할 수 없어요.');
      return Response.json({ reply });
    } catch (err) {
      console.error(err);
      if (err instanceof Anthropic.AuthenticationError) return fail(502, 'Cloudflare에 저장한 Claude API 키가 올바르지 않아요.');
      if (err instanceof Anthropic.RateLimitError) return fail(503, '요청이 많아요. 잠시 후 다시 시도해주세요.');
      return fail(502, '응답을 받지 못했어요. 잠시 후 다시 시도해주세요.');
    }
  }
};
