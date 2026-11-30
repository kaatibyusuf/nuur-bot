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
  async deleteAll(chat) { await rest(`/checkins?chat_id=eq.${eq(chat)}`, { method: 'DELETE' }); await rest(`/users?partner_id=eq.${eq(chat)}`, { method: 'PATCH', body: { partner_id: null }, prefer: 'return=minimal' }); await rest(`/users?chat_id=eq.${eq(chat)}`, { method: 'DELETE' }); },
  listActiveUsers() { return rest('/users?active=eq.true&onboarded=eq.true&select=*&limit=5000'); },
  listGoals(chat, status) { return rest(`/goals?chat_id=eq.${eq(chat)}${status ? `&status=eq.${eq(status)}` : ''}&select=*&order=id.asc&limit=200`); },
  addGoal(chat, title, deadline) { return rest('/goals', { method: 'POST', body: { chat_id: chat, title, deadline: deadline || null }, prefer: 'return=minimal' }); },
  async getGoal(chat, id) { const r = await rest(`/goals?id=eq.${eq(id)}&chat_id=eq.${eq(chat)}&select=*`); return r[0] || null; },
  setGoalDone(chat, id, doneAt) { return rest(`/goals?id=eq.${eq(id)}&chat_id=eq.${eq(chat)}`, { method: 'PATCH', body: { status: 'done', done_at: doneAt }, prefer: 'return=minimal' }); },
  deleteGoal(chat, id) { return rest(`/goals?id=eq.${eq(id)}&chat_id=eq.${eq(chat)}`, { method: 'DELETE' }); },
  listAllUsers() { return rest('/users?select=chat_id,onboarded,active,plan_until&limit=20000'); },
  async getUserByToken(token) { const r = await rest(`/users?pair_token=eq.${eq(token)}&select=*`); return r[0] || null; },
  async getCode(code) { const r = await rest(`/codes?code=eq.${eq(code)}&select=*`); return r[0] || null; },
  async claimCode(code, chat, at) { const r = await rest(`/codes?code=eq.${eq(code)}&used_by=is.null`, { method: 'PATCH', body: { used_by: chat, used_at: at }, prefer: 'return=representation' }); return !!(r && r.length); },
  addCodes(rows) { return rest('/codes', { method: 'POST', body: rows, prefer: 'return=minimal' }); },
  listHabits(chat) { return rest(`/habits?chat_id=eq.${eq(chat)}&select=*&order=id.asc&limit=20`); },
  addHabit(chat, title) { return rest('/habits', { method: 'POST', body: { chat_id: chat, title }, prefer: 'return=minimal' }); },
  async getHabit(chat, id) { const r = await rest(`/habits?id=eq.${eq(id)}&chat_id=eq.${eq(chat)}&select=*`); return r[0] || null; },
  deleteHabit(chat, id) { return rest(`/habits?id=eq.${eq(id)}&chat_id=eq.${eq(chat)}`, { method: 'DELETE' }); },
  async listHabitDays(id) { const r = await rest(`/habit_logs?habit_id=eq.${eq(id)}&select=day&order=day.desc&limit=2000`); return r.map((x) => x.day); },
  async hasHabitLog(id, day) { const r = await rest(`/habit_logs?habit_id=eq.${eq(id)}&day=eq.${eq(day)}&select=day`); return r.length > 0; },
  addHabitLog(chat, id, day) { return rest('/habit_logs?on_conflict=habit_id,day', { method: 'POST', body: { habit_id: id, chat_id: chat, day }, prefer: 'resolution=merge-duplicates,return=minimal' }); },
  deleteHabitLog(id, day) { return rest(`/habit_logs?habit_id=eq.${eq(id)}&day=eq.${eq(day)}`, { method: 'DELETE' }); },
  async getEnrol(chat) { const r = await rest(`/enrolments?chat_id=eq.${eq(chat)}&select=*`); return r[0] || null; },
  saveEnrol(chat, patch) { return rest('/enrolments?on_conflict=chat_id', { method: 'POST', body: { chat_id: chat, ...patch }, prefer: 'resolution=merge-duplicates,return=minimal' }); },
  deleteEnrol(chat) { return rest(`/enrolments?chat_id=eq.${eq(chat)}`, { method: 'DELETE' }); },
  async getActiveChallenge() { const r = await rest('/challenges?active=eq.true&select=*&order=id.desc&limit=1'); return r[0] || null; },
  async addChallenge(c) { await rest('/challenges?active=eq.true', { method: 'PATCH', body: { active: false }, prefer: 'return=minimal' }); const r = await rest('/challenges', { method: 'POST', body: c, prefer: 'return=representation' }); return r[0]; },
  endChallenges() { return rest('/challenges?active=eq.true', { method: 'PATCH', body: { active: false }, prefer: 'return=minimal' }); },
  joinChallenge(id, chat) { return rest('/challenge_members?on_conflict=challenge_id,chat_id', { method: 'POST', body: { challenge_id: id, chat_id: chat }, prefer: 'resolution=merge-duplicates,return=minimal' }); },
  async listChallengeMembers(id) { const r = await rest(`/challenge_members?challenge_id=eq.${eq(id)}&select=chat_id&limit=2000`); return r.map((x) => x.chat_id); },
  async addBroadcast(text, audience, total) { const r = await rest('/broadcasts', { method: 'POST', body: { text, audience, total }, prefer: 'return=representation' }); return r[0]; },
  async getOpenBroadcast() { const r = await rest('/broadcasts?done=eq.false&select=*&order=id.asc&limit=1'); return r[0] || null; },
  async latestBroadcast() { const r = await rest('/broadcasts?select=*&order=id.desc&limit=1'); return r[0] || null; },
  async lockBroadcast(id, nowIso, untilIso) { const r = await rest(`/broadcasts?id=eq.${eq(id)}&done=eq.false&or=(lock_until.is.null,lock_until.lt.${eq(nowIso)})`, { method: 'PATCH', body: { lock_until: untilIso }, prefer: 'return=representation' }); return r && r[0] ? r[0] : null; },
  saveBroadcast(id, patch) { return rest(`/broadcasts?id=eq.${eq(id)}`, { method: 'PATCH', body: patch, prefer: 'return=minimal' }); },
  listRecipients(audience, cursor, limit, nowIso) { return rest(`/users?active=eq.true&onboarded=eq.true&chat_id=gt.${eq(cursor)}${audience === 'premium' ? `&plan_until=gt.${eq(nowIso)}` : ''}&select=chat_id&order=chat_id.asc&limit=${limit}`); },
  async hasTrial(chat) { const r = await rest(`/trials?chat_id=eq.${eq(chat)}&select=chat_id`); return r.length > 0; },
  async addTrial(chat, hash) { try { await rest('/trials', { method: 'POST', body: { chat_id: chat, phone_hash: hash }, prefer: 'return=minimal' }); return true; } catch (e) { if (/db 409/.test(e.message)) return false; throw e; } },
  listCheckinsBetween(chat, from, to) { return rest(`/checkins?chat_id=eq.${eq(chat)}&day=gte.${eq(from)}&day=lte.${eq(to)}&select=*&order=day.asc`); }
};
