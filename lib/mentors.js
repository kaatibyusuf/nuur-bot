import { localParts, addDays } from './util.js';

const isPrem = (u, now) => !!(u && u.plan_until && new Date(u.plan_until) > now);
const argOf = (text) => { const i = text.search(/\s/); return i < 0 ? '' : text.slice(i + 1).trim(); };
export const TOPICS = [['faith', 'Faith and habits'], ['study', 'Study'], ['business', 'Business and career'], ['marriage', 'Marriage and family'], ['other', 'Something else']];
export const topicLabel = (k) => (TOPICS.find((t) => t[0] === k) || [k, 'Something else'])[1];
const TOPIC_ROWS = (prefix) => [...TOPICS.map(([k, l]) => [[l, `${prefix}:${k}`]])];
const validTopic = (k) => TOPICS.some((t) => t[0] === k);
const isAdmin = (chat, d) => !!d.admin && chat === d.admin;
export const NUDGE_HOURS = 48;
export const QUESTION_EXPIRE_DAYS = 7;
export const SESSION_REROUTE_DAYS = 5;
export const ADMIN_SESSION_CAP = 10;
const hoursSince = (iso, now) => (now.getTime() - new Date(iso).getTime()) / 3600000;
const clip = (s, n) => (String(s).length > n ? String(s).slice(0, n - 3) + '...' : String(s));

async function mentorFor(chat, d) {
  const m = await d.db.getMentor(chat);
  return m && m.active !== false ? m : null;
}

/* ---------- routing ---------- */
// Picks the mentor for a topic with room left today (questions) or this month (sessions). The admin is the fallback.
export async function pickMentor(d, { topic, kind, day, ym, exclude = [] }) {
  const all = (await d.db.listMentors()).filter((m) => m.active !== false && !exclude.includes(m.chat_id) && ((m.topics || []).includes(topic) || (m.topics || []).includes('all')));
  let best = null;
  for (const m of all) {
    const used = kind === 'q' ? await d.db.countQuestionsOn(m.chat_id, day) : await d.db.countSessions({ mentor_id: m.chat_id, ym });
    const cap = kind === 'q' ? (m.daily_cap ?? 5) : (m.session_cap ?? 4);
    if (used < cap && (!best || used < best.used)) best = { chat_id: m.chat_id, used };
  }
  if (best) return best.chat_id;
  if (d.admin && !exclude.includes(d.admin)) {
    if (kind === 'q') return d.admin;
    if ((await d.db.countSessions({ mentor_id: d.admin, ym })) < ADMIN_SESSION_CAP) return d.admin;
  }
  return null;
}

/* ---------- questions (premium member side) ---------- */
export async function beginAsk(chat, user, text, d) {
  const { date } = localParts(user.tz, d.now);
  if (!d.admin && !(await d.db.listMentors()).length) return d.tg.send(chat, 'The mentor line is not set up yet.');
  if (user.last_ask === date) return d.tg.send(chat, 'You have already asked today. Please try again tomorrow.');
  const arg = argOf(text);
  await d.db.saveUser(chat, { state: 'ask_topic', ctx: { q: arg ? arg.slice(0, 1500) : null } });
  return d.tg.send(chat, 'What is your question about?', TOPIC_ROWS('at'));
}
export async function askTopic(chat, user, topic, d) {
  if (user.state !== 'ask_topic' || !validTopic(topic)) return d.tg.send(chat, 'That step has ended. Send /ask to start again.');
  const q = user.ctx && user.ctx.q;
  if (q) return sendAsk(chat, user, q, topic, d);
  await d.db.saveUser(chat, { state: 'ask', ctx: { topic } });
  return d.tg.send(chat, `Topic: ${topicLabel(topic)}.\n\nType your question in one message. I will pass it to a mentor.`);
}
export async function sendAsk(chat, user, q, topic, d) {
  const { date } = localParts(user.tz, d.now);
  topic = validTopic(topic) ? topic : 'other';
  const mentor = await pickMentor(d, { topic, kind: 'q', day: date });
  if (!mentor) { await d.db.saveUser(chat, { state: 'idle', ctx: {} }); return d.tg.send(chat, 'The mentors for this topic have reached their limit for today. Please try again tomorrow. This did not use up your question.'); }
  const row = await d.db.addQuestion({ member_id: chat, mentor_id: mentor, topic, text: q.slice(0, 1500), asked_day: date, status: 'open', asked_at: d.now.toISOString() });
  const body = `Question from ${user.name || 'a member'}\nChat: ${chat}\nTopic: ${topicLabel(topic)}\nQ#${row.id}\n\n${q.slice(0, 1500)}\n\nReply to this message to answer, or send /answer ${row.id} your reply.`;
  try { await d.tg.send(mentor, body); }
  catch (e) {
    if (!d.admin || mentor === d.admin) { await d.db.saveQuestion(row.id, { status: 'expired' }); await d.db.saveUser(chat, { state: 'idle', ctx: {} }); return d.tg.send(chat, 'I could not reach a mentor just now. Please try again later. This did not use up your question.'); }
    await d.db.saveQuestion(row.id, { mentor_id: d.admin });
    await d.tg.send(d.admin, body);
  }
  await d.db.saveUser(chat, { state: 'idle', ctx: {}, last_ask: date });
  return d.tg.send(chat, `Sent to a mentor for ${topicLabel(topic)}. You will receive the answer here.`);
}

