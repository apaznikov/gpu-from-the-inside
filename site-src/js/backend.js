/* Chapter 12, A GPU backend: CUDA -> PTX -> SASS map over the recorded compiler output
   (mapping written by hand), a small element-wise code generator emitting CUDA and WGSL,
   its live run, and Triton's blocked layouts. */
{
const {$, esc, nf, safe, seg, rec, gpu, bars, lang, pl} = G;
const RU = lang === 'ru';
const S_ = RU ? {
  ex: {
    sig: 'Вход в ядро. В PTX — <b>.entry</b> с четырьмя слотами <b>.param</b> и объявления виртуальных регистров. В SASS здесь почти ничего нет. Первая инструкция задаёт указатель стека R1, которым это ядро не пользуется.',
    n: 'Параметр <b>n</b>. В PTX — <b>ld.param.u32</b> в %r2. SASS его не загружает: сравнение читает его прямо из банка констант 0, <b>c[0x0][0x160]</b>.',
    a: 'Параметр <b>a</b>. В PTX его читает <b>ld.param.f32</b>, а в SASS инструкция FFMA берёт его операндом из <b>c[0x0][0x164]</b>.',
    x: 'Указатель <b>x</b>. В PTX он читается из .param и переводится в глобальный адрес (<b>cvta.to.global</b>). В SASS это <b>c[0x0][0x168]</b>, к которому IMAD.WIDE прибавляет смещение.',
    y: 'Указатель <b>y</b> устроен так же: слот 3 в PTX и <b>c[0x0][0x170]</b> в SASS.',
    idx: 'Глобальный индекс потока. PTX читает три специальных регистра и делает один <b>mad.lo</b> (умножение-сложение по младшим 32 битам). SASS читает два через <b>S2R</b>: blockDim.x — константа <b>c[0x0][0x0]</b>, и IMAD берёт её операндом.',
    if: 'Проверка границы. PTX: <b>setp.ge</b> ставит предикат %p1, если i ≥ n, и <b>@%p1 bra</b> прыгает к возврату. SASS: <b>ISETP.GE</b> ставит P0, и <b>@P0 EXIT</b> завершает эти потоки без прыжка.',
    if0: 'Проверка границы. PTX: <b>setp.ge</b> ставит предикат %p1, если i ≥ n, и <b>@%p1 bra</b> прыгает к возврату. Во что это превращается в SASS — об этом вопрос «Предскажите» ниже. SASS появится, когда вы на него ответите.',
    ldx: 'Для <b>x[i]</b> код считает смещение i·4 (<b>mul.wide.s32</b> даёт 64 бита), прибавляет базу и загружает. Загрузка идёт через <b>ld.global.nc</b>, потому что x объявлен const и __restrict__, а в SASS она становится <b>LDG.E.CONSTANT</b>. MOV R5, 0x4 — константа 4 для обоих адресов.',
    ldy: 'Чтение <b>y[i]</b> берёт то же смещение и другую базу, а загружает обычными <b>ld.global</b> и <b>LDG.E</b>. Обе загрузки уходят подряд, прежде чем что-то их ждёт.',
    fma: '<b>a * x[i] + y[i]</b> — одна инструкция: <b>fma.rn.f32</b> в PTX, <b>FFMA</b> в SASS, умножение и сложение с одним округлением. nvcc сливает их по умолчанию (--fmad=true).',
    max: 'Для <b>fmaxf(…, 0.0f)</b> PTX кладёт константу 0 в регистр и берёт <b>max.f32</b>. SASS использует <b>FMNMX</b> с нулевым регистром RZ, поэтому константа ничего не стоит.',
    st: 'Запись, <b>st.global.f32</b> в PTX и <b>STG.E</b> в SASS, идёт по адресу, уже посчитанному для чтения y[i].',
    ret: 'Конец. В PTX это <b>ret</b>, в SASS <b>EXIT</b> и затем <b>BRA</b> сам на себя, до которого дело не доходит.',
  },
  hint: 'Наведите курсор или нажмите на подчёркнутую часть кода CUDA либо на строку PTX или SASS.',
  pk: ['инструкций PTX в теле', 'инструкций SASS, с BRA-заполнителем'],
  xk: ['виртуальных регистров объявлено в PTX', 'физических регистров в SASS', 'байт на инструкцию SASS'],
  xT: (v, u, r) => `Посчитано этой страницей по записи. PTX объявляет ${v} ${pl(v, 'виртуальный регистр', 'виртуальных регистра', 'виртуальных регистров')} и использует ${u} из них, а ptxas уложил эти значения в ${r} ${pl(r, 'физический', 'физических', 'физических')}: у каждого значения короткая жизнь, и регистры используются повторно.`,
  presets: ['relu(a * x + y), записанное ядро', 'gelu(x * w + b), глава 8', 'SiLU, CSE и DCE'],
  views: ['IR', 'CUDA', 'WGSL'], fuse: ['вкл', 'выкл'],
  ok: (n, c, d, k, u) => `Разобрано: ${n} узлов; CSE убрал ${c}, DCE убрал ${d}. Ядер со слиянием: ${k}, без слияния: ${u}.`,
  line: 'Строка', kernel: 'ядро', bpe: 'Б/эл.', total: (b, f) => `Всего ${b} байт на элемент${f ? '' : '. Без слияния каждый промежуточный результат пишется в память и читается обратно'}.`,
  irK: k => `ядро ${k}`, irF: 'слито', irW: b => `пишется в ${b}`, input: 'вход', scalar: 'скаляр',
  err: {
    decl: 'форма — [] для скаляра или [N] для вектора', big: 'учебный предел — 16 млн чисел', line: 'ожидается «имя : [..]», «имя = выражение» или «return выражение»',
    ch: c => `непонятный символ «${c}»`, exp: s => `ожидалось «${s}»`, end: 'выражение оборвалось', undef: t => `имя «${t}» не объявлено`, unexp: t => `неожиданное «${t}»`,
    shape: (a, b) => `длины ${a} и ${b} не совпадают`, ret1: 'return должен быть один', noret: 'нет строки return', retS: 'программа должна возвращать вектор',
    tail: t => `лишнее в конце: «${t}»`, sc: 'не больше трёх скаляров', vec: 'нужен хотя бы один вектор', same: 'все векторы должны быть одной длины',
  },
  run: 'Скомпилировать и запустить', st: ['<b>Готовлю данные и считаю эталон на процессоре…</b>', '<b>Запускаю версию со слиянием…</b>', '<b>Запускаю версию без слияния…</b>'],
  done: n => `<b>Готово.</b> Замер на: ${n}.`, broke: '<b>Запуск прервался</b> с ошибкой.', brokeMsg: 'Сообщение браузера', fixFirst: 'Сначала исправьте ошибку в программе.',
  bars: ['без слияния', 'со слиянием'], ms: 'мс', us: 'мкс',
  liveL: n => `Ваша видеокарта: ${n}, 2²² элементов`, modelL: 'Модель записанной видеокарты (константы из прогона главы 8), 2²² элементов, не замер',
  bk: ['быстрее со слиянием', 'ядер со слиянием / без', 'сверка с процессором'],
  fb: ' Замер шёл на программном адаптере. Шейдеры на нём эмулирует процессор, поэтому эти времена ничего не говорят о видеокарте.',
  bT: (e1, e2) => `Наибольшая относительная ошибка: со слиянием ${e1}, без слияния ${e2}. Видеокарта считает в float32, эталон — в float64.`,
  bM: 'До запуска показана модель: запуски плюс байты, делённые на пропускную способность, с константами из записанного прогона главы 8.',
  lt: (w, l, c, run, vec) => `Поток ${l} варпа ${w} держит ${c} ${pl(c, 'элемент', 'элемента', 'элементов')}. В строке варп покрывает ${run} ${pl(run, 'число', 'числа', 'чисел')} подряд — ${run * 4} ${pl(run * 4, 'байт', 'байта', 'байт')}${run * 4 >= 128 ? ', целую строку кэша' : ''}. ${vec > 1 ? `У потока по ${vec} ${pl(vec, 'число', 'числа', 'чисел')} подряд, и он читает их ${vec * 4 > 16 ? `${vec * 4 / 16} ${pl(vec * 4 / 16, 'векторной загрузкой', 'векторными загрузками', 'векторными загрузками')} по 16 байт` : `одной векторной загрузкой на ${vec * 4} ${pl(vec * 4, 'байт', 'байта', 'байт')}`}.` : 'У потока по одному числу в группе, поэтому векторных загрузок не будет.'}`,
  lc: (t0, t1, cov) => `// один шаг раскладки покрывает ${t0} × ${t1}; тензор 16 × 32\n// ${cov ? 'шаг покрывает тензор ровно один раз' : 'тензор больше шага: раскладка повторяется, у потока несколько групп'}`,
  wl: 'варп', tl: 'поток',
} : {
  ex: {
    sig: 'The kernel\'s entry. In PTX: <b>.entry</b> with four <b>.param</b> slots, and the declarations of virtual registers. SASS has almost nothing here. Its first instruction sets up the stack pointer R1, which this kernel never uses.',
    n: 'Parameter <b>n</b>. In PTX, <b>ld.param.u32</b> into %r2. SASS never loads it: the comparison reads it straight from constant bank 0, <b>c[0x0][0x160]</b>.',
    a: 'Parameter <b>a</b>. PTX loads it with <b>ld.param.f32</b>, and in SASS the FFMA takes it as an operand from <b>c[0x0][0x164]</b>.',
    x: 'Pointer <b>x</b>. PTX loads it from .param and converts it to a global address (<b>cvta.to.global</b>). In SASS it is <b>c[0x0][0x168]</b>, to which IMAD.WIDE adds the offset.',
    y: 'Pointer <b>y</b> is handled the same way, through slot 3 in PTX and <b>c[0x0][0x170]</b> in SASS.',
    idx: 'The global thread index. PTX reads three special registers and does one <b>mad.lo</b> (multiply-add on the low 32 bits). SASS reads two with <b>S2R</b>: blockDim.x is a constant, <b>c[0x0][0x0]</b>, and IMAD takes it as an operand.',
    if: 'The guard. In PTX, <b>setp.ge</b> sets predicate %p1 when i ≥ n, and <b>@%p1 bra</b> jumps to the return. In SASS, <b>ISETP.GE</b> sets P0, and <b>@P0 EXIT</b> ends those threads without a jump.',
    if0: 'The guard. In PTX, <b>setp.ge</b> sets predicate %p1 when i ≥ n, and <b>@%p1 bra</b> jumps to the return. The prediction below asks what it becomes in SASS, and the SASS appears once you answer it.',
    ldx: 'For <b>x[i]</b> the code computes the offset i·4 (<b>mul.wide.s32</b> gives 64 bits), adds the base and loads. The load is <b>ld.global.nc</b> because x is const and __restrict__, and in SASS it becomes <b>LDG.E.CONSTANT</b>. MOV R5, 0x4 is the constant 4 for both addresses.',
    ldy: 'Reading <b>y[i]</b> takes the same offset and the other base, with a plain <b>ld.global</b> and <b>LDG.E</b>. Both loads issue back to back before anything waits on them.',
    fma: '<b>a * x[i] + y[i]</b> is one instruction: <b>fma.rn.f32</b> in PTX, <b>FFMA</b> in SASS, a multiply and an add with a single rounding. nvcc fuses them by default (--fmad=true).',
    max: 'For <b>fmaxf(…, 0.0f)</b>, PTX moves the constant 0 into a register and takes <b>max.f32</b>. SASS uses <b>FMNMX</b> with the zero register RZ, so the constant costs nothing.',
    st: 'The store, <b>st.global.f32</b> in PTX and <b>STG.E</b> in SASS, uses the address already computed for reading y[i].',
    ret: 'The end. In PTX it is <b>ret</b>, in SASS an <b>EXIT</b> and then a <b>BRA</b> to itself that is never reached.',
  },
  hint: 'Point at, or tap, an underlined part of the CUDA code, or a line of PTX or SASS.',
  pk: ['PTX instructions in the body', 'SASS instructions, with the padding BRA'],
  xk: ['virtual registers declared in the PTX', 'physical registers in the SASS', 'bytes per SASS instruction'],
  xT: (v, u, r) => `Counted by this page from the record. The PTX declares ${v} virtual registers and uses ${u} of them; ptxas fitted those values into ${r} physical ones: each value lives briefly, and registers are reused.`,
  presets: ['relu(a * x + y), the recorded kernel', 'gelu(x * w + b), chapter 8', 'SiLU, CSE and DCE'],
  views: ['IR', 'CUDA', 'WGSL'], fuse: ['on', 'off'],
  ok: (n, c, d, k, u) => `Parsed: ${n} nodes; CSE removed ${c}, DCE removed ${d}. Kernels with fusion: ${k}, without: ${u}.`,
  line: 'Line', kernel: 'kernel', bpe: 'B/elem', total: (b, f) => `${b} bytes per element in all${f ? '' : '. Without fusion every intermediate is written to memory and read back'}.`,
  irK: k => `kernel ${k}`, irF: 'fused', irW: b => `written to ${b}`, input: 'input', scalar: 'scalar',
  err: {
    decl: 'a shape is [] for a scalar or [N] for a vector', big: 'the limit here is 16 million values', line: 'expected "name : [..]", "name = expression" or "return expression"',
    ch: c => `unexpected character "${c}"`, exp: s => `expected "${s}"`, end: 'the expression ends too early', undef: t => `name "${t}" is not declared`, unexp: t => `unexpected "${t}"`,
    shape: (a, b) => `lengths ${a} and ${b} differ`, ret1: 'there must be one return', noret: 'no return line', retS: 'the program must return a vector',
    tail: t => `extra text at the end: "${t}"`, sc: 'at most three scalars', vec: 'declare at least one vector', same: 'all vectors must have the same length',
  },
  run: 'Compile and run', st: ['<b>Preparing inputs and the reference on the CPU…</b>', '<b>Running the fused version…</b>', '<b>Running the unfused version…</b>'],
  done: n => `<b>Done.</b> Measured on: ${n}.`, broke: '<b>The run stopped</b> with an error.', brokeMsg: 'The browser\'s message', fixFirst: 'Fix the error in the program first.',
  bars: ['without fusion', 'with fusion'], ms: 'ms', us: 'µs',
  liveL: n => `Your GPU: ${n}, 2²² elements`, modelL: 'Model of the recorded GPU (constants from the chapter 8 run), 2²² elements, not a measurement',
  bk: ['faster with fusion', 'kernels with / without fusion', 'check against the CPU'],
  fb: ' This ran on a software adapter, where the CPU emulates the shaders, so these times say nothing about a GPU.',
  bT: (e1, e2) => `Largest relative error: ${e1} fused, ${e2} unfused. The GPU computes in float32, the reference in float64.`,
  bM: 'Before the run the bars show a model: launches plus bytes divided by bandwidth, with the constants from the recorded run of chapter 8.',
  lt: (w, l, c, run, vec) => `Thread ${l} of warp ${w} holds ${c} element${c === 1 ? '' : 's'}. Along a row the warp covers ${run} consecutive values, ${run * 4} bytes${run * 4 >= 128 ? ', a whole cache line' : ''}. ${vec > 1 ? `Each thread holds ${vec} consecutive values and reads them with ${vec * 4 > 16 ? `${vec * 4 / 16} vector loads of 16 bytes` : `one vector load of ${vec * 4} bytes`}.` : 'Each thread holds one value per group, so there are no vector loads.'}`,
  lc: (t0, t1, cov) => `// one step of the layout covers ${t0} × ${t1}; the tensor is 16 × 32\n// ${cov ? 'the step covers the tensor exactly once' : 'the tensor is larger than a step: the layout repeats, each thread holds several groups'}`,
  wl: 'warp', tl: 'thread',
};

/* ================= CUDA -> PTX -> SASS map (written by hand) ================= */
const recText = id => { const e = document.querySelector('#' + id + ' pre'); return e ? e.textContent : ''; };
const PTX = (() => {
  const t = recText('ptxRec').split('\n'), s = t.findIndex(l => l.includes('.visible .entry'));
  return t.slice(Math.max(0, s)).map(l => l.trim().replace(/\s+/g, ' ')).filter(Boolean)
    .map(l => (/^[.{})$\/]/.test(l) ? '' : '  ') + l);
})();
const SASS = recText('sassRec').split('\n').map(l => l.match(/\/\*([0-9a-f]{4})\*\/\s+(.*?)\s*;/)).filter(Boolean).map(m => ({ad: m[1], ins: m[2].replace(/\s+/g, ' ')}));
const MAP = {
  sig: [/^\.visible \.entry|^\.reg|^\{$|^\)$/, /^MOV R1, c\[0x0\]\[0x28\]/],
  n: [/param_0/, /c\[0x0\]\[0x160\]/], a: [/param_1/, /c\[0x0\]\[0x164\]/],
  x: [/param_2|%rd1\b/, /c\[0x0\]\[0x168\]/], y: [/param_3|%rd2\b/, /c\[0x0\]\[0x170\]/],
  idx: [/%ctaid|%ntid|%tid|mad\.lo/, /SR_CTAID|SR_TID|^IMAD R4, R4, c\[0x0\]\[0x0\]/],
  if: [/setp|@%p1 bra|^\$L__BB0_2/, /ISETP|@P0 EXIT/],
  ldx: [/mul\.wide|add\.s64 %rd6|ld\.global\.nc/, /^MOV R5, 0x4|^IMAD\.WIDE R2|LDG\.E\.CONSTANT/],
  ldy: [/mul\.wide|add\.s64 %rd7|ld\.global\.f32/, /^MOV R5, 0x4|^IMAD\.WIDE R4|^LDG\.E\.SYS/],
  fma: [/fma\.rn/, /^FFMA/], max: [/mov\.f32|max\.f32/, /^FMNMX/], st: [/st\.global/, /^STG/], ret: [/^ret;|^\}$/, /^EXIT|^BRA/],
};
const SRC = [
  [['__global__ void axpy_relu(', 'sig']], [['  int n', 'n'], ','], [['  float a', 'a'], ','], [['  const float* __restrict__ x', 'x'], ','], [['  float* __restrict__ y', 'y'], [') {', 'sig']],
  [['  int i = blockIdx.x * blockDim.x', 'idx']], [['          + threadIdx.x;', 'idx']],
  ['  ', ['if (i < n)', 'if']],
  ['    ', ['y[i] =', 'st'], ' ', ['fmaxf(', 'max'], ['a *', 'fma'], ' ', ['x[i]', 'ldx'], ' ', ['+', 'fma'], ' ', ['y[i]', 'ldy'], [',', 'max']],
  ['                 ', ['0.0f)', 'max'], ';'],
  [['}', 'ret']]];
