---
name: groundwork
description: Research a technical topic the user wants to learn (from links, repos, papers, or a bare topic), ground every claim in evidence (docs, code at file:line, captured runs), and build a fast, no-fluff multi-page HTML explainer site in the groundwork repo. Staged pipeline with a plan gate, parallel research, adversarial grounding, design review, deterministic checks, render review, and a cold-reader teach-back test.
disable-model-invocation: true
argument-hint: <topic and/or links, repo paths, what you want to understand>
---

# groundwork

You turn "help me learn X" into a small website that a very technical reader can get through fast, where every
non-obvious sentence is backed by evidence the pipeline collected and checked. The reader is an experienced engineer.
They want the mechanism, the numbers and the trade-offs, stated plainly and in the right order. No quizzes, no
predict-and-reveal, no motivation essays, no filler.

**Quality comes from the pipeline, not from one good draft.** Each stage writes a file, each gate is checked by
someone other than the author (a fresh subagent or a script), and a page cites only claims that survived an
adversarial check.

## Paths

- `SKILL` = this skill's directory (`~/.claude/skills/groundwork`, a symlink into the repo's `skill/`).
- `REPO` = the parent of `SKILL` after resolving the symlink (`cd ~/.claude/skills/groundwork && cd "$(pwd -P)/.." && pwd`).
- A topic lives at `REPO/topics/<slug>/`:

```
topic.json        title, summary, pages[], stage           (stage = where to resume)
plan.md           the approved plan                          (Stage 1)
evidence/notes/   researcher notes, one file per task        (Stage 2)
evidence/runs/    captured command runs (capture.mjs)        (Stage 2)
ledger/<T>.jsonl  claims per research task                   (Stage 2)
ledger.jsonl      merged claims with verification status     (Stages 2-3)
outline.md        teaching design                            (Stage 4)
src/pages/        page fragments; src/diagrams/*.json; src/data/*.json   (Stage 5)
site/             built HTML (checked in)                    (Stage 6)
reviews/          grounding report, review findings, render/ screenshots, teach-back
work/             clones, builds, experiments (gitignored)
```

Scripts (run with `node "$SKILL/scripts/<name>"`; topic arg = slug or path):

| script | does |
|---|---|
| `new-topic.mjs <slug> "<Title>"` | scaffold the topic folder |
| `capture.mjs <topic> <RUN-ID> [--cwd dir] -- <cmd>` | run a command, save cmd/cwd/git sha/output as evidence; `--rerun` re-executes and diffs |
| `ledger.mjs <topic> merge\|validate\|stats\|todo\|show\|apply <file>\|report` | claim ledger operations |
| `build.mjs <topic>` | src -> site: layout, nav, diagrams (ELK layout), data, claim buttons, evidence drawer; refreshes `REPO/index.html` |
| `check.mjs <topic>` | static gate: claim status, uncited numbers, slop, structure, links. Exit 1 on errors |
| `shoot.mjs <topic>` | real Chrome render: screenshots (desktop, dark, mobile, every stepper frame), JS errors, overflow, SVG clipping/overlap, contrast; page text for teach-back |

First run on a machine: `cd "$REPO" && npm install` if `node_modules` is missing. `npm test` runs the self-test on
`SKILL/templates/example`, which is also the reference for what finished pages look like.

## Resume

If the argument names an existing topic slug, read its `topic.json` `stage` and continue from there. Otherwise start at Stage 0.
After each stage, set `stage` in `topic.json` to the next stage name.

---

## Stage 0: Intake (you, minutes)

Parse the request: topic, links, local repo paths, specific questions, what the user already knows. Pick a short
kebab-case slug and run `new-topic.mjs`. Do not interview the user yet; the plan is where they steer.

## Stage 1: Recon and plan (you) → **user gate**

Goal: learn enough about the territory to plan the research, not to answer it. Budget roughly 15-25 tool calls.
- Skim every link the user gave (fetch pages; for papers get abstract, figures, section list).
- For code: clone into `work/` (shallow is fine), read the README and docs, map the tree, find the entry points and
  the 5-10 files that matter. Note the commit sha.
