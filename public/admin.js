/* The owner's page. Everything people typed is added as plain text, never as HTML. The server decides who may see it. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var GOALS = [1e6, 2e6, 5e6, 1e7], data = null, demo = false, turn = 0, open = {}, touched = false;
  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  function say(n) { return Math.round(n).toLocaleString('en-GB'); }
  function naira(n) { return '₦' + say(n); }
  function count(n, one, many) { return say(n) + ' ' + (n === 1 ? one : many || one + 's'); }
  function million(n) { return '₦' + (n / 1e6) + ' million'; }
  function nice(d) { return parseInt(d.slice(8), 10) + ' ' + MONTHS[+d.slice(5, 7) - 1].slice(0, 3); }
  function pct(a, b) { return b ? Math.round(100 * a / b) + '%' : ''; }
  function only(id) { ['wait', 'signin', 'page'].forEach(function (x) { $(x).hidden = x !== id; }); $('tabs').hidden = $('when').hidden = id !== 'page'; }
  function signIn(text) { data = null; $('why').textContent = text || ''; $('why').hidden = !text; only('signin'); }

  // Bars you can hover, tap or reach with the arrow keys. The line above the chart says what the chosen bar holds.
  function bars(box, rows, read, pick) {
    var max = Math.max.apply(null, rows.map(function (r) { return r.v; }).concat(rows.top || 0, 1)), all = [];
    box.textContent = '';
    function choose(i) { all.forEach(function (b, k) { b.classList.toggle('on', k === i); b.tabIndex = k === i ? 0 : -1; }); $(read).textContent = rows[i].text; }
    rows.forEach(function (r, i) {
      var b = el('button', null, r.v ? '' : 'none'), bar = el('i'); b.type = 'button'; b.setAttribute('aria-label', r.text);
      if (r.v) bar.style.height = Math.max(2, 100 * r.v / max) + '%';
      b.appendChild(bar); b.onclick = b.onfocus = b.onmouseenter = function () { choose(i); };
      b.onkeydown = function (e) { var to = { ArrowLeft: i - 1, ArrowRight: i + 1 }[e.key]; if (to != null && all[to]) { e.preventDefault(); all[to].focus(); } };
      all.push(b); box.appendChild(b);
    });
    choose(pick);
    return max;
  }

  function sales(d) {
    var s = d.sales, goal = GOALS.filter(function (g) { return g > s.total; })[0] || Math.ceil((s.total + 1) / 1e7) * 1e7, left = goal - s.total;
    $('total').textContent = naira(s.total);
    $('goalbar').firstElementChild.style.width = Math.min(100, 100 * s.total / goal) + '%';
    $('goalbar').setAttribute('aria-label', pct(s.total, goal) + ' of ' + million(goal));
    $('goaltext').textContent = naira(left) + ' to go before ' + million(goal) + '. That is ' + count(Math.ceil(left / d.plan.price), 'more reader') + ' at ' + naira(d.plan.price) + '.';
    var f = $('facts'); f.textContent = '';
    [['Today', naira(s.today)], ['Last 7 days', naira(s.week)], ['The 7 days before', naira(s.lastWeek)], [d.drop.month ? 'Paid for ' + d.drop.month : 'Paid readers', say((s.months.filter(function (m) { return m.month === d.drop.month; })[0] || { paid: 0 }).paid)]].forEach(function (r) { var v = el('div'); v.appendChild(el('dt', r[0])); v.appendChild(el('dd', r[1])); f.appendChild(v); });
    bars($('days'), s.daily.map(function (x) { return { v: x.amount, text: nice(x.day) + ': ' + (x.amount ? naira(x.amount) + (x.sales ? ' from ' + count(x.sales, 'sale') : '') : 'nothing') }; }), 'dayread', s.daily.length - 1);
    $('d0').textContent = nice(s.daily[0].day);
    var parts = ['Reading community ' + naira(s.reading)]; if (s.premium) parts.push('Premium ' + naira(s.premium)); if (s.other) parts.push('added by you ' + naira(s.other));
    $('salesnote').textContent = 'All time: ' + parts.join(', ') + '. Fees are not taken off.' + (s.estimated ? ' ' + naira(s.estimated) + ' of this is worked out from the price, because no amount was recorded.' : '') + (s.foreign ? ' ' + count(s.foreign, 'payment') + ' in another currency ' + (s.foreign === 1 ? 'is' : 'are') + ' not included.' : '');
    var u = $('recent'); u.textContent = '';
    if (!s.recent.length) u.appendChild(el('li', 'No payments yet.', 'none'));
    s.recent.forEach(function (p) { var li = el('li'); li.appendChild(el('b', p.who)); li.appendChild(el('span', p.what + ', ' + nice(p.day))); li.appendChild(el('strong', naira(p.amount))); u.appendChild(li); });
    var t = $('months').tBodies[0]; t.textContent = '';
    s.months.slice().reverse().forEach(function (m) { var r = el('tr'); [m.month, say(m.forms), say(m.paid), pct(m.paid, m.forms) || 'none yet', m.before ? m.renewed + ' of ' + m.before : 'not known', say(m.waiting), naira(m.revenue)].forEach(function (x) { r.appendChild(el('td', x)); }); t.appendChild(r); });
    if (!s.months.length) { var r = el('tr'), c = el('td', 'No signups yet.'); c.colSpan = 7; r.appendChild(c); t.appendChild(r); }
    u = $('incomes'); u.textContent = '';
    d.income.forEach(function (i) {
      var li = el('li'), b = el('button', 'Remove'); b.type = 'button'; b.setAttribute('aria-label', 'Remove ' + naira(i.amount) + ' from ' + i.source);
      li.appendChild(el('b', naira(i.amount))); li.appendChild(el('span', i.source + ', ' + nice(i.day) + ' ' + i.day.slice(0, 4))); li.appendChild(b); u.appendChild(li);
      b.onclick = function () { if (b.textContent === 'Remove') { b.textContent = 'Tap again to remove'; setTimeout(function () { b.textContent = 'Remove'; }, 4000); return; } b.disabled = true; change({ action: 'income_remove', id: i.id }, 'Removed.').catch(function () { b.disabled = false; }); };
    });
  }

  // Each step, how many reached it, and how many were lost on the way. The biggest loss is marked.
  function funnel(box, steps) {
    var worst = -1, most = 0, top = Math.max.apply(null, steps.map(function (s) { return s[1]; }).concat(1)); box.textContent = '';
    steps.forEach(function (s, i) { var lost = i ? steps[i - 1][1] - s[1] : 0; if (lost > most) { most = lost; worst = i; } });
    steps.forEach(function (s, i) {
      var li = el('li'), head = el('div'), bar = el('i'); head.appendChild(el('span', s[0])); head.appendChild(el('b', say(s[1])));
      bar.style.width = 100 * s[1] / top + '%'; li.appendChild(head); li.appendChild(bar);
      if (steps[i + 1]) { var a = s[1], b = steps[i + 1][1], lost = a - b, p = el('p', null, i + 1 === worst ? 'worst' : ''); p.appendChild(el('span', lost > 0 ? count(lost, 'person', 'people') + ' stopped here (' + pct(lost, a) + ')' + (i + 1 === worst ? '. Your biggest loss.' : '') : 'Nobody lost here')); li.appendChild(p); }
      box.appendChild(li);
    });
  }
  function people(id, rows, total, text) {
    var u = $(id), more = $(id + 'all'), show = open[id] ? rows.length : 6; u.textContent = '';
    rows.slice(0, show).forEach(function (p) {
      var li = el('li'), a = el('a', 'WhatsApp'); a.href = 'https://wa.me/' + p.phone.replace(/\D/g, '') + '?text=' + encodeURIComponent(text(p)); a.target = '_blank'; a.rel = 'noopener noreferrer'; a.setAttribute('aria-label', 'Message ' + p.name + ' on WhatsApp');
      li.appendChild(el('b', p.name)); li.appendChild(el('span', '#' + p.id + ', ' + p.phone + ', ' + nice(p.day))); li.appendChild(a); u.appendChild(li);
    });
    more.hidden = rows.length <= show; more.textContent = 'Show all ' + rows.length; more.onclick = function () { open[id] = true; people(id, rows, total, text); };
  }
  function first(p) { return String(p.name).trim().split(/\s+/)[0]; }

  function drops(d) {
    var x = d.drop, j = x.join, b = x.bot, site = 'https://www.nuurbot.app/join';
    $('joinnote').textContent = j ? 'Since ' + nice(j.since) + '. Page visits are totals with no names, and one person on two phones counts twice.' : 'Page visits start counting when the first person opens the join page after this update.';
    $('joinfun').hidden = !j;
    if (j) funnel($('joinfun'), [['Opened the join page', j.steps[0]], ['Started the form', j.steps[1]], ['Sent the form', j.steps[2]], ['Paid', j.steps[3]]]);
    $('botnote').textContent = b ? 'Everyone who has ever pressed Start.' : 'Not available until the database file has been run.'; $('botfun').hidden = !b;
    if (b) funnel($('botfun'), [['Pressed Start', b.started], ['Finished setup', b.setup], ['First check-in', b.one], ['3 check-ins', b.three], ['7 check-ins', b.seven]]);
    $('kept').textContent = !b ? '' : count(b.active7, 'member') + ' checked in during the last 7 days.' + ((b.kept || []).length ? ' Still checking in after joining: ' + b.kept.map(function (k) { return pct(k.n, k.of) + ' at ' + count(k.days, 'day'); }).join(', ') + '.' : '');

    $('unpaidt').textContent = x.unpaidCount ? count(x.unpaidCount, 'person', 'people') + ' filled in the form and did not pay' : 'Nobody is waiting to pay';
    $('unpaidn').textContent = x.unpaidCount ? naira(x.lost) + ' for ' + x.month + '. ' + (x.open && x.closes ? 'Registration closes on ' + x.closes + '.' : 'Registration for ' + x.month + ' has closed, so they cannot pay for it now.') : 'People appear here when they fill in the form and leave before paying.';
    people('unpaid', x.unpaid, x.unpaidCount, function (p) {
      return x.open ? 'As-salāmu ʿalaykum ' + first(p) + '. You filled in the form for ' + x.month + ' of the Nuur reading community, but your payment did not come through. Did something go wrong? You can finish here: ' + site + (x.closes ? '\n\nRegistration closes on ' + x.closes + ' (Lagos time).' : '')
        : 'As-salāmu ʿalaykum ' + first(p) + '. You filled in the form for ' + x.month + ' of the Nuur reading community, and registration has now closed. Would you like to hear from us when the next month opens?';
    });
    var r = x.renewals;
    $('renewn').textContent = !r ? 'Renewals show from the second month recorded here. ' + (x.month ? 'The month before ' + x.month + ' was sold on Selar, so its readers are not in the database.' : '') : r.renewed + ' of ' + r.paid + ' readers from ' + r.before + ' have renewed for ' + x.month + '.' + (r.missing.length ? ' These have not:' : '');
    people('renew', r ? r.missing : [], 0, function (p) { return 'As-salāmu ʿalaykum ' + first(p) + '. Your place in the Nuur reading community was for ' + r.before + '. ' + (x.open || x.renewing ? 'To keep it for ' + x.month + ', renew here' + (x.renewing ? ' before ' + x.renewUntil : x.closes ? ' before ' + x.closes : '') + ' (Lagos time): ' + site + (x.renewing ? '#renew' : '') : 'Would you like to hear from us when the next month opens?'); });
  }

  /* ---------- projections ---------- */
  function defaults(p) { var keep = p.renewal == null ? 60 : Math.min(95, p.renewal); return { fresh: Math.min(500, p.fresh == null ? Math.round(p.readers * (100 - keep) / 100) : p.fresh), keep: keep, price: p.price, prem: Math.min(200, p.premium) }; }
  function fill(v) { Object.keys(v).forEach(function (k) { var i = $(k); if (k === 'fresh') i.step = 1; if (k === 'keep') i.step = 1; i.value = v[k]; }); }
  // The first month worked out is the one after the last month with payments.
  function label(p, i) { var ym = p.anchor.ym.split('-').map(Number), from = p.at ? p.at - p.anchor.n : 0, k = ym[0] * 12 + ym[1] - 1 + from + i; return MONTHS[k % 12] + ' ' + Math.floor(k / 12); }
  function project() {
    var d = data, p = d.plan, v = { fresh: +$('fresh').value, keep: +$('keep').value, price: +$('price').value, prem: +$('prem').value }, total = d.sales.total, readers = p.readers, rows = [], hit = {}, i;
    $('o-fresh').textContent = say(v.fresh); $('o-keep').textContent = v.keep + '%'; $('o-price').textContent = naira(v.price); $('o-prem').textContent = say(v.prem);
    GOALS.forEach(function (g) { if (total >= g) hit[g] = 'Done'; });
    for (i = 1; i <= 120; i++) {
      readers = readers * v.keep / 100 + v.fresh; var made = readers * v.price + v.prem * p.premiumPrice; total += made;
      if (i <= 12) rows.push({ v: total, text: label(p, i) + ': ' + naira(total) + ' in total, ' + naira(made) + ' that month from ' + count(Math.round(readers), 'reader') + '.' });
      GOALS.forEach(function (g) { if (!hit[g] && total >= g) hit[g] = label(p, i); });
    }
    var goal = GOALS.filter(function (g) { return d.sales.total < g; })[0] || 1e7;
    $('answer').textContent = d.sales.total >= 1e7 ? 'You have passed ₦10 million.' : hit[goal] ? 'At this pace, you reach ' + million(goal) + ' in ' + hit[goal] + '.' : 'At this pace, you do not reach ' + million(goal) + ' in the next ten years.';
    var max = (rows.top = goal * 1.08, bars($('chart'), rows, 'planread', 11)), line = el('hr'), tag = el('span', million(goal));
    line.style.bottom = 100 * goal / max + '%'; tag.style.top = 100 - 100 * goal / max + '%'; $('chart').appendChild(line); $('chart').appendChild(tag);
    $('c0').textContent = label(p, 1); $('c1').textContent = label(p, 12);
    var t = $('miles').tBodies[0]; t.textContent = ''; GOALS.forEach(function (g) { var r = el('tr'); r.appendChild(el('td', million(g))); r.appendChild(el('td', hit[g] || 'More than ten years')); t.appendChild(r); });
    var level = v.keep < 100 ? v.fresh / (1 - v.keep / 100) : 0, each = Math.ceil(Math.max(0, 1e6 - v.prem * p.premiumPrice) / v.price);
    $('need').textContent = '₦1 million in a single month takes ' + count(each, 'paying reader') + ' at ' + naira(v.price) + (v.prem ? ', on top of your Premium sales' : '') + '. With these numbers, your community settles at about ' + count(Math.round(level), 'reader') + ' a month. ' + (level >= each ? 'You get there.' : 'You would need ' + say(Math.ceil(each * (1 - v.keep / 100))) + ' new readers each month, or more people renewing.');
  }
  function plan(d) {
    var p = d.plan;
    $('basis').textContent = (p.from ? 'It starts from ' + count(p.readers, 'reader') + ' who paid for ' + p.from + (p.fresh == null ? '. ' : ', ' + say(p.fresh) + ' of them new. ') : 'There are no paid readers on record yet, so move the sliders. ') + (p.renewal == null ? 'How many renew is not known until a second month is recorded, so 60% is a guess' + (p.fresh == null && p.readers ? ', and new readers are set to keep the community the same size' : '') + '. Change them to what you expect.' : p.renewal + '% renewed last time.');
    if (!touched) fill(defaults(p));
    project();
  }
  ['fresh', 'keep', 'price', 'prem'].forEach(function (k) { $(k).addEventListener('input', function () { touched = true; project(); }); });
  $('reset').onclick = function () { touched = false; fill(defaults(data.plan)); project(); };

  function show(d, example) {
    data = d; demo = !!example; $('sample').hidden = !demo; $('setup').hidden = !d.setup; $('out').hidden = $('again').hidden = demo; $('incomebox').hidden = demo;
    $('time').textContent = demo ? '' : 'Updated ' + new Date(d.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    only('page'); sales(d); drops(d); plan(d);
  }

  /* ---------- talking to the server ---------- */
  function ask(url, body) {
    return fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, d: d }; }); });
  }
  function load(quiet) {
    var mine = ++turn;
    return ask('/api/web?view=admin').then(function (r) {
      if (mine !== turn) return;
      if (r.status === 200 && r.d.sales) return show(r.d);
      if (r.status === 401) return signIn(data ? 'You have been signed out. Get a new link to continue.' : '');
      if (r.status === 403) return signIn('This Telegram account is not the owner’s account.');
      throw 0;
    }).catch(function () { if (mine !== turn) return; if (quiet && data) $('time').textContent = 'Could not refresh'; else signIn('The page could not load. Check your internet and try again.'); });
  }
  function change(body, done) {
    return ask('/api/web', body).then(function (r) {
      if (r.status === 422) return r.d.fields; if (r.status === 401) { signIn('You have been signed out. Get a new link to continue.'); return {}; }
      if (r.status !== 200) throw 0;
      return load(true).then(function () { $('imsg').textContent = done; });
    }).catch(function () { $('imsg').textContent = 'That did not work. Please try again.'; throw 0; });
  }
  $('income').addEventListener('submit', function (e) {
    e.preventDefault(); var b = $('addit'), ids = ['amount', 'day', 'source']; if (b.disabled) return; b.disabled = true; $('imsg').textContent = '';
    change({ action: 'income', amount: $('amount').value, day: $('day').value, source: $('source').value }, 'Added.').then(function (f) {
      var bad = null; ids.forEach(function (k) { var m = f && f[k]; $('e-' + k).textContent = m || ''; $('e-' + k).hidden = !m; if (m) { $(k).setAttribute('aria-invalid', 'true'); bad = bad || k; } else $(k).removeAttribute('aria-invalid'); });
      if (bad) $(bad).focus(); else if (!f) $('amount').value = $('source').value = '';
    }).catch(function () {}).then(function () { b.disabled = false; });
  });
  $('again').onclick = function () { var b = this; b.disabled = true; load(true).then(function () { b.disabled = false; }); };
  $('out').onclick = function () { ask('/api/web', { action: 'signout' }).then(function (r) { if (r.status !== 200) throw 0; turn++; signIn('You are signed out on this browser.'); }).catch(function () { $('time').textContent = 'Sign out did not work'; }); };
  setInterval(function () { if (data && !demo && !document.hidden && !$('incomebox').open) load(true); }, 120000);

  function example() {
    var today = new Date().toISOString().slice(0, 10), back = function (n) { return new Date(Date.parse(today) - n * 86400000).toISOString().slice(0, 10); }, N = ['Example Amina', 'Example Bilal', 'Example Khadija', 'Example Yusuf', 'Example Maryam', 'Example Idris', 'Example Safiya', 'Example Umar'];
    var ppl = N.map(function (n, i) { return { id: 40 + i, name: n, phone: '+234800000000' + i, day: back(i) }; }), S = [0, 1, 0, 2, 1, 0, 3, 2, 4, 1, 0, 2, 3, 5, 2, 1, 4, 6, 3, 2, 5, 7, 4, 6, 9, 5, 8, 12, 15, 9], paid = S.reduce(function (a, b) { return a + b; }, 0);
    show({ date: today, at: new Date().toISOString(), setup: false, income: [],
      sales: { total: paid * 3000 + 285000, estimated: 0, foreign: 0, reading: paid * 3000, premium: 0, other: 285000, today: 27000, week: 192000, lastWeek: 84000, daily: S.map(function (n, i) { return { day: back(29 - i), amount: n * 3000, sales: n }; }),
        recent: ppl.slice(0, 6).map(function (p, i) { return { day: back(i >> 2), amount: 3000, kind: 'reading', who: p.name, what: 'Month 3' }; }), months: [{ month: 'Month 3', forms: 163, paid: paid, waiting: 0, revenue: paid * 3000, before: 0, renewed: 0 }] },
      drop: { month: 'Month 3', open: true, closes: 'Thursday 31 December, 11:59 pm', join: { since: back(6), steps: [412, 188, 101, 64] }, unpaid: ppl, unpaidCount: ppl.length, lost: ppl.length * 3000, renewals: null, bot: { started: 640, setup: 498, one: 402, three: 233, seven: 141, active7: 118, kept: [{ days: 1, of: 490, n: 310 }, { days: 7, of: 420, n: 160 }] } },
      plan: { readers: paid, fresh: null, from: 'Month 3', renewal: null, price: 3000, premiumPrice: 5000, premium: 3, anchor: { n: 3, ym: '2027-01' }, at: 3 } }, true);
  }
  function start() {
    if (location.hash === '#example') return example();
    var m = /^#t=([A-Za-z0-9_-]+)$/.exec(location.hash);
    if (!m) return load();
    history.replaceState(null, '', location.pathname);
    // A used link in a browser that is already signed in still opens the page.
    ask('/api/web', { action: 'signin', token: m[1] }).then(function (r) { return load().then(function () { if (r.status === 401 && !data) signIn('That link has already been used, or it is more than 10 minutes old. Send /admin for a new one.'); }); }).catch(function () { signIn('No connection. Check your internet, then try again.'); });
  }
  addEventListener('hashchange', function () { if (/^#(t=|example$)/.test(location.hash)) start(); });
  start();
})();