/* ---------- answering (mentor side) ---------- */
async function answerQuestion(chat, id, text, d) {
  const q = await d.db.getQuestion(id);
  if (!q || (q.mentor_id !== chat && !isAdmin(chat, d))) return { ok: false, why: 'I could not find that question for you.' };
  if (q.status !== 'open') return { ok: false, why: 'That question was already answered or has ended. Your message was not sent.' };
  await d.tg.send(q.member_id, `Mentor reply:\n\n${text}`);
  await d.db.saveQuestion(id, { status: 'answered', answered_at: d.now.toISOString() });
  return { ok: true };
}

// A reply to one of our relayed messages. Returns true when handled.
export async function mentorReply(chat, text, replyText, d) {
  if (!replyText) return false;
  const qm = /Q#(\d+)/.exec(replyText), sm = /S#(\d+)/.exec(replyText), cm = /Chat: (\d+)/.exec(replyText);
  if (!qm && !sm && !(cm && isAdmin(chat, d))) return false;
  if (!isAdmin(chat, d) && !(await mentorFor(chat, d))) return false;
  if (qm) {
    const r = await answerQuestion(chat, +qm[1], text, d);
    await d.tg.send(chat, r.ok ? 'Sent.' : r.why);
    return true;
  }
  if (sm) {
    const s = await d.db.getSession(+sm[1]);
    if (!s || (s.mentor_id !== chat && !isAdmin(chat, d))) { await d.tg.send(chat, 'I could not find that session for you.'); return true; }
    await d.tg.send(s.member_id, `Message about your mentor session:\n\n${text}`);
    await d.tg.send(chat, 'Sent.');
    return true;
  }
  await d.tg.send(+cm[1], `Mentor reply:\n\n${text}`);
  await d.tg.send(chat, 'Sent.');
  return true;
}

