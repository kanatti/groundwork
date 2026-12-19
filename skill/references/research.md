# Research and evidence rules

The ledger is the product of research. Pages can only say what the ledger supports, so research quality sets the
ceiling for everything later.

## The claim ledger (`ledger/<T>.jsonl`, one JSON object per line)

```json
{"id":"T2.04","q":"Q2","by":"T2","kind":"fact","claim":"On commit, the leader appends the entry to its own log before sending AppendEntries to followers.","evidence":[{"type":"code","ref":"raft/raft.go:412-430@9f3c1e2","url":"https://github.com/org/repo/blob/9f3c1e2/raft/raft.go#L412-L430","quote":"r.raftLog.append(es...)\n\tr.bcastAppend()"}],"confidence":"high","status":"unverified"}
```

| field | rule |
|---|---|
| `id` | `<task>.<n>`, e.g. `T2.04`. Never reuse. |
| `q` | the learning question it serves (`Q1`...). |
| `by` | research task id. |
| `kind` | `fact` (documented or in code), `measured` (we ran it), `claimed` (authors/vendor claim we did not reproduce), `inferred` (our reasoning; add `"from": [ids]` listing the claims it rests on). |
| `claim` | one atomic, checkable statement. Specific scope: version, config, default vs configurable, conditions. No "always" unless the code says always. |
| `evidence` | one or more items, see below. |
| `confidence` | `high` / `med` / `low`: your honest view before verification. |
| `status` | researchers write `unverified`. Only skeptics change it (`verified`, `weak`, `refuted`). |

Evidence items:

| type | required | notes |
|---|---|---|
| `code` | `ref` = `path:line-line@sha` (path relative to repo root), `url` if the repo is public (permalink at the sha), `quote` = the key lines verbatim | pin the sha: `git -C work/<repo> rev-parse HEAD` |
| `run` | `run` = capture id, optional `lines` = "3-7" of stdout that matter | made with `capture.mjs` |
| `doc` / `spec` | `url`, `ref` (section name), `quote` verbatim (keep it short) | official docs, RFCs, specs |
| `paper` | `url`, `ref` (section/table/figure), `quote` or the number | say which table |
| `issue` | `url` to the issue/PR/commit, `quote` | for history, bugs, rationale |
| `web` | `url`, `quote` | weakest; use only for things with no primary source |

Atomicity test: if half the claim could be true and half false, split it. "Raft elects a leader with randomized
timeouts of 150-300 ms" is two claims (the mechanism; the default range, which belongs to a specific implementation
and config).

## Capturing runs

Anything you ran and rely on must be captured, so the skeptic can re-run it and the page can show it:

```sh
node "$SKILL/scripts/capture.mjs" <topic> T2-R1 --cwd work/etcd -- go test ./raft -run TestLeaderElection -v
node "$SKILL/scripts/capture.mjs" <topic> T2-R2 --cwd work/etcd -- 'grep -rn "electionTimeout" raft/*.go | head -20'
```

- Run in `work/`. Pin versions (checkout a tag or sha) before capturing.
- Make outputs deterministic where you can: fixed seeds, `sort`, strip timestamps with `sed`.
- For performance numbers: state the machine (capture records it), warm up, repeat (≥5 runs), report median and
  spread, and write the methodology in your notes. A single timing is an anecdote; ledger it as `low` confidence.
- Instrumenting code (adding a print or a counter in `work/`) is good evidence for "what actually happens". Keep the
  patch as `evidence/notes/<T>-<name>.patch` and mention it in the claim's evidence `note`.

## What good research looks like here

- **Trace the running example end to end** with real values: actual function names, actual bytes, actual timings.
  These traces become the steppers and code walkthroughs.
- **Find the why.** Design docs, commit messages, issue threads and code comments explain why the code is the way it
  is. Trade-offs and failure modes are what experienced readers want most.
- **Find the edges.** Limits, defaults that bite, configs that change behavior, known bugs, what happens under failure.
- **Find the numbers.** Sizes, latencies, counts, complexity, with their conditions.
- **Note surprises.** Anything that contradicts docs, folklore or the paper goes to notes with evidence. These often
  become the most valuable callouts.
- **Note candidate visuals** in your notes: "the 4-step handshake would make a good sequence stepper; values from T3-R2".

## Notes file (`evidence/notes/<T>.md`)

```
# T2: <task title>
## Answer sketch        per question: 3-6 lines answering it, citing claim ids
## Trace                the running example through this area, step by step, with claim ids
## Surprises            contradictions with docs/folklore, with claim ids
## Open questions       what you could not establish, and what would settle it
## Visual candidates    form + data source
## Sources read         list with one line each on what it was good for
```
