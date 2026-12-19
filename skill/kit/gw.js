/* groundwork kit runtime. Vanilla JS, no dependencies.
   Components: theme, claims drawer, term tips, code blocks, steppers (incl. code walkthroughs),
   data-bound values, charts (hbar, line) with "Show data" tables. See references/kit.md. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DATA = {};
  $$('script[type="application/json"][id^="data-"]').forEach(s => { try { DATA[s.id.slice(5)] = JSON.parse(s.textContent); } catch (e) { console.error('bad JSON in', s.id, e); } });
  const get = (path) => { // "ds:a.b.0.c"
    const [ds, p] = path.split(':');
    let v = DATA[ds];
    for (const k of (p || '').split('.').filter(Boolean)) v = v == null ? undefined : v[k];
    if (v === undefined) console.error('groundwork: missing data path', path);
    return v;
  };
  const fmt = (v, el) => {
    if (typeof v !== 'number') return String(v);
    const d = el && el.dataset.digits != null ? +el.dataset.digits : (Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2);
    let s = v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    if (el && el.dataset.sign && v > 0) s = '+' + s;
    return s + (el && el.dataset.suffix ? el.dataset.suffix : '');
  };

  /* ---------- theme ---------- */
  const root = document.documentElement;
  const saved = localStorage.getItem('gw-theme');
  root.dataset.theme = saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  $$('.theme-btn').forEach(b => b.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('gw-theme', root.dataset.theme);
    redrawAll();
  }));

  /* ---------- data-bound values: <span data-v="bench:p50.ours" data-digits="1" data-suffix=" ms"> ---------- */
  $$('[data-v]').forEach(el => { const v = get(el.dataset.v); if (v !== undefined) el.textContent = fmt(v, el); });
  $$('[data-v-delta]').forEach(el => { const [a, b] = el.dataset.vDelta.split('|').map(get); el.textContent = fmt(b - a, el); });
  $$('[data-v-ratio]').forEach(el => { const [a, b] = el.dataset.vRatio.split('|').map(get); el.textContent = fmt(b / a, el); });
  $$('[data-v-pct]').forEach(el => { const [a, b] = el.dataset.vPct.split('|').map(get); el.textContent = fmt((b - a) / a * 100, el); });

  /* ---------- claims drawer ---------- */
  let CLAIMS = {};
  const cs = $('#gw-claims'); if (cs) { try { CLAIMS = JSON.parse(cs.textContent); } catch (e) { console.error(e); } }
  const drawer = document.createElement('aside');
  drawer.className = 'drawer'; drawer.setAttribute('role', 'dialog'); drawer.setAttribute('aria-label', 'Evidence');
  document.body.appendChild(drawer);
  function evHtml(e) {
    const link = e.url ? '<a href="' + esc(e.url) + '" target="_blank" rel="noopener">' + esc(e.ref || e.url) + '</a>' : esc(e.ref || '');
    let h = '<div class="ev"><div class="k">' + esc(e.type || 'source') + '</div>' + link;
    if (e.quote) h += '<blockquote>' + esc(e.quote) + '</blockquote>';
    if (e.cmd) h += '<pre class="term"><code><span class="dim">$ </span>' + esc(e.cmd) + (e.out ? '\n' + esc(e.out) : '') + '</code></pre>';
    if (e.note) h += '<div class="fig-note">' + esc(e.note) + '</div>';
    return h + '</div>';
  }
  function openClaim(id, btn) {
    const c = CLAIMS[id];
    if (!c) { drawer.innerHTML = '<button class="x" aria-label="Close">&times;</button><div class="claim">Unknown claim ' + esc(id) + '</div>'; }
    else {
      drawer.innerHTML = '<button class="x" aria-label="Close">&times;</button>' +
        '<div class="id">' + esc(id) + ' &middot; <span class="badge ' + esc(c.status) + '">' + esc(c.status) + '</span>' + (c.kind ? ' &middot; ' + esc(c.kind) : '') + '</div>' +
        '<div class="claim">' + esc(c.claim) + '</div>' + (c.evidence || []).map(evHtml).join('') +
        (c.check ? '<div class="ev"><div class="k">grounding check</div>' + esc(c.check) + '</div>' : '');
    }
    drawer.classList.add('open');
    $('.x', drawer).addEventListener('click', () => { drawer.classList.remove('open'); btn && btn.focus(); });
    $('.x', drawer).focus();
  }
  $$('.c[data-c]').forEach(b => {
    const c = CLAIMS[b.dataset.c];
    if (c && c.status === 'weak') b.classList.add('weak');
    if (c && c.kind === 'measured') b.classList.add('ours');
  });
  // delegated, so claim buttons inside cloned content (diagram detail panels) work too
  document.addEventListener('click', e => { const b = e.target.closest('.c[data-c]'); if (b) { e.stopPropagation(); openClaim(b.dataset.c, b); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') drawer.classList.remove('open'); });

  /* ---------- term tips: <span class="tm" data-def="..."> ---------- */
  const tip = document.createElement('div'); tip.className = 'tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip);
  function showTip(html, x, y) {
    tip.innerHTML = html; tip.classList.add('on');
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x - r.width / 2)) + 'px';
    tip.style.top = (y - r.height - 10 < 8 ? y + 18 : y - r.height - 10) + 'px';
  }
  const hideTip = () => tip.classList.remove('on');
  $$('.tm[data-def]').forEach(t => {
    t.tabIndex = 0;
    const on = () => { const r = t.getBoundingClientRect(); showTip(esc(t.dataset.def), r.left + r.width / 2, r.top); };
    t.addEventListener('mouseenter', on); t.addEventListener('focus', on);
    t.addEventListener('mouseleave', hideTip); t.addEventListener('blur', hideTip);
  });

  /* ---------- code blocks: line spans + light tokenizing ---------- */
  const KW = new Set(('if else for while do return break continue switch case default func fn function def class struct enum impl trait interface type let const var mut pub use import from export package go defer select chan map range async await yield try catch except finally raise throw new delete match where self this super nil null None true false True False static void int uint long float double bool char string unsafe extern lambda with as in is not and or').split(' '));
  function tokenize(src, lang) {
    const hash = /^(py|python|sh|bash|shell|zsh|yaml|yml|toml|rb|ruby|r|make|dockerfile|conf)$/.test(lang || '');
    const sqlish = /^(sql|lua|hs|haskell)$/.test(lang || '');
    const re = new RegExp([
      '(\\/\\*[\\s\\S]*?\\*\\/' + (hash ? '|#[^\\n]*' : '|\\/\\/[^\\n]*') + (sqlish ? '|--[^\\n]*' : '') + ')',
      '("(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`)',
      '(\\b\\d[\\d_]*(?:\\.\\d+)?(?:e[+-]?\\d+)?\\b|\\b0x[0-9a-f]+\\b)',
      '([A-Za-z_][A-Za-z0-9_]*)'
    ].join('|'), 'gi');
    let out = '', last = 0, m;
    while ((m = re.exec(src))) {
      out += esc(src.slice(last, m.index)); last = re.lastIndex;
      if (m[1]) out += '<span class="tk-c">' + esc(m[1]) + '</span>';
      else if (m[2]) out += '<span class="tk-s">' + esc(m[2]) + '</span>';
      else if (m[3]) out += '<span class="tk-n">' + esc(m[3]) + '</span>';
      else out += KW.has(m[4]) ? '<span class="tk-k">' + m[4] + '</span>' : m[4];
    }
    return out + esc(src.slice(last));
  }
  $$('pre > code').forEach(code => {
    const pre = code.parentElement;
    if (pre.dataset.plain != null) return;
    const lang = (code.className.match(/lang-(\w+)/) || [])[1] || pre.dataset.lang;
    const raw = code.textContent.replace(/\n$/, '');
    // tokenize line by line, carrying block-comment state across lines
    let inBlock = false;
    const lines = raw.split('\n').map(l => {
      if (lang === 'none') return esc(l);
      let pre = '';
      if (inBlock) {
        const end = l.indexOf('*/');
        if (end < 0) return '<span class="tk-c">' + esc(l) + '</span>';
        pre = '<span class="tk-c">' + esc(l.slice(0, end + 2)) + '</span>'; l = l.slice(end + 2); inBlock = false;
      }
      const open = l.lastIndexOf('/*');
      if (open >= 0 && l.indexOf('*/', open) < 0 && !/["'`]/.test(l.slice(0, open))) {
        inBlock = true;
        return pre + tokenize(l.slice(0, open), lang) + '<span class="tk-c">' + esc(l.slice(open)) + '</span>';
      }
      return pre + tokenize(l, lang);
    });
    const start = +(pre.dataset.start || 1);
    code.innerHTML = lines.map((l, i) => '<span class="ln" data-n="' + (start + i) + '">' + (l || ' ') + '</span>').join('');
  });
  function markLines(pre, spec) {
    const start = +(pre.dataset.start || 1);
    const lines = $$('.ln', pre);
    if (!spec) { lines.forEach(l => l.classList.remove('hl', 'dim')); return; }
    const want = inSpecFn(spec);
    let first = null;
    lines.forEach((l, i) => { const on = want(start + i); l.classList.toggle('hl', on); l.classList.toggle('dim', !on); if (on && first == null) first = l; });
    if (first) { const top = first.offsetTop - pre.clientHeight / 3; pre.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? 'auto' : 'smooth' }); }
  }


  /* ---------- diagrams: hover to trace connections, click a box for its detail panel ---------- */
  $$('svg.dg').forEach(svg => {
    const wrap = svg.closest('.dg-wrap');
    const details = wrap && wrap.nextElementSibling && wrap.nextElementSibling.classList.contains('dg-details') ? wrap.nextElementSibling : null;
    const nodes = $$('g.n[data-id], g.fc[data-id]', svg);
    const edges = $$('g.e[data-from], g.e[data-to]', svg);
    const unlit = () => { svg.classList.remove('hov'); nodes.concat(edges).forEach(x => x.classList.remove('lit')); };
    const lit = id => {
      svg.classList.add('hov');
      const keep = new Set([id]);
      edges.forEach(e => { const on = e.dataset.from === id || e.dataset.to === id; e.classList.toggle('lit', on); if (on) { keep.add(e.dataset.from); keep.add(e.dataset.to); } });
      nodes.forEach(n => n.classList.toggle('lit', keep.has(n.dataset.id)));
    };
    if (edges.length) nodes.forEach(n => { n.addEventListener('pointerenter', () => lit(n.dataset.id)); n.addEventListener('pointerleave', unlit); n.addEventListener('focus', () => lit(n.dataset.id)); n.addEventListener('blur', unlit); });
    if (!details) return;
    let panel = null, openId = null;
    nodes.forEach(n => {
      const d = details.querySelector('[data-for="' + CSS.escape(n.dataset.id) + '"]');
      if (!d) return;
      n.classList.add('has-detail'); n.setAttribute('tabindex', '0'); n.setAttribute('role', 'button');
      n.setAttribute('aria-label', 'Details for ' + (n.textContent.trim().split(/\s+/).slice(0, 4).join(' ')));
      const toggle = () => {
        if (!panel) { panel = document.createElement('div'); panel.className = 'dg-panel'; panel.setAttribute('aria-live', 'polite'); details.after(panel); }
        if (openId === n.dataset.id) { panel.hidden = true; openId = null; nodes.forEach(x => x.classList.remove('sel')); return; }
        panel.innerHTML = '<button class="x" aria-label="Close details">&times;</button>' + d.innerHTML;
        panel.hidden = false; openId = n.dataset.id;
        nodes.forEach(x => x.classList.toggle('sel', x === n));
        panel.querySelector('.x').onclick = toggle;
      };
      n.addEventListener('click', toggle);
      n.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle(); } });
    });
    if (nodes.some(n => n.classList.contains('has-detail'))) { const h = document.createElement('p'); h.className = 'dg-hint'; h.textContent = 'Click a box with a blue outline for details.'; details.after(h); }
  });

  /* ---------- tokens: dots that travel along diagram edges as the stepper advances ---------- */
  const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  function edgePath(svg, eid) { const g = svg.querySelector('[data-eid="' + CSS.escape(eid) + '"]'); return g && g.querySelector('path:not(.ah)'); }
  function placeTok(t, path, f, rev) { const L = path.getTotalLength(), p = path.getPointAtLength((rev ? 1 - f : f) * L); t.setAttribute('transform', 'translate(' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) + ')'); }
  function setTokens(toks, k, prevK) {
    toks.forEach(t => {
      cancelAnimationFrame(t._raf);
      const moves = JSON.parse(t.dataset.moves || '{}'), keys = Object.keys(moves).map(Number).sort((a, b) => a - b);
      const svg = t.ownerSVGElement;
      const res = ref => { const rev = String(ref).startsWith('-'); return { path: edgePath(svg, rev ? ref.slice(1) : ref), rev }; };
      if (moves[k] != null) {
        const { path, rev } = res(moves[k]); if (!path) return console.error('token: no edge', moves[k]);
        t.classList.add('at');
        if (k === prevK + 1 && !reduceMotion) {
          const t0 = performance.now(), dur = +(t.dataset.dur || 900);
          placeTok(t, path, 0, rev);
          const tick = now => { const f = Math.min(1, (now - t0) / dur); placeTok(t, path, ease(f), rev); if (f < 1) t._raf = requestAnimationFrame(tick); };
          t._raf = requestAnimationFrame(tick);
        } else placeTok(t, path, 1, rev);
        return;
      }
      const before = keys.filter(x => x < k).pop();
      if (before != null && t.dataset.persist !== '0') { const { path, rev } = res(moves[before]); if (path) { placeTok(t, path, 1, rev); t.classList.add('at'); return; } }
      t.classList.remove('at');
    });
  }

  /* ---------- stepper ----------
     <figure class="fig stepper">
       <div class="stage"> any SVG/HTML; elements carry data-on="2-" (dim outside), data-show="3" (hidden outside), data-cur="3" (highlight) </div>
       <pre class="n" data-start="40"><code>...</code></pre>        optional; steps highlight lines via data-lines="44-47"
       <table class="vars"> <td data-vals='["0","1","1"]'> per-step values </table>   optional
       <ol class="steps"><li data-lines="44-47">caption for step 1</li>...</ol>
     </figure>
     Spec grammar: "3" | "3-" | "-3" | "2-4" | "1,3,5-" (steps are 1-based). */
  function inSpecFn(spec) {
    const parts = String(spec).split(',').map(s => s.trim()).filter(Boolean).map(p => {
      if (/^\d+$/.test(p)) return [+p, +p];
      const m = p.match(/^(\d*)-(\d*)$/); if (!m) { console.error('bad step spec', spec); return [0, -1]; }
      return [m[1] ? +m[1] : -Infinity, m[2] ? +m[2] : Infinity];
    });
    return k => parts.some(([a, b]) => k >= a && k <= b);
  }
  $$('.stepper').forEach(fig => {
    const steps = $$('ol.steps > li', fig);
    const n = steps.length; if (!n) return;
    steps.forEach((li, i) => li.insertAdjacentHTML('afterbegin', '<span class="sn">' + (i + 1) + '/' + n + '</span>'));
    const pre = $('pre', fig);
    const ctrl = document.createElement('div'); ctrl.className = 'ctrl';
    ctrl.innerHTML = '<button class="prev" aria-label="Previous step">&larr;</button><button class="pri next">Next &rarr;</button>' +
      '<button class="play" aria-label="Play">Play</button><button class="reset">Reset</button><div class="bar"><i></i></div><span class="count" aria-live="polite"></span>';
    $('ol.steps', fig).before(ctrl);
    fig.tabIndex = 0;
    let k = 1, timer = null;
    const els = { on: $$('[data-on]', fig), show: $$('[data-show]', fig), cur: $$('[data-cur]', fig), vals: $$('[data-vals]', fig), toks: $$('.tok', fig) };
    let prevK = 0;
    const parsed = new Map();
    const spec = (el, a) => { const key = a + '|' + el.dataset[a]; if (!parsed.has(key)) parsed.set(key, inSpecFn(el.dataset[a])); return parsed.get(key); };
    function render() {
      els.on.forEach(el => el.classList.toggle('is-off', !spec(el, 'on')(k)));
      els.show.forEach(el => el.classList.toggle('is-hidden', !spec(el, 'show')(k)));
      els.cur.forEach(el => el.classList.toggle('is-cur', spec(el, 'cur')(k)));
      els.vals.forEach(el => {
        const raw = el.dataset.vals; let arr;
        try { arr = raw.trim().startsWith('[') ? JSON.parse(raw) : raw.split('|'); } catch (e) { arr = raw.split('|'); }
        const v = arr[Math.min(k, arr.length) - 1], prev = k > 1 ? arr[Math.min(k - 1, arr.length) - 1] : v;
        el.textContent = v == null ? '' : v; el.classList.toggle('chg', k > 1 && v !== prev);
      });
      steps.forEach((li, i) => li.classList.toggle('cur', i === k - 1));
      if (pre) markLines(pre, steps[k - 1].dataset.lines);
      $('.prev', ctrl).disabled = k === 1; $('.next', ctrl).disabled = k === n;
      $('.count', ctrl).textContent = 'step ' + k + ' of ' + n;
      $('.bar i', ctrl).style.width = (k / n * 100) + '%';
      setTokens(els.toks, k, prevK); prevK = k;
    }
    const go = d => { k = Math.max(1, Math.min(n, k + d)); render(); };
    const stop = () => { clearInterval(timer); timer = null; $('.play', ctrl).textContent = 'Play'; };
    $('.prev', ctrl).onclick = () => { stop(); go(-1); };
    $('.next', ctrl).onclick = () => { stop(); go(1); };
    $('.reset', ctrl).onclick = () => { stop(); k = 1; render(); };
    $('.play', ctrl).onclick = () => {
      if (timer) return stop();
      if (k === n) k = 0;
      $('.play', ctrl).textContent = 'Pause';
      go(1); timer = setInterval(() => { if (k >= n) return stop(); go(1); }, +(fig.dataset.interval || 1800));
    };
    fig.addEventListener('keydown', e => {
      if (e.target.closest('input,textarea,select')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); stop(); go(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); stop(); go(-1); }
    });
    fig.gwStep = (i) => { stop(); k = Math.max(1, Math.min(n, i)); render(); }; // used by screenshot script
    fig.gwSteps = n;
    render();
  });

  /* ---------- charts ---------- */
  function S(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
  function T(parent, x, y, str, cls, anchor) { const t = S('text', { x, y, class: cls || '', 'text-anchor': anchor || 'start', 'dominant-baseline': 'middle' }, parent); t.textContent = str; return t; }
  const color = (s, i) => s.color ? 'var(--' + s.color + ')' : 'var(--s' + ((i % 6) + 1) + ')';
  function niceTicks(lo, hi, n) {
    const span = hi - lo || 1, step0 = span / (n || 5), mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => span / s <= (n || 5)) || mag * 10;
    const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10)); return out;
  }
  function hoverTip(el, html) {
    el.addEventListener('pointerenter', e => showTip(html, e.clientX, e.clientY - 6));
    el.addEventListener('pointermove', e => showTip(html, e.clientX, e.clientY - 6));
    el.addEventListener('pointerleave', hideTip);
  }
  function dataTable(fig, head, rows) {
    let d = $('details.data', fig);
    if (!d) { d = document.createElement('details'); d.className = 'data'; d.innerHTML = '<summary>Show data</summary><div class="tw"></div>'; fig.appendChild(d); }
    $('.tw', d).innerHTML = '<table><thead><tr>' + head.map((h, i) => '<th' + (i ? ' class="num"' : '') + '>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map(r => '<tr>' + r.map((c, i) => i ? '<td class="num">' + esc(c) + '</td>' : '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
  }
  function legend(host, series) {
    if (series.length < 2) return;
    const ul = document.createElement('ul'); ul.className = 'legend';
    ul.innerHTML = series.map((s, i) => '<li><i style="background:' + color(s, i) + '"></i>' + esc(s.label || s.key) + '</li>').join('');
    host.appendChild(ul);
  }
  const fv = (v, spec) => (typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: spec.digits != null ? spec.digits : 2 }) : v) + (spec.unit ? ' ' + spec.unit : '');

  /* hbar: { unit, digits, series:[{key,label,color?}], rows:[{label, v:{key:number}, hl?}], ref?:{value,label}, max? } */
  function drawHbar(host, spec, w) {
    const series = spec.series || [{ key: 'v', label: spec.unit || 'value' }];
    const narrow = w < 560;
    const L = Math.min(narrow ? 120 : 200, Math.max(70, Math.max(...spec.rows.map(r => r.label.length)) * 7.2 + 12));
    const R = 64, bh = series.length > 1 ? 12 : 16, gap = 3, rowH = series.length * (bh + gap) + 14, top = 8;
    const vals = spec.rows.flatMap(r => series.map(s => r.v[s.key])).filter(v => typeof v === 'number');
    const max = spec.max != null ? spec.max : Math.max(...vals, spec.ref ? spec.ref.value : 0) * 1.05;
    const min = Math.min(0, ...vals);
    const H = top + spec.rows.length * rowH + 28;
    const svg = S('svg', { width: w, height: H, viewBox: '0 0 ' + w + ' ' + H, role: 'img', 'aria-label': spec.title || 'bar chart', class: 'chart' }, host);
    const x = v => L + (v - min) / (max - min) * (w - L - R);
    const g = S('g', { class: 'grid' }, svg);
    niceTicks(min, max, narrow ? 4 : 6).forEach(t => { S('line', { x1: x(t), x2: x(t), y1: top - 4, y2: H - 22 }, g); T(svg, x(t), H - 10, fv(t, { digits: spec.digits }), '', 'middle'); });
    spec.rows.forEach((r, i) => {
      const y0 = top + i * rowH;
      const lab = T(svg, L - 10, y0 + (rowH - 14) / 2, r.label, 'lab', 'end'); if (r.hl) lab.setAttribute('font-weight', '600');
      series.forEach((s, j) => {
        const v = r.v[s.key]; if (typeof v !== 'number') return;
        const y = y0 + j * (bh + gap);
        const bar = S('rect', { x: Math.min(x(0), x(v)), y, width: Math.max(1, Math.abs(x(v) - x(0))), height: bh, rx: 2, fill: color(s, j), class: 'bar', opacity: spec.rows.some(q => q.hl) && !r.hl ? 0.55 : 1 }, svg);
        T(svg, Math.max(x(0), x(v)) + 6, y + bh / 2, fv(v, spec).replace(' ' + (spec.unit || '~'), ''), 'val');
        hoverTip(bar, '<b>' + esc(r.label) + '</b><br>' + esc(s.label || s.key) + ': ' + esc(fv(v, spec)));
      });
    });
    if (spec.ref) { S('line', { x1: x(spec.ref.value), x2: x(spec.ref.value), y1: top - 4, y2: H - 22, class: 'ref' }, svg); if (spec.ref.label) T(svg, x(spec.ref.value) + 4, top, spec.ref.label, 'val'); }
  }
  /* line: { x:{label,unit,log?}, y:{label,unit,log?,min?,max?}, series:[{key,label,color?,points:[[x,y],...]}], ref?:{y,label} , digits } */
  function drawLine(host, spec, w) {
    const narrow = w < 560, H = narrow ? 240 : 300, L = 56, R = narrow ? 12 : 110, top = 14, B = 44;
    const all = spec.series.flatMap(s => s.points);
    const xl = !!spec.x.log, yl = !!spec.y.log;
    const tx = v => xl ? Math.log10(v) : v, ty = v => yl ? Math.log10(v) : v;
    const xs = all.map(p => tx(p[0])), ys = all.map(p => ty(p[1]));
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    let y0 = spec.y.min != null ? ty(spec.y.min) : Math.min(...ys, spec.ref ? ty(spec.ref.y) : Infinity), y1 = spec.y.max != null ? ty(spec.y.max) : Math.max(...ys, spec.ref ? ty(spec.ref.y) : -Infinity);
    if (!yl && spec.y.min == null && y0 > 0 && y0 < (y1 - y0)) y0 = 0;
    const pad = (y1 - y0) * 0.06; y1 += pad; if (y0 !== 0) y0 -= pad;
    const X = v => L + (tx(v) - x0) / (x1 - x0 || 1) * (w - L - R), Y = v => top + (1 - (ty(v) - y0) / (y1 - y0 || 1)) * (H - top - B);
    const svg = S('svg', { width: w, height: H, viewBox: '0 0 ' + w + ' ' + H, role: 'img', 'aria-label': spec.title || 'line chart', class: 'chart' }, host);
    const g = S('g', { class: 'grid' }, svg);
    const ticks = (lo, hi, log, n) => log ? (() => { const o = []; for (let e = Math.floor(lo); e <= Math.ceil(hi); e++) o.push(Math.pow(10, e)); return o.filter(v => Math.log10(v) >= lo - 1e-9 && Math.log10(v) <= hi + 1e-9); })() : niceTicks(lo, hi, n);
    ticks(y0, y1, yl, 5).forEach(t => { S('line', { x1: L, x2: w - R, y1: Y(t), y2: Y(t) }, g); T(svg, L - 8, Y(t), fv(t, { digits: spec.digits }), '', 'end'); });
    ticks(x0, x1, xl, narrow ? 4 : 7).forEach(t => T(svg, X(t), H - B + 16, fv(t, { digits: spec.digits }), '', 'middle'));
    T(svg, (L + w - R) / 2, H - 8, spec.x.label + (spec.x.unit ? ' (' + spec.x.unit + ')' : ''), '', 'middle');
    const yt = T(svg, 14, (top + H - B) / 2, spec.y.label + (spec.y.unit ? ' (' + spec.y.unit + ')' : ''), '', 'middle'); yt.setAttribute('transform', 'rotate(-90 14 ' + (top + H - B) / 2 + ')');
    if (spec.ref) { S('line', { x1: L, x2: w - R, y1: Y(spec.ref.y), y2: Y(spec.ref.y), class: 'ref' }, svg); if (spec.ref.label) T(svg, L + 6, Y(spec.ref.y) - 9, spec.ref.label, 'val'); }
    spec.series.forEach((s, i) => {
      const c = color(s, i);
      S('path', { d: s.points.map((p, j) => (j ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join(''), class: 'ln', stroke: c }, svg);
      s.points.forEach(p => { const dot = S('circle', { cx: X(p[0]), cy: Y(p[1]), r: 3.5, fill: c }, svg); hoverTip(dot, '<b>' + esc(s.label || s.key) + '</b><br>' + esc(spec.x.label) + ': ' + esc(fv(p[0], spec.x)) + '<br>' + esc(spec.y.label) + ': ' + esc(fv(p[1], { unit: spec.y.unit, digits: spec.digits }))); });
      if (!narrow) { const lp = s.points[s.points.length - 1]; T(svg, X(lp[0]) + 8, Y(lp[1]), s.label || s.key, 'lab').setAttribute('fill', c); }
    });
  }
  const charts = [];
  $$('figure[data-chart]').forEach(fig => {
    const spec = get(fig.dataset.src);
    if (!spec) return;
    const host = document.createElement('div'); host.className = 'chart-host';
    const anchor = $('figcaption', fig) || $('details.data', fig);
    anchor ? fig.insertBefore(host, anchor) : fig.appendChild(host);
    const type = fig.dataset.chart;
    if (type === 'line') {
      if (!$('.legend', fig) && spec.series.length > 1) legend(host.parentNode.insertBefore(document.createElement('div'), host), spec.series);
      const xsAll = [...new Set(spec.series.flatMap(s => s.points.map(p => p[0])))].sort((a, b) => a - b);
      dataTable(fig, [spec.x.label].concat(spec.series.map(s => s.label || s.key)), xsAll.map(xv => [fv(xv, spec.x)].concat(spec.series.map(s => { const p = s.points.find(q => q[0] === xv); return p ? fv(p[1], { unit: spec.y.unit, digits: spec.digits }) : ''; }))));
    } else {
      const series = spec.series || [{ key: 'v', label: spec.unit || 'value' }];
      if (series.length > 1) legend(host.parentNode.insertBefore(document.createElement('div'), host), series);
      dataTable(fig, [''].concat(series.map(s => s.label || s.key)), spec.rows.map(r => [r.label].concat(series.map(s => r.v[s.key] == null ? '' : fv(r.v[s.key], spec)))));
    }
    charts.push({ host, spec, type, w: 0 });
  });
  function redrawAll(force) {
    charts.forEach(c => {
      const w = Math.floor(c.host.clientWidth); if (!w || (w === c.w && !force)) return;
      c.w = w; c.host.innerHTML = '';
      (c.type === 'line' ? drawLine : drawHbar)(c.host, c.spec, w);
    });
  }
  redrawAll();
  if ('ResizeObserver' in window) { const ro = new ResizeObserver(() => redrawAll()); charts.forEach(c => ro.observe(c.host)); }
  window.addEventListener('load', () => redrawAll(true));
  window.gw = { DATA, CLAIMS, get, openClaim };
})();
