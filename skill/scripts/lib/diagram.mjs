// Deterministic diagram renderer: JSON spec -> static SVG string.
// Types: graph (ELK layered layout), sequence, fields (byte/bit layouts).
// The model never guesses coordinates: layout is computed here. See references/visuals.md for the spec format.
import ELK from 'elkjs/lib/elk.bundled.js';

const elk = new ELK();
const PAD = 16;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tw = (s, px = 13, mono = false) => String(s ?? '').length * px * (mono ? 0.6 : 0.56);
const stepAttrs = o => ['on', 'show', 'cur'].filter(k => o[k] != null).map(k => ` data-${k}="${esc(o[k])}"`).join('');
const cls = (...a) => a.filter(Boolean).join(' ');

function arrowHead(x1, y1, x2, y2, kind) {
  const a = Math.atan2(y2 - y1, x2 - x1), L = 8, W = 4;
  const p = [[x2, y2], [x2 - L * Math.cos(a) + W * Math.sin(a), y2 - L * Math.sin(a) - W * Math.cos(a)], [x2 - L * Math.cos(a) - W * Math.sin(a), y2 - L * Math.sin(a) + W * Math.cos(a)]];
  return `<path class="${cls('ah', kind)}" d="M${p.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L')}Z"/>`;
}
function svgWrap(w, h, inner, label) {
  const W = Math.ceil(w + 2 * PAD), H = Math.ceil(h + 2 * PAD);
  return `<svg class="dg" xmlns="http://www.w3.org/2000/svg" viewBox="${-PAD} ${-PAD} ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}">${inner}</svg>`;
}