const M = {sel: 'ldx', pin: 'ldx'};
function drawMap(from) {
  const k = M.sel, [rp, rs] = MAP[k] || [/$^/, /$^/];
  document.querySelectorAll('#mC .tk').forEach(b => b.classList.toggle('hl', b.dataset.k === k));
  let first = [null, null];
  document.querySelectorAll('#mP div').forEach(d => { const on = rp.test(d.dataset.t); d.classList.toggle('hl', on); if (on && !first[0]) first[0] = d; });
  document.querySelectorAll('#mS div').forEach(d => { const on = rs.test(d.dataset.t); d.classList.toggle('hl', on); if (on && !first[1]) first[1] = d; });
  first.forEach(d => { if (!d) return; const p = d.parentElement; if (p.id === from) return; const r = d.getBoundingClientRect(), q = p.getBoundingClientRect(); if (r.top < q.top || r.bottom > q.bottom) p.scrollTop += r.top - q.top - 40; });
  // until the Predict is answered the SASS pane is hidden, and so is the SASS half of the guard's explanation
  $('mE').innerHTML = (k === 'if' && $('mSw').hidden ? S_.ex.if0 : S_.ex[k]) || S_.hint;
}
const keyOf = (t, i) => Object.keys(MAP).find(k => MAP[k][i].test(t));
safe(() => {
  $('mC').innerHTML = SRC.map(ln => `<div>${ln.map(p => typeof p === 'string' ? esc(p) : `<button class="tk" type="button" data-k="${p[1]}">${esc(p[0])}</button>`).join('')}</div>`).join('');
  $('mP').innerHTML = PTX.map(l => { const k = keyOf(l.trim(), 0); return `<div data-t="${esc(l.trim())}"${k ? ` data-k="${k}"` : ' class="dim"'}>${esc(l)}</div>`; }).join('');
  $('mS').innerHTML = SASS.map(s => { const k = keyOf(s.ins, 1); return `<div data-t="${esc(s.ins)}"${k ? ` data-k="${k}"` : ' class="dim"'}><span class="ad">${s.ad}</span>${esc(s.ins)}</div>`; }).join('');
  const nP = PTX.filter(l => /;$/.test(l) && /^ {2}[a-z@]/.test(l)).length;
  $('mPt').textContent = G.t('recorded'); $('mSt').textContent = G.t('recorded');
  ['mC', 'mP', 'mS'].forEach(id => {
    const el = $(id);
    el.addEventListener('mouseover', e => { const d = e.target.closest('[data-k]'); if (d && d.dataset.k !== M.sel) { M.sel = d.dataset.k; drawMap(id); } });
    el.addEventListener('focusin', e => { const d = e.target.closest('[data-k]'); if (d) { M.sel = d.dataset.k; drawMap(); } });
    el.addEventListener('click', e => { const d = e.target.closest('[data-k]'); if (d) { M.pin = M.sel = d.dataset.k; drawMap(id); } });
    el.addEventListener('mouseleave', () => { if (M.sel !== M.pin) { M.sel = M.pin; drawMap(id); } });
  });
  drawMap();
  /* predict answer and register counts, all read from the record */
  const pl = PTX.filter(l => /setp|@%p1 bra/.test(l)).map(l => 'PTX   ' + l.trim()), sl = SASS.filter(s => /ISETP|EXIT/.test(s.ins)).map(s => `SASS  /*${s.ad}*/ ${s.ins}`);
  $('pL').textContent = pl.concat(sl).join('\n');
  const tag = `<span class="tag rec">${G.t('recorded')}</span> `;
  $('pK').innerHTML = [[String(nP), S_.pk[0]], [String(SASS.length), S_.pk[1]]].map(a => `<div><b>${a[0]}</b>${tag}${a[1]}</div>`).join('');
  const vr = PTX.reduce((a, l) => { const m = l.match(/^\s*\.reg \.\w+ %\w+<(\d+)>/); return a + (m ? +m[1] : 0); }, 0);
  const pr = new Set(); SASS.forEach(s => (s.ins.match(/\bR\d+\b/g) || []).forEach(r => pr.add(r)));
  const step = SASS.length > 1 ? parseInt(SASS[1].ad, 16) - parseInt(SASS[0].ad, 16) : 0;
  $('xK').innerHTML = [[String(vr), S_.xk[0]], [String(pr.size), S_.xk[1]], [String(step), S_.xk[2]]].map(a => `<div><b>${a[0]}</b>${tag}${a[1]}</div>`).join('');
  const used = new Set(); PTX.filter(l => !/^\s*\.reg/.test(l)).forEach(l => (l.match(/%(?:rd|r|fd|f|p|h)\d+\b/g) || []).forEach(r => used.add(r)));
  $('xT').textContent = S_.xT(vr, used.size, pr.size);
  document.addEventListener('predicted', e => { if (e.detail === 'p-exit') drawMap(); });
  new ResizeObserver(() => drawMap()).observe($('mSw'));
});

