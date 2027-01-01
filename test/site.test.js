import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const at = (f) => new URL('../public/' + f, import.meta.url);
const pub = (f) => readFileSync(at(f), 'utf8');
const html = pub('index.html');
const css = pub('site.css');
const js = pub('site.js');
// Two page families share the site: the bot pages use site.css, the home and reading pages use home.css.
const botPages = ['faqs.html', 'features.html', 'about.html', 'plans.html'];
const homePages = ['index.html', 'reading.html', 'readers.html', 'invite.html', 'dashboard.html', 'join.html', 'privacy.html', 'rules.html'];
const pages = Object.fromEntries([...botPages, ...homePages].map((f) => [f, pub(f)]));
// Members' own words are kept exactly as written, so their dashes stay; everything else is ours.
const ours = (t) => t.replace(/<figure[\s\S]*?<\/figure>/g, '').replace(/<li class="rdr"[\s\S]*?<\/details>/g, '');

test('the site links to the bot and the book club, uses flat colours and holds no secrets', () => {
  assert.match(html, /href="https:\/\/t\.me\/NuurGrowthBot"/);
  assert.match(html, /href="https:\/\/t\.me\/\+VasQth0oOow0NTY0"/);
  for (const f of readdirSync(at('.')).filter((x) => /\.(css|html|js)$/.test(x))) assert.doesNotMatch(pub(f).replace(/\/\*[\s\S]*?\*\//g, ''), /gradient/i, f);
  for (const [name, t] of Object.entries(pages)) {
    assert.doesNotMatch(t, /service_role|SUPABASE_|sk_live|sk_sandbox|whsec|TELEGRAM_BOT_TOKEN|ANTHROPIC_API_KEY|sk-ant/i, name);
    assert.doesNotMatch(ours(t), /\u2014/, name + ' has an em dash outside a member quote');
  }
});

test('the landing page is accessible at the basics and its anchors all exist', () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /name="viewport"/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(html, /<main id="main">/);
  for (const m of html.matchAll(/href="#([\w-]+)"/g)) assert.ok(html.includes(`id="${m[1]}"`), 'missing #' + m[1]);
});

test('every bot command the site mentions exists in the bot', () => {
  const dir = new URL('../lib/', import.meta.url);
  const bot = readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  for (const [name, t] of Object.entries(pages)) {
    const text = t.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ');
    for (const m of text.matchAll(/(?:^|[\s(])(\/[a-z]{3,})(?![\w./-])/g)) assert.ok(bot.includes(`'${m[1]}'`), `${name} mentions ${m[1]}`);
  }
});

test('the logo files exist, are flat, and the page uses them', () => {
  for (const f of ['logo.svg', 'favicon.svg']) {
    const svg = readFileSync(new URL('../public/' + f, import.meta.url), 'utf8');
    assert.match(svg, /<svg/);
    assert.doesNotMatch(svg, /gradient/i);
  }
  for (const f of ['logo-512.png', 'apple-touch-icon.png']) assert.ok(readFileSync(new URL('../public/' + f, import.meta.url)).length > 500, f);
  assert.match(html, /href="\/favicon\.svg"/);
  assert.match(html, /<use href="#logo"\/>/);
});

test('every demo tab has a matching panel', () => {
  for (const m of html.matchAll(/aria-controls="([\w-]+)"/g)) assert.ok(html.includes(`id="${m[1]}"`), m[1]);
});

test('the three member reviews on the home page are kept word for word and link to the original messages', () => {
  // each review appears twice, because the row loops; both copies must be right
  const cards = (html.match(/<figure class="rc"[\s\S]*?<\/figure>/g) || []).join('\n');
  const twice = (re) => assert.equal((cards.match(re) || []).length, 2, String(re));
  twice(/I started using Nuur on Monday, and I'm so pleased with the experience\./g);
  twice(/I'll recommend it to anyone\u2014especially the premium package\. It's totally worth it\./g);
  twice(/keeping me accountable personally\./g);
  twice(/without feeling any need to perform\./g);
  assert.equal((html.match(/<figure class="rc">/g) || []).length, 3);
  assert.equal((html.match(/<figure class="rc" aria-hidden="true">/g) || []).length, 3); // the copies that make the row loop
  for (const [f, min] of [['review.jpg', 5000], ['review2.jpg', 3000], ['review3.jpg', 5000]]) {
    assert.ok(html.includes(`href="/${f}"`), f);
    assert.ok(readFileSync(at(f)).length > min, f);
  }
});

test('the moving reviews stop for people who ask for less motion', () => {
  assert.match(pub('home.css'), /prefers-reduced-motion:reduce\)\{\.rt\{animation:none/);
});

test('every page has the shared header and footer, and every internal link resolves', () => {
  for (const [name, t] of Object.entries(pages)) {
    assert.match(t, /<html lang="en">/, name);
    assert.match(t, /<main id="main">/, name);
    assert.match(t, /<footer/, name);
    assert.match(t, /id="menu"/, name);
    assert.match(t, /href="https:\/\/t\.me\/NuurGrowthBot"/, name);
    const [style, script] = botPages.includes(name) ? ['site.css', 'site.js'] : ['home.css', 'home.js'];
    assert.ok(t.includes(`href="/${style}"`), `${name} uses ${style}`);
    assert.ok(t.includes(`src="/${script}"`), `${name} uses ${script}`);
    for (const m of t.matchAll(/(?:href|src)="\/([\w./-]*)(?:#([\w-]*))?"/g)) {
      const f = m[1] === '' ? 'index.html' : /\.\w+$/.test(m[1]) ? m[1] : m[1] + '.html';
      assert.ok(existsSync(at(f)), `${name} links to /${m[1]}`);
      if (m[2] && f.endsWith('.html')) assert.ok(pub(f).includes(`id="${m[2]}"`), `${name} links to /${m[1]}#${m[2]}`);
    }
  }
});

test('the FAQ page has a searchable list and only claims things the bot does', () => {
  const f = pages['faqs.html'];
  assert.ok((f.match(/<details class="rv"/g) || []).length >= 14);
  assert.match(f, /id="q"/);
  assert.match(f, /data-cat="privacy"/);
  assert.doesNotMatch(f, /\u2014/);
  for (const cmd of ['/trial', '/premium', '/partner', '/pair', '/circle', '/ask', '/export', '/delete', '/books', '/prayer', '/guide', '/help']) assert.ok(f.includes(cmd), cmd);
});

test('the features page reveals on scroll and keeps its words and chats true to the bot', () => {
  const f = pages['features.html'];
  assert.ok((f.match(/class="[^"]*rvx/g) || []).length >= 20);
  assert.match(f, /autoplay/);
  assert.match(f, /Time for today's check-in/);
  assert.match(f, /It cannot be undone\. Continue\?/);
  assert.doesNotMatch(f, /\u2014/);
  assert.match(css, /prefers-reduced-motion/);
});

test('the about page, Everything Nuur is, covers the bot and is linked from every page', () => {
  const a = pages['about.html'];
  assert.match(a, /<title>Everything Nuur is<\/title>/);
  assert.match(a, /<h1>Everything Nuur is\.<\/h1>/);
  for (const w of ['/checkin', '/wird', '/fasting', '/partner', '/circle', '/ask', '/insights', '/delete', '/trial']) assert.ok(a.includes(w), w);
  for (const id of ['what', 'day', 'free', 'extras', 'premium', 'privacy']) assert.ok(a.includes('id="' + id + '"'), id);
  for (const [name, t] of Object.entries(pages)) assert.match(t, /href="\/about"/, name);
  assert.doesNotMatch(a, /TELEGRAM_|SUPABASE|CRON_SECRET|TRIAL_SALT/);
});

test('one large Nuur logo sits behind every page in both themes, in flat colours', () => {
  assert.match(css, /--pat: url\("data:image\/svg\+xml/);
  assert.ok((css.match(/--pat:/g) || []).length >= 3);
  assert.match(css, /body::before \{[^}]*var\(--pat\)[^}]*no-repeat/);
});

test('the plans page compares free and premium, explains joining, and is linked from every page', () => {
  const p = pages['plans.html'];
  for (const s of ['Free to start', '/trial', '/redeem', '/premium', 'Accountability partner', 'Real mentors', 'scope="row"']) assert.ok(p.includes(s), s);
  assert.doesNotMatch(p, /gradient/i);
  assert.doesNotMatch(p, /[\u2014]/);
  for (const [name, t] of Object.entries(pages)) assert.match(t, /href="\/plans"/, name);
});

test('every review slide is its own figure inside the track, none nested', () => {
  assert.equal((html.match(/<figure/g) || []).length, (html.match(/<\/figure>/g) || []).length);
  assert.doesNotMatch(html, /<figure[^>]*>(?:(?!<\/figure>)[\s\S])*<figure/);
});

// Runs register.js at a chosen moment, optionally with Month 4 filled in, and reports what the page would show.
const register = (now, edit = (x) => x) => {
  const el = (x, href) => ({ innerHTML: x, textContent: x, attrs: { href }, hidden: false, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, classList: { add() {} } });
  const link = el('Join the community', '/join'), note = el(''), open = el('Pay on Selar'), month = el('Month 3');
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [now])); } }
  const window = {};
  vm.runInNewContext(edit(pub('register.js')), { window, Date: Clock, setInterval: () => 1, document: { querySelectorAll: (q) => (q === 'a[data-join]' ? [link] : q === '[data-reg]' ? [note] : q === '[data-reg-open]' ? [open] : q === '[data-reg-month]' ? [month] : []) } });
  return { href: link.attrs.href, text: link.textContent, note: note.innerHTML, payShown: !open.hidden, month: month.textContent, open: window.NUUR_REG.open(), short: window.NUUR_REG.short };
};
test('Month 3 is open until the end of 31 December, Lagos time, then the waiting list takes over', () => {
  const a = register('2026-12-31T23:59:30+01:00'), b = register('2027-01-01T00:00:00+01:00');
  assert.deepEqual([a.open, a.href, a.text, a.payShown, a.short], [true, '/join', 'Join the community', true, 'Closes 31 December']);
  assert.match(a.note, /Month 3 closes on <b>Thursday 31 December, 11:59 pm<\/b> \(Lagos time\)\..*left/);
  assert.deepEqual([b.open, b.href, b.text, b.payShown, b.month], [false, '/join', 'Join the waiting list', false, 'Month 4']);
  assert.match(b.note, /Month 4 opens on <b>Monday 25 January<\/b>\. Join the waiting list/);
  assert.ok(html.includes('Registration for Month 3 closes on <b>Thursday 31 December, 11:59 pm</b>'), 'the page says the same before the script runs');
  for (const f of ['index.html', 'reading.html', 'readers.html', 'invite.html', 'join.html']) assert.ok(pages[f].includes('src="/register.js"'), f);
});

test('Month 4 opens on 25 January and closes at the end of 2 February, Lagos time, then the Month 5 waiting list takes over', () => {
  assert.equal(register('2027-01-24T23:59:00+01:00').text, 'Join the waiting list');
  const o = register('2027-01-25T00:00:00+01:00');
  assert.deepEqual([o.open, o.href, o.text, o.month, o.short], [true, '/join', 'Join the community', 'Month 4', 'Closes 2 February']);
  assert.match(o.note, /Month 4 closes on <b>Tuesday 2 February, 11:59 pm<\/b>/);
  assert.equal(register('2027-02-02T23:59:00+01:00').open, true);
  const c = register('2027-02-03T00:00:00+01:00');
  assert.deepEqual([c.open, c.href, c.text, c.month], [false, '/join', 'Join the waiting list', 'Month 5']);
  assert.match(c.note, /Month 5 is not open yet/);
});

test('the join form and privacy page: every field they use exists, and nothing typed is added as HTML', () => {
  for (const n of ['join', 'privacy']) {
    const code = pub(n + '.js');
    assert.doesNotMatch(code, /innerHTML|insertAdjacentHTML|\u2014/);
    for (const m of code.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(pages[n + '.html'].includes(`id="${m[1]}"`), m[1]);
  }
  for (const k of ['name', 'phone', 'email', 'agree', 'contact']) assert.ok((pages['join.html'] + pages['privacy.html']).includes(`id="e-${k}"`), k);
  assert.doesNotMatch(pages['join.html'], /id="agree"[^>]*checked/);
  for (const [name, t] of Object.entries(pages)) {
    assert.ok(t.includes('href="/privacy"'), name);
    assert.doesNotMatch(t, /selar\.com/, name);
  }
  for (const n of ['index.html', 'reading.html', 'readers.html']) assert.ok(pages[n].includes('href="/join" data-join'), n);
});

test('the reader card keeps its QR code and never sends the photo anywhere', () => {
  const card = pub('invite.js');
  const qr = JSON.parse(card.match(/var QR = (\[.*?\]);/)[1]);
  assert.equal(qr.length, 29);
  assert.ok(qr.every((r) => /^[01]{29}$/.test(r)));
  // This pattern was scanned and opens https://nuurbot.app/reading#join. If you change it, scan the new one, then update this line.
  assert.equal(createHash('sha256').update(qr.join('\n')).digest('hex'), '394901d82422b92ddd10cd0bcc40bcdea9df26f181e7b178b534401cc3d3b885');
  assert.ok(pages['reading.html'].includes('id="join"'));
  assert.doesNotMatch(card, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
  for (const m of card.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(pages['invite.html'].includes(`id="${m[1]}"`), m[1]);
});

test('reviews are shown without phone numbers', () => {
  for (const f of ['readers.html', 'reading.html', 'index.html']) assert.doesNotMatch(pages[f].replace(/<svg[\s\S]*?<\/svg>/g, ''), /number ending|\+234|\b0[789][01]\d{8}\b/, f);
});

test('the dashboard page: linked from every page, kept out of search, plain text only, and only real bot commands', () => {
  for (const [name, t] of Object.entries(pages)) assert.ok((t.match(/href="\/dashboard"/g) || []).length >= 2, name);
  const page = pages['dashboard.html'], code = pub('dashboard.js');
  assert.match(page, /<meta name="robots" content="noindex">/);
  assert.match(page, /<meta name="referrer" content="no-referrer">/);
  assert.doesNotMatch(code, /innerHTML|insertAdjacentHTML|document\.write|eval\(/);
  assert.doesNotMatch(code, /\u2014/);
  for (const m of code.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(page.includes(`id="${m[1]}"`), m[1]);
  const logic = readFileSync(new URL('../lib/logic.js', import.meta.url), 'utf8');
  const named = [...(page + code).matchAll(/[Ss]end (\/[a-z]+)|or send (\/[a-z]+)/g)].map((m) => m[1] || m[2]);
  assert.ok(named.length >= 4);
  for (const c of named) assert.ok(logic.includes(`case '${c}'`), c);
});

test('after paying, the side card shows what the person has instead of the offer', () => {
  const page = pages['join.html'], code = pub('join.js');
  assert.match(page, /id="mine" hidden/); assert.match(page, /What you have now/); assert.match(page, /Nothing is charged again by itself/);
  assert.match(code, /\$\('offer'\)\.hidden = true; \$\('mine'\)\.hidden = false/);
  assert.doesNotMatch(page, /chat\.whatsapp\.com/, 'the group link never sits in the page');
});
