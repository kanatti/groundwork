#!/usr/bin/env node
// Render every page of a topic site in real Chrome and check what a reader would actually see.
// Writes topics/<slug>/reviews/render/: screenshots (desktop light+dark, mobile), stepper frames, page text, report.json.
// usage: node shoot.mjs <topic> [--pages a,b] [--no-steps] [--no-shots]
// Checks: JS errors, failed requests, horizontal overflow, SVG text clipped by viewBox, overlapping SVG labels,
//         low text contrast (light + dark), empty figures, stepper frames.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { topicDir, readTopic, die } from './lib/common.mjs';

const args = process.argv.slice(2);
const dir = topicDir(args[0]);
const topic = readTopic(dir);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const only = opt('--pages') ? new Set(opt('--pages').split(',')) : null;
const pages = [{ id: 'index' }, ...topic.pages].filter(p => !only || only.has(p.id));
const outDir = path.join(dir, 'reviews', 'render');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'text'), { recursive: true });

let browser;
const tries = [{ channel: 'chrome' }, { executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }, {}];
for (const t of tries) { try { browser = await chromium.launch({ headless: true, ...t }); break; } catch (e) { /* next */ } }
if (!browser) die('could not launch Chrome. Install Google Chrome, or run: npx playwright install chromium');

const report = { topic: topic.slug, when: new Date().toISOString(), pages: {} };
let nErr = 0, nWarn = 0;

