#!/usr/bin/env node
// Build a topic site: topics/<slug>/src -> topics/<slug>/site, then refresh the repo library index.
// usage: node build.mjs <slug|path> [--library-only]
import fs from 'node:fs';
import path from 'node:path';
import { SKILL, REPO, TOPICS, topicDir, readTopic, esc, listFiles, die } from './lib/common.mjs';
import { loadLedger, loadRun } from './lib/ledger.mjs';
import { renderDiagram } from './lib/diagram.mjs';

const args = process.argv.slice(2);
if (args.includes('--library-only')) { buildLibrary(); process.exit(0); }
const dir = topicDir(args[0]);
const topic = readTopic(dir);
const src = path.join(dir, 'src'), out = path.join(dir, 'site');
const template = fs.readFileSync(path.join(SKILL, 'templates', 'page.html'), 'utf8');
const claims = new Map(loadLedger(dir).map(c => [c.id, c]));
const problems = [];

fs.mkdirSync(path.join(out, 'assets'), { recursive: true });
for (const f of ['gw.css', 'gw.js']) fs.copyFileSync(path.join(SKILL, 'kit', f), path.join(out, 'assets', f));

const pages = [{ id: 'index', title: topic.title, short: 'Overview' }, ...topic.pages];
for (const p of pages) if (!fs.existsSync(path.join(src, 'pages', p.id + '.html'))) problems.push(`missing src/pages/${p.id}.html`);

const diagramCache = new Map();
async function diagram(name, hl) {
  const key = name + '|' + (hl || '');
  if (diagramCache.has(key)) return diagramCache.get(key);
  const f = path.join(src, 'diagrams', name + '.json'), fsvg = path.join(src, 'diagrams', name + '.svg');
  let svg;
  if (!fs.existsSync(f) && fs.existsSync(fsvg)) {
    // hand-written SVG (last resort): must use kit classes/variables; render checks still apply
    let raw = fs.readFileSync(fsvg, 'utf8').replace(/<\?xml[^>]*>/, '').trim();
    if (!/<svg[^>]*class="[^"]*\bdg\b/.test(raw)) raw = raw.replace(/<svg\b([^>]*?)(\sclass="([^"]*)")?/, (m, a, c, v) => `<svg${a} class="dg${v ? ' ' + v : ''}"`);
    if (!/role="img"/.test(raw)) problems.push(`diagram ${name}.svg: add role="img" and aria-label`);
    svg = `<div class="dg-wrap">${raw}</div>`;
  } else if (!fs.existsSync(f)) { problems.push(`missing diagram ${name}.json`); return `<p class="callout wrong">missing diagram ${esc(name)}</p>`; }
  else {
    try { const r = await renderDiagram(JSON.parse(fs.readFileSync(f, 'utf8')), { hl: hl ? hl.split(',').map(s => s.trim()) : [] }); svg = `<div class="dg-wrap">${r.svg}</div>${r.extra}`; }
    catch (e) { problems.push(`diagram ${name}: ${e.message}`); svg = `<p class="callout wrong">diagram ${esc(name)} failed: ${esc(e.message)}</p>`; }
  }
  diagramCache.set(key, svg); return svg;
}

function claimPayload(c) {
  const ev = (c.evidence || []).map(e => {
    const o = { type: e.type, ref: e.ref, url: e.url, quote: e.quote, note: e.note };
    if (e.run) {
      const r = loadRun(dir, e.run);
      if (r) { o.ref = o.ref || `run ${e.run}`; o.cmd = r.cmd; o.out = excerpt(r, e.lines); }
      else problems.push(`claim ${c.id}: run ${e.run} not found in evidence/runs`);
    }
    return o;
  });
  return { claim: c.claim, kind: c.kind, status: c.status, check: c.check, evidence: ev };
}
function excerpt(run, lines) {
  let text = (run.stdout || '') + (run.stderr ? '\n' + run.stderr : '');
  if (lines) { const [a, b] = String(lines).split('-').map(Number); text = text.split('\n').slice(a - 1, (b || a)).join('\n'); }
  return text.length > 1600 ? text.slice(0, 1600) + '\n…' : text.trimEnd();
}