/* ---------- sessions (premium member side) ---------- */
export async function beginSession(chat, user, d) {
  const { date } = localParts(user.tz, d.now);
  if (!d.admin && !(await d.db.listMentors()).length) return d.tg.send(chat, 'Mentor sessions are not set up yet.');
  const ym = date.slice(0, 7);
  if ((await d.db.countSessions({ member_id: chat, ym })) > 0) return d.tg.send(chat, 'You have already requested your session for this month. A new one opens on the 1st.');
  await d.db.saveUser(chat, { state: 'session_topic', ctx: {} });
  return d.tg.send(chat, 'Your premium includes one 1:1 session with a mentor each month. What would you like to talk about?', TOPIC_ROWS('st'));
}
export async function sessionTopic(chat, user, topic, d) {
  if (user.state !== 'session_topic' || !validTopic(topic)) return d.tg.send(chat, 'That step has ended. Send /session to start again.');
  await d.db.saveUser(chat, { state: 'session_note', ctx: { topic } });
  return d.tg.send(chat, `Topic: ${topicLabel(topic)}.\n\nIn one line, what do you want to talk about? Or type skip.`);
}
export async function createSession(chat, user, note, d) {
  const { date } = localParts(user.tz, d.now);
  const topic = user.ctx && validTopic(user.ctx.topic) ? user.ctx.topic : 'other';
  const ym = date.slice(0, 7);
  if ((await d.db.countSessions({ member_id: chat, ym })) > 0) { await d.db.saveUser(chat, { state: 'idle', ctx: {} }); return d.tg.send(chat, 'You have already requested your session for this month.'); }
  const clean = ['skip', 'none', 'no'].includes(note.toLowerCase()) ? '' : note.replace(/\s+/g, ' ').slice(0, 300);
  const s = await d.db.addSession({ member_id: chat, mentor_id: null, topic, note: clean, ym, status: 'waiting', declined_by: [], requested_at: d.now.toISOString(), nudged: false, contact_shared: false });
  await d.db.saveUser(chat, { state: 'idle', ctx: {} });
  const placed = await assignSession(s, user, d);
  return d.tg.send(chat, placed
    ? 'Your session request has gone to a mentor. I will tell you here as soon as they answer.'
    : 'The mentors are fully booked right now. Your request is saved and I will pass it on as soon as a slot opens.');
}
async function assignSession(s, member, d) {
  const ym = localParts('Africa/Lagos', d.now).date.slice(0, 7);
  const mentor = await pickMentor(d, { topic: s.topic, kind: 's', ym, exclude: s.declined_by || [] });
  if (!mentor) { await d.db.saveSession(s.id, { status: 'waiting', mentor_id: null }); return false; }
  const body = `Session request S#${s.id}\nFrom ${member.name || 'a member'}\nChat: ${s.member_id}\nTopic: ${topicLabel(s.topic)}${s.note ? `\nAbout: ${s.note}` : ''}\n\nAccept: /accept ${s.id}\nDecline: /decline ${s.id}`;
  try { await d.tg.send(mentor, body); }
  catch { await d.db.saveSession(s.id, { declined_by: [...(s.declined_by || []), mentor], status: 'waiting', mentor_id: null }); return false; }
  await d.db.saveSession(s.id, { status: 'requested', mentor_id: mentor, ym, requested_at: d.now.toISOString(), nudged: false });
  return true;
}
export async function sessionContactStart(chat, user, d) {
  const s = await d.db.findSessionNeedingContact(chat);
  if (!s) return d.tg.send(chat, 'You have no accepted session waiting for your contact details.');
  await d.db.saveUser(chat, { state: 'session_contact', ctx: { sid: s.id } });
  return d.tg.send(chat, 'Reply with the best way for your mentor to reach you, such as your Telegram username or a WhatsApp number. It goes only to your mentor.');
}
export async function sessionContact(chat, user, text, d) {
  const sid = user.ctx && user.ctx.sid;
  const s = sid ? await d.db.getSession(sid) : null;
  await d.db.saveUser(chat, { state: 'idle', ctx: {} });
  if (!s || s.member_id !== chat || s.status !== 'accepted') return d.tg.send(chat, 'That step has ended. Send /session to see where things stand.');
  try { await d.tg.send(s.mentor_id, `Contact for S#${s.id} from ${user.name || 'the member'}: ${text.slice(0, 200)}\n\nPlease reach out within 3 days and agree a time. Send /done ${s.id} afterwards.`); }
  catch { return d.tg.send(chat, 'I could not reach your mentor just now. Send /contact to try again.'); }
  await d.db.saveSession(s.id, { contact_shared: true });
  return d.tg.send(chat, 'Sent to your mentor. They will contact you to agree a time.');
}
export async function sessionStatus(chat, user, d) {
  const { date } = localParts(user.tz, d.now);
  const s = await d.db.getLatestSession(chat);
  if (!s || s.ym !== date.slice(0, 7)) return beginSession(chat, user, d);
  const label = { waiting: 'waiting for a free mentor', requested: 'sent to a mentor, waiting for their answer', accepted: s.contact_shared ? 'accepted, your mentor will contact you' : 'accepted, send /contact so your mentor can reach you', done: 'completed', declined: 'not taken up' }[s.status] || s.status;
  return d.tg.send(chat, `This month's session (${topicLabel(s.topic)}): ${label}.`);
}

