/* Shared helpers for every page: formatting, segmented controls, predictions,
   copy buttons, recorded data, WebGPU setup and timing. Exposed as window.G. */
{
const lang = document.documentElement.lang || 'en';
const T = (window.I18N || {});
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf = (v, d = 0) => Number(v).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', {minimumFractionDigits: d, maximumFractionDigits: d});
const safe = f => { try { return f(); } catch (e) { console.error(e); } };
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const t = (k, ...a) => { let s = T[k] || k; a.forEach((v, i) => { s = s.replace('{' + i + '}', v); }); return s; };

function seg(el, items, cur, on) {
  el.classList.add('seg');
  /* a widget may rebuild its control while one of its buttons has focus: keep focus on the same position */
  const had = el.contains(document.activeElement) ? document.activeElement.dataset.i : null;
  el.innerHTML = items.map((x, i) => `<button class="btn${i === cur ? ' on' : ''}" data-i="${i}" aria-pressed="${i === cur}">${x}</button>`).join('');
  if (had !== null && had !== undefined) { const b = el.querySelector(`[data-i="${had}"]`); if (b) b.focus(); }
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    [...el.children].forEach(c => { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', c === b); });
    on(+b.dataset.i);
  };
}

/* Highlighting for code the widgets write at run time: the same token classes as highlight.py.
   A <pre data-hl="cuda|wgsl|mlir|python|ptx"> is highlighted whenever its text changes; a code box
   the build highlighted keeps its language when a widget replaces its text. */
const W_ = s => s.split(' ');
const C_KW = W_('if else for while do return break continue switch case default struct class template typename const constexpr static inline volatile using namespace auto sizeof __global__ __device__ __host__ __shared__ __restrict__ __forceinline__ unsigned signed true false nullptr enum union extern goto');
const C_TY = W_('void int float double char bool long short half size_t dim3 float2 float4 int4 uint uint32_t int64_t cudaStream_t cudaEvent_t');
const HL = {
  cuda: {kw: C_KW, ty: C_TY, bi: W_('threadIdx blockIdx blockDim gridDim warpSize'), com: '//[^\\n]*|/\\*[\\s\\S]*?\\*/', pre: '#\\s*\\w+[^\\n]*', fn: true},
  wgsl: {kw: W_('fn var let const if else for loop while return break continue struct override switch case default true false'),
    ty: W_('f32 f16 u32 i32 bool vec2 vec3 vec4 vec2f vec3f vec4f vec3u vec2u vec4u mat4x4f array atomic ptr storage uniform workgroup read_write read function private'), com: '//[^\\n]*', attr: '@\\w+', fn: true},
  python: {kw: W_('def return if elif else for while in not and or import from as with class lambda yield None True False pass break continue try except finally raise is global'), com: '#[^\\n]*', attr: '@[\\w.]+', fn: true, sq: true},
  mlir: {kw: W_('func return scf affine linalg arith memref tensor gpu vector for yield ins outs to step iter_args'), ty: W_('f32 f16 i32 i64 index memref tensor'), com: '//[^\\n]*',
    attr: '%[\\w#]+|\\^\\w+|#[\\w.]+', extra: [['t', '![\\w.]+'], ['k', '\\b[a-z_]+(?:\\.[a-z_]+)+\\b']]},
  ptx: {kw: W_('bra ret exit'), com: '//[^\\n]*', pre: '\\.\\w+', attr: '@!?%\\w+|%\\w+(?:\\.[xyzw]\\b)?', extra: [['k', '\\b[a-z]+(?:\\.[a-z0-9]+)+\\b']]},
};
function hl(code, lang) {
  const sp = HL[lang]; if (!sp) return esc(code);
  const parts = [['c', sp.com], ['s', '"(?:\\\\.|[^"\\\\])*"' + (sp.sq ? "|'(?:\\\\.|[^'\\\\])*'" : '')]];
  if (sp.pre) parts.push(['p', sp.pre]);
  if (sp.attr) parts.push(['v', sp.attr]);
  (sp.extra || []).forEach(e => parts.push(e));
  parts.push(['n', '\\b(?:0x[0-9a-fA-F]+|\\d+\\.?\\d*(?:[eE][-+]?\\d+)?[fuUlL]*)\\b'], ['w', '[A-Za-z_]\\w*']);
  const rx = new RegExp(parts.map(p => '(' + p[1] + ')').join('|'), 'gm');
  const kw = new Set(sp.kw || []), ty = new Set(sp.ty || []), bi = new Set(sp.bi || []);
  let out = '', pos = 0, m;
  while ((m = rx.exec(code))) {
    out += esc(code.slice(pos, m.index));
    let gi = 1; while (m[gi] === undefined) gi++;
    let k = parts[gi - 1][0];
    if (k === 'w') k = kw.has(m[0]) ? 'k' : ty.has(m[0]) ? 't' : bi.has(m[0]) ? 'v' : sp.fn && code[rx.lastIndex] === '(' ? 'f' : '';
    out += k ? `<span class="${k}">${esc(m[0])}</span>` : esc(m[0]);
    pos = rx.lastIndex;
  }
  return out + esc(code.slice(pos));
}
/* Listings that wrap long lines instead of scrolling: the same rule as highlight.py's WRAP and
   wrap_lines. Each line becomes a <span class="ln"> holding its own newline, so textContent and Copy
   are unchanged; the hanging indent of a wrapped line is the line's indent plus --h columns. */
const WRAP = {cuda: 3, c: 3, wgsl: 3, mlir: 3, js: 3, python: 2, shell: 2};
function wrapLines(markup) {
  const out = []; let line = [], open = null;
  const flush = nl => {
    const text = line.join('').replace(/<[^>]+>/g, ''), ind = text.length - text.replace(/^ +/, '').length;
    const body = line.join('').replace(/^((?:<span[^>]*>)?)( +)/, '$1<span class="in">$2</span>');
    out.push(`<span class="ln" style="--i:${ind}">${body}${open ? '</span>' : ''}${nl ? '\n' : ''}</span>`);
  };
  markup.split(/(<[^>]+>)/).forEach(tok => {
    if (tok.startsWith('<')) { line.push(tok); open = tok.startsWith('</') ? null : tok; return; }
    tok.split('\n').forEach((part, k) => { if (k) { flush(true); line = open ? [open] : []; } line.push(part); });
  });
  flush(false);
  return out.join('');
}
function autoHL() {
  document.querySelectorAll('pre').forEach(p => { const c = p.querySelector(':scope > code[class^="lang-"]'); if (c && !p.dataset.hl && HL[c.className.slice(5)]) p.dataset.hl = c.className.slice(5); });
  const run = p => {
    const lang = p.dataset.hl, t = p.textContent;
    if (!HL[lang] || p._hl === lang + t || p.querySelector('span') || !t.trim()) return;
    p._hl = lang + t;
    p.classList.toggle('wrap', !!WRAP[lang]); if (WRAP[lang]) p.style.setProperty('--h', WRAP[lang]);
    p.innerHTML = `<code class="lang-${lang}">${WRAP[lang] ? wrapLines(hl(t, lang)) : hl(t, lang)}</code>`;
  };
  document.querySelectorAll('pre[data-hl]').forEach(p => { run(p); new MutationObserver(() => run(p)).observe(p, {childList: true, attributes: true, attributeFilter: ['data-hl']}); });
}

/* Recorded data: window.REC[program] = {run, meta, tables: {name: [rows]}} from data.js */
function rec(prog, table) {
  const r = (window.REC || {})[prog];
  return r && r.tables[table] ? r.tables[table] : null;
}
function recMeta(prog) { const r = (window.REC || {})[prog]; return r ? r.meta : null; }
/* the run folder (its date, 2026-12-12) a record comes from: runs/ holds several, and a recorded panel names its own */
function recRun(prog) { const r = (window.REC || {})[prog]; return r ? r.run : null; }
/* the label of a recorded panel: tag, what it shows, the device and the date of its run */
function recLabel(prog, what) {
  const m = recMeta(prog) || {}, run = recRun(prog);
  return `<span class="tag rec">${esc(t('recorded'))}</span> ${what}${m.device ? ' · ' + esc(m.device) : ''}${run ? ', ' + esc(run) : ''}`;
}

/* Predictions. A .predict block (data-right) records the reader's FIRST choice: later clicks show the
   other explanations but never change what was recorded, so the exercises page's tally means something.
   An element with data-gate="<predict id>" (a hero's recorded number, a listing that holds the answer)
   stays hidden behind a one-line note until that Predict has an answer, or until the reader opens it
   anyway. Answers live in localStorage; when storage is blocked they live in this page only. */
const MEM = {};
function pget(id) { try { const v = localStorage.getItem('gft.pred.' + id); if (v !== null) return v; } catch (e) {} return MEM[id] || null; }
function pset(id, o) { MEM[id] = o; try { localStorage.setItem('gft.pred.' + id, o); } catch (e) {} }
const answered = id => pget(id) !== null;
function openGates(id) {
  document.querySelectorAll(`[data-gate="${id}"]`).forEach(el => { el.hidden = false; if (el._note) { el._note.remove(); el._note = null; } });
  document.dispatchEvent(new CustomEvent('predicted', {detail: id}));
}
/* One polite live region per page, present and empty from the start, so a screen reader hears a widget's headline
   result when the reader changes a control. say() waits for a pause, so a dragged slider speaks once. */
let liveT = 0;
function say(text) {
  let l = document.getElementById('gLive');
  if (!l) { l = document.createElement('div'); l.id = 'gLive'; l.className = 'vh'; l.setAttribute('aria-live', 'polite'); document.body.prepend(l); }
  clearTimeout(liveT); liveT = setTimeout(() => { l.textContent = String(text).replace(/\s+/g, ' ').trim(); }, 350);
}
/* the text of a .kv panel read as pairs: "8 sectors, 50% useful" */
const kvText = el => el ? [...el.children].map(d => d.innerText.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean).join(', ') : '';
/* after "Show anyway" the button is gone: put keyboard focus on what it revealed */
function reveal(el) { if (!el) return; if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); el.focus({preventScroll: true}); }
function gates() {
  document.querySelectorAll('[data-gate]').forEach(el => {
    const id = el.dataset.gate, box = document.getElementById(id);
    if (!box) { console.error('data-gate names no Predict:', id); return; }
    if (answered(id)) return;
    el.hidden = true;
    const n = document.createElement('p'); n.className = 'gated';
    n.innerHTML = `<span>${t('gateNote', `<a href="#${id}">${esc(t('gatePredict'))}</a>`)}</span> <button class="btn sm" type="button">${esc(t('showAnyway'))}</button>`;
    n.querySelector('button').onclick = () => { el.hidden = false; n.remove(); el._note = null; reveal(el); };
    el.before(n); el._note = n;
  });
}
function predicts() {
  document.querySelectorAll('.predict').forEach(box => {
    const id = box.id, right = box.dataset.right, ans = box.querySelector('.ans');
    const letter = o => (box.querySelector(`.opts .btn[data-o="${o}"] b`) || {}).textContent || o.toUpperCase();
    const show = (o, first) => {
      box.querySelectorAll('.opts .btn').forEach(b => {
        b.classList.toggle('on', b.dataset.o === o);
        b.classList.toggle('right', b.dataset.o === right);
        b.classList.toggle('wrong', b.dataset.o === o && o !== right);
        b.setAttribute('aria-pressed', b.dataset.o === o);
      });
      if (ans) {
        ans.hidden = false;
        const v = ans.querySelector('.verdict');
        if (v) v.textContent = first === right ? t('right') : t('notQuiteIs', letter(right));
        let f = ans.querySelector('.first');
        if (o !== first) {
          if (!f) { f = document.createElement('p'); f.className = 'first'; ans.prepend(f); }
          f.textContent = t('firstAnswer', letter(first));
        } else if (f) f.remove();
      }
    };
    box.querySelector('.opts')?.addEventListener('click', e => {
      const b = e.target.closest('.btn'); if (!b) return;
      const had = pget(id);
      if (had === null) { pset(id, b.dataset.o); openGates(id); }
      show(b.dataset.o, had === null ? b.dataset.o : had);
      if (ans) say(ans.innerText);
    });
    const o = pget(id); if (o) show(o, o);
  });
  gates();
}

function copies() {
  document.querySelectorAll('.copy').forEach(b => b.addEventListener('click', async () => {
    const pre = b.closest('.codebox').querySelector('pre');
    try { await navigator.clipboard.writeText(pre.textContent); b.textContent = t('copied'); }
    catch (e) { b.textContent = t('copyFailed'); }
    setTimeout(() => { b.textContent = t('copy'); }, 1600);
  }));
}

/* WebGPU: one device per page, created on first use. status(html) reports progress. */
let gpuP = null;
function gpu(status) {
  if (gpuP) return gpuP;
  gpuP = (async () => {
    const say = h => status && (status.innerHTML = h);
    if (!navigator.gpu) { say(t('noWebGPU')); return null; }
    try {
      const ad = await navigator.gpu.requestAdapter({powerPreference: 'high-performance'});
      if (!ad) { say(t('noAdapter')); return null; }
      const feats = ['timestamp-query', 'subgroups'].filter(f => ad.features.has(f));
      const dev = await ad.requestDevice({requiredFeatures: feats});
      const inf = ad.info || {};
      const name = [inf.vendor, inf.architecture, inf.description].filter(Boolean).join(' · ') || t('unnamedGPU');
      dev.lost.then(i => { gpuP = null; say(t('deviceLost') + ' ' + esc(i.message || '')); });
      say(t('webgpuOK', esc(name)));
      return {dev, name, info: inf, limits: ad.limits};
    } catch (e) { say(t('webgpuFail') + ' ' + esc(e.message || e)); return null; }
  })();
  return gpuP;
}

/* Time `run(reps)` (which submits work and awaits queue completion); best of 3, ~150 ms each. */
async function timeIt(dev, encode) {
  const go = async R => {
    const enc = dev.createCommandEncoder();
    for (let r = 0; r < R; r++) encode(enc);
    const cb = enc.finish(), t0 = performance.now();
    dev.queue.submit([cb]); await dev.queue.onSubmittedWorkDone();
    return (performance.now() - t0) / 1000;
  };
  await go(1);
  const t1 = await go(1), R = Math.max(1, Math.min(64, Math.ceil(.15 / Math.max(t1, 1e-5))));
  let best = 1e9;
  for (let k = 0; k < 3; k++) best = Math.min(best, await go(R) / R);
  return best;
}

/* A compute pass that dispatches `pipe` with `bg` over `groups` workgroups. */
function pass(pipe, bg, groups) {
  return enc => { const p = enc.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, bg); p.dispatchWorkgroups(...[].concat(groups)); p.end(); };
}

