/* Chapter 3, How a warp reads memory: the coalescing analyser (lanes wired to 32-byte sectors),
   AoS against SoA, the recorded stride and offset runs against two access-size models, and the
   live stride bench. */
{
const {$, esc, nf, safe, seg, rec, recMeta, gpu, timeIt, pass, bars, store, lang, pl} = G;
const RU = lang === 'ru';
const S_ = RU ? {
  pat: ['соседние потоки — соседние числа', 'то же, но со сдвигом на одно число', 'с шагом s между соседними потоками', 'поле x в структуре из 4 float', 'столбец матрицы 1024 × 1024', 'случайные адреса', 'одно и то же число для всех', 'float4: 16 байт на поток'],
  hk: [n => `${pl(n, 'байт', 'байта', 'байт')} нужно программе`, n => `${pl(n, 'сектор', 'сектора', 'секторов')} по 32 байта`, n => `${pl(n, 'байт', 'байта', 'байт')} загружено`, n => `${pl(n, 'строка', 'строки', 'строк')} кэша по 128 байт`],
  ht: s => [
    'В лучшем случае 32 × 4 = 128 байт варпа ложатся ровно в 4 сектора, и пригождается каждый загруженный байт.',
    'Сдвиг на одно число задевает пятый сектор, и варп загружает 160 байт вместо 128, из которых полезно 80%. Сколько это стоит по времени — об этом вопрос «Предскажите» ниже.',
    e => `Каждому потоку нужно одно число из ${s >= 8 ? 'своего сектора' : 'каждых ' + s}. Полезно ${e}%. С шага 8 у каждого потока свой сектор, и полезно 12,5%.`,
    'Из каждой структуры нужно 4 байта из 16, поэтому варп загружает шестнадцать секторов и использует четверть. Решение, структура массивов, описано ниже.',
    'Соседние потоки идут по разным строкам матрицы, между ними 4 КиБ. Варп загружает 32 отдельных сектора и берёт по одному числу из каждого. Это худший регулярный случай.',
    'Случайные адреса дают тот же худший случай, что и столбец. Таблицы поиска и разреженные данные на GPU дороги.',
    'Все читают одно число: один сектор на все 32 потока, значение раздаётся всем (broadcast). Из 32 загруженных байт нужны 4, но вместо четырёх секторов варпу хватает одного, поэтому такое чтение почти бесплатно.',
    'Каждый поток берёт 16 байт одной векторной инструкцией. Варп загружает 512 байт в 16 секторах, использует всё, а инструкций загрузки выдаёт вчетверо меньше.'],
  sLbl: 'Шаг s', byte: 'байт',
  ms: 'мс', gbs: 'ГБ/с', step: 'шаг', off: 'сдвиг',
  pO: ['сдвиг 0', 'сдвиг 1', 'разброс по всем сдвигам 0–32'],
  pS: ['шаг 8', 'шаг 16', 'шаг 32'],
  views: ['Доступ с шагом', 'Сдвиг начала'],
  recL: v => v === 0 ? 'Полезная скорость копирования в зависимости от шага' : 'Полезная скорость копирования в зависимости от сдвига',
  xS: 'шаг s между соседними потоками, float', xO: 'сдвиг o, float', xSs: 'шаг s, float', xOs: 'сдвиг o, float', yG: 'ГБ/с',
  kRec: 'запись', k32: 'модель: секторы по 32 байта', k64: 'модель: выборки по 64 байта', kOff: 'модель: каждый невыровненный варп платит за пятый сектор',
  tip: (k, p) => `${k} ${p.x}: ${nf(p.y, 1)} ГБ/с`,
  capS: (d32, d64, s, x, xv) => `Модель с 32-байтными секторами расходится с записью до ${d32}%, потому что предсказывает, что после шага 8 хуже не станет. Модель, где каждый промах забирает 64 байта (два сектора), расходится не больше чем на ${d64}% и ставит ступеньку на шаг ${s}, как в записи. При шаге 32 копирование в ${x} ${pl(xv, 'раз', 'раза', 'раз')} медленнее, чем при шаге 1.`,
  capO: (sp) => `Все 33 сдвига укладываются в ${sp}% друг от друга. Пятый сектор каждого невыровненного варпа — это первый сектор следующего варпа, который, скорее всего, найдёт его в кэше L2, поэтому трафик к памяти видеокарты не растёт. Модель, которая берёт с каждого невыровненного варпа плату за этот сектор, здесь ошибается.`,
  run: 'Запустить замер', measuring: (s, i, n) => `<b>Идёт замер:</b> шаг ${s}, ${i} из ${n}…`,
  done: (n, mb) => `<b>Готово.</b> Замер на: ${n}. Массив ${mb} МБ. ${G.persist ? 'Результат сохранён в этом браузере.' : 'Результат хранится, пока вы не уйдёте с этой страницы.'}`, broke: '<b>Замер прервался</b> из-за ошибки в странице; сообщение браузера: ',
  liveL: n => `Полезная скорость, ГБ/с — ваша видеокарта: ${n}`, modelL: 'Доля от скорости при шаге 1 — модель с 32-байтными секторами, не замер',
  bk: ['ГБ/с при шаге 1', 'медленнее при шаге 32', 'быстрее при шаге 32'],
  bT: 'По модели с 32-байтными секторами при шаге s ≥ 8 чтение в 8 раз дороже, а запись не меняется, и в итоге копирование примерно в 4,5 раза медленнее. Если у вашей видеокарты ступенька дальше, её память перемещает за обращение больше сектора, как у RTX 2080 Ti в записи выше.',
  bM: 'Пунктир показывает модель с 32-байтными секторами, в которой каждый поток читает min(s, 8) × 4 байта вместо 4 и пишет 4. Запись выше показывает, что на RTX 2080 Ti она ошибается после шага 8. Запустите замер, чтобы увидеть свою видеокарту.',
} : {
  pat: ['neighbouring threads, neighbouring numbers', 'the same, shifted by one number', 'stride s between neighbouring threads', 'field x of a struct of 4 floats', 'a column of a 1024 × 1024 matrix', 'random addresses', 'the same number for everyone', 'float4: 16 bytes per thread'],
  hk: [n => `${pl(n, 'byte', 'bytes')} the program needs`, n => `${pl(n, 'sector', 'sectors')} of 32 bytes`, n => `${pl(n, 'byte', 'bytes')} fetched`, n => `${pl(n, 'cache line', 'cache lines')} of 128 bytes`],
  ht: s => [
    'In the best case the warp\'s 32 × 4 = 128 bytes fall into 4 sectors, and every byte fetched is used.',
    'A shift by one number touches a fifth sector, so the warp fetches 160 bytes instead of 128, and 80% of them are useful. The prediction below asks what that costs in time.',
    e => `Each thread needs one number out of ${s >= 8 ? 'its own sector' : 'every ' + s}. ${e}% is useful. From stride 8 on, each thread has a sector to itself, and 12.5% is useful.`,
    'Each struct gives 4 bytes out of 16, so the warp fetches sixteen sectors and uses a quarter of them. The fix, a structure of arrays, is below.',
    'Neighbouring threads walk different rows of the matrix, 4 KiB apart. The warp fetches 32 separate sectors and uses one number from each, the worst regular case.',
    'Random addresses are the same worst case as the column. Lookup tables and sparse data are expensive on a GPU.',
    'Everyone reads the same number: one sector serves all 32 threads, and the value is handed to every thread (broadcast). Only 4 of the 32 bytes fetched are used, but the warp needs one sector instead of four, so this is nearly free.',
    'Each thread takes 16 bytes with one vector instruction. The warp fetches 512 bytes in 16 sectors, uses all of them, and issues four times fewer load instructions.'],
  sLbl: 'Stride s', byte: 'byte',
  ms: 'ms', gbs: 'GB/s', step: 'stride', off: 'offset',
  pO: ['offset 0', 'offset 1', 'spread over all offsets 0–32'],
  pS: ['stride 8', 'stride 16', 'stride 32'],
  views: ['Strided access', 'Shifted start'],
  recL: v => v === 0 ? 'Useful copy bandwidth against the stride' : 'Useful copy bandwidth against the offset',
  xS: 'stride s between neighbouring threads, floats', xO: 'offset o, floats', xSs: 'stride s, floats', xOs: 'offset o, floats', yG: 'GB/s',
  kRec: 'record', k32: 'model: 32-byte sectors', k64: 'model: 64-byte fetches', kOff: 'model: every misaligned warp pays for a fifth sector',
  tip: (k, p) => `${k} ${p.x}: ${nf(p.y, 1)} GB/s`,
  capS: (d32, d64, s, x) => `The 32-byte sector model misses the record by up to ${d32}%, because it predicts no further loss after stride 8. A model in which each miss fetches 64 bytes (two sectors) stays within ${d64}% and puts the step at stride ${s}, as the record does. At stride 32 the copy is ${x} times slower than at stride 1.`,
  capO: (sp) => `All 33 offsets lie within ${sp}% of each other. The fifth sector of each misaligned warp is the first sector of the next warp, which most likely finds it in the L2 cache, so the traffic to device memory does not grow. The model, which charges every misaligned warp for that sector, is wrong here.`,
  run: 'Run the measurement', measuring: (s, i, n) => `<b>Measuring:</b> stride ${s}, ${i} of ${n}…`,
  done: (n, mb) => `<b>Done.</b> Measured on: ${n}. Array of ${mb} MB. ${G.persist ? 'The result is saved in this browser.' : 'The result is kept until you leave this page.'}`, broke: '<b>The measurement stopped</b> because of an error in the page; the browser\'s message: ',
  liveL: n => `Useful bandwidth, GB/s, your GPU: ${n}`, modelL: 'Share of the stride-1 speed, a model with 32-byte sectors, not a measurement',
  bk: ['GB/s at stride 1', 'slower at stride 32', 'faster at stride 32'],
  bT: 'In the 32-byte sector model, from stride 8 on reading costs 8 times more and writing stays the same, so the copy is about 4.5 times slower in total. If your GPU\'s step comes later, its memory moves more than a sector per access, as the RTX 2080 Ti does in the record above.',
  bM: 'The dashed bars show the 32-byte sector model, in which each thread reads min(s, 8) × 4 bytes instead of 4 and writes 4. The record above shows it is wrong past stride 8 on the RTX 2080 Ti. Run the measurement to see your GPU.',
};

/* ---------- hero: which sectors a warp's 32 addresses touch ---------- */
const L32 = Array.from({length: 32}, (_, l) => l);
let sd = 99; const rr = () => (sd = sd * 16807 % 2147483647) / 2147483647;
const PERM = L32.map(() => Math.floor(rr() * 262144) * 4);
const PAT = [
  {c: 'x = a[i];', f: l => [l * 4, 4]},
  {c: 'x = a[i + 1];', f: l => [(l + 1) * 4, 4]},
  {c: 'x = a[i * s];', f: (l, s) => [l * s * 4, 4], s: true},
  {c: 'x = p[i].x;', f: l => [l * 16, 4]},
  {c: 'x = m[i][c];', f: l => [l * 4096 + 8, 4]},
  {c: 'x = a[perm[i]];', f: l => [PERM[l], 4]},
  {c: 'x = a[0];', f: () => [0, 4]},
  {c: 'v = a4[i];', f: l => [l * 16, 16]}];
const SV = [1, 2, 3, 4, 8, 16, 32];
const H = {p: 0, s: 2};
const accesses = () => L32.map(l => PAT[H.p].f(l, H.s));
function stats(ac) {
  const bytes = new Set(), sec = new Set(), lines = new Set();
  ac.forEach(([a, n]) => { for (let b = a; b < a + n; b += 4) { bytes.add(b); sec.add(Math.floor(b / 32)); lines.add(Math.floor(b / 128)); } });
  return {need: bytes.size * 4, sec: [...sec].sort((x, y) => x - y), lines: lines.size, used: bytes};
}
function drawHero() {
  const p = PAT[H.p], ac = accesses(), st = stats(ac), moved = st.sec.length * 32, eff = st.need / moved;
  $('hC').innerHTML = `${esc(p.c)}<span>${esc(S_.pat[H.p])}${p.s ? `, s = ${H.s}` : ''}</span>`;
  $('hK').innerHTML = [[st.need, S_.hk[0]], [st.sec.length, S_.hk[1]], [moved, S_.hk[2]], [st.lines, S_.hk[3]]].map(([v, f]) => [nf(v), f(v)]).map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  $('hE').style.width = (eff * 100).toFixed(1) + '%';
  $('hEv').textContent = nf(eff * 100, eff < 1 && eff * 100 % 1 ? 1 : 0) + '%';
  const t = S_.ht(H.s)[H.p];
  $('hT').textContent = typeof t === 'function' ? t(nf(eff * 100, eff * 100 % 1 ? 1 : 0)) : t;
  drawWires(ac, st);
}
function drawWires(ac, st) {
  const s = $('hS'), W = s.clientWidth, H2 = s.clientHeight; if (!W || !H2) return;
  const n = st.sec.length, gaps = []; for (let i = 1; i < n; i++) gaps.push(st.sec[i] !== st.sec[i - 1] + 1);
  const ng = gaps.filter(Boolean).length, gw = n > 16 ? 3 : 12, sp = n > 16 ? 1.5 : 4, mx = 8;
  const sw = Math.min(22, (W - 2 * mx - ng * gw - (n - 1) * sp) / (8 * n));
  const tot = 8 * n * sw + ng * gw + (n - 1) * sp, x0 = (W - tot) / 2;
  const pos = {}; let x = x0;
  st.sec.forEach((sc, i) => { if (i > 0) { x += sp; if (gaps[i - 1]) x += gw; } pos[sc] = x; x += 8 * sw; });
  const ly = 30, sy = H2 - 64, sh = Math.min(34, sw * 2.4 + 10), lx = l => mx + (W - 2 * mx) * (l + .5) / 32;
  let g = '';
  ac.forEach(([a, nb], l) => { const sc = Math.floor(a / 32), xs = pos[sc] + ((a % 32) / 4) * sw + sw * (nb / 8); g += `<line x1="${lx(l).toFixed(1)}" y1="${ly + 6}" x2="${xs.toFixed(1)}" y2="${sy - 2}" stroke="var(--cu)" stroke-opacity=".55" stroke-width="1.2"/>`; });
  st.sec.forEach((sc, i) => {
    const px = pos[sc];
    for (let k = 0; k < 8; k++) { const used = st.used.has(sc * 32 + k * 4); g += `<rect x="${(px + k * sw + .5).toFixed(1)}" y="${sy}" width="${Math.max(.8, sw - 1).toFixed(1)}" height="${sh}" rx="1.5" fill="${used ? 'var(--cu)' : 'color-mix(in srgb,var(--te) 22%,var(--s2))'}"/>`; }
    g += `<rect x="${px.toFixed(1)}" y="${sy}" width="${(8 * sw).toFixed(1)}" height="${sh}" fill="none" stroke="var(--te)" stroke-width="1.2" rx="2"/>`;
  });
  L32.forEach(l => { g += `<circle cx="${lx(l).toFixed(1)}" cy="${ly}" r="${W < 520 ? 3.5 : 5}" fill="var(--ink)"/>`; if (l % 8 === 0 || l === 31) g += `<text class="ax" x="${lx(l)}" y="${ly - 11}" text-anchor="middle">${l}</text>`; });
  const first = st.sec[0], last = st.sec[n - 1];
  g += `<text class="ax" x="${Math.max(2, x0)}" y="${sy + sh + 18}">${S_.byte} ${nf(first * 32)}</text>`;
  if (n > 1) g += `<text class="ax" x="${Math.min(W - 2, x0 + tot)}" y="${sy + sh + 18}" text-anchor="end">${S_.byte} ${nf(last * 32 + 31)}</text>`;
  s.innerHTML = g;
}
function drawSw() {
  const el = $('hSw');
  if (PAT[H.p].s) { el.hidden = false; seg($('hSs'), SV.map(String), SV.indexOf(H.s), i => { H.s = SV[i]; drawHero(); heroSay(); }); }
  else el.hidden = true;
}
const heroSay = () => G.say(G.kvText($('hK')) + ', ' + $('hEv').previousElementSibling.textContent + ' ' + $('hEv').textContent);
seg($('hP'), PAT.map(p => esc(p.c)), 0, i => { H.p = i; drawSw(); drawHero(); heroSay(); });
drawSw();
new ResizeObserver(() => safe(drawHero)).observe($('hF'));

/* ---------- AoS against SoA ---------- */
safe(() => {
  const f = (id, u, lab) => { $(id).innerHTML = Array.from({length: 32}, (_, k) => `<i class="${u(k) ? 'u' : ''}">${lab(k)}</i>`).join(''); };
  f('aA', k => k % 4 === 0, k => 'xyzw'[k % 4]);
  f('aB', () => true, () => 'x');
});

/* ---------- a line chart in SVG, drawn at the element's width ---------- */
const nice = r => { const p = 10 ** Math.floor(Math.log10(r)); return [1, 2, 2.5, 5, 10].map(m => m * p).find(v => v >= r - 1e-12); };
/* decimals a tick label needs so that neighbouring ticks never print alike (a step of 0.5 or 2.5 needs one) */
const tickD = s => Number.isInteger(Math.round(s * 1e6) / 1e6) ? 0 : Number.isInteger(Math.round(s * 1e7) / 1e6) ? 1 : 2;
function lineChart(svg, o) {
  const W = svg.clientWidth, Hh = svg.clientHeight; if (!W || !Hh) return;
  const ml = 46, mr = 12, mt = 32, mb = 46, pw = W - ml - mr, ph = Hh - mt - mb;
  const pts = o.series.flatMap(s => s.pts), xv = pts.map(p => p.x), x0 = Math.min(...xv), x1 = Math.max(...xv);
  const top = Math.max(...pts.map(p => p.y)) * 1.06, step = nice(top / 5), ymax = Math.ceil(top / step) * step;
  const X = v => ml + (v - x0) / (x1 - x0 || 1) * pw, Y = v => mt + ph - v / ymax * ph;
  let g = `<text class="ax" x="4" y="14">${esc(o.ylab)}</text>`;
  for (let v = 0; v <= ymax + step / 2; v += step) g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)"/><text class="ax" x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end">${nf(v, tickD(step))}</text>`;
  // keep a tick only if its label clears the last kept one (labels are about 7.5 px per digit)
  let right = -1e9;
  const last = o.xticks[o.xticks.length - 1], lx = v => X(v) - (X(v) > W - mr - 24 ? String(v).length * 7.5 : X(v) < ml + 12 ? 0 : String(v).length * 3.75);
  const show = o.xticks.filter(v => v === last || lx(v) + String(v).length * 7.5 + 10 <= lx(last));
  show.forEach(v => { const l = lx(v); if (l < right + 8) return; right = l + String(v).length * 7.5; g += `<text class="ax" x="${X(v)}" y="${mt + ph + 18}" text-anchor="${X(v) > W - mr - 24 ? 'end' : X(v) < ml + 12 ? 'start' : 'middle'}">${v}</text>`; });
  g += `<text x="${ml + pw / 2}" y="${Hh - 6}" text-anchor="middle" style="fill:var(--mut)">${esc(W < 480 && o.xlabS ? o.xlabS : o.xlab)}</text>`;
  o.series.forEach(s => {
    g += `<polyline fill="none" stroke="${s.c}" stroke-width="${s.w || 2.5}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''} points="${s.pts.map(p => X(p.x).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ')}"/>`;
    if (s.tip) g += s.pts.map(p => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3.5" fill="${s.c}"><title>${esc(s.tip(p))}</title></circle>`).join('');
  });
  svg.innerHTML = g;
}

/* ---------- sector models of the strided copy ---------- */
/* bytes a warp reads at stride s when memory delivers g-byte accesses; the warp also writes 128 bytes */
const readBytes = (s, g) => { const c = new Set(); for (let l = 0; l < 32; l++) c.add(Math.floor(l * s * 4 / g)); return c.size * g; };
const modelGB = (base, s, g) => base * (readBytes(1, g) + 128) / (readBytes(s, g) + 128);

/* ---------- recorded runs ---------- */
const STR = rec('03-coalescing_stride', 'stride'), OFF = rec('03-coalescing_stride', 'offset'), META = recMeta('03-coalescing_stride');
const satStride = () => { const mx = Math.max(...STR.map(p => p.ms)); return STR.find(p => p.ms >= .98 * mx).stride; };
safe(() => {
  if (OFF) {
    const o0 = OFF.find(p => p.offset === 0), o1 = OFF.find(p => p.offset === 1), ms = OFF.map(p => p.ms);
    const spread = (Math.max(...ms) - Math.min(...ms)) / Math.min(...ms) * 100;
    $('pOA').innerHTML = [[nf(o0.ms, 4) + ' ' + S_.ms, S_.pO[0]], [nf(o1.ms, 4) + ' ' + S_.ms, S_.pO[1]], [nf(spread, 1) + '%', S_.pO[2]]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  }
  if (STR) {
    $('pSA').innerHTML = [8, 16, 32].map((s, i) => { const p = STR.find(q => q.stride === s); return `<div><b>${nf(p.ms, 2)} ${S_.ms}</b>${S_.pS[i]}</div>`; }).join('');
    $('pSs').textContent = satStride();
  }
});
const RV = {v: 0};
function drawRec() {
  if (!STR || !OFF) return;
  const dev = META ? ' · ' + esc(META.device) : '';
  $('rL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> ${S_.recL(RV.v)}${dev}`;
  const key = (c, d, t) => `<span><i style="border-top:3px ${d ? 'dashed' : 'solid'} ${c}"></i>${t}</span>`;
  if (RV.v === 0) {
    const base = STR[0].gbps, r = STR.map(p => ({x: p.stride, y: p.gbps}));
    const m32 = STR.map(p => ({x: p.stride, y: modelGB(base, p.stride, 32)})), m64 = STR.map(p => ({x: p.stride, y: modelGB(base, p.stride, 64)}));
    lineChart($('rC'), {xticks: [1, 4, 8, 12, 16, 20, 24, 28, 32], xlab: S_.xS, xlabS: S_.xSs, ylab: S_.yG, series: [
      {c: 'var(--au)', dash: '6 5', pts: m32}, {c: 'var(--te)', dash: '3 4', pts: m64}, {c: 'var(--cu)', pts: r, tip: p => S_.tip(S_.step, p)}]});
    $('rKey').innerHTML = key('var(--cu)', 0, S_.kRec) + key('var(--au)', 1, S_.k32) + key('var(--te)', 1, S_.k64);
    const dev32 = Math.max(...STR.map((p, i) => Math.abs(m32[i].y - p.gbps) / p.gbps)) * 100, dev64 = Math.max(...STR.map((p, i) => Math.abs(m64[i].y - p.gbps) / p.gbps)) * 100;
    const slow = +(STR[STR.length - 1].ms / STR[0].ms).toFixed(1);
    $('rT').textContent = S_.capS(nf(dev32), nf(dev64), satStride(), nf(slow, 1), slow);
  } else {
    const base = OFF[0].gbps, r = OFF.map(p => ({x: p.offset, y: p.gbps}));
    const m = OFF.map(p => ({x: p.offset, y: p.offset % 8 ? base * 256 / 288 : base}));
    lineChart($('rC'), {xticks: [0, 4, 8, 12, 16, 20, 24, 28, 32], xlab: S_.xO, xlabS: S_.xOs, ylab: S_.yG, series: [
      {c: 'var(--au)', dash: '6 5', pts: m}, {c: 'var(--cu)', pts: r, tip: p => S_.tip(S_.off, p)}]});
    $('rKey').innerHTML = key('var(--cu)', 0, S_.kRec) + key('var(--au)', 1, S_.kOff);
    const ms = OFF.map(p => p.ms);
    $('rT').textContent = S_.capO(nf((Math.max(...ms) - Math.min(...ms)) / Math.min(...ms) * 100, 1));
  }
}
seg($('rV'), S_.views, 0, i => { RV.v = i; safe(drawRec); });
new ResizeObserver(() => safe(drawRec)).observe($('rF'));

/* ---------- live bench: strided copy on the reader's GPU ---------- */
const SS = [1, 2, 4, 8, 16, 32];
const KERNEL = $('bK').textContent;
const B = {res: store('memory.res'), busy: false, g: null};
function drawBench() {
  const mine = B.res && B.res.pts;
  $('bL').innerHTML = mine ? `<span class="tag live">${G.t('live')}</span> ${S_.liveL(esc(B.res.name))}` : `<span class="tag mod">${G.t('model')}</span> ${S_.modelL}`;
  if (mine) {
    const pts = B.res.pts, b0 = pts[0].gb;
    bars($('bB'), pts.map(p => ({label: `${S_.step} ${p.s}`, value: p.gb, cls: p.s === 1 ? 'lo' : '', text: p.gb ? nf(p.gb, p.gb < 10 ? 1 : 0) + ' ' + S_.gbs : '…'})));
    const p32 = pts.find(p => p.s === 32);
    $('bKV').innerHTML = [[nf(b0, b0 < 10 ? 1 : 0), S_.bk[0]], (p32 && p32.gb ? (b0 >= p32.gb ? ['×' + nf(b0 / p32.gb, 1), S_.bk[1]] : ['×' + nf(p32.gb / b0, 1), S_.bk[2]]) : ['—', S_.bk[1]])].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
    $('bT').textContent = S_.bT;
  } else {
    const m = SS.map(s => ({s, r: 8 / (4 * Math.min(s, 8) + 4)}));
    bars($('bB'), m.map(p => ({label: `${S_.step} ${p.s}`, value: p.r, cls: 'md', text: nf(p.r * 100) + '%'})), 1);
    $('bKV').innerHTML = [['—', S_.bk[0]], ['×' + nf(1 / m[m.length - 1].r, 1), S_.bk[1]]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
    $('bT').textContent = S_.bM;
  }
}
async function initBench() {
  const g = await gpu($('bSt'));
  if (!g) return;
  const pipe = g.dev.createComputePipeline({layout: 'auto', compute: {module: g.dev.createShaderModule({code: KERNEL}), entryPoint: 'main'}});
  B.g = {...g, pipe, short: g.info.description || g.info.vendor || g.name};
  $('bRun').disabled = false;
}
async function runBench() {
  if (!B.g || B.busy) return;
  B.busy = true; $('bRun').setAttribute('aria-disabled', 'true');
  const {dev, pipe} = B.g;
  let E = 32 * 1048576; while (E * 4 > dev.limits.maxStorageBufferBindingSize) E /= 2;
  const N = E / 2, nwg = N / 256, nx = Math.min(32768, nwg), ny = nwg / nx;
  let src, dst, ub;
  try {
    src = dev.createBuffer({size: E * 4, usage: GPUBufferUsage.STORAGE});
    dst = dev.createBuffer({size: N * 4, usage: GPUBufferUsage.STORAGE});
    ub = dev.createBuffer({size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
    const bg = dev.createBindGroup({layout: pipe.getBindGroupLayout(0), entries: [src, dst, ub].map((b, i) => ({binding: i, resource: {buffer: b}}))});
    const pts = [];
    for (let i = 0; i < SS.length; i++) {
      $('bSt').innerHTML = S_.measuring(SS[i], i + 1, SS.length);
      dev.queue.writeBuffer(ub, 0, new Uint32Array([SS[i], E, N, nx * 256]));
      const t = await timeIt(dev, pass(pipe, bg, [nx, ny]));
      pts.push({s: SS[i], gb: N * 8 / t / 1e9});
      $('bPr').style.width = ((i + 1) / SS.length * 100) + '%';
      B.res = {pts: pts.concat(SS.slice(i + 1).map(s => ({s, gb: 0}))), name: B.g.short}; safe(drawBench);
    }
    B.res = {pts, name: B.g.short}; store('memory.res', B.res); safe(drawBench);
    $('bSt').innerHTML = S_.done(esc(B.g.short), nf(E * 4 / 1048576));
  } catch (e) { $('bSt').innerHTML = S_.broke + esc(e.message || e); }
  [src, dst, ub].forEach(b => b && b.destroy());
  B.busy = false; $('bRun').removeAttribute('aria-disabled'); $('bRun').disabled = !B.g;
}
$('bRun').textContent = S_.run;
$('bRun').addEventListener('click', runBench);
safe(drawBench);
initBench();
}
