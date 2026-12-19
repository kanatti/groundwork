# Kit: page building blocks

Pages are HTML fragments in `src/pages/<id>.html`. The build wraps them in the layout (nav, header, evidence list,
prev/next, assets) and wires up the components. Use only these classes; no inline styles, `<style>` blocks or
custom scripts. See `SKILL/templates/example/src/pages/` for a complete, passing example.

## Page fragment skeleton

```html
<!--gw {"lede":"One or two sentences: what this page establishes. May contain <code>."} -->

<section class="sec" id="write-path">
  <div class="rail"><span class="q">Q2</span><span class="qt">What happens between Put() and the reply?</span></div>
  <h2>The leader replies after a majority has the entry on disk</h2>
  <p class="ans">One-sentence answer.[[T2.04]]</p>
  <p>Body…</p>
  <figure class="fig wide" data-diagram="writepath-seq">…</figure>
</section>
```
- The meta comment is optional: `lede`, `eyebrow` (default "Part N of M"), `title` (default from topic.json).
- Section `id` = a short kebab slug, unique on the page. The rail holds the question; on overview pages use
  `<span class="k">Label</span>` instead of q/qt.
- Children of `.sec` sit in the 700px reading column. Add `wide` to span the full 1120px (figures, tables, code
  walkthroughs).

## Citations

`[[T2.04]]` or `[[T2.04, T3.01]]` immediately after the sentence's punctuation. The build turns them into numbered
buttons that open the evidence drawer (claim, status, quote, link, command and output), and lists the page's claims at
the bottom. Only `verified` claims. A `weak` claim must sit inside `<span class="hedge">…</span>` (dotted underline) or
in a `.callout.open`. `check.mjs` enforces this.

## Text-level

| markup | use |
|---|---|
| `<p class="ans">` | the one-sentence answer under an h2 |
| `<dfn>term</dfn>` | first definition of a term |
| `<span class="tm" data-def="short definition">term</span>` | recurring jargon with a hover/focus tooltip |
| `<code>`, `<kbd>` | identifiers, commands, keys |
| `<span data-v="bench:p50.leader" data-digits="1" data-suffix=" ms"></span>` | a number bound to `src/data/bench.json` |
| `data-v-delta="ds:a\|ds:b"`, `data-v-ratio`, `data-v-pct` | computed from two data paths (b−a, b/a, (b−a)/a·100); add `data-sign="1"` for "+" |
| `<span class="hedge">` | wraps a sentence resting on a weak claim |

## Blocks

```html
<div class="callout key"><span class="h">Key point</span><p>…</p></div>     <!-- the one thing to remember, max one per page -->
<div class="callout warn"><span class="h">Gotcha</span><p>…</p></div>       <!-- defaults that bite, footguns -->
<div class="callout wrong"><span class="h">Common belief</span><p>…</p></div> <!-- evidence-backed misconception -->
<div class="callout open"><span class="h">Open question</span><p>…</p></div>  <!-- what we could not establish -->

<details class="deeper"><summary>Why the timeout is randomized <span class="s">split votes</span></summary><div class="in">
  <p>…</p>
</div></details>

<div class="tw wide"><table class="cmp">
  <thead><tr><th></th><th>Raft</th><th>Multi-Paxos</th></tr></thead>
  <tbody><tr><th scope="row">Leader</th><td>required</td><td>optimization</td></tr></tbody>
</table></div>
<!-- td.num for right-aligned numbers, tr.hl to highlight a row, td.yes / td.no for colored verdicts -->

<div class="cols"><div>…</div><div>…</div></div>   <!-- side-by-side panels, stacks on mobile -->
```

## Code

```html
<p class="code-src"><a href="https://github.com/org/repo/blob/SHA/raft/raft.go#L412-L430">raft/raft.go:412-430</a> @ 9f3c1e2</p>
<pre class="n" data-start="412" data-lang="go"><code>func (r *raft) appendEntry(es ...pb.Entry) bool {
	…
}</code></pre>

<pre class="term" data-lang="sh"><code>$ etcdctl put k v
OK</code></pre>
```
- `class="n"` shows line numbers starting at `data-start`. `data-lang`: go, rust, c, py, js, sh, sql, none… (light
  tokenizer). HTML-escape `<`, `>` and `&` inside code.
