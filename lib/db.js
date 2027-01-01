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
const CLAIMABLE = new Set(['last_reminded', 'last_review', 'last_notice', 'last_nudge', 'last_report', 'last_capacity_alert', 'last_book', 'last_channel_post', 'last_fast', 'last_goalcheck', 'last_circlesum', 'last_snapshot', 'last_closeout', 'last_habit', 'last_habit_nudge', 'last_habit_eve', 'last_adhkar_m', 'last_adhkar_e', 'last_reflect', 'last_coach', 'last_extra', 'last_ramadan', 'last_suhoor', 'last_fastcheck', 'last_wrapped', 'last_setup_nudge', 'last_call']);
// Supabase returns at most 1000 rows per request by default and does not say so.
// Anything that must see every row goes through restAll, which pages with a stable order.
async function restAll(path, page = 1000) {
  const out = [];
  for (let off = 0; ; off += page) {
    const rows = await rest(`${path}${path.includes('?') ? '&' : '?'}limit=${page}&offset=${off}`);
    out.push(...rows);
    if (rows.length < page) return out;
  }
}
async function count(path) {
  const key = process.env.SUPABASE_SERVICE_KEY;
  const r = await fetch(process.env.SUPABASE_URL + '/rest/v1' + path + (path.includes('?') ? '&' : '?') + 'limit=1', {
    headers: { apikey: key, ...(String(key).startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}), Prefer: 'count=exact' }
  });
  if (!r.ok) throw new Error(`db ${r.status}: ${await r.text()}`);
  const total = /\/(\d+)$/.exec(r.headers.get('content-range') || '');
  return total ? Number(total[1]) : 0;
}
export const db = {
  async getUser(chat) { const r = await rest(`/users?chat_id=eq.${eq(chat)}&select=*`); return r[0] || null; },
  saveUser(chat, patch) { return rest('/users?on_conflict=chat_id', { method: 'POST', body: { chat_id: chat, ...patch }, prefer: 'resolution=merge-duplicates,return=minimal' }); },
  async getCheckin(chat, day) { const r = await rest(`/checkins?chat_id=eq.${eq(chat)}&day=eq.${eq(day)}&select=*`); return r[0] || null; },
  saveCheckin(chat, day, c) { return rest('/checkins?on_conflict=chat_id,day', { method: 'POST', body: { chat_id: chat, day, ...c }, prefer: 'resolution=merge-duplicates,return=minimal' }); },
  async listDays(chat) { const r = await rest(`/checkins?chat_id=eq.${eq(chat)}&select=day&order=day.desc&limit=2000`); return r.map((x) => x.day); },
  async getPrevCheckin(chat, before) { const r = await rest(`/checkins?chat_id=eq.${eq(chat)}&day=lt.${eq(before)}&select=*&order=day.desc&limit=1`); return r[0] || null; },
  listCheckins(chat) { return rest(`/checkins?chat_id=eq.${eq(chat)}&select=*&order=day.asc&limit=2000`); },
  async deleteAll(chat) { await rest(`/web_keys?chat_id=eq.${eq(chat)}`, { method: 'DELETE' }).catch(() => {}); await rest(`/checkins?chat_id=eq.${eq(chat)}`, { method: 'DELETE' }); await rest(`/users?partner_id=eq.${eq(chat)}`, { method: 'PATCH', body: { partner_id: null }, prefer: 'return=minimal' }); await rest(`/users?chat_id=eq.${eq(chat)}`, { method: 'DELETE' }); },
  listActiveUsers() { return restAll('/users?active=eq.true&onboarded=eq.true&select=*&order=chat_id.asc'); },
  listGoals(chat, status) { return rest(`/goals?chat_id=eq.${eq(chat)}${status ? `&status=eq.${eq(status)}` : ''}&select=*&order=id.asc&limit=200`); },
  addGoal(chat, title, deadline) { return rest('/goals', { method: 'POST', body: { chat_id: chat, title, deadline: deadline || null }, prefer: 'return=minimal' }); },
  async getGoal(chat, id) { const r = await rest(`/goals?id=eq.${eq(id)}&chat_id=eq.${eq(chat)}&select=*`); return r[0] || null; },
  setGoalDone(chat, id, doneAt) { return rest(`/goals?id=eq.${eq(id)}&chat_id=eq.${eq(chat)}`, { method: 'PATCH', body: { status: 'done', done_at: doneAt }, prefer: 'return=minimal' }); },
  deleteGoal(chat, id) { return rest(`/goals?id=eq.${eq(id)}&chat_id=eq.${eq(chat)}`, { method: 'DELETE' }); },
  listUnfinishedSetups() { return restAll('/users?active=eq.true&or=(onboarded.is.null,onboarded.eq.false)&last_setup_nudge=is.null&select=chat_id,name,tz,created_at,last_setup_nudge&order=chat_id.asc'); },
  listAllUsers() { return restAll('/users?select=chat_id,onboarded,active,plan_until&order=chat_id.asc'); },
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
  async stats({ nowIso, today, weekAgo, monthAgo }) {
    const [checkinUsers7, members, active, joined7, joined30, checkinsToday, premium, trials, codesIssued, codesUsed, programmes, habits, goals, referred] = await Promise.all([
      rest('/rpc/active_checkin_users', { method: 'POST', body: { p_since: weekAgo } }),
      count('/users?onboarded=eq.true&select=chat_id'),
      count('/users?onboarded=eq.true&active=eq.true&select=chat_id'),
      count(`/users?onboarded=eq.true&created_at=gte.${eq(weekAgo)}&select=chat_id`),
      count(`/users?onboarded=eq.true&created_at=gte.${eq(monthAgo)}&select=chat_id`),
      count(`/checkins?day=eq.${eq(today)}&select=chat_id`),
      count(`/users?plan_until=gt.${eq(nowIso)}&select=chat_id`),
      count('/trials?select=chat_id'),
      count('/codes?select=code'),
      count('/codes?used_by=not.is.null&select=code'),
      count('/enrolments?select=chat_id'),
      count('/habits?select=id'),
      count('/goals?status=eq.active&select=id'),
      count('/users?referred_by=not.is.null&onboarded=eq.true&select=chat_id')
    ]);
    return { members, active, joined7, joined30, checkinsToday, checkinUsers7: Number(checkinUsers7) || 0, premium, trials, codesIssued, codesUsed, programmes, habits, goals, referred };
  },
  async getMentor(chat) { const r = await rest(`/mentors?chat_id=eq.${eq(chat)}&select=*`); return r[0] || null; },
  listMentors() { return rest('/mentors?select=*&order=chat_id.asc&limit=200'); },
  saveMentor(chat, patch) { return rest('/mentors?on_conflict=chat_id', { method: 'POST', body: { chat_id: chat, ...patch }, prefer: 'resolution=merge-duplicates,return=minimal' }); },
  async addQuestion(row) { const r = await rest('/questions', { method: 'POST', body: row, prefer: 'return=representation' }); return r[0]; },
  async getQuestion(id) { const r = await rest(`/questions?id=eq.${eq(id)}&select=*`); return r[0] || null; },
  saveQuestion(id, patch) { return rest(`/questions?id=eq.${eq(id)}`, { method: 'PATCH', body: patch, prefer: 'return=minimal' }); },
  listOpenQuestions() { return restAll('/questions?status=eq.open&select=*&order=id.asc'); },
  countQuestionsOn(mentor, day) { return count(`/questions?mentor_id=eq.${eq(mentor)}&asked_day=eq.${eq(day)}&status=neq.expired&select=id`); },
  async addSession(row) { const r = await rest('/sessions', { method: 'POST', body: row, prefer: 'return=representation' }); return r[0]; },
  async getSession(id) { const r = await rest(`/sessions?id=eq.${eq(id)}&select=*`); return r[0] || null; },
  saveSession(id, patch) { return rest(`/sessions?id=eq.${eq(id)}`, { method: 'PATCH', body: patch, prefer: 'return=minimal' }); },
  listSessionsByStatus(statuses) { return restAll(`/sessions?status=in.(${statuses.map(eq).join(',')})&select=*&order=id.asc`); },
  countSessions({ mentor_id, member_id, ym }) { return count(`/sessions?ym=eq.${eq(ym)}${mentor_id != null ? `&mentor_id=eq.${eq(mentor_id)}&status=in.(requested,accepted,done)` : ''}${member_id != null ? `&member_id=eq.${eq(member_id)}` : ''}&select=id`); },
  async findSessionNeedingContact(member) { const r = await rest(`/sessions?member_id=eq.${eq(member)}&status=eq.accepted&contact_shared=eq.false&select=*&order=id.desc&limit=1`); return r[0] || null; },
  async getLatestSession(member) { const r = await rest(`/sessions?member_id=eq.${eq(member)}&select=*&order=id.desc&limit=1`); return r[0] || null; },
  async claim(chat, field, value) {
    if (!CLAIMABLE.has(field)) throw new Error('not claimable: ' + field);
    const r = await rest(`/users?chat_id=eq.${eq(chat)}&or=(${field}.is.null,${field}.neq.${eq(value)})`, { method: 'PATCH', body: { [field]: value }, prefer: 'return=representation' });
    return !!(r && r.length);
  },
  async lockUser(chat, nowIso, untilIso) {
    const r = await rest(`/users?chat_id=eq.${eq(chat)}&or=(lock_until.is.null,lock_until.lt.${eq(nowIso)})`, { method: 'PATCH', body: { lock_until: untilIso }, prefer: 'return=representation' });
    if (r && r.length) return true;
    const u = await rest(`/users?chat_id=eq.${eq(chat)}&select=chat_id`);
    return u.length === 0; // no row yet (a new member): nothing to lock
  },
  unlockUser(chat) { return rest(`/users?chat_id=eq.${eq(chat)}`, { method: 'PATCH', body: { lock_until: null }, prefer: 'return=minimal' }); },
  async markUpdate(id) { try { await rest('/seen_updates', { method: 'POST', body: { update_id: id }, prefer: 'return=minimal' }); return true; } catch (e) { if (/db 409/.test(e.message)) return false; throw e; } },
  purgeSeen(cutoffIso) { return rest(`/seen_updates?at=lt.${eq(cutoffIso)}`, { method: 'DELETE', prefer: 'return=minimal' }); },
  async isChallengeMember(id, chat) { const r = await rest(`/challenge_members?challenge_id=eq.${eq(id)}&chat_id=eq.${eq(chat)}&select=chat_id`); return r.length > 0; },
  challengeBoard({ challenge_id, start, end, chat }) { return rest('/rpc/challenge_board', { method: 'POST', body: { p_challenge: challenge_id, p_start: start, p_end: end, p_chat: chat } }); },
  async countReferrals(chat) { return count(`/users?referred_by=eq.${eq(chat)}&onboarded=eq.true&select=chat_id`); },
  async createCircle(token, owner, name = null) { const r = await rest('/circles', { method: 'POST', body: { token, created_by: owner, name }, prefer: 'return=representation' }); return r[0]; },
  async getCircle(id) { const r = await rest(`/circles?id=eq.${eq(id)}&select=*`); return r[0] || null; },
  async saveCircle(id, patch) { await rest(`/circles?id=eq.${eq(id)}`, { method: 'PATCH', body: patch }); },
  async getCircleByToken(token) { const r = await rest(`/circles?token=eq.${eq(token)}&select=*`); return r[0] || null; },
  listCircleMembers(id) { return rest(`/users?circle_id=eq.${eq(id)}&select=chat_id,name,tz,freezes&order=chat_id.asc&limit=10`); },
  async getCodeByRef(ref) { const r = await rest(`/codes?ref=eq.${eq(ref)}&select=*`); return r[0] || null; },
  // Web dashboard keys. A new link replaces the member's last unused one. Taking a link deletes it in the same request, so it works once.
  async addWebLink(chat, hash, until) { await rest(`/web_keys?chat_id=eq.${eq(chat)}&kind=eq.link`, { method: 'DELETE' }); await rest('/web_keys', { method: 'POST', body: { hash, kind: 'link', chat_id: chat, expires_at: until }, prefer: 'return=minimal' }); },
  async takeWebLink(hash, nowIso) { const r = await rest(`/web_keys?hash=eq.${eq(hash)}&kind=eq.link&expires_at=gt.${eq(nowIso)}`, { method: 'DELETE', prefer: 'return=representation' }); return r && r[0] ? r[0].chat_id : null; },
  addWebSession(chat, hash, until) { return rest('/web_keys', { method: 'POST', body: { hash, kind: 'session', chat_id: chat, expires_at: until }, prefer: 'return=minimal' }); },
  async getWebSession(hash, nowIso) { const r = await rest(`/web_keys?hash=eq.${eq(hash)}&kind=eq.session&expires_at=gt.${eq(nowIso)}&select=chat_id`); return r[0] ? r[0].chat_id : null; },
  deleteWebKey(hash) { return rest(`/web_keys?hash=eq.${eq(hash)}`, { method: 'DELETE' }); },
  deleteWebKeys(chat) { return rest(`/web_keys?chat_id=eq.${eq(chat)}`, { method: 'DELETE' }); },
  purgeWebKeys(nowIso) { return rest(`/web_keys?expires_at=lt.${eq(nowIso)}`, { method: 'DELETE' }); },
  // Reading community signups. The same number can sign up once a month; a second try updates the first unless it is already paid.
  async addSignup(row) { try { const r = await rest('/signups', { method: 'POST', body: row, prefer: 'return=representation' }); return r[0]; } catch (e) { if (/db 409/.test(e.message)) return null; throw e; } },
  updateSignup(phone, month, patch) { return rest(`/signups?phone=eq.${eq(phone)}&month=eq.${eq(month)}&paid_at=is.null`, { method: 'PATCH', body: patch, prefer: 'return=representation' }).then((r) => (r && r[0]) || null); },
  async getSignup(phone, month) { const r = await rest(`/signups?phone=eq.${eq(phone)}&month=eq.${eq(month)}&select=*`); return r[0] || null; },
  async getSignupById(id) { const r = await rest(`/signups?id=eq.${eq(id)}&select=*`); return r[0] || null; },
  // Only an unpaid entry, or one the owner marked by hand, can be settled. The answer is empty when this payment was already recorded.
  async settleSignup(id, patch) { const r = await rest(`/signups?id=eq.${eq(id)}&pay_ref=is.null`, { method: 'PATCH', body: patch, prefer: 'return=representation' }); return (r && r[0]) || null; },
  countSignupsSince(iso) { return count(`/signups?created_at=gte.${eq(iso)}&select=id`); },
  listSignups() { return restAll('/signups?select=*&order=id.asc'); },
  findSignups(field, value) { return rest(`/signups?${field === 'phone' ? 'phone' : 'email'}=eq.${eq(value)}&select=id,name,month&order=id.asc&limit=20`); },
  markSignups(ids, at) { return rest(`/signups?id=in.(${ids.map(Number).join(',')})`, { method: 'PATCH', body: at ? { paid_at: at } : { paid_at: null, pay_ref: null, pay_amount: null, pay_currency: null }, prefer: 'return=representation' }); },
  removeSignups(ids) { return rest(`/signups?id=in.(${ids.map(Number).join(',')})`, { method: 'DELETE', prefer: 'return=representation' }); },
  // The owner's page.
  listSaleCodes() { return restAll('/codes?note=like.sale*&select=code,days,created_at,used_at&order=code.asc'); },
  listIncome() { return restAll('/income?select=id,day,amount,source&order=day.desc,id.desc'); },
  addIncome(row) { return rest('/income', { method: 'POST', body: row, prefer: 'return=minimal' }); },
  removeIncome(id) { return rest(`/income?id=eq.${eq(id)}`, { method: 'DELETE' }); },
  adminDropoff() { return rest('/rpc/admin_dropoff', { method: 'POST', body: {} }); },
  listSteps(from) { return restAll(`/page_steps?day=gte.${eq(from)}&select=day,step,n,first_at&order=day.asc,step.asc`); },
  bumpStep(step) { return rest('/rpc/bump_step', { method: 'POST', body: { p_step: step } }); },
  checkinRows(from, to) { return restAll(`/checkins?day=gte.${eq(from)}&day=lte.${eq(to)}&select=chat_id,day&order=chat_id.asc,day.asc`); },
  // The phone app.
  async appEmail(chat) { const r = await rest(`/app_accounts?chat_id=eq.${eq(chat)}&select=email&order=created_at.asc&limit=1`); return r[0] ? r[0].email : null; },
  async findAppAccount(email) { const r = await rest(`/app_accounts?email=eq.${eq(email)}&select=chat_id`); return r[0] ? Number(r[0].chat_id) : null; },
  appAccount(email) { return rest('/rpc/app_account', { method: 'POST', body: { p_email: email } }).then(Number); },
  async appCodeCounts(email, ip, hour, day) {
    const [e, i, n] = await Promise.all([count(`/app_codes?email=eq.${eq(email)}&created_at=gte.${eq(hour)}&select=id`), count(`/app_codes?ip=eq.${eq(ip)}&created_at=gte.${eq(hour)}&select=id`), count(`/app_codes?created_at=gte.${eq(day)}&select=id`)]);
    return { email: e, ip: i, day: n };
  },
  addAppCode(row) { return rest('/app_codes', { method: 'POST', body: row, prefer: 'return=minimal' }); },
  takeAppCode(email, hash, nowIso) { return rest('/rpc/app_take_code', { method: 'POST', body: { p_email: email, p_hash: hash, p_now: nowIso } }).then((r) => r === true); },
  linkAppAccount(from, to) { return rest('/rpc/app_link', { method: 'POST', body: { p_from: from, p_to: to } }); },
  async deleteApp(chat) { const r = await rest(`/app_accounts?chat_id=eq.${eq(chat)}`, { method: 'DELETE', prefer: 'return=representation' }); for (const a of r || []) await rest(`/app_codes?email=eq.${eq(a.email)}`, { method: 'DELETE' }); },
  // Stage 35: the reading community in the app, and Premium through Bachs.
  clubClaim(email, chat) { return rest('/rpc/club_claim', { method: 'POST', body: { p_email: email, p_chat: chat } }).then(Number); },
  clubMonths(chat) { return rest('/rpc/club_months', { method: 'POST', body: { p_chat: chat } }).then((r) => (r || []).map((x) => (typeof x === 'string' ? x : x.club_months))); },
  clubReaders(months) { return rest('/rpc/club_readers', { method: 'POST', body: { p_months: months } }).then((r) => r || []); },
  listPosts(chat) { return rest(`/club_posts?chat_id=eq.${eq(chat)}&select=*&order=updated_at.desc&limit=200`); },
  listShelf(n) { return rest(`/club_posts?status=eq.approved&share=is.true&select=id,chat_id,kind,book,body,link,name&order=updated_at.desc&limit=${Number(n)}`); },
  waitingPosts() { return rest('/club_posts?status=eq.waiting&share=is.true&select=*&order=updated_at.asc&limit=100'); },
  async getPost(id) { const r = await rest(`/club_posts?id=eq.${eq(id)}&select=*`); return r[0] || null; },
  async savePost(row) { const r = await rest('/club_posts?on_conflict=chat_id,kind,book_key', { method: 'POST', body: row, prefer: 'resolution=merge-duplicates,return=representation' }); return r[0]; },
  // Changes a post only while it still looks as expected, for example still shared.
  async patchPost(id, patch, where) { const r = await rest(`/club_posts?id=eq.${eq(id)}${Object.entries(where).map(([k, v]) => `&${k}=eq.${eq(v)}`).join('')}`, { method: 'PATCH', body: patch, prefer: 'return=representation' }); return (r && r[0]) || null; },
  deletePost(chat, id) { return rest(`/club_posts?id=eq.${eq(id)}&chat_id=eq.${eq(chat)}`, { method: 'DELETE', prefer: 'return=minimal' }); },
  premiumPaid(ref, chat, amount, currency, days, nowIso) { return rest('/rpc/premium_paid', { method: 'POST', body: { p_ref: ref, p_chat: chat, p_amount: amount, p_currency: currency, p_days: days, p_now: nowIso } }).then((r) => r || null); },
  listCheckinsBetween(chat, from, to) { return rest(`/checkins?chat_id=eq.${eq(chat)}&day=gte.${eq(from)}&day=lte.${eq(to)}&select=*&order=day.asc`); }
};