/* ---------- mentor commands ---------- */
const MENTOR_CMDS = new Set(['/inbox', '/answer', '/accept', '/decline', '/done']);
export async function mentorCommand(cmd, text, chat, d) {
  if (!MENTOR_CMDS.has(cmd)) return false;
  if (!isAdmin(chat, d) && !(await mentorFor(chat, d))) return false;
  const arg = argOf(text);
  switch (cmd) {
    case '/inbox': {
      const qs = (await d.db.listOpenQuestions()).filter((q) => q.mentor_id === chat);
      const ss = (await d.db.listSessionsByStatus(['requested', 'accepted'])).filter((s) => s.mentor_id === chat);
      if (!qs.length && !ss.length) { await d.tg.send(chat, 'Nothing is waiting for you.'); return true; }
      const lines = [...qs.map((q) => `Q#${q.id} (${topicLabel(q.topic)}): ${clip(q.text, 100)}\n/answer ${q.id} your reply`), ...ss.map((s) => `S#${s.id} (${topicLabel(s.topic)}): ${s.status === 'requested' ? `/accept ${s.id} or /decline ${s.id}` : `accepted, /done ${s.id} when finished`}`)];
      await d.tg.send(chat, lines.join('\n\n'));
      return true;
    }
    case '/answer': {
      const m = /^(\d+)\s+([\s\S]+)$/.exec(arg);
      if (!m) { await d.tg.send(chat, 'Usage: /answer NUMBER your reply, for example /answer 12 Start with one small habit.'); return true; }
      const r = await answerQuestion(chat, +m[1], m[2].trim(), d);
      await d.tg.send(chat, r.ok ? 'Sent.' : r.why);
      return true;
    }
    case '/accept': case '/decline': case '/done': {
      const s = /^\d+$/.test(arg) ? await d.db.getSession(+arg) : null;
      if (!s || (s.mentor_id !== chat && !isAdmin(chat, d))) { await d.tg.send(chat, `Usage: ${cmd} NUMBER. I could not find that session for you.`); return true; }
      const member = await d.db.getUser(s.member_id);
      if (cmd === '/accept') {
        if (s.status !== 'requested') { await d.tg.send(chat, 'That request is no longer waiting.'); return true; }
        await d.db.saveSession(s.id, { status: 'accepted' });
        await d.tg.send(chat, `Accepted. I have asked ${member && member.name ? member.name : 'the member'} how to reach them. You will get their contact here. Send /done ${s.id} after the session.`);
        await d.tg.send(s.member_id, 'A mentor has accepted your session request. Send /contact and tell me how they should reach you, such as your Telegram username or a WhatsApp number. It goes only to your mentor.').catch(() => {});
        if (member && member.state === 'idle') await d.db.saveUser(s.member_id, { state: 'session_contact', ctx: { sid: s.id } });
        return true;
      }
      if (cmd === '/decline') {
        if (s.status !== 'requested') { await d.tg.send(chat, 'That request is no longer waiting.'); return true; }
        const s2 = { ...s, declined_by: [...(s.declined_by || []), chat] };
        await d.db.saveSession(s.id, { declined_by: s2.declined_by, mentor_id: null, status: 'waiting' });
        await assignSession(s2, member || {}, d);
        await d.tg.send(chat, 'Declined. I will find another mentor.');
        return true;
      }
      if (s.status !== 'accepted') { await d.tg.send(chat, 'Only an accepted session can be marked done.'); return true; }
      await d.db.saveSession(s.id, { status: 'done' });
      await d.tg.send(chat, 'Marked done. Thank you.');
      await d.tg.send(s.member_id, 'Your mentor session is marked complete. Keep checking in each day, and send /session next month for your next one.').catch(() => {});
      return true;
    }
  }
  return false;
}

