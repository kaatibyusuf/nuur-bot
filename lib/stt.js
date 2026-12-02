// Turns a Telegram voice note into text with any OpenAI-compatible transcription service.
// Env: STT_API_KEY (required), STT_BASE_URL (default https://api.openai.com/v1), STT_MODEL (default whisper-1).
export async function transcribe(buf) {
  const key = process.env.STT_API_KEY;
  if (!key) return null;
  const fd = new FormData();
  fd.append('model', process.env.STT_MODEL || 'whisper-1');
  fd.append('file', new Blob([buf], { type: 'audio/ogg' }), 'voice.ogg');
  const r = await fetch((process.env.STT_BASE_URL || 'https://api.openai.com/v1') + '/audio/transcriptions', {
    method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: fd, signal: AbortSignal.timeout(20000)
  });
  if (!r.ok) throw new Error('stt ' + r.status);
  const j = await r.json();
  return typeof j.text === 'string' ? j.text.trim() : null;
}
