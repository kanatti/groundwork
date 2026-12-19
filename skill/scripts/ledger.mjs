#!/usr/bin/env node
// Claim ledger tool.
//   node ledger.mjs <topic> merge              ledger/*.jsonl -> ledger.jsonl (validates; keeps statuses set by verification files)
//   node ledger.mjs <topic> validate           schema check of ledger.jsonl
//   node ledger.mjs <topic> stats              counts per question / kind / status
//   node ledger.mjs <topic> show <ID...>       print claims
//   node ledger.mjs <topic> todo               unverified claims grouped by research task (input for skeptic agents)
//   node ledger.mjs <topic> apply <file>       apply verdicts: jsonl lines {"id","status","check", "claim"?:"reworded", "evidence"?:[...] }
//   node ledger.mjs <topic> report             markdown summary for the user (refuted, weak, gaps per question)
import fs from 'node:fs';
import path from 'node:path';
import { topicDir, readTopic, die } from './lib/common.mjs';
import { readJsonl, writeJsonl, validateClaim, loadLedger } from './lib/ledger.mjs';

const [topicArg, cmd, ...rest] = process.argv.slice(2);
const dir = topicDir(topicArg);
const main = path.join(dir, 'ledger.jsonl');

function validateAll(rows, label) {
  let bad = 0; const seen = new Set();
  for (const c of rows) {
    const errs = validateClaim(c);
    if (seen.has(c.id)) errs.push('duplicate id');
    seen.add(c.id);
    if (errs.length) { bad++; console.log(`${label} ${c.id || '?'}: ${errs.join('; ')}`); }
  }
  const ids = new Set(rows.map(c => c.id));
  for (const c of rows) for (const f of c.from || []) if (!ids.has(f)) { bad++; console.log(`${label} ${c.id}: "from" references unknown claim ${f}`); }
  return bad;
}

switch (cmd) {
  case 'merge': {
    const existing = new Map(loadLedger(dir).map(c => [c.id, c]));
    const parts = fs.readdirSync(path.join(dir, 'ledger')).filter(f => f.endsWith('.jsonl')).sort();
    const merged = new Map();
    for (const f of parts) for (const c of readJsonl(path.join(dir, 'ledger', f))) {
      if (merged.has(c.id)) { console.log(`duplicate id ${c.id} in ${f}; skipping`); continue; }
      const old = existing.get(c.id);
      // a claim already judged in the main ledger is authoritative; re-merging must not reset it
      merged.set(c.id, old && old.status !== 'unverified' ? old : c);
    }
    for (const [id, c] of existing) if (!merged.has(id)) merged.set(id, c); // claims added directly (e.g. inferred during design)
    const rows = [...merged.values()].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
    const bad = validateAll(rows, 'invalid');
    writeJsonl(main, rows);
    console.log(`merged ${rows.length} claims from ${parts.length} file(s); ${bad} invalid`);
    process.exit(bad ? 1 : 0);
  }
  case 'validate': { const bad = validateAll(loadLedger(dir), 'invalid'); console.log(bad ? `${bad} invalid` : 'ok'); process.exit(bad ? 1 : 0); }
  case 'stats': {
    const rows = loadLedger(dir), t = {};
    for (const c of rows) { const q = c.q || '-'; t[q] ??= { total: 0 }; t[q].total++; t[q][c.status] = (t[q][c.status] || 0) + 1; t[q][c.kind] = (t[q][c.kind] || 0) + 1; }
    console.log(`${rows.length} claims`);
    for (const [q, v] of Object.entries(t).sort()) console.log(`  ${q.padEnd(4)} ${String(v.total).padStart(3)}  verified ${v.verified || 0}  weak ${v.weak || 0}  refuted ${v.refuted || 0}  unverified ${v.unverified || 0}   | fact ${v.fact || 0} measured ${v.measured || 0} claimed ${v.claimed || 0} inferred ${v.inferred || 0}`);
    break;
  }
  case 'show': { const want = new Set(rest); for (const c of loadLedger(dir)) if (want.has(c.id)) console.log(JSON.stringify(c, null, 2)); break; }
  case 'todo': {
    const by = {};
    for (const c of loadLedger(dir)) if (c.status === 'unverified') (by[c.by || c.id.split('.')[0]] ??= []).push(c.id);
    for (const [k, v] of Object.entries(by)) console.log(`${k}: ${v.join(' ')}`);
    break;
  }
  case 'apply': {
    const f = rest[0]; if (!f) die('apply <verdicts.jsonl>');
    const rows = loadLedger(dir), byId = new Map(rows.map(c => [c.id, c]));
    let n = 0;
    for (const v of readJsonl(f)) {
      const c = byId.get(v.id); if (!c) { console.log(`unknown claim ${v.id}`); continue; }
      if (!['verified', 'weak', 'refuted'].includes(v.status)) { console.log(`${v.id}: bad status ${v.status}`); continue; }
      c.status = v.status; c.check = v.check;
      if (v.claim && v.claim !== c.claim) { c.original = c.original || c.claim; c.claim = v.claim; c.reworded = true; }
      if (v.evidence) c.evidence = [...(c.evidence || []), ...v.evidence];
      n++;
    }
    writeJsonl(main, rows);
    console.log(`applied ${n} verdict(s)`);
    break;
  }
  case 'report': {
    const rows = loadLedger(dir), topic = readTopic(dir);
    const g = s => rows.filter(c => c.status === s);
    console.log(`# Grounding report: ${topic.title}\n`);
    console.log(`${rows.length} claims: ${g('verified').length} verified, ${g('weak').length} weak, ${g('refuted').length} refuted, ${g('unverified').length} unverified.\n`);
    if (g('refuted').length) { console.log('## Refuted (will not appear on pages)'); g('refuted').forEach(c => console.log(`- **${c.id}** ${c.original || c.claim}\n  - ${c.check || ''}`)); console.log(); }
    if (g('weak').length) { console.log('## Weak (may appear only hedged)'); g('weak').forEach(c => console.log(`- **${c.id}** ${c.claim}\n  - ${c.check || ''}`)); console.log(); }
    const reworded = rows.filter(c => c.reworded);
    if (reworded.length) { console.log('## Reworded by verification'); reworded.forEach(c => console.log(`- **${c.id}** was: ${c.original}\n  now: ${c.claim}`)); console.log(); }
    const qs = [...new Set(rows.map(c => c.q).filter(Boolean))].sort();
    console.log('## Coverage per question'); qs.forEach(q => console.log(`- ${q}: ${rows.filter(c => c.q === q && c.status === 'verified').length} verified`));
    break;
  }
  default: die('commands: merge | validate | stats | show <ids> | todo | apply <file> | report');
}