/* Horizontal bar rows: items [{label, value, text, cls}] */
function bars(el, items, max) {
  const mx = max || Math.max(...items.map(i => i.value), 1e-12);
  el.classList.add('bars');
  el.innerHTML = items.map(i => `<div class="br"><span>${i.label}</span><div class="t"><i class="${i.cls || ''}" style="width:${Math.max(.5, i.value / mx * 100).toFixed(1)}%"></i></div><span class="v">${i.text}</span></div>`).join('');
}

function pl(n, one, few, many) {
  if (lang !== 'ru') return Math.abs(n) === 1 ? one : few;
  if (!Number.isInteger(n)) return few;
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
}

/* Kept state (gft.<key> in localStorage). When the browser blocks storage the values live in this page
   only, so a widget still counts what the reader did until the page is left; G.persist says which. */
const SMEM = new Map();
const persist = (() => { try { localStorage.setItem('gft.probe', '1'); localStorage.removeItem('gft.probe'); return true; } catch (e) { return false; } })();
function store(key, val) {
  if (val === undefined) {
    try { const v = localStorage.getItem('gft.' + key); if (v !== null) return JSON.parse(v); } catch (e) {}
    try { return SMEM.has(key) ? JSON.parse(SMEM.get(key)) : null; } catch (e) { return null; }
  }
  const s = JSON.stringify(val); SMEM.set(key, s);
  try { localStorage.setItem('gft.' + key, s); } catch (e) {}
}
/* Remove kept state whose key (without "gft.") passes test, from storage and from the in-page copies. */
function forget(test) {
  try { Object.keys(localStorage).filter(k => k.startsWith('gft.') && test(k.slice(4))).forEach(k => localStorage.removeItem(k)); } catch (e) {}
  [...SMEM.keys()].filter(test).forEach(k => SMEM.delete(k));
  Object.keys(MEM).filter(id => test('pred.' + id)).forEach(id => delete MEM[id]);
}
/* Kept keys (without "gft.") that start with prefix, from storage and from the in-page copies. */
function storedKeys(prefix) {
  const out = new Set();
  try { Object.keys(localStorage).forEach(k => { if (k.startsWith('gft.' + prefix)) out.add(k.slice(4)); }); } catch (e) {}
  SMEM.forEach((v, k) => { if (k.startsWith(prefix)) out.add(k); });
  Object.keys(MEM).forEach(id => { if (('pred.' + id).startsWith(prefix)) out.add('pred.' + id); });
  return [...out].sort();
}

