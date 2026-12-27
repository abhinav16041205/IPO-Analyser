// Runs the Claude steps for the page, either with the visitor's own API key or through a server (see config.js).
// backend.js in the main folder is this file with Anthropic's SDK and prompts.cjs bundled in. To rebuild it, see package.json.
import Anthropic from '@anthropic-ai/sdk';
import Prompts from './prompts.cjs';

const server = String(window.CONFIG?.server || '').replace(/\/+$/, ''), SLOT = 'ipo-analyser-key';
const read = () => { try { return sessionStorage.getItem(SLOT) || ''; } catch { return ''; } };
let key = read();

function readJson(text) {
  const a = text.indexOf('{'), z = text.lastIndexOf('}');
  try { const v = JSON.parse(text.slice(a, z + 1)); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch {}
  throw { code: 'invalid_json' };
}
function errorCode(e, signal) {
  if (signal?.aborted || e instanceof Anthropic.APIUserAbortError) return 'cancelled';
  if (e?.code && !(e instanceof Error)) return e.code;
  if (e instanceof Anthropic.AuthenticationError) return 'bad_key';
  const type = e?.type, detail = e?.error?.error?.details?.error_code;
  if (detail === 'enforced_spend_limit_reached') return 'account';
  if (e instanceof Anthropic.RateLimitError || type === 'rate_limit_error' || type === 'overloaded_error') return 'busy';
  if (e instanceof Anthropic.APIConnectionError) return 'offline';
  if (e?.status >= 400 && e.status < 500) return 'account';  // an empty balance or an owner's spend limit arrives here
  return 'upstream_error';
}

async function ask(prompt, search, signal) {
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });  // the key is the visitor's own and stays in their tab
  const messages = [{ role: 'user', content: prompt }];
  for (let turn = 0; turn < 3; turn++) {
    const message = await client.beta.messages.stream({
      model: window.CONFIG?.model || 'claude-opus-5-6', max_tokens: 32000, messages, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', output_config: { effort: 'medium' },
      ...(search ? { tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 4 }] } : {}),
    }, { signal }).finalMessage();
    if (message.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: message.content }); continue; }
    if (message.stop_reason === 'refusal') throw { code: 'refused' };
    if (message.stop_reason !== 'end_turn') throw { code: 'invalid_json' };
    return readJson(message.content.filter(b => b.type === 'text').map(b => b.text).join(''));
  }
  throw { code: 'invalid_json' };
}

async function remote(path, body, signal, keepalive) {
  let out;
  try { out = JSON.parse(await (await fetch(`${server}/api/${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal, keepalive } : {})).text()); }
  catch { throw { code: signal?.aborted ? 'cancelled' : 'offline' }; }
  if (out.error) throw { code: out.error };
  return out;
}

window.Backend = {
  ownKey: !server,
  setKey(k) { key = String(k || '').trim(); try { key ? sessionStorage.setItem(SLOT, key) : sessionStorage.removeItem(SLOT); } catch {} },
  status: async () => server ? remote('status') : { ready: !!key, room: true },
  cancel: job => { if (server) remote('cancel', { job }, undefined, true).catch(() => {}); },
  async post(path, body, signal) {
    if (server) return remote(path, body, signal);
    if (path === 'start') return { job: 'own-key' };
    try {
      const { step, text, company, docType } = body, search = step === 'online';
      return { result: await ask(search ? Prompts.online(company, docType) : step === 'verdict' ? `${Prompts.verdict}\n\n=== DATA ===\n${text}` : Prompts.build(step, text), search, signal) };
    } catch (e) { throw { code: errorCode(e, signal) }; }
  },
};
