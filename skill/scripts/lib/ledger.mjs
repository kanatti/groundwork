// Claim ledger: one JSON object per line in <topic>/ledger.jsonl (merged) and <topic>/ledger/<task>.jsonl (per research task).
import fs from 'node:fs';
import path from 'node:path';

export const KINDS = ['fact', 'measured', 'claimed', 'inferred'];
export const STATUSES = ['unverified', 'verified', 'weak', 'refuted'];
export const EV_TYPES = ['code', 'doc', 'paper', 'web', 'run', 'spec', 'issue'];

export function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').map((l, i) => [l.trim(), i + 1]).filter(([l]) => l && !l.startsWith('//')).map(([l, n]) => {
    try { return JSON.parse(l); } catch (e) { throw new Error(`${file}:${n}: invalid JSON: ${e.message}`); }
  });
}
export function writeJsonl(file, rows) {
  fs.writeFileSync(file, rows.map(r => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));
}
export function loadLedger(topicDir) { return readJsonl(path.join(topicDir, 'ledger.jsonl')); }

export function validateClaim(c) {
  const errs = [];
  if (!c.id || !/^[A-Za-z][A-Za-z0-9]*\.\d+$/.test(c.id)) errs.push(`bad id "${c.id}" (want TASK.N, e.g. T3.07)`);
  if (!c.claim || typeof c.claim !== 'string') errs.push('missing claim text');
  if (!KINDS.includes(c.kind)) errs.push(`kind must be one of ${KINDS.join('|')}`);
  if (!STATUSES.includes(c.status)) errs.push(`status must be one of ${STATUSES.join('|')}`);
  if (!Array.isArray(c.evidence) || !c.evidence.length) { if (c.kind !== 'inferred') errs.push('needs at least one evidence item'); }
  else c.evidence.forEach((e, i) => {
    if (!EV_TYPES.includes(e.type)) errs.push(`evidence[${i}].type must be one of ${EV_TYPES.join('|')}`);
    if (!e.ref && !e.url && !e.run) errs.push(`evidence[${i}] needs ref, url or run`);
    if (e.type === 'run' && !e.run) errs.push(`evidence[${i}] of type run needs run id (from capture.mjs)`);
    if (e.type === 'code' && e.ref && !/:\d+/.test(e.ref)) errs.push(`evidence[${i}] code ref should be path:line[-line][@sha]`);
  });
  if (c.kind === 'inferred' && !(c.from && c.from.length)) errs.push('inferred claims must list "from": [claim ids] they rest on');
  return errs;
}

export function loadRun(topicDir, id) {
  const f = path.join(topicDir, 'evidence', 'runs', id + '.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
}
