#!/usr/bin/env node
// End-to-end smoke test of the tooling on the bundled example topic (skill/templates/example).
// Copies it to <repo>/.selftest/example, captures real git runs, merges the ledger, builds, checks, renders.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SKILL, REPO } from './lib/common.mjs';

const T = path.join(REPO, '.selftest', 'example');
fs.rmSync(T, { recursive: true, force: true });
fs.cpSync(path.join(SKILL, 'templates', 'example'), T, { recursive: true });
for (const d of ['work', 'evidence/runs', 'evidence/notes', 'reviews', 'site']) fs.mkdirSync(path.join(T, d), { recursive: true });
fs.writeFileSync(path.join(T, 'ledger.jsonl'), '');

const S = f => path.join(SKILL, 'scripts', f);
let failed = 0;
function step(name, file, args, { allowFail = false } = {}) {
  process.stdout.write(`\n=== ${name}\n`);
  const r = spawnSync(process.execPath, [S(file), ...args], { stdio: 'inherit' });
  if (r.status !== 0 && !allowFail) { failed++; console.log(`--- ${name} FAILED (exit ${r.status})`); }
  return r.status;
}
const git = 'git -c user.name=A -c user.email=a@example.com -c init.defaultBranch=main';
step('capture T1-R1', 'capture.mjs', [T, 'T1-R1', '--', `rm -rf demo && ${git} init -q demo && cd demo && printf 'hello\\n' > a.txt && git hash-object a.txt && printf 'blob 6\\0hello\\n' | shasum -a 1`]);
step('capture T1-R2', 'capture.mjs', [T, 'T1-R2', '--', `cd demo && git add a.txt && ${git} commit -qm first && git cat-file -p HEAD | sed -E 's/[0-9]{10} [+-][0-9]{4}/<time>/'`]);
step('capture T1-R3', 'capture.mjs', [T, 'T1-R3', '--', `cd demo && find .git/objects -type f | grep -v -e pack -e info | sort && git count-objects -v | head -1`]);
step('capture T1-R4', 'capture.mjs', [T, 'T1-R4', '--', `cd demo && for o in $(git rev-parse HEAD:a.txt HEAD^{tree} HEAD); do printf '%s %s raw=%s zlib=%s\\n' $(git cat-file -t $o) $o $(( $(git cat-file -s $o) + $(printf '%s %s' $(git cat-file -t $o) $(git cat-file -s $o) | wc -c) + 1 )) $(wc -c < .git/objects/$(echo $o | cut -c1-2)/$(echo $o | cut -c3-)); done`]);
step('rerun T1-R1', 'capture.mjs', [T, 'T1-R1', '--rerun']);
step('ledger merge', 'ledger.mjs', [T, 'merge']);
step('ledger stats', 'ledger.mjs', [T, 'stats']);
step('build', 'build.mjs', [T]);
step('check', 'check.mjs', [T]);
step('shoot', 'shoot.mjs', [T]);
console.log(failed ? `\nSELFTEST: ${failed} step(s) failed` : '\nSELFTEST: all steps passed');
console.log(`output: ${T}/site/index.html`);
process.exit(failed ? 1 : 0);
