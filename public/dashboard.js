/* Member dashboard. The sign-in key comes after the # in the link from the bot; it is swapped once for a cookie this script cannot read.
   Everything a member typed is added as plain text, never as HTML. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var BOT = 'https://t.me/NuurGrowthBot';

  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  function add(date, n) { var p = date.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10); }
  function nice(date) { var p = date.split('-').map(Number); return p[2] + ' ' + MONTHS[p[1] - 1]; }
  function gap(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }
  function n(x, one, many) { return x + ' ' + (x === 1 ? one : many || one + 's'); }
  function only(id) { ['wait', 'signin', 'dash'].forEach(function (x) { $(x).hidden = x !== id; }); }

  function signIn(message) {
    $('why').textContent = message || ''; $('why').hidden = !message;
    only('signin');
  }
  function wait(text) { $('wait').textContent = text; only('wait'); }

  function section(title) { var s = el('section'); s.appendChild(el('h2', title)); $('side').appendChild(s); return s; }
  function list(s, rows) { var u = el('ul'); rows.forEach(function (r) { var li = el('li'); li.appendChild(el('b', r[0])); if (r[1]) li.appendChild(el('span', r[1])); u.appendChild(li); }); s.appendChild(u); }
  function bar(s, pct) { var b = el('div', null, 'd-bar'), i = el('i'); i.style.width = Math.max(0, Math.min(100, pct)) + '%'; b.appendChild(i); s.appendChild(b); }

  function calendar(d) {
    var g = $('grid'), on = {}, held = {}, i, x, c, total = 0;
    g.textContent = '';
    d.days.forEach(function (y) { on[y] = 1; }); d.held.forEach(function (y) { held[y] = 1; });
    for (i = 0; i < 84; i++) {
      x = add(d.from, i); c = el('i');
      if (x > d.date) c.className = 'future';
      else { if (on[x]) { c.className = 'on'; total++; } else if (held[x]) c.className = 'held'; c.title = nice(x) + (on[x] ? ': checked in' : held[x] ? ': streak held' : ': no check-in'); }
      if (x === d.date) c.className += ' now';
      g.appendChild(c);
    }
    $('kheld').hidden = !d.held.length;
    g.setAttribute('aria-label', 'You checked in on ' + n(total, 'day') + ' in the last 12 weeks.');
  }

  function show(d, example) {
    var s = d.streak, first = String(d.name).trim().split(/\s+/)[0] || '';
    $('sample').hidden = !example; $('out').hidden = !!example;
    document.title = 'Your dashboard: Nuur';
    $('hi').textContent = 'Welcome back' + (first ? ', ' + first : '');
    $('streak').textContent = s.current ? n(s.current, 'day') + (s.current === 1 ? '' : ' in a row') : s.total ? 'Start again today.' : 'Your first day is waiting.';
    $('today').textContent = s.paused ? 'Your streak is paused until ' + nice(s.paused) + '.' : s.today ? 'You have checked in today.' : s.current ? 'You have not checked in today yet. One minute keeps it going.' : 'One minute, one priority. Check in on Telegram.';
    $('open').textContent = s.today ? 'Open Nuur' : 'Check in on Telegram';
    var f = $('facts'); f.textContent = '';
    [['Longest streak', s.longest], ['Check-ins', s.total], ['Freezes left', s.freezes]].forEach(function (r) { var v = el('div'); v.appendChild(el('dt', r[0])); v.appendChild(el('dd', String(r[1]))); f.appendChild(v); });
    calendar(d);

    var u = $('recent'); u.textContent = '';
    $('mood').textContent = d.mood ? 'Your average mood over the last 30 days is ' + d.mood.average + ' out of 5.' : ''; $('mood').hidden = !d.mood;
    if (!d.recent.length) u.appendChild(el('li', s.total ? 'No check-ins in the last 30 days. Send /checkin in Nuur to begin again.' : 'Nothing here yet. Send /checkin in Nuur and it will appear here.', 'none'));
    d.recent.forEach(function (c) {
      var li = el('li'), t = el('time', c.weekday + ' ' + parseInt(c.day.slice(8), 10)), r = { yes: 'Done', partly: 'Partly done', no: 'Not done' }[c.result];
      t.dateTime = c.day; li.appendChild(t); li.appendChild(el('p', c.priority));
      if (r) li.appendChild(el('span', r, 'r ' + c.result));
      if (c.mood) li.appendChild(el('small', 'Mood ' + c.mood + ' of 5'));
      u.appendChild(li);
    });

    $('side').textContent = '';
    var b, k;
    if (d.focus) section('This week’s focus').appendChild(el('p', d.focus));
    b = section('Goals');
    if (d.goals.active.length) list(b, d.goals.active.map(function (g) { var m = g.deadline ? gap(d.date, g.deadline) : null; return [g.title, m == null ? '' : m > 0 ? 'Due ' + nice(g.deadline) + ', ' + n(m, 'day') + ' left' : m === 0 ? 'Due today' : 'Was due ' + nice(g.deadline)]; }));
    else b.appendChild(el('p', 'No active goals. Send /addgoal in Nuur to set one.'));
    if (d.goals.done) b.appendChild(el('p', n(d.goals.done, 'goal') + ' finished so far.'));
    b = section('Reading');
    if (d.book) list(b, [[d.book.title, d.book.author + (d.book.finished ? '. Finished.' : '. This month’s book.')]]);
    else b.appendChild(el('p', 'No book chosen. Send /books in Nuur to get one each month.'));
    b.appendChild(el('p', n(d.pages.month, 'page') + ' logged this month. ' + n(d.booksRead, 'book') + ' finished with Nuur.'));
    k = d.quran.khatm;
    if (d.quran.month || k) {
      b = section('Qur’an');
      b.appendChild(el('p', n(d.quran.month, 'page') + ' this month' + (d.quran.streak ? ', ' + n(d.quran.streak, 'day') + ' in a row.' : '.')));
      if (k) { bar(b, k.pct); b.appendChild(el('p', k.state === 'done' ? 'Khatm complete: 604 pages.' : 'Khatm: ' + k.read + ' of 604 pages, ' + (k.state === 'over' ? 'planned to end ' : 'planned to finish ') + nice(k.end) + '.')); }
    }
    if (d.fasts.logged || d.fasts.next) {
      b = section('Fasting');
      if (d.fasts.next) list(b, [[d.fasts.next.kind.replace(/a day of (?=Ṣawm)/, '').replace(/^an? /, ''), 'Next: ' + nice(d.fasts.next.date) + (/^an? (Mon|Thu|day of Ṣawm)/.test(d.fasts.next.kind) ? '.' : '. Follow your local moon sighting.')]]);
      b.appendChild(el('p', n(d.fasts.logged, 'fast') + ' logged.'));
    }
    if (d.habits.length) { b = section('Habits this week'); list(b, d.habits.map(function (h) { return [h.title, h.week + ' of 7 days']; })); }
    $('plan').textContent = (d.plan.premium ? 'Premium until ' + nice(d.plan.until) + ' ' + d.plan.until.slice(0, 4) + '.' : 'Free plan.') + (d.reminder ? ' Daily reminder ' + d.reminder + '.' : '');
    $('mycard').onclick = function () { try { sessionStorage.setItem('nuur-card', first); } catch (e) { /* the card page still works */ } };
    only('dash');
  }

  function example() {
    var today = new Date().toISOString().slice(0, 10), wd = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7, from = add(today, -wd - 77), days = [], held = [add(today, -9)], i;
    var W = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], P = ['Read 10 pages before work', 'Finish the first draft', 'Call my mother', 'Revise chapter 4', 'Walk for 20 minutes', 'Plan the week', 'Clear my inbox'], R = [null, 'yes', 'yes', 'partly', 'yes', 'no', 'yes'];
    for (i = 83; i >= 0; i--) { var x = add(today, -i); if (x < from) continue; if (i < 23 ? i !== 9 : (i * 7) % 5 !== 0 && i % 11 !== 3) days.push(x); }
    show({ name: 'Amina', date: today, from: from, streak: { current: 23, longest: 23, total: days.length, today: true, freezes: 1, paused: null }, days: days, held: held,
      recent: P.map(function (p, j) { var y = add(today, -j); return { day: y, weekday: W[new Date(y + 'T00:00:00Z').getUTCDay()], mood: [4, 4, 3, 4, 5, 2, 4][j], priority: p, result: R[j] }; }),
      mood: { average: 3.8, count: 29 }, focus: 'Fewer things, finished.', goals: { active: [{ title: 'Read 24 books this year', deadline: add(today, 120) }, { title: 'Learn to swim', deadline: null }], done: 3 },
      book: { title: 'Atomic Habits', author: 'James Clear', finished: false }, booksRead: 5, pages: { month: 212, streak: 6 }, quran: { month: 64, streak: 11, khatm: { read: 180, pct: 30, end: add(today, 40), state: 'run' } },
      fasts: { logged: 14, next: null }, habits: [], plan: { premium: false, until: null }, reminder: 'at 06:00' }, true);
  }

  var turn = 0;
  function ask(options) {
    return fetch('/api/web', options).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, d: d }; }); });
  }
  function post(body) { return ask({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  function start() {
    var mine = ++turn, m = /^#t=([A-Za-z0-9_-]+)$/.exec(location.hash);
    if (location.hash === '#example') { example(); scrollTo(0, 0); return; }
    wait(m ? 'Signing you in.' : 'Opening your dashboard.');
    if (m) history.replaceState(null, '', location.pathname);
    var old = 'That link has already been used, or it is more than 10 minutes old. Get a new one and you will be back in.';
    // A used link in a browser that is already signed in should still open the dashboard.
    (m ? post({ action: 'signin', token: m[1] }).then(function (r) { return r.status === 401 ? ask() : r; }) : ask()).then(function (r) {
      if (mine !== turn) return;
      if (r.status === 200 && r.d.streak) show(r.d);
      else if (r.status === 401) signIn(m ? old : '');
      else signIn('The dashboard could not load. Please try again in a few minutes.');
    }).catch(function () { if (mine === turn) signIn('No connection. Check your internet, then try again.'); });
  }
  $('out').addEventListener('click', function () {
    var b = this; b.disabled = true;
    post({ action: 'signout' }).then(function (r) { b.disabled = false; if (r.status !== 200) throw 0; turn++; signIn('You are signed out on this browser.'); scrollTo(0, 0); }).catch(function () { b.disabled = false; b.textContent = 'Sign out did not work. Try again'; });
  });
  addEventListener('hashchange', function () { if (/^#(t=|example$)/.test(location.hash) || !location.hash) start(); });
  start();
})();