/* Sliders: screen readers announce aria-valuetext, so give each range input the value its label shows
   (the last <b> of its <label for>), and keep that number out of the label's name. A widget that sets
   its own aria-valuetext keeps it. */
function rangeText(el) {
  if (!el || el.type !== 'range' || !el.id) return;
  const lab = document.querySelector(`label[for="${el.id}"]`), b = lab && [...lab.querySelectorAll('b')].pop();
  if (!b) return;
  b.setAttribute('aria-hidden', 'true');
  const cur = el.getAttribute('aria-valuetext');
  if (cur !== null && cur !== el._vt) return;
  const v = b.textContent.trim(); if (v) { el.setAttribute('aria-valuetext', v); el._vt = v; }
}
function ranges() {
  document.querySelectorAll('input[type=range]').forEach(rangeText);
  document.addEventListener('input', e => rangeText(e.target));
  document.addEventListener('change', e => rangeText(e.target));
}

/* The "On this page" row scrolls sideways when it does not fit: mark it so the CSS can fade its edge. */
function tocFade() {
  const w = document.querySelector('.toc .w'); if (!w) return;
  const f = () => w.classList.toggle('more', w.scrollWidth > w.clientWidth + 1 && w.scrollLeft + w.clientWidth < w.scrollWidth - 1);
  f(); w.addEventListener('scroll', f, {passive: true}); new ResizeObserver(f).observe(w);
}

