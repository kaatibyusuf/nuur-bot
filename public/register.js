/* Reading community registration. For a new month, change MONTH, CLOSES and the short label here, and the date in the notes on
   index.html, reading.html and readers.html. After CLOSES every join button switches itself off. */
(function () {
  var MONTH = 'Month 3';
  var CLOSES = new Date('2027-01-01T00:00:00+01:00'); // the end of 31 December 2026, Lagos time
  window.NUUR_REG = { month: MONTH, short: 'Closes 31 December', open: function () { return new Date() < CLOSES; } }; // used on the reader cards
  var links = [].slice.call(document.querySelectorAll('a[href*="selar.com/11p506245t"]'));
  var notes = [].slice.call(document.querySelectorAll('[data-reg]'));
  var original = notes.map(function (n) { return n.innerHTML; });
  var timer;

  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function left(ms) {
    var m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
    if (d) return plural(d, 'day') + (h ? ' ' + plural(h, 'hour') : '');
    if (h) return plural(h, 'hour') + (m % 60 ? ' ' + plural(m % 60, 'minute') : '');
    return m > 0 ? plural(m, 'minute') : 'less than a minute';
  }
  function close() {
    links.forEach(function (a) {
      a.removeAttribute('href');
      a.setAttribute('aria-disabled', 'true');
      a.classList.add('off');
      a.textContent = 'Registration closed';
    });
    notes.forEach(function (n) { n.classList.add('shut'); n.innerHTML = 'Registration for ' + MONTH + ' has closed. You can join when the next month opens.'; });
    [].forEach.call(document.querySelectorAll('[data-reg-open]'), function (n) { n.hidden = true; });
    clearInterval(timer);
  }
  function tick() {
    var ms = CLOSES - new Date();
    if (ms <= 0) return close();
    notes.forEach(function (n, i) { n.innerHTML = original[i] + ' <span class="left">' + left(ms) + ' left</span>'; });
  }
  tick();
  if (new Date() < CLOSES) timer = setInterval(tick, 15000);
})();
