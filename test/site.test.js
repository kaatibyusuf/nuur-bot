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
const homePages = ['index.html', 'reading.html', 'readers.html', 'invite.html'];
const pages = Object.fromEntries([...botPages, ...homePages].map((f) => [f, pub(f)]));
// Members' own words are kept exactly as written, so their dashes stay; everything else is ours.
const ours = (t) => t.replace(/<figure[\s\S]*?<\/figure>/g, '').replace(/<li class="rdr"[\s\S]*?<\/details>/g, '');

test('the site links to the bot and the book club, uses flat colours and holds no secrets', () => {
  assert.match(html, /href="https:\/\/t\.me\/NuurGrowthBot"/);
  assert.match(html, /href="https:\/\/t\.me\/\+VasQth0oOow0NTY0"/);
  for (const f of readdirSync(at('.')).filter((x) => /\.(css|html|js)$/.test(x))) assert.doesNotMatch(pub(f).replace(/\/\*[\s\S]*?\*\//g, ''), /gradient/i, f);
  for (const [name, t] of Object.entries(pages)) {
    assert.doesNotMatch(t, /service_role|SUPABASE|TELEGRAM_BOT_TOKEN|ANTHROPIC_API_KEY|sk-ant/i, name);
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

test('registration closes by itself at the end of 31 December, Lagos time', () => {
  const run = (now) => {
    const el = (x) => ({ innerHTML: x, textContent: x, attrs: {}, cls: [], hidden: false, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { this.removed = k; }, classList: { add() {} } });
    const link = el('Join the community'), note = el('Closes on 31 December.');
    class Clock extends Date { constructor(...a) { super(...(a.length ? a : [now])); } }
    const window = {};
    vm.runInNewContext(pub('register.js'), { window, Date: Clock, setInterval: () => 1, clearInterval() {}, document: { querySelectorAll: (q) => (q.includes('selar') ? [link] : q === '[data-reg]' ? [note] : []) } });
    return { link, note, open: window.NUUR_REG.open() };
  };
  const before = run('2026-12-31T23:59:30+01:00'), after = run('2027-01-01T00:00:00+01:00');
  assert.equal(before.open, true); assert.equal(before.link.textContent, 'Join the community'); assert.match(before.note.innerHTML, /left/);
  assert.equal(after.open, false); assert.equal(after.link.textContent, 'Registration closed'); assert.equal(after.link.removed, 'href'); assert.match(after.note.innerHTML, /has closed/);
  for (const f of ['index.html', 'reading.html', 'readers.html', 'invite.html']) assert.ok(pages[f].includes('src="/register.js"'), f);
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
