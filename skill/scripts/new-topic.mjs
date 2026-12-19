#!/usr/bin/env node
// Scaffold a topic folder. usage: node new-topic.mjs <slug> "<Title>"
import fs from 'node:fs';
import path from 'node:path';
import { TOPICS, die } from './lib/common.mjs';

const [slug, title] = process.argv.slice(2);
if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) die('usage: new-topic.mjs <slug: lowercase-kebab> "<Title>"');
const dir = path.join(TOPICS, slug);
if (fs.existsSync(dir)) die(`topic exists: ${dir}`);
for (const d of ['src/pages', 'src/diagrams', 'src/data', 'ledger', 'evidence/notes', 'evidence/runs', 'reviews', 'work', 'site']) fs.mkdirSync(path.join(dir, d), { recursive: true });
const topic = { slug, title: title || slug, summary: '', created: new Date().toISOString().slice(0, 10), stage: 'plan', pages: [] };
fs.writeFileSync(path.join(dir, 'topic.json'), JSON.stringify(topic, null, 2) + '\n');
fs.writeFileSync(path.join(dir, 'ledger.jsonl'), '');
fs.writeFileSync(path.join(dir, 'work', 'README.md'), 'Scratch area: clones, builds, experiments. Gitignored. Anything a page relies on must be captured into evidence/ via capture.mjs.\n');
console.log(dir);
