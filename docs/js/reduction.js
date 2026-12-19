/* Chapter 5, Reduction in seven steps: block tree simulator, work model, occupancy calculator,
   recorded step-by-step chart against the copy ceiling, and the live reduction bench. */
{
const {$, esc, nf, safe, seg, rec, recMeta, gpu, timeIt, bars, store, lang, pl} = G;
const RU = lang === 'ru';
const S_ = RU ? {
  tabs: ['1. Чередование', '2. Без расхождения', '3. Последовательно', '4. Сложить при загрузке', '5. Последний варп', '6. Развёрнутый цикл', '7. Много чисел на поток', '8. Shuffle'],
  load1: 'загрузка', load2: 'загрузка', lvl: 'уровень', loop: 'цикл', shfl: 'shuffle', store: 'запись', fin: 'итог',
  n1: 'одно число на поток', n2: 'два числа на поток, сразу сложить', nLoop: x => `каждый поток складывает около ${nf(x)} ${pl(x, 'числа', 'чисел', 'чисел')} в регистре`,
  nTail: 'варп 0, __syncwarp', nShfl: '5 shuffle в каждом варпе', nStore: 'поток 0 каждого варпа пишет w[]', nFin: 'варп 0: 5 shuffle по 8 суммам',
  warps: n => `${n} ${pl(n, 'варп', 'варпа', 'варпов')}`, conf: c => `, конфликт ×${c}`, warp: 'варп',
  kv: ['барьеров на блок', 'шагов варпов на блок', 'входов на блок', 'блоков на весь массив'],
  t: ['На уровне k складывают потоки, чей индекс кратен 2k. Они разбросаны по всем 8 варпам, поэтому на первых пяти уровнях работает каждый варп, хотя полезна в лучшем случае половина его дорожек.',
      'Теперь работают потоки с младшими индексами, а остальные варпы простаивают. Соседние потоки отстоят на 2k слов, и в разделяемой памяти появляются конфликты банков.',
      'Поток t прибавляет элемент t + k. Соседние потоки читают соседние адреса, и конфликтов нет, но уже на первом уровне половина блока простаивает.',
      'Каждый поток сразу читает два числа и складывает их, поэтому то же дерево покрывает вдвое больше данных и блоков нужно вдвое меньше.',
      'Последние шесть уровней выполняет один варп 0, и вместо барьеров блока их упорядочивает __syncwarp(). В этом хвосте всё ещё есть гонка данных (раздел «Шаги 4–8» ниже).',
      'Развёртка убирает счётчик цикла и переходы и оставляет уровни дерева, поэтому картина та же, что у шага 5.',
      'Сетка подобрана под видеокарту, и каждый поток копит сумму в регистре. Дерево остаётся только в конце, и его цена почти не видна.',
      'Цикл тот же, а дерево в разделяемой памяти заменяют 5 shuffle в каждом варпе, запись восьми сумм и ещё 5 shuffle в варпе 0, с одним барьером на блок.'],
  aA: (k, x, d2) => `Больше всего дал шаг ${k}: ×${x}. ` + (d2 < 1 ? `А шаг 2 сделал ядро медленнее (×${nf(d2, 2)}), потому что, убрав расхождение, принёс конфликты банков.` : `Шаг 2 дал ×${nf(d2, 2)}.`) + ' Пока каждый поток читает одно-два числа, ядро упирается в работу дерева, а не в память.',
  gain: k => `шаг ${k} к шагу ${k - 1}`,
  mT: ['шаг', 'барьеров', 'шагов варпов (с весом)', 'входов на блок', 'шагов варпов на 1000 входов'],
  g7: (b, s) => `${nf(b)} ${pl(b, 'блок', 'блока', 'блоков')} (${s} SM × 8)`,
  occP: ['RTX 2080 Ti', 'RTX 4090', 'A100', 'H100'],
  oW: (bl, wpb, w, W) => `${bl} ${pl(bl, 'блок', 'блока', 'блоков')} × ${wpb} ${pl(wpb, 'варп', 'варпа', 'варпов')} = <b style="color:var(--ink)">${w}</b> из ${W} ${pl(W, 'варпа', 'варпов', 'варпов')}`,
  lim: ['по числу варпов', 'по регистрам', 'по разделяемой памяти', 'по числу блоков'], limP: 'Блоков на SM ', nolim: 'без предела',
  nofit: 'Блок не помещается на SM вовсе: запуск завершится ошибкой',
  oX: (bl, r, g) => `Записанные ядра запускают блоки по 256 потоков (8 варпов) с 1 КиБ разделяемой памяти и небольшим числом регистров. На RTX 2080 Ti из-за предела числа варпов на SM помещается ${bl} ${pl(bl, 'такой блок', 'таких блока', 'таких блоков')} (модель), поэтому сетка шага 7 из ${nf(g)} ${pl(g, 'блока', 'блоков', 'блоков')} проходит в ${r} ${pl(r, 'волну', 'волны', 'волн')}.`,
  cL: 'ГБ/с прочитано, по шагам; пунктир — копирование', copy: 'копирование',
  prev: 'Назад', next: 'Дальше', all: 'Все', stepOf: (k, n) => `Шаг ${k} из ${n}`, allS: 'Все шаги',
  cT: (k, nm, gb, x, pc) => `Шаг ${k}, ${nm}: ${gb} ГБ/с` + (x ? `, ×${x} к предыдущему` : '') + `, ${pc}% скорости копирования.`,
  cAll: (a, b, pc) => `От шага 1 до лучшего — ×${a}. Лучший шаг даёт ${b} ГБ/с, ${pc}% скорости копирования, которая считает и чтение, и запись.`,
  late: (lo, hi) => ` Начиная с шага 5 каждый шаг читает быстрее, чем копирование перемещает байты (${lo}–${hi}% его скорости). Ядро упирается в память, и шагам 7 и 8, которые убирают инструкции, на этой видеокарте почти нечего выиграть. В этой записи они даже немного медленнее шага 5, и запись не показывает почему.`, gbs: 'ГБ/с',
  why: ['Исходная точка: расхождение внутри варпов.', 'Расхождения нет, зато конфликты банков.', 'Ни расхождения, ни конфликтов, но половина блока простаивает.', 'Вдвое больше данных на то же дерево.', 'Последний варп без барьеров.', 'Цикл развёрнут, картина та же, что у шага 5.', 'Сетка по размеру видеокарты, сумма в регистре.', 'Shuffle вместо дерева в разделяемой памяти.'],
  ver: ['шаг 1', 'шаг 2', 'шаг 3', 'шаг 4', 'шаг 7', 'шаг 8', 'копирование'],
  liveL: n => `ГБ/с прочитано (копирование: прочитано + записано), ваша видеокарта: ${n}`, modelL: 'Доля скорости копирования по модели, не замер',
  run: 'Запустить замер', measuring: (v, i, n) => `<b>Идёт замер:</b> ${v}, ${i} из ${n}…`,
  done: n => `<b>Готово.</b> Замер на: ${n}. ${G.persist ? 'Результат сохранён в этом браузере.' : 'Результат хранится, пока вы не уйдёте с этой страницы.'}`, broke: '<b>Запуск прервался</b> из-за ошибки. Сообщение браузера: ',
  noSg: 'нет subgroups', bad: 'сумма не сошлась',
  liveT: (a, b, pc) => `От шага 1 до лучшего — ×${a}. Лучший шаг даёт ${b} ГБ/с, ${pc}% скорости копирования. Все суммы сверены с суммой на процессоре.`,
  modelT: 'Пунктир показывает модель, в которой ядро упирается либо в память, либо в число выданных шагов варпов и барьеров из таблицы выше, смотря что медленнее. Константа подобрана грубо, поэтому модель предсказывает форму кривой, но не сами числа.',
} : {
  tabs: ['1. Interleaved', '2. No divergence', '3. Sequential', '4. Add during load', '5. Last warp', '6. Unrolled', '7. Many per thread', '8. Shuffle'],
  load1: 'load', load2: 'load', lvl: 'level', loop: 'loop', shfl: 'shuffle', store: 'store', fin: 'final',
  n1: 'one number per thread', n2: 'two numbers per thread, added at once', nLoop: x => `each thread adds about ${nf(x)} numbers in a register`,
  nTail: 'warp 0, __syncwarp', nShfl: '5 shuffles in every warp', nStore: 'lane 0 of each warp writes w[]', nFin: 'warp 0: 5 shuffles over 8 sums',
  warps: n => `${n} warp${n === 1 ? '' : 's'}`, conf: c => `, conflict ×${c}`, warp: 'warp',
  kv: ['barriers per block', 'warp-level steps per block', 'inputs per block', 'blocks for the array'],
  t: ['At level k, the threads whose index is a multiple of 2k add. They are scattered over all 8 warps, so on the first five levels every warp runs while at best half its lanes do useful work.',
      'Now the low-index threads work and the other warps are idle. Neighbouring threads are 2k words apart, so shared memory gets bank conflicts.',
      'Thread t adds element t + k. Neighbouring threads read neighbouring addresses, so nothing conflicts, but from the first level on half the block is idle.',
      'Each thread reads two numbers and adds them at once, so the same tree covers twice the data with half as many blocks.',
      'The last six levels run in warp 0 alone, ordered by __syncwarp() instead of block barriers. This tail still has a data race (section "Steps 4–8" below).',
      'Unrolling removes the loop counter and the jumps and leaves the tree levels in place, so the picture is the same as in step 5.',
      'Each thread of a grid sized to the GPU keeps a running sum in a register. The tree remains only at the end, where its cost hardly shows.',
      'The loop stays the same, and the shared-memory tree becomes 5 shuffles in every warp, a store of eight sums and 5 more shuffles in warp 0, with one barrier per block.'],
  aA: (k, x, d2) => `Step ${k} gains most: ×${x}. ` + (d2 < 1 ? `Step 2 made the kernel slower (×${nf(d2, 2)}), because removing divergence brought in bank conflicts.` : `Step 2 gained ×${nf(d2, 2)}.`) + ' While each thread reads one or two numbers, the kernel is limited by the work of the tree rather than by memory.',
  gain: k => `step ${k} over step ${k - 1}`,
  mT: ['step', 'barriers', 'warp-level steps (weighted)', 'inputs per block', 'warp-level steps per 1000 inputs'],
  g7: (b, s) => `${nf(b)} blocks (${s} SMs × 8)`,
  occP: ['RTX 2080 Ti', 'RTX 4090', 'A100', 'H100'],
  oW: (bl, wpb, w, W) => `${bl} block${bl === 1 ? '' : 's'} × ${wpb} warps = <b style="color:var(--ink)">${w}</b> of ${W} warps`,
  lim: ['by warps', 'by registers', 'by shared memory', 'by blocks'], limP: 'Blocks per SM ', nolim: 'no limit',
  nofit: 'The block does not fit on an SM at all: the launch fails',
  oX: (bl, r, g) => `The recorded kernels launch blocks of 256 threads (8 warps) with 1 KiB of shared memory and few registers. On the RTX 2080 Ti the warp limit lets ${bl} such blocks onto an SM (model), so step 7's grid of ${nf(g)} blocks runs in ${r} wave${r === 1 ? '' : 's'}.`,
  cL: 'GB/s read, step by step; dashed line: the copy', copy: 'copy',
  prev: 'Back', next: 'Next', all: 'All', stepOf: (k, n) => `Step ${k} of ${n}`, allS: 'All steps',
  cT: (k, nm, gb, x, pc) => `Step ${k}, ${nm}: ${gb} GB/s` + (x ? `, ×${x} over the previous step` : '') + `, ${pc}% of the copy rate.`,
  cAll: (a, b, pc) => `From step 1 to the best: ×${a}. The best step reaches ${b} GB/s, ${pc}% of the copy rate, which counts both reads and writes.`,
  late: (lo, hi) => ` From step 5 on, every step reads faster than the copy moves bytes (${lo}–${hi}% of its rate). Memory is the limit, so steps 7 and 8, which remove instructions, have little left to gain on this GPU. In this record they are even slightly slower than step 5, and the record does not show why.`, gbs: 'GB/s',
  why: ['The starting point: divergence inside warps.', 'No divergence, but bank conflicts.', 'No divergence and no conflicts, but half the block idles.', 'Twice the data for the same tree.', 'The last warp without barriers.', 'The loop unrolled, with the same picture as step 5.', 'A grid sized to the GPU, the sum in a register.', 'Shuffles instead of a shared-memory tree.'],
  ver: ['step 1', 'step 2', 'step 3', 'step 4', 'step 7', 'step 8', 'copy'],
  liveL: n => `GB/s read (copy: read + written), your GPU: ${n}`, modelL: 'Share of copy speed in a model, not a measurement',
  run: 'Run the measurement', measuring: (v, i, n) => `<b>Measuring:</b> ${v}, ${i} of ${n}…`,
  done: n => `<b>Done.</b> Measured on: ${n}. ${G.persist ? 'The result is saved in this browser.' : 'The result is kept until you leave this page.'}`, broke: '<b>The run stopped</b> because of an error. The browser\'s message: ',
  noSg: 'no subgroups', bad: 'sum does not match',
  liveT: (a, b, pc) => `From step 1 to the best: ×${a}. The best step reaches ${b} GB/s, ${pc}% of the copy rate. Every sum was checked against the CPU's.`,
  modelT: 'Dashed: a model in which a kernel is limited either by memory or by the warp-level steps and barriers counted in the table above, whichever is slower. The constant is rough, so the model predicts the shape of the curve but not the numbers.',
};

const STEPS = rec('05-reduction_reduce', 'steps'), COPY = rec('05-reduction_reduce', 'copy'), META = recMeta('05-reduction_reduce') || {};
const NREC = STEPS ? STEPS[0].sum : 0;                 /* all inputs are 1.0, so the sum is the element count */
const SMS = +META.sms || 0, G7 = SMS * 8;

/* ---------- block tree simulator ---------- */
const T256 = Array.from({length: 256}, (_, t) => t), W8 = [0, 1, 2, 3, 4, 5, 6, 7];
const up = [1, 2, 4, 8, 16, 32, 64, 128], down = [128, 64, 32, 16, 8, 4, 2, 1];
function conflict(k) {                                  /* passes of the worst warp at level k of step 2 */
  let worst = 1;
  for (const w of W8) {
    const bank = {};
    for (let t = w * 32; t < w * 32 + 32; t++) { const a = 2 * k * t; if (a < 256) (bank[a % 32] = bank[a % 32] || new Set()).add(a); }
    Object.values(bank).forEach(s => { worst = Math.max(worst, s.size); });
  }
  return worst;
}
const perThread = G7 ? Math.round(NREC / (G7 * 256)) : 0;
const LOAD1 = {l: S_.load1, f: () => 1, n: S_.n1, bar: 1};
const LOAD2 = {l: S_.load2, f: () => 1, n: S_.n2, bar: 1};
const LOOP = bar => ({l: S_.loop, f: () => 1, n: S_.nLoop(perThread), bar});
const TREE2 = [128, 64].map(k => ({l: '+' + k, f: t => t < k ? 1 : 0, bar: 1}));
const TAIL = [32, 16, 8, 4, 2, 1].map(k => ({l: '+' + k, f: t => t < 32 ? (t < k ? 1 : 3) : 0, bar: 0, n: S_.nTail}));
const V = [
  {rows: [LOAD1, ...up.map(k => ({l: '+' + k, f: t => t % (2 * k) === 0 ? 1 : 0, bar: 1}))], per: 256},
  {rows: [LOAD1, ...up.map(k => ({l: '+' + k, f: t => 2 * k * t < 256 ? 1 : 0, bar: 1, c: conflict(k)}))], per: 256},
  {rows: [LOAD1, ...down.map(k => ({l: '+' + k, f: t => t < k ? 1 : 0, bar: 1}))], per: 256},
  {rows: [LOAD2, ...down.map(k => ({l: '+' + k, f: t => t < k ? 1 : 0, bar: 1}))], per: 512},
  {rows: [LOAD2, ...TREE2, ...TAIL], per: 512},
  {rows: [LOAD2, ...TREE2, ...TAIL], per: 512},
  {rows: [LOOP(1), ...TREE2, ...TAIL], per: 0},
  {rows: [LOOP(0), {l: S_.shfl, f: () => 2, n: S_.nShfl, bar: 0, x: 5}, {l: S_.store, f: t => t % 32 === 0 ? 1 : 0, n: S_.nStore, bar: 1}, {l: S_.fin, f: t => t < 32 ? 2 : 0, n: S_.nFin, bar: 0, x: 5}], per: 0},
];
const activeWarps = r => { const st = T256.map(r.f); return W8.filter(w => st.slice(w * 32, w * 32 + 32).some(Boolean)).length; };
function work(i) {
  const v = V[i], per = v.per || (G7 ? NREC / G7 : 0);
  const bars_ = v.rows.filter(r => r.bar).length;
  const ws = v.rows.reduce((a, r) => a + activeWarps(r) * (r.c || 1) * (r.x || 1), 0);
  return {bars: bars_, ws, per, blocks: per ? Math.round(NREC / per) : 0};
}
const H = {v: 0};
function drawHero() {
  const v = V[H.v];
  $('hB').innerHTML = v.rows.map(r => {
    const st = T256.map(r.f), aw = activeWarps(r);
    const note = r.n || S_.warps(aw) + (r.c > 1 ? S_.conf(r.c) : '');
    return `<div class="trow${r.bar ? ' bar' : ''}"><span>${esc(r.l)}</span><div class="ws">${W8.map(w => { const sg = st.slice(w * 32, w * 32 + 32); return `<div class="wp${sg.some(Boolean) ? ' on' : ''}">${sg.map(x => `<i class="${['', 'a', 's', 'u'][x]}"></i>`).join('')}</div>`; }).join('')}</div><span>${esc(note)}</span></div>`;
  }).join('');
  const w = work(H.v);
  $('hK').innerHTML = [[nf(w.bars), S_.kv[0]], [nf(w.ws), S_.kv[1]], [nf(w.per), S_.kv[2]], [nf(w.blocks), S_.kv[3]]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  $('hT').textContent = S_.t[H.v];
  document.querySelectorAll('.cfw [data-v]').forEach(d => { d.hidden = +d.dataset.v !== H.v; });
}
$('hW').innerHTML = W8.map(w => `<span><span class="wl">${S_.warp} </span>${w}</span>`).join('');
seg($('hV'), S_.tabs.map(esc), 0, i => { H.v = i; drawHero(); });
safe(drawHero);

/* ---------- work table (model) ---------- */
safe(() => {
  $('mT').innerHTML = `<thead><tr>${S_.mT.map((h, i) => `<th${i ? ' class="n"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>` +
    V.map((_, i) => { const w = work(i); return `<tr><td>${esc(S_.tabs[i])}</td><td class="n">${w.bars}</td><td class="n">${w.ws}</td><td class="n">${nf(w.per)}</td><td class="n">${w.per ? nf(w.ws / w.per * 1000, 1) : '—'}</td></tr>`; }).join('') + '</tbody>';
  if (G7) $('g7').textContent = S_.g7(G7, SMS);
});

/* ---------- predict answer ---------- */
safe(() => {
  if (!STEPS) return;
  const gain = STEPS.map((r, i) => i ? r.gbps / STEPS[i - 1].gbps : 0);
  const k = gain.indexOf(Math.max(...gain));
  $('aA').textContent = S_.aA(STEPS[k].step, nf(gain[k], 2), gain[1]);
  $('aK').innerHTML = [1, 3, 7].map(i => `<div><b>×${nf(gain[i], 2)}</b>${S_.gain(STEPS[i].step)}</div>`).join('');
});

/* ---------- occupancy calculator ---------- */
const OP = [{w: 32, b: 16, sh: 64, shb: 64, res: 0}, {w: 48, b: 24, sh: 100, shb: 99, res: 1}, {w: 64, b: 32, sh: 164, shb: 163, res: 1}, {w: 64, b: 32, sh: 228, shb: 227, res: 1}];
const O = {p: 0};
function occ(T, R, S, g) {
  const wpb = Math.ceil(T / 32), rpw = Math.ceil(R * 32 / 256) * 256;
  const lw = Math.floor(g.w / wpb), lr = Math.floor(Math.floor(65536 / rpw) / wpb);
  const ls = S + g.res > 0 ? Math.floor(g.sh / (S + g.res)) : Infinity, lb = g.b;
  const fits = S <= g.shb;
  const bl = fits ? Math.max(0, Math.min(lw, lr, ls, lb)) : 0;
  return {wpb, lw, lr, ls, lb, bl, occ: bl * wpb / g.w};
}
function drawOcc() {
  const g = OP[O.p], T = +$('oT').value, R = +$('oR').value, S = +$('oS').value;
  $('oTv').textContent = T; $('oRv').textContent = R; $('oSv').textContent = S;
  $('oT').setAttribute('aria-valuetext', String(T)); $('oR').setAttribute('aria-valuetext', String(R)); $('oS').setAttribute('aria-valuetext', S + (RU ? ' КиБ' : ' KiB'));
  const r = occ(T, R, S, g);
  $('oO').textContent = nf(r.occ * 100) + '%';
  $('oW').innerHTML = S_.oW(r.bl, r.wpb, r.bl * r.wpb, g.w);
  const L = [r.lw, r.lr, r.ls, r.lb], mn = Math.min(...L);
  $('oL').innerHTML = L.map((x, i) => `<div class="${x === mn ? 'min' : ''}"><span>${S_.limP}${S_.lim[i]}</span><b>${x === Infinity ? S_.nolim : x}</b></div>`).join('') + (r.bl === 0 ? `<div class="min"><span>${S_.nofit}</span><b>0</b></div>` : '');
  const s = $('oG'), W = s.clientWidth, Hh = s.clientHeight; if (!W || !Hh) return;
  const ml = 44, mr = 12, mt = 12, mb = 30, pw = W - ml - mr, ph = Hh - mt - mb, X = v => ml + (v - 16) / (255 - 16) * pw, Y = v => mt + ph - v * ph;
  const pts = []; for (let q = 16; q <= 255; q++) pts.push([X(q).toFixed(1), Y(occ(T, q, S, g).occ).toFixed(1)]);
  let gg = '';
  [0, .25, .5, .75, 1].forEach(v => { gg += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)"/><text class="ax" x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end">${v * 100}%</text>`; });
  [32, 64, 96, 128, 160, 192, 224, 255].forEach(v => { if (W < 520 && v % 64 && v !== 255) return; gg += `<text class="ax" x="${X(v)}" y="${Hh - 8}" text-anchor="middle">${v}</text>`; });
  gg += `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="var(--cu)" stroke-width="2.5"/>`;
  gg += `<circle cx="${X(R)}" cy="${Y(r.occ)}" r="6" fill="var(--ink)"/>`;
  s.innerHTML = gg;
}
seg($('oP'), S_.occP, 0, i => { O.p = i; drawOcc(); });
['oT', 'oR', 'oS'].forEach(id => $(id).addEventListener('input', () => safe(drawOcc)));
const roO = new ResizeObserver(() => safe(drawOcc)); roO.observe($('oF'));
safe(() => { if (!G7) return; const bl = occ(256, 32, 1, OP[0]).bl; $('oX').textContent = S_.oX(bl, Math.ceil(8 / bl), G7); });

/* ---------- recorded: step by step against the copy ---------- */
const C = {k: STEPS ? STEPS.length - 1 : 0, all: true};
function drawChart() {
  const s = $('cG'), W = s.clientWidth, Hh = s.clientHeight; if (!W || !Hh || !STEPS) return;
  const cp = COPY ? COPY[0].gbps : 0, top = Math.max(cp, ...STEPS.map(r => r.gbps)) * 1.12;
  const ml = 44, mr = 8, mt = 14, mb = 30, pw = W - ml - mr, ph = Hh - mt - mb, cw = pw / STEPS.length;
  const Y = v => mt + ph - v / top * ph, X = i => ml + i * cw;
  let g = '';
  for (let v = 0; v <= top; v += 100) g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)"/><text class="ax" x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  STEPS.forEach((r, i) => {
    const shown = C.all || i <= C.k, cur = !C.all && i === C.k;
    const fill = !shown ? 'var(--off)' : r.gbps >= cp * .8 ? 'var(--te)' : 'var(--cu)';
    g += `<rect x="${X(i) + cw * .14}" y="${shown ? Y(r.gbps) : Y(0) - 3}" width="${cw * .72}" height="${shown ? Y(0) - Y(r.gbps) : 3}" rx="2" fill="${fill}"${cur ? ' stroke="var(--ink)" stroke-width="2.5"' : ''}><title>${r.step}. ${esc(r.kernel)}: ${nf(r.gbps, 1)} GB/s</title></rect>`;
    if (shown && cw > 34) g += `<text x="${X(i) + cw / 2}" y="${Y(r.gbps) - 5}" text-anchor="middle" style="font:600 13px 'IBM Plex Mono',monospace">${nf(r.gbps)}</text>`;
    g += `<text class="ax" x="${X(i) + cw / 2}" y="${Hh - mb + 16}" text-anchor="middle">${r.step}</text>`;
  });
  if (cp) g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(cp)}" y2="${Y(cp)}" stroke="var(--au)" stroke-width="2" stroke-dasharray="7 5"/><text x="${ml + 4}" y="${Y(cp) - 6}" style="fill:var(--au);font:600 13px 'IBM Plex Mono',monospace">${S_.copy} ${nf(cp)}</text>`;
  g += `<text class="ax" x="2" y="${mt - 2}">${S_.gbs}</text>`;
  s.innerHTML = g;
}
function chartText() {
  if (!STEPS) return;
  const cp = COPY ? COPY[0].gbps : 0, n = STEPS.length;
  $('cS').textContent = C.all ? S_.allS : S_.stepOf(C.k + 1, n);
  if (C.all) { const best = Math.max(...STEPS.map(r => r.gbps)); const late = STEPS.slice(4).map(r => r.gbps / cp * 100); $('cT').textContent = S_.cAll(nf(best / STEPS[0].gbps, 1), nf(best, 1), nf(best / cp * 100)) + (cp && late.length && Math.min(...late) > 100 ? S_.late(nf(Math.min(...late)), nf(Math.max(...late))) : ''); }
  else { const r = STEPS[C.k]; $('cT').textContent = S_.why[C.k] + ' ' + S_.cT(r.step, r.kernel.replace(/_/g, ' '), nf(r.gbps, 1), C.k ? nf(r.gbps / STEPS[C.k - 1].gbps, 2) : '', nf(r.gbps / cp * 100)); }
  $('cP').disabled = !C.all && C.k === 0; $('cN').disabled = !C.all && C.k === n - 1;
  safe(drawChart);
}
$('cP').textContent = S_.prev; $('cN').textContent = S_.next; $('cA').textContent = S_.all;
/* a button that disables itself would drop focus to <body>: hand it to its twin */
const keepFocus = (b, twin) => { if (document.activeElement === b && b.disabled) twin.focus(); };
$('cP').addEventListener('click', () => { C.k = C.all ? 0 : Math.max(0, C.k - 1); C.all = false; chartText(); keepFocus($('cP'), $('cN')); });
$('cN').addEventListener('click', () => { C.k = C.all ? 0 : Math.min(STEPS.length - 1, C.k + 1); C.all = false; chartText(); keepFocus($('cN'), $('cP')); });
$('cA').addEventListener('click', () => { C.all = true; chartText(); });
safe(() => { $('cL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> ${S_.cL} · ${esc(META.device || '')}`; chartText(); });
const roC = new ResizeObserver(() => safe(drawChart)); roC.observe($('cF'));

/* ---------- live bench ---------- */
const N = 1 << 24, NB7 = 1024;
const KV = [{k: 0, per: 256, sim: 0}, {k: 1, per: 256, sim: 1}, {k: 2, per: 256, sim: 2}, {k: 3, per: 512, sim: 3}, {k: 4, per: 0, sim: 6}, {k: 5, per: 0, sim: 7, sg: 1}, {copy: 1}];
const KS = [0, 1, 2, 3, 4, 5].map(i => $('k' + i).textContent);
/* model: time per number = max(memory, c * (warp-steps + 4 * barriers) / numbers), as a share of the copy rate */
const MODEL = KV.map(v => { if (v.copy) return 1; const w = work(v.sim), per = v.per || 4096; return 1 / Math.max(1, 8 * (w.ws + 4 * w.bars) / per); });
const B = {g: null, res: store('reduction.res'), busy: false};
seg($('bKs'), S_.ver.slice(0, 6), 2, i => document.querySelectorAll('#bench-sec [data-k]').forEach(d => { d.hidden = +d.dataset.k !== i; }));
/* two significant digits: a software adapter reads a few GB/s, which whole numbers would show as 0 */
const sig2 = v => nf(v, v >= 10 ? 0 : v >= 1 ? 1 : 2);
function drawBench() {
  const mine = B.res && B.res.pts;
  if (mine) {
    const pts = B.res.pts;
    bars($('bB'), KV.map((v, i) => { const p = pts[i] || {}; return {label: S_.ver[i], value: p.gb || 0, cls: v.copy ? 'ceil' : '', text: p.gb ? sig2(p.gb) + (p.ok === false ? ' ✗' : '') : p.na ? S_.noSg : '—'}; }));
    $('bL').innerHTML = `<span class="tag live">${G.t('live')}</span> ${S_.liveL(esc(B.res.name))}`;
    const red = pts.slice(0, 6).filter(p => p && p.gb), cp = pts[6] && pts[6].gb;
    if (red.length && cp && pts[0].gb) { const best = Math.max(...red.map(p => p.gb)); $('bT').textContent = S_.liveT(nf(best / pts[0].gb, 1), sig2(best), nf(best / cp * 100)) + (pts.some(p => p && p.ok === false) ? ' ✗ ' + S_.bad : ''); }
    else $('bT').textContent = '';
  } else {
    bars($('bB'), MODEL.map((m, i) => ({label: S_.ver[i], value: m, cls: 'md', text: nf(m * 100) + '%'})));
    $('bL').innerHTML = `<span class="tag mod">${G.t('model')}</span> ${S_.modelL}`;
    $('bT').textContent = S_.modelT;
  }
}
async function initBench() {
  const g = await gpu($('bSt'));
  if (!g) return;
  B.g = {...g, short: g.info.description || g.info.vendor || g.name};
  $('bRun').disabled = false;
}
async function runBench() {
  if (!B.g || B.busy) return;
  B.busy = true; $('bRun').setAttribute('aria-disabled', 'true');
  const {dev} = B.g, hasSG = dev.features.has('subgroups');
  const host = new Float32Array(N);
  let s = 3, ref = 0;
  for (let i = 0; i < N; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; host[i] = ((s >>> 0) % 1000) / 1000; ref += host[i]; }
  const src = dev.createBuffer({size: N * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC, mappedAtCreation: true});
  new Float32Array(src.getMappedRange()).set(host); src.unmap();
  const dst = dev.createBuffer({size: N * 4, usage: GPUBufferUsage.COPY_DST});
  const part = dev.createBuffer({size: N / 256 * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC});
  const rb = dev.createBuffer({size: N / 256 * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST});
  const ub = dev.createBuffer({size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
  dev.queue.writeBuffer(ub, 0, new Uint32Array([N, 0, 0, 0]));
  const pts = [];
  try {
    for (let i = 0; i < KV.length; i++) {
      const v = KV[i];
      $('bSt').innerHTML = S_.measuring(esc(S_.ver[i]), i + 1, KV.length);
      if (v.copy) {
        const t = await timeIt(dev, enc => enc.copyBufferToBuffer(src, 0, dst, 0, N * 4));
        pts[i] = {gb: 2 * N * 4 / t / 1e9, ok: true};
      } else if (v.sg && !hasSG) {
        pts[i] = {na: 1};
      } else {
        dev.pushErrorScope('validation');
        const pipe = await dev.createComputePipelineAsync({layout: 'auto', compute: {module: dev.createShaderModule({code: KS[v.k]}), entryPoint: 'main'}});
        const bg = dev.createBindGroup({layout: pipe.getBindGroupLayout(0), entries: [src, part, ub].map((b, k) => ({binding: k, resource: {buffer: b}}))});
        const err = await dev.popErrorScope(); if (err) throw new Error(err.message);
        const nb = v.per ? N / v.per : NB7, nx = Math.min(nb, 32768), ny = nb / nx;
        const t = await timeIt(dev, enc => { const p = enc.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, bg); p.dispatchWorkgroups(nx, ny); p.end(); });
        const e = dev.createCommandEncoder(); e.copyBufferToBuffer(part, 0, rb, 0, nb * 4); dev.queue.submit([e.finish()]);
        await rb.mapAsync(GPUMapMode.READ, 0, nb * 4);
        const out = new Float32Array(rb.getMappedRange(0, nb * 4)); let sum = 0; for (let k = 0; k < nb; k++) sum += out[k];
        rb.unmap();
        pts[i] = {gb: N * 4 / t / 1e9, ok: Math.abs(sum - ref) / ref < 1e-3};
      }
      $('bPr').style.width = ((i + 1) / KV.length * 100) + '%';
      B.res = {pts: pts.slice(), name: B.g.short}; drawBench();
    }
    store('reduction.res', B.res);
    $('bSt').innerHTML = S_.done(esc(B.g.short));
  } catch (e) { $('bSt').innerHTML = S_.broke + esc(e.message || e); }
  [src, dst, part, rb, ub].forEach(b => b.destroy()); B.busy = false; $('bRun').removeAttribute('aria-disabled'); $('bRun').disabled = !B.g;
}
$('bRun').textContent = S_.run;
$('bRun').addEventListener('click', runBench);
safe(drawBench);
initBench();
}

/* ---------- recorded (runs/2026-12-20): the occupancy API and one launch with grid.sync() ---------- */
{
const {$, nf, rec, lang, safe} = G;
const L = (en, ru) => lang === 'ru' ? ru : en;
safe(() => {
  const K = rec('05-reduction_occupancy', 'kernels'), O = rec('05-reduction_occupancy', 'occupancy'), S1 = rec('05-reduction_occupancy', 'single_kernel');
  if (!K || !O || !S1 || !$('oaR')) return;
  const regs = K.map(k => k.regs_per_thread), occ = O.map(o => o.occupancy), sug = [...new Set(K.map(k => k.suggested_block))];
  const bs = [...new Set(O.map(o => o.block))], same = Math.min(...occ) === Math.max(...occ);
  const steps = K.map(k => (k.kernel.match(/^r(\d+)_/) || [])[1]).filter(Boolean);
  $('oaR').innerHTML = L(`The program asked about ${steps.length} of the chapter's eight kernels (steps ${steps.join(', ')}) and the grid-sync kernel. They use ${Math.min(...regs)} to ${Math.max(...regs)} registers per thread${same ? `, and every one of them reaches an occupancy of ${nf(occ[0] * 100)}% at every block size from ${bs[0]} to ${bs[bs.length - 1]}` : ''}. The suggested block is ${sug.join(' or ')} threads. Occupancy is the same for all the kernels it asked about, so it does not explain why their times differ. <span class="tag rec">${G.t('recorded')}</span>`,
    `Программа спросила о ${steps.length} из восьми ядер главы (шаги ${steps.join(', ')}) и о ядре с барьером для сетки. Они используют от ${Math.min(...regs)} до ${Math.max(...regs)} регистров на поток${same ? `, и каждое достигает занятости ${nf(occ[0] * 100)}% при любом размере блока от ${bs[0]} до ${bs[bs.length - 1]}` : ''}. Предлагаемый размер блока — ${sug.join(' или ')} ${G.pl(sug[sug.length - 1], 'поток', 'потока', 'потоков')}. Занятость у всех ядер, о которых спросила программа, одна и та же, поэтому разницу в их времени она не объясняет. <span class="tag rec">${G.t('recorded')}</span>`);
  const two = S1.find(r => r.variant === 'two_launches_r8'), one = S1.find(r => r.variant === 'one_launch_grid_sync');
  const per = (G.recMeta('05-reduction_occupancy').grid_sync_blocks || '').match(/\((\d+)/);
  $('oaL').innerHTML = G.recLabel('05-reduction_occupancy', L('the warp-shuffle reduction to one number, 2<sup>25</sup> floats', 'редукция с обменом внутри варпа до одного числа, 2<sup>25</sup> чисел float'));
  $('oaKV').innerHTML = [[nf(two.ms, 4) + ' ' + L('ms', 'мс'), L('two launches', 'два запуска')], [nf(one.ms, 4) + ' ' + L('ms', 'мс'), L('one launch, grid.sync()', 'один запуск, grid.sync()')],
    [nf(one.blocks), L(`blocks, ${per ? per[1] : '?'} per SM`, `блоков, по ${per ? per[1] : '?'} на SM`)]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  const d = (one.ms - two.ms) * 1000;
  $('oaT').innerHTML = L(`Both versions read at about ${nf(two.gbps, 0)} GB/s and produce the right sum. They differ by ${nf(Math.abs(d), 1)} µs, ${nf(Math.abs(d) / 10 / two.ms, 1)}% of the time, which is less than identical code varied between processes in this run. A second launch and a grid-wide barrier both cost little against about ${nf(two.ms * 1000, 0)} µs of reading; the cooperative launch is worth having when a kernel needs many barriers across the grid, not one.`,
    `Обе версии читают со скоростью около ${nf(two.gbps, 0)} ГБ/с и дают верную сумму. Они различаются на ${nf(Math.abs(d), 1)} мкс, ${nf(Math.abs(d) / 10 / two.ms, 1)}% времени, а это меньше, чем один и тот же код расходился между процессами в этом прогоне. Второй запуск и барьер для всей сетки стоят мало по сравнению с примерно ${nf(two.ms * 1000, 0)} мкс чтения; кооперативный запуск полезен, когда ядру нужно много барьеров для всей сетки, а не один.`);
});
}
