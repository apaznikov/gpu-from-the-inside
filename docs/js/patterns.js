/* Chapter 14, parallel patterns: the four-pattern widget at the top, the recorded scan, histogram, stencil, SpMV
   and library results (runs/2026-12-20), and the live histogram bench. */
{
const {$, esc, nf, safe, seg, rec, gpu, timeIt, store, lang} = G;
const RU = lang === 'ru';
const L = (en, ru) => RU ? ru : en;
const pl = (n, ...f) => G.pl(n, ...f);
const NS = 'http://www.w3.org/2000/svg';
const x2 = v => `2<tspan dy="-6" font-size="10">${v}</tspan>`;
const pow2 = n => Math.round(Math.log2(n));
const times = x => RU ? `в ${nf(x, x < 10 ? 1 : 0)} ${pl(+x.toFixed(x < 10 ? 1 : 0), 'раз', 'раза', 'раз')}` : `${nf(x, x < 10 ? 1 : 0)} times`;
const pct = x => nf(x * 100) + '%';
const recL = (prog, what) => G.recLabel(prog, what);
const modL = what => `<span class="tag mod">${esc(G.t('model'))}</span> ${what}`;
const PEAK = 13400;  /* FP32 peak of the RTX 2080 Ti in GFLOP/s, about 13.4 TFLOP/s by the Turing whitepaper */
const PREREG = 'https://github.com/apaznikov/gpu-from-the-inside/blob/main/runs/2026-12-20/PREREG.md';

/* ---------- the widget at the top: four patterns on small examples ---------- */
const V16 = [3, 1, 0, 2, 1, 3, 2, 0, 1, 1, 2, 3, 0, 2, 1, 1];
const H = {tab: 0, step: 0, mode: 0, dist: 0, seed: 7, pt: [5, 3], row: 2};
const TABS = [L('Scan', 'Префиксная сумма'), L('Histogram', 'Гистограмма'), L('Stencil', 'Трафарет'), 'SpMV'];
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function svgOf(id) { const s = $(id); return {s, W: Math.max(200, s.clientWidth || s.parentElement.clientWidth || 600), H: s.parentElement.clientHeight || 250}; }
const box = (x, y, w, h, fill, txt, tc) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${fill}" stroke="var(--ln)"/>` + (txt !== undefined && w >= 11 ? `<text x="${x + w / 2}" y="${y + h / 2 + 4}" text-anchor="middle" style="font:600 ${w > 22 ? 12 : 11}px 'IBM Plex Mono',monospace;fill:${tc || 'var(--ink)'}">${txt}</text>` : '');

/* scan: Hillis–Steele steps, or the three phases of the work-efficient scan on tiles of 4 */
function hsRows() { const r = [V16.slice()]; for (let d = 1; d < 16; d *= 2) { const p = r[r.length - 1]; r.push(p.map((v, i) => i >= d ? v + p[i - d] : v)); } return r; }
function weRows() {
  const t = V16.map((v, i) => V16.slice(i - i % 4, i + 1).reduce((a, b) => a + b, 0));
  const tot = [0, 1, 2, 3].map(b => t[b * 4 + 3]), st = tot.map((v, i) => tot.slice(0, i + 1).reduce((a, b) => a + b, 0));
  return {t, tot, st, fin: t.map((v, i) => v + (i >= 4 ? st[(i >> 2) - 1] : 0))};
}
function drawScan() {
  const {s, W} = svgOf('hG'), narrow = W < 520, pad = narrow ? 2 : 44, cw = (W - pad - 4) / 16, bw = Math.max(6, cw - (narrow ? 1.5 : 3)), rh = 26;
  const rowLab = (y, txt) => narrow ? `<text x="2" y="${y - 4}" style="font:12px 'IBM Plex Mono',monospace;fill:var(--mut)">${txt}</text>` : `<text x="2" y="${y + 17}" style="font:13px 'IBM Plex Mono',monospace;fill:var(--mut)">${txt}</text>`;
  const X = i => pad + i * cw + cw / 2;
  let g = '';
  if (H.mode === 0) {
    const rows = hsRows();
    rows.forEach((r, k) => {
      const y = (narrow ? 16 : 8) + k * (rh + 18);
      g += rowLab(y, k === 0 ? 'in' : 'd=' + (1 << (k - 1)));
      if (k > 0 && k <= H.step) { const d = 1 << (k - 1); for (let i = d; i < 16; i++) g += `<line x1="${X(i - d)}" y1="${y - 18}" x2="${X(i)}" y2="${y}" stroke="${k === H.step ? 'var(--cu)' : 'var(--ln)'}" stroke-width="${k === H.step ? 1.5 : 1}"/>`; }
      r.forEach((v, i) => { const on = k <= H.step; g += box(X(i) - bw / 2, y, bw, rh, !on ? 'var(--off)' : k === 4 ? 'var(--te)' : k === H.step ? 'color-mix(in srgb,var(--cu) 28%,var(--s2))' : 'var(--s1)', on ? v : undefined, k === 4 ? 'var(--on)' : ''); });
    });
    const adds = [0, 1, 2, 3, 4].slice(1, H.step + 1).reduce((a, k) => a + 16 - (1 << (k - 1)), 0);
    $('hC').innerHTML = modL(L(`Step ${H.step} of 4. Every step is a pass that reads all 16 elements and writes all 16; additions so far: ${adds}. For n elements the scan takes log₂ n steps and n log₂ n − n + 1 additions.`,
      `Шаг ${H.step} из 4. Каждый шаг — проход, который читает все 16 элементов и пишет все 16; сложений пока: ${adds}. Для n элементов нужно log₂ n шагов и n log₂ n − n + 1 сложений.`));
  } else {
    const w = weRows(), labels = ['in', L('tiles', 'тайлы'), L('totals', 'итоги'), L('result', 'итог')];
    const rows = [V16, w.t, null, w.fin];
    rows.forEach((r, k) => {
      const y = (narrow ? 16 : 8) + k * (rh + 18), on = k <= H.step;
      g += rowLab(y, labels[k]);
      if (r) r.forEach((v, i) => { g += box(X(i) - bw / 2, y, bw, rh, !on ? 'var(--off)' : k === 3 ? 'var(--te)' : k === H.step ? 'color-mix(in srgb,var(--cu) 28%,var(--s2))' : 'var(--s1)', on ? v : undefined, k === 3 ? 'var(--on)' : ''); });
      else w.tot.forEach((v, b) => { const xx = X(b * 4 + 1.5); g += box(xx - bw * .9, y, bw * 1.8, rh, !on ? 'var(--off)' : k === H.step ? 'color-mix(in srgb,var(--au) 32%,var(--s2))' : 'var(--s1)', on ? `${v}→${w.st[b]}` : undefined); });
    });
    for (let b = 1; b < 4; b++) g += `<line x1="${pad + b * 4 * cw}" y1="4" x2="${pad + b * 4 * cw}" y2="${8 + 4 * (rh + 18) - 18}" stroke="var(--ln)" stroke-dasharray="3 3"/>`;
    const txt = [L('The input, cut into tiles of 4 (a block\'s tile in the program is 1024).', 'Вход, разрезанный на тайлы по 4 (в программе тайл блока — 1024 элемента).'),
      L('Phase 1: each tile is scanned on its own, 3 additions per tile. Its last element is the tile\'s total.', 'Фаза 1: каждый тайл сканируется отдельно, по 3 сложения на тайл. Его последний элемент — итог тайла.'),
      L('Phase 2: the 4 tile totals are scanned, 3 additions.', 'Фаза 2: сканируются 4 итога тайлов, 3 сложения.'),
      L('Phase 3: each tile adds the scanned total of the tiles before it, 12 additions. 27 additions in all, about 2n, and two passes over the data.', 'Фаза 3: каждый тайл прибавляет просканированный итог предыдущих тайлов, 12 сложений. Всего 27 сложений, около 2n, и два прохода по данным.')];
    $('hC').innerHTML = modL(txt[H.step]);
  }
  const nr = H.mode === 0 ? 5 : 4, hh = (narrow ? 16 : 8) + nr * (rh + 18);
  if ($('hS')) $('hS').disabled = H.step >= (H.mode === 0 ? 4 : 3);
  s.setAttribute('viewBox', `0 0 ${W} ${hh}`); s.parentElement.style.minHeight = hh + 'px';
  s.innerHTML = g; $('hA').innerHTML = '';
}
/* histogram: the bytes of one warp and how many of its 32 updates go to each counter */
function warpBytes() {
  const r = rng(H.seed * 97 + H.dist);
  return Array.from({length: 32}, () => H.dist === 0 ? Math.floor(r() * 256) : H.dist === 1 ? (() => { let k = 0; while (r() < .5 && k < 255) k++; return k; })() : 42);
}
function drawHist() {
  const b = warpBytes(), cnt = new Map();
  b.forEach(v => cnt.set(v, (cnt.get(v) || 0) + 1));
  const bins = [...cnt.keys()].sort((x, y) => x - y), mx = Math.max(...cnt.values());
  const {s, W} = svgOf('hG'), Hh = 190, pad = 28, bw = Math.min(40, (W - pad - 8) / bins.length - 3);
  let g = `<line x1="${pad}" y1="${Hh - 22}" x2="${W - 4}" y2="${Hh - 22}" stroke="var(--ln)"/>`;
  bins.forEach((v, i) => {
    const h = cnt.get(v) / Math.max(mx, 4) * (Hh - 40), x = pad + i * (bw + 3);
    g += `<rect x="${x}" y="${Hh - 22 - h}" width="${bw}" height="${Math.max(1, h)}" fill="${cnt.get(v) === mx && mx > 1 ? 'var(--cu)' : 'var(--te)'}"><title>${L('bin', 'корзина')} ${v}: ${cnt.get(v)}</title></rect>`;
    if (bw >= 18) g += `<text x="${x + bw / 2}" y="${Hh - 6}" text-anchor="middle" style="font:12px 'IBM Plex Mono',monospace;fill:var(--mut)">${v}</text><text class="lb" x="${x + bw / 2}" y="${Hh - 26 - h}" text-anchor="middle" style="font:600 12px 'IBM Plex Mono',monospace;fill:var(--ink)">${cnt.get(v)}</text>`;
  });
  g += `<text x="2" y="14" style="font:13px 'IBM Plex Mono',monospace;fill:var(--mut)">${L('updates per counter, from one warp', 'обновлений на счётчик от одного варпа')}</text>`;
  s.setAttribute('viewBox', `0 0 ${W} ${Hh}`); s.parentElement.style.minHeight = Hh + 'px'; s.innerHTML = g;
  $('hA').innerHTML = `<div class="pt-arr" aria-label="${L('the 32 bytes of the warp', '32 байта варпа')}"><b>${L('lanes 0–31', 'дорожки 0–31')}</b>${b.map(v => `<span class="${cnt.get(v) === mx && mx > 1 ? 'on' : ''}">${v}</span>`).join('')}</div>`;
  $('hC').innerHTML = modL(L(`This warp updates ${bins.length} different ${pl(bins.length, 'counter', 'counters')}, and the busiest one gets ${mx} of its 32 updates. Updates to one address are applied one at a time, inside a warp and across all the warps that run at once.`,
    `Этот варп обновляет ${bins.length} ${pl(bins.length, 'счётчик', 'разных счётчика', 'разных счётчиков')}, и самый занятый получает ${mx} из 32 обновлений. Обновления одного адреса выполняются по одному, и внутри варпа, и между всеми варпами, которые работают одновременно.`));
}
/* stencil: a tile with its halo on a small grid; a tap picks the point */
const SC = 12, SR = 8, TX0 = 2, TY0 = 2, TW = 8, TH = 4;
function drawStencil() {
  const {s, W} = svgOf('hG'), c = Math.min(34, (W - 4) / SC), Hh = SR * c + 6;
  const inT = (x, y) => x >= TX0 && x < TX0 + TW && y >= TY0 && y < TY0 + TH;
  const halo = (x, y) => !inT(x, y) && ((x >= TX0 && x < TX0 + TW && (y === TY0 - 1 || y === TY0 + TH)) || (y >= TY0 && y < TY0 + TH && (x === TX0 - 1 || x === TX0 + TW)));
  const [px, py] = H.pt, nb = (x, y) => Math.abs(x - px) + Math.abs(y - py) === 1;
  let g = '';
  for (let y = 0; y < SR; y++) for (let x = 0; x < SC; x++) {
    const fill = x === px && y === py ? 'var(--cu)' : nb(x, y) ? 'color-mix(in srgb,var(--cu) 35%,var(--s2))' : inT(x, y) ? 'color-mix(in srgb,var(--te) 22%,var(--s2))' : halo(x, y) ? 'color-mix(in srgb,var(--au) 34%,var(--s2))' : 'var(--s1)';
    g += `<rect data-x="${x}" data-y="${y}" x="${2 + x * c}" y="${2 + y * c}" width="${c - 2}" height="${c - 2}" rx="2" fill="${fill}" stroke="var(--ln)" style="cursor:pointer"/>`;
  }
  g += `<rect x="${1 + TX0 * c}" y="${1 + TY0 * c}" width="${TW * c}" height="${TH * c}" fill="none" stroke="var(--te)" stroke-width="2"/>`;
  s.setAttribute('viewBox', `0 0 ${W} ${Hh}`); s.parentElement.style.minHeight = Hh + 'px'; s.innerHTML = g;
  $('hA').innerHTML = `<div class="pt-key"><span><i style="background:color-mix(in srgb,var(--te) 22%,var(--s2));outline:2px solid var(--te)"></i>${L('a block\'s tile', 'тайл блока')}</span><span><i style="background:color-mix(in srgb,var(--au) 34%,var(--s2))"></i>${L('halo', 'гало')}</span><span><i style="background:var(--cu)"></i>${L('the point and its four neighbours', 'точка и четыре её соседа')}</span></div>`;
  const a = 32 * 8, hl = 2 * 32 + 2 * 8;
  $('hC').innerHTML = modL(L(`Tap or click a point to move it. A block loads its tile and the halo around it into shared memory once; in the program a tile is 32 × 8 = ${a} points and its halo ${hl} values, so the block reads ${nf((a + hl) / a, 2)} values from global memory per point instead of 5. The naive kernel reads all 5 and relies on the caches for the rest.`,
    `Нажмите на точку, чтобы передвинуть её. Блок один раз загружает свой тайл и гало вокруг него в разделяемую память; в программе тайл — 32 × 8 = ${a} точек, а гало — ${hl} значений, поэтому блок читает из глобальной памяти ${nf((a + hl) / a, 2)} значения на точку вместо 5. Простое ядро читает все 5 и полагается на кэши.`));
}
/* SpMV: a small CSR matrix and the slice of its arrays that one row owns */
const SPR = [[0, 3], [1], [0, 2, 5], [3], [1, 2, 4, 5], [5]];
const SPV = [[4, 1], [2], [1, 5, 2], [7], [3, 1, 6, 2], [9]];
function drawSpmv() {
  const {s, W} = svgOf('hG'), c = Math.min(34, (W - 120) / 6), Hh = 6 * c + 6;
  const rp = [0]; SPR.forEach(r => rp.push(rp[rp.length - 1] + r.length));
  let g = '';
  for (let r = 0; r < 6; r++) {
    g += `<text x="${8 + 6 * c + 10}" y="${2 + r * c + c / 2 + 4}" style="font:13px 'IBM Plex Mono',monospace;fill:${r === H.row ? 'var(--cu)' : 'var(--mut)'}">${L('row', 'строка')} ${r}: ${SPR[r].length}</text>`;
    for (let k = 0; k < 6; k++) {
      const j = SPR[r].indexOf(k), on = j >= 0;
      g += box(2 + k * c, 2 + r * c, c - 2, c - 2, on ? (r === H.row ? 'var(--cu)' : 'color-mix(in srgb,var(--te) 30%,var(--s2))') : 'var(--s1)', on ? SPV[r][j] : '·', on && r === H.row ? 'var(--on)' : on ? 'var(--ink)' : 'var(--mut)');
    }
  }
  s.setAttribute('viewBox', `0 0 ${W} ${Hh}`); s.parentElement.style.minHeight = Hh + 'px'; s.innerHTML = g;
  const ci = SPR.flat(), va = SPV.flat(), a = rp[H.row], b = rp[H.row + 1];
  const arr = (name, xs, on) => `<div><b>${name}</b>${xs.map((v, i) => `<span class="${on(i) ? 'on' : ''}">${v}</span>`).join('')}</div>`;
  $('hA').innerHTML = `<div class="pt-arr">${arr('row_ptr', rp, i => i === H.row || i === H.row + 1)}${arr('col', ci, i => i >= a && i < b)}${arr('val', va, i => i >= a && i < b)}</div>`;
  $('hC').innerHTML = modL(L(`Row ${H.row} owns ${b - a === 1 ? `entry ${a}` : `entries ${a} to ${b - 1}`} of <code>col</code> and <code>val</code>, from <code>row_ptr[${H.row}]</code> = ${a} up to <code>row_ptr[${H.row + 1}]</code> = ${b}. y[${H.row}] is the sum of val × x[col] over that slice.`,
    `Строке ${H.row} ${b - a === 1 ? `принадлежит элемент ${a}` : `принадлежат элементы ${a}…${b - 1}`} массивов <code>col</code> и <code>val</code>, от <code>row_ptr[${H.row}]</code> = ${a} до <code>row_ptr[${H.row + 1}]</code> = ${b}. y[${H.row}] — сумма val × x[col] по этому отрезку.`));
}
function controls() {
  const X = $('hX');
  if (H.tab === 0) {
    X.innerHTML = '<div id="hM"></div><button class="btn" id="hS"></button><button class="btn" id="hR"></button>';
    seg($('hM'), ['Hillis–Steele', L('Work-efficient', 'Эффективная по работе')], H.mode, i => { H.mode = i; H.step = 0; draw(); });
    $('hS').textContent = L('Step', 'Шаг'); $('hR').textContent = L('Reset', 'Сначала');
    $('hS').onclick = () => { H.step = Math.min(H.mode === 0 ? 4 : 3, H.step + 1); draw(); };
    $('hR').onclick = () => { H.step = 0; draw(); };
  } else if (H.tab === 1) {
    X.innerHTML = '<div id="hD"></div><button class="btn" id="hW"></button>';
    seg($('hD'), [L('uniform', 'равномерные'), L('skewed', 'перекошенные'), L('single value', 'одно значение')], H.dist, i => { H.dist = i; draw(); });
    $('hW').textContent = L('Another warp', 'Другой варп'); $('hW').onclick = () => { H.seed++; draw(); };
  } else if (H.tab === 2) {
    X.innerHTML = '';
  } else {
    X.innerHTML = '<div id="hRw"></div>';
    seg($('hRw'), SPR.map((r, i) => L('row ', 'строка ') + i), H.row, i => { H.row = i; draw(); });
  }
}
function draw() { [drawScan, drawHist, drawStencil, drawSpmv][H.tab](); G.say($('hC').innerText); }
seg($('hT'), TABS, 0, i => { H.tab = i; controls(); safe(draw); });
$('hG').addEventListener('click', e => { const r = e.target.closest('rect[data-x]'); if (!r || H.tab !== 2) return; H.pt = [+r.dataset.x, +r.dataset.y]; drawStencil(); });
safe(controls); safe(draw);
new ResizeObserver(() => safe(() => [drawScan, drawHist, drawStencil, drawSpmv][H.tab]())).observe($('hF'));

/* ---------- a line chart over log2 n for the recorded scan ---------- */
function lines(svgId, series, opt) {
  const s = $(svgId), W = Math.max(260, s.clientWidth || 600), Hh = s.parentElement.clientHeight || 300;
  const pl_ = 46, pr = 10, pt = 12, pb = 40;
  const xs = series.flatMap(q => q.pts.map(p => p.x)), ys = series.flatMap(q => q.pts.map(p => p.y));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y1 = opt.ymax || Math.max(...ys) * 1.08;
  const X = x => pl_ + (x - x0) / (x1 - x0) * (W - pl_ - pr), Y = y => pt + (1 - y / y1) * (Hh - pt - pb);
  let g = '';
  const step = opt.ystep || Math.pow(10, Math.floor(Math.log10(y1))) * (y1 / Math.pow(10, Math.floor(Math.log10(y1))) > 5 ? 1 : .5);
  for (let v = 0; v <= y1; v += step) g += `<line x1="${pl_}" y1="${Y(v)}" x2="${W - pr}" y2="${Y(v)}" stroke="var(--ln)" stroke-width=".6"/><text x="${pl_ - 6}" y="${Y(v) + 4}" text-anchor="end" style="font:12px 'IBM Plex Mono',monospace;fill:var(--mut)">${nf(v)}</text>`;
  [...new Set(xs)].sort((a, b) => a - b).forEach((x, i, all) => { if (all.length > 7 && i % 2 && i !== all.length - 1) return; g += `<text x="${X(x)}" y="${Hh - 20}" text-anchor="${i === all.length - 1 ? 'end' : i === 0 ? 'start' : 'middle'}" style="font:12px 'IBM Plex Mono',monospace;fill:var(--mut)">${opt.xfmt(x)}</text>`; });
  g += `<text x="${pl_}" y="${Hh - 2}" style="font:12px 'IBM Plex Mono',monospace;fill:var(--mut)">${opt.xlab}</text>`;
  series.forEach(q => {
    g += `<polyline fill="none" stroke="${q.col}" stroke-width="2.2" ${q.dash ? 'stroke-dasharray="6 4"' : ''} points="${q.pts.map(p => X(p.x) + ',' + Y(p.y)).join(' ')}"/>`;
    q.pts.forEach(p => { g += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="3.2" fill="${q.col}"><title>${esc(q.name)}: ${opt.tip(p)}</title></circle>`; });
  });
  s.setAttribute('viewBox', `0 0 ${W} ${Hh}`); s.innerHTML = g;
}

/* ---------- recorded: scan ---------- */
const SCAN = rec('14-patterns_scan', 'scan');
const VAR3 = [['hillis_steele', 'Hillis–Steele', 'var(--cu)'], ['block_scan', L('block scan', 'блочная'), 'var(--au)'], ['cub', 'CUB', 'var(--te)']];
let scanT = 0;
function drawScanRec() {
  if (!SCAN) return;
  const ty = ['int32', 'float'][scanT];
  lines('sG', VAR3.map(([k, n, c]) => ({name: n, col: c, pts: SCAN.filter(r => r.type === ty && r.variant === k).map(r => ({x: pow2(r.n), y: r.gbps}))})),
    {xfmt: x => '2' + String(x).split('').map(d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]).join(''), xlab: L('elements, n', 'элементов, n'), tip: p => `2^${p.x}: ${nf(p.y, 1)} ${L('GB/s', 'ГБ/с')}`});
}
safe(() => {
  if (!SCAN) return;
  const at = (ty, v, n) => SCAN.find(r => r.type === ty && r.variant === v && r.n === n), N = Math.max(...SCAN.map(r => r.n));
  const hs = at('int32', 'hillis_steele', N), bs = at('int32', 'block_scan', N), cb = at('int32', 'cub', N);
  $('psA').innerHTML = `${nf(hs.gbps, 1)} ${L('GB/s for Hillis–Steele and', 'ГБ/с у Hillis–Steele и')} ${nf(cb.gbps, 1)} ${L('GB/s for CUB at', 'ГБ/с у CUB при')} n = 2<sup>${pow2(N)}</sup>, ${L('so CUB is', 'то есть CUB быстрее')} ${times(cb.gbps / hs.gbps)}${L(' faster', '')}. <span class="tag rec">${esc(G.t('recorded'))}</span>`;
  $('sL').innerHTML = recL('14-patterns_scan', L('scan bandwidth, GB/s (input read once, output written once)', 'пропускная способность сканирования, ГБ/с (вход читается один раз, выход пишется один раз)'));
  seg($('sM'), ['int32', 'float'], 0, i => { scanT = i; safe(drawScanRec); });
  $('sK').innerHTML = VAR3.map(([, n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join('');
  const fl = SCAN.filter(r => r.type === 'float'), err = Math.max(...fl.map(r => r.max_err)), sm = SCAN.filter(r => r.n === Math.min(...SCAN.map(q => q.n)));
  $('sT').innerHTML = L(`At n = 2<sup>${pow2(N)}</sup> CUB reads and writes at ${nf(cb.gbps, 0)} GB/s, ${times(cb.gbps / bs.gbps)} the block scan's ${nf(bs.gbps, 0)} GB/s, which crosses memory twice. At 2<sup>${pow2(sm[0].n)}</sup> elements all three stay under ${nf(Math.ceil(Math.max(...sm.map(r => r.gbps)) / 10) * 10)} GB/s, since a few launches cost more than the data. The float scans run within a few per cent of the integer ones; their largest relative error against a scan in double is ${err.toExponential(1)}.`,
    `При n = 2<sup>${pow2(N)}</sup> CUB читает и пишет со скоростью ${nf(cb.gbps, 0)} ГБ/с, ${times(cb.gbps / bs.gbps)} быстрее блочной версии (${nf(bs.gbps, 0)} ГБ/с), которая проходит по памяти дважды. При 2<sup>${pow2(sm[0].n)}</sup> элементов все три остаются ниже ${nf(Math.ceil(Math.max(...sm.map(r => r.gbps)) / 10) * 10)} ГБ/с: несколько запусков стоят дороже самих данных. Сканирование float идёт в пределах нескольких процентов от целочисленного; наибольшая относительная ошибка против сканирования в double — ${err.toExponential(1).replace('.', ',')}.`);
  drawScanRec();
  new ResizeObserver(() => safe(drawScanRec)).observe($('sF'));
  document.addEventListener('predicted', () => safe(drawScanRec));
});

/* ---------- recorded: histogram ---------- */
const HIST = rec('14-patterns_histogram', 'histogram');
const HV = [['global_atomics', L('global atomics', 'глобальные атомарные')], ['shared_private', L('privatised', 'приватизация')], ['cub', 'CUB']];
const HD = [['uniform', L('uniform', 'равномерные')], ['skewed', L('skewed', 'перекошенные')], ['single', L('single value', 'одно значение')]];
let histD = 0;
function drawHistRec() {
  if (!HIST) return;
  const d = HD[histD][0], rows = HIST.filter(r => r.data === d), mx = Math.max(...HIST.map(r => r.gbps));
  G.bars($('gB'), HV.flatMap(([v, n]) => rows.filter(r => r.variant === v).map(r => ({label: `${n}, 2<sup>${pow2(r.n)}</sup>`, value: r.gbps, cls: v === 'global_atomics' ? '' : 'lo', text: nf(r.gbps, r.gbps < 10 ? 1 : 0) + ' ' + L('GB/s', 'ГБ/с')}))), mx);
  const N = Math.max(...rows.map(r => r.n)), g = rows.find(r => r.variant === 'global_atomics' && r.n === N), p = rows.find(r => r.variant === 'shared_private' && r.n === N), c = rows.find(r => r.variant === 'cub' && r.n === N);
  $('gT').innerHTML = L(`${HD[histD][1][0].toUpperCase() + HD[histD][1].slice(1)} data, n = 2<sup>${pow2(N)}</sup> bytes: the privatised kernel is ${times(p.gbps / g.gbps)} faster than global atomics, and CUB runs at ${nf(c.gbps / p.gbps, 2)} times the privatised kernel's rate. One scale for all three kinds of data.`,
    `Данные «${HD[histD][1]}», n = 2<sup>${pow2(N)}</sup> байт: приватизация ${times(p.gbps / g.gbps)} быстрее глобальных атомарных операций, а CUB работает со скоростью, в ${nf(c.gbps / p.gbps, 2)} раза большей, чем у приватизации. Шкала одна для всех трёх видов данных.`);
}
safe(() => {
  if (!HIST) return;
  $('gL').innerHTML = recL('14-patterns_histogram', L('histogram of n bytes, GB/s of input', 'гистограмма n байт, ГБ/с входных данных'));
  seg($('gM'), HD.map(d => d[1]), 0, i => { histD = i; safe(drawHistRec); });
  drawHistRec();
  const N = Math.max(...HIST.map(r => r.n)), at = (d, v) => HIST.find(r => r.data === d && r.variant === v && r.n === N);
  $('gTab').innerHTML = HV.map(([v, n]) => `<tr><td data-l="${L('Variant', 'Вариант')}">${n}</td>${HD.map(([d, dn]) => `<td class="n" data-l="${dn}">${nf(at(d, v).gbps, at(d, v).gbps < 10 ? 1 : 0)}</td>`).join('')}</tr>`).join('');
  const keep = v => at('skewed', v).gbps / at('uniform', v).gbps;
  $('gU').innerHTML = L(`GB/s at n = 2<sup>${pow2(N)}</sup>. From uniform to skewed data global atomics keep ${pct(keep('global_atomics'))} of their rate, the privatised kernel ${pct(keep('shared_private'))} and CUB ${pct(keep('cub'))}.`,
    `ГБ/с при n = 2<sup>${pow2(N)}</sup>. При переходе от равномерных данных к перекошенным глобальные атомарные операции сохраняют ${pct(keep('global_atomics'))} скорости, приватизация — ${pct(keep('shared_private'))}, CUB — ${pct(keep('cub'))}.`);
  const u = v => at('uniform', v).gbps, s1 = v => at('single', v).gbps;
  $('hP').innerHTML = L(`Three results differ from what was written down before the run (<a href="${PREREG}">the pre-registration</a>). On uniform data global atomics reach ${nf(u('global_atomics'), 1)} GB/s, slower than the 10 to 80 GB/s expected, and privatisation is ${times(u('shared_private') / u('global_atomics'))} faster. That rate belongs to this kernel's layout, 256 counters in global memory and one atomic per byte with no combining inside the warp; it is not a rate of global atomics in general, and the record holds no counters of atomic traffic that would say more. On skewed data the variant expected to lose the most, global atomics, loses the least. With a single value CUB runs faster than on uniform data, ${nf(s1('cub'), 0)} against ${nf(u('cub'), 0)} GB/s, and ${times(s1('cub') / s1('shared_private'))} faster than privatisation. CUB's histogram code (<code>agent_histogram.cuh</code>) can merge a thread's runs of equal samples into one counter update, and an input of one repeated value is the case that merging fits best. The single-value row is the one that <a href="races.html#fight">chapter 13</a> quotes for a hot counter. Each number comes from one process, and identical code varied by 3 to 37% between processes in this run (<a href="https://github.com/apaznikov/gpu-from-the-inside/blob/main/runs/2026-12-20/README.md">see the run's README</a>), so the differences that matter here are the large ones.`,
    `Три результата расходятся с тем, что было записано до прогона (<a href="${PREREG}">предварительная регистрация</a>). На равномерных данных глобальные атомарные операции дают ${nf(u('global_atomics'), 1)} ГБ/с, меньше ожидавшихся 10–80 ГБ/с, и приватизация ${times(u('shared_private') / u('global_atomics'))} быстрее. Эта скорость характеризует то, как устроено это ядро: 256 счётчиков в глобальной памяти и одна атомарная операция на байт без объединения внутри варпа. Это не скорость глобальных атомарных операций вообще. Счётчиков атомарного трафика, которые сказали бы больше, в записи нет. На перекошенных данных меньше всех теряют глобальные атомарные операции, от которых ждали наибольшей потери. С одним значением CUB работает быстрее, чем на равномерных данных, ${nf(s1('cub'), 0)} против ${nf(u('cub'), 0)} ГБ/с, и ${times(s1('cub') / s1('shared_private'))} быстрее приватизации. Код гистограммы CUB (<code>agent_histogram.cuh</code>) умеет сливать идущие подряд одинаковые отсчёты потока в одно обновление счётчика, и вход из одного повторяющегося значения подходит для этого лучше всего. Строку с одним значением приводит <a href="races.html#fight">глава 13</a> для горячего счётчика. Каждое число получено в одном процессе, а один и тот же код в этом прогоне расходился между процессами на 3–37% (<a href="https://github.com/apaznikov/gpu-from-the-inside/blob/main/runs/2026-12-20/README.md">см. README прогона</a>), поэтому значение имеют только большие различия.`);
});

/* ---------- recorded: stencil ---------- */
safe(() => {
  const sw = rec('14-patterns_stencil', 'sweep'), rf = rec('14-patterns_stencil', 'roofline'); if (!sw || !rf) return;
  const q = k => (rf.find(r => r.quantity === k) || {}).value, nv = sw.find(r => r.variant === 'naive_global'), tl = sw.find(r => r.variant === 'shared_tile_halo');
  const N = parseInt((G.recMeta('14-patterns_stencil').grid || '4096').split(' ')[0], 10), pts = N * N, copy = q('copy_gbps');
  const ideal = q('bytes_per_point_min') * pts / copy / 1e6, worst = q('bytes_per_point_no_reuse') * pts / copy / 1e6;
  $('tL').innerHTML = recL('14-patterns_stencil', L('one sweep of a 4096 × 4096 grid', 'один проход по сетке 4096 × 4096'));
  $('tKV').innerHTML = [[nf(nv.ms, 3) + ' ' + L('ms', 'мс'), L('naive, ', 'простое, ') + nf(nv.gbps, 0) + ' ' + L('GB/s', 'ГБ/с')], [nf(tl.ms, 3) + ' ' + L('ms', 'мс'), L('tiled, ', 'с тайлом, ') + nf(tl.gbps, 0) + ' ' + L('GB/s', 'ГБ/с')],
    [nf(copy, 0), L('GB/s, copy measured by the program', 'ГБ/с, копирование, замер программы')], [nf(q('intensity_flop_per_byte'), 1), L('FLOP per byte at 8 bytes per point', 'ФЛОП на байт при 8 байтах на точку')]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  $('tT').innerHTML = L(`Both kernels move their 8 bytes per point at the copy rate: at ${nf(copy, 0)} GB/s a sweep that moves 8 bytes per point takes ${nf(ideal, 3)} ms ${modL('').trim()}, the time both reach. So the neighbour reads of the naive kernel did not go to DRAM; L1 and L2 served them. Had they gone to DRAM, 24 bytes per point would take at least ${nf(worst, 2)} ms. The explicit tile has nothing left to save. Both reach about ${nf(nv.gflops, 0)} GFLOP/s, ${nf(nv.gflops / PEAK * 100, 0)}% of the FP32 peak of about 13.4 TFLOP/s (Turing whitepaper), and their results match the CPU's bit for bit.`,
    `Оба ядра перемещают свои 8 байт на точку со скоростью копирования: при ${nf(copy, 0)} ГБ/с проход с 8 байтами на точку занимает ${nf(ideal, 3)} мс ${modL('').trim()}, и оба ядра этого достигают. Значит, чтения соседей в простом ядре не доходили до DRAM: их обслужили L1 и L2. Если бы они шли в DRAM, 24 байта на точку заняли бы не меньше ${nf(worst, 2)} мс. Явному тайлу нечего экономить. Оба дают около ${nf(nv.gflops, 0)} ГФЛОП/с, ${nf(nv.gflops / PEAK * 100, 0)}% пика FP32, около 13,4 ТФЛОП/с (описание архитектуры Turing), и их результаты совпадают с результатом процессора до бита.`);
});

/* ---------- recorded: SpMV ---------- */
const SPM = rec('14-patterns_spmv', 'spmv'), MAT = rec('14-patterns_spmv', 'matrices');
const SV = [['scalar_thread_per_row', L('scalar, thread per row', 'скалярное, поток на строку')], ['vector_warp_per_row', L('vector, warp per row', 'векторное, варп на строку')], ['cusparse', 'cuSPARSE']];
safe(() => {
  if (!SPM || !MAT) return;
  const pw = MAT.find(r => r.matrix === 'powerlaw');
  $('pwS').innerHTML = L(`on average ${nf(pw.mean_row, 2)} nonzeros per row, ${nf(pw.rows_over_32)} rows longer than 32, and the longest row ${nf(pw.max_row)} nonzeros long.`,
    `в среднем ${nf(pw.mean_row, 2)} ненулевых элемента на строку, ${nf(pw.rows_over_32)} строк длиннее 32, а самая длинная строка — ${nf(pw.max_row)} ненулевых элементов.`);
  const at = (m, v) => SPM.find(r => r.matrix === m && r.variant === v);
  const ps = at('powerlaw', 'scalar_thread_per_row'), pv = at('powerlaw', 'vector_warp_per_row'), pc = at('powerlaw', 'cusparse');
  $('psB').innerHTML = L(`${nf(ps.ms, 2)} ms for the scalar kernel against ${nf(pv.ms, 2)} ms for the vector kernel, ${times(ps.ms / pv.ms)} slower, and cuSPARSE took ${nf(pc.ms, 2)} ms.`, `${nf(ps.ms, 2)} мс у скалярного ядра против ${nf(pv.ms, 2)} мс у векторного, ${times(ps.ms / pv.ms)} медленнее, а cuSPARSE занял ${nf(pc.ms, 2)} мс.`) + ` <span class="tag rec">${esc(G.t('recorded'))}</span>`;
  $('vL').innerHTML = recL('14-patterns_spmv', L('SpMV on 2<sup>20</sup> rows, GB/s of the bytes it cannot avoid', 'SpMV на 2<sup>20</sup> строк, ГБ/с неизбежных байтов'));
  G.bars($('vB'), ['uniform', 'powerlaw'].flatMap(m => SV.map(([v, n]) => { const r = at(m, v); return {label: `${m === 'uniform' ? L('uniform', 'равномерная') : L('power law', 'степенная')}: ${n}`, value: r.gbps, cls: v === 'cusparse' ? 'lo' : v.startsWith('scalar') ? '' : 'md', text: nf(r.gbps, 0) + ' ' + L('GB/s', 'ГБ/с')}; })));
  const us = at('uniform', 'scalar_thread_per_row'), uv = at('uniform', 'vector_warp_per_row'), uc = at('uniform', 'cusparse');
  $('vT').innerHTML = L(`cuSPARSE leads on both matrices, ${times(uc.gbps / Math.max(us.gbps, uv.gbps))} the faster hand-written kernel on the uniform one and ${times(pc.gbps / pv.gbps)} on the power-law one, at about the same rate on both.`,
    `cuSPARSE впереди на обеих матрицах: ${times(uc.gbps / Math.max(us.gbps, uv.gbps))} быстрее лучшего ручного ядра на равномерной и ${times(pc.gbps / pv.gbps)} на степенной, почти с одинаковой скоростью на обеих.`);
  $('vP').innerHTML = L(`On the uniform matrix rows have 4 to 12 nonzeros, so in the vector kernel 20 or more of a warp's 32 lanes have nothing to do. The prediction gave it 0.5 to 1.2 times the scalar kernel's rate, which the record meets at ${nf(uv.gbps / us.gbps, 2)} (${nf(uv.gbps, 0)} against ${nf(us.gbps, 0)} GB/s), and ranked the scalar kernel ahead, which the record does not. The record does not show why, and a difference of that size lies within the 3 to 37% by which identical code varied between processes in this run (<a href="https://github.com/apaznikov/gpu-from-the-inside/blob/main/runs/2026-12-20/README.md">see the run's README</a>).`,
    `В равномерной матрице в строке от 4 до 12 ненулевых элементов, поэтому в векторном ядре 20 и больше из 32 дорожек варпа простаивают. Прогноз давал ему от 0,5 до 1,2 скорости скалярного ядра, и запись в это укладывается, ${nf(uv.gbps / us.gbps, 2)} (${nf(uv.gbps, 0)} против ${nf(us.gbps, 0)} ГБ/с), но скалярное ядро прогноз ставил впереди, а в записи оно позади. Почему, запись не показывает, а такое различие лежит в пределах тех 3–37%, на которые один и тот же код расходился между процессами в этом прогоне (<a href="https://github.com/apaznikov/gpu-from-the-inside/blob/main/runs/2026-12-20/README.md">см. README прогона</a>).`);
});

/* ---------- recorded: library against hand-written ---------- */
safe(() => {
  const S = rec('14-patterns_scan', 'scan'), Hh = rec('14-patterns_histogram', 'histogram'), P = rec('14-patterns_spmv', 'spmv'), T = rec('14-patterns_thrust', 'thrust');
  if (!S || !Hh || !P || !T) return;
  const best = (rows, f) => rows.filter(f).sort((a, b) => b.gbps - a.gbps)[0];
  const Ns = Math.max(...S.map(r => r.n)), Nh = Math.max(...Hh.map(r => r.n));
  const red = T.filter(r => r.operation === 'reduce'), rb = red.filter(r => r.variant.startsWith('ch5')).sort((a, b) => b.rate - a.rate)[0], rt = red.find(r => r.variant === 'thrust_reduce');
  const rows = [
    [L('scan, int32, 2<sup>', 'сканирование, int32, 2<sup>') + pow2(Ns) + '</sup>', best(S, r => r.type === 'int32' && r.n === Ns && r.variant !== 'cub'), S.find(r => r.type === 'int32' && r.n === Ns && r.variant === 'cub'), 'CUB DeviceScan'],
    ...['uniform', 'single'].map(d => [L(`histogram, ${d === 'single' ? 'single value' : d}, 2<sup>`, `гистограмма, ${d === 'single' ? 'одно значение' : 'равномерные'}, 2<sup>`) + pow2(Nh) + '</sup>', best(Hh, r => r.data === d && r.n === Nh && r.variant !== 'cub'), Hh.find(r => r.data === d && r.n === Nh && r.variant === 'cub'), 'CUB DeviceHistogram']),
    ...['uniform', 'powerlaw'].map(m => [m === 'uniform' ? L('SpMV, uniform', 'SpMV, равномерная') : L('SpMV, power law', 'SpMV, степенная'), best(P, r => r.matrix === m && r.variant !== 'cusparse'), P.find(r => r.matrix === m && r.variant === 'cusparse'), 'cuSPARSE SpMV']),
    [L('reduction, 2<sup>', 'редукция, 2<sup>') + pow2(rb.n) + '</sup>', {variant: rb.variant, gbps: rb.rate}, {gbps: rt.rate}, 'thrust::reduce']];
  $('lL').innerHTML = recL('14-patterns_thrust', L('best hand-written kernel against the library, at the largest size of each record', 'лучшее ручное ядро против библиотеки, на наибольшем размере каждой записи'));
  $('lTab').innerHTML = rows.map(([p, h, l, ln]) => `<tr><td data-l="${L('Pattern', 'Шаблон')}">${p}<br><span class="m">${ln} · <code>${esc(h.variant)}</code></span></td><td class="n" data-l="${L('hand, GB/s', 'вручную, ГБ/с')}">${nf(h.gbps, 0)}</td><td class="n" data-l="${L('library, GB/s', 'библиотека, ГБ/с')}">${nf(l.gbps, 0)}</td><td class="n" data-l="÷">${nf(l.gbps / h.gbps, 2)}</td></tr>`).join('');
  $('lT').innerHTML = L('The reduction rows come from the Thrust record, the chapter 5 kernels run again in the same program.', 'Строки редукции взяты из записи Thrust, где ядра главы 5 запущены снова в той же программе.');
  const so = T.find(r => r.operation === 'sort');
  /* the sizes at which CUB's scan leads the best hand-written scan by more than 3%, for both types */
  const ns = [...new Set(S.map(r => r.n))].sort((a, b) => a - b), lead = n => ['int32', 'float'].every(t => { const c = S.find(r => r.type === t && r.n === n && r.variant === 'cub'), h = Math.max(...S.filter(r => r.type === t && r.n === n && r.variant !== 'cub').map(r => r.gbps)); return c.gbps > 1.03 * h; });
  const from = ns.find((n, i) => ns.slice(i).every(lead)), below = ns.filter(n => n < from), dev = below.flatMap(n => ['int32', 'float'].map(t => { const c = S.find(r => r.type === t && r.n === n && r.variant === 'cub'), h = Math.max(...S.filter(r => r.type === t && r.n === n && r.variant !== 'cub').map(r => r.gbps)); return c.gbps / h - 1; }));
  const within = dev.length ? Math.ceil(Math.max(...dev.map(Math.abs)) * 100) : 0, handAhead = dev.length && dev.every(d => d <= 0);
  const sup = n => `2<sup>${pow2(n)}</sup>`;
  const scanPhrase = from === undefined ? {en: 'CUB\'s scan does not lead the hand-written scans at every size.', ru: 'Сканирование CUB не на всех размерах обгоняет ручные.'}
    : {en: `From ${sup(from)} elements up CUB's scan beats the best hand-written scan by more than 3%${below.length ? `, and at ${below.map(sup).join(' and ')} the two are level within ${within}%${handAhead ? ' (the hand-written scan marginally ahead)' : ''}` : ''}.`,
       ru: `Начиная с ${sup(from)} элементов сканирование CUB обгоняет лучшее ручное больше чем на 3%${below.length ? `, а при ${below.map(sup).join(' и ')} они идут вровень, в пределах ${within}%${handAhead ? ' (ручное чуть впереди)' : ''}` : ''}.`};
  const uniSpread = Math.max(...[...new Set(Hh.map(r => r.n))].map(n => { const c = Hh.find(r => r.data === 'uniform' && r.n === n && r.variant === 'cub'), q = Hh.find(r => r.data === 'uniform' && r.n === n && r.variant === 'shared_private'); return Math.abs(c.gbps / q.gbps - 1); }));
  $('lP').innerHTML = L(`<code>thrust::sort</code> sorted ${nf(so.n)} random 32-bit keys in ${nf(so.ms, 2)} ms, ${nf(so.rate, 1)} billion keys a second, with its temporary storage allocated inside the timed call. The prediction was 1 to 3 billion; the record does not show which sort Thrust ran. <code>thrust::reduce</code>, which also returns the sum to the host, reached ${pct(rt.rate / rb.rate)} of the best chapter 5 kernel. ${scanPhrase.en} cuSPARSE beats the best hand-written kernel on both matrices, and CUB's histogram beats it on skewed and single-value data at every size. On uniform bytes CUB's rate stays within ${nf(uniSpread * 100, 0)}% of the privatised kernel's, above or below, which is within the variation between processes.`,
    `<code>thrust::sort</code> отсортировал ${nf(so.n)} случайных 32-битных ключей за ${nf(so.ms, 2)} мс, ${nf(so.rate, 1)} млрд ключей в секунду, причём временная память выделялась внутри измеряемого вызова. Прогноз был 1–3 млрд; какую сортировку выполнил Thrust, запись не показывает. <code>thrust::reduce</code>, который ещё и возвращает сумму на хост, достиг ${pct(rt.rate / rb.rate)} скорости лучшего ядра главы 5. ${scanPhrase.ru} cuSPARSE обгоняет лучшее ручное ядро на обеих матрицах, а гистограмма CUB — на перекошенных данных и на данных с одним значением при любом размере. На равномерных байтах скорость CUB отличается от скорости приватизации не больше чем на ${nf(uniSpread * 100, 0)}% в ту или другую сторону, то есть в пределах разброса между процессами.`);
});

/* ---------- live: a histogram with global and with workgroup atomics ---------- */
const WORDS = 1 << 20, GROUPS = 512;
const B = {g: null, res: store('patterns.res'), busy: false};
const CASES = [['global_atomics', 'uniform'], ['privatised', 'uniform'], ['global_atomics', 'single'], ['privatised', 'single']];
const caseName = c => `${c[0] === 'global_atomics' ? L('global atomics', 'глобальные атомарные') : L('workgroup, privatised', 'в рабочей группе, приватизация')}, ${c[1] === 'uniform' ? L('uniform', 'равномерные') : L('single value', 'одно значение')}`;
function drawLive() {
  const r = B.res;
  if (!r) {
    $('bL').innerHTML = L('No measurement yet: the bars fill in when you run it', 'Замера пока нет: полосы заполнятся после запуска');
    G.bars($('bB'), CASES.map(c => ({label: caseName(c), value: 1, cls: 'md', text: '—'})), 1);
    $('bT').textContent = '';
    return;
  }
  $('bL').innerHTML = r.fb ? `<span class="tag live">${L('live, software adapter', 'вживую, программный адаптер')}</span> ${L('Adapter', 'Адаптер')}: ${esc(r.name)} · ${L('GB/s of input', 'ГБ/с входных данных')}`
    : `<span class="tag live">${esc(G.t('live'))}</span> ${esc(r.name)} · ${L('GB/s of input', 'ГБ/с входных данных')}`;
  const mx = Math.max(...r.pts.map(p => p.gbps));
  G.bars($('bB'), r.pts.map(p => ({label: caseName(p.c), value: p.gbps, cls: p.c[0] === 'global_atomics' ? '' : 'lo', text: nf(p.gbps, p.gbps < 10 ? 2 : 0) + ' ' + L('GB/s', 'ГБ/с')})), mx);
  const g = c => (r.pts.find(p => p.c[0] === c[0] && p.c[1] === c[1]) || {}).gbps;
  const ok = r.pts.every(p => p.ok);
  $('bT').textContent = (r.fb ? L('This ran on a software adapter, which emulates the GPU on the CPU, so the rates say nothing about a GPU. ', 'Замер шёл на программном адаптере, который эмулирует видеокарту на процессоре, поэтому скорости ничего не говорят о видеокарте. ') : '')
    + (ok ? L('Every count matched the CPU. ', 'Все счётчики совпали с подсчётом процессора. ') : L('Some counts did not match the CPU. ', 'Часть счётчиков не совпала с подсчётом процессора. '))
    + L(`With a single value the private histogram is ${nf(g(CASES[3]) / g(CASES[2]), 1)} times as fast as global atomics; on uniform bytes, ${nf(g(CASES[1]) / g(CASES[0]), 1)} times.`,
      `С одним значением приватная гистограмма быстрее глобальных атомарных операций в ${nf(g(CASES[3]) / g(CASES[2]), 1)} раза, на равномерных байтах — в ${nf(g(CASES[1]) / g(CASES[0]), 1)} раза.`);
}
async function initLive() {
  const g = await gpu($('bSt')); if (!g) return;
  const mod = g.dev.createShaderModule({code: $('bK').textContent});
  const mk = e => g.dev.createComputePipeline({layout: 'auto', compute: {module: mod, entryPoint: e}});
  B.g = {...g, p: {global_atomics: mk('global_atomics'), privatised: mk('privatised')}, short: g.info.description || g.info.vendor || g.name};
  $('bRun').disabled = false;
}
async function runLive() {
  if (!B.g || B.busy) return;
  B.busy = true; $('bRun').disabled = true;
  const {dev, p} = B.g, bytes = WORDS * 4;
  const db = dev.createBuffer({size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
  const hb = dev.createBuffer({size: 1024, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST});
  const rb = dev.createBuffer({size: 1024, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST});
  const res = {name: B.g.name || B.g.short, pts: [], fb: !!(B.g.info && B.g.info.isFallbackAdapter)};
  try {
    const r = rng(2026), uni = new Uint32Array(WORDS).map(() => Math.floor(r() * 4294967296) >>> 0), one = new Uint32Array(WORDS).fill(0x2a2a2a2a);
    for (let k = 0; k < CASES.length; k++) {
      const c = CASES[k], data = c[1] === 'uniform' ? uni : one, pipe = p[c[0]];
      $('bSt').innerHTML = L(`<b>Measuring</b> ${k + 1} of ${CASES.length}…`, `<b>Идёт замер</b> ${k + 1} из ${CASES.length}…`);
      dev.queue.writeBuffer(db, 0, data);
      const bg = dev.createBindGroup({layout: pipe.getBindGroupLayout(0), entries: [{binding: 0, resource: {buffer: db}}, {binding: 1, resource: {buffer: hb}}]});
      const enc = e => { e.clearBuffer(hb); G.pass(pipe, bg, GROUPS)(e); };
      const e1 = dev.createCommandEncoder(); enc(e1); e1.copyBufferToBuffer(hb, 0, rb, 0, 1024); dev.queue.submit([e1.finish()]);
      await rb.mapAsync(GPUMapMode.READ); const got = new Uint32Array(rb.getMappedRange().slice(0)); rb.unmap();
      const ref = new Uint32Array(256); for (let i = 0; i < WORDS; i++) { const w = data[i]; ref[w & 255]++; ref[(w >>> 8) & 255]++; ref[(w >>> 16) & 255]++; ref[w >>> 24]++; }
      const ok = got.every((v, i) => v === ref[i]);
      const t = await timeIt(dev, enc);
      res.pts.push({c, gbps: bytes / t / 1e9, ok});
      B.res = {...res, pts: res.pts.slice()}; drawLive();
      $('bPr').style.width = ((k + 1) / CASES.length * 100) + '%';
    }
    store('patterns.res', B.res);
    $('bSt').innerHTML = L(`<b>Done.</b> Ran on: ${esc(B.g.short)}. ${G.persist ? 'The result is saved in this browser.' : 'The result is kept until you leave this page.'}`, `<b>Готово.</b> Запущено на: ${esc(B.g.short)}. ${G.persist ? 'Результат сохранён в этом браузере.' : 'Результат хранится, пока вы не уйдёте с этой страницы.'}`);
  } catch (e) { $('bSt').innerHTML = L('<b>The measurement stopped</b> with an error.', '<b>Замер прервался</b> с ошибкой.') + `<details><summary>${L('The browser\'s message', 'Сообщение браузера')}</summary><code>${esc(e.message || e)}</code></details>`; }
  db.destroy(); hb.destroy(); rb.destroy(); B.busy = false; $('bRun').disabled = !B.g;
}
$('bRun').textContent = L('Run the histogram', 'Запустить гистограмму');
$('bRun').addEventListener('click', runLive);
safe(drawLive);
initLive();
}
