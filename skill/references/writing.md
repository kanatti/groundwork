# Writing: engineering voice, no fluff

Write like a senior engineer explaining a system to a peer at a whiteboard: precise, direct, concrete, no
performance.

## Rules

- **Lead with the answer.** The first sentence of a section or paragraph states the point. Support comes after.
- **Concrete nouns and real names.** `raftLog.append()`, `fsync`, "the follower at index 7", not "the component" or
  "the mechanism".
- **Numbers with units and conditions.** "p50 2.1 ms on loopback, 3 nodes, 1 KB values" rather than "fast". If you
  cannot give the conditions, the number does not go on the page.
- **Say who says so.** Mark the claim's status in the prose when it matters: "the paper reports", "we measured",
  "the docs say; the code at v3.5 does".
- **One idea per sentence; vary the length.** Most sentences under 25 words. Never above 40.
- **Define at first use**, in a clause: "the commit index (the highest log entry known to be durable on a majority)".
- **Active voice with a real subject.** "The leader sends", not "messages are sent".
- **Trade-offs explicitly.** "This buys X at the cost of Y; it hurts when Z."
- **No hedging fog.** Either the evidence supports it (state it) or it is weak (hedge once, specifically: "not
  verified beyond v1.2") or it is unknown (say so in an open-question callout).

## Banned (check.mjs flags most of these)

- Meta-narration: "In this section", "Let's dive in", "We'll see", "Here's the thing", "This is where it gets interesting".
- Filler openers: "At its core", "Put simply", "In short", "Essentially", "Basically", "Importantly", "Interestingly".
- Inflation: "crucial", "pivotal", "game-changing", "powerful", "robust", "elegant", "seamless", "magic", "under the hood".
- Minimizers: "simply", "just", "obviously", "clearly", "easy". They insult readers who find it hard.
- Rhetorical shapes: "It's not X, it's Y", "X isn't just A, it's B", setup-then-twist, aphoristic one-line closers,
  rhetorical questions as transitions, every heading as a slogan, triplets for rhythm.
- Summaries that repeat the section. Conclusions that restate the page. History unless it explains the design.
- Em dashes: at most one per paragraph. Use a comma, colon, parentheses or a new sentence.
- Emoji anywhere.

## Headings

- h2 = the section's answer as a plain claim, under about 12 words, no trailing period. Not a question (the question goes in the rail), not a pun.
- h3 = a sub-point label, short, plain.
- Page titles (`topic.json` `pages[].title`) are claims too: "Commits wait for a majority, not for everyone".

## Captions

A caption says what to look at and what it shows: "**Reading it:** the gap between the two lines is the cost of
fsync; it disappears with `--unsafe-no-fsync`." Never "Figure 3: Diagram of the system".

## Example rewrite

> Before: "At its core, Raft is a powerful consensus algorithm that plays a crucial role in distributed systems. Let's dive into how leader election works under the hood."
>
> After: "A Raft cluster has at most one leader per term. A follower that hears nothing for its election timeout (150-300 ms in etcd's defaults[[T1.04]]) becomes a candidate and asks the others for votes."
