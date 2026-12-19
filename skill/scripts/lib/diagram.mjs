// Deterministic diagram renderer: JSON spec -> { svg, extra }.
// Types: graph (ELK layered or tree layout), sequence, fields (byte/bit layouts), free (explicit coordinates for
// bespoke figures: rings, timelines, trees you compute yourself).
// The model never eyeballs coordinates for box-and-arrow diagrams: ELK computes them. See references/visuals.md.
import ELK from 'elkjs/lib/elk.bundled.js';

const elk = new ELK();
const PAD = 16;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tw = (s, px = 13, mono = false) => String(s ?? '').length * px * (mono ? 0.6 : 0.56);
const stepAttrs = o => ['on', 'show', 'cur'].filter(k => o && o[k] != null).map(k => ` data-${k}="${esc(o[k])}"`).join('');
const cls = (...a) => a.filter(Boolean).join(' ');
const f1 = n => (Math.round(n * 10) / 10).toString();
const valsAttr = v => v ? ` data-vals="${esc(JSON.stringify(v))}"` : '';

function arrowHead(x1, y1, x2, y2, kind) {
  const a = Math.atan2(y2 - y1, x2 - x1), L = 8, W = 4;
  const p = [[x2, y2], [x2 - L * Math.cos(a) + W * Math.sin(a), y2 - L * Math.sin(a) - W * Math.cos(a)], [x2 - L * Math.cos(a) - W * Math.sin(a), y2 - L * Math.sin(a) + W * Math.cos(a)]];
  return `<path class="${cls('ah', kind)}" d="M${p.map(q => f1(q[0]) + ' ' + f1(q[1])).join('L')}Z"/>`;
}
// polyline with rounded corners (radius r), so orthogonal routes read as smooth paths
function roundedPath(pts, r = 9) {
  if (pts.length < 3) return pts.map((p, i) => (i ? 'L' : 'M') + f1(p[0]) + ' ' + f1(p[1])).join('');
  let d = 'M' + f1(pts[0][0]) + ' ' + f1(pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    const p1 = [b[0] - (b[0] - a[0]) / l1 * rr, b[1] - (b[1] - a[1]) / l1 * rr], p2 = [b[0] + (c[0] - b[0]) / l2 * rr, b[1] + (c[1] - b[1]) / l2 * rr];
    d += `L${f1(p1[0])} ${f1(p1[1])}Q${f1(b[0])} ${f1(b[1])} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  const z = pts[pts.length - 1];
  return d + `L${f1(z[0])} ${f1(z[1])}`;
}
function svgWrap(w, h, inner, label, extraCls) {
  const W = Math.ceil(w + 2 * PAD), H = Math.ceil(h + 2 * PAD);
  return `<svg class="${cls('dg', extraCls)}" xmlns="http://www.w3.org/2000/svg" viewBox="${-PAD} ${-PAD} ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}">${inner}</svg>`;
}
function detailsBlock(items) {
  const d = items.filter(n => n.detail);
  if (!d.length) return '';
  return `<div class="dg-details" hidden>${d.map(n => `<div data-for="${esc(n.id)}"><p class="fig-title">${esc(n.label || n.id)}</p>${n.detail}</div>`).join('')}</div>`;
}

/* ---------- node body: label, sub, cells, kv rows (shared by graph and free) ---------- */
const CELL_H = 24, KV_H = 19;
const normCells = cs => (cs || []).map(c => typeof c === 'object' ? c : { v: c });
function nodeSize(n) {
  const cells = normCells(n.cells);
  const cw = n.cellW || Math.max(26, ...cells.map(c => Math.max(tw(c.v, 12, true), ...(c.vals || []).map(v => tw(v, 12, true))) + 12));
  const kvW = (n.kv || []).reduce((m, r) => Math.max(m, tw(r.k, 11.5, true) + 16 + Math.max(tw(r.v, 12, true), ...(r.vals || []).map(v => tw(v, 12, true)))), 0);
  const w = Math.max(tw(n.label, 14), n.sub ? tw(n.sub, 11.5, true) : 0, cells.length * cw, kvW) + 28;
  let h = n.sub ? 50 : 36;
  if (cells.length) h += CELL_H + 8;
  if (n.kv && n.kv.length) h += n.kv.length * KV_H + 6;
  if (n.shape === 'store') h += 10;
  return { width: Math.max(64, Math.ceil(w)), height: Math.ceil(h), cw };
}
function nodeSvg(n, b, extraCls) {
  const { cw } = nodeSize(n);
  let shape;
  if (n.shape === 'store') {
    const ry = 6;
    shape = `<path class="shape" d="M${b.x} ${b.y + ry}a${b.w / 2} ${ry} 0 0 1 ${b.w} 0v${b.h - 2 * ry}a${b.w / 2} ${ry} 0 0 1 ${-b.w} 0Z M${b.x} ${b.y + ry}a${b.w / 2} ${ry} 0 0 0 ${b.w} 0"/>`;
  } else shape = `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${n.shape === 'pill' ? b.h / 2 : 7}"/>`;
  const cx = b.x + b.w / 2;
  let y = b.y + (n.shape === 'store' ? 14 : 4);
  const hasBody = (n.cells && n.cells.length) || (n.kv && n.kv.length);
  let s = '';
  if (!hasBody) {
    const cy = b.y + b.h / 2 + (n.shape === 'store' ? 4 : 0);
    s += n.sub ? `<text x="${cx}" y="${cy - 8}" text-anchor="middle" dominant-baseline="middle">${esc(n.label)}</text><text class="sub" x="${cx}" y="${cy + 10}" text-anchor="middle" dominant-baseline="middle">${esc(n.sub)}</text>`
      : `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="middle">${esc(n.label)}</text>`;
  } else {
    s += `<text x="${cx}" y="${y + 14}" text-anchor="middle" dominant-baseline="middle">${esc(n.label)}</text>`; y += 28;
    if (n.sub) { s += `<text class="sub" x="${cx}" y="${y}" text-anchor="middle" dominant-baseline="middle">${esc(n.sub)}</text>`; y += 14; }
    const cells = normCells(n.cells);
    if (cells.length) {
      const x0 = cx - cells.length * cw / 2;
      cells.forEach((c, i) => {
        s += `<g class="${cls('cell', c.kind)}"${stepAttrs(c)}><rect x="${f1(x0 + i * cw)}" y="${y}" width="${f1(cw)}" height="${CELL_H}"/><text x="${f1(x0 + i * cw + cw / 2)}" y="${y + CELL_H / 2 + 1}" text-anchor="middle" dominant-baseline="middle"${valsAttr(c.vals)}>${esc(c.vals ? c.vals[0] : c.v)}</text></g>`;
      });
      y += CELL_H + 8;
    }
    for (const r of n.kv || []) {
      s += `<g class="${cls('kv', r.kind)}"${stepAttrs(r)}><text class="k" x="${b.x + 12}" y="${y + KV_H / 2}" dominant-baseline="middle">${esc(r.k)}</text><text class="v" x="${b.x + b.w - 12}" y="${y + KV_H / 2}" text-anchor="end" dominant-baseline="middle"${valsAttr(r.vals)}>${esc(r.vals ? r.vals[0] : r.v)}</text></g>`;
      y += KV_H;
    }
  }
  const det = n.detail ? ' data-detail="1"' : '';
  return `<g class="${cls('n', n.kind, extraCls, n.shape === 'store' && 'store')}" data-id="${esc(n.id)}"${det}${stepAttrs(n)}>${shape}${s}</g>`;
}

/* ---------- tokens: dots that travel along edges, driven by the stepper ---------- */
// spec.tokens: [{ label?, kind?, persist?: true, moves: { "2": "a>b", "3": "edge-id" } }]
function tokensSvg(spec, resolve) {
  return (spec.tokens || []).map(t => {
    const moves = {};
    for (const [step, ref] of Object.entries(t.moves || {})) moves[step] = resolve(ref);
    return `<g class="${cls('tok', t.kind)}" data-moves="${esc(JSON.stringify(moves))}" data-persist="${t.persist === false ? 0 : 1}"><circle r="6"/>${t.label ? `<rect class="tbg" x="${-tw(t.label, 11, true) / 2 - 4}" y="-25" width="${tw(t.label, 11, true) + 8}" height="15" rx="3"/><text y="-17" text-anchor="middle" dominant-baseline="middle">${esc(t.label)}</text>` : ''}</g>`;
  }).join('');
}

/* ---------------- graph ---------------- */
async function graph(spec, opts = {}) {
  const hl = new Set(opts.hl || []);
  const nodeById = new Map(spec.nodes.map(n => [n.id, n]));
  for (const e of spec.edges || []) for (const end of [e.from, e.to]) if (!nodeById.has(end)) throw new Error(`edge references unknown node "${end}"`);
  const tree = spec.layout === 'tree';
  if (tree && (spec.groups || []).length) throw new Error('groups are not supported with layout "tree"');
  const inGroup = new Map();
  for (const g of spec.groups || []) for (const id of g.nodes) {
    if (!nodeById.has(id)) throw new Error(`group ${g.id} references unknown node "${id}"`);
    inGroup.set(id, g.id);
  }
  const elkNode = n => { const { width, height } = nodeSize(n); return { id: n.id, width, height }; };
  const children = [];
  for (const g of spec.groups || []) children.push({
    id: g.id, labels: [{ text: g.label || '', width: tw(g.label, 11.5, true) + 8, height: 14 }],
    layoutOptions: { 'elk.padding': '[top=30,left=14,bottom=14,right=14]', 'elk.nodeLabels.placement': 'INSIDE V_TOP H_LEFT' },
    children: g.nodes.map(id => elkNode(nodeById.get(id)))
  });
  for (const n of spec.nodes) if (!inGroup.has(n.id)) children.push(elkNode(n));
  const sp = spec.spacing || 1;
  const layoutOptions = tree ? {
    'elk.algorithm': 'mrtree', 'elk.direction': spec.dir || 'DOWN', 'elk.spacing.nodeNode': String(28 * sp), 'elk.mrtree.edgeRoutingMode': 'AVOID_OVERLAP'
  } : {
    'elk.algorithm': 'layered', 'elk.direction': spec.dir || 'RIGHT', 'elk.edgeRouting': 'ORTHOGONAL',
    'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
    'elk.layered.spacing.nodeNodeBetweenLayers': String(44 * sp), 'elk.spacing.nodeNode': String(28 * sp),
    'elk.spacing.edgeLabel': '4', 'elk.layered.spacing.edgeNodeBetweenLayers': '20',
    'elk.edgeLabels.inline': 'false', 'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF'
  };
  const edgeIds = [];
  const seen = new Map();
  (spec.edges || []).forEach(e => {
    let id = e.id || `${e.from}>${e.to}`;
    if (seen.has(id)) { seen.set(id, seen.get(id) + 1); id += '#' + seen.get(id); } else seen.set(id, 1);
    edgeIds.push(id);
  });
  const g = {
    id: 'root', layoutOptions, children,
    edges: (spec.edges || []).map((e, i) => ({ id: 'e' + i, sources: [e.from], targets: [e.to], labels: e.label ? [{ text: e.label, width: tw(e.label, 12, true) + 8, height: 16 }] : [] }))
  };
  const out = await elk.layout(g);
  const abs = new Map();
  (function walk(n, ox, oy) {
    for (const c of n.children || []) { const x = ox + c.x, y = oy + c.y; abs.set(c.id, { x, y, w: c.width, h: c.height }); walk(c, x, y); }
  })(out, 0, 0);
  abs.set('root', { x: 0, y: 0 });
  let s = '';
  for (const gr of spec.groups || []) {
    const b = abs.get(gr.id);
    s += `<g class="${cls('grp', gr.kind)}"${stepAttrs(gr)}><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="10"/><text x="${b.x + 12}" y="${b.y + 18}">${esc(gr.label)}</text></g>`;
  }
  out.edges.forEach((oe, i) => {
    const e = spec.edges[i];
    const off = abs.get(oe.container || 'root') || { x: 0, y: 0 };
    const kind = e.kind || (hl.has(e.from) && hl.has(e.to) ? 'hl' : '');
    let pts = [];
    for (const sec of oe.sections || []) pts.push(...[sec.startPoint, ...(sec.bendPoints || []), sec.endPoint].map(p => [p.x + off.x, p.y + off.y]));
    if (!pts.length) { // tree layouts may omit sections: straight line between box edges
      const a = abs.get(e.from), b = abs.get(e.to);
      pts = [[a.x + a.w / 2, a.y + a.h], [b.x + b.w / 2, b.y]];
    }
    const d = roundedPath(pts);
    const [prev, last] = [pts[pts.length - 2], pts[pts.length - 1]];
    let lab = '';
    for (const l of oe.labels || []) {
      const x = l.x + off.x, y = l.y + off.y;
      lab += `<rect class="lbg" x="${f1(x - 2)}" y="${f1(y)}" width="${f1(l.width + 4)}" height="${l.height}" rx="3"/><text x="${f1(x + l.width / 2)}" y="${f1(y + l.height / 2 + 1)}" text-anchor="middle" dominant-baseline="middle">${esc(l.text)}</text>`;
    }
    if (!oe.labels?.length && e.label) { const m = pts[Math.floor(pts.length / 2)]; lab = `<text x="${f1(m[0] + 6)}" y="${f1(m[1])}" dominant-baseline="middle">${esc(e.label)}</text>`; }
    s += `<g class="${cls('e', kind, e.dash && 'dash')}" data-eid="${esc(edgeIds[i])}" data-from="${esc(e.from)}" data-to="${esc(e.to)}"${stepAttrs(e)}><path d="${d}"/>${arrowHead(prev[0], prev[1], last[0], last[1], kind === 'hl' ? 'accent' : kind)}${lab}</g>`;
  });
  for (const n of spec.nodes) { const b = abs.get(n.id); s += nodeSvg(n, b, hl.has(n.id) && 'hl'); }
  const resolve = ref => {
    const rev = typeof ref === 'string' && ref.includes('<');
    const [a, b] = String(ref).split(/[<>]/);
    if (!String(ref).match(/[<>]/)) { if (!edgeIds.includes(ref)) throw new Error(`token move references unknown edge id "${ref}"`); return ref; }
    const fwd = rev ? `${b}>${a}` : `${a}>${b}`;
    if (edgeIds.includes(fwd)) return fwd;
    const back = rev ? `${a}>${b}` : `${b}>${a}`;
    if (edgeIds.includes(back)) return '-' + back; // travel the existing edge backwards
    throw new Error(`token move "${ref}": no edge between ${a} and ${b}`);
  };
  s += tokensSvg(spec, resolve);
  return { svg: svgWrap(out.width, out.height, s, spec.title || 'diagram'), extra: detailsBlock(spec.nodes) };
}

/* ---------------- sequence ---------------- */
function sequence(spec) {
  const A = spec.actors, idx = new Map(A.map((a, i) => [a.id, i]));
  for (const st of spec.steps) for (const id of [st.from, st.to, ...(st.over || [])].filter(Boolean)) if (!idx.has(id)) throw new Error(`sequence step references unknown actor "${id}"`);
  const gaps = A.slice(1).map(() => 120);
  for (const st of spec.steps) {
    if (st.kind === 'note' || st.from === st.to) continue;
    const a = Math.min(idx.get(st.from), idx.get(st.to)), b = Math.max(idx.get(st.from), idx.get(st.to));
    const need = tw(st.label, 12, true) + 24, span = b - a;
    for (let i = a; i < b; i++) gaps[i] = Math.max(gaps[i], need / span);
  }
  const boxW = A.map(a => Math.max(90, tw(a.label, 14) + 28, a.sub ? tw(a.sub, 11.5, true) + 20 : 0));
  const xs = [boxW[0] / 2]; for (let i = 1; i < A.length; i++) xs.push(xs[i - 1] + Math.max(gaps[i - 1], (boxW[i - 1] + boxW[i]) / 2 + 24));
  const boxH = A.some(a => a.sub) ? 48 : 36, rowH = 40, top = boxH + 24;
  let y = top, s = '', rows = '';
  const ids = [], toks = [];
  spec.steps.forEach((st, i) => {
    const stepNo = st.at ?? (i + 1);
    const auto = spec.autostep ? { cur: st.cur ?? String(stepNo), on: st.on ?? stepNo + '-' } : {};
    const at = stepAttrs({ ...st, ...auto });
    const kind = st.style || '';
    const eid = st.id || 'm' + (i + 1);
    ids.push(eid);
    if (st.kind === 'note') {
      const over = st.over || [st.from];
      const x0 = Math.min(...over.map(id => xs[idx.get(id)])) - 50, x1 = Math.max(...over.map(id => xs[idx.get(id)])) + 50;
      const w = Math.max(x1 - x0, tw(st.label, 12) + 20), cx = (x0 + x1) / 2;
      rows += `<g class="note"${at}><rect x="${cx - w / 2}" y="${y - 2}" width="${w}" height="26" rx="4"/><text x="${cx}" y="${y + 11}" text-anchor="middle" dominant-baseline="middle">${esc(st.label)}</text></g>`;
      y += 36; return;
    }
    const x1 = xs[idx.get(st.from)], x2 = xs[idx.get(st.to)];
    const dash = st.kind === 'reply' ? ' dash' : '';
    if (spec.animate && st.animate !== false) toks.push({ label: st.token, kind: kind || (st.kind === 'reply' ? 'ctx' : ''), persist: false, moves: { [stepNo]: eid } });
    if (st.from === st.to) {
      rows += `<g class="e${dash} ${kind}" data-eid="${esc(eid)}" data-from="${esc(st.from)}" data-to="${esc(st.to)}"${at}><path d="M${x1} ${y + 6}h28v18h-28"/>${arrowHead(x1 + 28, y + 24, x1, y + 24, kind)}<text x="${x1 + 36}" y="${y + 15}" dominant-baseline="middle">${esc(st.label)}</text></g>`;
      y += rowH + 8; return;
    }
    rows += `<g class="e${dash} ${kind}" data-eid="${esc(eid)}" data-from="${esc(st.from)}" data-to="${esc(st.to)}"${at}><path d="M${x1} ${y + 14}H${x2}"/>${arrowHead(x1, y + 14, x2, y + 14, kind)}<text x="${(x1 + x2) / 2}" y="${y + 3}" text-anchor="middle" dominant-baseline="middle">${esc(st.label)}</text></g>`;
    y += rowH;
  });
  const H = y + 8;
  A.forEach((a, i) => {
    s += `<line class="life" x1="${xs[i]}" x2="${xs[i]}" y1="${boxH}" y2="${H}"/>`;
    s += `<g class="${cls('n', a.kind)}" data-id="${esc(a.id)}"${a.detail ? ' data-detail="1"' : ''}><rect x="${xs[i] - boxW[i] / 2}" y="0" width="${boxW[i]}" height="${boxH}" rx="7"/>` +
      (a.sub ? `<text x="${xs[i]}" y="${boxH / 2 - 7}" text-anchor="middle" dominant-baseline="middle">${esc(a.label)}</text><text class="sub" x="${xs[i]}" y="${boxH / 2 + 10}" text-anchor="middle" dominant-baseline="middle">${esc(a.sub)}</text>`
        : `<text x="${xs[i]}" y="${boxH / 2}" text-anchor="middle" dominant-baseline="middle">${esc(a.label)}</text>`) + '</g>';
  });
  const W = xs[xs.length - 1] + boxW[boxW.length - 1] / 2;
  const extra = Math.max(0, ...spec.steps.filter(st => st.from === st.to && st.kind !== 'note').map(st => xs[idx.get(st.from)] + 36 + tw(st.label, 11.5, true) - W));
  const resolve = ref => { if (!ids.includes(ref)) throw new Error(`token move references unknown message id "${ref}"`); return ref; };
  const tokSvg = tokensSvg({ tokens: [...toks, ...(spec.tokens || [])] }, resolve);
  return { svg: svgWrap(W + extra, H, s + rows + tokSvg, spec.title || 'sequence diagram'), extra: detailsBlock(A) };
}

/* ---------------- fields ---------------- */
function fields(spec) {
  const per = spec.perRow || 32, W = spec.width || 640, rowH = 40, u = W / per;
  let off = 0, s = '';
  for (const f of spec.fields) {
    let remaining = f.size, first = true;
    while (remaining > 0) {
      const col = off % per, take = Math.min(remaining, per - col), row = Math.floor(off / per);
      const x = col * u, y = row * (rowH + 22) + 16, w = take * u;
      const fits = tw(f.label, 12, true) + 8 < w;
      s += `<g class="${cls('fld', f.kind)}"${stepAttrs(f)}><rect x="${f1(x)}" y="${y}" width="${f1(w)}" height="${rowH}"/>` +
        `<text x="${f1(x + w / 2)}" y="${y + rowH / 2}" text-anchor="middle" dominant-baseline="middle"${valsAttr(f.vals)}>${esc(fits || first ? (f.vals ? f.vals[0] : f.label) : '')}</text>` +
        `<text class="off" x="${f1(x + 2)}" y="${y - 6}">${off}</text></g>`;
      off += take; remaining -= take; first = false;
    }
  }
  return { svg: svgWrap(W, Math.ceil(off / per) * (rowH + 22) + 4, s, spec.title || 'field layout'), extra: '' };
}

/* ---------------- free ---------------- */
// { type:"free", title, width, height, items:[…] }  Coordinates are yours (compute them; do not eyeball).
// Positions: x,y = centre. Or "at": {"ring": "<ring id>", "deg": 90, "dr"?: 0} (0° = top, clockwise).
// Items: box | text | arrow | line | circle | ring | arc | cells | path | group. All accept on/show/cur and kind.
function free(spec) {
  const W = spec.width, H = spec.height;
  if (!W || !H) throw new Error('free diagram needs width and height');
  const rings = new Map(), boxes = new Map(), circles = new Map(), edgeIds = [];
  const polar = (r, deg, dr = 0) => { const a = (deg - 90) * Math.PI / 180; return [r.x + (r.r + dr) * Math.cos(a), r.y + (r.r + dr) * Math.sin(a)]; };
  const pos = it => {
    if (it.at) {
      const r = typeof it.at.ring === 'string' ? rings.get(it.at.ring) : it.at.ring;
      if (!r) throw new Error(`unknown ring "${it.at.ring}"`);
      return polar(r, it.at.deg, it.at.dr || 0);
    }
    return [it.x, it.y];
  };
  // first pass: register geometry of anything an arrow can attach to
  const all = [];
  (function reg(items) { for (const it of items) { all.push(it); if (it.t === 'group') reg(it.items || []); } })(spec.items);
  for (const it of all) if (it.t === 'ring') rings.set(it.id, { x: it.x, y: it.y, r: it.r });
  for (const it of all) {
    if (it.t === 'box') { const [x, y] = pos(it); const sz = nodeSize(it); const w = it.w || sz.width, h = it.h || sz.height; boxes.set(it.id, { x: x - w / 2, y: y - h / 2, w, h }); }
    if (it.t === 'circle' && it.id) { const [x, y] = pos(it); circles.set(it.id, { x, y, r: it.r || 6 }); }
  }
  const anchor = (ref, toward) => { // clip a centre-to-centre line at the target's boundary
    if (Array.isArray(ref)) return ref;
    const b = boxes.get(ref), c = circles.get(ref);
    if (b) {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2, dx = toward[0] - cx, dy = toward[1] - cy;
      const t = Math.min(Math.abs((b.w / 2 + 3) / (dx || 1e-9)), Math.abs((b.h / 2 + 3) / (dy || 1e-9)));
      return [cx + dx * t, cy + dy * t];
    }
    if (c) { const dx = toward[0] - c.x, dy = toward[1] - c.y, L = Math.hypot(dx, dy) || 1; return [c.x + dx / L * (c.r + 3), c.y + dy / L * (c.r + 3)]; }
    throw new Error(`arrow end references unknown box/circle "${ref}"`);
  };
  const centre = ref => Array.isArray(ref) ? ref : boxes.has(ref) ? [boxes.get(ref).x + boxes.get(ref).w / 2, boxes.get(ref).y + boxes.get(ref).h / 2] : circles.has(ref) ? [circles.get(ref).x, circles.get(ref).y] : (() => { throw new Error(`unknown ref "${ref}"`); })();
  function draw(it) {
    const at = stepAttrs(it), k = it.kind;
    switch (it.t) {
      case 'box': { const b = boxes.get(it.id); return nodeSvg(it, b); }
      case 'text': { const [x, y] = pos(it); return `<text class="${cls('ft', k, it.mono && 'mono', it.size === 'small' && 'small', it.size === 'large' && 'large')}" x="${f1(x)}" y="${f1(y)}" text-anchor="${it.anchor || 'middle'}" dominant-baseline="middle"${valsAttr(it.vals)}${at}>${esc(it.vals ? it.vals[0] : it.text)}</text>`; }
      case 'circle': { const [x, y] = pos(it); return `<g class="${cls('fc', k)}"${it.id ? ` data-id="${esc(it.id)}"` : ''}${at}><circle cx="${f1(x)}" cy="${f1(y)}" r="${it.r || 6}"/>${it.label ? `<text x="${f1(x + (it.lx ?? 0))}" y="${f1(y + (it.ly ?? -(it.r || 6) - 10))}" text-anchor="middle" dominant-baseline="middle">${esc(it.label)}</text>` : ''}</g>`; }
      case 'ring': {
        let s = `<g class="${cls('fring', k)}"${at}><circle cx="${it.x}" cy="${it.y}" r="${it.r}"/>`;
        for (let i = 0; i < (it.ticks || 0); i++) { const [x1, y1] = polar(it, i * 360 / it.ticks, -4), [x2, y2] = polar(it, i * 360 / it.ticks, 4); s += `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}"/>`; }
        return s + (it.label ? `<text x="${it.x}" y="${it.y}" text-anchor="middle" dominant-baseline="middle">${esc(it.label)}</text>` : '') + '</g>';
      }
      case 'arc': {
        const r = typeof it.ring === 'string' ? rings.get(it.ring) : { x: it.x, y: it.y, r: it.r };
        if (!r) throw new Error(`arc: unknown ring "${it.ring}"`);
        const dr = it.dr || 0, [x1, y1] = polar(r, it.from, dr), [x2, y2] = polar(r, it.to, dr);
        const sweep = ((it.to - it.from) % 360 + 360) % 360, large = sweep > 180 ? 1 : 0;
        const lab = it.label ? (() => { const mid = it.from + sweep / 2, [lx, ly] = polar(r, mid, dr + (it.lr ?? 14)), sn = Math.sin(mid * Math.PI / 180); return `<text x="${f1(lx)}" y="${f1(ly)}" text-anchor="${sn > 0.25 ? 'start' : sn < -0.25 ? 'end' : 'middle'}" dominant-baseline="middle">${esc(it.label)}</text>`; })() : '';
        return `<g class="${cls('farc', k)}"${at}><path d="M${f1(x1)} ${f1(y1)}A${r.r + dr} ${r.r + dr} 0 ${large} 1 ${f1(x2)} ${f1(y2)}"/>${lab}</g>`;
      }
      case 'arrow': case 'line': {
        const c1 = centre(it.from), c2 = centre(it.to);
        const bend = it.bend || 0, mx = (c1[0] + c2[0]) / 2, my = (c1[1] + c2[1]) / 2, L = Math.hypot(c2[0] - c1[0], c2[1] - c1[1]);
        const ctrl = [mx - (c2[1] - c1[1]) / (L || 1) * bend * L / 2, my + (c2[0] - c1[0]) / (L || 1) * bend * L / 2];
        const p1 = anchor(it.from, bend ? ctrl : c2), p2 = anchor(it.to, bend ? ctrl : c1);
        const d = bend ? `M${f1(p1[0])} ${f1(p1[1])}Q${f1(ctrl[0])} ${f1(ctrl[1])} ${f1(p2[0])} ${f1(p2[1])}` : `M${f1(p1[0])} ${f1(p1[1])}L${f1(p2[0])} ${f1(p2[1])}`;
        const id = it.id || `${Array.isArray(it.from) ? 'p' : it.from}>${Array.isArray(it.to) ? 'p' : it.to}`;
        edgeIds.push(id);
        const head = it.t === 'arrow' ? arrowHead(bend ? ctrl[0] : p1[0], bend ? ctrl[1] : p1[1], p2[0], p2[1], k) : '';
        const lm = bend ? [0.25 * p1[0] + 0.5 * ctrl[0] + 0.25 * p2[0], 0.25 * p1[1] + 0.5 * ctrl[1] + 0.25 * p2[1]] : [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
        const lab = it.label ? `<rect class="lbg" x="${f1(lm[0] - tw(it.label, 12, true) / 2 - 4)}" y="${f1(lm[1] - 9)}" width="${f1(tw(it.label, 12, true) + 8)}" height="17" rx="3"/><text x="${f1(lm[0])}" y="${f1(lm[1])}" text-anchor="middle" dominant-baseline="middle">${esc(it.label)}</text>` : '';
        const ft = typeof it.from === 'string' ? ` data-from="${esc(it.from)}"` : '', tt = typeof it.to === 'string' ? ` data-to="${esc(it.to)}"` : '';
        return `<g class="${cls('e', k, it.dash && 'dash')}" data-eid="${esc(id)}"${ft}${tt}${at}><path d="${d}"/>${head}${lab}</g>`;
      }
      case 'cells': {
        const vs = normCells(it.values), cw = it.cellW || Math.max(26, ...vs.map(c => tw(c.v, 12, true) + 12)), [x, y] = pos(it);
        const x0 = x - vs.length * cw / 2;
        return `<g class="fcells"${at}>` + vs.map((c, i) => `<g class="${cls('cell', c.kind || k)}"${stepAttrs(c)}><rect x="${f1(x0 + i * cw)}" y="${f1(y - CELL_H / 2)}" width="${f1(cw)}" height="${CELL_H}"/><text x="${f1(x0 + i * cw + cw / 2)}" y="${f1(y + 1)}" text-anchor="middle" dominant-baseline="middle"${valsAttr(c.vals)}>${esc(c.vals ? c.vals[0] : c.v)}</text></g>`).join('') +
          (it.label ? `<text class="ft small" x="${f1(x0 - 8)}" y="${f1(y)}" text-anchor="end" dominant-baseline="middle">${esc(it.label)}</text>` : '') + '</g>';
      }
      case 'path': return `<g class="${cls('e', k, it.dash && 'dash')}"${it.id ? ` data-eid="${esc(it.id)}"` : ''}${at}><path d="${esc(it.d)}"/></g>`;
      case 'group': return `<g class="fgrp"${at}>${(it.items || []).map(draw).join('')}</g>`;
      default: throw new Error(`free: unknown item type "${it.t}"`);
    }
  }
  // draw order: rings/arcs/lines first, then arrows, then boxes/circles/text on top
  const order = { ring: 0, arc: 1, path: 1, line: 2, arrow: 2, cells: 3, group: 3, box: 4, circle: 4, text: 5 };
  const s = [...spec.items].sort((a, b) => (order[a.t] ?? 3) - (order[b.t] ?? 3)).map(draw).join('');
  const resolve = ref => { const id = String(ref).replace(/^-/, ''); if (!edgeIds.includes(id)) throw new Error(`token move references unknown arrow id "${ref}"`); return ref; };
  return { svg: svgWrap(W, H, s + tokensSvg(spec, resolve), spec.title || 'diagram'), extra: detailsBlock(all.filter(i => i.t === 'box')) };
}

export async function renderDiagram(spec, opts = {}) {
  if (spec.type === 'graph') return graph(spec, opts);
  if (spec.type === 'sequence') return sequence(spec, opts);
  if (spec.type === 'fields') return fields(spec, opts);
  if (spec.type === 'free') return free(spec, opts);
  throw new Error('unknown diagram type: ' + spec.type);
}
