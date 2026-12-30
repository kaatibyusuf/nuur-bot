(function () {
  var root = document.documentElement;
  var btn = document.getElementById('theme');
  function dark() {
    var t = root.getAttribute('data-theme');
    return t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  function label() { if (btn) btn.setAttribute('aria-label', dark() ? 'Switch to light mode' : 'Switch to dark mode'); }
  try { var saved = localStorage.getItem('nuur-theme'); if (saved) root.setAttribute('data-theme', saved); } catch (e) {}
  label();
  if (btn) btn.addEventListener('click', function () {
    var next = dark() ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('nuur-theme', next); } catch (e) {}
    label();
  });

  var mb = document.getElementById('menu'), mn = document.getElementById('mnav');
  if (mb && mn) {
    function setMenu(open) { mn.hidden = !open; mb.setAttribute('aria-expanded', open ? 'true' : 'false'); mb.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); }
    mb.addEventListener('click', function () { setMenu(mn.hidden); });
    mn.addEventListener('click', function (e) { if (e.target.tagName === 'A') setMenu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !mn.hidden) { setMenu(false); mb.focus(); } });
  }

  function count(el) {
    var to = parseInt(el.getAttribute('data-count'), 10), n = 0;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = to; return; }
    var t = setInterval(function () { n += 1; el.textContent = n; if (n >= to) clearInterval(t); }, 70);
  }
  var items = document.querySelectorAll('.rv, .rvx');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target;
        el.classList.add('in');
        if (el.classList.contains('autoplay')) el.classList.add('play');
        el.querySelectorAll('[data-count]').forEach(count);
        io.unobserve(el);
      });
    }, { threshold: 0.2 });
    items.forEach(function (d) { io.observe(d); });
  } else {
    items.forEach(function (d) { d.classList.add('in'); if (d.classList.contains('autoplay')) d.classList.add('play'); });
  }

  (function () {
    var root = document.getElementById('reviews'); if (!root) return;
    var track = root.querySelector('.track'), ctrl = root.querySelector('.sl-ctrl'), dots = root.querySelector('.dots');
    var slides = track.querySelectorAll('.rslide'), btns = [];
    slides.forEach(function (sl, i) {
      var b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-label', 'Review ' + (i + 1));
      b.addEventListener('click', function () { go(i); }); dots.appendChild(b); btns.push(b);
    });
    function cur() {
      var mid = track.scrollLeft + track.clientWidth / 2, best = 0, d = 1e9;
      slides.forEach(function (sl, i) { var dd = Math.abs(sl.offsetLeft + sl.offsetWidth / 2 - mid); if (dd < d) { d = dd; best = i; } });
      return best;
    }
    function go(i) { i = Math.max(0, Math.min(slides.length - 1, i)); track.scrollTo({ left: slides[i].offsetLeft - (track.clientWidth - slides[i].offsetWidth) / 2 }); }
    function sync() { var c = cur(); btns.forEach(function (b, i) { b.setAttribute('aria-selected', i === c ? 'true' : 'false'); }); }
    function fit() { ctrl.hidden = track.scrollWidth <= track.clientWidth + 2; sync(); }
    root.querySelectorAll('.sl-btn').forEach(function (b) { b.addEventListener('click', function () { go(cur() + parseInt(b.getAttribute('data-dir'), 10)); }); });
    track.addEventListener('scroll', sync, { passive: true });
    track.addEventListener('keydown', function (e) { if (e.key === 'ArrowRight') { go(cur() + 1); e.preventDefault(); } if (e.key === 'ArrowLeft') { go(cur() - 1); e.preventDefault(); } });
    track.addEventListener('dragstart', function (e) { e.preventDefault(); });
    var down = false, sx = 0, sl0 = 0, moved = false;
    track.addEventListener('mousedown', function (e) { if (e.button !== 0) return; e.preventDefault(); down = true; moved = false; sx = e.pageX; sl0 = track.scrollLeft; });
    window.addEventListener('mousemove', function (e) { if (!down) return; var dx = e.pageX - sx; if (!moved && Math.abs(dx) > 4) { moved = true; track.classList.add('drag'); } if (moved) track.scrollLeft = sl0 - dx; });
    window.addEventListener('mouseup', function () { if (!down) return; down = false; if (moved) { track.classList.remove('drag'); go(cur()); } });
    window.addEventListener('resize', fit); fit();
  })();
})();
