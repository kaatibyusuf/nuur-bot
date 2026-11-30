async function rest(path, { method = 'GET', body, prefer } = {}) {
  const key = process.env.SUPABASE_SERVICE_KEY;
  const r = await fetch(process.env.SUPABASE_URL + '/rest/v1' + path, {
    method,
    headers: { apikey: key, ...(String(key).startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}), 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!r.ok) throw new Error(`db ${r.status}: ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
const eq = (v) => encodeURIComponent(v);
export const db = {
  async getUser(chat) { const r = await rest(`/users?chat_id=eq.${eq(chat)}&select=*`); return r[0] || null; },
  saveUser(chat, patch) { return rest('/users?on_conflict=chat_id', { method: 'POST', body: { chat_id: chat, ...patch }, prefer: 'resolution=merge-duplicates,return=minimal' }); },
  async getCheckin(chat, day) { const r = await rest(`/checkins?chat_id=eq.${eq(chat)}&day=eq.${eq(day)}&select=*`); return r[0] || null; },
  saveCheckin(chat, day, c) { return rest('/checkins?on_conflict=chat_id,day', { method: 'POST', body: { chat_id: chat, day, ...c }, prefer: 'resolution=merge-duplicates,return=minimal' }); },
  async listDays(chat) { const r = await rest(`/checkins?chat_id=eq.${eq(chat)}&select=day&order=day.desc&limit=2000`); return r.map((x) => x.day); },
  async getPrevCheckin(chat, before) { const r = await rest(`/checkins?chat_id=eq.${eq(chat)}&day=lt.${eq(before)}&select=*&order=day.desc&limit=1`); return r[0] || null; },
  listCheckins(chat) { return rest(`/checkins?chat_id=eq.${eq(chat)}&select=*&order=day.asc&limit=2000`); },
  async deleteAll(chat) { await rest(`/checkins?chat_id=eq.${eq(chat)}`, { method: 'DELETE' }); await rest(`/users?chat_id=eq.${eq(chat)}`, { method: 'DELETE' }); },
  listActiveUsers() { return rest('/users?active=eq.true&onboarded=eq.true&select=chat_id,name,tz,remind_time,last_reminded,active,weekly,last_review&limit=5000'); },
  listGoals(chat, status) { return rest(`/goals?chat_id=eq.${eq(chat)}${status ? `&status=eq.${eq(status)}` : ''}&select=*&order=id.asc&limit=200`); },
  addGoal(chat, title, deadline) { return rest('/goals', { method: 'POST', body: { chat_id: chat, title, deadline: deadline || null }, prefer: 'return=minimal' }); },
  async getGoal(chat, id) { const r = await rest(`/goals?id=eq.${eq(id)}&chat_id=eq.${eq(chat)}&select=*`); return r[0] || null; },
  setGoalDone(chat, id, doneAt) { return rest(`/goals?id=eq.${eq(id)}&chat_id=eq.${eq(chat)}`, { method: 'PATCH', body: { status: 'done', done_at: doneAt }, prefer: 'return=minimal' }); },
  deleteGoal(chat, id) { return rest(`/goals?id=eq.${eq(id)}&chat_id=eq.${eq(chat)}`, { method: 'DELETE' }); },
  listCheckinsBetween(chat, from, to) { return rest(`/checkins?chat_id=eq.${eq(chat)}&day=gte.${eq(from)}&day=lte.${eq(to)}&select=*&order=day.asc`); }
};