/* ================= a small element-wise compiler ================= */
const FNS = ['relu', 'gelu', 'sigmoid', 'tanh', 'exp'];
const E = S_.err;
const PRE = RU ? [
`# записанное ядро как программа
x : [1048576]
y : [1048576]
a : []
return relu(a * x + y)`,
`# глава 8: y = gelu(x * w + b)
x : [1048576]
w : [1048576]
b : [1048576]
return gelu(x * w + b)`,
`# SiLU: sigmoid(x) * x
x : [1048576]
s = sigmoid(x)
u = s * x
v = sigmoid(x) * x    # повтор: его убирает CSE
dead = exp(x)         # не используется: его убирает DCE
return u * 0.5 + v * 0.5 + s`] : [
`# the recorded kernel, as a program
x : [1048576]
y : [1048576]
a : []
return relu(a * x + y)`,
`# chapter 8: y = gelu(x * w + b)
x : [1048576]
w : [1048576]
b : [1048576]
return gelu(x * w + b)`,
`# SiLU: sigmoid(x) * x
x : [1048576]
s = sigmoid(x)
u = s * x
v = sigmoid(x) * x    # a repeat: CSE removes it
dead = exp(x)         # unused: DCE removes it
return u * 0.5 + v * 0.5 + s`];
class CErr extends Error { constructor(m, l) { super(m); this.line = l; } }
function parse(src) {
  const nodes = [], env = {}; let ret = null;
  const mk = (op, args, shape, ex) => { nodes.push({id: nodes.length, op, args, shape, ...ex}); return nodes.length - 1; };
  const bshape = (a, b, ln) => { const A = nodes[a].shape, B = nodes[b].shape; if (!A.length) return B; if (!B.length) return A; if (A[0] !== B[0]) throw new CErr(E.shape(A[0], B[0]), ln); return A; };
  src.split('\n').forEach((raw, li) => {
    const ln = li + 1, line = raw.replace(/#.*/, '').trim(); if (!line) return;
    let m;
    if ((m = line.match(/^([A-Za-z_]\w*)\s*:\s*\[([^\]]*)\]$/))) {
      const d = m[2].split(',').map(s => s.trim()).filter(Boolean).map(Number);
      if (d.length > 1 || d.some(v => !Number.isInteger(v) || v < 1)) throw new CErr(E.decl, ln);
      if (d[0] > 16777216) throw new CErr(E.big, ln);
      env[m[1]] = mk('input', [], d, {name: m[1]}); return;
    }
    const isRet = line.startsWith('return ');
    if (!isRet && !(m = line.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/))) throw new CErr(E.line, ln);
    const text = isRet ? line.slice(7) : m[2], toks = [], re = /\s*(\d+\.?\d*(?:[eE][-+]?\d+)?|[A-Za-z_]\w*|[()*+\-])/y; let pos = 0;
    while (pos < text.length) { re.lastIndex = pos; const t = re.exec(text); if (!t) { if (/^\s*$/.test(text.slice(pos))) break; throw new CErr(E.ch(text.slice(pos).trim()[0]), ln); } toks.push(t[1]); pos = re.lastIndex; }
    let k = 0; const peek = () => toks[k], eat = s => { if (toks[k] !== s) throw new CErr(E.exp(s), ln); k++; };
    const bin = (op, a, b) => { if (nodes[a].op === 'const' && nodes[b].op === 'const') { const x = nodes[a].value, y = nodes[b].value; return mk('const', [], [], {value: op === 'add' ? x + y : op === 'sub' ? x - y : x * y}); } return mk(op, [a, b], bshape(a, b, ln)); };
    const expr = () => { let a = term(); while (peek() === '+' || peek() === '-') { const o = toks[k++], b = term(); a = bin(o === '+' ? 'add' : 'sub', a, b); } return a; };
    const term = () => { let a = unary(); while (peek() === '*') { k++; a = bin('mul', a, unary()); } return a; };
    const unary = () => { if (peek() === '-') { k++; const a = unary(); return nodes[a].op === 'const' ? mk('const', [], [], {value: -nodes[a].value}) : mk('neg', [a], nodes[a].shape); } return atom(); };
    const atom = () => {
      const t = toks[k++]; if (t === undefined) throw new CErr(E.end, ln);
      if (/^\d/.test(t)) return mk('const', [], [], {value: Number(t)});
      if (t === '(') { const a = expr(); eat(')'); return a; }
      if (FNS.includes(t)) { eat('('); const a = expr(); eat(')'); return mk(t, [a], nodes[a].shape); }
      if (/^[A-Za-z_]/.test(t)) { if (!(t in env)) throw new CErr(E.undef(t), ln); return env[t]; }
      throw new CErr(E.unexp(t), ln);
    };
    const r = expr(); if (k < toks.length) throw new CErr(E.tail(toks[k]), ln);
    if (isRet) { if (ret !== null) throw new CErr(E.ret1, ln); ret = r; }
    else { env[m[1]] = r; if (!nodes[r].name && nodes[r].op !== 'input') nodes[r].name = m[1]; }
  });
  if (ret === null) throw new CErr(E.noret, 0);
  if (!nodes[ret].shape.length) throw new CErr(E.retS, 0);
  const vl = nodes.filter(n => n.op === 'input' && n.shape.length).map(n => n.shape[0]);
  if (!vl.length) throw new CErr(E.vec, 0);
  if (vl.some(v => v !== vl[0])) throw new CErr(E.same, 0);
  if (nodes.filter(n => n.op === 'input' && !n.shape.length).length > 3) throw new CErr(E.sc, 0);
  return {nodes, ret};
}
function simplify(g) {
  const map = {}, keys = {}, out = []; let cse = 0;
  g.nodes.forEach(n => {
    const args = n.args.map(a => map[a]), key = n.op === 'input' ? 'in:' + n.id : n.op + '|' + args.join(',') + '|' + (n.value ?? '');
    if (key in keys) { map[n.id] = keys[key]; if (n.op !== 'const') cse++; if (n.name && !out[keys[key]].name) out[keys[key]].name = n.name; return; }
    const nn = {...n, args, id: out.length}; out.push(nn); keys[key] = nn.id; map[n.id] = nn.id;
  });
  const ret = map[g.ret], live = new Set([ret]);
  for (let i = out.length - 1; i >= 0; i--) if (live.has(i)) out[i].args.forEach(a => live.add(a));
  const keep = out.filter(n => live.has(n.id) || n.op === 'input'), re = {}; keep.forEach((n, i) => { re[n.id] = i; });
  return {nodes: keep.map((n, i) => ({...n, id: i, args: n.args.map(a => re[a])})), ret: re[ret], cse, dce: out.length - keep.length, len: (g.nodes.find(n => n.op === 'input' && n.shape.length) || {shape: [0]}).shape[0]};
}
function plan(g, fuse) {
  const N = g.nodes, users = N.map(() => []);
  N.forEach(n => n.args.forEach(a => users[a].push(n.id)));
  const inl = n => n.op === 'const' || (n.op !== 'input' && !n.shape.length) || (fuse && n.op !== 'input' && users[n.id].length === 1 && n.id !== g.ret);
  const ks = N.filter(n => n.op !== 'input' && !inl(n)).map((r, i) => {
    const mem = new Set([r.id]), leaves = new Set();
    const walk = n => n.args.forEach(a => { const m = N[a]; if (m.op === 'input' || !inl(m)) leaves.add(a); else if (m.op !== 'const') { mem.add(a); walk(m); } });
    walk(r);
    const lv = [...leaves].sort((a, b) => a - b).map(a => N[a]);
    return {i, out: r.id, mem: [...mem].sort((a, b) => a - b), vec: lv.filter(n => n.shape.length), sc: lv.filter(n => !n.shape.length)};
  });
  const kOf = {}; ks.forEach(k => k.mem.forEach(id => { kOf[id] = k.i; }));
  return {g, ks, kOf, users};
}
const nm = n => n.op === 'input' ? n.name : n.name ? n.name : 't' + n.id;
const bname = (P, n) => n.id === P.g.ret ? 'out' : nm(n);
const lit = (v, c) => { let s = String(v); if (!/[.eE]/.test(s)) s += '.0'; return (c ? s + 'f' : s); };
function body(P, k, c) {  /* c: true for CUDA, false for WGSL */
  const N = P.g.nodes, st = [], ref = {};
  k.vec.forEach(n => { const v = nm(n) + '_i'; st.push(c ? `float ${v} = ${bname(P, n)}[i];` : `let ${v} = ${bname(P, n)}[i];`); ref[n.id] = v; });
  k.sc.forEach((n, j) => { ref[n.id] = c ? n.name : `p.s${j}`; });
  const val = id => { const n = N[id]; if (n.op === 'const') return n.value < 0 ? `(${lit(n.value, c)})` : lit(n.value, c); if (id in ref) return ref[id]; return expr(n); };
  const expr = n => {
    const a = n.args.map(val), f = c ? 'f' : '', one = c ? '1.f' : '1.0';
    switch (n.op) {
      case 'add': return `${a[0]} + ${a[1]}`; case 'sub': return `${a[0]} - ${a[1]}`; case 'mul': return `${a[0]} * ${a[1]}`; case 'neg': return `-${a[0]}`;
      case 'relu': return c ? `fmaxf(${a[0]}, 0.0f)` : `max(${a[0]}, 0.0)`;
      case 'exp': return `exp${f}(${a[0]})`;
      case 'tanh': return c ? `tanhf(${a[0]})` : `tanh(clamp(${a[0]}, -15.0, 15.0))`;
      case 'sigmoid': return `${one} / (${one} + exp${f}(-${a[0]}))`;
      case 'gelu': { const u = a[0]; return c ? `0.5f * ${u} * (1.f + tanhf(0.7978845608f * (${u} + 0.044715f * ${u} * ${u} * ${u})))` : `0.5 * ${u} * (1.0 + tanh(clamp(0.7978846 * (${u} + 0.044715 * ${u} * ${u} * ${u}), -15.0, 15.0)))`; }
    }
  };
  k.mem.forEach(id => { const n = N[id]; if (n.op === 'const') return; const v = 'v' + id; st.push(`${c ? 'float' : 'let'} ${v} = ${expr(n)};${n.name ? '   // ' + n.name : ''}`); ref[id] = v; });
  return {st, res: ref[k.out]};
}
const opsOf = (P, k) => k.mem.map(id => P.g.nodes[id].op).join(' → ');
function cuda(P) {
  const L = P.g.len, out = [], launch = [];
  P.ks.forEach(k => {
    const b = body(P, k, true), o = P.g.nodes[k.out];
    const prm = ['int n', ...k.sc.map(n => 'float ' + n.name), ...k.vec.map(n => 'const float* __restrict__ ' + bname(P, n)), 'float* __restrict__ ' + bname(P, o)];
    out.push(`// ${S_.irK(k.i + 1)}: ${opsOf(P, k)} -> ${bname(P, o)}\n__global__ void k${k.i + 1}(${prm.join(', ')}) {\n  int i = blockIdx.x * blockDim.x + threadIdx.x;\n  if (i < n) {\n${b.st.map(s => '        ' + s).join('\n')}\n    ${bname(P, o)}[i] = ${b.res};\n  }\n}`);
    launch.push(`k${k.i + 1}<<<(n + 255) / 256, 256>>>(n, ${[...k.sc.map(n => n.name), ...k.vec.map(n => bname(P, n)), bname(P, o)].join(', ')});`);
  });
  return out.join('\n\n') + `\n\n// host: n = ${L}\n` + launch.join('\n');
}
function wgsl(P, k) {
  const b = body(P, k, false), o = P.g.nodes[k.out];
  const bind = k.vec.map((n, j) => `@group(0) @binding(${j + 1}) var<storage, read> ${bname(P, n)}: array<f32>;`).join('\n');
  return `// ${S_.irK(k.i + 1)}: ${opsOf(P, k)} -> ${bname(P, o)}\nstruct P { n: u32, s0: f32, s1: f32, s2: f32 }\n@group(0) @binding(0) var<uniform> p: P;\n${bind}\n@group(0) @binding(${k.vec.length + 1}) var<storage, read_write> ${bname(P, o)}: array<f32>;\n\n@compute @workgroup_size(256)\nfn main(@builtin(global_invocation_id) g: vec3u) {\n  let i = g.x;\n  if (i < p.n) {\n${b.st.map(s => '        ' + s).join('\n')}\n    ${bname(P, o)}[i] = ${b.res};\n  }\n}`;
}
function irText(P) {
  const N = P.g.nodes, an = id => { const n = N[id]; return n.op === 'const' ? lit(n.value) : n.op === 'input' ? n.name : (n.name || '%' + id); };
  return N.filter(n => n.op !== 'const').map(n => {
    const sh = n.shape.length ? `[${n.shape[0]}]` : '[]';
    if (n.op === 'input') return `${n.name.padEnd(5)} : ${sh.padEnd(10)} ; ${n.shape.length ? S_.input : S_.scalar}`;
    const k = P.kOf[n.id], lhs = (n.name || '%' + n.id).padEnd(5), rhs = `${n.op} ${n.args.map(an).join(', ')}`;
    const note = k === undefined ? '' : `; ${S_.irK(k + 1)}, ${P.ks[k].out === n.id ? S_.irW(bname(P, n)) : S_.irF}`;
    return `${lhs} = ${rhs.padEnd(16)} ${sh.padEnd(10)} ${note}`;
  }).join('\n') + `\nreturn ${an(P.g.ret)}`;
}
const kBytes = k => (k.vec.length + 1) * 4;
const C = {P: null, PU: null, err: null, fuse: 0, view: 1};
const cur = () => C.fuse === 0 ? C.P : C.PU;
function drawGen() {
  if (C.err || !C.P) { $('gK').innerHTML = ''; $('gO').textContent = ''; return; }
  const P = cur();
  $('gK').innerHTML = P.ks.map(k => `<div class="kc${P.ks.length === 1 ? ' f' : ''}"><b>${S_.kernel} ${k.i + 1}</b><div>${esc(opsOf(P, k))}<br><span>${esc([...k.sc.map(n => n.name), ...k.vec.map(n => bname(P, n))].join(', '))} → ${esc(bname(P, P.g.nodes[k.out]))}</span></div><em>${kBytes(k)} ${S_.bpe}</em></div>`).join('') +
    `<p class="cap" style="margin:4px 0 0">${S_.total(P.ks.reduce((a, k) => a + kBytes(k), 0), C.fuse === 0)}</p>`;
  $('gO').dataset.hl = ['', 'cuda', 'wgsl'][C.view];
  $('gO').innerHTML = `<code>${esc(C.view === 0 ? irText(P) : C.view === 1 ? cuda(P) : P.ks.map(k => wgsl(P, k)).join('\n\n'))}</code>`;
}
function compile() {
  const src = $('gS').value; G.store('backend.src', src);
  try {
    const g0 = parse(src), g = simplify(g0);
    C.P = plan(g, true); C.PU = plan(g, false); C.err = null;
    $('gM').className = 'msg ok'; $('gM').textContent = S_.ok(g.nodes.filter(n => n.op !== 'const').length, g.cse, g.dce, C.P.ks.length, C.PU.ks.length);
  } catch (e) { C.err = e; $('gM').className = 'msg er'; $('gM').textContent = (e.line ? `${S_.line} ${e.line}: ` : '') + e.message; }
  L.res = null; safe(drawGen); safe(drawLive);
}
seg($('gP'), S_.presets.map(esc), -1, i => { $('gS').value = PRE[i]; compile(); });
seg($('gF'), S_.fuse, 0, i => { C.fuse = i; safe(drawGen); });
seg($('gV'), S_.views, C.view, i => { C.view = i; safe(drawGen); });
let tmr = null; $('gS').addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(compile, 350); });

