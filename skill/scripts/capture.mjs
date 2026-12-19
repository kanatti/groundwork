#!/usr/bin/env node
// Run a command and save it as evidence: evidence/runs/<id>.json (+ .log with full output, gitignored).
// usage:
//   node capture.mjs <topic> <RUN-ID> [--cwd <dir>] [--timeout <sec>] -- <command...>
//   node capture.mjs <topic> <RUN-ID> --rerun       re-execute a saved run, store <id>.rerun.json, print a diff summary
// RUN-ID: letters/digits/dashes, e.g. T2-R1. The command runs through /bin/sh -c in --cwd (default: <topic>/work).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execSync } from 'node:child_process';
import os from 'node:os';
import { topicDir, die } from './lib/common.mjs';

const argv = process.argv.slice(2);
const dd = argv.indexOf('--');
const head = dd >= 0 ? argv.slice(0, dd) : argv, cmdParts = dd >= 0 ? argv.slice(dd + 1) : [];
const [topicArg, id] = head;
const dir = topicDir(topicArg);
if (!id || !/^[A-Za-z0-9-]+$/.test(id)) die('RUN-ID required (letters, digits, dashes)');
const opt = k => { const i = head.indexOf(k); return i >= 0 ? head[i + 1] : undefined; };
const runsDir = path.join(dir, 'evidence', 'runs');
fs.mkdirSync(runsDir, { recursive: true });
const MAX = 20000; // chars of stdout/stderr kept in the checked-in json

function sh(c, cwd) { try { return execSync(c, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return null; } }
function run(cmd, cwd, timeout) {
  const t0 = Date.now();
  const r = spawnSync('/bin/sh', ['-c', cmd], { cwd, encoding: 'utf8', timeout: timeout * 1000, maxBuffer: 256 * 1024 * 1024 });
  return {
    cmd, cwd: path.relative(dir, cwd) || '.', exit: r.status, signal: r.signal || undefined, ms: Date.now() - t0,
    when: new Date().toISOString(), host: `${os.platform()} ${os.release()} ${os.arch()} ${os.cpus()[0]?.model || ''} x${os.cpus().length}`,
    git: sh('git rev-parse HEAD', cwd) ? { sha: sh('git rev-parse HEAD', cwd), remote: sh('git config --get remote.origin.url', cwd), dirty: !!sh('git status --porcelain', cwd) } : undefined,
    stdoutFull: r.stdout || '', stderrFull: (r.stderr || '') + (r.error ? '\n[spawn error] ' + r.error.message : '')
  };
}
function save(file, rec) {
  const { stdoutFull, stderrFull, ...rest } = rec;
  const trunc = s => s.length > MAX ? s.slice(0, MAX) + `\n…[truncated ${s.length - MAX} chars; full output in ${path.basename(file, '.json')}.log]` : s;
  fs.writeFileSync(file, JSON.stringify({ ...rest, stdout: trunc(stdoutFull), stderr: trunc(stderrFull) }, null, 2) + '\n');
  fs.writeFileSync(file.replace(/\.json$/, '.log'), `$ ${rec.cmd}\n# cwd ${rec.cwd} exit ${rec.exit}\n${stdoutFull}\n--- stderr ---\n${stderrFull}`);
}

if (head.includes('--rerun')) {
  const f = path.join(runsDir, id + '.json');
  if (!fs.existsSync(f)) die(`no saved run ${id}`);
  const orig = JSON.parse(fs.readFileSync(f, 'utf8'));
  const rec = run(orig.cmd, path.resolve(dir, orig.cwd), +(opt('--timeout') || 600));
  save(path.join(runsDir, id + '.rerun.json'), rec);
  const a = (orig.stdout || '').split('\n'), b = rec.stdoutFull.split('\n');
  let same = 0; a.forEach((l, i) => { if (b[i] === l) same++; });
  console.log(`rerun ${id}: exit ${orig.exit} -> ${rec.exit}; ${same}/${a.length} stdout lines identical; ${rec.ms} ms`);
  if (orig.git && rec.git && orig.git.sha !== rec.git.sha) console.log(`note: git sha changed ${orig.git.sha} -> ${rec.git.sha}`);
  const diffs = a.map((l, i) => [l, b[i], i]).filter(([x, y]) => x !== y).slice(0, 15);
  diffs.forEach(([x, y, i]) => console.log(`  L${i + 1}\n    was: ${x}\n    now: ${y ?? '(missing)'}`));
  process.exit(0);
}
if (!cmdParts.length) die('command required after --');
const cwd = path.resolve(opt('--cwd') || path.join(dir, 'work'));
if (!fs.existsSync(cwd)) die(`cwd does not exist: ${cwd}`);
const f = path.join(runsDir, id + '.json');
if (fs.existsSync(f) && !head.includes('--force')) die(`run ${id} exists (use a new id, or --force to overwrite)`);
const rec = run(cmdParts.join(' '), cwd, +(opt('--timeout') || 600));
save(f, rec);
process.stdout.write(rec.stdoutFull.length > 6000 ? rec.stdoutFull.slice(0, 6000) + '\n…(see .log)\n' : rec.stdoutFull);
if (rec.stderrFull.trim()) process.stderr.write(rec.stderrFull.slice(0, 3000) + '\n');
console.log(`\n[captured ${id}: exit ${rec.exit}, ${rec.ms} ms${rec.git ? ', git ' + rec.git.sha.slice(0, 10) + (rec.git.dirty ? ' (dirty)' : '') : ''}]`);
