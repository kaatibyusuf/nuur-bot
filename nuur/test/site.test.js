import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('the landing page links to the bot and the book club, uses flat colours and holds no secrets', () => {
  assert.match(html, /href="https:\/\/t\.me\/NuurGrowthBot"/);
  assert.match(html, /href="https:\/\/t\.me\/\+VasQth0oOow0NTY0"/);
  assert.doesNotMatch(html, /gradient/i);
  assert.doesNotMatch(html, /service_role|SUPABASE|TELEGRAM_BOT_TOKEN|ANTHROPIC_API_KEY|sk-ant/i);
  // the member's review is quoted word for word, so its dash is kept; everything else is ours
  assert.doesNotMatch(html.replace(/<figure class="review"[^>]*>[\s\S]*?<\/figure>/, ''), /—/);
});

test('the landing page is accessible at the basics and its anchors all exist', () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /name="viewport"/);
  assert.match(html, /prefers-reduced-motion/);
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
  assert.match(html, /IntersectionObserver/);
  assert.match(html, /@media \(max-width: 600px\)/);
});
