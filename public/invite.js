/* "Make your card": a picture a reader can share. Everything happens on the reader's own phone; nothing is uploaded.
   The QR code opens https://nuurbot.app/reading#join. It is stored as a fixed pattern, so no outside library is needed. */
(function () {
  var W = 1080, H = 1920, URL_TEXT = 'nuurbot.app/reading';
  var QR = ["11111110101010011011101111111", "10000010111001000111101000001", "10111010100111010001001011101", "10111010101011010011101011101", "10111010110101011001001011101", "10000010011101010001101000001", "11111110101010101010101111111", "00000000101111101111100000000", "01101011010010100100101011111", "10011000110010111100111001001", "01110011000000110110100110111", "10010100101110001100111000010", "00111010001011000101001101000", "10101101100010001000111100001", "01110111110011011110101100111", "01011001001010001100100100000", "11000010101001001101111001001", "00001001000010110100111001011", "10110010011000101110010000111", "01111001001011101101001101010", "10010011001111111101111110001", "00000000111111000001100010011", "11111110111111001101101010111", "10000010010011111110100010011", "10111010111000101100111111010", "10111010001101001000110010111", "10111010111001100101000111001", "10000010110010010111100100010", "11111110010000010101101011011"];
  var THEMES = {
    navy: { bg: '#0E1A2B', ink: '#FFFFFF', soft: '#C8D2DE', hi: '#F6CB5B', ring: '#F6CB5B', hill1: '#1B2F4A', hill2: '#12706A', foot: '#FFFFFF', mark: '#FFF3D1', pill: '#F6CB5B', pillInk: '#0E1A2B' },
    gold: { bg: '#F6CB5B', ink: '#0E1A2B', soft: '#3B3A2C', hi: '#0B5C56', ring: '#0E1A2B', hill1: '#F0A92A', hill2: '#0E1A2B', foot: '#FFFFFF', mark: '#0E1A2B', pill: '#0E1A2B', pillInk: '#F6CB5B' },
    teal: { bg: '#12706A', ink: '#FFFFFF', soft: '#D6EAE7', hi: '#F6CB5B', ring: '#F6CB5B', hill1: '#0E5953', hill2: '#0E1A2B', foot: '#FFFFFF', mark: '#FFF3D1', pill: '#F6CB5B', pillInk: '#0E1A2B' }
  };
  // [text, highlighted?] pieces, one list per line
  var LINES = {
    daily: [[['I read', 0]], [['every day.', 1]], [['Do you?', 0]]],
    alone: [[['I don’t read', 0]], [['alone', 1], ['anymore.', 0]], [['Join me.', 1]]],
    january: [[['I’m reading', 0]], [['in January.', 1]], [['Are you?', 0]]]
  };
  var $ = function (id) { return document.getElementById(id); };
  var st = { name: '', line: '', theme: 'navy', words: 'daily', img: null, zoom: 1, x: 0, y: 0 };
  var out = $('card'), crop = $('crop'), blob = null, url = null, timer = null, job = 0;

  function f(w, s) { return w + ' ' + s + 'px Lexend, system-ui, sans-serif'; }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function fit(c, text, weight, size, max, min) { do { c.font = f(weight, size); if (c.measureText(text).width <= max) return size; size -= 2; } while (size > min); return size; }
  function cut(c, text, max) { if (c.measureText(text).width <= max) return text; while (text.length > 1 && c.measureText(text + '…').width > max) text = text.slice(0, -1); return text.trim() + '…'; }
  function wrap(c, text, max) { var out = [], cur = ''; text.split(' ').forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (cur && c.measureText(t).width > max) { out.push(cur); cur = w; } else cur = t; }); out.push(cur); return out; }

  function wordmark(c, x, y, h, col) {
    c.save(); c.translate(x, y); c.scale(h / 148, h / 148); c.lineWidth = 30; c.strokeStyle = col;
    ['M15,148V49A34,34 0 0 1 83,49V99A34,34 0 0 0 151,99V0M215,0V99A34,34 0 0 0 283,99V0M347,148V49A34,34 0 0 1 381,15h14'].forEach(function (d) { c.stroke(new Path2D(d)); });
    c.strokeStyle = st.theme === 'gold' ? '#FFFFFF' : '#F0A92A'; c.stroke(new Path2D('M151,70V0')); c.restore();
  }
  function hill(c, col, base, amp, len, ph) { c.fillStyle = col; c.beginPath(); c.moveTo(0, H); for (var x = 0; x <= W; x += 12) c.lineTo(x, base + Math.sin(x / len + ph) * amp); c.lineTo(W, H); c.closePath(); c.fill(); }
  // The photo fills a circle of diameter d. x and y move it, as a share of the circle.
  function photo(c, cx, cy, d) {
    c.save(); c.beginPath(); c.arc(cx, cy, d / 2, 0, 7); c.clip();
    var iw = st.img.width, ih = st.img.height, s = d / Math.min(iw, ih) * st.zoom, w = iw * s, h = ih * s;
    c.drawImage(st.img, cx - w / 2 + st.x * d, cy - h / 2 + st.y * d, w, h); c.restore();
  }
  function clampPhoto() {
    if (!st.img) return;
    var m = Math.min(st.img.width, st.img.height), mx = (st.img.width / m * st.zoom - 1) / 2, my = (st.img.height / m * st.zoom - 1) / 2;
    st.x = Math.max(-mx, Math.min(mx, st.x)); st.y = Math.max(-my, Math.min(my, st.y));
  }

  function draw() {
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var c = cv.getContext('2d'), t = THEMES[st.theme], P = 90, name = st.name || 'Your name', i, y;
    c.fillStyle = t.bg; c.fillRect(0, 0, W, H);
    hill(c, t.hill1, 1520, 60, 210, 0.4); hill(c, t.hill2, 1640, 44, 260, 2.4);
    c.textBaseline = 'alphabetic';
    wordmark(c, P, 130, 78, t.mark);
    // a short row of books, top right
    var bk = [[36, 150, st.theme === 'gold' ? '#FFFFFF' : t.hill1], [30, 122, '#F0A92A'], [40, 164, t.hi], [28, 136, t.hill2], [34, 150, '#FFF3D1']], bx = W - P;
    for (i = bk.length - 1; i >= 0; i--) { bx -= bk[i][0]; c.fillStyle = bk[i][2]; rr(c, bx, 230 - bk[i][1], bk[i][0], bk[i][1], 7); c.fill(); bx -= 6; }
    c.fillStyle = t.ink; rr(c, bx - 4, 232, W - P - bx + 8, 8, 4); c.fill();
    // who
    var R = 125, cx = P + R, cy = 455;
    c.fillStyle = t.ring; c.beginPath(); c.arc(cx, cy, R + 10, 0, 7); c.fill();
    if (st.img) photo(c, cx, cy, R * 2);
    else { c.fillStyle = '#FFF3D1'; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill(); c.fillStyle = '#12706A'; c.font = f(800, 130); c.textAlign = 'center'; c.fillText(Array.from(name)[0].toUpperCase(), cx, cy + 46); c.textAlign = 'left'; }
    var nx = cx + R + 50, nw = W - P - nx, line = st.line || 'Nuur reading community';
    var s = fit(c, name, 800, 68, nw, 40); c.fillStyle = t.ink; c.font = f(800, s); c.fillText(cut(c, name, nw), nx, 448);
    s = fit(c, line, 600, 40, nw, 28); c.fillStyle = t.soft; c.font = f(600, s); c.fillText(cut(c, line, nw), nx, 510);
    // the words
    var L = LINES[st.words], full = L.map(function (l) { return l.map(function (p) { return p[0]; }).join(' '); }), size = 140;
    full.forEach(function (x) { size = Math.min(size, fit(c, x, 800, size, W - P * 2, 80)); });
    c.font = f(800, size); y = 765;
    try { c.letterSpacing = '-3px'; } catch (e) { /* older browsers */ }
    L.forEach(function (l) { var x = P; l.forEach(function (p) { c.fillStyle = p[1] ? t.hi : t.ink; c.fillText(p[0], x, y); x += c.measureText(p[0] + ' ').width; }); y += size * 1.12; });
    try { c.letterSpacing = '0px'; } catch (e) { /* older browsers */ }
    c.font = f(600, 42); c.fillStyle = t.soft;
    wrap(c, 'One book, one task a day, and 200+ readers who notice when you show up.', W - P * 2).forEach(function (l, k) { c.fillText(l, P, 1205 + k * 58); });
    // the way in
    var bx0 = P, by = 1330, bw = W - P * 2, bh = 400, q = QR.length, cell = 11, qs = q * cell, qx = bx0 + 44, qy = Math.round(by + (bh - qs) / 2);
    c.fillStyle = '#FFFFFF'; rr(c, bx0, by, bw, bh, 52); c.fill();
    c.fillStyle = '#0E1A2B';
    QR.forEach(function (row, r) { for (var k = 0; k < q; k++) if (row[k] === '1') c.fillRect(qx + k * cell, qy + r * cell, cell, cell); });
    var tx = qx + qs + 46, tw = bx0 + bw - 44 - tx;
    c.font = f(800, 62); c.fillText('Join me', tx, by + 104);
    c.font = f(600, 34); c.fillStyle = '#4A5668';
    wrap(c, 'Scan the code to enrol, or open the link below.', tw).forEach(function (l, k) { c.fillText(l, tx, by + 164 + k * 46); });
    var reg = window.NUUR_REG, ptxt = reg && reg.open() ? reg.short : 'Opens every month';
    c.fillStyle = '#F6CB5B'; rr(c, tx, by + bh - 114, tw, 74, 37); c.fill();
    c.fillStyle = '#0E1A2B'; c.font = f(700, fit(c, ptxt, 700, 34, tw - 48, 22)); c.textAlign = 'center'; c.fillText(ptxt, tx + tw / 2, by + bh - 65);
    c.fillStyle = t.foot; c.font = f(700, 46); c.fillText(URL_TEXT, W / 2, 1822); c.textAlign = 'left';
    return cv;
  }

  function render() {
    var mine = ++job, sample = (st.name || 'Your name') + (st.line || 'Nuur') + 'abc0’';
    Promise.all([600, 700, 800].map(function (w) { return document.fonts.load(w + ' 40px Lexend', sample).catch(function () {}); })).then(function () {
      if (mine !== job) return;
      draw().toBlob(function (b) {
        if (!b || mine !== job) return;
        blob = b; var old = url; url = URL.createObjectURL(b); out.src = url; out.alt = 'Your card: ' + (st.name || 'Your name') + ', ' + LINES[st.words].map(function (l) { return l.map(function (p) { return p[0]; }).join(' '); }).join(' ');
        if (old) setTimeout(function () { URL.revokeObjectURL(old); }, 2000);
        $('save').disabled = $('share').disabled = false;
      }, 'image/png');
    });
  }
  function soon() { clearTimeout(timer); timer = setTimeout(render, 160); }
  function drawCrop() {
    var c = crop.getContext('2d'); c.clearRect(0, 0, crop.width, crop.height);
    if (st.img) photo(c, crop.width / 2, crop.height / 2, crop.width);
  }
  function say(t) { $('msg').textContent = t; }

  $('name').addEventListener('input', function (e) { st.name = e.target.value.replace(/\s+/g, ' ').trim(); soon(); });
  // Coming from the dashboard: the name is already filled in.
  try { var dn = sessionStorage.getItem('nuur-card'); if (dn) { sessionStorage.removeItem('nuur-card'); $('name').value = st.name = dn.slice(0, 28); } } catch (e) { /* private mode */ }
  $('line').addEventListener('input', function (e) { st.line = e.target.value.replace(/\s+/g, ' ').trim(); soon(); });
  [].forEach.call(document.querySelectorAll('input[name=words],input[name=theme]'), function (r) { r.addEventListener('change', function () { st[r.name] = r.value; render(); }); });
  $('pic').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0]; if (!file) return;
    var u = URL.createObjectURL(file), im = new Image();
    im.onload = function () {
      // a smaller copy keeps dragging smooth on phones
      var k = Math.min(1, 1200 / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k));
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u);
      st.img = cv; st.zoom = 1; st.x = 0; st.y = 0; $('zoom').value = 1; $('adjust').hidden = false; say(''); drawCrop(); render();
    };
    im.onerror = function () { URL.revokeObjectURL(u); say('That picture could not be opened. Try a JPG or PNG.'); };
    im.src = u;
  });
  $('nopic').addEventListener('click', function () { st.img = null; $('pic').value = ''; $('adjust').hidden = true; render(); });
  $('zoom').addEventListener('input', function (e) { st.zoom = +e.target.value; clampPhoto(); drawCrop(); soon(); });
  var drag = null;
  crop.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY, sx: st.x, sy: st.y }; crop.setPointerCapture(e.pointerId); });
  crop.addEventListener('pointermove', function (e) { if (!drag) return; var d = crop.getBoundingClientRect().width; st.x = drag.sx + (e.clientX - drag.x) / d; st.y = drag.sy + (e.clientY - drag.y) / d; clampPhoto(); drawCrop(); soon(); });
  ['pointerup', 'pointercancel'].forEach(function (n) { crop.addEventListener(n, function () { drag = null; }); });
  crop.addEventListener('keydown', function (e) { var k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!k) return; e.preventDefault(); st.x += k[0] * 0.03; st.y += k[1] * 0.03; clampPhoto(); drawCrop(); soon(); });

  function needName() { if (st.name) return false; say('Type your name first.'); $('name').focus(); return true; }
  $('save').addEventListener('click', function () {
    if (needName() || !blob) return;
    var a = document.createElement('a'); a.href = url; a.download = 'my-nuur-reading-card.png'; document.body.appendChild(a); a.click(); a.remove();
    say('Saved. If nothing downloaded, press and hold the picture to save it.');
  });
  $('share').addEventListener('click', function () {
    if (needName() || !blob) return;
    var file = new File([blob], 'my-nuur-reading-card.png', { type: 'image/png' });
    navigator.share({ files: [file], text: 'Read with me in the Nuur reading community: https://nuurbot.app/reading#join' }).catch(function (e) { if (e && e.name !== 'AbortError') say('Sharing did not open here. Save the picture instead.'); });
  });
  try { if (navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.png', { type: 'image/png' })] })) $('share').hidden = false; } catch (e) { /* no file sharing here */ }
  render();
})();
