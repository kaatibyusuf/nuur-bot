async function call(method, payload) {
  const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  });
  const j = await r.json();
  if (!j.ok) { const e = new Error(j.description || 'telegram error'); e.code = j.error_code; throw e; }
  return j.result;
}
export const tg = {
  send(chat, text, rows, markup) {
    const p = { chat_id: chat, text };
    if (markup) p.reply_markup = markup;
    else if (rows) p.reply_markup = { inline_keyboard: rows.map((r) => r.map(([t, d]) => ({ text: t, callback_data: d }))) };
    return call('sendMessage', p);
  },
  async fileBuffer(fileId) {
    const f = await call('getFile', { file_id: fileId });
    const r = await fetch(`https://api.telegram.org/file/bot${process.env.TELEGRAM_BOT_TOKEN}/${f.file_path}`);
    if (!r.ok) throw new Error('telegram file ' + r.status);
    return Buffer.from(await r.arrayBuffer());
  },
  answer(id) { return call('answerCallbackQuery', { callback_query_id: id }); }
};
