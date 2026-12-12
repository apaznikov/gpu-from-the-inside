/* Chapter 11, Attention, tile by tile: tiling animation with a bytes counter, roofline floors of
   the naive version, online softmax stepper, recorded naive vs tiled run, live softmax bench. */
{
const {$, esc, nf, safe, RM, seg, rec, recMeta, gpu, timeIt, pass, bars, store, lang} = G;
const RU = lang === 'ru';
const S_ = RU ? {
  KiB: 'КиБ', MiB: 'МиБ', GiB: 'ГиБ', ms: 'мс',
  modes: ['наивно: три ядра', 'по тайлам: одно ядро'], step: 'Шаг', play: 'Проиграть', pause: 'Пауза', reset: 'Сброс',
  tk: ['матрица оценок через DRAM', 'Q, K, V, O через DRAM, не меньше', 'тайлы K и V в общую память'],
  ph: ['ядро 1, scores', 'ядро 2, softmax_rows', 'ядро 3, pv'],
  nStep: (p, r) => `${p}: строка тайлов ${r}. ` + ['S пишется в глобальную память.', 'S читается, P пишется обратно.', 'P читается и умножается на V.'][p === S_.ph[0] ? 0 : p === S_.ph[1] ? 1 : 2],
  fStep: (i, j) => `Блок ${i}, тайл ключей ${j}: K${j} и V${j} в общей памяти, оценки S${i},${j} в регистрах, m, ℓ и o обновлены.`,
  start: 'Нажмите «Шаг» или «Проиграть».',
  keyN: [['var(--cu)', 'S в памяти'], ['var(--au)', 'P в памяти'], ['color-mix(in srgb,var(--au) 35%,var(--off))', 'P прочитана']],
  keyF: [['var(--te)', 'в общей памяти или в регистрах'], ['color-mix(in srgb,var(--te) 24%,var(--s1))', 'посчитано и забыто']],
  tN: 'Три ядра: всё L × L пишется в память и читается обратно. При L = 512 это немного, но растёт как L².',
  tF: 'Блоки разных тайлов запросов работают параллельно на разных SM; здесь они показаны по очереди. Тайлы K и V читаются заново каждым блоком, но всё K и V вместе невелико и при повторных чтениях обычно берётся из L2.',
  pk: ['наивно, 8192 к 4096', 'по тайлам, 8192 к 4096'],
  nk: ['матрица оценок', 'операций на байт, наивно', 'операций на байт, по тайлам', 'точка перегиба'],
  nb: ['наивно: память', 'арифметика', 'по тайлам: память'],
  nT: (a, b) => `Наивная версия не может быть быстрее ${a} мс: это время только на то, чтобы прогнать оценки через память. Арифметика сама по себе заняла бы ${b} мс. Модель не учитывает экспоненты softmax и кэши.`,
  nT2: (a, b) => `При таком d наивная версия у самой точки перегиба: память ${a} мс, арифметика ${b} мс. Чем меньше d, тем сильнее она упирается в память.`,
  oM: ['по одному', 'тайлами по 4'], other: 'Другие числа',
  ok: ['текущий максимум m', 'сумма ℓ', 'o/ℓ сейчас', 'точно, в два прохода'],
  oT0: 'Ничего не обработано: m = −∞, ℓ = 0, o = 0.',
  oT: (c) => c < 1 ? `Максимум вырос, поэтому всё накопленное умножено на c = ${nf(c, 4)}: каждая прежняя полоска уменьшилась в одно и то же число раз.` : 'Максимум не изменился, c = 1: новое слагаемое просто добавлено.',
  oEnd: 'Готово: o/ℓ совпадает с точным ответом, хотя каждая оценка прочитана один раз.',
  oBig: ' Здесь одна оценка равна 100: e¹⁰⁰ в FP32 — бесконечность, и softmax без вычитания максимума дал бы NaN. С текущим максимумом каждая экспонента не больше 1.',
  sT: (sm, lim, b0, L0, b1, L1, sms) => `Общая память блока: ${sm} байт из ${lim}, разрешённых одному блоку. Ядро запускает L/64 блоков по 64 потока: ${b0} при L = ${L0} и ${b1} при L = ${L1}, на ${sms} SM. Для такой видеокарты это мало потоков, и это одна из причин, почему учебное ядро далеко от пика.`,
  rL: dev => `Время, мс, логарифмические оси · ${dev}`,
  rk: L => [`ускорение при L = ${L}`, `оценок не попадает в память при L = ${L}`, 'наибольшая разница выходов'],
  rT: (L, x, g, p, d) => `При L = ${L} одно ядро быстрее трёх в ${x} раза. Обе кривые растут примерно в 4 раза на каждое удвоение L. Учебное ядро при этом далеко от пика: 4·L²·d операций за записанное время — это ${g} ГФЛОП/с, ${p}% от примерно 13,4 ТФЛОП/с FP32. Выходы совпадают с точностью до ${d}, это уровень округления FP32.`,
  modelL: 'Модель: число проходов по памяти, не замер', liveL: n => `Ваша видеокарта: ${n}`,
  lb: ['безопасный: 3 чтения', 'онлайн: 2 чтения'], run: 'Запустить замер', measuring: s => `<b>Идёт замер:</b> ${s}…`,
  done: n => `<b>Готово.</b> Замер на: ${n}. Результат сохранён в этом браузере.`, broke: '<b>Замер прервался:</b> ',
  lk: ['онлайн быстрее в', 'пропускная способность онлайн-версии', 'наибольшая разница в первой строке'],
  lT: x => x > 1.15 ? 'Лишнее чтение заметно: строки не помещаются в кэш, и каждое чтение идёт из видеопамяти.' : 'Разница мала: строки, видимо, остаются в кэше, или ядро упирается не в память, а в экспоненты.',
  gbs: 'ГБ/с', passes: n => `${n} прохода`,
} : {
  KiB: 'KiB', MiB: 'MiB', GiB: 'GiB', ms: 'ms',
  modes: ['naive: three kernels', 'tiled: one kernel'], step: 'Step', play: 'Play', pause: 'Pause', reset: 'Reset',
  tk: ['score matrix through DRAM', 'Q, K, V, O through DRAM, at least', 'K and V tiles into shared memory'],
  ph: ['kernel 1, scores', 'kernel 2, softmax_rows', 'kernel 3, pv'],
  nStep: (p, r) => `${p}: row of tiles ${r}. ` + ['S is written to global memory.', 'S is read, P is written back.', 'P is read and multiplied by V.'][p === S_.ph[0] ? 0 : p === S_.ph[1] ? 1 : 2],
  fStep: (i, j) => `Block ${i}, key tile ${j}: K${j} and V${j} in shared memory, scores S${i},${j} in registers, m, ℓ and o updated.`,
  start: 'Press Step or Play.',
  keyN: [['var(--cu)', 'S in memory'], ['var(--au)', 'P in memory'], ['color-mix(in srgb,var(--au) 35%,var(--off))', 'P read']],
  keyF: [['var(--te)', 'in shared memory or registers'], ['color-mix(in srgb,var(--te) 24%,var(--s1))', 'computed and dropped']],
  tN: 'Three kernels: all of L × L goes to memory and comes back. At L = 512 that is not much, but it grows as L².',
  tF: 'Blocks for different query tiles run in parallel on different SMs; here they are drawn one after another. Every block reads the K and V tiles again, but K and V together are small, and the repeated reads are usually served by L2.',
  pk: ['naive, 8192 over 4096', 'tiled, 8192 over 4096'],
  nk: ['score matrix', 'operations per byte, naive', 'operations per byte, tiled', 'ridge point'],
  nb: ['naive: memory', 'arithmetic', 'tiled: memory'],
  nT: (a, b) => `The naive version cannot run faster than ${a} ms: that is the time just to move the scores through memory. The arithmetic alone would take ${b} ms. The model leaves out the softmax's exponents and the caches.`,
  nT2: (a, b) => `With this d the naive version sits near the ridge: memory ${a} ms, arithmetic ${b} ms. The smaller d, the more it is bound by memory.`,
  oM: ['one at a time', 'tiles of 4'], other: 'Other numbers',
  ok: ['running maximum m', 'sum ℓ', 'o/ℓ now', 'exact, two passes'],
  oT0: 'Nothing processed yet: m = −∞, ℓ = 0, o = 0.',
  oT: (c) => c < 1 ? `The maximum went up, so everything summed so far is multiplied by c = ${nf(c, 4)}: every earlier bar shrinks by the same factor.` : 'The maximum did not change, c = 1: the new term is simply added.',
  oEnd: 'Done: o/ℓ equals the exact answer, though every score was read once.',
  oBig: ' One score here is 100: e¹⁰⁰ is infinite in FP32, and softmax without subtracting the maximum would give NaN. With the running maximum every exponent is at most 1.',
  sT: (sm, lim, b0, L0, b1, L1, sms) => `Shared memory per block: ${sm} bytes of the ${lim} a block may use. The kernel launches L/64 blocks of 64 threads: ${b0} at L = ${L0} and ${b1} at L = ${L1}, on ${sms} SMs. That is few threads for this GPU, which is one reason the teaching kernel is far from peak.`,
  rL: dev => `Time, ms, logarithmic axes · ${dev}`,
  rk: L => [`speedup at L = ${L}`, `of scores kept out of memory at L = ${L}`, 'largest difference of the outputs'],
  rT: (L, x, g, p, d) => `At L = ${L} one kernel is ${x} times as fast as three. Both curves rise about 4 times per doubling of L. The teaching kernel is still far from peak: 4·L²·d operations in the recorded time is ${g} GFLOP/s, ${p}% of the about 13.4 TFLOP/s of FP32. The outputs agree to within ${d}, the size of FP32 rounding.`,
  modelL: 'Model: passes over memory, not a measurement', liveL: n => `Your GPU: ${n}`,
  lb: ['safe: 3 reads', 'online: 2 reads'], run: 'Run the measurement', measuring: s => `<b>Measuring:</b> ${s}…`,
  done: n => `<b>Done.</b> Measured on: ${n}. The result is saved in this browser.`, broke: '<b>The measurement stopped:</b> ',
  lk: ['online is faster by', 'bandwidth of the online version', 'largest difference in row 0'],
  lT: x => x > 1.15 ? 'The extra read shows: the rows do not stay in cache, and every read goes to the GPU\'s memory.' : 'The difference is small: the rows probably stay in cache, or the kernel is bound by the exponents rather than by memory.',
  gbs: 'GB/s', passes: n => `${n} passes`,
};
const fB = b => b >= 2 ** 30 ? nf(b / 2 ** 30, 1) + ' ' + S_.GiB : b >= 2 ** 20 ? nf(b / 2 ** 20, b >= 10 * 2 ** 20 ? 0 : 2) + ' ' + S_.MiB : nf(b / 1024, 0) + ' ' + S_.KiB;
const fE = v => { if (!v) return '0'; const s = Number(v).toExponential(1); return RU ? s.replace('.', ',') : s; };
const kvs = a => a.map(x => `<div><b>${x[0]}</b>${x[1]}</div>`).join('');
const PEAK = 13.4e12, BW = 616e9;

/* ---------- hero: tiles of the score matrix ---------- */
const NT = 8, TB = 64 * 64 * 4, QB = 64 * 64 * 4;  // one score tile, one tile of Q/K/V/O (d = 64)
const A = {mode: 1, step: 11, tm: null};
const nSteps = () => A.mode ? NT * NT : 3 * NT;
function counters(s) {
  let S = 0, io = 0, kv = 0;
  if (A.mode === 0) {
    for (let k = 0; k < s; k++) {
      const p = Math.floor(k / NT);
      if (p === 0) { S += NT * TB; io += QB + QB; }       // Q row tile, and K once in all
      else if (p === 1) S += 2 * NT * TB;
      else { S += NT * TB; io += QB + QB; }               // V once in all, O row tile
    }
  } else {
    for (let k = 0; k < s; k++) {
      const i = Math.floor(k / NT), j = k % NT;
      kv += 2 * QB;
      if (i === 0) io += 2 * QB;                          // K and V from DRAM the first time
      if (j === 0) io += QB;                              // Q tile
      if (j === NT - 1) io += QB;                         // O tile
    }
  }
  return [S, io, kv];
}
function drawTiles() {
  const svg = $('tG'), W = svg.clientWidth || svg.parentNode.clientWidth; if (!W) return;
  const cs = Math.max(18, Math.min(58, (W - 70) / (NT + 1.4))), sw = cs * .8, gp = 8;
  const gx = 30 + sw + gp, gy = 4 + sw + gp, H = gy + NT * cs + gp + sw + 6;
  svg.setAttribute('height', H); svg.style.height = H + 'px';
  const s = A.step, k = s - 1, mode = A.mode;
  let curI = -1, curJ = -1, ph = -1, row = -1;
  if (k >= 0) { if (mode) { curI = Math.floor(k / NT); curJ = k % NT; } else { ph = Math.floor(k / NT); row = k % NT; } }
  const on = 'var(--te)', base = 'var(--s1)';
  let g = '';
  const rect = (x, y, w, h, f, st) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${f}" stroke="${st || 'var(--ln)'}"/>`;
  g += `<text x="2" y="${4 + sw / 2 + 5}" style="font-weight:600">Kᵀ</text><text x="2" y="${gy + 14}" style="font-weight:600">Q</text><text x="2" y="${gy + NT * cs + gp + sw / 2 + 5}" style="font-weight:600">V</text>`;
  for (let j = 0; j < NT; j++) {
    const kOn = mode ? j === curJ : ph === 0, vOn = mode ? j === curJ : ph === 2;
    g += rect(gx + j * cs + 1, 4, cs - 2, sw, kOn ? on : base);
    g += rect(gx + j * cs + 1, gy + NT * cs + gp, cs - 2, sw, vOn ? on : base);
  }
  for (let i = 0; i < NT; i++) {
    const qOn = mode ? i === curI : (ph === 0 && i === row);
    g += rect(30, gy + i * cs + 1, sw, cs - 2, qOn ? on : base);
    for (let j = 0; j < NT; j++) {
      let f = base, st = 'var(--ln)';
      if (mode) {
        const idx = i * NT + j;
        if (idx === k) f = on; else if (idx < k) f = 'color-mix(in srgb,var(--te) 24%,var(--s1))';
      } else {
        const done = p => ph > p || (ph === p && i <= row);
        if (done(2)) f = 'color-mix(in srgb,var(--au) 35%,var(--off))'; else if (done(1)) f = 'var(--au)'; else if (done(0)) f = 'var(--cu)';
        if (i === row) st = 'var(--ink)';
      }
      g += rect(gx + j * cs + 1, gy + i * cs + 1, cs - 2, cs - 2, f, st);
    }
  }
  svg.innerHTML = g;
  const c = counters(s);
  $('tK').innerHTML = kvs([[fB(c[0]), S_.tk[0]], [fB(c[1]), S_.tk[1]], [mode ? fB(c[2]) : '—', S_.tk[2]]]);
  $('tL').textContent = k < 0 ? S_.start : mode ? S_.fStep(curI, curJ) : S_.nStep(S_.ph[ph], row);
  $('tKey').innerHTML = (mode ? S_.keyF : S_.keyN).map(x => `<span><i style="background:${x[0]}"></i>${x[1]}</span>`).join('');
  $('tT').textContent = mode ? S_.tF : S_.tN;
}
const tStop = () => { clearInterval(A.tm); A.tm = null; $('tP').textContent = S_.play; };
$('tS').textContent = S_.step; $('tP').textContent = S_.play; $('tR').textContent = S_.reset;
$('tS').addEventListener('click', () => { tStop(); A.step = Math.min(nSteps(), A.step + 1); drawTiles(); });
$('tR').addEventListener('click', () => { tStop(); A.step = 0; drawTiles(); });
$('tP').addEventListener('click', () => {
  if (A.tm) { tStop(); return; }
  if (A.step >= nSteps()) A.step = 0;
  if (RM) { A.step = nSteps(); drawTiles(); return; }
  $('tP').textContent = S_.pause;
  A.tm = setInterval(() => { A.step++; drawTiles(); if (A.step >= nSteps()) tStop(); }, A.mode ? 170 : 420);
  A.step++; drawTiles();
});
seg($('tM'), S_.modes, A.mode, i => { tStop(); A.mode = i; A.step = 0; drawTiles(); });
new ResizeObserver(() => safe(drawTiles)).observe($('tF'));

/* ---------- recorded data ---------- */
const AT = (rec('11-attention_attention', 'attention') || []).slice().sort((a, b) => a.L - b.L);
const meta = recMeta('11-attention_attention') || {device: '', sms: 68, smem_per_block: 49152};

safe(() => {  // predict answer
  const a = AT.find(r => r.L === 4096), b = AT.find(r => r.L === 8192);
  if (!a || !b) return;
  $('pK').innerHTML = kvs([['×' + nf(b.naive_ms / a.naive_ms, 2), S_.pk[0]], ['×' + nf(b.flash_ms / a.flash_ms, 2), S_.pk[1]]]);
});

/* ---------- naive version against the roofline ---------- */
const DS = [32, 64, 128];
const N = {lg: 13, d: 64};
function drawNaive() {
  const L = 2 ** N.lg, d = N.d, sb = L * L * 4, traffic = 4 * sb, io = 4 * L * d * 4, fl = 4 * L * L * d;
  $('nLv').textContent = nf(L);
  $('nK').innerHTML = kvs([[fB(sb), S_.nk[0]], [nf(fl / (traffic + io), 1), S_.nk[1]], [nf(fl / io, 0), S_.nk[2]], [nf(PEAK / BW, 1), S_.nk[3]]]);
  const mN = (traffic + io) / BW * 1e3, mC = fl / PEAK * 1e3, mF = io / BW * 1e3, dg = v => v < .1 ? 3 : v < 10 ? 2 : 1;
  bars($('nB'), [{label: S_.nb[0], value: mN, text: nf(mN, dg(mN))}, {label: S_.nb[1], value: mC, cls: 'md', text: nf(mC, dg(mC))}, {label: S_.nb[2], value: mF, cls: 'lo', text: nf(mF, dg(mF))}]);
  $('nT').textContent = mN > mC * 1.15 ? S_.nT(nf(mN, dg(mN)), nf(mC, dg(mC))) : S_.nT2(nf(mN, dg(mN)), nf(mC, dg(mC)));
}
$('nL').addEventListener('input', e => { N.lg = +e.target.value; drawNaive(); });
seg($('nD'), DS.map(String), 1, i => { N.d = DS[i]; drawNaive(); });
safe(drawNaive);

/* ---------- online softmax ---------- */
const SETS = [
  {x: [1.2, -0.4, 3.1, 0.5, 2.2, 4.0, -1.0, 2.7], v: [2, -1, 0.5, 3, 1, -2, 4, 0.5]},
  {x: [1.2, -0.4, 3.1, 0.5, 100, 4.0, -1.0, 2.7], v: [2, -1, 0.5, 3, 1, -2, 4, 0.5]},
];
const O = {set: 0, B: 1, step: 4, tm: null, x: SETS[0].x, v: SETS[0].v};
const oStates = () => {
  const st = [{m: -Infinity, l: 0, o: 0, c: 1, n: 0}];
  for (let a = 0; a < O.x.length; a += O.B) {
    const p = st[st.length - 1], xs = O.x.slice(a, a + O.B), vs = O.v.slice(a, a + O.B);
    const m = Math.max(p.m, ...xs), c = p.m === -Infinity ? 1 : Math.exp(p.m - m);
    const e = xs.map(x => Math.exp(x - m));
    st.push({m, c, l: p.l * c + e.reduce((s, y) => s + y, 0), o: p.o * c + e.reduce((s, y, k) => s + y * vs[k], 0), n: a + xs.length, a, tmax: Math.max(...xs)});
  }
  return st;
};
function drawOnline() {
  const st = oStates(), cur = st[O.step], M = Math.max(...O.x);
  const E = O.x.map(x => Math.exp(x - M)), ex = E.reduce((s, y, k) => s + y * O.v[k], 0) / E.reduce((s, y) => s + y, 0);
  const amax = O.step ? O.x.slice(0, cur.n).indexOf(cur.m) : -1;
  $('oW').innerHTML = O.x.map((x, j) => {
    const done = j < cur.n, w = done ? Math.exp(x - cur.m) : 0, now = O.step && j >= cur.a && j < cur.n;
    return `<div class="${done ? 'on' : ''}${now ? ' cur' : ''}${j === amax ? ' mx' : ''}">x${j}<b>${nf(x, 1)}</b><span class="wbar"><i style="height:${(w * 100).toFixed(1)}%"></i></span>${done ? nf(w, 2) : '·'}</div>`;
  }).join('');
  $('oV').innerHTML = O.v.map((v, j) => `<div class="${j < cur.n ? 'on' : ''}">v${j}<b>${nf(v, 1)}</b></div>`).join('');
  $('oK').innerHTML = kvs([[O.step ? nf(cur.m, 2) : '−∞', S_.ok[0]], [nf(cur.l, 3), S_.ok[1]], [O.step ? nf(cur.o / cur.l, 4) : '—', S_.ok[2]], [nf(ex, 4), S_.ok[3]]]);
  $('oB').innerHTML = st.slice(1, O.step + 1).map(s => `<tr><td>${s.n - s.a > 1 ? s.a + '–' + (s.n - 1) : s.a}</td><td class="n">${nf(s.tmax, 1)}</td><td class="n">${nf(s.m, 2)}</td><td class="n">${nf(s.c, 4)}</td><td class="n">${nf(s.l, 4)}</td><td class="n">${nf(s.o, 4)}</td></tr>`).join('');
  const end = O.step === st.length - 1;
  $('oT').textContent = (O.step === 0 ? S_.oT0 : end ? S_.oEnd : S_.oT(cur.c)) + (M > 88 ? S_.oBig : '');
}
const oStop = () => { clearInterval(O.tm); O.tm = null; $('oP').textContent = S_.play; };
const oMax = () => Math.ceil(O.x.length / O.B);
$('oS').textContent = S_.step; $('oP').textContent = S_.play; $('oR').textContent = S_.reset; $('oX').textContent = S_.other;
$('oS').addEventListener('click', () => { oStop(); O.step = Math.min(oMax(), O.step + 1); drawOnline(); });
$('oR').addEventListener('click', () => { oStop(); O.step = 0; drawOnline(); });
$('oP').addEventListener('click', () => {
  if (O.tm) { oStop(); return; }
  if (O.step >= oMax()) O.step = 0;
  if (RM) { O.step = oMax(); drawOnline(); return; }
  $('oP').textContent = S_.pause;
  O.tm = setInterval(() => { O.step++; drawOnline(); if (O.step >= oMax()) oStop(); }, 900);
  O.step++; drawOnline();
});
$('oX').addEventListener('click', () => {
  oStop(); O.set = (O.set + 1) % 3; O.step = 0;
  if (O.set < 2) { O.x = SETS[O.set].x; O.v = SETS[O.set].v; }
  else { O.x = O.x.map(() => Math.round((Math.random() * 8 - 3) * 10) / 10); O.v = O.v.map(() => Math.round((Math.random() * 6 - 2) * 2) / 2); }
  drawOnline();
});
seg($('oM'), S_.oM, 0, i => { oStop(); O.B = i ? 4 : 1; O.step = 0; drawOnline(); });
safe(drawOnline);

/* ---------- the kernel's resources ---------- */
safe(() => {
  if (!AT.length) return;
  const sm = (64 * 65 + 64 * 64) * 4, a = AT[0], b = AT[AT.length - 1];
  $('sT').textContent = S_.sT(nf(sm), nf(meta.smem_per_block), nf(a.L / 64), nf(a.L), nf(b.L / 64), nf(b.L), meta.sms);
});

/* ---------- recorded chart ---------- */
function drawRec() {
  const svg = $('rG'), W = svg.clientWidth || svg.parentNode.clientWidth; if (!W || !AT.length) return;
  const H = 260, ml = 46, mr = 24, mt = 24, mb = 30; // mt leaves room for the label above the last point
  svg.setAttribute('height', H); svg.style.height = H + 'px';
  const ys = AT.flatMap(r => [r.naive_ms, r.flash_ms]), y0 = Math.floor(Math.log10(Math.min(...ys))), y1 = Math.ceil(Math.log10(Math.max(...ys)));
  const l0 = Math.log2(AT[0].L), l1 = Math.log2(AT[AT.length - 1].L);
  const X = L => ml + (Math.log2(L) - l0) / (l1 - l0) * (W - ml - mr), Y = v => mt + (y1 - Math.log10(v)) / (y1 - y0) * (H - mt - mb);
  let g = '';
  for (let e = y0; e <= y1; e++) {
    g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(10 ** e)}" y2="${Y(10 ** e)}" stroke="var(--ln)"/>`;
    g += `<text class="ax" x="${ml - 6}" y="${Y(10 ** e) + 4}" text-anchor="end">${nf(10 ** e, e < 0 ? -e : 0)}</text>`;
  }
  AT.forEach(r => g += `<text class="ax" x="${X(r.L)}" y="${H - 8}" text-anchor="middle">${W < 420 && r.L > 999 ? r.L / 1024 + 'K' : r.L}</text>`);
  [['naive_ms', 'var(--cu)'], ['flash_ms', 'var(--te)']].forEach(([k, c]) => {
    g += `<polyline fill="none" stroke="${c}" stroke-width="2.5" points="${AT.map(r => X(r.L) + ',' + Y(r[k])).join(' ')}"/>`;
    AT.forEach((r, i) => {
      g += `<circle cx="${X(r.L)}" cy="${Y(r[k])}" r="4" fill="${c}"/>`;
      if (i === AT.length - 1 || (i === 0 && W > 420)) g += `<text class="ax" x="${X(r.L) + (i ? -8 : 8)}" y="${Y(r[k]) + (k === 'naive_ms' ? -9 : 17)}" text-anchor="${i ? 'end' : 'start'}" style="fill:${c}">${nf(r[k], 2)}</text>`;
    });
  });
  svg.innerHTML = g;
}
safe(() => {
  if (!AT.length) return;
  const b = AT[AT.length - 1], md = Math.max(...AT.map(r => r.max_diff));
  $('rL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> ${S_.rL(esc(meta.device))}`;
  $('rK').innerHTML = kvs([['×' + nf(b.naive_ms / b.flash_ms, 1), S_.rk(nf(b.L))[0]], [fB(b.score_bytes), S_.rk(nf(b.L))[1]], [fE(md), S_.rk()[2]]]);
  const gf = 4 * b.L * b.L * 64 / (b.flash_ms / 1e3);
  $('rT').textContent = S_.rT(nf(b.L), nf(b.naive_ms / b.flash_ms, 1), nf(gf / 1e9, 0), nf(gf / PEAK * 100, 0), fE(md));
  drawRec();
});
new ResizeObserver(() => safe(drawRec)).observe($('rF'));

/* ---------- live: safe vs online softmax ---------- */
const ROWS = 256, COLS = 32768;
const B = {g: null, res: store('attention.res'), busy: false};
function drawLive() {
  const mine = B.res && B.res.t;
  const t = mine ? B.res.t : [4, 3];
  $('lL').innerHTML = mine ? `<span class="tag live">${G.t('live')}</span> ${S_.liveL(esc(B.res.name))}` : `<span class="tag mod">${G.t('model')}</span> ${S_.modelL}`;
  bars($('lB'), t.map((v, i) => ({label: S_.lb[i], value: v, cls: mine ? (i ? 'lo' : '') : 'md', text: mine ? nf(v * 1e3, 3) + ' ' + S_.ms : S_.passes(i ? 3 : 4)})));
  if (mine) {
    const x = t[0] / t[1];
    $('lKV').innerHTML = kvs([['×' + nf(x, 2), S_.lk[0]], [nf(3 * ROWS * COLS * 4 / t[1] / 1e9, 0) + ' ' + S_.gbs, S_.lk[1]], [fE(B.res.diff), S_.lk[2]]]);
    $('lT').textContent = S_.lT(x);
  } else { $('lKV').innerHTML = ''; $('lT').textContent = ''; }
}
async function initLive() {
  const g = await gpu($('lSt'));
  if (!g) return;
  const mod = g.dev.createShaderModule({code: $('lW').textContent});
  const mk = e => g.dev.createComputePipeline({layout: 'auto', compute: {module: mod, entryPoint: e}});
  B.g = {...g, p: [mk('safe3'), mk('online')], short: g.info.description || g.info.vendor || g.name};
  $('lRun').disabled = false;
}
async function runLive() {
  if (!B.g || B.busy) return;
  B.busy = true; $('lRun').disabled = true;
  const {dev, p} = B.g, n = ROWS * COLS, U = GPUBufferUsage;
  const xb = dev.createBuffer({size: n * 4, usage: U.STORAGE | U.COPY_DST});
  const ys = [0, 1].map(() => dev.createBuffer({size: n * 4, usage: U.STORAGE | U.COPY_SRC}));
  const ub = dev.createBuffer({size: 16, usage: U.UNIFORM | U.COPY_DST});
  const rb = dev.createBuffer({size: COLS * 8, usage: U.MAP_READ | U.COPY_DST});
  const bufs = [xb, ...ys, ub, rb];
  try {
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = Math.sin(i * 12.9898) * 8;
    dev.queue.writeBuffer(xb, 0, x);
    dev.queue.writeBuffer(ub, 0, new Uint32Array([COLS, 0, 0, 0]));
    const t = [];
    for (let k = 0; k < 2; k++) {
      $('lSt').innerHTML = S_.measuring(S_.lb[k]);
      const bg = dev.createBindGroup({layout: p[k].getBindGroupLayout(0), entries: [{binding: 0, resource: {buffer: xb}}, {binding: 1, resource: {buffer: ys[k]}}, {binding: 2, resource: {buffer: ub}}]});
      t.push(await timeIt(dev, pass(p[k], bg, ROWS)));
      $('lPr').style.width = ((k + 1) * 50) + '%';
    }
    const enc = dev.createCommandEncoder();
    enc.copyBufferToBuffer(ys[0], 0, rb, 0, COLS * 4); enc.copyBufferToBuffer(ys[1], 0, rb, COLS * 4, COLS * 4);
    dev.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const r = new Float32Array(rb.getMappedRange().slice(0)); rb.unmap();
    let diff = 0; for (let i = 0; i < COLS; i++) diff = Math.max(diff, Math.abs(r[i] - r[COLS + i]));
    B.res = {t, diff, name: B.g.short}; store('attention.res', B.res);
    $('lSt').innerHTML = S_.done(esc(B.g.short));
    drawLive();
  } catch (e) { $('lSt').innerHTML = S_.broke + esc(e.message || e); }
  bufs.forEach(b => b.destroy()); B.busy = false; $('lRun').disabled = !B.g;
}
$('lRun').textContent = S_.run;
$('lRun').addEventListener('click', runLive);
safe(drawLive);
initLive();
}