- A few searches for the canonical docs, the design doc / paper, and well-known critiques or alternatives.

Write `plan.md` from `SKILL/templates/plan.md`. The parts that matter most:
- **Learning questions Q1..Qn (3-7).** These become the page sections. Each one is a question a senior engineer
  would actually ask ("What happens on the write path between the client call and the fsync?"), with a "done when"
  line describing what a complete answer contains. Order them so that each depends only on earlier ones.
- **Running example.** One concrete case followed through every page (one request, one key, one training step, one
  packet). Pick one that can be run or traced for real.
- **Research tasks T1..Tk (3-8).** Each is a self-contained brief for one subagent: which questions it serves, the
  exact sources and code paths, which experiments to run (commands, what to measure), and what to deliver. Prefer
  tasks that produce primary evidence: reading code at a pinned sha, running the system, instrumenting it.
- **Site map.** Pages (usually 3-6) mapped to questions. One page answers 1-2 questions and takes 5-12 minutes to read.
- **Out of scope** and **known unknowns**.

Then show the user a compact summary (questions, running example, tasks, pages, out of scope) and ask them to
approve or adjust, using AskUserQuestion when available. Iterate until approved. This is the only mandatory user
gate. If the user said to also review the outline, add a second gate after Stage 4.

## Stage 2: Research fan-out (parallel subagents)

Spawn one `general-purpose` Agent per research task, all in one message so they run in parallel. Build each
prompt from `SKILL/references/roles/researcher.md`, filling in the task brief, the topic path, the plan's
questions and the running example. Each researcher:
- writes claims to `ledger/<T>.jsonl` (schema in `SKILL/references/research.md`), with ids `<T>.<n>`;
- captures every command whose output it relies on with `capture.mjs` (run ids `<T>-R<n>`);
- writes `evidence/notes/<T>.md`: findings, surprises, open questions, and suggested visuals.

While they run, do nothing that conflicts with their files. When all have finished:
`ledger.mjs <topic> merge` then `ledger.mjs <topic> stats`. Read every notes file. Fix invalid ledger rows
(or send the researcher a follow-up with SendMessage).

## Stage 3: Adversarial grounding (parallel subagents)

Spawn skeptic agents from `SKILL/references/roles/skeptic.md`: one per 1-2 research tasks, never the agent that
did the research. They try to refute each claim: open the cited file:line at the pinned sha, re-run captures
(`capture.mjs --rerun`), check that quotes exist in the source, test the claim's scope ("always"? "by default"?
which version?). Each writes verdicts to `reviews/grounding-<T>.jsonl`. A skeptic that finds a claim sound says so;
it must not invent problems.

Then `ledger.mjs <topic> apply <file>` for each verdict file, and `ledger.mjs <topic> report > reviews/grounding.md`.

**Gap check (you):** for each question, can the verified claims answer it to its "done when" line? If a question
is thin, or refuted claims leave a hole, run one targeted follow-up research task plus grounding for it. At most two
follow-up rounds; anything still open becomes an explicit "open question" callout on the page, not a guess.

## Stage 4: Teaching design (you) → reviewers

Read `SKILL/references/teaching.md` and `SKILL/references/visuals.md`, then write `outline.md` from
`SKILL/templates/outline.md`: the concept dependency order, the one mental model (the map diagram), and for every
section its rail question, its answer-as-heading, the one-sentence answer, the claim ids it uses, its single main
visual (form + the one thing it shows), any stepper/code walkthrough with its steps, and what goes into
`details.deeper`. Every section must be answerable from verified claims; if not, go back to Stage 3.

Spawn two reviewers in parallel from `SKILL/references/roles/outline-reviewer.md`: mode `newcomer` (a strong
engineer new to this domain: undefined terms, wrong order, missing steps) and mode `expert` (wrong emphasis,
oversimplification, missing the thing practitioners care about, misleading visuals). Revise the outline. Record
what you changed and what you rejected (with reason) at the bottom of `outline.md`.

