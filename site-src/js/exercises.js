/* Exercises page: auto-graded tasks for each group of chapters, the predictions scoreboard.
   The instructors page loads this file too, for the answer-key values that come from the
   recorded runs and for printing the handout. Every widget checks that its elements exist. */
{
const {$, esc, nf, safe, rec, store, lang} = G;
const RU = lang === 'ru';
const S = RU ? {
  check: 'Проверить', next: 'Другое задание', reset: 'Сначала', solved: 'решено', of: 'из',
  exSolved: 'упражнений решено', preds: 'прогнозов в главах', forget: 'Забыть мои ответы', forgot: 'Ответы в этом браузере удалены.',
  num: 'Введите число.', both: 'Ответьте на оба вопроса.', all: 'Выберите ответ в каждой строке.',
  e1q: c => `Блок из 128 потоков (4 варпа) выполняет <code>if (${esc(c)}) { 10 инструкций } else { 10 инструкций }</code>.`,
  e1a: 'Сколько варпов из 4 расходятся?', e1b: 'Сколько инструкций выдадут 4 варпа на этот if/else всего?',
  warp: 'варп', div: 'расходится', uni: 'не расходится',
  e1ok: (d, n) => `Расходящихся варпов: ${d} из 4; каждый расходящийся варп проходит обе ветки: 4 × 10 + ${d} × 10 = ${n}.`,
  e1no: (d, n) => `Расходящихся варпов: ${d}, инструкций: ${n}. Ниже маска каждого варпа: медь — then, бирюза — else.`,
  e2q: (t, e) => `Указатель <code>${t}* p</code> выровнен на 256 байт, <code>i</code> — номер потока в варпе (0…31). Каждый поток читает <code>${esc(e)}</code>.`,
  e2a: 'Сколько 32-байтных секторов затрагивает варп?',
  e2fb: (s, u, m) => `Секторов: ${s}; варп перевозит ${m} байт, из которых нужны ${u} (${nf(u / m * 100)}%).`,
  e2rec: (s, g, g1) => `В главе 3 копия с шагом ${s} записана со скоростью ${g} ГБ/с против ${g1} ГБ/с с шагом 1.`,
  e2off: (o, g, g1) => `Смещение на ${o} элементов в записанном прогоне: ${g} ГБ/с против ${g1} ГБ/с без смещения — лишний сектор на варп почти ничего не стоит.`,
  e3qa: (w, r, c) => `<code>__shared__ float t[32][${w}];</code> В каком банке лежит <code>t[${r}][${c}]</code>?`,
  e3qb: a => `Слово по байтовому смещению <code>${a}</code> в общей памяти. В каком оно банке?`,
  e3qc: (d, e) => `${d} Поток с номером <code>lane</code> (0…31) читает <code>${esc(e)}</code>. Какова степень конфликта (сколько проходов нужно банкам)?`,
  e3a: 'Банк (0–31)', e3b: 'Степень конфликта',
  e3fa: (i, b) => `Индекс слова ${i}, банк = ${i} mod 32 = ${b}.`,
  e3fb: d => (d === 1 ? 'Степень 1: ни у одного банка не просят двух разных слов (одинаковое слово раздаётся всем сразу, это не конфликт).' : `Степень ${d}: в самом нагруженном банке ${d} разных ${d % 10 >= 2 && d % 10 <= 4 && (d % 100 < 12 || d % 100 > 14) ? 'слова' : 'слов'} (одинаковое слово раздаётся всем сразу, это не конфликт).`) + ' Ниже — число разных слов в каждом банке.',
  e3rec: (s, x) => `Записано в главе 4: шаг ${s} медленнее шага 1 в ${x} раза.`,
  ordHint: 'Нажимайте ядра от самого быстрого к самому медленному.', ordPick: 'Ваш порядок', ordCheck: 'Проверить порядок',
  ordOk: 'Порядок совпадает с записанным (времена, различающиеся меньше чем на 3%, считаются равными).',
  ordNo: k => `Совпало позиций: ${k} из 4. Записанные времена:`,
  ms: 'мс', model: 'модель', rec: 'записано',
  e6k: 'Ядро', e6F: 'операций с плавающей точкой', e6B: 'байт (минимум, по коду)', e6t: 'время',
  e6a: 'Арифметическая интенсивность, FLOP/байт', e6b: 'Какая крыша над этой точкой?', mem: 'память', cmp: 'вычисления',
  e6fb: (i, g, roof, pct, mb) => `Интенсивность ${i} FLOP/байт; ядро достигает ${g} ГФЛОП/с, крыша при этой интенсивности — ${roof} ГФЛОП/с (${pct}%). Ограничение — ${mb ? 'пропускная способность памяти' : 'вычисления'}.`,
  e6naive: ' Наивное ядро на самом деле перевозит гораздо больше минимума: каждый элемент читается многократно. Поэтому оно так далеко под крышей.',
  axI: 'FLOP/байт', axP: 'ГФЛОП/с', roofL: 'крыша (паспорт, около)',
  e7q: (c, h, k, d) => `${c} частей, у каждой копирование на GPU ${h} мс, ядро ${k} мс, копирование обратно ${d} мс. Копирование туда, ядро и копирование обратно идут на трёх разных движках.`,
  e7a: 'Всё в одном потоке, мс', e7b: 'Конвейер в нескольких потоках, мс',
  e7fb: (s, p) => `Последовательно: ${s} мс. Конвейер: первая часть проходит все три стадии, дальше каждую следующую задерживает самая длинная стадия: ${p} мс.`,
  e7rec: (a, b, x) => `Записано в главе 10: один поток (stream) — ${a} мс, четыре потока — ${b} мс, в ${x} раза быстрее.`,
  rows: ['туда', 'ядро', 'обратно'],
  e8q: s => `Оценки одной строки, по одной за раз: <code>${s}</code>. Онлайн-softmax хранит текущий максимум m и сумму l = Σ exp(xⱼ − m).`,
  e8a: 'Чему равна l после последней оценки?',
  e8fb: 'Шаги: при росте максимума старая сумма умножается на exp(m − m′).',
  e9q: 'Для каждой строки выберите, PTX это или SASS.',
  e9fb: k => `Верно ${k} из 6. PTX: строчные мнемоники с суффиксами типов и виртуальные регистры %r, %f, %p. SASS: прописные мнемоники, физические регистры R0…R255 и константный банк c[0x0][…].`,
  predNone: 'В этом браузере пока нет прогнозов. Они появятся, когда вы ответите на блок «Предскажите» в любой главе.',
  predLoad: 'Читаю главы…', chap: 'Глава', made: 'сделано', right: 'верно', open: 'открыть',
  predNoPage: 'страница главы недоступна',
  predOff: 'Главы не удалось прочитать (страница открыта как файл?). Ваши прогнозы:',
  predSum: (m, r) => `Сделано прогнозов: ${m}, верных: ${r}.`,
  keyCnt: (lo, hi, n) => `от ${lo} до ${hi} при ${n} потоках`,
} : {
  check: 'Check', next: 'Another one', reset: 'Start over', solved: 'solved', of: 'of',
  exSolved: 'exercises solved', preds: 'predictions in chapters', forget: 'Forget my answers', forgot: 'Answers in this browser removed.',
  num: 'Enter a number.', both: 'Answer both questions.', all: 'Choose an answer on every line.',
  e1q: c => `A block of 128 threads (4 warps) runs <code>if (${esc(c)}) { 10 instructions } else { 10 instructions }</code>.`,
  e1a: 'How many of the 4 warps diverge?', e1b: 'How many instructions do the 4 warps issue for this if/else in total?',
  warp: 'warp', div: 'diverges', uni: 'uniform',
  e1ok: (d, n) => `Diverging warps: ${d} of 4; each diverging warp walks both branches: 4 × 10 + ${d} × 10 = ${n}.`,
  e1no: (d, n) => `Diverging warps: ${d}; instructions: ${n}. Below, the mask of each warp: copper is then, teal is else.`,
  e2q: (t, e) => `Pointer <code>${t}* p</code> is aligned to 256 bytes, <code>i</code> is the thread's lane (0…31). Each thread reads <code>${esc(e)}</code>.`,
  e2a: 'How many 32-byte sectors does the warp touch?',
  e2fb: (s, u, m) => `Sectors: ${s}; the warp moves ${m} bytes, of which ${u} are used (${nf(u / m * 100)}%).`,
  e2rec: (s, g, g1) => `Chapter 3 recorded the copy with stride ${s} at ${g} GB/s, against ${g1} GB/s at stride 1.`,
  e2off: (o, g, g1) => `An offset of ${o} elements in the recorded run: ${g} GB/s against ${g1} GB/s without it. One extra sector per warp costs almost nothing.`,
  e3qa: (w, r, c) => `<code>__shared__ float t[32][${w}];</code> Which bank holds <code>t[${r}][${c}]</code>?`,
  e3qb: a => `A word at byte offset <code>${a}</code> in shared memory. Which bank is it in?`,
  e3qc: (d, e) => `${d} The thread in lane <code>lane</code> (0…31) reads <code>${esc(e)}</code>. What is the conflict degree (how many passes the banks need)?`,
  e3a: 'Bank (0–31)', e3b: 'Conflict degree',
  e3fa: (i, b) => `Word index ${i}, bank = ${i} mod 32 = ${b}.`,
  e3fb: d => (d === 1 ? 'Degree 1: no bank is asked for two different words (the same word is broadcast to every reader, which is not a conflict).' : `Degree ${d}: the busiest bank holds ${d} different words (the same word is broadcast to every reader, which is not a conflict).`) + ' Below, the number of different words in each bank.',
  e3rec: (s, x) => `Recorded in chapter 4: stride ${s} is ${x} times slower than stride 1.`,
  ordHint: 'Click the kernels from fastest to slowest.', ordPick: 'Your order', ordCheck: 'Check the order',
  ordOk: 'Your order matches the record (times within 3% of each other count as equal).',
  ordNo: k => `${k} of 4 positions match. The recorded times:`,
  ms: 'ms', model: 'model', rec: 'recorded',
  e6k: 'Kernel', e6F: 'floating-point operations', e6B: 'bytes (minimum, from the code)', e6t: 'time',
  e6a: 'Arithmetic intensity, FLOP/byte', e6b: 'Which roof is above this point?', mem: 'memory', cmp: 'compute',
  e6fb: (i, g, roof, pct, mb) => `Intensity ${i} FLOP/byte; the kernel reaches ${g} GFLOP/s, and the roof at this intensity is ${roof} GFLOP/s (${pct}%). The limit is ${mb ? 'memory bandwidth' : 'compute'}.`,
  e6naive: ' The naive kernel actually moves far more than the minimum: every element is read many times. That is why it sits so far below the roof.',
  axI: 'FLOP/byte', axP: 'GFLOP/s', roofL: 'roof (datasheet, about)',
  e7q: (c, h, k, d) => `${c} chunks; each needs a copy to the GPU of ${h} ms, a kernel of ${k} ms and a copy back of ${d} ms. Copy in, kernel and copy out run on three different engines.`,
  e7a: 'All in one stream, ms', e7b: 'Pipelined over several streams, ms',
  e7fb: (s, p) => `In order: ${s} ms. Pipelined: the first chunk passes all three stages, then each further chunk is held up by the longest stage: ${p} ms.`,
  e7rec: (a, b, x) => `Recorded in chapter 10: one stream ${a} ms, four streams ${b} ms, ${x} times faster.`,
  rows: ['in', 'kernel', 'out'],
  e8q: s => `The scores of one row, arriving one at a time: <code>${s}</code>. Online softmax keeps a running maximum m and a sum l = Σ exp(xⱼ − m).`,
  e8a: 'What is l after the last score?',
  e8fb: 'The steps: when the maximum rises, the old sum is multiplied by exp(m − m′).',
  e9q: 'For each line, choose whether it is PTX or SASS.',
  e9fb: k => `${k} of 6 right. PTX: lowercase mnemonics with type suffixes, virtual registers %r, %f, %p. SASS: uppercase mnemonics, physical registers R0…R255 and the constant bank c[0x0][…].`,
  predNone: 'No predictions in this browser yet. They appear here once you answer a Predict block in any chapter.',
  predLoad: 'Reading the chapters…', chap: 'Chapter', made: 'made', right: 'right', open: 'open',
  predNoPage: 'chapter page not available',
  predOff: 'The chapters could not be read (is the page opened as a file?). Your predictions:',
  predSum: (m, r) => `Predictions made: ${m}, right: ${r}.`,
  keyCnt: (lo, hi, n) => `between ${lo} and ${hi} with ${n} threads`,
};

const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = a => a[rnd(0, a.length - 1)];
const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = rnd(0, i); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const num = el => { const v = parseFloat(String(el.value).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(v) ? v : null; };
const close = (a, b, rel = .02, abs = 1e-9) => a !== null && Math.abs(a - b) <= Math.max(abs, Math.abs(b) * rel);
const recTag = () => `<span class="tag rec">${G.t('recorded')}</span>`;
const modTag = () => `<span class="tag mod">${G.t('model')}</span>`;
const L32 = Array.from({length: 32}, (_, i) => i);

/* feedback line */
function fb(el, ok, html) {
  el.hidden = false; el.className = 'fb ' + (ok ? 'ok' : 'no');
  el.innerHTML = `<b>${ok ? G.t('right') : G.t('notQuite')}</b> ${html}`;
}
function say(el, html) { el.hidden = false; el.className = 'fb'; el.innerHTML = html; }

/* progress: solved exercises kept as gft.ex.<name> */
const EX = ['warp', 'sectors', 'bank', 'degree', 'fix', 'order-red', 'order-ten', 'err', 'roofline', 'pipe', 'softmax', 'ptx', 'ffma', 'race-line', 'race-mem', 'race-fix', 'counter', 'softmax-why'];
const isSolved = n => !!store('ex.' + n);
function solved(n, ok) { if (ok) { store('ex.' + n, 1); } progress(); }
function predKeys() { const k = []; try { for (let i = 0; i < localStorage.length; i++) { const s = localStorage.key(i); if (s && s.startsWith('gft.pred.')) k.push(s.slice(9)); } } catch (e) {} return k.sort(); }
function progress() {
  const el = $('xProg'); if (!el) return;
  const n = EX.filter(isSolved).length;
  el.innerHTML = `<div><b>${n} / ${EX.length}</b>${S.exSolved}</div><div><b>${predKeys().length}</b>${S.preds}</div>`;
  document.querySelectorAll('[data-ex-mark]').forEach(a => {
    const parts = a.dataset.exMark.split(' '), k = parts.filter(isSolved).length;
    a.querySelector('.st').textContent = `${k} / ${parts.length}`;
    a.classList.toggle('done', k === parts.length);
  });
}
function enter(inputs, go) { inputs.forEach(i => i && i.addEventListener('keydown', e => { if (e.key === 'Enter') go(); })); }

/* ---------- multiple choice blocks written in the page: .mc[data-right][data-ex] ---------- */
function mcs() {
  document.querySelectorAll('.mc').forEach(box => {
    box.querySelector('.opts').addEventListener('click', e => {
      const b = e.target.closest('.btn'); if (!b) return;
      const o = b.dataset.o, right = box.dataset.right;
      box.querySelectorAll('.opts .btn').forEach(x => {
        x.classList.toggle('on', x === b);
        x.classList.toggle('right', x.dataset.o === right && o === right);
        x.classList.toggle('wrong', x === b && o !== right);
      });
      box.querySelectorAll('.why').forEach(w => { w.hidden = !(w.dataset.o === o || w.dataset.o === '*'); });
      const f = box.querySelector('.fb');
      if (f) { f.hidden = false; f.className = 'fb ' + (o === right ? 'ok' : 'no'); f.innerHTML = `<b>${o === right ? G.t('right') : G.t('notQuite')}</b>`; }
      solved(box.dataset.ex, o === right);
    });
  });
}

/* ---------- 1. divergence ---------- */
const E1T = [
  () => { const K = pick([16, 32, 40, 64, 100]); return {c: `threadIdx.x < ${K}`, f: t => t < K}; },
  () => { const g = pick([1, 4, 16, 32, 64]); return {c: `(threadIdx.x / ${g}) & 1`, f: t => ((t / g | 0) & 1) === 1}; },
  () => { const m = pick([2, 8, 32, 64]); return {c: `threadIdx.x % ${m} == 0`, f: t => t % m === 0}; },
  () => { const w = rnd(0, 3); return {c: `(threadIdx.x >> 5) == ${w}`, f: t => (t >> 5) === w}; },
  () => ({c: 'blockIdx.x % 2 == 0', f: () => true}),
];
function e1() {
  if (!$('e1Q')) return;
  let q;
  const gen = () => {
    q = pick(E1T)();
    const ws = [0, 1, 2, 3].map(w => L32.map(l => q.f(w * 32 + l)));
    q.ws = ws; q.d = ws.filter(m => m.some(Boolean) && !m.every(Boolean)).length; q.n = 40 + 10 * q.d;
    $('e1Q').innerHTML = S.e1q(q.c); $('e1A').value = ''; $('e1B').value = ''; $('e1F').hidden = true; $('e1M').innerHTML = '';
  };
  const go = () => {
    const a = num($('e1A')), b = num($('e1B'));
    if (a === null || b === null) { say($('e1F'), S.both); return; }
    const ok = a === q.d && b === q.n;
    fb($('e1F'), ok, ok ? S.e1ok(q.d, q.n) : S.e1no(q.d, q.n));
    $('e1M').innerHTML = q.ws.map((m, w) => { const dv = m.some(Boolean) && !m.every(Boolean); return `<div class="mrow"><span>${S.warp} ${w}</span><div class="cells">${m.map(v => `<i style="background:${v ? 'var(--cu)' : 'var(--te)'}"></i>`).join('')}</div><span class="${dv ? 'dv' : ''}">${dv ? S.div : S.uni}</span></div>`; }).join('');
    solved('warp', ok);
  };
  $('e1C').addEventListener('click', go); $('e1N').addEventListener('click', gen); enter([$('e1A'), $('e1B')], go);
  gen();
}

/* ---------- 2. sectors ---------- */
const TY = [{n: 'float', b: 4}, {n: 'double', b: 8}, {n: 'char', b: 1}];
function e2() {
  if (!$('e2Q')) return;
  let q;
  const gen = () => {
    const ty = pick([TY[0], TY[0], TY[1], TY[2]]), k = rnd(0, 3);
    let e, idx;
    if (k === 0) { const s = pick([1, 2, 3, 4, 8, 16, 32]); e = `p[i * ${s}]`; idx = l => l * s; q = {s}; }
    else if (k === 1) { const o = pick([1, 4, 8, 16]); e = `p[i + ${o}]`; idx = l => l + o; q = {o}; }
    else if (k === 2) { e = 'p[31 - i]'; idx = l => 31 - l; q = {}; }
    else { const d = pick([2, 4, 32]); e = `p[i / ${d}]`; idx = l => l / d | 0; q = {}; }
    const el = L32.map(idx), sec = new Set(el.map(x => (x * ty.b) >> 5));
    Object.assign(q, {ty, sec: sec.size, used: new Set(el).size * ty.b});
    $('e2Q').innerHTML = S.e2q(ty.n, e); $('e2A').value = ''; $('e2F').hidden = true;
  };
  const go = () => {
    const a = num($('e2A'));
    if (a === null) { say($('e2F'), S.num); return; }
    const ok = a === q.sec;
    let h = S.e2fb(q.sec, q.used, q.sec * 32);
    const st = rec('03-coalescing_stride', 'stride'), of = rec('03-coalescing_stride', 'offset');
    if (q.ty.b === 4 && q.s && st) { const r = st.find(x => x.stride === q.s), r1 = st[0]; if (r) h += ` ${recTag()} ` + S.e2rec(q.s, nf(r.gbps, 0), nf(r1.gbps, 0)); }
    if (q.ty.b === 4 && q.o && of) { const r = of.find(x => x.offset === q.o), r0 = of[0]; if (r) h += ` ${recTag()} ` + S.e2off(q.o, nf(r.gbps, 0), nf(r0.gbps, 0)); }
    fb($('e2F'), ok, h); solved('sectors', ok);
  };
  $('e2C').addEventListener('click', go); $('e2N').addEventListener('click', gen); enter([$('e2A')], go);
  gen();
}

/* ---------- 3. banks ---------- */
function e3() {
  if (!$('e3Q')) return;
  let a, b;
  const genA = () => {
    if (Math.random() < .6) { const w = pick([32, 33]), r = rnd(1, 31), c = rnd(0, 31); a = {i: r * w + c}; $('e3Q').innerHTML = S.e3qa(w, r, c); }
    else { const i = rnd(40, 2047); a = {i}; $('e3Q').innerHTML = S.e3qb(i * 4); }
    a.bank = a.i % 32; $('e3A').value = ''; $('e3F').hidden = true;
  };
  const genB = () => {
    const k = rnd(0, 2);
    let d = '', e, w;
    if (k === 0) { const s = rnd(1, 33); d = '<code>__shared__ float s[1056];</code>'; e = `s[lane * ${s}]`; w = l => l * s; b = {s}; }
    else if (k === 1) { const W = pick([32, 33]), c = rnd(0, 31); d = `<code>__shared__ float t[32][${W}];</code>`; e = `t[lane][${c}]`; w = l => l * W + c; b = {}; }
    else { const q = pick([2, 4, 8]); d = '<code>__shared__ float s[64];</code>'; e = `s[lane / ${q}]`; w = l => l / q | 0; b = {}; }
    const per = L32.map(() => new Set());
    L32.forEach(l => { const x = w(l); per[x % 32].add(x); });
    b.h = per.map(p => p.size); b.deg = Math.max(...b.h);
    $('e3P').innerHTML = S.e3qc(d, e); $('e3B').value = ''; $('e3G').hidden = true; $('e3W').hidden = true;
  };
  const goA = () => {
    const v = num($('e3A')); if (v === null) { say($('e3F'), S.num); return; }
    const ok = v === a.bank; fb($('e3F'), ok, S.e3fa(a.i, a.bank)); solved('bank', ok);
  };
  const goB = () => {
    const v = num($('e3B')); if (v === null) { say($('e3G'), S.num); return; }
    const ok = v === b.deg; let h = S.e3fb(b.deg);
    const r = rec('04-banks_banks', 'stride');
    if (b.s && r) { const x = r.find(p => p.stride === b.s); if (x) h += ` ${recTag()} ` + S.e3rec(b.s, nf(x.ms / r[0].ms, 2)); }
    fb($('e3G'), ok, h); solved('degree', ok);
    const mx = Math.max(...b.h, 1); $('e3W').hidden = false;
    $('e3H').innerHTML = b.h.map((n, i) => `<i title="${RU ? 'банк' : 'bank'} ${i}: ${n}" style="height:${Math.max(2, n / mx * 100)}%;background:${n === b.deg && b.deg > 1 ? 'var(--cu)' : 'var(--te)'}"></i>`).join('');
  };
  $('e3C').addEventListener('click', goA); $('e3N').addEventListener('click', genA); enter([$('e3A')], goA);
  $('e3D').addEventListener('click', goB); $('e3M').addEventListener('click', genB); enter([$('e3B')], goB);
  genA(); genB();
}

/* ---------- ordering by recorded time: .ord[data-prog][data-table][data-key][data-items][data-labels] ---------- */
function ords() {
  document.querySelectorAll('.ord').forEach(box => {
    const r = rec(box.dataset.prog, box.dataset.table); if (!r) return;
    const items = box.dataset.items.split(','), labels = box.dataset.labels.split('|'), key = box.dataset.key;
    const ms = items.map(it => (r.find(x => String(x[key]) === it) || {}).ms);
    const order = [0, 1, 2, 3].sort((x, y) => ((x * 7 + 3) % 5) - ((y * 7 + 3) % 5));
    let seq = [];
    box.innerHTML = `<p class="lbl">${S.ordHint}</p><div class="row pool"></div><div class="lbl" style="margin-top:12px">${S.ordPick}</div><ol class="seqo"></ol>
      <div class="row"><button class="btn pri chk" disabled>${S.ordCheck}</button><button class="btn rs">${S.reset}</button></div><div class="fb" hidden role="status"></div><div class="obars"></div>`;
    const pool = box.querySelector('.pool'), so = box.querySelector('.seqo'), chk = box.querySelector('.chk'), f = box.querySelector('.fb'), ob = box.querySelector('.obars');
    const draw = () => {
      pool.innerHTML = order.map(i => `<button class="btn" data-i="${i}" ${seq.includes(i) ? 'disabled' : ''}><code>${esc(labels[i])}</code></button>`).join('');
      so.innerHTML = seq.map(i => `<li><code>${esc(labels[i])}</code></li>`).join('');
      chk.disabled = seq.length < 4;
    };
    pool.addEventListener('click', e => { const b = e.target.closest('.btn'); if (!b || b.disabled) return; seq.push(+b.dataset.i); draw(); });
    box.querySelector('.rs').addEventListener('click', () => { seq = []; f.hidden = true; ob.innerHTML = ''; draw(); });
    chk.addEventListener('click', () => {
      let ok = true;
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (ms[seq[i]] > ms[seq[j]] * 1.03) ok = false;
      const truth = [0, 1, 2, 3].sort((x, y) => ms[x] - ms[y]), k = seq.filter((v, i) => v === truth[i]).length;
      fb(f, ok, ok ? S.ordOk : S.ordNo(k));
      const lab = document.createElement('div'); lab.className = 'lbl'; lab.innerHTML = recTag();
      ob.innerHTML = ''; ob.appendChild(lab); const bb = document.createElement('div'); ob.appendChild(bb);
      const mn = Math.min(...ms);
      G.bars(bb, truth.map(i => ({label: `<code>${esc(labels[i])}</code>`, value: ms[i], cls: ms[i] === mn ? 'lo' : '', text: nf(ms[i], ms[i] < 1 ? 3 : 2) + ' ' + S.ms})));
      solved(box.dataset.ex, ok);
    });
    draw();
  });
}

/* the tensor-core error question: which power of ten separates the two accumulations */
function errRight() {
  const r = rec('07-tensor_tensor', 'gemm'); if (!r) return null;
  const a = r.find(x => x.kernel === 'fp16_in_fp32_acc'), b = r.find(x => x.kernel === 'fp16_in_fp16_acc');
  if (!a || !b) return null;
  const x = b.max_rel_err / a.max_rel_err;
  return {x, o: 'abcd'[Math.max(0, Math.min(3, Math.round(Math.log10(x))))]};
}
/* the counter question: how far below the thread count did the plain counter end */
function cntRight() {
  const r = rec('13-races_races', 'counter'); if (!r) return null;
  const p = r.filter(x => x.variant === 'plain'), n = p[0].threads, hi = Math.max(...p.map(x => x.result)), lo = Math.min(...p.map(x => x.result));
  return {lo, hi, n, o: hi === n ? 'a' : hi > n * .3 ? 'b' : 'c'};
}

/* ---------- 6. roofline ---------- */
const PEAK_BW = 616, PEAK_F = 13400; // GB/s and GFLOP/s, datasheet values for the RTX 2080 Ti, about
function roofKernels() {
  const out = [];
  const s = rec('01-workers_saxpy', 'size');
  if (s) { const r = s[s.length - 1]; out.push({id: 'saxpy', name: 'saxpy', what: `y = a·x + y, n = ${nf(r.n)}`, F: 2 * r.n, B: 12 * r.n, ms: r.ms, fl: '2n', by: '12n'}); }
  const rd = rec('05-reduction_reduce', 'steps');
  if (rd) { const r = rd.find(x => x.kernel === 'warp_shuffle'), N = 2 ** 25; if (r) out.push({id: 'reduce', name: 'warp_shuffle', what: `Σ x, n = 2²⁵`, F: N, B: 4 * N, ms: r.ms, fl: 'n', by: '4n'}); }
  const mm = rec('06-matmul_matmul', 'kernels');
  if (mm) { const r = mm.find(x => x.kernel === 'naive'), n = 2048; if (r) out.push({id: 'naive', name: 'matmul naive', what: `C = A·B, n = ${nf(n)}`, F: 2 * n ** 3, B: 12 * n * n, ms: r.ms, fl: '2n³', by: '3 · 4n²', naive: true}); }
  const tn = rec('07-tensor_tensor', 'gemm');
  if (tn) { const r = tn.find(x => x.kernel === 'sgemm_fp32'), n = 4096; if (r) out.push({id: 'sgemm', name: 'sgemm_fp32 (cuBLAS)', what: `C = A·B, n = ${nf(n)}`, F: 2 * n ** 3, B: 12 * n * n, ms: r.ms, fl: '2n³', by: '3 · 4n²'}); }
  out.forEach(k => { k.I = k.F / k.B; k.gf = k.F / (k.ms * 1e6); k.roof = Math.min(PEAK_BW * k.I, PEAK_F); k.mb = PEAK_BW * k.I < PEAK_F; });
  return out;
}
const big = v => v >= 1e9 ? nf(v / 1e9, 2) + '·10⁹' : v >= 1e6 ? nf(v / 1e6, 1) + '·10⁶' : nf(v);
function drawRoof(svg, pts) {
  const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
  const ml = 58, mr = 12, mt = 12, mb = 38, x0 = Math.log10(.05), x1 = Math.log10(2000), y0 = 1, y1 = Math.log10(30000);
  const X = v => ml + (Math.log10(v) - x0) / (x1 - x0) * (W - ml - mr), Y = v => H - mb - (Math.log10(v) - y0) / (y1 - y0) * (H - mt - mb);
  let g = '';
  for (let e = -1; e <= 3; e++) { const v = 10 ** e; g += `<line x1="${X(v)}" x2="${X(v)}" y1="${mt}" y2="${H - mb}" stroke="var(--ln)"/><text class="ax" x="${X(v)}" y="${H - mb + 16}" text-anchor="middle">${v < 1 ? v : nf(v)}</text>`; }
  for (let e = 1; e <= 4; e++) { const v = 10 ** e; g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)"/><text class="ax" x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end">${nf(v)}</text>`; }
  g += `<text class="ax" x="${W - mr}" y="${H - 4}" text-anchor="end">${S.axI}</text><text class="ax" x="${ml + 4}" y="${mt + 12}">${S.axP}</text>`;
  const ridge = PEAK_F / PEAK_BW, xs = .05, ys = PEAK_BW * xs;
  g += `<path d="M${X(xs)},${Y(ys)} L${X(ridge)},${Y(PEAK_F)} L${X(2000)},${Y(PEAK_F)}" fill="none" stroke="var(--au)" stroke-width="2.5" stroke-dasharray="7 4"/>`;
  const rfit = X(ridge) + 8 + S.roofL.length * 7.4 <= W - mr; // else it ends at the right edge
  g += `<text class="lb" x="${rfit ? X(ridge) + 8 : W - mr}" y="${Y(PEAK_F) + 18}" text-anchor="${rfit ? 'start' : 'end'}" style="fill:var(--au);font-size:13px">${S.roofL}</text>`;
  pts.forEach(p => {
    g += `<circle cx="${X(p.I)}" cy="${Y(p.gf)}" r="${p.cur ? 7 : 4.5}" fill="${p.cur ? 'var(--cu)' : 'var(--mut)'}" stroke="var(--s2)" stroke-width="2"/>`;
    const right = X(p.I) < W * .6;
    g += `<text x="${X(p.I) + (right ? 11 : -11)}" y="${Y(p.gf) + 4}" text-anchor="${right ? 'start' : 'end'}" style="font-size:13px;${p.cur ? 'font-weight:600' : 'fill:var(--mut)'}">${esc(p.name)}</text>`;
  });
  svg.innerHTML = g;
}
function e6() {
  if (!$('e6K')) return;
  const ks = roofKernels(); if (!ks.length) return;
  let cur = 0, bound = null, done = new Set();
  const show = () => {
    const k = ks[cur];
    $('e6T').innerHTML = `<table><tbody>
      <tr><th>${S.e6k}</th><td><code>${esc(k.name)}</code>: ${esc(k.what)}</td></tr>
      <tr><th>${S.e6F} ${modTag()}</th><td class="num">${k.fl} = ${big(k.F)}</td></tr>
      <tr><th>${S.e6B} ${modTag()}</th><td class="num">${k.by} = ${big(k.B)}</td></tr>
      <tr><th>${S.e6t} ${recTag()}</th><td class="num">${nf(k.ms, k.ms < 1 ? 4 : 3)} ${S.ms}</td></tr></tbody></table>`;
    $('e6A').value = ''; $('e6F').hidden = true; bound = null;
    $('e6B').querySelectorAll('.btn').forEach(b => b.classList.remove('on'));
    redraw();
  };
  const redraw = () => drawRoof($('e6G'), ks.filter((k, i) => done.has(i)).map((k, i) => ({...k, cur: ks.indexOf(k) === cur})));
  G.seg($('e6K'), ks.map(k => `<code>${esc(k.name)}</code>`), 0, i => { cur = i; show(); });
  $('e6B').addEventListener('click', e => { const b = e.target.closest('.btn'); if (!b) return; bound = b.dataset.o; $('e6B').querySelectorAll('.btn').forEach(x => x.classList.toggle('on', x === b)); });
  const go = () => {
    const k = ks[cur], v = num($('e6A'));
    if (v === null || !bound) { say($('e6F'), S.both); return; }
    const ok = close(v, k.I, .03) && (bound === 'm') === k.mb;
    fb($('e6F'), ok, S.e6fb(nf(k.I, k.I < 1 ? 3 : 1), nf(k.gf, 0), nf(k.roof, 0), nf(k.gf / k.roof * 100, 0), k.mb) + (k.naive ? S.e6naive : '') + ` ${recTag()} ${modTag()}`);
    done.add(cur); redraw();
    solved('roofline', ok);
  };
  $('e6C').addEventListener('click', go); enter([$('e6A')], go);
  new ResizeObserver(() => safe(redraw)).observe($('e6W'));
  show();
}

/* ---------- 7. pipeline ---------- */
function e7() {
  if (!$('e7Q')) return;
  let q;
  const gen = () => {
    const c = pick([4, 6, 8]), h = rnd(1, 4), k = rnd(1, 4), d = rnd(1, 4);
    q = {c, h, k, d, s: c * (h + k + d), p: h + k + d + (c - 1) * Math.max(h, k, d)};
    $('e7Q').innerHTML = S.e7q(c, h, k, d); $('e7A').value = ''; $('e7B').value = ''; $('e7F').hidden = true; $('e7T').innerHTML = '';
  };
  const timeline = () => {
    // greedy schedule: each engine runs its chunks in order, a stage starts when the previous stage of the chunk is done
    const st = [q.h, q.k, q.d], free = [0, 0, 0], box = [[], [], []];
    for (let i = 0; i < q.c; i++) { let t = 0; for (let e = 0; e < 3; e++) { const s = Math.max(t, free[e]); box[e].push([s, st[e]]); t = free[e] = s + st[e]; } }
    const T = Math.max(...free), col = ['var(--au)', 'var(--cu)', 'var(--te)'];
    return box.map((r, e) => `<div class="tl"><span>${S.rows[e]}</span><div>${r.map(([s, w], i) => `<i style="left:${s / T * 100}%;width:${w / T * 100}%;background:${col[e]}">${i}</i>`).join('')}</div></div>`).join('');
  };
  const go = () => {
    const a = num($('e7A')), b = num($('e7B'));
    if (a === null || b === null) { say($('e7F'), S.both); return; }
    const ok = a === q.s && b === q.p;
    let h = S.e7fb(q.s, q.p) + ` ${modTag()}`;
    const r = rec('10-async_streams', 'timeline');
    if (r) {
      const end = n => Math.max(...r.filter(x => x.streams === n).map(x => x.end_ms));
      const e1 = end(1), e4 = end(4);
      if (e1 && e4) h += ` ${recTag()} ` + S.e7rec(nf(e1, 2), nf(e4, 2), nf(e1 / e4, 2));
    }
    fb($('e7F'), ok, h); $('e7T').innerHTML = timeline(); solved('pipe', ok);
  };
  $('e7C').addEventListener('click', go); $('e7N').addEventListener('click', gen); enter([$('e7A'), $('e7B')], go);
  gen();
}

/* ---------- 8. online softmax ---------- */
function e8() {
  if (!$('e8Q')) return;
  let q;
  const gen = () => {
    const n = rnd(3, 4), xs = Array.from({length: n}, () => rnd(0, 6));
    if (xs[0] === Math.max(...xs)) xs.reverse();
    let m = -Infinity, l = 0; const steps = [];
    xs.forEach(x => { const m2 = Math.max(m, x); l = l * Math.exp(m - m2) + Math.exp(x - m2); m = m2; steps.push([x, m, l]); });
    q = {xs, l, steps};
    $('e8Q').innerHTML = S.e8q(xs.join(', ')); $('e8A').value = ''; $('e8F').hidden = true;
  };
  const go = () => {
    const v = num($('e8A')); if (v === null) { say($('e8F'), S.num); return; }
    const ok = close(v, q.l, .005, .002);
    fb($('e8F'), ok, `l = ${nf(q.l, 4)}. ${S.e8fb}<table class="sm"><thead><tr><th class="n">x</th><th class="n">m</th><th class="n">l</th></tr></thead><tbody>${q.steps.map(s => `<tr><td class="n">${s[0]}</td><td class="n">${s[1]}</td><td class="n">${nf(s[2], 4)}</td></tr>`).join('')}</tbody></table>`);
    solved('softmax', ok);
  };
  $('e8C').addEventListener('click', go); $('e8N').addEventListener('click', gen); enter([$('e8A')], go);
  gen();
}

/* ---------- 9. PTX or SASS ---------- */
const PTX = ['ld.param.u32 %r2, [_Z9axpy_reluifPKfPf_param_0];', 'mad.lo.s32 %r1, %r3, %r4, %r5;', 'setp.ge.s32 %p1, %r1, %r2;', '@%p1 bra $L__BB0_2;', 'ld.global.nc.f32 %f2, [%rd6];', 'fma.rn.f32 %f4, %f2, %f1, %f3;', 'max.f32 %f6, %f4, %f5;', 'st.global.f32 [%rd7], %f6;', 'cvta.to.global.u64 %rd3, %rd2;'];
const SASS = ['S2R R4, SR_CTAID.X ;', 'IMAD R4, R4, c[0x0][0x0], R3 ;', 'ISETP.GE.AND P0, PT, R4, c[0x0][0x160], PT ;', '@P0 EXIT ;', 'LDG.E.CONSTANT.SYS R2, [R2] ;', 'FFMA R7, R2, c[0x0][0x164], R7 ;', 'FMNMX R7, RZ, R7, !PT ;', 'STG.E.SYS [R4], R7 ;', 'IMAD.WIDE R4, R4, R5, c[0x0][0x170] ;'];
function e9() {
  if (!$('e9L')) return;
  let q, ans;
  const gen = () => {
    q = shuffle([...shuffle(PTX).slice(0, 3).map(s => [s, 'p']), ...shuffle(SASS).slice(0, 3).map(s => [s, 's'])]);
    ans = q.map(() => null);
    $('e9L').innerHTML = q.map(([s], i) => `<div class="ps" data-i="${i}"><code>${esc(s)}</code><span class="seg"><button class="btn" data-o="p">PTX</button><button class="btn" data-o="s">SASS</button></span></div>`).join('');
    $('e9F').hidden = true;
  };
  $('e9L').addEventListener('click', e => {
    const b = e.target.closest('.btn'); if (!b) return;
    const row = b.closest('.ps'); ans[+row.dataset.i] = b.dataset.o;
    row.querySelectorAll('.btn').forEach(x => x.classList.toggle('on', x === b));
  });
  const go = () => {
    if (ans.includes(null)) { say($('e9F'), S.all); return; }
    let k = 0;
    document.querySelectorAll('#e9L .ps').forEach((row, i) => { const ok = ans[i] === q[i][1]; k += ok; row.classList.toggle('bad', !ok); row.classList.toggle('good', ok); });
    fb($('e9F'), k === 6, S.e9fb(k)); solved('ptx', k === 6);
  };
  $('e9C').addEventListener('click', go); $('e9N').addEventListener('click', gen);
  gen();
}

/* ---------- predictions scoreboard ---------- */
async function preds() {
  const el = $('pS'); if (!el) return;
  const keys = predKeys(), val = k => { try { return localStorage.getItem('gft.pred.' + k); } catch (e) { return null; } };
  if (!keys.length) { el.innerHTML = `<p class="m">${S.predNone}</p>`; return; }
  el.innerHTML = `<p class="m">${S.predLoad}</p>`;
  const chs = window.CHAPTERS || [];
  const pages = await Promise.all(chs.map(async c => {
    try {
      const r = await fetch(c.slug + '.html'); if (!r.ok) return null;
      const d = new DOMParser().parseFromString(await r.text(), 'text/html');
      return [...d.querySelectorAll('.predict[id]')].map(p => ({id: p.id, right: p.dataset.right, q: (p.querySelector('p') || {}).textContent || p.id}));
    } catch (e) { return null; }
  }));
  if (pages.every(p => p === null)) {
    el.innerHTML = `<p class="m">${S.predOff}</p><ul>${keys.map(k => `<li><code>${esc(k)}</code>: ${esc((val(k) || '').toUpperCase())}</li>`).join('')}</ul>`;
    return;
  }
  let made = 0, right = 0, rows = '';
  const seen = new Set();
  chs.forEach((c, i) => {
    const ps = pages[i]; if (!ps || !ps.length) return;
    const mine = ps.filter(p => keys.includes(p.id));
    const rt = mine.filter(p => val(p.id) === p.right).length;
    made += mine.length; right += rt; mine.forEach(p => seen.add(p.id));
    const list = ps.map(p => { const v = val(p.id), cls = v === null ? '' : v === p.right ? 'ok' : 'no'; return `<li class="${cls}"><a href="${c.slug}.html#${encodeURIComponent(p.id)}">${esc(p.q.trim().slice(0, 110))}</a>${v ? ` <b>${esc(v.toUpperCase())}</b>` : ''}</li>`; }).join('');
    rows += `<tr><td data-l="${S.chap}"><a href="${c.slug}.html">${c.n}. ${esc(c[lang][0])}</a><ul class="pl">${list}</ul></td><td class="n" data-l="${S.made}">${mine.length} / ${ps.length}</td><td class="n" data-l="${S.right}">${rt}</td></tr>`;
  });
  const orphan = keys.filter(k => !seen.has(k));
  el.innerHTML = `<p>${S.predSum(made, right)}</p><table class="stack"><thead><tr><th>${S.chap}</th><th class="n">${S.made}</th><th class="n">${S.right}</th></tr></thead><tbody>${rows}</tbody></table>` +
    (orphan.length ? `<p class="m" style="margin-top:12px">${orphan.map(k => `<code>${esc(k)}</code>`).join(' ')}: ${S.predNoPage}</p>` : '');
}

/* ---------- answer key and handout on the instructors page ---------- */
function keys() {
  const ordKey = (id, prog, table, key) => {
    const el = $(id), r = rec(prog, table); if (!el || !r) return;
    const items = el.dataset.items.split(',');
    const rows = items.map(it => r.find(x => String(x[key]) === it)).filter(Boolean).sort((a, b) => a.ms - b.ms);
    el.innerHTML = rows.map(x => `<code>${esc(x[key])}</code> <span class="num">${nf(x.ms, x.ms < 1 ? 4 : 3)} ${S.ms}</span>`).join(' &lt; ');
  };
  ordKey('kOrdRed', '05-reduction_reduce', 'steps', 'kernel');
  ordKey('kOrdTen', '07-tensor_tensor', 'gemm', 'kernel');
  const er = errRight(); if (er && $('kErr')) $('kErr').textContent = `${er.o.toUpperCase()} (×${nf(er.x, 0)})`;
  const cr = cntRight(); if (cr && $('kCnt')) $('kCnt').textContent = `${cr.o.toUpperCase()}: ${S.keyCnt(nf(cr.lo), nf(cr.hi), nf(cr.n))}`;
  const tb = $('kRoof');
  if (tb) tb.innerHTML = roofKernels().map(k => `<tr><td data-l="${S.e6k}"><code>${esc(k.name)}</code></td><td class="n" data-l="FLOP/B">${nf(k.I, k.I < 1 ? 3 : 1)}</td><td data-l="${S.e6b}">${k.mb ? S.mem : S.cmp}</td><td class="n" data-l="${S.axP}">${nf(k.gf, 0)}</td><td class="n" data-l="%">${nf(k.gf / k.roof * 100, 0)}%</td></tr>`).join('');
  const p = rec('10-async_streams', 'timeline');
  if (p && $('kPipe')) { const end = n => Math.max(...p.filter(x => x.streams === n).map(x => x.end_ms)); $('kPipe').textContent = `${nf(end(1), 2)} / ${nf(end(4), 2)} ${S.ms} = ×${nf(end(1) / end(4), 2)}`; }
  const hb = $('printHo');
  if (hb) hb.addEventListener('click', () => { document.body.classList.add('print-ho'); window.print(); });
  window.addEventListener('afterprint', () => document.body.classList.remove('print-ho'));
}

/* ---------- start ---------- */
safe(() => { const er = errRight(), box = $('mcErr'); if (er && box) { box.dataset.right = er.o; const s = $('errX'); if (s) s.textContent = nf(er.x, 0); } });
safe(() => { const cr = cntRight(), box = $('mcCnt'); if (cr && box) { box.dataset.right = cr.o; const s = $('cntX'); if (s) s.textContent = S.keyCnt(nf(cr.lo), nf(cr.hi), nf(cr.n)); } });
[mcs, e1, e2, e3, ords, e6, e7, e8, e9, keys, progress].forEach(f => safe(f));
safe(preds);
const fg = $('xForget');
if (fg) { fg.textContent = S.forget; fg.addEventListener('click', () => {
  try { Object.keys(localStorage).filter(k => k.startsWith('gft.pred.') || k.startsWith('gft.ex.')).forEach(k => localStorage.removeItem(k)); } catch (e) {}
  progress(); safe(preds); say($('xMsg'), S.forgot);
}); }
document.querySelectorAll('[data-btn]').forEach(b => { b.textContent = S[b.dataset.btn]; });
}
