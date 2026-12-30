/* The reading community form. It saves to Nuur first, then opens a Bachs payment page. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var FIELDS = ['name', 'phone', 'email', 'agree'], form = $('form'), send = $('send'), sent = false;
  function reg() { return window.NUUR_REG.state(); }
  function label() { return reg().open ? 'Continue to payment' : 'Join the waiting list'; }
  function dress() {
    var s = reg(), r = s.round;
    if (sent) return;
    if (!r) { $('title').textContent = 'Registration is closed'; $('lead').textContent = 'The next month has not been announced yet. Please check back soon.'; form.hidden = true; return; }
    $('title').textContent = s.renewUntil ? 'Renew your place in ' + r.month.replace(' ', '\u00a0') : s.open ? 'Join ' + r.month.replace(' ', '\u00a0') + ' of the reading community' : 'Join the ' + r.month.replace(' ', '\u00a0') + ' waiting list';
    $('lead').textContent = s.open ? 'Tell us who you are, then pay. It takes about a minute.' : 'Leave your details. There is nothing to pay today.';
    $('h-email').hidden = !s.open;
    if (!send.disabled) send.textContent = label();
  }
  function error(id, text) { var e = $('e-' + id); e.textContent = text || ''; e.hidden = !text; if (text) $(id).setAttribute('aria-invalid', 'true'); else $(id).removeAttribute('aria-invalid'); }
  function errors(map) { var first = null; FIELDS.forEach(function (k) { error(k, map[k]); if (map[k] && !first) first = k; }); if (first) $(first).focus(); }
  function check(b) {
    var e = {}, digits = b.phone.replace(/\D/g, '');
    if (b.name.trim().length < 2) e.name = 'Type your name.';
    if (digits.length < 8 || digits.length > 15) e.phone = 'Type your WhatsApp number in full.';
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(b.email.trim())) e.email = 'Check this email address.';
    if (!b.agree) e.agree = 'Please tick this box so that we can save your details.';
    return e;
  }
  function say(text) { $('msg').textContent = text; }
  function post(b) {
    return fetch('/api/web', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, d: d }; }); });
  }
  // Replaces the form with a closing message.
  function finish(title, text, group) {
    sent = true; form.hidden = true;
    $('donet').textContent = title; $('donep').textContent = text;
    $('group').hidden = !group; if (group) $('group').href = group;
    $('next').className = group ? 'btn line' : 'btn';
    $('done').hidden = false; $('done').focus();
  }
  // Adds one to a daily total, once a visit: no name or number is sent, and the form never waits for it.
  function step(name) {
    try { if (sessionStorage.getItem('nuur-' + name)) return; sessionStorage.setItem('nuur-' + name, '1'); } catch (e) { return; }
    try { fetch('/api/web', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'step', step: name }) }).catch(function () {}); } catch (e) { /* counting is optional */ }
  }
  form.addEventListener('input', function () { step('start'); });
  FIELDS.forEach(function (k) { $(k).addEventListener(k === 'agree' ? 'change' : 'input', function () { error(k, ''); }); });

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (send.disabled) return;
    var s = reg(), g = form.querySelector('input[name=goal]:checked');
    if (!s.round) return dress();
    var b = { action: 'join', name: $('name').value, phone: $('phone').value, email: $('email').value, goal: g ? g.value : null, agree: $('agree').checked, website: $('website').value, month: s.round.month, kind: s.open ? 'pay' : 'wait' };
    var e = check(b); errors(e); say('');
    if (Object.keys(e).length) return;
    send.disabled = true; send.textContent = 'Saving your details';
    var again = function () { send.disabled = false; send.textContent = label(); };
    post(b).then(function (r) {
      if (r.status === 422 && r.d.fields) { again(); return errors(r.d.fields); }
      if (r.status !== 200 || !r.d.ok) throw 0;
      if (r.d.already) mine(s.round.month);
      if (r.d.already) return finish('You already have a place.', 'This number and email are paid for ' + s.round.month + '. If you cannot find the group, check your WhatsApp messages.');
      if (!s.open) return finish('You are on the list.', 'You will hear from us on WhatsApp when ' + s.round.month + ' opens. While you wait, you can keep a daily check-in with Nuur on Telegram. It is free.');
      if (!r.d.pay) { again(); return say('Your details are saved, but the payment page did not open. Please try again in a minute.'); }
      send.textContent = 'Opening the payment page'; location.assign(r.d.pay);
      setTimeout(again, 8000);
    }).catch(function () { again(); say('We could not save your details. Check your internet and try again.'); });
  });

  // Someone who has paid sees what they have, not what they would get.
  function mine(month, group) {
    $('minem').textContent = $('minec').textContent = month;
    $('mgroup').hidden = !group; $('mgroupt').hidden = !!group; if (group) $('mgroup').href = group;
    $('offer').hidden = true; $('mine').hidden = false;
  }

  // Back from Bachs. The server asks Bachs whether the payment went through; this page never decides it.
  function thanks(id, tries) {
    post({ action: 'paid', checkout_id: id }).catch(function () { return { d: {} }; }).then(function (r) {
      if (r.d.paid) {
        $('title').textContent = 'Welcome to the reading community'; $('lead').textContent = ''; mine(r.d.month, r.d.group);
        return finish('You are in.', 'Your place in ' + r.d.month + ' is paid. ' + (r.d.group ? 'Join the WhatsApp group now, so that you see the first task.' : 'We will add you to the group on WhatsApp.') + ' You can also keep a daily check-in with Nuur on Telegram.', r.d.group);
      }
      if (tries < 5) return setTimeout(function () { thanks(id, tries + 1); }, 3000);
      $('title').textContent = 'Thank you'; $('lead').textContent = '';
      finish('Your payment is not confirmed yet.', 'If money left your account, please do not pay again. Your bank may still be sending it, and we will message you on WhatsApp once it arrives.');
    });
  }
  addEventListener('pageshow', function (e) { if (e.persisted) { send.disabled = false; send.textContent = label(); say(''); } });
  var back = /^chk_[A-Za-z0-9]+$/.exec(new URLSearchParams(location.search).get('checkout_id') || '');
  if (back) {
    sent = true; form.hidden = true; $('offer').hidden = true; [].forEach.call(document.querySelectorAll('[data-reg]'), function (x) { x.hidden = true; });
    $('title').textContent = 'Checking your payment'; $('lead').textContent = 'This takes a few seconds.';
    thanks(back[0], 0);
  } else { dress(); step('open'); }
  setInterval(dress, 15000);
})();
