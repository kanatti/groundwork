# Visuals: choose the form, then generate it

Every visual must pass the **so-what test**: you can state, in one sentence, the one thing it shows that the prose
cannot show as well. Write that sentence first, in the outline, and use it as the caption. If you cannot write it,
use prose or a table instead.

## Pick the form from the shape of the content

| content | form | kit |
|---|---|---|
| parts and how they connect | graph diagram | `data-diagram` type `graph` |
| who talks to whom, in what order | sequence diagram, stepped | type `sequence` + `autostep` + `.stepper` |
| a process that changes state over time | stepper over a diagram, with a state table | `.stepper` + `data-on`/`data-cur` + `table.vars` |
| what real code does, line by line | code walkthrough | `.stepper.codewalk` |
| byte/bit/struct/packet layout | field layout | type `fields` |
| compare options on several attributes | table | `table.cmp` |
| magnitudes across categories | horizontal bars | `data-chart="hbar"` |
| how a quantity changes with a parameter | line chart (log axes when the range is wide) | `data-chart="line"` |
| state inside components changing over steps (logs, queues, tables, buffers) | graph nodes with `cells` / `kv` whose values change per step, plus tokens | type `graph` + `.stepper` |
| a message or datum moving through a system | tokens travelling along edges | `tokens` in any graph / sequence / free spec |
| geometry a box layout cannot express (hash ring, timeline, hand-computed tree) | free figure with computed coordinates | type `free` |
| what the terminal actually printed | terminal block from a capture | `pre.term` |
| one or two key numbers | stat strip, or inline in prose with `data-v` | `.stats` |

Not on the list, and not to be used: decorative illustrations, icon grids, generic "cards" of bullet points, pie
charts, 3D, word clouds, emoji.

## Rules

- **Diagrams are generated, never hand-placed.** Write a JSON spec in `src/diagrams/`; the build computes the layout
  with ELK and emits SVG in the kit style. You choose structure and labels; the engine chooses coordinates. Only for a
  shape the generator cannot express (a plot of a hash ring, say) may you hand-write SVG. Then use a viewBox with 16px
  padding, kit CSS variables for colors, and labels that fit. `shoot.mjs` flags clipping and overlap.
- **Labels: short and literal.** Node labels are names from the code or the domain (`raftLog`, `WAL`, `follower 2`).
  Put detail in `sub` (monospace, small). Edge labels are the message or data ("AppendEntries(idx 7)").
- **Color is semantic, from a fixed set:** `accent` = the thing in focus / the current step, `ctx` = context that is
  not the point (dashed, muted), `ok` / `bad` = success / failure paths. Everything else stays neutral. Never more
  than two emphasized kinds in one diagram.
- **One diagram, one point.** Five to twelve nodes. If it needs more, split it, or show the map and zoom.
- **Animation means steps the reader controls.** Use `.stepper` (Prev/Next/Play, arrow keys), never autoplay
  loops. Each step changes one thing and has a one-line caption saying what changed and why. Use real values from
  captured runs in step captions and state tables.
- **Charts come from data files** (`src/data/*.json`) whose numbers come from captured runs or cited tables. The chart
  gets a `Show data` table automatically. Cite the claim in the caption. Bind numbers in the prose to the same data
  with `data-v` so text and chart cannot drift apart.
- Direct labels beat legends; the line chart labels series at their right end.

## Making diagrams rich (use these; plain boxes are the fallback, not the goal)

- **State lives in the nodes.** A node can show `cells` (a log, a queue, a ring buffer, a byte row) and `kv` rows
  (a small table: `term: 4`, `commitIndex: 7`). Give a cell or value `vals: [...]` (one per step) and it changes as
  the stepper advances; changed values flash in the accent color. `cur` on a cell highlights it at those steps.
- **Things move.** `tokens` are dots with a short label that travel along a routed edge during a step
  (`"moves": {"2": "leader>f1"}`), animated along the real path. `"a<b"` or an edge that only exists the other way
  travels backwards. `persist: false` hides a token outside its move steps. Sequence diagrams get one token per
  message with `"animate": true`.
- **Boxes explain themselves.** `detail` on a node (HTML, may contain `[[claims]]` and `<code>`) makes it clickable;
  the panel opens under the diagram. Use it for the "what is this exactly" facts that would clutter the prose.
- **Hover traces connections.** Hovering a node dims everything except its edges and neighbours. You get this for free.
- **Edge colors by message type:** edge `kind` `s1`..`s4` (use a legend in the caption: "blue = data, orange = acks").
- **Trees:** `"layout": "tree"` (ELK mrtree) for call trees, B-tree pages, process trees.

## Diagram specs

All node, edge and field objects accept `on`, `show`, `cur` (stepper specs, see kit.md).

### graph
```json
{
  "type": "graph", "title": "aria label: what this shows", "dir": "RIGHT",
  "nodes": [
    { "id": "client", "label": "client", "kind": "ctx" },
    { "id": "leader", "label": "leader", "sub": "node 1, term 4", "kind": "accent" },
    { "id": "f1", "label": "follower", "sub": "node 2" },
    { "id": "wal", "label": "WAL", "sub": "fsync per batch", "shape": "store" }
  ],
  "edges": [
    { "from": "client", "to": "leader", "label": "Put(k,v)" },
    { "from": "leader", "to": "f1", "label": "AppendEntries", "kind": "accent" },
    { "from": "leader", "to": "wal", "dash": true }
  ],
  "groups": [ { "id": "cluster", "label": "raft group", "nodes": ["leader", "f1"] } ]
}
```
- `dir`: `RIGHT` (default) | `DOWN` | `LEFT` | `UP`. Use `DOWN` for layered stacks and call trees, `RIGHT` for flows.
- node `kind`: `accent` | `ctx` | `ok` | `bad`; `shape`: `box` (default) | `store` (cylinder) | `pill`.
- edge `kind`: `accent` | `ctx` | `bad`; `dash: true` for async/optional/background.
- `spacing`: multiplier (default 1) when labels crowd.
- On a page, `<div class="fig wide" data-diagram="map" data-hl="leader,f1"></div>` re-renders the same spec with those nodes highlighted.

