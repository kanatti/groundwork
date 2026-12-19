#!/usr/bin/env node
// Static checks on a topic: ledger integrity, claim use, grounding of numbers, prose slop, structure, links.
// usage: node check.mjs <topic> [--json]      exit 1 if any error
import fs from 'node:fs';
import path from 'node:path';
import { topicDir, readTopic } from './lib/common.mjs';
import { loadLedger, validateClaim } from './lib/ledger.mjs';

const dir = topicDir(process.argv[2]);
const asJson = process.argv.includes('--json');
const topic = readTopic(dir);
const claims = new Map(loadLedger(dir).map(c => [c.id, c]));
const out = [];
const err = (where, msg) => out.push({ level: 'error', where, msg });
const warn = (where, msg) => out.push({ level: 'warn', where, msg });

// ---------- ledger ----------
for (const c of claims.values()) { const e = validateClaim(c); if (e.length) err(`ledger ${c.id}`, e.join('; ')); }
for (const c of claims.values()) if (c.kind === 'inferred') for (const f of c.from || []) {
  const b = claims.get(f); if (b && b.status !== 'verified') warn(`ledger ${c.id}`, `inferred from ${f} which is ${b.status}`);
}

// ---------- prose rules ----------
const SLOP = [
  [/\bdelv(e|es|ing)\b/i, 'delve'], [/\bin this (section|page|article|post)\b/i, 'meta-narration'], [/\blet'?s (dive|explore|take a look|look at|unpack)\b/i, 'meta-narration'],
  [/\bdive (into|deeper)\b/i, '"dive into"'], [/\b(it'?s|it is) (worth noting|important to note|worth mentioning)\b/i, 'filler'], [/\b(at its core|put simply|simply put|in short|in a nutshell|at the end of the day)\b/i, 'filler opener'],
  [/\b(here'?s the (thing|kicker|catch)|this is where it gets interesting|the (real|key) (insight|magic|trick) (is|here))\b/i, 'meta-narration'],
  [/\b(game[- ]chang\w*|seamless(ly)?|supercharg\w*|unlock(s|ing)? the|elevat(e|es|ing) your|ever-evolving|in today'?s (world|landscape)|tapestry|realm of|landscape of)\b/i, 'marketing word'],
  [/\b(plays? a (crucial|pivotal|key|vital) role|crucial|pivotal)\b/i, 'inflated importance'], [/\b(load-bearing|the spine of|connective tissue|north star)\b/i, 'precious metaphor'],
  [/\b(interestingly|importantly|essentially|basically|fundamentally|notably),/i, 'adverb opener'], [/\b(in conclusion|to summarize|to sum up|all in all)\b/i, 'summary filler'],
  [/\b(magic(al)?ly?|under the hood)\b/i, 'vague (say what actually happens)'],
  [/\b(is|are|was|isn'?t|aren'?t) (not )?(just|merely|simply) (a|an|the)?\b[^.]{0,60}(it'?s|they'?re|but)\b/i, '"not just X, it\'s Y"'],
  [/\bnot [^.,;]{1,40}[—–-]{1,2} ?(it'?s|but)\b/i, '"not X — it\'s Y"'], [/\bwe'?ll\b|\blet'?s\b/i, 'chatty "we\'ll/let\'s"'],
  [/\b(robust|leverag\w+|utiliz\w+|powerful|elegant(ly)?)\b/i, 'vague praise word (be specific)'],
  [/\bsimply\b|\bjust (do|use|add|call|run)\b|\bobviously\b|\bclearly\b|\beasy to\b/i, 'minimizer (simply/just/obviously)']
];
const strip = h => h.replace(/<(pre|code|script|style|svg)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;|&#\d+;/g, ' ').replace(/\s+/g, ' ').trim();

const pagesDir = path.join(dir, 'src', 'pages');
const pages = [{ id: 'index' }, ...topic.pages];
const usedClaims = new Set();
for (const p of pages) {
  const f = path.join(pagesDir, p.id + '.html');
  if (!fs.existsSync(f)) { err(p.id, 'missing source page'); continue; }
  const html = fs.readFileSync(f, 'utf8');
  const where = `src/pages/${p.id}.html`;
  const lineOf = i => html.slice(0, i).split('\n').length;

  // claims referenced
  for (const m of html.matchAll(/\[\[([A-Za-z0-9.,\s]+?)\]\]/g)) for (const id of m[1].split(/[\s,]+/).filter(Boolean)) {
    usedClaims.add(id);
    const c = claims.get(id), at = `${where}:${lineOf(m.index)}`;
    if (!c) { err(at, `unknown claim ${id}`); continue; }
    if (c.status === 'refuted') err(at, `claim ${id} is REFUTED: remove the sentence or fix it (${c.check || ''})`);
    else if (c.status === 'unverified') err(at, `claim ${id} is unverified: run grounding first`);
    else if (c.status === 'weak') {
      const back = html.slice(Math.max(0, m.index - 600), m.index);
      const hi = back.lastIndexOf('class="hedge"'), pEnd = back.lastIndexOf('</p>');
      const inOpen = back.lastIndexOf('callout open') > back.lastIndexOf('</div>');
      if (!(hi >= 0 && hi > pEnd) && !inOpen) err(at, `claim ${id} is weak: wrap the sentence in <span class="hedge"> or move it into a .callout.open`);
    }
  }
  // leftovers
  for (const m of html.matchAll(/\b(TODO|TBD|FIXME|XXX|lorem ipsum)\b|\bTK\b/gi)) err(`${where}:${lineOf(m.index)}`, `placeholder "${m[0]}"`);
  // quizzes are out of scope for this skill
  if (/class="[^"]*\b(quiz|predict|reveal)\b/.test(html)) err(where, 'quiz / predict-and-reveal widgets are not used in groundwork pages');

  // paragraph-level: numbers need grounding, slop, sentence length
  for (const m of html.matchAll(/<(p|li|td|figcaption)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const raw = m[2], text = strip(raw), at = `${where}:${lineOf(m.index)}`;
    if (!text) continue;
    const grounded = /\[\[|data-v|class="c"/.test(raw);
    const nums = text.replace(/\b(19|20)\d\d\b/g, '').match(/(?<![A-Za-z_])\d[\d,.]*\s?(%|x|×|ms|µs|us|ns|s|sec|MB|GB|KB|TB|k|M|B|ops|req|rps|qps|bytes?|bits?)?(?![A-Za-z_])/g) || [];
    const meaningful = nums.filter(n => !/^[0-9]$/.test(n.trim()));
    if (meaningful.length && !grounded && m[1] !== 'td') warn(at, `number(s) ${meaningful.slice(0, 3).join(', ')} without a claim ref or data binding in this ${m[1]}`);
    for (const [re, name] of SLOP) { const s = text.match(re); if (s) warn(at, `slop (${name}): "${s[0]}"`); }
    const dashes = (text.match(/—/g) || []).length; if (dashes > 2) warn(at, `${dashes} em dashes in one ${m[1]}`);
    for (const s of text.split(/(?<=[.!?])\s+/)) { const w = s.split(/\s+/).length; if (w > 42) warn(at, `long sentence (${w} words): "${s.slice(0, 70)}…"`); }
  }
  // headings
  for (const m of html.matchAll(/<h([23])[^>]*>([\s\S]*?)<\/h\1>/g)) {
    const t = strip(m[2]);
    if (/\?$/.test(t) && m[1] === '2') warn(`${where}:${lineOf(m.index)}`, `h2 is a question ("${t}"); put the question in the rail, state the answer in the heading`);
    if (/^(introduction|overview|conclusion|summary|background|motivation)$/i.test(t)) warn(`${where}:${lineOf(m.index)}`, `generic heading "${t}"`);
  }
  // sections
  const secs = [...html.matchAll(/<section\b([^>]*)>([\s\S]*?)<\/section>/g)];
  if (p.id !== 'index' && !secs.length) err(where, 'no <section class="sec"> blocks');
  for (const s of secs) {
    const at = `${where}:${lineOf(s.index)}`, body = s[2];
    if (!/class="[^"]*\bsec\b/.test(s[1])) continue;
    if (!/id="[^"]+"/.test(s[1])) warn(at, 'section without id (needed for deep links)');
    if (p.id !== 'index' && !/class="rail"/.test(body)) warn(at, 'section without a rail (question label)');
    const words = strip(body.replace(/<(figure|details)[\s\S]*?<\/\1>/g, ' ')).split(/\s+/).length;
    if (words > 650) warn(at, `section prose is ${words} words; split it or move detail into a .deeper block`);
    if (p.id !== 'index' && !/\[\[/.test(body)) warn(at, 'section cites no claims');
  }
  // figures
  for (const m of html.matchAll(/<figure\b([^>]*)>([\s\S]*?)<\/figure>/g)) {
    const at = `${where}:${lineOf(m.index)}`;
    if (!/fig-title|figcaption/.test(m[2])) warn(at, 'figure without fig-title or figcaption (state its one takeaway)');
    if (/data-chart/.test(m[1]) && !/data-src=/.test(m[1])) err(at, 'data-chart without data-src');
  }
  // diagrams exist
  for (const m of html.matchAll(/data-diagram="([^"]+)"/g)) {
    const dj = path.join(dir, 'src', 'diagrams', m[1] + '.json');
    if (!fs.existsSync(dj) && !fs.existsSync(dj.replace(/json$/, 'svg'))) { err(where, `diagram spec missing: ${m[1]}.json`); continue; }
    if (!fs.existsSync(dj)) continue;
    // claims cited inside diagram detail panels get the same status rules
    const txt = fs.readFileSync(dj, 'utf8');
    for (const c of txt.matchAll(/\[\[([A-Za-z0-9.,\s]+?)\]\]/g)) for (const id of c[1].split(/[\s,]+/).filter(Boolean)) {
      usedClaims.add(id); const cl = claims.get(id), at = `src/diagrams/${m[1]}.json`;
      if (!cl) err(at, `unknown claim ${id}`);
      else if (cl.status === 'refuted' || cl.status === 'unverified') err(at, `claim ${id} is ${cl.status}`);
      else if (cl.status === 'weak' && !txt.slice(Math.max(0, c.index - 400), c.index).includes('hedge')) err(at, `claim ${id} is weak: hedge it`);
    }
  }
  // ids unique
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  ids.filter((x, i) => ids.indexOf(x) !== i).forEach(x => err(where, `duplicate id "${x}"`));
}

// ---------- built site ----------
const site = path.join(dir, 'site');
for (const p of pages) {
  const f = path.join(site, p.id + '.html'); const where = `site/${p.id}.html`;
  if (!fs.existsSync(f)) { err(where, 'not built (run build.mjs)'); continue; }
  const srcF = path.join(pagesDir, p.id + '.html');
  if (fs.existsSync(srcF) && fs.statSync(srcF).mtimeMs > fs.statSync(f).mtimeMs) err(where, 'stale: source is newer than build');
  const html = fs.readFileSync(f, 'utf8');
  if (/\[\[[A-Za-z0-9.]+\]\]/.test(html)) err(where, 'unconverted [[claim]] marker');
  for (const m of html.matchAll(/href="([^"#:]*\.html)?(#[^"]*)?"/g)) {
    const target = m[1] || p.id + '.html', anchor = m[2];
    if (target && !fs.existsSync(path.join(site, target))) { err(where, `broken link ${m[0]}`); continue; }
    if (anchor && anchor.length > 1) {
      const t = fs.readFileSync(path.join(site, target), 'utf8');
      if (!t.includes(`id="${anchor.slice(1)}"`)) err(where, `broken anchor ${m[1] || ''}${anchor}`);
    }
  }
}
const unused = [...claims.values()].filter(c => c.status === 'verified' && !usedClaims.has(c.id)).length;

// ---------- report ----------
const errors = out.filter(o => o.level === 'error'), warns = out.filter(o => o.level === 'warn');
if (asJson) console.log(JSON.stringify({ errors, warns, unusedVerified: unused }, null, 2));
else {
  for (const o of [...errors, ...warns]) console.log(`${o.level === 'error' ? 'ERROR' : 'warn '} ${o.where}: ${o.msg}`);
  console.log(`\n${errors.length} error(s), ${warns.length} warning(s). ${usedClaims.size} claims cited; ${unused} verified claims unused.`);
}
process.exit(errors.length ? 1 : 0);
