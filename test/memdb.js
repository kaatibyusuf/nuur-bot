function baseMem() {
  const users = new Map(), checkins = [], goals = [], codes = new Map(), habits = [], hlogs = [], enrols = new Map(), challenges = [], members = [], bcs = [], trials = new Map(); let gid = 1, hid = 1, cid = 1, bid = 1;
  return {
    users, checkins, goals, codes, habits, hlogs, enrols, challenges, members, bcs, trials,
    async getUser(c) { return users.get(c) ? { ...users.get(c) } : null; },
    async saveUser(c, p) { users.set(c, { chat_id: c, tz: 'Africa/Lagos', remind_time: '06:00', state: 'idle', ctx: {}, onboarded: false, active: true, last_reminded: null, weekly: true, last_review: null, plan_until: null, partner_id: null, pair_token: null, last_nudge: null, last_notice: null, last_report: null, last_ask: null, trial_used: false, last_upsell: null, ...(users.get(c) || {}), ...p }); },
    async getCheckin(c, d) { return checkins.find((x) => x.chat_id === c && x.day === d) || null; },
    async saveCheckin(c, d, v) { const i = checkins.findIndex((x) => x.chat_id === c && x.day === d); const row = { chat_id: c, day: d, ...v }; if (i < 0) checkins.push(row); else checkins[i] = row; },
    async listDays(c) { return checkins.filter((x) => x.chat_id === c).map((x) => x.day).sort().reverse(); },
    async getPrevCheckin(c, b) { return checkins.filter((x) => x.chat_id === c && x.day < b).sort((a, z) => z.day.localeCompare(a.day))[0] || null; },
    async listCheckins(c) { return checkins.filter((x) => x.chat_id === c).sort((a, z) => a.day.localeCompare(z.day)); },
    async deleteAll(c) { users.delete(c); for (let i = checkins.length - 1; i >= 0; i--) if (checkins[i].chat_id === c) checkins.splice(i, 1); },
    async hasTrial(c) { return trials.has(c); },
    async addTrial(c, hash) { if (trials.has(c) || (hash && [...trials.values()].some((v) => v.hash === hash))) return false; trials.set(c, { hash }); return true; },
    async addBroadcast(text, audience, total) { const b = { id: bid++, text, audience, total, cursor: 0, sent: 0, failed: 0, done: false, lock_until: null }; bcs.push(b); return b; },
    async getOpenBroadcast() { const b = bcs.find((x) => !x.done); return b ? { ...b } : null; },
    async latestBroadcast() { const b = bcs[bcs.length - 1]; return b ? { ...b } : null; },
    async lockBroadcast(id, nowIso, untilIso) { const b = bcs.find((x) => x.id === id && !x.done); if (!b || (b.lock_until && b.lock_until >= nowIso)) return null; b.lock_until = untilIso; return { ...b }; },
    async saveBroadcast(id, p) { Object.assign(bcs.find((x) => x.id === id), p); },
    async listRecipients(aud, cur, lim, nowIso) { return [...users.values()].filter((u) => u.active && u.onboarded && u.chat_id > cur && (aud !== 'premium' || (u.plan_until && u.plan_until > nowIso))).sort((a, z) => a.chat_id - z.chat_id).slice(0, lim).map((u) => ({ chat_id: u.chat_id })); },
    async listAllUsers() { return [...users.values()]; },
    async getUserByToken(t) { return [...users.values()].find((u) => u.pair_token === t) || null; },
    async getCode(c) { return codes.get(c) || null; },
    async getCodeByRef(ref) { return [...codes.values()].find((x) => x.ref === ref) || null; },
    async stats({ nowIso, today, weekAgo }) {
      const all = [...users.values()].filter((u) => u.onboarded);
      return {
        members: all.length, active: all.filter((u) => u.active).length, joined7: all.length, joined30: all.length,
        checkinsToday: checkins.filter((x) => x.day === today).length,
        checkinUsers7: new Set(checkins.filter((x) => x.day >= weekAgo).map((x) => x.chat_id)).size,
        premium: [...users.values()].filter((u) => u.plan_until && u.plan_until > nowIso).length,
        trials: trials.size, codesIssued: codes.size, codesUsed: [...codes.values()].filter((x) => x.used_by).length,
        programmes: enrols.size, habits: habits.length, goals: goals.filter((g) => g.status === 'active').length
      };
    },
    async claimCode(c, by, at) { const x = codes.get(c); if (!x || x.used_by) return false; x.used_by = by; x.used_at = at; return true; },
    async addCodes(rows) { for (const r of rows) codes.set(r.code, { ...r, used_by: null }); },
    async listHabits(c) { return habits.filter((h) => h.chat_id === c); },
    async addHabit(c, title) { habits.push({ id: hid++, chat_id: c, title }); },
    async getHabit(c, id) { return habits.find((h) => h.id === id && h.chat_id === c) || null; },
    async deleteHabit(c, id) { const i = habits.findIndex((h) => h.id === id && h.chat_id === c); if (i >= 0) habits.splice(i, 1); },
    async listHabitDays(id) { return hlogs.filter((l) => l.habit_id === id).map((l) => l.day); },
    async hasHabitLog(id, day) { return hlogs.some((l) => l.habit_id === id && l.day === day); },
    async addHabitLog(c, id, day) { hlogs.push({ habit_id: id, chat_id: c, day }); },
    async deleteHabitLog(id, day) { const i = hlogs.findIndex((l) => l.habit_id === id && l.day === day); if (i >= 0) hlogs.splice(i, 1); },
    async getEnrol(c) { return enrols.get(c) ? { ...enrols.get(c) } : null; },
    async saveEnrol(c, p) { enrols.set(c, { chat_id: c, ...(enrols.get(c) || {}), ...p }); },
    async deleteEnrol(c) { enrols.delete(c); },
    async getActiveChallenge() { return challenges.filter((x) => x.active).slice(-1)[0] || null; },
    async addChallenge(c) { challenges.forEach((x) => { x.active = false; }); const r = { id: cid++, active: true, ...c }; challenges.push(r); return r; },
    async endChallenges() { challenges.forEach((x) => { x.active = false; }); },
    async joinChallenge(id, c) { if (!members.some((m) => m.id === id && m.c === c)) members.push({ id, c }); },
    async listChallengeMembers(id) { return members.filter((m) => m.id === id).map((m) => m.c); },
    async listGoals(c, st) { return goals.filter((g) => g.chat_id === c && (!st || g.status === st)).map((g) => ({ ...g })); },
    async addGoal(c, title, deadline) { goals.push({ id: gid++, chat_id: c, title, deadline: deadline || null, status: 'active', done_at: null }); },
    async getGoal(c, id) { const g = goals.find((x) => x.id === id && x.chat_id === c); return g ? { ...g } : null; },
    async setGoalDone(c, id, at) { const g = goals.find((x) => x.id === id && x.chat_id === c); if (g) { g.status = 'done'; g.done_at = at; } },
    async deleteGoal(c, id) { const i = goals.findIndex((x) => x.id === id && x.chat_id === c); if (i >= 0) goals.splice(i, 1); },
    async checkinRows(from, to) { return checkins.filter((x) => x.day >= from && x.day <= to).map((x) => ({ chat_id: x.chat_id, day: x.day })); },
    async listCheckinsBetween(c, from, to) { return checkins.filter((x) => x.chat_id === c && x.day >= from && x.day <= to).sort((a, z) => a.day.localeCompare(z.day)); },
    async listUnfinishedSetups() { return [...users.values()].filter((u) => u.active && !u.onboarded && !u.last_setup_nudge).map((u) => ({ ...u })); },
    async listActiveUsers() { return [...users.values()].filter((u) => u.active && u.onboarded).map((u) => ({ ...u })); }
  };
}
export function mem() {
  const db = baseMem();
  const mentors = new Map(), questions = [], sessions = []; let qid = 1, sid = 1;
  db.mentors = mentors; db.questions = questions; db.sessions = sessions;
  db.getMentor = async (c) => (mentors.get(c) ? { ...mentors.get(c) } : null);
  db.listMentors = async () => [...mentors.values()].map((x) => ({ ...x }));
  db.saveMentor = async (c, p) => { mentors.set(c, { chat_id: c, ...(mentors.get(c) || {}), ...p }); };
  db.addQuestion = async (r) => { const row = { id: qid++, nudged: false, ...r }; questions.push(row); return { ...row }; };
  db.getQuestion = async (id) => { const q = questions.find((x) => x.id === id); return q ? { ...q } : null; };
  db.saveQuestion = async (id, p) => { Object.assign(questions.find((x) => x.id === id), p); };
  db.listOpenQuestions = async () => questions.filter((q) => q.status === 'open').map((q) => ({ ...q }));
  db.countQuestionsOn = async (m, day) => questions.filter((q) => q.mentor_id === m && q.asked_day === day && q.status !== 'expired').length;
  db.addSession = async (r) => { const row = { id: sid++, ...r }; sessions.push(row); return { ...row }; };
  db.getSession = async (id) => { const s = sessions.find((x) => x.id === id); return s ? { ...s } : null; };
  db.saveSession = async (id, p) => { Object.assign(sessions.find((x) => x.id === id), p); };
  db.listSessionsByStatus = async (st) => sessions.filter((s) => st.includes(s.status)).map((s) => ({ ...s }));
  db.countSessions = async ({ mentor_id, member_id, ym }) => sessions.filter((s) => s.ym === ym && (mentor_id == null || (s.mentor_id === mentor_id && ['requested', 'accepted', 'done'].includes(s.status))) && (member_id == null || s.member_id === member_id)).length;
  db.findSessionNeedingContact = async (m) => { const s = sessions.filter((x) => x.member_id === m && x.status === 'accepted' && !x.contact_shared).pop(); return s ? { ...s } : null; };
  db.getLatestSession = async (m) => { const s = sessions.filter((x) => x.member_id === m).pop(); return s ? { ...s } : null; };
  const web = []; db.web = web;
  const drop = (f) => { for (let i = web.length - 1; i >= 0; i--) if (f(web[i])) web.splice(i, 1); };
  db.addWebLink = async (c, hash, until) => { drop((k) => k.chat_id === c && k.kind === 'link'); web.push({ hash, kind: 'link', chat_id: c, expires_at: until }); };
  db.takeWebLink = async (hash, nowIso) => { const k = web.find((x) => x.hash === hash && x.kind === 'link' && x.expires_at > nowIso); if (!k) return null; drop((x) => x === k); return k.chat_id; };
  db.addWebSession = async (c, hash, until) => { web.push({ hash, kind: 'session', chat_id: c, expires_at: until }); };
  db.getWebSession = async (hash, nowIso) => { const k = web.find((x) => x.hash === hash && x.kind === 'session' && x.expires_at > nowIso); return k ? k.chat_id : null; };
  db.deleteWebKey = async (hash) => drop((k) => k.hash === hash);
  db.deleteWebKeys = async (c) => drop((k) => k.chat_id === c);
  db.purgeWebKeys = async (nowIso) => drop((k) => k.expires_at < nowIso);
  // The phone app.
  const acc = new Map(), codes2 = []; db.acc = acc; db.appCodes = codes2; let an = 0;
  db.appEmail = async (c) => { for (const [e, id] of acc) if (id === c) return e; return null; };
  db.findAppAccount = async (e) => (acc.has(e) ? acc.get(e) : null);
  db.appAccount = async (e) => { if (!acc.has(e)) acc.set(e, -9e15 + ++an); return acc.get(e); };
  db.appCodeCounts = async (e, ip, hour, day) => ({ email: codes2.filter((x) => x.email === e && x.created_at >= hour).length, ip: codes2.filter((x) => x.ip === ip && x.created_at >= hour).length, day: codes2.filter((x) => x.created_at >= day).length });
  db.addAppCode = async (r) => { codes2.push({ tries: 0, used: false, ...r }); };
  db.takeAppCode = async (e, hash, nowIso) => { const c = codes2.filter((x) => x.email === e).at(-1); if (!c || c.used || c.tries >= 5 || c.expires_at <= nowIso) return false; c.tries++; c.used = c.hash === hash; return c.used; };
  db.linkAppAccount = async (f, t) => {
    for (const c of db.checkins.filter((x) => x.chat_id === f)) if (!db.checkins.some((x) => x.chat_id === t && x.day === c.day)) c.chat_id = t;
    for (const g of db.goals) if (g.chat_id === f) g.chat_id = t;
    const a = db.users.get(f), b = db.users.get(t); b.pages_log = { ...(a.pages_log || {}), ...(b.pages_log || {}) };
    for (const [e, id] of acc) if (id === f) acc.set(e, t);
    await db.deleteAll(f);
  };
  db.deleteApp = async (c) => { for (const [e, id] of [...acc]) if (id === c) acc.delete(e); };
  const wipe = db.deleteAll; db.deleteAll = async (c) => { drop((k) => k.chat_id === c); return wipe(c); };
  // Stage 35.
  const posts = [], paidRefs = new Set(); db.posts = posts; let pid = 1;
  const monthsOf = (c) => { const e = [...acc].filter(([, id]) => id === c).map(([x]) => x); return [...new Set(db.sign.filter((s) => s.paid_at && e.includes(s.email)).map((s) => s.month))]; };
  db.clubClaim = async (e, c) => { if (!acc.has(e)) acc.set(e, c); return acc.get(e); };
  db.clubMonths = async (c) => monthsOf(c);
  db.clubReaders = async (ms) => [...db.users.values()].filter((u) => u.club_board && u.club_alias && monthsOf(u.chat_id).some((m) => ms.includes(m))).map((u) => ({ chat_id: u.chat_id, club_alias: u.club_alias, pages_log: u.pages_log }));
  db.listPosts = async (c) => posts.filter((p) => p.chat_id === c).map((p) => ({ ...p }));
  db.listShelf = async (n) => posts.filter((p) => p.status === 'approved' && p.share).slice(0, n).map((p) => ({ ...p }));
  db.waitingPosts = async () => posts.filter((p) => p.status === 'waiting' && p.share).map((p) => ({ ...p }));
  db.getPost = async (id) => posts.find((p) => p.id === id) || null;
  db.savePost = async (r) => { let p = posts.find((x) => x.chat_id === r.chat_id && x.kind === r.kind && x.book_key === r.book_key); if (p) Object.assign(p, r); else posts.push(p = { id: pid++, ...r }); return { ...p }; };
  db.patchPost = async (id, patch, where) => { const p = posts.find((x) => x.id === id && Object.entries(where).every(([k, v]) => x[k] === v)); if (!p) return null; Object.assign(p, patch); return { ...p }; };
  db.deletePost = async (c, id) => { const i = posts.findIndex((p) => p.id === id && p.chat_id === c); if (i >= 0) posts.splice(i, 1); };
  db.premiumPaid = async (ref, c, a, cur, days, nowIso) => { const u = db.users.get(c); if (!u || paidRefs.has(ref)) return null; paidRefs.add(ref); const from = Math.max(Date.parse(nowIso), u.plan_until ? Date.parse(u.plan_until) : 0); return (u.plan_until = new Date(from + days * 86400000).toISOString()); };
  const sign = []; db.sign = sign; let sgid = 1;
  db.addSignup = async (row) => { if (sign.some((x) => x.phone === row.phone && x.month === row.month)) return null; const x = { id: sgid++, created_at: row.agreed_at, paid_at: null, ...row }; sign.push(x); return { ...x }; };
  db.updateSignup = async (phone, month, p) => { const x = sign.find((k) => k.phone === phone && k.month === month && !k.paid_at); if (!x) return null; Object.assign(x, p); return { ...x }; };
  db.getSignup = async (phone, month) => sign.find((k) => k.phone === phone && k.month === month) || null;
  db.getSignupById = async (id) => sign.find((k) => k.id === id) || null;
  db.settleSignup = async (id, p) => { const x = sign.find((k) => k.id === id && !k.pay_ref); if (!x) return null; Object.assign(x, p); return { ...x }; };
  db.countSignupsSince = async (iso) => sign.filter((x) => x.created_at >= iso).length;
  db.listSignups = async () => sign.map((x) => ({ ...x }));
  db.findSignups = async (f, v) => sign.filter((x) => x[f] === v);
  db.markSignups = async (ids, at) => sign.filter((x) => ids.includes(x.id)).map((x) => Object.assign(x, at ? { paid_at: at } : { paid_at: null, pay_ref: null }));
  db.removeSignups = async (ids) => { const out = sign.filter((x) => ids.includes(x.id)); for (const o of out) sign.splice(sign.indexOf(o), 1); return out; };
  const income = [], steps = []; db.income = income; db.steps = steps; let inid = 1;
  db.listSaleCodes = async () => [...db.codes.values()].filter((x) => /^sale/.test(x.note || ''));
  db.listIncome = async () => income.map((x) => ({ ...x }));
  db.addIncome = async (r) => { income.push({ id: inid++, ...r }); };
  db.removeIncome = async (id) => { const i = income.findIndex((x) => x.id === id); if (i >= 0) income.splice(i, 1); };
  db.adminDropoff = async () => ({ started: db.users.size, setup: 0, one: 0, three: 0, seven: 0, active7: 0, kept: [] });
  db.listSteps = async (from) => steps.filter((x) => x.day >= from);
  db.bumpStep = async (step) => { const day = db.today || new Date(Date.now() + 3600000).toISOString().slice(0, 10), x = steps.find((k) => k.day === day && k.step === step); if (x) x.n++; else steps.push({ day, step, n: 1, first_at: db.nowIso || new Date().toISOString() }); };
  const seen = new Set();
  db.seen = seen;
  db.claim = async (c, field, value) => { const u = db.users.get(c); if (!u || u[field] === value) return false; u[field] = value; return true; };
  db.lockUser = async (c, nowIso, untilIso) => { const u = db.users.get(c); if (!u) return true; if (u.lock_until && u.lock_until >= nowIso) return false; u.lock_until = untilIso; return true; };
  db.unlockUser = async (c) => { const u = db.users.get(c); if (u) u.lock_until = null; };
  db.markUpdate = async (id) => { if (seen.has(id)) return false; seen.add(id); return true; };
  db.purgeSeen = async () => {};
  db.isChallengeMember = async (id, c) => db.members.some((x) => x.id === id && x.c === c);
  db.challengeBoard = async ({ challenge_id, start, end, chat }) => {
    const rows = db.members.filter((x) => x.id === challenge_id).map((x) => ({ chat_id: x.c, name: (db.users.get(x.c) || {}).name || 'Member', n: db.checkins.filter((k) => k.chat_id === x.c && k.day >= start && k.day <= end).length }));
    rows.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
    rows.forEach((r, i) => { r.rk = i + 1; });
    return rows.filter((r) => r.rk <= 10 || r.chat_id === chat);
  };
  return db;
}
export function bot() { const out = []; return { out, send: async (c, t, r, mk) => { out.push({ c, t, r, mk }); }, answer: async () => {} }; }

export function mem2() {
  const db = mem();
  const circles = [];
  db.circles = circles;
  db.countReferrals = async (c) => [...db.users.values()].filter((u) => u.referred_by === c && u.onboarded).length;
  db.createCircle = async (token, owner, name = null) => { const c = { id: circles.length + 1, token, created_by: owner, name }; circles.push(c); return { ...c }; };
  db.getCircle = async (id) => { const c = circles.find((x) => x.id === id); return c ? { ...c } : null; };
  db.saveCircle = async (id, p) => { Object.assign(circles.find((x) => x.id === id), p); };
  db.getCircleByToken = async (t) => circles.find((c) => c.token === t) || null;
  db.listCircleMembers = async (id) => [...db.users.values()].filter((u) => u.circle_id === id).map((u) => ({ chat_id: u.chat_id, name: u.name, tz: u.tz, freezes: u.freezes }));
  return db;
}