const AUDIT = () => {
  const issues = [];
  const vw = document.documentElement.clientWidth;
  // horizontal overflow (ignore content inside scroll containers)
  if (document.documentElement.scrollWidth > vw + 1) issues.push({ level: 'error', kind: 'overflow', msg: `page scrollWidth ${document.documentElement.scrollWidth} > viewport ${vw}` });
  const scrollParent = el => { for (let p = el.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowX) && p !== document.body && p !== document.documentElement) return p; } return null; };
  document.querySelectorAll('main *').forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.width && r.right > vw + 1 && !scrollParent(el) && getComputedStyle(el).position !== 'fixed') issues.push({ level: 'error', kind: 'overflow', msg: `element pokes out of viewport: <${el.tagName.toLowerCase()} class="${el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className}"> right=${Math.round(r.right)}` });
  });
  // svg text clipping + overlap
  document.querySelectorAll('main svg').forEach((svg, si) => {
    const sr = svg.getBoundingClientRect(); if (!sr.width) return;
    const shown = el => { for (let p = el; p && p !== svg; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false; } return true; };
    const texts = [...svg.querySelectorAll('text')].filter(t => t.textContent.trim() && shown(t));
    const boxes = texts.map(t => ({ t, r: t.getBoundingClientRect() }));
    boxes.forEach(({ t, r }) => {
      if (r.left < sr.left - 1 || r.right > sr.right + 1 || r.top < sr.top - 1 || r.bottom > sr.bottom + 1)
        issues.push({ level: 'error', kind: 'svg-clip', msg: `svg#${si} text clipped: "${t.textContent.trim().slice(0, 40)}"` });
    });
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].r, b = boxes[j].r;
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ox > 2 && oy > 2 && ox * oy > 0.25 * Math.min(a.width * a.height, b.width * b.height))
        issues.push({ level: 'warn', kind: 'svg-overlap', msg: `svg#${si} labels overlap: "${boxes[i].t.textContent.trim().slice(0, 25)}" / "${boxes[j].t.textContent.trim().slice(0, 25)}"` });
    }
  });
  // contrast of text against effective background
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: v[0], g: v[1], b: v[2], a: v[3] == null ? 1 : v[3] }; };
  const lum = ({ r, g, b }) => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = el => { for (let p = el; p; p = p.parentElement) { const c = parse(getComputedStyle(p).backgroundColor); if (c && c.a > 0.5) return c; } return parse(getComputedStyle(document.body).backgroundColor); };
  const seen = new Set();
  document.querySelectorAll('main p, main li, main td, main th, main figcaption, main h1, main h2, main h3, main span, main a, main button, header *').forEach(el => {
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return;
    const s = getComputedStyle(el); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity < 0.5) return;
    if (el.closest('.is-off,.is-hidden,.dim,[aria-hidden="true"]')) return;
    const fg = parse(s.color), bg = bgOf(el); if (!fg || !bg) return;
    const L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const large = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.6 && +s.fontWeight >= 600);
    const need = large ? 3 : 4.5;
    if (ratio < need) { const key = s.color + s.fontSize + el.className; if (seen.has(key)) return; seen.add(key);
      issues.push({ level: ratio < need - 1 ? 'error' : 'warn', kind: 'contrast', msg: `${ratio.toFixed(2)}:1 (< ${need}) "${el.textContent.trim().slice(0, 40)}" <${el.tagName.toLowerCase()}.${el.className}>` }); }
  });
  // empty figures / unrendered pieces
  document.querySelectorAll('main figure, main .fig').forEach((f, i) => { const r = f.getBoundingClientRect(); if (r.height < 40) issues.push({ level: 'error', kind: 'empty', msg: `figure #${i} renders ${Math.round(r.height)}px tall` }); });
  // every clickable diagram box must open a non-empty detail panel
  document.querySelectorAll('svg.dg .n.has-detail').forEach(n => {
    n.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const panel = n.closest('figure, .fig, .sec').querySelector('.dg-panel');
    if (!panel || panel.hidden || panel.textContent.trim().length < 10) issues.push({ level: 'error', kind: 'detail', msg: `detail panel for "${n.dataset.id}" did not open` });
    n.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  document.querySelectorAll('[data-chart] .chart-host').forEach((h, i) => { if (!h.querySelector('svg')) issues.push({ level: 'error', kind: 'empty', msg: `chart #${i} did not draw` }); });
  return issues;
};

for (const p of pages) {
  const file = path.join(dir, 'site', p.id + '.html');
  if (!fs.existsSync(file)) { console.log(`skip ${p.id}: not built`); continue; }
  const url = pathToFileURL(file).href;
  const rec = { issues: [], shots: [] };
  const views = [{ name: 'desktop', w: 1440, h: 900, theme: 'light' }, { name: 'desktop-dark', w: 1440, h: 900, theme: 'dark' }, { name: 'mobile', w: 390, h: 844, theme: 'light' }];
  for (const v of views) {
    const ctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: v.name === 'mobile' ? 2 : 1, colorScheme: v.theme });
    await ctx.addInitScript(t => localStorage.setItem('gw-theme', t), v.theme);
    const page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error') rec.issues.push({ level: 'error', kind: 'console', view: v.name, msg: m.text().slice(0, 300) }); });
    page.on('pageerror', e => rec.issues.push({ level: 'error', kind: 'js', view: v.name, msg: e.message.slice(0, 300) }));
    page.on('requestfailed', r => { if (!/fonts\.(googleapis|gstatic)/.test(r.url())) rec.issues.push({ level: 'warn', kind: 'request', view: v.name, msg: `failed ${r.url().slice(0, 120)}` }); });
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(400);
    for (const i of await page.evaluate(AUDIT)) rec.issues.push({ ...i, view: v.name });
    if (!args.includes('--no-shots')) {
      const shot = path.join(outDir, `${p.id}.${v.name}.png`);
      await page.screenshot({ path: shot, fullPage: true });
      rec.shots.push(path.relative(dir, shot));
    }
    if (v.name === 'desktop') {
      fs.writeFileSync(path.join(outDir, 'text', p.id + '.txt'), await page.evaluate(() => {
        const main = document.querySelector('main').cloneNode(true);
        main.querySelectorAll('svg[aria-label]').forEach(s => s.replaceWith(`[diagram: ${s.getAttribute('aria-label')}] ` + [...s.querySelectorAll('text')].map(t => t.textContent).join(' · ')));
        main.querySelectorAll('.stepper ol.steps > li').forEach(li => { li.style.display = 'block'; });
        main.querySelectorAll('details').forEach(d => d.setAttribute('open', ''));
        document.body.appendChild(main); main.style.position = 'absolute'; main.style.left = '-99999px';
        const t = document.querySelector('h1').innerText + '\n' + (document.querySelector('.lede')?.innerText || '') + '\n\n' + main.innerText;
        main.remove(); return t;
      }));
      if (!args.includes('--no-steps')) {
        const n = await page.evaluate(() => document.querySelectorAll('.stepper').length);
        for (let s = 0; s < n; s++) {
          const steps = await page.evaluate(i => document.querySelectorAll('.stepper')[i].gwSteps || 0, s);
          const pick = steps <= 8 ? [...Array(steps).keys()].map(k => k + 1) : [1, 2, Math.ceil(steps / 2), steps - 1, steps];
          for (const k of pick) {
            await page.evaluate(([i, k]) => document.querySelectorAll('.stepper')[i].gwStep(k), [s, k]);
            await page.waitForTimeout(1100); // let token animations finish
            const el = (await page.$$('.stepper'))[s];
            const shot = path.join(outDir, `${p.id}.stepper${s + 1}.s${String(k).padStart(2, '0')}.png`);
            await el.screenshot({ path: shot });
            rec.shots.push(path.relative(dir, shot));
          }
          const iss = await page.evaluate(AUDIT);
          iss.filter(i => i.kind === 'svg-clip').forEach(i => rec.issues.push({ ...i, view: 'stepper-final' }));
        }
      }
    }
    await ctx.close();
  }
  // dedupe identical issues across views
  const seen = new Set();
  rec.issues = rec.issues.filter(i => { const k = i.kind + i.msg; if (seen.has(k)) return false; seen.add(k); return true; });
  report.pages[p.id] = rec;
  const e = rec.issues.filter(i => i.level === 'error').length, w = rec.issues.length - e;
  nErr += e; nWarn += w;
  console.log(`${p.id.padEnd(18)} ${e} error(s), ${w} warning(s), ${rec.shots.length} image(s)`);
  rec.issues.slice(0, 25).forEach(i => console.log(`   ${i.level === 'error' ? 'ERROR' : 'warn '} [${i.view}] ${i.kind}: ${i.msg}`));
  if (rec.issues.length > 25) console.log(`   … ${rec.issues.length - 25} more in report.json`);
}
await browser.close();
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
console.log(`\n${nErr} error(s), ${nWarn} warning(s). Screenshots + page text in ${path.relative(process.cwd(), outDir) || outDir}`);
process.exit(nErr ? 1 : 0);