window.G = {say, kvText, reveal, $, esc, nf, safe, RM, t, lang, seg, rec, recMeta, recRun, recLabel, gpu, timeIt, pass, bars, store, persist, forget, storedKeys, hl, pl, answered, pget};
/* Header: the theme button switches between light and dark and keeps the choice (gft.theme); without a choice the
   page follows the system. The language link carries the section in view, since both languages share section ids. */
function header() {
  const root = document.documentElement, btn = document.querySelector('.top .theme');
  /* the sticky header can wrap to two rows (narrow windows, zoom, long Russian labels): measure it, so the
     "On this page" strip sits right under it and an anchor or a focused control lands below both */
  const top = document.querySelector('.top'), toc = document.querySelector('.toc');
  const fit = () => {
    const sticky = top && getComputedStyle(top).position === 'sticky', h = sticky ? top.getBoundingClientRect().height : 0;
    if (toc) toc.style.top = h + 'px';
    const tocH = toc && getComputedStyle(toc).position === 'sticky' ? toc.getBoundingClientRect().height : 0;
    root.style.scrollPaddingTop = (sticky ? Math.ceil(h + tocH + 12) : 16) + 'px';
  };
  if (top) { fit(); new ResizeObserver(fit).observe(top); addEventListener('resize', fit); }
  const eff = () => root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  if (btn) {
    const mark = () => btn.setAttribute('aria-pressed', eff() === 'dark');
    mark();
    btn.addEventListener('click', () => { const n = eff() === 'dark' ? 'light' : 'dark'; root.dataset.theme = n; store('theme', n); mark(); });
  }
  document.querySelectorAll('.top .lsw a').forEach(a => a.addEventListener('click', () => {
    let id = '';
    /* the heading closest above the top of the view; DOM order is not screen order in two-column bands */
    let best = -Infinity;
    if (window.scrollY > 200) document.querySelectorAll('main h2[id], main h3[id]').forEach(h => { const y = h.getBoundingClientRect().top; if (y < 160 && y > best) { best = y; id = h.id; } });
    if (!id && location.hash) id = location.hash.slice(1);
    a.href = a.href.split('#')[0] + (id ? '#' + id : '');
  }));
}
document.addEventListener('DOMContentLoaded', () => { safe(() => say('')); safe(header); safe(predicts); safe(copies); safe(autoHL); safe(tocFade); safe(ranges); });
}