/* ---------- admin: manage mentors ---------- */
export async function mentorAdmin(cmd, text, chat, d) {
  if (!['/addmentor', '/removementor', '/mentors', '/mentorcap'].includes(cmd) || !isAdmin(chat, d)) return false;
  const arg = argOf(text);
  const topicsHelp = `Topics: ${TOPICS.map((t) => t[0]).join(', ')}, or all.`;
  if (cmd === '/addmentor') {
    const m = /^(\d+)\s+(\S+)$/.exec(arg);
    const topics = m ? [...new Set(m[2].toLowerCase().split(',').filter(Boolean))] : [];
    if (!m || !topics.length || topics.some((t) => t !== 'all' && !validTopic(t))) { await d.tg.send(chat, `Usage: /addmentor CHAT_ID topic1,topic2\n${topicsHelp}\nThe mentor must send /start to Nuur first.`); return true; }
    const u = await d.db.getUser(+m[1]);
    if (!u) { await d.tg.send(chat, 'That person has not started Nuur yet. Ask them to send /start to the bot, then try again.'); return true; }
    const old = await d.db.getMentor(+m[1]);
    await d.db.saveMentor(+m[1], { name: u.name || null, topics, active: true, ...(old ? {} : { daily_cap: 5, session_cap: 4 }) });
    await d.tg.send(chat, `Mentor added: ${u.name || m[1]} for ${topics.join(', ')}. Limits: 5 questions a day, 4 sessions a month. Change with /mentorcap ${m[1]} DAILY MONTHLY.`);
    await d.tg.send(+m[1], `You are now a Nuur mentor for ${topics.join(', ')}. Members' questions arrive here. Reply to a question message to answer it, or use /answer NUMBER your reply. /inbox shows what is waiting. Session requests come with /accept and /decline.`).catch(() => {});
    return true;
  }
  if (cmd === '/removementor') {
    const mt = /^\d+$/.test(arg) ? await d.db.getMentor(+arg) : null;
    if (!mt) { await d.tg.send(chat, 'Usage: /removementor CHAT_ID. That mentor was not found.'); return true; }
    await d.db.saveMentor(mt.chat_id, { active: false });
    await d.tg.send(chat, `${mt.name || mt.chat_id} is no longer a mentor. Their open items stay with them until answered or reassigned.`);
    return true;
  }
  if (cmd === '/mentorcap') {
    const m = /^(\d+)\s+(\d+)\s+(\d+)$/.exec(arg);
    const mt = m ? await d.db.getMentor(+m[1]) : null;
    if (!mt || +m[2] > 50 || +m[3] > 50) { await d.tg.send(chat, 'Usage: /mentorcap CHAT_ID DAILY_QUESTIONS MONTHLY_SESSIONS, for example /mentorcap 12345 5 4.'); return true; }
    await d.db.saveMentor(mt.chat_id, { daily_cap: +m[2], session_cap: +m[3] });
    await d.tg.send(chat, `Limits for ${mt.name || mt.chat_id}: ${m[2]} questions a day, ${m[3]} sessions a month.`);
    return true;
  }
  const ms = await d.db.listMentors();
  const { date } = localParts('Africa/Lagos', d.now);
  const lines = [];
  for (const mt of ms) lines.push(`${mt.name || mt.chat_id} (${mt.chat_id}) ${mt.active === false ? '[off]' : ''}: ${(mt.topics || []).join(', ')}. Today ${await d.db.countQuestionsOn(mt.chat_id, date)}/${mt.daily_cap ?? 5} questions, this month ${await d.db.countSessions({ mentor_id: mt.chat_id, ym: date.slice(0, 7) })}/${mt.session_cap ?? 4} sessions`);
  await d.tg.send(chat, ms.length ? lines.join('\n') : `No mentors yet. You answer everything yourself.\n/addmentor CHAT_ID topic1,topic2\n${topicsHelp}`);
  return true;
}

/* ---------- scheduled: nudges, expiry, waiting sessions ---------- */
export async function runMentorChecks(d) {
  const { db, tg, now } = d;
  let acted = 0;
  const open = await db.listOpenQuestions();
  for (const q of open) {
    const h = hoursSince(q.asked_at, now);
    try {
      if (h >= QUESTION_EXPIRE_DAYS * 24) {
        await db.saveQuestion(q.id, { status: 'expired' });
        await db.saveUser(q.member_id, { last_ask: null });
        await tg.send(q.member_id, 'Your question was not answered in time, which is on us. You can ask again now with /ask.').catch(() => {});
        if (d.admin) await tg.send(d.admin, `Question Q#${q.id} went unanswered for ${QUESTION_EXPIRE_DAYS} days and was closed.`).catch(() => {});
        acted++;
      } else if (h >= NUDGE_HOURS && !q.nudged) {
        await db.saveQuestion(q.id, { nudged: true });
        await tg.send(q.mentor_id, `Still waiting: Q#${q.id} (${topicLabel(q.topic)}), asked ${Math.floor(h / 24)} days ago. Reply to the original message, or send /answer ${q.id} your reply.`).catch(() => {});
        if (d.admin && q.mentor_id !== d.admin) await tg.send(d.admin, `Q#${q.id} has had no answer for ${Math.floor(h)} hours.`).catch(() => {});
        acted++;
      }
    } catch { /* keep going */ }
  }
  const sess = await db.listSessionsByStatus(['requested', 'waiting']);
  for (const s of sess.slice(0, 40)) {
    try {
      const member = await db.getUser(s.member_id);
      if (s.status === 'waiting') { if (await assignSession(s, member || {}, d)) { acted++; await tg.send(s.member_id, 'A mentor slot opened and your session request has gone to a mentor.').catch(() => {}); } continue; }
      const h = hoursSince(s.requested_at, now);
      if (h >= SESSION_REROUTE_DAYS * 24) {
        const s2 = { ...s, declined_by: [...(s.declined_by || []), s.mentor_id] };
        await db.saveSession(s.id, { declined_by: s2.declined_by, mentor_id: null, status: 'waiting' });
        await assignSession(s2, member || {}, d);
        acted++;
      } else if (h >= NUDGE_HOURS && !s.nudged) {
        await db.saveSession(s.id, { nudged: true });
        await tg.send(s.mentor_id, `Still waiting: session request S#${s.id}. Send /accept ${s.id} or /decline ${s.id}.`).catch(() => {});
        acted++;
      }
    } catch { /* keep going */ }
  }
  acted += await capacityAlert(d);
  return acted;
}