- Terminal blocks show captured output. Say which run it came from in a `code-src` line.

## Figures

```html
<figure class="fig wide" data-diagram="writepath">
  <p class="fig-title">What it shows, as a statement</p>
  <!--svg-->                                   <!-- diagram goes here; without the marker it goes first -->
  <figcaption><b>Reading it:</b> …[[T2.04]]</figcaption>
</figure>

<figure class="fig wide" data-chart="hbar" data-src="latency">   <!-- or data-chart="line" -->
  <p class="fig-title">…</p><p class="fig-sub">units, conditions, run id</p>
  <figcaption>…</figcaption>
</figure>
```
Chart data (`src/data/<name>.json`):
- hbar: `{ "title", "unit", "digits", "series": [{"key","label","color"?}], "rows": [{"label","v":{"key":n},"hl"?}], "ref"?: {"value","label"}, "max"? }`
- line: `{ "title", "digits", "x": {"label","unit","log"?}, "y": {"label","unit","log"?,"min"?,"max"?}, "series": [{"key","label","points":[[x,y],…]}], "ref"?: {"y","label"} }`
- Series colors default to `s1`…`s6`; set `"color": "accent" | "ctx" | "ok" | "bad" | "s3"` to make one series carry meaning.
- Put extra values you bind with `data-v` in the same file (e.g. `"stats": {...}`).

## Stepper

```html
<figure class="fig wide stepper">
  <p class="fig-title">Leader election after the leader dies</p>
  <div class="stage" data-diagram="election"></div>          <!-- diagram nodes/edges carry on/show/cur specs -->
  <div class="tw"><table class="vars">                         <!-- optional state table, one value per step -->
    <thead><tr><th>node</th><th>term</th><th>role</th></tr></thead>
    <tbody><tr><td>n2</td><td data-vals='["4","4","5","5"]'></td><td data-vals="follower|follower|candidate|leader"></td></tr></tbody>
  </table></div>
  <ol class="steps">
    <li>n1 stops sending heartbeats.</li>
    <li>n2's election timeout (212 ms in this run) fires first.[[T1.06]]</li>
    <li>…</li>
  </ol>
</figure>
```
- One `<li>` per step. Steps are 1-based.
- Specs on any element inside the stepper (HTML or SVG, including diagram JSON nodes/edges/fields):
  `data-on` = visible in these steps, dimmed otherwise; `data-show` = hidden outside these steps; `data-cur` =
  highlighted in these steps. Grammar: `"3"`, `"3-"` (3 onward), `"-3"`, `"2-4"`, `"1,3,5-"`.
- Diagram tokens (`tokens` in the spec) animate along their edges when you step forward, and jump when you step back or reset.
- `data-vals` cells change per step (JSON array or `a|b|c`); changed cells flash.
- Controls (Prev/Next/Play/Reset, arrow keys, progress) are injected. `data-interval="2500"` on the figure sets Play speed.

## Code walkthrough (stepper + code)

```html
<figure class="fig wide stepper codewalk">
  <div>
    <p class="code-src">…source link…</p>
    <pre class="n" data-start="40" data-lang="go"><code>…</code></pre>
  </div>
  <div class="notes">
    <p class="fig-title">What each part does</p>
    <ol class="steps">
      <li data-lines="40-44">…</li>
      <li data-lines="46,51-53">…</li>
    </ol>
  </div>
</figure>
```
`data-lines` uses absolute line numbers (matching `data-start`). The current lines are highlighted, the rest dimmed,
and the code scrolls to them.

## Overview page only

```html
<section class="band" aria-label="TL;DR"><div class="lab">TL;DR</div><div class="body"><ul><li>…[[T1.01]]</li></ul></div></section>
<div class="stats"><div class="stat"><div class="v">3<span class="u">ms</span></div><div class="l">what it is[[T2.03]]</div></div></div>
<!--gw:toc-->      <!-- replaced with the numbered page list from topic.json -->
```
