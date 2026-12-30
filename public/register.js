/* Reading community registration. This list is the only thing to change for a new month.
   To open a month: fill in its opens and closes (Lagos time) and its price, add the next month below it with empty dates, then push.
   closes is the first moment nobody can join, so for "closes on 2 February" write 3 February at 00:00. The price here is only what the page shows.
   What people pay is the price of the product in Bachs, so change both.
   Readers who are renewing get GRACE_DAYS more after closes, but only through the /join#renew link that /renewals gives you.
   While opens is empty, the join buttons lead to the waiting list. After closes, the next month in the list takes over by itself. */
(function () {
  var GRACE_DAYS = 3;
  var ROUNDS = [
    { month: 'Month 3', opens: '2026-12-01T00:00:00+01:00', closes: '2027-01-01T00:00:00+01:00', price: '₦3,000' },
    { month: 'Month 4', opens: '2027-01-25T00:00:00+01:00', closes: '2027-02-03T00:00:00+01:00', price: '₦3,000' },
    { month: 'Month 5', opens: '', closes: '', price: '₦3,000' }
  ];
  var all = function (q) { return [].slice.call(document.querySelectorAll(q)); };
  var links = all('a[data-join]').map(function (a) { return { a: a, text: a.textContent }; });

  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function left(ms) {
    var m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
    if (d) return plural(d, 'day') + (h ? ' ' + plural(h, 'hour') : '');
    if (h) return plural(h, 'hour') + (m % 60 ? ' ' + plural(m % 60, 'minute') : '');
    return m > 0 ? plural(m, 'minute') : 'less than a minute';
  }
  // The last minute people can join, in Lagos (always one hour ahead of UTC), as "Thursday 31 December, 11:59 pm".
  function last(r, short, end) {
    var t = new Date((end || Date.parse(r.closes)) - 60000 + 3600000), h = t.getUTCHours(), m = t.getUTCMinutes();
    var D = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    var day = t.getUTCDate() + ' ' + M[t.getUTCMonth()];
    return short ? day : D[t.getUTCDay()] + ' ' + day + ', ' + (h % 12 || 12) + ':' + (m < 10 ? '0' : '') + m + ' ' + (h < 12 ? 'am' : 'pm');
  }
  function opens(r) { return r.opens ? last(r, false, Date.parse(r.opens) + 60000).split(',')[0] : ''; }
  function state() {
    var now = new Date(), renew = typeof location !== 'undefined' && location.hash === '#renew', i, r, end;
    for (i = 0; i < ROUNDS.length; i++) {
      r = ROUNDS[i]; end = Date.parse(r.closes) + GRACE_DAYS * 86400000;
      if (renew && r.opens && r.closes && now >= new Date(r.closes) && now < end) return { round: r, open: true, renewUntil: end };
      if (r.closes && now >= new Date(r.closes)) continue;
      return { round: r, open: !!r.opens && now >= new Date(r.opens) };
    }
    return { round: null, open: false };
  }
  function show() {
    var s = state(), r = s.round;
    links.forEach(function (l) {
      var a = l.a;
      if (!r) { a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); a.classList.add('off'); a.textContent = 'Registration closed'; return; }
      a.setAttribute('href', '/join');
      a.textContent = s.open ? l.text : 'Join the waiting list';
    });
    all('[data-reg]').forEach(function (n) {
      n.innerHTML = !r ? 'Registration has closed. You can join when the next month opens.'
        : !s.open ? 'Registration for ' + r.month + (r.opens ? ' opens on <b>' + opens(r) + '</b>. ' : ' is not open yet. ') + 'Join the waiting list and you will hear from us on WhatsApp when it opens.'
        : s.renewUntil ? 'You can renew for ' + r.month + ' until <b>' + last(r, false, s.renewUntil) + '</b> (Lagos time). <span class="left">' + left(s.renewUntil - new Date()) + ' left</span>'
        : r.closes ? 'Registration for ' + r.month + ' closes on <b>' + last(r) + '</b> (Lagos time). <span class="left">' + left(new Date(r.closes) - new Date()) + ' left</span>'
        : 'Registration for ' + r.month + ' is open.';
    });
    all('[data-reg-open]').forEach(function (n) { n.hidden = !s.open; });
    if (r) { all('[data-reg-month]').forEach(function (n) { n.textContent = r.month; }); all('[data-reg-price]').forEach(function (n) { n.textContent = r.price; }); }
    all('[data-reg-mid]').forEach(function (n) { if (r && !(s.open && r.closes)) n.textContent = s.open ? 'Yes, while registration for ' + r.month + ' is open.' : 'Registration for ' + r.month + (r.opens ? ' opens on ' + opens(r) + '.' : ' is not open yet.') + ' Join the waiting list and you will hear from us when it opens.'; else if (r) n.textContent = 'Registration for ' + r.month + ' closes on ' + last(r) + ', Lagos time. After that, you can join when registration opens for the next month.'; });
  }
  // Used by the reader cards and the /join page.
  var first = state();
  window.NUUR_REG = { month: first.round && first.round.month, short: first.round && first.round.closes ? 'Closes ' + last(first.round, true) : 'Open now', open: function () { return state().open; }, state: state };
  show();
  setInterval(show, 15000);
})();
