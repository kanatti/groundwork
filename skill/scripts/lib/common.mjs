import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const REPO = path.resolve(SKILL, '..');
export const TOPICS = path.join(REPO, 'topics');

// Accept a slug ("raft") or a path to a topic folder.
export function topicDir(arg) {
  if (!arg) die('usage: <topic-slug-or-path>');
  const p = fs.existsSync(arg) && fs.statSync(arg).isDirectory() ? path.resolve(arg) : path.join(TOPICS, arg);
  if (!fs.existsSync(path.join(p, 'topic.json'))) die(`not a topic folder (no topic.json): ${p}`);
  return p;
}
export function readTopic(dir) { return JSON.parse(fs.readFileSync(path.join(dir, 'topic.json'), 'utf8')); }
export function die(msg) { console.error('error: ' + msg); process.exit(2); }
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function listFiles(dir, ext) { return fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith(ext)).sort() : []; }