/* ---------- capacity: see the shortage before members feel it ---------- */
export async function capacityReport(d) {
  const { date } = localParts('Africa/Lagos', d.now);
  const ym = date.slice(0, 7);
  const ms = (await d.db.listMentors()).filter((m) => m.active !== false);
  const r = { mentors: ms.length, qUsed: 0, qCap: 0, sUsed: 0, sCap: 0, waiting: 0, oldestWaitingHours: 0, openQ: 0 };
  for (const m of ms) {
    r.qUsed += await d.db.countQuestionsOn(m.chat_id, date); r.qCap += m.daily_cap ?? 5;
    r.sUsed += await d.db.countSessions({ mentor_id: m.chat_id, ym }); r.sCap += m.session_cap ?? 4;
  }
  if (d.admin && !ms.some((m) => m.chat_id === d.admin)) {
    r.qUsed += await d.db.countQuestionsOn(d.admin, date);
    r.sUsed += await d.db.countSessions({ mentor_id: d.admin, ym });
    r.sCap += ADMIN_SESSION_CAP;
  }
  const waiting = await d.db.listSessionsByStatus(['waiting']);
  r.waiting = waiting.length;
  for (const s of waiting) r.oldestWaitingHours = Math.max(r.oldestWaitingHours, hoursSince(s.requested_at, d.now));
  r.openQ = (await d.db.listOpenQuestions()).length;
  return r;
}
export function capacityText(c, premium) {
  const lines = ['Mentors', `Active mentors: ${c.mentors}${c.mentors ? '' : ' (you answer everything)'}`,
    `Questions today: ${c.qUsed}${c.qCap ? ` of ${c.qCap} mentor slots` : ''}, open now: ${c.openQ}`,
    `Sessions this month: ${c.sUsed} of ${c.sCap} slots, waiting for a slot: ${c.waiting}`];
  if (premium > 0 && c.sCap > 0) lines.push(`Premium members: ${premium}. Session slots cover ${Math.min(100, Math.round((100 * c.sCap) / premium))}% of them if all asked.`);
  return lines.join('\n');
}
// Tells the admin once a day (from 09:00 Lagos) when mentors are close to full or a request has waited 3 days.
export async function capacityAlert(d) {
  if (!d.admin) return 0;
  const { date, hm } = localParts('Africa/Lagos', d.now);
  if (hm < '09:00') return 0;
  const c = await capacityReport(d);
  const full = (c.sCap > 0 && c.sUsed / c.sCap >= 0.8) || (c.qCap > 0 && c.qUsed / c.qCap >= 0.8);
  const stuck = c.waiting > 0 && c.oldestWaitingHours >= 72;
  if (!full && !stuck) return 0;
  if (!(await d.db.claim(d.admin, 'last_capacity_alert', date))) return 0;
  await d.tg.send(d.admin, `Mentor capacity needs attention.\n\n${capacityText(c, 0)}\n\nAdd mentors with /addmentor CHAT_ID topics, or raise limits with /mentorcap.`).catch(() => {});
  return 1;
}
