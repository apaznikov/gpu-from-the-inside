/* Chapter 6, Matrix multiply: tiling explorer, warp sector table, tile-size and
   register-tile calculators, recorded run with roofline, live WebGPU bench. */
{
const {$, esc, nf, safe, RM, seg, rec, recMeta, gpu, timeIt, pass, bars, store, lang, pl} = G;
const RU = lang === 'ru';
const PROG = '06-matmul_matmul';
const PEAK = 13.4e3, BW = 616;   // vendor figures for the RTX 2080 Ti: GFLOP/s FP32, GB/s

const S_ = RU ? {
  kn: ['Наивное', 'Коалесцированное', 'Тайлы в разделяемой памяти', 'Регистровые тайлы'],
  step: 'Шаг', play: 'Воспроизвести', pause: 'Пауза', reset: 'Сброс', wait: 'после ответа на вопрос «Предскажите» ниже',
  kv: ['ГФЛОП/с', 'потоков в блоке', 'элементов C на поток', 'загрузок из глобальной памяти на FMA', 'чтений разделяемой памяти на FMA', 'секторов на загрузку варпа, A · B'],
  hT: [
    (k, n) => `Поток считает один элемент C. На шаге k = ${k} из ${n} каждый поток сам читает одно число A и одно число B из глобальной памяти. Соседние потоки берут соседние строки C, и варп образует столбик 16 × 2, а его загрузка A задевает 16 строк.`,
    (k, n) => `Те же строки кода, только i и j переставлены. Варп образует полоску 2 × 16 и читает два числа A, общих для всех потоков, и 16 соседних чисел B. На шаге k = ${k} из ${n} каждый поток снова делает две загрузки из глобальной памяти.`,
    (k, n) => `Блок 32 × 32 копирует тайл A и тайл B (по числу на поток) в разделяемую память, ждёт барьер и делает 32 умножения-сложения из неё. Сейчас k = ${k} из ${n}, и каждое число из глобальной памяти служит 32 потокам.`,
    (k, n) => `Блок 64 × 64 из 256 потоков идёт по k шагами по 16. Каждый поток считает тайл 4 × 4. На каждом k он берёт 4 числа A и 4 числа B в регистры и делает 16 умножений-сложений. Сейчас k = ${k} из ${n}.`],
  axA: 'A: строки блока × k', axB: 'B: k × столбцы блока', axC: w => `C, угол ${w} × ${w}`, kAt: (k, n) => `k = ${k} из ${n}`,
  cK: ['Наивное', 'Коалесцированное'],
  cRows: [['загрузка <code class="num">A[r·n+k]</code>', 'загрузка <code class="num">B[k·n+c]</code>', 'запись <code class="num">C[r·n+c]</code>'],
    [['16 строк, по 2 потока на адрес', '2 соседних адреса', '16 строк × 2 столбца'], ['2 адреса, по 16 потоков на каждый', '16 соседних адресов', '2 строки × 16 столбцов']]],
  cC: (a, b) => `За шаг k варп тянет ${a} ${pl(a, 'сектор', 'сектора', 'секторов')} в наивном ядре и ${b} — в коалесцированном. C записывается один раз в конце, но в наивном ядре и эта запись разбросана.`,
  bytes: 'Б',
  tKV: ['потоков в блоке', 'разделяемой памяти на блок', 'загрузок из глобальной памяти на FMA', 'трафик DRAM без кэшей, n = 2048', 'нижняя граница времени при 616 ГБ/с'],
  tOk: (t) => `T = ${t} помещается. Потоков в блоке не больше 1024, и оба тайла помещаются в разделяемую память блока. Трафик в T раз меньше, чем у наивного ядра.`,
  tBadT: (t, n) => `T = ${t} не помещается, потому что в блоке нужно ${nf(n)} ${pl(n, 'поток', 'потока', 'потоков')}, а предел — 1024. Чтобы расти дальше, поток должен считать больше одного элемента C. Об этом следующий раздел.`,
  tBadS: (t) => `При T = ${t} тайлы не помещаются в разделяемую память блока.`,
  oKV: ['FMA на шаг k', 'чтений разделяемой памяти на шаг k', 'чтений разделяемой памяти на FMA', 'регистров под аккумуляторы', 'потоков на тайл 64 × 64'],
  oA: 'A: столбец, TM чисел', oB: 'B: строка, TM чисел', oC: 'C: TM × TM аккумуляторов',
  rL: 'ГФЛОП/с, n = 2048', names: {naive: 'наивное', coalesced: 'коалесцированное', smem_tiles: 'тайлы в разделяемой памяти', register_tiles: 'регистровые тайлы', cublas: 'cuBLAS'},
  rKV: ['коалесцированное быстрее наивного', 'регистровые тайлы быстрее наивного', 'регистровые тайлы от cuBLAS', 'cuBLAS от паспортного пика FP32'],
  rT: link => `cuBLAS выше паспортного пика, рассчитанного на номинальную частоту Boost (см. ${link}).`, ch9: 'главу 9',
  rE: (c, pk) => `Строка проверки в записи: ${c}. Наибольшее отклонение от cuBLAS у всех ядер — ${pk}.`,
  zero: 'ровно ноль', nonzero: v => v,
  wc: {nb: '// соседние потоки: соседние строки', nc: '// соседние потоки: соседние столбцы', bt: 'тайл блока', ks: 'шаг по k', tt: 'тайл потока', acc: '// результаты этого потока, в регистрах', ta: '// тайл A -> разделяемая память', tb: '// тайл B -> разделяемая память'},
  fL: 'Roofline: скорость из записи против интенсивности, посчитанной по коду',
  fX: 'ФЛОП на байт из DRAM (по коду, без кэшей)', fPk: 'пик FP32 ≈ 13,4 ТФЛОП/с', fBw: '616 ГБ/с', fCb: 'cuBLAS',
  fT: (link, ridge, feed, got) => `Roofline (${link}) ограничивает ядро по его интенсивности. Левее точки излома, около ${ridge} ФЛОП на байт, где наклонная крыша пересекает пик FP32, предел задаёт DRAM. Здесь интенсивность посчитана по коду, как будто каждая загрузка идёт в DRAM. Точки наивных ядер лежат выше крыши памяти. Значит, часть повторных чтений обслужили L1 и L2, и настоящая интенсивность этих ядер правее. Регистровые тайлы стоят на 16 ФЛОП на байт, левее точки излома. При такой интенсивности DRAM могла бы питать около ${feed} ГФЛОП/с, а ядро даёт ${got}, поэтому ограничивает его не DRAM. Предел лежит внутри SM, где загрузки из разделяемой памяти и слоты выдачи питают FMA (см. раздел о регистровых тайлах).`, ch9s: 'глава 9',
  v: ['Наивное, по строкам', 'Наивное, по столбцам', 'Тайлы 16 × 16', 'Регистры 4 × 4', 'Регистры 8 × 8'],
  run: 'Запустить замер', measuring: (v, i, n) => `<b>Идёт замер:</b> ${v}, ${i} из ${n}…`,
  done: n => `<b>Готово.</b> Замер сделан на ${n}. ${G.persist ? 'Результат сохранён в этом браузере.' : 'Результат хранится, пока вы не уйдёте с этой страницы.'}`, broke: '<b>Запуск прервался</b> из-за ошибки. Сообщение браузера: ',
  liveL: (n, N) => `Ваша видеокарта: ${n}, n = ${N}, ГФЛОП/с`, modelL: 'Для масштаба: запись CUDA на RTX 2080 Ti, ГФЛОП/с — не ваша видеокарта',
  ok: 'проверено', bad: 'ошибка в результате',
  bKV: ['ГФЛОП/с, лучшая версия', 'быстрее версии 1', 'проверка'],
  bT: (b, x) => `Лучшая версия: ${b}. Порядок шагов обычно тот же, что в записи CUDA, но браузер добавляет свои проверки границ, а WGSL не даёт ни векторных загрузок из разделяемой памяти, ни тензорных ядер.`,
  allOk: 'все верны', someBad: 'есть ошибки',
} : {
  kn: ['Naive', 'Coalesced', 'Shared-memory tiles', 'Register tiles'],
  step: 'Step', play: 'Play', pause: 'Pause', reset: 'Reset', wait: 'once you answer the Predict below',
  kv: ['GFLOP/s', 'threads per block', 'elements of C per thread', 'global loads per FMA', 'shared loads per FMA', 'sectors per warp load, A · B'],
  hT: [
    (k, n) => `A thread computes one element of C. At k = ${k} of ${n} every thread reads one number of A and one of B from global memory by itself. Neighbouring threads take neighbouring rows of C, so a warp is a 16 × 2 column, and its load of A touches 16 rows.`,
    (k, n) => `These are the same lines with i and j swapped. A warp is a 2 × 16 strip that reads two numbers of A, shared by all its threads, and 16 neighbouring numbers of B. At k = ${k} of ${n} each thread again makes two global loads.`,
    (k, n) => `A 32 × 32 block copies a tile of A and a tile of B (one number per thread) into shared memory, waits at the barrier and does 32 multiply-adds from there. Now k = ${k} of ${n}, and every number fetched from global memory serves 32 threads.`,
    (k, n) => `A 64 × 64 block of 256 threads walks k in steps of 16. Each thread computes a 4 × 4 patch. At each k it takes 4 numbers of A and 4 of B into registers and does 16 multiply-adds. Now k = ${k} of ${n}.`],
  axA: 'A: block rows × k', axB: 'B: k × block columns', axC: w => `C, top-left ${w} × ${w}`, kAt: (k, n) => `k = ${k} of ${n}`,
  cK: ['Naive', 'Coalesced'],
  cRows: [['load <code class="num">A[r·n+k]</code>', 'load <code class="num">B[k·n+c]</code>', 'store <code class="num">C[r·n+c]</code>'],
    [['16 rows, 2 threads per address', '2 neighbouring addresses', '16 rows × 2 columns'], ['2 addresses, 16 threads on each', '16 neighbouring addresses', '2 rows × 16 columns']]],
  cC: (a, b) => `Per step of k a warp pulls ${a} sectors in the naive kernel and ${b} in the coalesced one. C is stored once at the end, and in the naive kernel that store is scattered too.`,
  bytes: 'B',
  tKV: ['threads per block', 'shared memory per block', 'global loads per FMA', 'DRAM traffic without caches, n = 2048', 'time bound at 616 GB/s'],
  tOk: t => `T = ${t} fits. The block has at most 1024 threads, and the two tiles fit in its shared memory. Traffic is T times smaller than in the naive kernel.`,
  tBadT: (t, n) => `T = ${t} does not fit, because it needs ${n} threads per block and the limit is 1024. To grow further, a thread must compute more than one element of C, which the next section does.`,
  tBadS: t => `At T = ${t} the tiles do not fit in the block's shared memory.`,
  oKV: ['FMAs per step of k', 'shared loads per step of k', 'shared loads per FMA', 'accumulator registers', 'threads per 64 × 64 tile'],
  oA: 'A: a column, TM numbers', oB: 'B: a row, TM numbers', oC: 'C: TM × TM accumulators',
  rL: 'GFLOP/s, n = 2048', names: {naive: 'naive', coalesced: 'coalesced', smem_tiles: 'shared tiles', register_tiles: 'register tiles', cublas: 'cuBLAS'},
  rKV: ['coalesced over naive', 'register tiles over naive', 'register tiles of cuBLAS', 'cuBLAS of the documented FP32 peak'],
  rT: link => `cuBLAS is above the documented peak, which assumes the rated boost clock (see ${link}).`, ch9: 'chapter 9',
  rE: (c, pk) => `The record's check line: ${c}. The largest difference from cuBLAS, for every kernel: ${pk}.`,
  zero: 'exactly zero', nonzero: v => v,
  wc: {nb: '// neighbouring threads: neighbouring rows', nc: '// neighbouring threads: neighbouring columns', bt: 'block tile', ks: 'k step', tt: 'thread tile', acc: "// this thread's results, in registers", ta: '// tile of A -> shared', tb: '// tile of B -> shared'},
  fL: 'Roofline: recorded speed against intensity counted from the code',
  fX: 'FLOP per DRAM byte (from the code, no caches)', fPk: 'FP32 peak ≈ 13.4 TFLOP/s', fBw: '616 GB/s', fCb: 'cuBLAS',
  fT: (link, ridge, feed, got) => `A roofline (${link}) bounds a kernel by its intensity. Left of the ridge point, at about ${ridge} FLOP per byte, where 616 GB/s × intensity meets the FP32 peak, DRAM sets the limit. Here intensity is counted from the code as if every load went to DRAM. The naive kernels sit above the memory roof, so L1 and L2 served part of the repeated reads and their real intensity lies further right. The register tiles sit at 16 FLOP per byte, left of the ridge. At that intensity DRAM could still feed about ${feed} GFLOP/s, and the kernel reaches ${got}, so DRAM is not what limits it. The limit lies inside the SM, where shared-memory loads and issue slots feed the FMAs (see the register-tile section).`, ch9s: 'chapter 9',
  v: ['Naive, by rows', 'Naive, by columns', 'Tiles 16 × 16', 'Registers 4 × 4', 'Registers 8 × 8'],
  run: 'Run the measurement', measuring: (v, i, n) => `<b>Measuring:</b> ${v}, ${i} of ${n}…`,
  done: n => `<b>Done.</b> Measured on ${n}. ${G.persist ? 'The result is saved in this browser.' : 'The result is kept until you leave this page.'}`, broke: '<b>The run stopped</b> because of an error. The browser\'s message: ',
  liveL: (n, N) => `Your GPU: ${n}, n = ${N}, GFLOP/s`, modelL: 'For scale: the CUDA record on an RTX 2080 Ti, GFLOP/s, not your GPU',
  ok: 'checked', bad: 'wrong result',
  bKV: ['GFLOP/s, best version', 'faster than version 1', 'check'],
  bT: b => `Best version: ${b}. The order of the steps is usually the same as in the CUDA record, but the browser adds its own bounds checks, and WGSL has neither vector loads from shared memory nor tensor cores.`,
  allOk: 'all correct', someBad: 'errors found',
};

/* ---------- hero: tiling explorer ---------- */
const N = 2048;
const KS = [
  {win: 64, bm: 16, bk: 1, o: 16, thr: 256, ept: 1, gl: 2, sh: 0, sec: '16 · 1', ai: .25, rec: 'naive',
   cells: t => [[t % 16, t >> 4]]},
  {win: 64, bm: 16, bk: 1, o: 16, thr: 256, ept: 1, gl: 2, sh: 0, sec: '2 · 2', ai: .25, rec: 'coalesced',
   cells: t => [[t >> 4, t % 16]]},
  {win: 128, bm: 32, bk: 32, o: 32, thr: 1024, ept: 1, gl: 1 / 16, sh: 2, sec: '4 · 4', ai: 8, rec: 'smem_tiles',
   cells: t => [[t >> 5, t % 32]]},
  {win: 256, bm: 64, bk: 16, o: 64, thr: 256, ept: 16, gl: 1 / 32, sh: .5, sec: '4 · 4', ai: 16, rec: 'register_tiles',
   cells: t => { const tx = t % 16, ty = t >> 4, o = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o.push([ty * 4 + i, tx * 4 + j]); return o; }},
];
const recRows = () => rec(PROG, 'kernels') || [];
const recOf = name => recRows().find(r => r.kernel === name);
const H = {i: 0, s: 0, tm: null};
const frac = v => v >= 1 ? nf(v) : v === 0 ? '0' : '1/' + nf(1 / v);
function drawHero() {
  const k = KS[H.i], svg = $('hG'), W = svg.clientWidth; if (!W) return;
  const WIN = k.win;
  const tot = 2 * WIN + 10, cs = W / tot, X0 = (WIN + 10) * cs, Y0 = X0;
  const kx = c => c * cs, rect = (x, y, w, h, f, extra = '') => `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${Math.max(w, .8).toFixed(2)}" height="${Math.max(h, .8).toFixed(2)}" fill="${f}" ${extra}/>`;
  const steps = WIN / k.bk, s = Math.min(H.s, steps - 1), k0 = s * k.bk;
  let g = '';
  // panels
  g += rect(0, Y0, WIN * cs, WIN * cs, 'var(--off)') + rect(X0, 0, WIN * cs, WIN * cs, 'var(--off)') + rect(X0, Y0, WIN * cs, WIN * cs, 'var(--s1)', 'stroke="var(--ln)"');
  // block grid on C
  for (let v = k.bm; v < WIN; v += k.bm) g += `<line x1="${X0}" x2="${X0 + WIN * cs}" y1="${Y0 + v * cs}" y2="${Y0 + v * cs}" stroke="var(--te)" stroke-opacity=".35" stroke-width=".8"/><line y1="${Y0}" y2="${Y0 + WIN * cs}" x1="${X0 + v * cs}" x2="${X0 + v * cs}" stroke="var(--te)" stroke-opacity=".35" stroke-width=".8"/>`;
  const o = k.o, bm = k.bm;
  // block bands in A and B
  g += rect(0, Y0 + o * cs, WIN * cs, bm * cs, 'color-mix(in srgb,var(--te) 18%,var(--off))');
  g += rect(X0 + o * cs, 0, bm * cs, WIN * cs, 'color-mix(in srgb,var(--te) 18%,var(--off))');
  // the slice loaded at this step
  g += rect(kx(k0), Y0 + o * cs, k.bk * cs, bm * cs, 'var(--au)');
  g += rect(X0 + o * cs, k0 * cs, bm * cs, k.bk * cs, 'var(--au)');
  // block tile in C
  g += rect(X0 + o * cs, Y0 + o * cs, bm * cs, bm * cs, 'color-mix(in srgb,var(--te) 22%,var(--s2))', 'stroke="var(--te)" stroke-width="1.5"');
  // warp and thread
  for (let t = 0; t < 32; t++) k.cells(t).forEach(([r, c]) => { g += rect(X0 + (o + c) * cs, Y0 + (o + r) * cs, cs, cs, 'var(--cu)'); });
  const th = k.cells(0), rows = [...new Set(th.map(p => p[0]))], cols = [...new Set(th.map(p => p[1]))];
  th.forEach(([r, c]) => { g += rect(X0 + (o + c) * cs, Y0 + (o + r) * cs, cs, cs, 'var(--vi)'); });
  rows.forEach(r => { g += rect(kx(k0), Y0 + (o + r) * cs, k.bk * cs, cs, 'var(--vi)'); });
  cols.forEach(c => { g += rect(X0 + (o + c) * cs, k0 * cs, cs, k.bk * cs, 'var(--vi)'); });
  // labels
  const fs = 13;
  g += `<text x="2" y="${Y0 - 6}" style="font-size:${fs}px;fill:var(--mut)">${esc(S_.axA)}</text>`;
  g += `<text x="${X0 - 6}" y="${fs + 2}" text-anchor="end" style="font-size:${fs}px;fill:var(--mut)">${esc(S_.axB)}</text>`;
  g += `<text x="${X0 + 4}" y="${Y0 + WIN * cs - 6}" style="font-size:${fs}px;fill:var(--mut)">${esc(S_.axC(WIN))}</text>`;
  g += `<text x="${X0 - 6}" y="${Y0 / 2 + 6}" text-anchor="end" class="ax" style="font-size:${fs + 2}px;fill:var(--ink)">${esc(S_.kAt(k0, N))}</text>`;
  svg.innerHTML = g;
  $('hT').textContent = S_.hT[H.i](nf(k0), nf(N));
}
function drawHeroKV() {
  const k = KS[H.i], r = recOf(k.rec);
  /* the recorded speed answers the Predict below, so it waits for that answer */
  const shown = G.answered('p-swap');
  const items = [[r && shown ? nf(r.gflops) : '—', `<span class="tag rec">${G.t('recorded')}</span> ${S_.kv[0]}${shown ? '' : ', ' + S_.wait}`],
    [nf(k.thr), S_.kv[1]], [nf(k.ept), S_.kv[2]], [frac(k.gl), S_.kv[3]], [frac(k.sh), S_.kv[4]], [k.sec, S_.kv[5]]];
  $('hKV').innerHTML = items.map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
}
const hStop = () => { clearInterval(H.tm); H.tm = null; $('hP').textContent = S_.play; };
$('hS').textContent = S_.step; $('hP').textContent = S_.play; $('hR').textContent = S_.reset;
const hSteps = () => KS[H.i].win / KS[H.i].bk;
$('hS').addEventListener('click', () => { hStop(); H.s = (H.s + 1) % hSteps(); drawHero(); });
$('hR').addEventListener('click', () => { hStop(); H.s = 0; drawHero(); });
$('hP').addEventListener('click', () => {
  if (H.tm) { hStop(); return; }
  if (H.s >= hSteps() - 1) H.s = 0;
  if (RM) { H.s = hSteps() - 1; drawHero(); return; }
  $('hP').textContent = S_.pause;
  const dt = KS[H.i].bk === 1 ? 45 : 650;
  H.tm = setInterval(() => { H.s++; drawHero(); if (H.s >= hSteps() - 1) hStop(); }, dt);
});
seg($('hK'), S_.kn, 0, i => { hStop(); H.i = i; H.s = 0; drawHeroKV(); drawHero(); });
safe(drawHeroKV);
document.addEventListener('predicted', e => { if (e.detail === 'p-swap') safe(drawHeroKV); });
new ResizeObserver(() => safe(drawHero)).observe($('hF'));

/* ---------- predict answers ---------- */
safe(() => {
  const n = recOf('naive'), c = recOf('coalesced');
  if (!n || !c) return;
  $('pKV').innerHTML = [[nf(n.ms, 1) + (RU ? ' мс' : ' ms'), S_.names.naive], [nf(c.ms, 1) + (RU ? ' мс' : ' ms'), S_.names.coalesced], ['×' + nf(n.ms / c.ms, 1), RU ? 'разница' : 'ratio']].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  $('pS1').textContent = RU ? `В записи коалесцированное ядро быстрее в ${nf(n.ms / c.ms, 1)} раза.` : `In the record the coalesced kernel is ${nf(n.ms / c.ms, 1)} times faster.`;
  const mx = Math.max(...recRows().map(r => r.max_err));
  $('pS2').textContent = mx === 0 ? (RU ? 'В записи max_err против cuBLAS равен нулю у всех пяти строк, поэтому и четыре ядра совпадают друг с другом.' : 'In the record max_err against cuBLAS is zero in all five rows, so the four kernels also agree with each other.') : (RU ? `В записи наибольшее max_err — ${mx.toExponential(2)}.` : `In the record the largest max_err is ${mx.toExponential(2)}.`);
});

/* ---------- warp sector table ---------- */
const CT = [[[16, 64, 512], [1, 8, 32], [16, 128, 512]], [[2, 8, 64], [2, 64, 64], [4, 128, 128]]];
function drawCoal(i) {
  $('cT').innerHTML = CT[i].map((r, j) => `<tr><td data-l="${RU ? 'доступ' : 'access'}">${S_.cRows[0][j]}</td><td data-l="${RU ? 'адреса' : 'addresses'}">${esc(S_.cRows[1][i][j])}</td><td class="n" data-l="${RU ? 'секторы' : 'sectors'}">${r[0]}</td><td class="n" data-l="${RU ? 'байт' : 'bytes'}">${r[1]} / ${r[2]} ${S_.bytes}</td></tr>`).join('');
  $('cC').textContent = S_.cC(CT[0][0][0] + CT[0][1][0], CT[1][0][0] + CT[1][1][0]);
}
seg($('cK'), S_.cK, 0, drawCoal);
safe(() => drawCoal(0));

/* ---------- shared tile calculator ---------- */
const TS = [4, 8, 16, 32, 64];
function drawTile() {
  const T = TS[+$('tT').value], meta = recMeta(PROG) || {}, lim = +meta.smem_per_block || 49152;
  const thr = T * T, sm = 2 * T * T * 4, traffic = 2 * N ** 3 * 4 / T;
  $('tTv').textContent = T + ' × ' + T; $('tT').setAttribute('aria-valuetext', T + ' × ' + T);
  $('tKV').innerHTML = [[nf(thr), S_.tKV[0], thr > 1024], [nf(sm / 1024, sm < 1024 ? 1 : 0) + (RU ? ' КиБ' : ' KiB'), S_.tKV[1] + (RU ? ` (≤ ${nf(lim / 1024)} КиБ статически, 64 КиБ динамически по запросу)` : ` (≤ ${nf(lim / 1024)} KiB static, 64 KiB dynamic with opt-in)`), sm > lim], ['1/' + nf(T / 2), S_.tKV[2]], [nf(traffic / 1e9, 1) + (RU ? ' ГБ' : ' GB'), S_.tKV[3]], [nf(traffic / BW / 1e6, 1) + (RU ? ' мс' : ' ms'), S_.tKV[4]]]
    .map(a => `<div><b class="${a[2] ? 'bad' : ''}">${a[0]}</b>${a[1]}</div>`).join('');
  $('tC').textContent = thr > 1024 ? S_.tBadT(T, thr) : sm > lim ? S_.tBadS(T) : S_.tOk(T);
}
$('tT').addEventListener('input', drawTile);
safe(drawTile);

/* ---------- register tile: outer product ---------- */
const TMS = [1, 2, 4, 8];
function drawOuter() {
  const TM = TMS[+$('oT').value], svg = $('oG'), W = svg.clientWidth, Hh = svg.clientHeight; if (!W || !Hh) return;
  $('oTv').textContent = TM + ' × ' + TM; $('oT').setAttribute('aria-valuetext', TM + ' × ' + TM);
  const cs = Math.min(34, (Math.min(W, Hh) - 70) / (TM + 1.6)), gx = (W - (TM + 1.4) * cs) / 2, gy = 34;
  let g = '';
  const cx = gx + 1.4 * cs, cy = gy + 1.4 * cs;
  for (let i = 0; i < TM; i++) {
    g += `<rect x="${gx}" y="${cy + i * cs}" width="${cs - 3}" height="${cs - 3}" rx="2" fill="var(--au)"><title>a[${i}]</title></rect>`;
    g += `<rect x="${cx + i * cs}" y="${gy}" width="${cs - 3}" height="${cs - 3}" rx="2" fill="var(--au)"><title>b[${i}]</title></rect>`;
    for (let j = 0; j < TM; j++) g += `<rect x="${cx + j * cs}" y="${cy + i * cs}" width="${cs - 3}" height="${cs - 3}" rx="2" fill="color-mix(in srgb,var(--cu) 70%,var(--s2))"><title>acc[${i}][${j}] += a[${i}] · b[${j}]</title></rect>`;
  }
  g += `<text x="${gx}" y="${gy - 12}" style="font-size:13px;fill:var(--mut)">${esc(S_.oB)}</text>`;
  g += `<text x="${gx}" y="${cy + TM * cs + 18}" style="font-size:13px;fill:var(--mut)">${esc(S_.oA)}</text><text x="${gx}" y="${cy + TM * cs + 34}" style="font-size:13px;fill:var(--mut)">${esc(S_.oC)}</text>`;
  svg.innerHTML = g;
  $('oKV').innerHTML = [[nf(TM * TM), S_.oKV[0]], [nf(2 * TM), S_.oKV[1]], [TM === 1 ? '2' : '1/' + nf(TM / 2), S_.oKV[2]], [nf(TM * TM), S_.oKV[3]], [nf(4096 / TM / TM), S_.oKV[4]]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
}
$('oT').addEventListener('input', () => safe(drawOuter));
new ResizeObserver(() => safe(drawOuter)).observe($('oF'));

/* ---------- recorded run ---------- */
safe(() => {
  const r = recRows(), meta = recMeta(PROG);
  if (!r.length) return;
  bars($('rB'), r.map(p => ({label: esc(S_.names[p.kernel] || p.kernel), value: p.gflops, cls: p.kernel === 'cublas' ? 'lo' : '', text: nf(p.gflops)})));
  $('rL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> ${S_.rL} · ${esc(meta.device)}`;
  const g = k => recOf(k).gflops, mx = Math.max(...r.map(p => p.max_err));
  $('rKV').innerHTML = [['×' + nf(g('coalesced') / g('naive'), 1), S_.rKV[0]], ['×' + nf(g('register_tiles') / g('naive'), 0), S_.rKV[1]], [nf(g('register_tiles') / g('cublas') * 100) + '%', S_.rKV[2]], [nf(g('cublas') / PEAK * 100) + '%', S_.rKV[3]]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  $('rT').innerHTML = S_.rT(`<a href="profiling.html#roofline">${S_.ch9}</a>`);
  $('rE').textContent = S_.rE(meta.check || '—', mx === 0 ? S_.zero : mx.toExponential(2));
});
function drawRoof() {
  const s = $('rG'), W = s.clientWidth, Hh = s.clientHeight, r = recRows(); if (!W || !Hh || !r.length) return;
  const ml = 52, mr = 14, mt = 14, mb = S_.fX.length * 7.4 > W - 8 ? 54 : 40, pw = W - ml - mr, ph = Hh - mt - mb;
  const x0 = Math.log2(1 / 16), x1 = Math.log2(64), y0 = 1, y1 = Math.log10(30000);
  const X = v => ml + (Math.log2(v) - x0) / (x1 - x0) * pw, Y = v => mt + ph - (Math.log10(v) - y0) / (y1 - y0) * ph;
  let g = '';
  // narrow: 1/16 (start-anchored) would run into 1/4, so 1/4 keeps its grid line but loses its label
  const thin = (X(.25) - X(1 / 16)) < 56;
  [1 / 16, .25, 1, 4, 16, 64].forEach(v => { g += `<line x1="${X(v)}" x2="${X(v)}" y1="${mt}" y2="${mt + ph}" stroke="var(--ln)"/>` + (thin && v === .25 ? '' : `<text class="ax" x="${X(v)}" y="${mt + ph + 16}" text-anchor="${v === 1 / 16 ? 'start' : 'middle'}">${v < 1 ? '1/' + 1 / v : v}</text>`); });
  [10, 100, 1000, 10000].forEach(v => { g += `<line x1="${ml}" x2="${ml + pw}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)"/><text class="ax" x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end">${v >= 1000 ? nf(v / 1000) + (RU ? ' Т' : 'T') : v}</text>`; });
  const pts = []; for (let k = 0; k <= 80; k++) { const v = 2 ** (x0 + (x1 - x0) * k / 80); pts.push(X(v).toFixed(1) + ',' + Y(Math.min(PEAK, v * BW)).toFixed(1)); }
  g += `<polyline points="${pts.join(' ')}" fill="none" stroke="var(--au)" stroke-width="2.5" stroke-dasharray="7 4"/>`;
  // the peak label sits at the left, under the flat roof, where no kernel point is
  g += `<text class="lb" x="${ml + 6}" y="${Y(PEAK) + 18}" text-anchor="start" style="font-size:13px;fill:var(--mut)">${esc(S_.fPk)}</text>`;
  g += `<text class="lb" x="${X(.5) + 8}" y="${Y(.5 * BW) + 16}" style="font-size:13px;fill:var(--mut)" text-anchor="start">${esc(S_.fBw)}</text>`;
  const cb = recOf('cublas');
  if (cb) g += `<line x1="${ml}" x2="${ml + pw}" y1="${Y(cb.gflops)}" y2="${Y(cb.gflops)}" stroke="var(--te)" stroke-width="2"/><text class="lb" x="${ml + 6}" y="${Y(cb.gflops) - 6}" style="font-size:13px;fill:var(--te)">${esc(S_.fCb)} ${nf(cb.gflops)}</text>`;
  KS.forEach((k, i) => {
    const p = recOf(k.rec); if (!p) return;
    // a label that would run past the right edge goes to the left of its point
    const nm = S_.names[k.rec], fits = X(k.ai) + 12 + nm.length * 7.4 <= W - 2, left = i === 0 || !fits;
    const dx = i === 1 ? 14 : left ? -14 : 12, dy = 4;
    g += `<circle cx="${X(k.ai) + (i < 2 ? (i ? 4 : -4) : 0)}" cy="${Y(p.gflops)}" r="6" fill="var(--cu)" stroke="var(--s2)" stroke-width="2"><title>${esc(nm)}: ${nf(p.gflops)} ${RU ? 'ГФЛОП/с' : 'GFLOP/s'}</title></circle><text class="lb" x="${X(k.ai) + dx}" y="${Y(p.gflops) + dy}" text-anchor="${left ? 'end' : 'start'}" style="font-size:13px">${esc(nm)}</text>`;
  });
  // the axis title breaks before its parenthesis when the chart is narrow
  const fx = S_.fX, br = fx.indexOf(' ('), two = br > 0 && fx.length * 7.4 > W - 8;
  g += two ? `<text x="${W / 2}" y="${Hh - 20}" text-anchor="middle" style="font-size:13px;fill:var(--mut)">${esc(fx.slice(0, br))}</text><text x="${W / 2}" y="${Hh - 4}" text-anchor="middle" style="font-size:13px;fill:var(--mut)">${esc(fx.slice(br + 1))}</text>`
    : `<text x="${ml + pw / 2}" y="${Hh - 6}" text-anchor="middle" style="font-size:13px;fill:var(--mut)">${esc(fx)}</text>`;
  s.innerHTML = g;
}
safe(() => {
  $('fL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> <span class="tag mod">${G.t('model')}</span> ${S_.fL}`;
  const rt = recOf('register_tiles');
  $('fT').innerHTML = S_.fT(`<a href="profiling.html#roofline">${S_.ch9s}</a>`, nf(PEAK / BW, 1), nf(16 * BW), rt ? nf(rt.gflops) : '—');
});
new ResizeObserver(() => safe(drawRoof)).observe($('rF'));

/* ---------- live bench ---------- */
const HDR = `struct P { n: u32, p1: u32, p2: u32, p3: u32 }
@group(0) @binding(0) var<storage, read> A: array<f32>;
@group(0) @binding(1) var<storage, read> B: array<f32>;
@group(0) @binding(2) var<storage, read_write> C: array<f32>;
@group(0) @binding(3) var<uniform> p: P;
`;
const naive = rows => `${HDR}
@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) g: vec3u) {
  let r = ${rows ? 'g.x;   ' + S_.wc.nb : 'g.y;'}
  let c = ${rows ? 'g.y;' : 'g.x;   ' + S_.wc.nc}
  var acc = 0.0;
  for (var k = 0u; k < p.n; k++) {
    acc = fma(A[r * p.n + k], B[k * p.n + c], acc);
  }
  C[r * p.n + c] = acc;
}`;
function tmpl(BM, BN, BK, TM, TN) {
  const WX = BN / TN, WY = BM / TM;
  return `${HDR}
// ${S_.wc.bt} ${BM} x ${BN}, ${S_.wc.ks} ${BK}, ${S_.wc.tt} ${TM} x ${TN}
var<workgroup> As: array<f32, ${BM * BK}>;      // As[m * ${BK} + k]
var<workgroup> Bs: array<f32, ${BK * BN}>;      // Bs[k * ${BN} + c]

@compute @workgroup_size(256)
fn main(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let tc = t % ${WX}u;
  let tr = t / ${WX}u;
  let bm = wg.y * ${BM}u;
  let bn = wg.x * ${BN}u;
  var acc: array<f32, ${TM * TN}>;             ${S_.wc.acc}
  var ra: array<f32, ${TM}>;
  var rb: array<f32, ${TN}>;
  for (var k0 = 0u; k0 < p.n; k0 += ${BK}u) {
    for (var i = t; i < ${BM * BK}u; i += 256u) {     ${S_.wc.ta}
      As[i] = A[(bm + i / ${BK}u) * p.n + k0 + i % ${BK}u];
    }
    for (var i = t; i < ${BK * BN}u; i += 256u) {     ${S_.wc.tb}
      Bs[i] = B[(k0 + i / ${BN}u) * p.n + bn + i % ${BN}u];
    }
    workgroupBarrier();
    for (var k = 0u; k < ${BK}u; k++) {
      for (var m = 0u; m < ${TM}u; m++) { ra[m] = As[(tr + m * ${WY}u) * ${BK}u + k]; }
      for (var c = 0u; c < ${TN}u; c++) { rb[c] = Bs[k * ${BN}u + tc + c * ${WX}u]; }
      for (var m = 0u; m < ${TM}u; m++) {
        for (var c = 0u; c < ${TN}u; c++) {
          acc[m * ${TN}u + c] = fma(ra[m], rb[c], acc[m * ${TN}u + c]);
        }
      }
    }
    workgroupBarrier();
  }
  for (var m = 0u; m < ${TM}u; m++) {
    for (var c = 0u; c < ${TN}u; c++) {
      C[(bm + tr + m * ${WY}u) * p.n + bn + tc + c * ${WX}u] = acc[m * ${TN}u + c];
    }
  }
}`;
}
const V = [
  {code: naive(1), disp: n => [n / 16, n / 16], rec: 'naive'},
  {code: naive(0), disp: n => [n / 16, n / 16], rec: 'coalesced'},
  {code: tmpl(16, 16, 16, 1, 1), disp: n => [n / 16, n / 16], rec: 'smem_tiles'},
  {code: tmpl(64, 64, 16, 4, 4), disp: n => [n / 64, n / 64], rec: 'register_tiles'},
  {code: tmpl(128, 128, 8, 8, 8), disp: n => [n / 128, n / 128], rec: null},
];
const NS = [512, 1024, 2048];
const B = {n: 1, g: null, res: store('matmul.res'), busy: false};
seg($('bN'), NS.map(String), B.n, i => { B.n = i; });
$('bK').dataset.hl = 'wgsl';
seg($('bV'), S_.v.map(esc), 3, i => { $('bK').textContent = V[i].code; });
$('bK').textContent = V[3].code;
function drawBench() {
  const mine = B.res && B.res.pts;
  const pts = mine ? B.res.pts : V.map(v => { const r = v.rec && recOf(v.rec); return {g: r ? r.gflops : 0, ok: null}; });
  $('bL').innerHTML = mine ? `<span class="tag live">${G.t('live')}</span> ${S_.liveL(esc(B.res.name), B.res.n)}` : `<span class="tag rec">${G.t('recorded')}</span> ${S_.modelL}`;
  bars($('bB'), pts.map((p, i) => ({label: esc(S_.v[i]), value: p.g || 0, cls: mine ? (p.ok === false ? '' : 'lo') : 'md', text: p.g ? nf(p.g, p.g < 10 ? 1 : 0) + (p.ok === false ? ' ✗' : '') : '—'})));
  if (!mine) { $('bKV').innerHTML = ''; $('bT').textContent = ''; return; }
  const best = Math.max(...pts.map(p => p.g || 0)), bi = pts.findIndex(p => p.g === best);
  const allOk = pts.every(p => p.ok !== false);
  $('bKV').innerHTML = [[nf(best, best < 10 ? 1 : 0), S_.bKV[0]], ['×' + nf(best / (pts[0].g || 1), 0), S_.bKV[1]], [allOk ? S_.allOk : S_.someBad, S_.bKV[2]]].map(a => `<div><b class="${a[0] === S_.someBad ? 'bad' : ''}" style="${typeof a[0] === 'string' && a[0].length > 8 ? 'font-size:18px' : ''}">${a[0]}</b>${a[1]}</div>`).join('');
  $('bT').textContent = S_.bT(S_.v[bi]);
}
async function initBench() {
  const g = await gpu($('bSt'));
  if (!g) return;
  const inf = g.info;
  B.g = {...g, short: inf.description || inf.vendor || g.name};
  $('bRun').disabled = false;
}
function fillRand(a, seed) { let s = seed >>> 0 || 1; for (let i = 0; i < a.length; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; a[i] = ((s >>> 0) % 2000) / 1000 - 1; } }
async function runBench() {
  if (!B.g || B.busy) return;
  B.busy = true; $('bRun').setAttribute('aria-disabled', 'true');
  const {dev} = B.g, n = NS[B.n], nn = n * n;
  const hA = new Float32Array(nn), hB = new Float32Array(nn); fillRand(hA, 21); fillRand(hB, 37);
  const mk = (src, extra) => { const b = dev.createBuffer({size: nn * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST | (extra || 0), mappedAtCreation: !!src}); if (src) { new Float32Array(b.getMappedRange()).set(src); b.unmap(); } return b; };
  const a = mk(hA), b = mk(hB), c = mk(null);
  const ub = dev.createBuffer({size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
  dev.queue.writeBuffer(ub, 0, new Uint32Array([n, 0, 0, 0]));
  const rd = dev.createBuffer({size: nn * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST});
  const pts = V.map(() => ({g: 0, ok: null}));
  try {
    for (let i = 0; i < V.length; i++) {
      $('bSt').innerHTML = S_.measuring(esc(S_.v[i]), i + 1, V.length);
      dev.pushErrorScope('validation');
      const pipe = await dev.createComputePipelineAsync({layout: 'auto', compute: {module: dev.createShaderModule({code: V[i].code}), entryPoint: 'main'}});
      const bg = dev.createBindGroup({layout: pipe.getBindGroupLayout(0), entries: [a, b, c, ub].map((x, j) => ({binding: j, resource: {buffer: x}}))});
      const er = await dev.popErrorScope(); if (er) throw new Error(er.message);
      dev.queue.writeBuffer(c, 0, new Float32Array(nn));
      const t = await timeIt(dev, pass(pipe, bg, V[i].disp(n)));
      const enc = dev.createCommandEncoder(); enc.copyBufferToBuffer(c, 0, rd, 0, nn * 4); dev.queue.submit([enc.finish()]);
      await rd.mapAsync(GPUMapMode.READ); const out = new Float32Array(rd.getMappedRange().slice(0)); rd.unmap();
      let ok = true;
      for (let s = 0; s < 64 && ok; s++) { const r = (s * 997) % n, cc = (s * 389 + 7) % n; let ref = 0; for (let k = 0; k < n; k++) ref += hA[r * n + k] * hB[k * n + cc]; if (!(Math.abs(out[r * n + cc] - ref) <= 1e-3 * Math.sqrt(n))) ok = false; }
      pts[i] = {g: 2 * n ** 3 / t / 1e9, ok};
      $('bPr').style.width = ((i + 1) / V.length * 100) + '%';
      B.res = {pts: pts.slice(), name: B.g.short, n}; drawBench();
    }
    store('matmul.res', B.res);
    $('bSt').innerHTML = S_.done(esc(B.g.short));
  } catch (e) { $('bSt').innerHTML = S_.broke + esc(e.message || e); }
  [a, b, c, ub, rd].forEach(x => x.destroy()); B.busy = false; $('bRun').removeAttribute('aria-disabled'); $('bRun').disabled = !B.g;
}
$('bRun').textContent = S_.run;
$('bRun').addEventListener('click', runBench);
safe(drawBench);
initBench();
}

/* ---------- recorded (runs/2026-12-20): cuBLASLt and CUTLASS beside the chapter's kernels ---------- */
{
const {$, nf, rec, lang, safe, esc} = G;
const L = (en, ru) => lang === 'ru' ? ru : en;
safe(() => {
  const R = rec('06-matmul_libraries', 'kernels'), old = rec('06-matmul_matmul', 'kernels');
  if (!R || !$('lbB')) return;
  const ns = [...new Set(R.map(r => r.n))];
  const NAME = {naive: L('naive', 'наивное'), coalesced: L('coalesced', 'коалесцированное'), smem_tiles: L('shared-memory tiles', 'тайлы в разделяемой памяти'), register_tiles: L('register tiles', 'регистровые тайлы'), cublas: 'cuBLAS', cublaslt: 'cuBLASLt', cutlass_simt: 'CUTLASS SIMT'};
  const at = (n, k) => R.find(r => r.n === n && r.kernel === k);
  let cur = 0;
  const draw = () => {
    const n = ns[cur], mx = Math.max(...R.map(r => r.gflops));
    G.bars($('lbB'), R.filter(r => r.n === n).map(r => ({label: NAME[r.kernel] || esc(r.kernel), value: r.gflops, cls: ['cublas', 'cublaslt', 'cutlass_simt'].includes(r.kernel) ? 'lo' : '', text: nf(r.gflops)})), mx);
    $('lbT').innerHTML = L(`n = ${n}: cuBLASLt at ${nf(at(n, 'cublaslt').gflops / at(n, 'cublas').gflops * 100, 1)}% of cuBLAS and CUTLASS at ${nf(at(n, 'cutlass_simt').gflops / at(n, 'cublas').gflops * 100, 1)}%. One scale for both sizes.`,
      `n = ${n}: cuBLASLt — ${nf(at(n, 'cublaslt').gflops / at(n, 'cublas').gflops * 100, 1)}% от cuBLAS, CUTLASS — ${nf(at(n, 'cutlass_simt').gflops / at(n, 'cublas').gflops * 100, 1)}%. Шкала одна для обоих размеров.`);
  };
  $('lbL').innerHTML = G.recLabel('06-matmul_libraries', L('SGEMM, GFLOP/s', 'SGEMM, ГФЛОП/с'));
  G.seg($('lbM'), ns.map(n => `n = ${n}`), 0, i => { cur = i; safe(draw); });
  draw();
  const n0 = ns[0], n1 = ns[ns.length - 1], hand = ['naive', 'coalesced', 'smem_tiles', 'register_tiles'];
  const dev = old ? Math.max(...hand.map(k => { const o = old.find(r => r.kernel === k); return o ? Math.abs(at(n0, k).gflops / o.gflops - 1) : 0; })) : null;
  const zero = R.every(r => r.max_rel_err === 0);
  const drop = k => at(n1, k).gflops / at(n0, k).gflops - 1, LIB = ['cublas', 'cublaslt', 'cutlass_simt'].map(k => -drop(k) * 100), lo = Math.min(...LIB), hi = Math.max(...LIB);
  $('lbP').innerHTML = L(`${dev !== null ? `At n = ${n0} the chapter's four kernels run within ${nf(dev * 100, 1)}% of their rates in the record above, made eight days earlier on the same model of GPU. ` : ''}cuBLASLt and cuBLAS stay within ${nf(Math.max(...ns.map(n => Math.abs(at(n, 'cublaslt').gflops / at(n, 'cublas').gflops - 1))) * 100, 1)}% of each other, as two interfaces to the same kernels should. CUTLASS's default SGEMM reached ${nf(at(n0, 'cutlass_simt').gflops / at(n0, 'cublas').gflops * 100, 1)}% and ${nf(at(n1, 'cutlass_simt').gflops / at(n1, 'cublas').gflops * 100, 1)}% of cuBLAS at the two sizes recorded, where the prediction written before the run was 60 to 90%. At these sizes a template library with the tiles of this chapter is level with the vendor library. ${zero ? 'Every kernel at both sizes matched cuBLAS bit for bit (largest relative difference 0), as in the record above; at other sizes a library may split the sum over k and round differently. ' : ''}From ${n0} to ${n1} the libraries lost ${nf(lo, 0)} to ${nf(hi, 0)}% of their rate and the register tiles ${nf(-drop('register_tiles') * 100, 1)}%. Each number is one process, and identical code varied by 3 to 37% between processes in this run (<a href="https://github.com/apaznikov/gpu-from-the-inside/blob/main/runs/2026-12-20/README.md">see the run's README</a>), so the record does not establish that trend.`,
    `${dev !== null ? `При n = ${n0} четыре ядра главы работают в пределах ${nf(dev * 100, 1)}% от своих скоростей в записи выше, сделанной на восемь дней раньше на видеокарте той же модели. ` : ''}cuBLASLt и cuBLAS расходятся не больше чем на ${nf(Math.max(...ns.map(n => Math.abs(at(n, 'cublaslt').gflops / at(n, 'cublas').gflops - 1))) * 100, 1)}%, как и положено двум интерфейсам к одним и тем же ядрам. SGEMM CUTLASS по умолчанию достиг ${nf(at(n0, 'cutlass_simt').gflops / at(n0, 'cublas').gflops * 100, 1)}% и ${nf(at(n1, 'cutlass_simt').gflops / at(n1, 'cublas').gflops * 100, 1)}% от cuBLAS на двух записанных размерах, а прогноз, записанный до прогона, был 60–90%. На этих размерах библиотека шаблонов с тайлами этой главы держится наравне с библиотекой производителя. ${zero ? 'Каждое ядро на обоих размерах совпало с cuBLAS до бита (наибольшая относительная разница 0), как и в записи выше; на других размерах библиотека может делить сумму по k на части и округлять иначе. ' : ''}От ${n0} к ${n1} библиотеки потеряли от ${nf(lo, 0)} до ${nf(hi, 0)}% скорости, а регистровые тайлы — ${nf(-drop('register_tiles') * 100, 1)}%. Каждое число получено в одном процессе, а один и тот же код в этом прогоне расходился между процессами на 3–37% (<a href="https://github.com/apaznikov/gpu-from-the-inside/blob/main/runs/2026-12-20/README.md">см. README прогона</a>), так что эту тенденцию запись не устанавливает.`);
});
}
