// Reviews and book notes that readers chose to share in the Nuur app and that Nuur has approved. Nothing is shown until there is at least one.
(function () {
  var box = document.getElementById('appwall');
  if (!box || !window.fetch) return;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  fetch('/api/web?view=wall').then(function (r) { return r.ok ? r.json() : { posts: [] }; }).then(function (d) {
    d.posts.forEach(function (p) {
      var f = el('figure'), m = el('div', 'qm', '\u201C'), q = el('blockquote', '', p.body), w = el('div', 'who');
      m.setAttribute('aria-hidden', 'true'); q.style.whiteSpace = 'pre-line';
      w.appendChild(el('b', '', p.name)); if (p.book) w.appendChild(document.createTextNode(' on ' + p.book));
      f.appendChild(m); f.appendChild(q); f.appendChild(w);
      if (p.link && /^https:\/\/([a-z0-9-]+\.)?medium\.com\//.test(p.link)) { var a = el('a', '', 'Read the full article on Medium'); a.href = p.link; a.rel = 'noopener nofollow'; f.appendChild(a); }
      box.appendChild(f);
    });
    if (d.posts.length) document.getElementById('fromapp').hidden = false;
  }).catch(function () {});
})();
