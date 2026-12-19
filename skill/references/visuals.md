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

### fields
```json
{ "type": "fields", "title": "WAL record header", "unit": "byte", "perRow": 16, "width": 640,
  "fields": [ { "label": "crc32", "size": 4, "kind": "accent" }, { "label": "len", "size": 4 }, { "label": "type", "size": 1 }, { "label": "payload", "size": 7, "kind": "ctx" } ] }
```
Offsets are printed above each field. Fields that cross a row boundary continue on the next row.
