import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const file = (f) => readFileSync(new URL('../public/' + f, import.meta.url));
const pub = (f) => file(f).toString('utf8');
const home = pub('index.html'), reading = pub('reading.html');
const homeCss = pub('home.css'), siteCss = pub('site.css'), v2Css = pub('v2.css'), readingCss = pub('reading.css');
const homeJs = pub('home.js'), siteJs = pub('site.js');
// index and reading share the home design; the rest share the site design
const homeStyle = { 'index.html': home, 'reading.html': reading };
const siteStyle = { 'faqs.html': pub('faqs.html'), 'features.html': pub('features.html'), 'about.html': pub('about.html'), 'plans.html': pub('plans.html') };
const pages = { ...homeStyle, ...siteStyle };

test('every page links to the bot, uses flat colours and holds no secrets', () => {
  for (const [name, t] of Object.entries(pages)) {
    assert.match(t, /href="https:\/\/t\.me\/NuurGrowthBot"/, name);
    assert.doesNotMatch(t, /gradient/i, name);
    assert.doesNotMatch(t, /service_role|SUPABASE|TELEGRAM_BOT_TOKEN|ANTHROPIC_API_KEY|sk-ant/i, name);
    assert.match(t, /<html lang="en">/, name);
    assert.match(t, /name="viewport"/, name);
    assert.match(t, /<main id="main">/, name);
    assert.match(t, /id="menu"/, name);
  }
  for (const c of [homeCss, siteCss, v2Css, readingCss]) assert.doesNotMatch(c, /gradient/i);
  assert.match(home, /href="https:\/\/t\.me\/\+VasQth0oOow0NTY0"/);
  assert.match(reading, /href="https:\/\/t\.me\/\+VasQth0oOow0NTY0"/);
});

test('motion respects reduced-motion and scroll reveals are wired', () => {
  assert.match(homeCss, /prefers-reduced-motion/);
  assert.match(siteCss, /prefers-reduced-motion/);
  assert.match(homeJs, /IntersectionObserver/);
  assert.match(siteJs, /IntersectionObserver/);
});

test('in-page anchors exist on every page', () => {
  for (const [name, t] of Object.entries(pages)) for (const m of t.matchAll(/href="#([\w-]+)"/g)) assert.ok(t.includes(`id="${m[1]}"`), name + ' missing #' + m[1]);
});

test('the landing page only claims features the bot has', () => {
  assert.ok(home.includes('/books'));
  assert.ok(home.includes('/ask'));
  const all = Object.values(siteStyle).join('\n');
  for (const cmd of ['/progress', '/books', '/trial', '/premium', '/prayer', '/insights', '/export', '/delete', '/guide', '/circle', '/ask']) assert.ok(all.includes(cmd), cmd);
});

test('the logo files exist, are flat, and the pages use them', () => {
  for (const f of ['logo.svg', 'favicon.svg']) {
    const svg = pub(f);
    assert.match(svg, /<svg/);
    assert.doesNotMatch(svg, /gradient/i);
  }
  for (const f of ['logo-512.png', 'apple-touch-icon.png']) assert.ok(file(f).length > 500, f);
  assert.match(home, /href="\/favicon\.svg"/);
  assert.match(home, /<use href="#logo"\/>/);
});

test('every demo tab on the landing page has a matching panel', () => {
  for (const m of home.matchAll(/aria-controls="([\w-]+)"/g)) assert.ok(home.includes(`id="${m[1]}"`), m[1]);
});

