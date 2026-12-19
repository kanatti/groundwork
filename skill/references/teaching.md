# Teaching design for a very technical reader

The reader is a strong engineer who wants to understand this topic quickly and correctly. Optimize for the time it
takes them to build a mental model they can reason with: predict behavior, debug, choose between options.

What the learning-science evidence supports, and how it maps here (effect sizes from Mayer's corpus,
Cromley & Chen 2025, and the worked-example literature):
- **Coherence, the biggest effect (g ≈ 1.0): cut everything that does not teach.** No decorative visuals, history
  asides, motivation paragraphs or restated headings.
- **Words plus an informative visual (g ≈ 0.7): pair each mechanism with a diagram that carries structure.**
  Decoration does not count.
- **Worked examples, for novices to a domain: walk through a real trace with real values** before generalizing.
  Experts skip ahead (the expertise reversal effect), so put the derivation in `details.deeper` and keep the main
  line tight.
- **Concrete before abstract (concreteness fading): show the specific case first** (this request, these bytes), then
  name the general rule.
- **Self-explanation, done without quizzes: end sections on consequences** ("so a slow follower cannot block commits,
  because...") so the reader rehearses the reasoning without being quizzed.
- "Learning styles" are debunked. Do not tailor anything to them.

## Structure

1. **Learning questions drive everything.** Each section answers one question shown in the rail (`Q2`). The heading
   states the answer as a claim ("The leader commits once a majority has the entry"), not a topic ("Commitment").
   The first line under it (`p.ans`) is the one-sentence answer. Someone who reads only headings and answer lines
   gets the skeleton of the whole topic.
2. **One mental model, introduced once.** The overview page has the map: one diagram of the parts and how they
   connect. Each page can re-show the map with its part highlighted (`data-hl="node1,node2"`) so the reader always
   knows where they are. Do not stack metaphors. Technical analogies to systems the reader likely knows are useful
   ("like a WAL in Postgres, except..."); cute analogies are not.
3. **Dependency order.** List concepts and what each needs. A section may use only terms defined earlier or in
   itself. Define a term at first use, in one clause, with `<dfn>`; give recurring jargon a `.tm` tooltip.
4. **Running example.** The same concrete case appears on every page, so the reader's working memory carries one
   example forward.
5. **Mechanism → evidence → consequence.** In a section: state the answer, show how it works (diagram, stepper,
   code), show it really happens (captured run, numbers), then state what follows from it (trade-offs, failure
   modes, what you would change and what breaks).
6. **Edges and failure modes** get their own section or callouts. "What happens when X fails" and "the default that
   bites" are often the most valuable content.
7. **Misconceptions** go in a `.callout.wrong` only when the evidence shows a common belief is false ("The docs
   imply X; the code does Y"). Do not invent strawmen.
8. **Layered depth.** Main line: what everyone needs. `details.deeper`: derivations, edge cases, full code, extra
   measurements. Evidence drawer: sources. A reader can skip every `deeper` block and still have a correct model.

## Density and pace

- 5-12 minutes per page, 1-2 questions per page, 2-4 sections per page.
- A section is about 150-450 words of prose plus at most one main visual. If it needs more, split it or move detail
  into `deeper`.
- Every paragraph must contain a mechanism, number, trade-off or consequence. Delete any paragraph you can remove
  without losing one of those.
- Prefer a table whenever three or more things are compared on two or more attributes.
- Code excerpts: 5-25 lines, the real code (from the pinned sha) with a source line above it; elide with `// …`.
  Walk through longer code with a code walkthrough, not a wall of code.

## Overview page (index)

The lede says what the thing is and what it is for, in two sentences. Then a TL;DR of 3-5 bullets that are each a
real takeaway with a citation, an optional key-numbers strip (only numbers that matter), the map diagram with a "how
to read it" caption, the page list, and scope: what the reader is assumed to know and what is left out.
