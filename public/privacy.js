/* The deletion request on the privacy page. */
(function () {
  var $ = function (id) { return document.getElementById(id); }, send = $('send');
  function error(t) { $('e-contact').textContent = t || ''; $('e-contact').hidden = !t; if (t) { $('contact').setAttribute('aria-invalid', 'true'); $('contact').focus(); } else $('contact').removeAttribute('aria-invalid'); }
  $('contact').addEventListener('input', function () { error(''); });
  $('forget').addEventListener('submit', function (e) {
    e.preventDefault(); if (send.disabled) return;
    error(''); $('msg').textContent = '';
    if ($('contact').value.trim().length < 5) return error('Type the WhatsApp number or email address you signed up with.');
    send.disabled = true;
    fetch('/api/web', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'forget', contact: $('contact').value, website: $('website').value }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) {
        send.disabled = false;
        if (r.status === 422 && d.fields) return error(d.fields.contact);
        if (r.status !== 200) throw 0;
        $('contact').value = ''; $('msg').textContent = 'We have your request.';
      }); })
      .catch(function () { send.disabled = false; $('msg').textContent = 'Your request did not go through. Please try again in a little while.'; });
  });
})();
