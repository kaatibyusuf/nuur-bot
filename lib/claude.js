// Writes the weekly pattern note. Needs ANTHROPIC_API_KEY. Returns text, or throws so the caller can fall back.
export async function claudeNote(system, user) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('no key');
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: process.env.INSIGHT_MODEL || 'claude-haiku-5-5', max_tokens: 220, system, messages: [{ role: 'user', content: user }] }),
    signal: AbortSignal.timeout(7000)
  });
  if (!r.ok) throw new Error('claude ' + r.status);
  const j = await r.json();
  return (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
}
