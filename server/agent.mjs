// Ask Agent on this server: the tracker sends its question with its data, and this passes it to Claude.
// Without ANTHROPIC_API_KEY the tracker answers with its built-in offline engine instead.
import { AGENT } from './config.mjs';

export const agentReady = () => !!AGENT.key;

export async function askClaude(messages) {
  const msgs = (Array.isArray(messages) ? messages : []).filter((m) => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string').slice(-14);
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') throw Object.assign(new Error('Nothing to ask'), { status: 400 });
  const res = await fetch(`${AGENT.base}/v1/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': AGENT.key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: AGENT.model, max_tokens: 1800, messages: msgs }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(j.error?.message || `Claude answered ${res.status}`), { status: 502 });
  return (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
}