### sequence
```json
{
  "type": "sequence", "title": "Write path for one Put", "autostep": true,
  "actors": [ { "id": "c", "label": "client" }, { "id": "l", "label": "leader", "sub": "node 1" }, { "id": "f", "label": "follower", "sub": "node 2" } ],
  "steps": [
    { "from": "c", "to": "l", "label": "Put(k, v)" },
    { "from": "l", "to": "l", "label": "append idx 7" },
    { "from": "l", "to": "f", "label": "AppendEntries(7)" },
    { "from": "f", "to": "l", "label": "ok, match 7", "kind": "reply" },
    { "kind": "note", "over": ["l", "f"], "label": "majority has idx 7: commit" },
    { "from": "l", "to": "c", "label": "OK", "kind": "reply" }
  ]
}
```
`autostep: true` makes message *i* the current one at step *i* and hidden before it, so a `.stepper` with one `<li>`
per message walks the sequence. Message `kind`: `call` (default) | `reply` (dashed) | `note` (needs `over`). Self-messages: `from` = `to`.

Graph nodes also take `cells`, `kv`, `detail`; graph and sequence specs take `tokens`. Example:
```json
{ "type": "graph", "dir": "RIGHT",
  "nodes": [
    { "id": "l", "label": "leader", "kv": [ { "k": "commitIndex", "vals": ["6", "6", "6", "7"] } ],
      "cells": [ { "v": "5" }, { "v": "6" }, { "vals": ["·", "7", "7", "7"], "cur": "2" } ],
      "detail": "Appends locally before replicating.[[T2.04]]" },
    { "id": "f", "label": "follower", "cells": [ { "v": "5" }, { "v": "6" }, { "vals": ["·", "·", "7", "7"], "cur": "3" } ] }
  ],
  "edges": [ { "from": "l", "to": "f", "label": "AppendEntries" } ],
  "tokens": [ { "label": "idx 7", "moves": { "3": "l>f" }, "persist": false }, { "label": "ack", "kind": "ok", "moves": { "4": "f>l" }, "persist": false } ]
}
```
Cells are plain strings (`"cells": ["5", "6"]`) or objects `{ v | vals, kind, cur, on, show }`; kv rows are `{ k, v | vals, kind }`.

### free
For figures whose geometry you can compute but a layout engine cannot produce. Coordinates are explicit: compute
them (angles, scales, offsets) rather than eyeballing, and the render check will flag clipped or overlapping labels.
```json
{ "type": "free", "title": "Consistent hashing ring", "width": 520, "height": 420,
  "items": [
    { "t": "ring", "id": "R", "x": 260, "y": 210, "r": 150, "ticks": 16 },
    { "t": "arc", "ring": "R", "from": 40, "to": 130, "kind": "accent", "label": "owned by B" },
    { "t": "circle", "id": "A", "at": { "ring": "R", "deg": 40 }, "r": 9, "kind": "accent", "label": "node A", "ly": -20 },
    { "t": "circle", "id": "B", "at": { "ring": "R", "deg": 130 }, "r": 9, "label": "node B", "lx": -34, "ly": 14 },
    { "t": "box", "id": "k", "x": 440, "y": 385, "label": "key k", "sub": "hash 0x3f…" },
    { "t": "arrow", "from": "k", "to": "B", "bend": -0.2 },
    { "t": "text", "x": 260, "y": 210, "text": "2^32 positions", "size": "small" }
  ],
  "tokens": [ { "label": "k", "moves": { "2": "k>B" } } ]
}
```
Items: `box` (x,y = centre; same `label/sub/cells/kv/detail` as graph nodes), `circle` (x,y,r,label,lx,ly), `ring`
(x,y,r,ticks,label), `arc` (ring, from/to degrees, dr), `arrow` / `line` (from/to = item id or [x,y]; `bend` -1..1 for
a curve; label; dash), `cells` (x,y centre, values, label), `text` (x,y,text, anchor, mono, size small/large, vals),
`path` (raw d), `group` (items). Positions can be polar: `"at": {"ring": "R", "deg": 90, "dr": 0}` (0° = top,
clockwise). Every item takes `kind`, `on`, `show`, `cur`. Arrows have ids `from>to` (or `id`) for tokens.

### hand-written SVG (last resort)
`src/diagrams/<name>.svg` is inlined as-is when no `.json` exists. Use kit classes (`n`, `e`, `cell`, `ft`) and
CSS variables (`var(--accent)`), include `role="img"` and `aria-label`, and expect the visual critic to be strict.

### fields
```json
{ "type": "fields", "title": "WAL record header", "unit": "byte", "perRow": 16, "width": 640,
  "fields": [ { "label": "crc32", "size": 4, "kind": "accent" }, { "label": "len", "size": 4 }, { "label": "type", "size": 1 }, { "label": "payload", "size": 7, "kind": "ctx" } ] }
```
Offsets are printed above each field. Fields that cross a row boundary continue on the next row.