/* ---------------- graph ---------------- */
// { type:"graph", title, dir:"RIGHT"|"DOWN"|"LEFT"|"UP", spacing?, nodes:[{id,label,sub?,kind?,shape?:"box"|"store"|"pill",on?,show?,cur?}],
//   edges:[{from,to,label?,kind?:"accent"|"ctx"|"bad",dash?,on?,show?,cur?}], groups:[{id,label,nodes:[ids],kind?}] }
async function graph(spec, opts = {}) {
  const hl = new Set(opts.hl || []);
  const nodeById = new Map(spec.nodes.map(n => [n.id, n]));
  for (const e of spec.edges || []) for (const end of [e.from, e.to]) if (!nodeById.has(end)) throw new Error(`edge references unknown node "${end}"`);
  const inGroup = new Map();
  for (const g of spec.groups || []) for (const id of g.nodes) {
    if (!nodeById.has(id)) throw new Error(`group ${g.id} references unknown node "${id}"`);
    inGroup.set(id, g.id);
  }
  const size = n => {
    const w = Math.max(tw(n.label, 14), n.sub ? tw(n.sub, 11.5, true) : 0) + 28;
    const h = n.sub ? 50 : 36;
    return { width: Math.max(64, Math.ceil(w)), height: n.shape === 'store' ? h + 10 : h };
  };
  const elkNode = n => ({ id: n.id, ...size(n) });
  const children = [];
  for (const g of spec.groups || []) children.push({
    id: g.id, labels: [{ text: g.label || '', width: tw(g.label, 11.5, true) + 8, height: 14 }],
    layoutOptions: { 'elk.padding': '[top=30,left=14,bottom=14,right=14]', 'elk.nodeLabels.placement': 'INSIDE V_TOP H_LEFT' },
    children: g.nodes.map(id => elkNode(nodeById.get(id)))
  });
  for (const n of spec.nodes) if (!inGroup.has(n.id)) children.push(elkNode(n));
  const sp = spec.spacing || 1;
  const g = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered', 'elk.direction': spec.dir || 'RIGHT', 'elk.edgeRouting': 'ORTHOGONAL',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.layered.spacing.nodeNodeBetweenLayers': String(44 * sp), 'elk.spacing.nodeNode': String(28 * sp),
      'elk.spacing.edgeLabel': '4', 'elk.layered.spacing.edgeNodeBetweenLayers': '20',
      'elk.edgeLabels.inline': 'false', 'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF'
    },
    children,
    edges: (spec.edges || []).map((e, i) => ({ id: 'e' + i, sources: [e.from], targets: [e.to], labels: e.label ? [{ text: e.label, width: tw(e.label, 11.5, true) + 8, height: 16 }] : [] }))
  };
  const out = await elk.layout(g);
  const abs = new Map(); // id -> {x,y,w,h}
  (function walk(n, ox, oy) {
    for (const c of n.children || []) { const x = ox + c.x, y = oy + c.y; abs.set(c.id, { x, y, w: c.width, h: c.height, node: c }); walk(c, x, y); }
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
    let d = '', last = null, prev = null;
    for (const sec of oe.sections || []) {
      const pts = [sec.startPoint, ...(sec.bendPoints || []), sec.endPoint].map(p => [p.x + off.x, p.y + off.y]);
      d += pts.map((p, j) => (j ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
      prev = pts[pts.length - 2]; last = pts[pts.length - 1];
    }
    let lab = '';
    for (const l of oe.labels || []) {
      const x = l.x + off.x, y = l.y + off.y;
      lab += `<rect class="lbg" x="${x - 2}" y="${y}" width="${l.width + 4}" height="${l.height}" rx="3"/><text x="${x + l.width / 2 + 0}" y="${y + l.height / 2 + 1}" text-anchor="middle" dominant-baseline="middle">${esc(l.text)}</text>`;
    }
    s += `<g class="${cls('e', kind, e.dash && 'dash')}"${stepAttrs(e)}><path d="${d}"/>${last ? arrowHead(prev[0], prev[1], last[0], last[1], kind === 'hl' ? 'accent' : kind) : ''}${lab}</g>`;
  });
  for (const n of spec.nodes) {
    const b = abs.get(n.id);
    const k = cls('n', n.kind, hl.has(n.id) && 'hl', n.shape === 'store' && 'store');
    let shape;
    if (n.shape === 'store') {
      const ry = 6;
      shape = `<path class="shape" d="M${b.x} ${b.y + ry}a${b.w / 2} ${ry} 0 0 1 ${b.w} 0v${b.h - 2 * ry}a${b.w / 2} ${ry} 0 0 1 ${-b.w} 0Z M${b.x} ${b.y + ry}a${b.w / 2} ${ry} 0 0 0 ${b.w} 0"/>`;
    } else shape = `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${n.shape === 'pill' ? b.h / 2 : 7}"/>`;
    const cy = b.y + b.h / 2 + (n.shape === 'store' ? 4 : 0);
    const txt = n.sub
      ? `<text x="${b.x + b.w / 2}" y="${cy - 8}" text-anchor="middle" dominant-baseline="middle">${esc(n.label)}</text><text class="sub" x="${b.x + b.w / 2}" y="${cy + 10}" text-anchor="middle" dominant-baseline="middle">${esc(n.sub)}</text>`
      : `<text x="${b.x + b.w / 2}" y="${cy}" text-anchor="middle" dominant-baseline="middle">${esc(n.label)}</text>`;
    s += `<g class="${k}" data-id="${esc(n.id)}"${stepAttrs(n)}>${shape}${txt}</g>`;
  }
  return svgWrap(out.width, out.height, s, spec.title || 'diagram');
}

/* ---------------- sequence ---------------- */
// { type:"sequence", title, autostep?:true, actors:[{id,label,sub?,kind?}],
//   steps:[{from,to,label,kind?:"call"|"reply"|"self"|"note", over?:[ids], on?,show?,cur?}] }
// autostep: message i gets data-cur=i+1 and data-on="i+1-" unless given, so a stepper walks the sequence.
function sequence(spec) {
  const A = spec.actors, idx = new Map(A.map((a, i) => [a.id, i]));
  for (const st of spec.steps) for (const id of [st.from, st.to, ...(st.over || [])].filter(Boolean)) if (!idx.has(id)) throw new Error(`sequence step references unknown actor "${id}"`);
  // column gap must fit the widest label between adjacent actors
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
  spec.steps.forEach((st, i) => {
    const auto = spec.autostep ? { cur: st.cur ?? String(i + 1), on: st.on ?? (i + 1) + '-' } : {};
    const at = stepAttrs({ ...st, ...auto });
    const kind = st.kindStyle || '';
    if (st.kind === 'note') {
      const ids = st.over || [st.from];
      const x0 = Math.min(...ids.map(id => xs[idx.get(id)])) - 50, x1 = Math.max(...ids.map(id => xs[idx.get(id)])) + 50;
      const w = Math.max(x1 - x0, tw(st.label, 12) + 20), cx = (x0 + x1) / 2;
      rows += `<g class="note"${at}><rect x="${cx - w / 2}" y="${y - 2}" width="${w}" height="26" rx="4"/><text x="${cx}" y="${y + 11}" text-anchor="middle" dominant-baseline="middle">${esc(st.label)}</text></g>`;
      y += 36; return;
    }
    const x1 = xs[idx.get(st.from)], x2 = xs[idx.get(st.to)];
    const dash = st.kind === 'reply' ? ' dash' : '';
    if (st.from === st.to) {
      rows += `<g class="e${dash} ${kind}"${at}><path d="M${x1} ${y + 6}h28v18h-28"/>${arrowHead(x1 + 28, y + 24, x1, y + 24, kind)}<text x="${x1 + 36}" y="${y + 15}" dominant-baseline="middle">${esc(st.label)}</text></g>`;
      y += rowH + 8; return;
    }
    const lx = (x1 + x2) / 2;
    rows += `<g class="e${dash} ${kind}"${at}><path d="M${x1} ${y + 14}H${x2}"/>${arrowHead(x1, y + 14, x2, y + 14, kind)}<text x="${lx}" y="${y + 3}" text-anchor="middle" dominant-baseline="middle">${esc(st.label)}</text></g>`;
    y += rowH;
  });
  const H = y + 8;
  A.forEach((a, i) => {
    s += `<line class="life" x1="${xs[i]}" x2="${xs[i]}" y1="${boxH}" y2="${H}"/>`;
    s += `<g class="${cls('n', a.kind)}"><rect x="${xs[i] - boxW[i] / 2}" y="0" width="${boxW[i]}" height="${boxH}" rx="7"/>` +
      (a.sub ? `<text x="${xs[i]}" y="${boxH / 2 - 7}" text-anchor="middle" dominant-baseline="middle">${esc(a.label)}</text><text class="sub" x="${xs[i]}" y="${boxH / 2 + 10}" text-anchor="middle" dominant-baseline="middle">${esc(a.sub)}</text>`
        : `<text x="${xs[i]}" y="${boxH / 2}" text-anchor="middle" dominant-baseline="middle">${esc(a.label)}</text>`) + '</g>';
  });
  const W = xs[xs.length - 1] + boxW[boxW.length - 1] / 2;
  // self-message labels can extend right of the last actor
  const extra = Math.max(0, ...spec.steps.filter(st => st.from === st.to && st.kind !== 'note').map(st => xs[idx.get(st.from)] + 36 + tw(st.label, 11.5, true) - W));
  return svgWrap(W + extra, H, s + rows, spec.title || 'sequence diagram');
}

/* ---------------- fields ---------------- */
// { type:"fields", title, unit:"bit"|"byte", perRow: 32, width?: 640, fields:[{label, size, kind?, on?,show?,cur?}] }
function fields(spec) {
  const per = spec.perRow || 32, W = spec.width || 640, rowH = 40, u = W / per;
  let off = 0, s = '', row = 0;
  const labelOff = spec.unit === 'bit' ? '' : '';
  for (const f of spec.fields) {
    let remaining = f.size, first = true;
    while (remaining > 0) {
      const col = off % per, take = Math.min(remaining, per - col);
      row = Math.floor(off / per);
      const x = col * u, y = row * (rowH + 22) + 16, w = take * u;
      const fits = tw(f.label, 12, true) + 8 < w;
      s += `<g class="${cls('fld', f.kind)}"${stepAttrs(f)}><rect x="${x}" y="${y}" width="${w}" height="${rowH}"/>` +
        `<text x="${x + w / 2}" y="${y + rowH / 2}" text-anchor="middle" dominant-baseline="middle">${esc(fits || first ? f.label : '')}${!first && fits ? ' (cont.)' : ''}</text>` +
        `<text class="off" x="${x + 2}" y="${y - 6}">${off}${labelOff}</text></g>`;
      off += take; remaining -= take; first = false;
    }
  }
  const rows = Math.ceil(off / per);
  return svgWrap(W, rows * (rowH + 22) + 4, s, spec.title || 'field layout');
}

export async function renderDiagram(spec, opts = {}) {
  if (spec.type === 'graph') return graph(spec, opts);
  if (spec.type === 'sequence') return sequence(spec, opts);
  if (spec.type === 'fields') return fields(spec, opts);
  throw new Error('unknown diagram type: ' + spec.type);
}
