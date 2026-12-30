import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pub = (f) => readFileSync(new URL('../public/' + f, import.meta.url), 'utf8');
const html = pub('index.html');
const css = pub('site.css');
const js = pub('site.js');
const pages = { 'index.html': html, 'faqs.html': pub('faqs.html'), 'features.html': pub('features.html'), 'about.html': pub('about.html'), 'plans.html': pub('plans.html') };

test('the landing page links to the bot and the book club, uses flat colours and holds no secrets', () => {
  assert.match(html, /href="https:\/\/t\.me\/NuurGrowthBot"/);
  assert.match(html, /href="https:\/\/t\.me\/\+VasQth0oOow0NTY0"/);
  for (const t of [...Object.values(pages), css]) assert.doesNotMatch(t, /gradient/i);
  assert.doesNotMatch(html, /service_role|SUPABASE|TELEGRAM_BOT_TOKEN|ANTHROPIC_API_KEY|sk-ant/i);
  // the member's review is quoted word for word, so its dash is kept; everything else is ours
  assert.doesNotMatch(html.replace(/<figure class="review[^"]*"[^>]*>[\s\S]*?<\/figure>/g, ''), /—/);
});

test('the landing page is accessible at the basics and its anchors all exist', () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /name="viewport"/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(html, /<main id="main">/);
  for (const m of html.matchAll(/href="#([\w-]+)"/g)) assert.ok(html.includes(`id="${m[1]}"`), 'missing #' + m[1]);
});

test('the landing page only claims features the bot has', () => {
  for (const cmd of ['/progress', '/books', '/trial', '/premium', '/prayer', '/insights', '/export', '/delete', '/guide', '/help', '/circle', '/ask']) assert.ok(html.includes(cmd), cmd);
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

test('the review is kept word for word and the FAQ reveals on scroll', () => {
  assert.match(html, /I started using Nuur on Monday, and I’m so pleased with the experience\./);
  assert.match(html, /especially the premium package\./);
  assert.match(html, /It’s totally worth it\./);
  assert.ok((html.match(/<details class="rv"/g) || []).length >= 5);
  assert.match(pub('site.js'), /IntersectionObserver/);
  assert.match(css, /@media \(max-width: 600px\)/);
});

test('reviews sit in a scroll-snap slider with controls', () => {
  assert.match(html, /id="reviews"[^>]*aria-roledescription="carousel"/);
  assert.equal((html.match(/class="review rslide"/g) || []).length, 3);
  assert.match(css, /scroll-snap-type:\s*x mandatory/);
  assert.match(js, /getElementById\('reviews'\)/);
});

test('a second member review is shown with its words in the alt text', () => {
  assert.match(html, /<img src="\/review2\.jpg"[^>]*alt="[^"]*keeping me accountable personally/);
  assert.ok(readFileSync(new URL('../public/review2.jpg', import.meta.url)).length > 3000);
});

test('the review is shown as the real screenshot, with its words in the alt text', () => {
  assert.match(html, /<img src="\/review\.jpg"[^>]*alt="[^"]*I started using Nuur on Monday/);
  assert.ok(readFileSync(new URL('../public/review.jpg', import.meta.url)).length > 5000);
});

test('the FAQ and features pages share the header and footer, and every internal page link resolves', () => {
  for (const [name, t] of Object.entries(pages)) {
    assert.match(t, /<html lang="en">/, name);
    assert.match(t, /<main id="main">/, name);
    assert.match(t, /<footer class="site-foot">/, name);
    assert.match(t, /href="\/site\.css"/, name);
    assert.match(t, /src="\/site\.js"/, name);
    assert.match(t, /href="https:\/\/t\.me\/NuurGrowthBot"/, name);
    assert.doesNotMatch(t, /service_role|SUPABASE|TELEGRAM_BOT_TOKEN|ANTHROPIC_API_KEY|sk-ant/i, name);
    assert.match(t, /id="menu"/, name);
    assert.match(t, /linkedin/, name);
    for (const m of t.matchAll(/href="\/([\w-]*)(?:#[\w-]*)?"/g)) {
      const f = m[1] === '' ? 'index.html' : m[1] + '.html';
      assert.ok(pages[f] || readFileSync(new URL('../public/' + f, import.meta.url)), name + ' links to /' + m[1]);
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

test('a third member review is shown with its words in the alt text', () => {
  assert.match(html, /<img src="\/review3\.jpg"[^>]*alt="[^"]*without feeling any need to perform/);
  assert.ok(readFileSync(new URL('../public/review3.jpg', import.meta.url)).length > 5000);
});

test('the reviews slider scrolls on desktop: wide slides, grab-to-drag and arrows', () => {
  const css = readFileSync(new URL('../public/site.css', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../public/site.js', import.meta.url), 'utf8');
  assert.match(css, /min-width: 900px\) \{ \.rslide \{ flex: 0 0 470px/);
  assert.match(js, /mousedown/);
  assert.match(js, /mouseup/);
});

test('every review slide is its own figure inside the track, none nested', () => {
  assert.equal((html.match(/<figure/g) || []).length, (html.match(/<\/figure>/g) || []).length);
  assert.doesNotMatch(html, /<figure[^>]*>(?:(?!<\/figure>)[\s\S])*<figure/);
});