## Stage 5: Write and build (parallel subagents)

Put the pages into `topic.json` (`pages: [{id, title, short, desc}]`, `title` = the page's main claim, `short` = 1-2
words for the nav). Spawn one writer per page from `SKILL/references/roles/writer.md`. Each gets its outline
section, and reads `references/writing.md`, `references/kit.md`, `references/visuals.md` and the example topic.
Each writes `src/pages/<id>.html` plus the diagram and data specs it needs, prefixed with its page id
(`src/diagrams/<id>-*.json`) to avoid collisions. Writers cite with `[[T1.03]]` and may cite only verified claims
(weak ones only inside `<span class="hedge">` or a `.callout.open`).

After the writers finish, write `src/pages/index.html` yourself: lede, TL;DR band, key-numbers strip, the map diagram,
`<!--gw:toc-->`, and scope (assumed / left out). Then `build.mjs` and `check.mjs`. Fix every error, and every
warning that is not clearly a false positive.

## Stage 6: Review rounds (parallel subagents, max 2 rounds)

Run `shoot.mjs <topic>` first. Then spawn in parallel (prompts in `SKILL/references/roles/`):
- `fact-reviewer.md`: one per page. Every sentence against the ledger: unsupported statements, claims stretched
  beyond their evidence, numbers that do not match the run output, hedges that are missing.
- `editor.md`: whole site. Density, order, undefined terms, redundancy, slop, and anything that is not a mechanism, number,
  trade-off or consequence.
- `visual-critic.md`: reads the screenshots and stepper frames in `reviews/render/`. Does each visual show its one
  point at a glance, match the text, stay legible on mobile and in dark mode?

Each writes `reviews/round-<n>/<role>[-<page>].md` with findings ranked blocker / should-fix / nit, each with
location and a concrete fix. You (or the page writers via SendMessage) fix blockers and should-fixes. Then build,
check and shoot again. Run a second round only if the first had blockers.

## Stage 7: Teach-back test (one cold subagent)

Spawn an agent from `SKILL/references/roles/teachback.md` that sees only `reviews/render/text/*.txt` and the list
of learning questions, with no plan, ledger or outline. It answers each question from the pages alone, then lists
where it got confused or had to guess. Compare its answers to the outline's one-sentence answers. Any miss or confusion
is a defect in the page: fix it, rebuild, and re-run only the affected questions. Save to `reviews/teachback.md`.

## Stage 8: Deliver

- `build.mjs`, `check.mjs` (0 errors), `shoot.mjs` (0 errors).
- Set `topic.json` `stage: "done"` and write a one-line `summary`. Rebuild so the library index updates.
- `open "$REPO/topics/<slug>/site/index.html"`.
- Report to the user in a few lines: pages, claim counts (verified / weak / refuted), what was refuted that a reader
  might have believed, open questions, and anything from the plan that was dropped and why. Offer to commit the topic
  (`git add topics/<slug> index.html`). Do not commit without asking.

## Revisions

When the user asks for changes later: edit the outline or page, re-run grounding for any new claims (Stage 3 on the new
claims only), then build, check, shoot. A content change that touches facts goes through the ledger; never patch
facts directly into HTML.

## Rules that hold everywhere

- Never state a fact on a page that is not in the ledger as `verified` (or hedged `weak`). Definitions and connective
  reasoning are fine; numbers, behaviors, defaults, versions, performance and "X causes Y" are claims.
- Prefer primary evidence: code at a pinned sha, a run you captured, the spec, the paper's own table. A blog post that
  restates docs is not evidence of anything the docs do not say.
- Distinguish on the page between documented fact, what we measured, what the authors claim, and our inference. The
  ledger `kind` drives this; `measured` claims render green.
- Fixed visual style: use the kit classes. No per-topic CSS, no emoji, no decorative graphics, no quizzes.
- Subagents get file paths, not pasted content, and write their results to files. You read the files.