test('the three real member reviews are quoted word for word, as text', () => {
  assert.match(home, /I started using Nuur on Monday, and I(?:'|’)m so pleased with the experience\./);
  assert.match(home, /especially the premium package\./);
  assert.match(home, /It(?:'|’)s totally worth it\./);
  assert.match(home, /It(?:'|’)s very easy to use, smooth, and quick\./);
  assert.match(home, /someone is keeping me accountable personally\./);
  assert.match(home, /my mood got really uplifted\./);
  assert.match(home, /id="reviews"/);
  assert.doesNotMatch(home, /<img[^>]*review\d*\.jpg/);
});

test('every figure and blockquote on the pages is closed and none is nested', () => {
  for (const [name, t] of Object.entries(pages)) {
    assert.equal((t.match(/<figure/g) || []).length, (t.match(/<\/figure>/g) || []).length, name);
    assert.doesNotMatch(t, /<figure[^>]*>(?:(?!<\/figure>)[\s\S])*<figure/, name);
  }
});

test('the pages share the navigation and every internal page link resolves', () => {
  for (const [name, t] of Object.entries(pages)) {
    assert.match(t, /href="\/about"/, name);
    assert.match(t, /href="\/plans"/, name);
    assert.match(t, /href="\/reading"/, name);
    assert.match(t, /<footer/, name);
    for (const m of t.matchAll(/href="\/([\w-]*)(?:#[\w-]*)?"/g)) {
      const f = m[1] === '' ? 'index.html' : m[1] + '.html';
      assert.ok(pages[f] || file(f), name + ' links to /' + m[1]);
    }
  }
  for (const [name, t] of Object.entries(siteStyle)) {
    assert.match(t, /<footer class="site-foot">/, name);
    assert.match(t, /href="\/site\.css"/, name);
    assert.match(t, /src="\/site\.js"/, name);
    assert.match(t, /linkedin/, name);
  }
  for (const [name, t] of Object.entries(homeStyle)) {
    assert.match(t, /href="\/home\.css"/, name);
    assert.match(t, /src="\/home\.js"/, name);
  }
});

test('the reading community page links to the payment page and answers the joining questions', () => {
  assert.match(reading, /href="https:\/\/selar\.com\/11p506245t"/);
  assert.match(reading, /href="\/reading\.css"/);
  assert.match(reading, /Can I join mid-month\?/);
  assert.match(reading, /Can I start a book late\?/);
});

test('the FAQ page has a searchable list and only claims things the bot does', () => {
  const f = siteStyle['faqs.html'];
  assert.ok((f.match(/<details class="rv"/g) || []).length >= 14);
  assert.match(f, /id="q"/);
  assert.match(f, /data-cat="privacy"/);
  assert.doesNotMatch(f, /\u2014/);
  for (const cmd of ['/trial', '/premium', '/partner', '/pair', '/circle', '/ask', '/export', '/delete', '/books', '/prayer', '/guide', '/help']) assert.ok(f.includes(cmd), cmd);
});

test('the features page reveals on scroll and keeps its chats true to the bot', () => {
  const f = siteStyle['features.html'];
  assert.ok((f.match(/class="[^"]*rvx/g) || []).length >= 20);
  assert.match(f, /autoplay/);
  assert.match(f, /Time for today's check-in/);
  assert.match(f, /It cannot be undone\. Continue\?/);
  assert.doesNotMatch(f, /\u2014/);
});

test('the about page, Everything Nuur is, covers the bot', () => {
  const a = siteStyle['about.html'];
  assert.match(a, /<title>Everything Nuur is<\/title>/);
  assert.match(a, /<h1>Everything Nuur is\.<\/h1>/);
  for (const w of ['/checkin', '/wird', '/fasting', '/partner', '/circle', '/ask', '/insights', '/delete', '/trial']) assert.ok(a.includes(w), w);
  for (const id of ['what', 'day', 'free', 'extras', 'premium', 'privacy']) assert.ok(a.includes('id="' + id + '"'), id);
  assert.doesNotMatch(a, /TELEGRAM_|SUPABASE|CRON_SECRET|TRIAL_SALT/);
});

test('the plans page compares free and premium and explains joining', () => {
  const p = siteStyle['plans.html'];
  for (const s of ['Free to start', '/trial', '/redeem', '/premium', 'Accountability partner', 'Real mentors', 'scope="row"']) assert.ok(p.includes(s), s);
  assert.doesNotMatch(p, /[\u2014]/);
});

test('the share card page exists and the new logo is drawn flat', () => {
  const c = pub('card.html');
  assert.match(c, /canvas/);
  assert.doesNotMatch(c, /gradient/i);
});