for (let i = 0; i < pages.length; i++) {
  const p = pages[i];
  const file = path.join(src, 'pages', p.id + '.html');
  if (!fs.existsSync(file)) continue;
  let html = fs.readFileSync(file, 'utf8');
  let meta = {};
  html = html.replace(/^\s*<!--gw\s+([\s\S]*?)-->/, (_, j) => { try { meta = JSON.parse(j); } catch (e) { problems.push(`${p.id}: bad <!--gw meta--> JSON: ${e.message}`); } return ''; });

  // diagrams: <div class="fig ..." data-diagram="name" data-hl="a,b"></div>  (inner content replaced by SVG)
  const dms = [...html.matchAll(/<(div|figure)([^>]*?)\sdata-diagram="([^"]+)"([^>]*)>([\s\S]*?)<\/\1>/g)];
  for (const m of dms) {
    const attrs = m[2] + m[4], hl = (attrs.match(/data-hl="([^"]*)"/) || [])[1];
    const svg = await diagram(m[3], hl);
    const inner = m[5].includes('<!--svg-->') ? m[5].replace('<!--svg-->', svg) : svg + m[5];
    html = html.replace(m[0], `<${m[1]}${m[2]} data-diagram="${m[3]}"${m[4]}>${inner}</${m[1]}>`);
  }

  // site toc on the index page
  html = html.replace('<!--gw:toc-->', '<ol class="toc">' + topic.pages.map((q, j) =>
    `<li><a href="${q.id}.html"><span class="n">${j + 1}</span><span class="t">${esc(q.title)}</span><span class="d">${esc(q.desc || '')}</span></a></li>`).join('') + '</ol>');

  // claims: [[T1.03]] or [[T1.03, T2.01]] -> numbered evidence buttons
  const order = [];
  html = html.replace(/\[\[([A-Za-z0-9.,\s]+?)\]\]/g, (_, ids) => ids.split(/[\s,]+/).filter(Boolean).map(id => {
    if (!claims.has(id)) problems.push(`${p.id}: unknown claim ${id}`);
    if (!order.includes(id)) order.push(id);
    return `<button class="c" data-c="${esc(id)}" aria-label="Evidence ${order.indexOf(id) + 1}: claim ${esc(id)}">${order.indexOf(id) + 1}</button>`;
  }).join(''));
  const payload = {};
  for (const id of order) if (claims.has(id)) payload[id] = claimPayload(claims.get(id));

  // data blocks referenced by charts and bound values
  const dataNames = new Set([...html.matchAll(/data-(?:src|v|v-delta|v-ratio|v-pct)="([^"]+)"/g)].flatMap(m => m[1].split('|').map(s => s.split(':')[0])));
  let dataTags = '';
  for (const d of dataNames) {
    const f = path.join(src, 'data', d + '.json');
    if (!fs.existsSync(f)) { problems.push(`${p.id}: missing data ${d}.json`); continue; }
    const txt = fs.readFileSync(f, 'utf8');
    try { JSON.parse(txt); } catch (e) { problems.push(`data ${d}.json: ${e.message}`); continue; }
    dataTags += `<script type="application/json" id="data-${esc(d)}">${txt.replace(/<\//g, '<\\/')}</script>\n`;
  }
  dataTags += `<script type="application/json" id="gw-claims">${JSON.stringify(payload).replace(/<\//g, '<\\/')}</script>`;

  // math (KaTeX) only when used
  const usesMath = /\\\(|\\\[|\$\$/.test(html);
  const head = usesMath ? '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">' : '';
  const tail = usesMath ? '<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script><script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js" onload="renderMathInElement(document.getElementById(\'main\'),{delimiters:[{left:\'$$\',right:\'$$\',display:true},{left:\'\\\\[\',right:\'\\\\]\',display:true},{left:\'\\\\(\',right:\'\\\\)\',display:false}]})"></script>' : '';

  const nav = topic.pages.map((q, j) => `<a href="${q.id}.html"${q.id === p.id ? ' aria-current="page"' : ''}><span class="n">${j + 1}</span><span class="t">${esc(q.short || q.title)}</span></a>`).join('');
  const prev = pages[i - 1], next = pages[i + 1];
  const pn = (prev ? `<a class="prev" href="${prev.id}.html"><span class="d">&larr; ${prev.id === 'index' ? 'Overview' : 'Part ' + i}</span>${esc(prev.title)}</a>` : '<span></span>') +
    (next ? `<a class="next" href="${next.id}.html"><span class="d">Part ${i + 1} &rarr;</span>${esc(next.title)}</a>` : '');
  const sources = order.length ? `<section class="srcs" aria-label="Evidence"><div class="lab">Evidence</div><details class="deeper"><summary>${order.length} claims on this page <span class="s">click a number in the text to see its evidence</span></summary><div class="in"><ol>` +
    order.map(id => { const c = claims.get(id); if (!c) return `<li>${esc(id)} (missing)</li>`; const e = (c.evidence || [])[0] || {};
      return `<li><b>${esc(c.claim)}</b> <span class="badge ${esc(c.status)}">${esc(c.status)}</span><br>${e.url ? `<a href="${esc(e.url)}">${esc(e.ref || e.url)}</a>` : esc(e.ref || (e.run ? 'run ' + e.run : ''))}</li>`; }).join('') +
    '</ol></div></details></section>' : '';

  const title = meta.title || p.title;
  const fill = {
    doctitle: esc(p.id === 'index' ? topic.title : `${title} · ${topic.title}`),
    description: esc(meta.lede || topic.summary || ''),
    topic: esc(topic.title), navlinks: nav,
    eyebrow: `<p class="eyebrow">${esc(meta.eyebrow || (p.id === 'index' ? 'Overview' : `Part ${i} of ${pages.length - 1}`))}</p>`,
    title: esc(title), lede: meta.lede ? `<p class="lede">${meta.lede}</p>` : '',
    content: html, sources, prevnext: pn, data: dataTags, head, tail
  };
  const page = template.replace(/\{\{(\w+)\}\}/g, (_, k) => fill[k] ?? '');
  fs.writeFileSync(path.join(out, p.id + '.html'), page);
}

topic.built = new Date().toISOString().slice(0, 10);
fs.writeFileSync(path.join(dir, 'topic.json'), JSON.stringify(topic, null, 2) + '\n');
buildLibrary();
console.log(`built ${pages.length} pages -> ${path.relative(process.cwd(), out) || out}`);
if (problems.length) { console.log(`\n${problems.length} build problem(s):`); problems.forEach(p => console.log('  - ' + p)); process.exit(1); }

function buildLibrary() {
  const topics = fs.existsSync(TOPICS) ? fs.readdirSync(TOPICS).filter(d => fs.existsSync(path.join(TOPICS, d, 'topic.json'))).map(d => ({ d, ...JSON.parse(fs.readFileSync(path.join(TOPICS, d, 'topic.json'), 'utf8')) })) : [];
  topics.sort((a, b) => String(b.built || b.created || '').localeCompare(String(a.built || a.created || '')));
  const items = topics.map((t, i) => `<li><a href="topics/${esc(t.d)}/site/index.html"><span class="n">${i + 1}</span><span class="t">${esc(t.title)}</span><span class="d">${esc(t.summary || '')} <span class="m">· ${t.pages.length} pages · ${esc(t.built || t.created || '')}</span></span></a></li>`).join('');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>groundwork library</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;600&family=Source+Serif+4:opsz,wght@8..60,400..700&display=swap">
<script>document.documentElement.dataset.theme = localStorage.getItem('gw-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');</script>
<link rel="stylesheet" href="skill/kit/gw.css"></head><body>
<nav class="nav"><div class="nav-in"><a class="brand" href="index.html">groundwork</a><div class="nav-links"></div><button class="theme-btn" aria-label="Toggle dark mode"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm0 1.5v10a5 5 0 0 1 0-10Z" fill="currentColor"/></svg></button></div></nav>
<header class="phead"><p class="eyebrow">Library</p><h1>Explanations</h1><p class="lede">${topics.length} topic${topics.length === 1 ? '' : 's'}, each researched and grounded claim by claim.</p></header>
<main><section class="sec"><div class="rail"><span class="k">Topics</span></div>${items ? `<ol class="toc">${items}</ol>` : '<p>No topics yet.</p>'}</section></main>
<script src="skill/kit/gw.js"></script></body></html>\n`;
  fs.writeFileSync(path.join(REPO, 'index.html'), html);
}