/* ================= live run ================= */
const NL = 1 << 22;
const R8 = rec('08-fusion_fusion', 'fusion');
const CAL = R8 ? {l0: R8[0].fused_ms, l1: Math.max(0, (R8[0].unfused_ms - R8[0].fused_ms) / 2), bw: 16 * R8[R8.length - 1].n / (R8[R8.length - 1].fused_ms * 1e-3) / 1e9} : null;
const mT = P => CAL.l0 + (P.ks.length - 1) * CAL.l1 + P.ks.reduce((a, k) => a + kBytes(k), 0) * NL / (CAL.bw * 1e9) * 1e3;
const L = {g: null, busy: false, res: null};
function drawLive() {
  const fmt = v => v < 1 ? nf(v * 1e3, 1) + ' ' + S_.us : nf(v, 2) + ' ' + S_.ms;
  if (C.err || !C.P) { $('bB').innerHTML = ''; $('bKV').innerHTML = ''; $('bT').textContent = S_.fixFirst; $('bL').textContent = ''; return; }
  const r = L.res;
  if (r) {
    $('bL').innerHTML = `<span class="tag live">${G.t('live')}</span> ${esc(S_.liveL(L.g.short))}`;
    bars($('bB'), [{label: S_.bars[0], value: r.tu, text: fmt(r.tu)}, {label: S_.bars[1], value: r.tf, cls: 'lo', text: fmt(r.tf)}]);
    const e = v => v.toExponential(1);
    $('bKV').innerHTML = [['×' + nf(r.tu / r.tf, 2), S_.bk[0]], [`${C.P.ks.length} / ${C.PU.ks.length}`, S_.bk[1]], [r.ef < 1e-4 && r.eu < 1e-4 ? '✓' : '✗', S_.bk[2]]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
    $('bT').textContent = S_.bT(e(r.ef), e(r.eu)) + (r.fb ? S_.fb : '');
  } else if (CAL) {
    const tu = mT(C.PU), tf = mT(C.P);
    $('bL').innerHTML = `<span class="tag mod">${G.t('model')}</span> ${S_.modelL}`;
    bars($('bB'), [{label: S_.bars[0], value: tu, cls: 'md', text: fmt(tu)}, {label: S_.bars[1], value: tf, cls: 'md', text: fmt(tf)}]);
    $('bKV').innerHTML = [['×' + nf(tu / tf, 2), S_.bk[0]], [`${C.P.ks.length} / ${C.PU.ks.length}`, S_.bk[1]], ['—', S_.bk[2]]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
    $('bT').textContent = S_.bM;
  }
  $('bRun').disabled = !L.g || !!C.err;
  if (L.busy) $('bRun').setAttribute('aria-disabled', 'true'); else $('bRun').removeAttribute('aria-disabled');
}
function inputs(g) {
  const d = {}; let s = 7;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 2000) / 1000 - 1; };
  g.nodes.forEach(n => { if (n.op !== 'input') return; if (!n.shape.length) { d[n.id] = .5 + Math.abs(rnd()); return; } const a = new Float32Array(NL); for (let i = 0; i < NL; i++) a[i] = rnd() * 2; d[n.id] = a; });
  return d;
}
function reference(g, inp) {
  const N = g.nodes, v = {};
  const F = {add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, neg: a => -a, relu: a => Math.max(a, 0), exp: Math.exp, tanh: Math.tanh,
    sigmoid: a => 1 / (1 + Math.exp(-a)), gelu: a => .5 * a * (1 + Math.tanh(.7978845608 * (a + .044715 * a * a * a)))};
  N.forEach(n => {
    if (n.op === 'const') { v[n.id] = n.value; return; }
    if (n.op === 'input') { v[n.id] = n.shape.length ? Float64Array.from(inp[n.id]) : inp[n.id]; return; }
    const f = F[n.op], A = n.args.map(a => v[a]);
    if (!n.shape.length) { v[n.id] = f(...A); return; }
    const o = new Float64Array(NL), get = (x, i) => typeof x === 'number' ? x : x[i];
    for (let i = 0; i < NL; i++) o[i] = A.length > 1 ? f(get(A[0], i), get(A[1], i)) : f(get(A[0], i));
    v[n.id] = o;
  });
  return v[g.ret];
}
async function timeCB(dev, enc) {
  const go = async R => { const e = dev.createCommandEncoder(), ps = e.beginComputePass(); for (let r = 0; r < R; r++) enc(ps); ps.end(); const cb = e.finish(), t0 = performance.now(); dev.queue.submit([cb]); await dev.queue.onSubmittedWorkDone(); return (performance.now() - t0) / 1000; };
  dev.pushErrorScope('validation'); await go(1); const er = await dev.popErrorScope(); if (er) throw new Error(er.message);
  const t1 = await go(1), R = Math.max(1, Math.min(500, Math.ceil(.1 / Math.max(t1, 1e-6))));
  let best = 1e9; for (let k = 0; k < 3; k++) best = Math.min(best, await go(R) / R); return best;
}
async function runPlan(dev, P, inp, ref) {
  const U = GPUBufferUsage, N = P.g.nodes, buf = {}, made = [];
  const mkb = (id, data) => { const b = dev.createBuffer({size: NL * 4, usage: U.STORAGE | U.COPY_SRC | U.COPY_DST}); if (data) dev.queue.writeBuffer(b, 0, data); made.push(b); buf[id] = b; };
  N.forEach(n => { if (n.op === 'input' && n.shape.length) mkb(n.id, inp[n.id]); });
  P.ks.forEach(k => mkb(k.out));
  const steps = [];
  for (const k of P.ks) {
    const pipe = await dev.createComputePipelineAsync({layout: 'auto', compute: {module: dev.createShaderModule({code: wgsl(P, k)}), entryPoint: 'main'}});
    const ub = dev.createBuffer({size: 16, usage: U.UNIFORM | U.COPY_DST}); made.push(ub);
    const pv = new DataView(new ArrayBuffer(16)); pv.setUint32(0, NL, true); k.sc.forEach((n, j) => pv.setFloat32(4 + 4 * j, inp[n.id], true));
    dev.queue.writeBuffer(ub, 0, pv.buffer);
    const bg = dev.createBindGroup({layout: pipe.getBindGroupLayout(0), entries: [{binding: 0, resource: {buffer: ub}}, ...k.vec.map((n, j) => ({binding: j + 1, resource: {buffer: buf[n.id]}})), {binding: k.vec.length + 1, resource: {buffer: buf[k.out]}}]});
    steps.push([pipe, bg]);
  }
  const t = await timeCB(dev, ps => { for (const [p, b] of steps) { ps.setPipeline(p); ps.setBindGroup(0, b); ps.dispatchWorkgroups(NL / 256); } });
  const rb = dev.createBuffer({size: NL * 4, usage: U.MAP_READ | U.COPY_DST}), e = dev.createCommandEncoder();
  e.copyBufferToBuffer(buf[P.g.ret], 0, rb, 0, NL * 4); dev.queue.submit([e.finish()]);
  await rb.mapAsync(GPUMapMode.READ); const out = new Float32Array(rb.getMappedRange().slice(0)); rb.unmap(); rb.destroy();
  let err = 0; for (let i = 0; i < NL; i++) { const d = Math.abs(out[i] - ref[i]) / (1 + Math.abs(ref[i])); err = d > err || d !== d ? (d !== d ? Infinity : d) : err; }
  made.forEach(b => b.destroy());
  return {t, err};
}
async function runLive() {
  if (!L.g || L.busy || C.err) return;
  L.busy = true; $('bRun').setAttribute('aria-disabled', 'true');
  try {
    const dev = L.g.dev;
    $('bSt').innerHTML = S_.st[0]; $('bPr').style.width = '10%'; await new Promise(r => setTimeout(r, 30));
    const inp = inputs(C.P.g), ref = reference(C.P.g, inp);
    $('bSt').innerHTML = S_.st[1]; $('bPr').style.width = '40%';
    const f = await runPlan(dev, C.P, inp, ref);
    $('bSt').innerHTML = S_.st[2]; $('bPr').style.width = '70%';
    const u = await runPlan(dev, C.PU, inp, ref);
    $('bPr').style.width = '100%';
    L.res = {tf: f.t * 1e3, tu: u.t * 1e3, ef: f.err, eu: u.err, fb: !!(L.g.info && L.g.info.isFallbackAdapter)};
    $('bSt').innerHTML = S_.done(esc(L.g.short));
  } catch (e) { $('bSt').innerHTML = `${S_.broke}<details><summary>${S_.brokeMsg}</summary><code>${esc(e.message || e)}</code></details>`; $('bPr').style.width = '0'; }
  L.busy = false; safe(drawLive);
}
$('bRun').textContent = S_.run;
$('bRun').addEventListener('click', runLive);
(async () => { const g = await gpu($('bSt')); if (!g) return; L.g = {...g, short: g.info.description || g.info.vendor || g.name}; safe(drawLive); })();
$('gS').value = G.store('backend.src') || PRE[0];
compile();

