# groundwork

A Claude Code skill for learning technical topics fast. You give it a topic and links; it plans the research with
you, fans out research agents (reading code, running things), checks every claim adversarially, and builds a
no-fluff multi-page HTML site where each statement links to its evidence. The repo also holds the sites it makes,
one folder per topic, so explanations accumulate and get checked in.

Open `index.html` for the library of topics.

## Use

```
/groundwork how raft commits a write in etcd  https://raft.github.io/raft.pdf  https://github.com/etcd-io/raft
/groundwork raft            # resume an existing topic by slug
```

Pipeline: intake → recon + plan (**you approve**) → parallel research → adversarial grounding → teaching design +
newcomer/expert review → parallel page writing → static checks → render review (screenshots) → cold-reader
teach-back test → deliver. Details in `skill/SKILL.md`.

## Layout

```
skill/                 the skill (symlinked to ~/.claude/skills/groundwork)
  SKILL.md             orchestrator: stages, gates, rules
  references/          research rules, teaching design, writing voice, visuals, kit catalog
  references/roles/    prompts for each subagent role
  kit/                 gw.css + gw.js: the fixed visual style and components
  scripts/             new-topic, capture, ledger, build, check, shoot, selftest
  templates/           page layout, plan/outline templates, example topic (also the self-test)
topics/<slug>/         one explanation: plan, evidence, ledger, outline, src, built site/
index.html             generated library page
```

## Setup

```
npm install
ln -s "$PWD/skill" ~/.claude/skills/groundwork
npm test               # builds, checks and renders the example topic in real Chrome
```

Needs Node 18+ and Google Chrome (used headless by playwright-core for render checks).
