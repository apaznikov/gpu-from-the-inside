/* Chapter 10, Asynchrony: stream/copy-engine timeline simulator beside the recorded timeline,
   host/device timelines, pinned vs pageable copies, recorded totals, double buffering model. */
{
const {$, esc, nf, safe, seg, rec, recMeta, bars, lang} = G;
const RU = lang === 'ru';
const S_ = RU ? {
  lanes: ['H2D', 'SM', 'D2H'], laneNames: ['копирование на GPU', 'ядра', 'копирование обратно'],
  orders: ['по кускам', 'по этапам'], mems: ['закреплённая', 'страничная'], st: n => n === 1 ? '1 поток' : `${n} потока`,
  k: ['всего, мс', 'быстрее, чем один поток', 'времени SM заняты'],
  modelL: (n, s) => `Симуляция: ${n} ${n === 1 ? 'кусок' : n < 5 ? 'куска' : 'кусков'}, ${s} ${s === 1 ? 'поток' : s < 5 ? 'потока' : 'потоков'}`,
  recL: (s, dev) => `8 кусков, ${s === 1 ? '1 поток' : s + ' потока'} · ${dev}`, recSeg: ['1 поток', '4 потока'],
  ms: 'мс', time: 'время',
  tPage: r => `Страничная память: хост ждёт конца каждого копирования, поэтому следующие команды уходят в очередь только после него. Ничего не перекрывается, и сами копирования медленнее: модель умножает их время на записанное отношение страничной памяти к закреплённой, ×${r}. Для копирования обратно это отношение не записано, модель берёт то же.`,
  t1: 'Один поток: каждая операция ждёт предыдущую, и в любой момент занята только одна из трёх дорожек.',
  tN1: 'Один кусок: перекрывать нечего, каждый этап ждёт весь буфер целиком.',
  tE1: 'Один копирующий движок и порядок по кускам: копирование обратно каждого куска стоит в единственной очереди копирований перед копированием на GPU следующего куска и ждёт своё ядро. Переключите порядок на «по этапам».',
  tOK: (tot, lane, busy) => `Вся работа занимает ${tot} мс; самая загруженная дорожка — ${lane} — занята ${busy} мс из них. Больше потоков не опустят время ниже этой дорожки; больше кусков укорачивают разгон в начале и хвост в конце.`,
  pk: ['1 поток, мс', '4 потока, мс', 'ускорение'],
  host: ['cudaMemcpy', 'cudaMemcpyAsync, закреплённая', 'cudaMemcpyAsync, страничная'], hostL: 'хост', devL: 'GPU',
  hostLbl: ['Синхронные вызовы', 'Асинхронные вызовы и закреплённая память', 'Асинхронные вызовы, но страничная память'],
  own: 'своя работа', sync: 'sync',
  hostT: ['Хост стоит, пока идёт каждое копирование, а второе копирование ждёт ещё и ядро. Свою работу хост начинает только в конце.',
          'Три вызова ставят работу в очередь и сразу возвращаются. Хост делает свою работу, пока GPU копирует и считает, и ждёт только в cudaStreamSynchronize. Та же работа занимает меньше времени.',
          'Те же асинхронные вызовы, но со страничной памятью: хост ждёт копирования так же, как при cudaMemcpy. Асинхронность требует закреплённой памяти.'],
  cL: dev => `Копирование 64 МБ, ГБ/с · ${dev}`, cRows: ['страничная → GPU', 'закреплённая → GPU', 'GPU → закреплённая'], gbs: 'ГБ/с',
  cT: (x, p) => `Из закреплённой памяти копирование на GPU идёт в ${x} раза быстрее, чем из страничной. Оно достигает ${p}% от примерно 15,75 ГБ/с по спецификации PCIe 3.0 x16; заметная часть остального уходит на служебные данные протокола.`,
  rL: dev => `Время всей работы, мс · ${dev}`, rRows: ['записано, 1 поток', 'записано, 4 потока', 'модель, 4 потока'],
  rK: ['ускорение, записано', 'копирование куска на GPU в одиночку, мс', 'то же рядом с копированием обратно, мс'],
  rT: (x, m, r, a, b) => `Четыре потока заканчивают в ${x} раза быстрее. Модель, в которой каждое копирование идёт столько же, сколько в одиночку, даёт ${m} мс против записанных ${r} мс. Разница в копированиях: кусок копировался на GPU в среднем ${a} мс, когда по PCIe больше ничего не шло, и ${b} мс, когда рядом шло копирование обратно. Запись показывает замедление, но не его причину.`,
  bN: ['один буфер', 'два буфера'], bLane: ['загрузка', 'счёт'], bL: ['Загрузить, подождать, посчитать', 'Двойная буферизация'], units: 'ед.',
  bT1: t => `Загрузка, ожидание, счёт, и так по кругу: ${t} единиц времени на 6 тайлов. Загрузки и арифметика не перекрываются.`,
  bT2: (t, s) => `С двумя буферами следующий тайл приходит, пока считается текущий: ${t} единиц вместо ${s}. Теперь цикл ограничен только счётом и первой загрузкой.`,
} : {
  lanes: ['H2D', 'SM', 'D2H'], laneNames: ['copy in', 'kernels', 'copy out'],
  orders: ['by chunk', 'by stage'], mems: ['pinned', 'pageable'], st: n => n === 1 ? '1 stream' : `${n} streams`,
  k: ['total, ms', 'faster than one stream', 'of the time the SMs are busy'],
  modelL: (n, s) => `Simulated: ${n} chunk${n === 1 ? '' : 's'}, ${s} stream${s === 1 ? '' : 's'}`,
  recL: (s, dev) => `8 chunks, ${s} stream${s === 1 ? '' : 's'} · ${dev}`, recSeg: ['1 stream', '4 streams'],
  ms: 'ms', time: 'time',
  tPage: r => `Pageable memory: the host waits for every copy to finish, so nothing after it is queued until then. Nothing overlaps, and the copies themselves are slower: the model scales them by the recorded pageable-to-pinned ratio, ×${r}. For copies out that ratio was not recorded, and the model assumes the same.`,
  t1: 'One stream: every operation waits for the one before it, and at any moment only one of the three lanes is busy.',
  tN1: 'One chunk: there is nothing to overlap, each step needs the whole buffer before the next can start.',
  tE1: 'One copy engine, issued by chunk: the copy out of each chunk sits in the single copy queue ahead of the next chunk\'s copy in, and it waits for its kernel. Switch the order of issue to "by stage".',
  tOK: (tot, lane, busy) => `The run takes ${tot} ms; the busiest lane, ${lane}, is busy for ${busy} ms of it. More streams cannot go below that lane's time; more chunks shorten the fill at the start and the drain at the end.`,
  pk: ['1 stream, ms', '4 streams, ms', 'speedup'],
  host: ['cudaMemcpy', 'cudaMemcpyAsync, pinned', 'cudaMemcpyAsync, pageable'], hostL: 'host', devL: 'GPU',
  hostLbl: ['Synchronous calls', 'Asynchronous calls and pinned memory', 'Asynchronous calls, but pageable memory'],
  own: 'own work', sync: 'sync',
  hostT: ['The host stands still during each copy, and the second copy also waits for the kernel. The host starts its own work only at the end.',
          'The three calls queue the work and return at once. The host does its own work while the GPU copies and computes, and waits only in cudaStreamSynchronize. The same work takes less time.',
          'The same asynchronous calls, but with pageable memory: the host waits for the copies just as with cudaMemcpy. Asynchrony needs pinned memory.'],
  cL: dev => `Copy of 64 MB, GB/s · ${dev}`, cRows: ['pageable → GPU', 'pinned → GPU', 'GPU → pinned'], gbs: 'GB/s',
  cT: (x, p) => `From pinned memory the copy in is ${x} times as fast as from pageable memory. It reaches ${p}% of the PCIe 3.0 x16 specification's figure of about 15.75 GB/s; much of the rest is protocol overhead.`,
  rL: dev => `Time for the whole job, ms · ${dev}`, rRows: ['recorded, 1 stream', 'recorded, 4 streams', 'model, 4 streams'],
  rK: ['speedup, recorded', 'copy in of a chunk, alone, ms', 'the same next to a copy out, ms'],
  rT: (x, m, r, a, b) => `Four streams finish ${x} times faster. The model, in which every copy takes as long as it does alone, predicts ${m} ms against the recorded ${r} ms. The difference is in the copies: a chunk's copy in took ${a} ms on average with nothing else on PCIe, and ${b} ms with copies out running beside it. The record shows the slowdown, not its cause.`,
  bN: ['one buffer', 'two buffers'], bLane: ['load', 'compute'], bL: ['Load, wait, compute', 'Double buffering'], units: 'units',
  bT1: t => `Load, wait, compute, repeat: ${t} units of time for 6 tiles. The loads and the arithmetic never overlap.`,
  bT2: (t, s) => `With two buffers the next tile arrives while this one is computed: ${t} units instead of ${s}. The loop is now limited by the compute alone, plus the first load.`,
};

const LC = ['var(--cu)', 'var(--te)', 'var(--vi)'];
let uid = 0;

/* One drawing routine for every timeline on the page.
   rects: [{lane, a, b, fill | hatch, txt}], T: right end of the axis. */
function drawTL(svg, labels, rects, T, unit) {
  const W = svg.clientWidth || svg.parentNode.clientWidth; if (!W) return;
  const narrow = W < 520, ml = Math.max(narrow ? 40 : 64, Math.max(...labels.map(l => String(l).length)) * 7.9 + 8), lh = narrow ? 24 : 28, gp = 6, top = 2, n = labels.length;
  const H = top + n * (lh + gp) + 22;
  svg.setAttribute('height', H); svg.style.height = H + 'px';
  const X = t => ml + t / T * (W - ml - 10), id = 'hz' + (++uid);
  let g = `<defs><pattern id="${id}" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(45)"><rect width="1.6" height="5" fill="var(--mut)"/></pattern></defs>`;
  labels.forEach((l, i) => {
    const y = top + i * (lh + gp);
    g += `<rect x="${ml}" y="${y}" width="${W - ml - 10}" height="${lh}" fill="var(--off)" opacity=".45" rx="2"/>`;
    g += `<text class="ax" x="0" y="${y + lh / 2 + 4}">${esc(l)}</text>`;
  });
  const want = narrow ? 4 : 8, raw = T / want, p10 = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map(m => m * p10).find(s => s >= raw);
  const yA = top + n * (lh + gp);
  for (let t = 0; t <= T + 1e-9; t += step) {
    if (unit && X(t) > W - 10 - unit.length * 7.5 - 14) continue;
    g += `<line x1="${X(t)}" x2="${X(t)}" y1="${top}" y2="${yA}" stroke="var(--ln)" stroke-width="1"/>`;
    g += `<text class="ax" x="${X(t)}" y="${yA + 15}" text-anchor="middle">${nf(t, step < 1 ? 1 : 0)}</text>`;
  }
  if (unit) g += `<text class="ax" x="${W - 10}" y="${yA + 15}" text-anchor="end">${esc(unit)}</text>`;
  [...rects.filter(r => r.hatch), ...rects.filter(r => !r.hatch)].forEach(r => {
    const y = top + r.lane * (lh + gp), x0 = X(r.a), w = Math.max(1, X(r.b) - x0);
    if (r.hatch) g += `<rect x="${x0}" y="${y + lh * .3}" width="${w}" height="${lh * .4}" fill="url(#${id})"/>`;
    else {
      g += `<rect x="${x0}" y="${y + 2}" width="${w}" height="${lh - 4}" rx="2" fill="${r.fill}" stroke="var(--s2)" stroke-width="1"/>`;
      if (r.txt !== undefined && w > String(r.txt).length * 7 + 6) g += `<text x="${x0 + w / 2}" y="${y + lh / 2 + 4}" text-anchor="middle" style="font:600 11px 'IBM Plex Mono',monospace;fill:var(--bg)">${esc(r.txt)}</text>`;
    }
  });
  svg.innerHTML = g;
}

/* ---------- recorded data ---------- */
const TL = rec('10-async_streams', 'timeline') || [], CP = rec('10-async_streams', 'copy') || [];
const meta = recMeta('10-async_streams') || {device: ''};
const OPS = ['h2d', 'kernel', 'd2h'];
const recOps = s => {  // rows of one configuration, with the moment each engine really started
  const rows = TL.filter(r => r.streams === s).sort((a, b) => a.chunk - b.chunk), prev = [0, 0, 0];
  return rows.map(r => { const lane = OPS.indexOf(r.op), st = Math.max(r.start_ms, prev[lane]); prev[lane] = r.end_ms; return {lane, chunk: r.chunk, ready: r.start_ms, start: st, end: r.end_ms}; });
};
const total = ops => Math.max(0, ...ops.map(o => o.end));
const sumLane = (ops, l) => ops.filter(o => o.lane === l).reduce((a, o) => a + o.end - o.start, 0);
const R1 = recOps(1), R4 = recOps(4);
const H0 = sumLane(R1, 0) || 5.6, K0 = sumLane(R1, 1) || 6, D0 = sumLane(R1, 2) || 6.5;
const cpRow = (m, d) => CP.find(r => r.memory === m && r.direction === d);
const PG = cpRow('pageable', 'h2d') && cpRow('pinned', 'h2d') ? cpRow('pageable', 'h2d').ms / cpRow('pinned', 'h2d').ms : 2;

/* ---------- the simulator ---------- */
function sim(p) {
  const f = p.page ? PG : 1, dur = [H0 / p.n * f, K0 * p.kx / p.n, D0 / p.n * f];
  const list = [];
  if (p.order === 0) for (let c = 0; c < p.n; c++) for (let o = 0; o < 3; o++) list.push([c, o]);
  else for (let o = 0; o < 3; o++) for (let c = 0; c < p.n; c++) list.push([c, o]);
  const eng = {}, sEnd = {}, ops = [];
  let host = 0;
  list.forEach(([c, o]) => {
    const s = c % p.ns, e = o === 1 ? 'k' : p.eng === 2 ? 'c' + o : 'c';
    const ready = Math.max(host, sEnd[s] || 0), start = Math.max(ready, eng[e] || 0), end = start + dur[o];
    eng[e] = end; sEnd[s] = end;
    if (p.page && o !== 1) host = end;
    ops.push({lane: o, chunk: c, ready, start, end});
  });
  return ops;
}
const toRects = ops => ops.flatMap(o => [...(o.start - o.ready > 1e-6 ? [{lane: o.lane, a: o.ready, b: o.start, hatch: 1}] : []), {lane: o.lane, a: o.start, b: o.end, fill: LC[o.lane], txt: o.chunk}]);

const NS = [1, 2, 4, 8, 16, 32], SS = [1, 2, 3, 4, 8];
const P = {n: 8, ns: 4, kx: 1, order: 0, eng: 2, page: 0, rs: 1};
function drawSim() {
  const ops = sim(P), tot = total(ops), serial = H0 + K0 * P.kx + D0;
  const rops = P.rs ? R4 : R1, T = Math.max(tot, total(rops), 1e-3);
  $('aKV').innerHTML = [[nf(tot, 2), S_.k[0]], ['×' + nf(serial / tot, 2), S_.k[1]], [nf(K0 * P.kx / tot * 100) + '%', S_.k[2]]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  $('aL').innerHTML = `<span class="tag mod">${G.t('model')}</span> ${S_.modelL(P.n, P.ns)}`;
  drawTL($('aG'), S_.lanes, toRects(ops), T, S_.ms);
  $('aRL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> ${S_.recL(P.rs ? 4 : 1, esc(meta.device))}`;
  if (rops.length) drawTL($('aRG'), S_.lanes, toRects(rops), T, S_.ms);
  let txt;
  if (P.page) txt = S_.tPage(nf(PG, 2));
  else if (P.n === 1) txt = S_.tN1;
  else if (P.ns === 1) txt = S_.t1;
  else if (P.eng === 1 && P.order === 0) txt = S_.tE1;
  else { const b = [0, 1, 2].map(l => sumLane(ops, l)), i = b.indexOf(Math.max(...b)); txt = S_.tOK(nf(tot, 2), S_.laneNames[i], nf(b[i], 2)); }
  $('aT').textContent = txt;
}
const recSeg = () => seg($('aRS'), S_.recSeg, P.rs, i => { P.rs = i; drawSim(); });
seg($('aN'), NS.map(String), NS.indexOf(P.n), i => { P.n = NS[i]; drawSim(); });
seg($('aS'), SS.map(String), SS.indexOf(P.ns), i => { P.ns = SS[i]; P.rs = P.ns === 1 ? 0 : 1; recSeg(); drawSim(); });
seg($('aO'), S_.orders, P.order, i => { P.order = i; drawSim(); });
seg($('aE'), ['1', '2'], 1, i => { P.eng = i + 1; drawSim(); });
seg($('aM'), S_.mems, 0, i => { P.page = i; drawSim(); });
const kSet = () => { P.kx = 2 ** +$('aK').value; $('aKv').textContent = '×' + nf(P.kx, P.kx < 1 ? 2 : P.kx % 1 ? 2 : 0); };
$('aK').addEventListener('input', () => { kSet(); drawSim(); });
kSet(); recSeg();
safe(drawSim);
new ResizeObserver(() => safe(drawSim)).observe($('aF'));

/* ---------- predict answer ---------- */
safe(() => {
  if (!R1.length || !R4.length) return;
  const a = total(R1), b = total(R4);
  $('pK').innerHTML = [[nf(a, 2), S_.pk[0]], [nf(b, 2), S_.pk[1]], ['×' + nf(a / b, 2), S_.pk[2]]].map(x => `<div><b>${x[0]}</b>${x[1]}</div>`).join('');
});

/* ---------- host and device timelines ---------- */
const HS = (() => {
  const call = (a, b, txt) => ({lane: 0, a, b, fill: 'var(--mut)', txt}), wait = (a, b) => ({lane: 0, a, b, hatch: 1});
  const own = (a, b) => ({lane: 0, a, b, fill: 'var(--au)', txt: S_.own});
  const dev = (o, a, b) => ({lane: 1, a, b, fill: LC[o], txt: ['H2D', 'kernel', 'D2H'][o]});
  const blocking = [call(0, .4), wait(.4, 3.4), dev(0, .4, 3.4), call(3.4, 3.8), dev(1, 3.8, 6.8), call(3.8, 4.2), wait(4.2, 9.8), dev(2, 6.8, 9.8), own(9.8, 14.8)];
  return [blocking,
    [call(0, .4), dev(0, .4, 3.4), call(.4, .8), dev(1, 3.4, 6.4), call(.8, 1.2), dev(2, 6.4, 9.4), own(1.2, 6.2), call(6.2, 6.6, S_.sync), wait(6.6, 9.4)],
    blocking];
})();
let hI = 1;
function drawHost() {
  drawTL($('hG'), [S_.hostL, S_.devL], HS[hI], 16, S_.time + ' →');
  $('hL').textContent = S_.hostLbl[hI];
  $('hT').textContent = S_.hostT[hI];
}
seg($('hN'), S_.host.map(esc), hI, i => { hI = i; drawHost(); });
new ResizeObserver(() => safe(drawHost)).observe($('hF'));

/* ---------- pinned vs pageable ---------- */
safe(() => {
  const rows = [cpRow('pageable', 'h2d'), cpRow('pinned', 'h2d'), cpRow('pinned', 'd2h')];
  if (rows.some(r => !r)) return;
  bars($('cB'), rows.map((r, i) => ({label: S_.cRows[i], value: r.gbps, cls: i ? 'lo' : '', text: nf(r.gbps, 2) + ' ' + S_.gbs})));
  $('cL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> ${S_.cL(esc(meta.device))}`;
  $('cT').textContent = S_.cT(nf(rows[1].gbps / rows[0].gbps, 2), nf(rows[1].gbps / 15.75 * 100));
});

/* ---------- recorded totals ---------- */
safe(() => {
  if (!R1.length || !R4.length) return;
  const a = total(R1), b = total(R4), m = total(sim({n: 8, ns: 4, kx: 1, order: 0, eng: 2, page: 0}));
  bars($('rB'), [{label: S_.rRows[0], value: a, text: nf(a, 2)}, {label: S_.rRows[1], value: b, cls: 'lo', text: nf(b, 2)}, {label: S_.rRows[2], value: m, cls: 'md', text: nf(m, 2)}]);
  $('rL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> ${S_.rL(esc(meta.device))}`;
  const h1 = sumLane(R1, 0) / R1.filter(o => o.lane === 0).length;
  // copies in of the 4-stream run that had a copy out running beside them for most of their time
  const d4 = R4.filter(o => o.lane === 2), ov = o => d4.reduce((s, d) => s + Math.max(0, Math.min(o.end, d.end) - Math.max(o.start, d.start)), 0);
  const both = R4.filter(o => o.lane === 0 && ov(o) > (o.end - o.start) / 2);
  const h4 = both.length ? both.reduce((s, o) => s + o.end - o.start, 0) / both.length : h1;
  $('rK').innerHTML = [['×' + nf(a / b, 2), S_.rK[0]], [nf(h1, 2), S_.rK[1]], [nf(h4, 2), S_.rK[2]]].map(x => `<div><b>${x[0]}</b>${x[1]}</div>`).join('');
  $('rT').textContent = S_.rT(nf(a / b, 2), nf(m, 2), nf(b, 2), nf(h1, 2), nf(h4, 2));
});

/* ---------- double buffering model ---------- */
let bI = 1;
function bufSim(two) {
  const LD = 1, CO = 1.2, n = 6, r = [];
  let lEnd = 0, cEnd = 0;
  for (let k = 0; k < n; k++) {
    const ls = two ? (k === 0 ? 0 : Math.max(lEnd, k >= 2 ? r.filter(x => x.lane === 1)[k - 2].b : 0)) : cEnd;
    lEnd = ls + LD; r.push({lane: 0, a: ls, b: lEnd, fill: 'var(--cu)', txt: k});
    const cs = Math.max(lEnd, cEnd); cEnd = cs + CO; r.push({lane: 1, a: cs, b: cEnd, fill: 'var(--te)', txt: k});
  }
  return {r, t: cEnd};
}
function drawBuf() {
  const one = bufSim(false), two = bufSim(true), cur = bI ? two : one;
  drawTL($('bG'), S_.bLane, cur.r, one.t, S_.units);
  $('bL').textContent = S_.bL[bI];
  $('bT').textContent = bI ? S_.bT2(nf(two.t, 1), nf(one.t, 1)) : S_.bT1(nf(one.t, 1));
}
seg($('bN'), S_.bN, bI, i => { bI = i; drawBuf(); });
new ResizeObserver(() => safe(drawBuf)).observe($('bF'));
}