/* ================= Triton blocked layouts ================= */
const LA = [[1, 4], [1, 1], [2, 2], [1, 8]], LB = [[4, 8], [8, 4], [2, 16], [1, 32]], LW = [[4, 1], [2, 2], [1, 4]], LO = [[1, 0], [0, 1]];
const LY = {a: 0, b: 0, w: 0, o: 0, sel: [0, 0]}, WC = ['var(--cu)', 'var(--te)', 'var(--au)', 'var(--vi)'];
function owner(i, j) {
  const s = LA[LY.a], t = LB[LY.b], w = LW[LY.w], o = LO[LY.o];
  const T0 = s[0] * t[0] * w[0], T1 = s[1] * t[1] * w[1], i2 = i % T0, j2 = j % T1;
  const t0 = Math.floor(i2 / s[0]) % t[0], t1 = Math.floor(j2 / s[1]) % t[1], w0 = Math.floor(i2 / (s[0] * t[0])) % w[0], w1 = Math.floor(j2 / (s[1] * t[1])) % w[1];
  return o[0] === 1 ? [w0 * w[1] + w1, t0 * t[1] + t1] : [w1 * w[0] + w0, t1 * t[0] + t0];
}
function drawLayout() {
  const [sw, sl] = LY.sel; let h = '', cnt = 0;
  for (let i = 0; i < 16; i++) for (let j = 0; j < 32; j++) { const [w, l] = owner(i, j), me = w === sw && l === sl; if (me) cnt++; h += `<i class="${me ? 'sel' : ''}" style="background:${WC[w]};opacity:${me ? 1 : .8}" data-w="${w}" data-l="${l}" title="[${i}, ${j}]: ${S_.wl} ${w}, ${S_.tl} ${l}">${l}</i>`; }
  $('lG').innerHTML = h;
  const s = LA[LY.a], t = LB[LY.b], w = LW[LY.w], o = LO[LY.o], T0 = s[0] * t[0] * w[0], T1 = s[1] * t[1] * w[1];
  $('lC').textContent = `#blocked = #ttg.blocked<{\n  sizePerThread  = [${s}],\n  threadsPerWarp = [${t}],\n  warpsPerCTA    = [${w}],\n  order          = [${o}]\n}>\n` + S_.lc(T0, T1, T0 >= 16 && T1 >= 32);
  $('lT').textContent = S_.lt(sw, sl, cnt, Math.min(s[1] * t[1], 32), s[1]);
}
[['lA', LA, 'a'], ['lB', LB, 'b'], ['lW', LW, 'w'], ['lO', LO, 'o']].forEach(([id, arr, k]) => seg($(id), arr.map(v => `[${v.join(', ')}]`), 0, i => { LY[k] = i; safe(drawLayout); }));
$('lG').addEventListener('click', e => { const c = e.target.closest('i'); if (c) { LY.sel = [+c.dataset.w, +c.dataset.l]; safe(drawLayout); } });
safe(drawLayout);
}
