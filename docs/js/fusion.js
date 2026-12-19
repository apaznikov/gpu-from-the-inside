/* Chapter 8, Fusion: step-through of three kernels against one, the recorded run,
   a calibrated model of element-wise chains, five softmax versions and their live bench. */
{
const {$, esc, nf, safe, RM, seg, rec, recMeta, gpu, bars, store, lang, pl} = G;
const RU = lang === 'ru';
const S_ = RU ? {
  modes: ['Три ядра', 'Одно слитое ядро'], step: 'Шаг', play: 'Воспроизвести', pause: 'Пауза', reset: 'Сброс', wait: 'после ответа на вопрос «Предскажите» ниже',
  mem: 'память GPU (DRAM)', sm: 'ядра на SM', tmp: 'не записан',
  k: ['запусков ядер', 'байт прочитано на элемент', 'байт записано на элемент', 'время на 2²⁶ элементах'],
  h0: m => m ? 'Одно ядро читает x, w и b, считает всю цепочку в регистрах и пишет только y. Нажмите «Шаг».' : 'Три ядра, по одному на операцию. Нажмите «Шаг», чтобы запустить первое.',
  hk: ['mul читает x и w и пишет t, перемещая 12 байт на элемент. t нужен только следующему ядру.',
       'add читает t обратно и b, пишет u. t прошёл через DRAM туда и обратно ради одного сложения.',
       'gelu читает u и пишет y. Всего выходит 32 байта на элемент и три запуска, и 16 из этих байт приходятся на промежуточные t и u.'],
  hf: 'Один запуск читает 12 байт и пишет 4 на элемент. t и u не покидали регистров, поэтому трафик вдвое меньше, чем у трёх ядер.',
  pk: ['три ядра', 'одно ядро', 'слитое быстрее'], ms: 'мс', us: 'мкс',
  rL: 'Время и пропускная способность в зависимости от размера', rM: ['время, мс', 'ГБ/с'],
  peak: 'пик DRAM около 616 ГБ/с, по спецификации', elems: 'элементов', gbs: 'ГБ/с',
  rT: (sm, r0, mid, big, rb, bwm, bwb) => `На ${sm} элементах обе версии упираются в запуск: ${r0}. В середине, на ${mid} элементах, массивы слитого ядра помещаются в L2, и оно уже даёт ${bwm} ГБ/с против ${bwb} ГБ/с на ${big} элементах. На ${big} элементах слитое быстрее в ${rb} раза — почти ровно во столько, во сколько меньше байт.`,
  note: (k) => `Столбец unfused_bytes программы считает ${k} обращений на элемент. По коду их 8: mul читает 2 и пишет 1, add — 2 и 1, gelu — 1 и 1. Байты на этой странице посчитаны по коду.`,
  cO: ['как в записи: mul, add, затем унарные', 'унарные (gelu, exp, …)', 'с ещё одним входом (* w, + b)'],
  cL: 'Модель, откалиброванная по записанному прогону',
  bars: ['раздельно', 'слито'],
  ck: ['слитое быстрее', 'байт на элемент раздельно', 'байт на элемент слито', 'доля запусков во времени раздельно'],
  cT: (l0, l1, bw) => `Константы взяты из записи: первый запуск ${l0} мкс, каждый следующий в цепочке ещё ${l1} мкс, пропускная способность ${bw} ГБ/с (байты большого слитого ядра, делённые на его время).`,
  vn: ['1. Пять ядер', '2. Три ядра', '3. Одно ядро, три прохода', '4. Строка в регистрах'],
  vd: ['как в наивном коде: max, вычитание, exp, сумма, деление', 'max; exp и сумма вместе; деление', 'читает строку трижды, но за один запуск', 'прочитать один раз, записать один раз'],
  trip: {k: 'запуск', r: 'чтение', w: 'запись'},
  launches: n => `${n} ${pl(n, 'запуск', 'запуска', 'запусков')}`, traffic: t => `трафик ${t} × матрица`,
  run: 'Запустить замер', measuring: (v, i, n) => `<b>Идёт замер:</b> ${v}, ${i} из ${n}…`,
  done: n => `<b>Готово.</b> Замер сделан на ${n}. ${G.persist ? 'Результат сохранён в этом браузере.' : 'Результат хранится, пока вы не уйдёте с этой страницы.'}`, broke: '<b>Запуск прервался</b> из-за ошибки. Сообщение браузера: ',
  ok: 'проверено', bad: 'неверный результат', model: 'модель',
  liveL: (n, c) => `Ваша видеокарта: ${n}, 4096 × ${c}`, modelL: c => `Модель записанной видеокарты, 4096 × ${c}, не замер`,
  bk: ['версия 4 быстрее версии 1', 'полезная пропускная способность лучшей версии', 'размер матрицы'],
  bT: 'Пунктир показывает модель: трафик, делённый на пропускную способность, плюс запуски, с константами из записанного прогона. На большой матрице отношение времён близко к отношению трафика, а на маленькой заметнее цена запусков.',
  bTl: 'Каждая версия сверена по 8 строкам с расчётом на процессоре. Сравните отношение времён с отношением трафика.',
  mb: 'МиБ',
  wc: {max: '// максимум по рабочей группе', sum: '// сумма по рабочей группе', rmax: '// максимум строки -> aux[row]', rsum: '// сумма строки y -> aux[r + row]', es: '// y = exp(x - max), сумма строки -> aux[r + row]', f3: '// одно ядро, три прохода по строке', reg: e => `// одно ядро, строка в регистрах: ${e} значений на поток`},
} : {
  modes: ['Three kernels', 'One fused kernel'], step: 'Step', play: 'Play', pause: 'Pause', reset: 'Reset', wait: 'once you answer the Predict below',
  mem: 'GPU memory (DRAM)', sm: 'kernels on the SMs', tmp: 'not written',
  k: ['kernel launches', 'bytes read per element', 'bytes written per element', 'time on 2²⁶ elements'],
  h0: m => m ? 'One kernel reads x, w and b, computes the whole chain in registers and writes only y. Press Step.' : 'Three kernels, one per operation. Press Step to launch the first.',
  hk: ['mul reads x and w and writes t, which moves 12 bytes per element. Only the next kernel needs t.',
       'add reads t back, and b, and writes u. t went to DRAM and back for a single addition.',
       'gelu reads u and writes y. The total is 32 bytes per element and three launches, and 16 of those bytes carry the intermediates t and u.'],
  hf: 'One launch reads 12 bytes and writes 4 per element. t and u never left the registers, so the traffic is half that of three kernels.',
  pk: ['three kernels', 'one kernel', 'faster, fused'], ms: 'ms', us: 'µs',
  rL: 'Time and bandwidth against size', rM: ['time, ms', 'GB/s'],
  peak: 'DRAM peak about 616 GB/s, by specification', elems: 'elements', gbs: 'GB/s',
  rT: (sm, r0, mid, big, rb, bwm, bwb) => `On ${sm} elements both versions are bound by launches: ${r0}. In the middle, at ${mid} elements, the fused kernel's arrays fit in L2, and it already reaches ${bwm} GB/s, against ${bwb} GB/s on ${big} elements. On ${big} elements the fused kernel is ${rb} times faster, almost exactly the ratio of bytes.`,
  note: (k) => `The program's unfused_bytes column counts ${k} accesses per element. The code makes 8: mul reads 2 and writes 1, add 2 and 1, gelu 1 and 1. This page counts bytes from the code.`,
  cO: ['as recorded: mul, add, then unary', 'unary (gelu, exp, …)', 'with one more input (* w, + b)'],
  cL: 'Model calibrated on the recorded run',
  bars: ['separate', 'fused'],
  ck: ['faster, fused', 'bytes per element, separate', 'bytes per element, fused', 'share of launches in the separate time'],
  cT: (l0, l1, bw) => `The constants come from the record: the first launch ${l0} µs, each further launch in a chain ${l1} µs more, bandwidth ${bw} GB/s (the bytes of the large fused kernel divided by its time).`,
  vn: ['1. Five kernels', '2. Three kernels', '3. One kernel, three passes', '4. Row in registers'],
  vd: ['as naive code does it: max, subtract, exp, sum, divide', 'max; exp and sum together; divide', 'reads the row three times, but in one launch', 'read once, write once'],
  trip: {k: 'launch', r: 'read', w: 'write'},
  launches: n => n === 1 ? '1 launch' : `${n} launches`, traffic: t => `traffic ${t} × matrix`,
  run: 'Run the measurement', measuring: (v, i, n) => `<b>Measuring:</b> ${v}, ${i} of ${n}…`,
  done: n => `<b>Done.</b> Measured on ${n}. ${G.persist ? 'The result is saved in this browser.' : 'The result is kept until you leave this page.'}`, broke: '<b>The run stopped</b> because of an error. The browser\'s message: ',
  ok: 'checked', bad: 'wrong result', model: 'model',
  liveL: (n, c) => `Your GPU: ${n}, 4096 × ${c}`, modelL: c => `Model of the recorded GPU, 4096 × ${c}, not a measurement`,
  bk: ['version 4 against version 1', 'useful bandwidth of the best version', 'matrix size'],
  bT: 'Dashed bars are a model that divides traffic by bandwidth and adds the launches, with the constants from the recorded run. On a large matrix the ratio of times follows the ratio of traffic, and on a small one the launches weigh more.',
  bTl: 'Each version was checked on 8 rows against a computation on the CPU. Compare the ratio of times with the ratio of traffic.',
  mb: 'MiB',
  wc: {max: '// max over the workgroup', sum: '// sum over the workgroup', rmax: '// row max -> aux[row]', rsum: '// row sum of y -> aux[r + row]', es: '// y = exp(x - max), row sum -> aux[r + row]', f3: '// one kernel, three passes over the row', reg: e => `// one kernel, the row in registers: ${e} values per thread`},
};
const sup = k => '2' + String(k).split('').map(d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]).join('');

/* ---------- recorded constants ---------- */
const R = rec('08-fusion_fusion', 'fusion') || [];
const BYTES = {u: 8 * 4, f: 4 * 4};               // per element, counted from the code
const CAL = (() => {
  if (!R.length) return {l0: 4e-3, l1: 2e-3, bw: 550};
  const a = R[0], z = R[R.length - 1];
  return {l0: a.fused_ms, l1: Math.max(0, (a.unfused_ms - a.fused_ms) / 2), bw: BYTES.f * z.n / (z.fused_ms * 1e-3) / 1e9};
})();
const mT = (launches, bytes) => CAL.l0 + (launches - 1) * CAL.l1 + bytes / (CAL.bw * 1e9) * 1e3; // ms

/* ---------- hero: step-through ---------- */
const ARR = ['x', 'w', 'b', 't', 'u', 'y'];
const KS = [
  [{n: 'mul', r: ['x', 'w'], w: ['t'], code: 'mul<<<g, 256>>>(x, w, t, n);    // t = x * w'},
   {n: 'add', r: ['t', 'b'], w: ['u'], code: 'add<<<g, 256>>>(t, b, u, n);    // u = t + b'},
   {n: 'gelu', r: ['u'], w: ['y'], code: 'act<<<g, 256>>>(u, y, n);       // y = gelu(u)'}],
  [{n: 'fused', r: ['x', 'w', 'b'], w: ['y'], code: 'fused<<<g, 256>>>(x, w, b, y, n); // y = gelu(x * w + b)'}]];
const H = {m: 0, s: 0, tm: null};
function drawHero() {
  const ks = KS[H.m], s = $('hG'), W = s.clientWidth, Ht = s.clientHeight; if (!W || !Ht) return;
  $('hC').innerHTML = ks.map((k, i) => `<div class="${i === H.s - 1 ? 'on' : i >= H.s ? 'dim' : ''}">${esc(k.code)}</div>`).join('');
  const pad = 8, aw = Math.min(70, (W - 2 * pad) / 6 - 8), ah = 40, ay = 36, ky = Ht - 86, kh = 46;
  const AX = i => pad + (W - 2 * pad) * (i + .5) / 6, KX = i => pad + (W - 2 * pad) * (i + .5) / ks.length;
  const kw = Math.min(150, (W - 2 * pad) / ks.length - 16);
  const done = ks.slice(0, H.s), written = new Set(done.flatMap(k => k.w));
  let g = `<defs><marker id="hA" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--cu)"/></marker><marker id="hB" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--au)"/></marker></defs>`;
  g += `<rect x="2" y="2" width="${W - 4}" height="${ay + ah + 12}" rx="5" fill="none" stroke="var(--ln)"/><text class="ax" x="10" y="20">${S_.mem}</text>`;
  g += `<rect x="2" y="${ky - 10}" width="${W - 4}" height="${kh + 40}" rx="5" fill="none" stroke="var(--ln)" stroke-dasharray="4 4"/><text class="ax" x="10" y="${ky + kh + 22}">${S_.sm}</text>`;
  done.forEach((k, i) => {
    const cur = i === H.s - 1, op = cur ? 1 : .35, sw = cur ? 2.2 : 1.2;
    k.r.forEach(a => { const ax = AX(ARR.indexOf(a)); g += `<line x1="${ax}" y1="${ay + ah}" x2="${KX(i) - kw / 4 + (ARR.indexOf(a) - 2) * 6}" y2="${ky - 2}" stroke="var(--au)" stroke-width="${sw}" opacity="${op}" marker-end="url(#hB)"/>`; });
    k.w.forEach(a => { const ax = AX(ARR.indexOf(a)); g += `<line x1="${KX(i) + kw / 4}" y1="${ky}" x2="${ax}" y2="${ay + ah + 3}" stroke="var(--cu)" stroke-width="${sw}" opacity="${op}" marker-end="url(#hA)"/>`; });
  });
  ARR.forEach((a, i) => {
    const tmpOff = H.m === 1 && (a === 't' || a === 'u'), wr = written.has(a);
    const fill = tmpOff ? 'url(#hH)' : wr ? 'color-mix(in srgb,var(--cu) 30%,var(--s2))' : 'var(--s1)';
    g += `<rect x="${AX(i) - aw / 2}" y="${ay}" width="${aw}" height="${ah}" rx="3" fill="${fill}" stroke="${wr ? 'var(--cu)' : 'var(--ln)'}"/><text x="${AX(i)}" y="${ay + 25}" text-anchor="middle" style="font:600 15px 'IBM Plex Mono',monospace;fill:${tmpOff ? 'var(--mut)' : 'var(--ink)'}">${a}</text>`;
    if (tmpOff && W > 420) g += `<text class="ax" x="${AX(i)}" y="${ay + ah + 14}" text-anchor="middle">${S_.tmp}</text>`;
  });
  g = g.replace('</defs>', `<pattern id="hH" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill="var(--off)"/></pattern></defs>`);
  ks.forEach((k, i) => {
    const st = i < H.s - 1 ? 'past' : i === H.s - 1 ? 'cur' : 'wait';
    g += `<rect x="${KX(i) - kw / 2}" y="${ky}" width="${kw}" height="${kh}" rx="4" fill="${st === 'cur' ? (H.m ? 'var(--te)' : 'var(--cu)') : st === 'past' ? 'var(--s1)' : 'var(--s2)'}" stroke="${st === 'wait' ? 'var(--ln)' : 'none'}" ${st === 'wait' ? 'stroke-dasharray="4 3"' : ''}/><text x="${KX(i)}" y="${ky + 29}" text-anchor="middle" style="font:600 14px 'IBM Plex Mono',monospace;fill:${st === 'cur' ? 'var(--on)' : st === 'wait' ? 'var(--mut)' : 'var(--ink)'}">${k.n}</text>`;
  });
  s.innerHTML = g;
  const rd = done.reduce((a, k) => a + k.r.length * 4, 0), wb = done.reduce((a, k) => a + k.w.length * 4, 0);
  const last = R.length ? R[R.length - 1] : null, fin = H.s === ks.length;
  /* the recorded time answers the Predict below, so it waits for that answer */
  const shown = G.answered('p-fuse');
  const tRec = last && fin && shown ? nf(H.m ? last.fused_ms : last.unfused_ms, 2) + ' ' + S_.ms : '—';
  $('hK').innerHTML = [[String(H.s), S_.k[0]], [String(rd), S_.k[1]], [String(wb), S_.k[2]], [tRec, `<span class="tag rec">${G.t('recorded')}</span> ${S_.k[3]}${shown ? '' : ', ' + S_.wait}`]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  $('hT').textContent = H.s === 0 ? S_.h0(H.m) : H.m ? S_.hf : S_.hk[H.s - 1];
}
const hStop = () => { clearInterval(H.tm); H.tm = null; $('hP').textContent = S_.play; };
$('hS').textContent = S_.step; $('hP').textContent = S_.play; $('hR').textContent = S_.reset;
$('hS').addEventListener('click', () => { hStop(); H.s = Math.min(KS[H.m].length, H.s + 1); safe(drawHero); });
$('hR').addEventListener('click', () => { hStop(); H.s = 0; safe(drawHero); });
$('hP').addEventListener('click', () => {
  if (H.tm) { hStop(); return; }
  const n = KS[H.m].length; if (H.s >= n) H.s = 0;
  if (RM) { H.s = n; safe(drawHero); return; }
  $('hP').textContent = S_.pause;
  H.tm = setInterval(() => { H.s++; safe(drawHero); if (H.s >= n) hStop(); }, 1000);
  safe(drawHero);
});
seg($('hM'), S_.modes, 0, i => { hStop(); H.m = i; H.s = 0; safe(drawHero); });
new ResizeObserver(() => safe(drawHero)).observe($('hF'));
document.addEventListener('predicted', e => { if (e.detail === 'p-fuse') safe(drawHero); });

/* ---------- predict answer ---------- */
safe(() => {
  if (!R.length) return;
  const z = R[R.length - 1];
  $('pK').innerHTML = [[nf(z.unfused_ms, 2) + ' ' + S_.ms, S_.pk[0]], [nf(z.fused_ms, 2) + ' ' + S_.ms, S_.pk[1]], ['×' + nf(z.unfused_ms / z.fused_ms, 2), S_.pk[2]]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
});

/* ---------- recorded chart ---------- */
const RC = {m: 0};
function drawRec() {
  const s = $('rG'), W = s.clientWidth, Ht = s.clientHeight; if (!W || !Ht || !R.length) return;
  const ml = 52, mr = 18, mt = 10, mb = 34, lx = R.map(p => Math.log2(p.n)); // mr: room for half of the last tick label
  const X = v => ml + (v - lx[0]) / (lx[lx.length - 1] - lx[0]) * (W - ml - mr);
  const bw = (p, k) => (k === 'u' ? BYTES.u : BYTES.f) * p.n / ((k === 'u' ? p.unfused_ms : p.fused_ms) * 1e-3) / 1e9;
  let Y, ticks, fmt, val;
  if (RC.m === 0) {
    const lo = Math.floor(Math.log10(Math.min(...R.map(p => p.fused_ms)))), hi = Math.ceil(Math.log10(Math.max(...R.map(p => p.unfused_ms))));
    Y = v => mt + (hi - Math.log10(v)) / (hi - lo) * (Ht - mt - mb);
    ticks = []; for (let e = lo; e <= hi; e++) ticks.push(10 ** e);
    fmt = v => v >= 1 ? nf(v) : nf(v, -Math.log10(v));
    val = (p, k) => k === 'u' ? p.unfused_ms : p.fused_ms;
  } else {
    const hi = Math.ceil(Math.max(800, ...R.map(p => bw(p, 'f'))) / 200) * 200;
    Y = v => mt + (1 - v / hi) * (Ht - mt - mb);
    ticks = []; for (let v = 0; v <= hi; v += 200) ticks.push(v);
    fmt = v => nf(v); val = bw;
  }
  let g = '';
  ticks.forEach(v => { g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)"/><text class="ax" x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end">${fmt(v)}</text>`; });
  R.forEach((p, i) => { if (W > 420 || i % 2 === 0) g += `<text class="ax" x="${X(lx[i])}" y="${Ht - 12}" text-anchor="middle">${sup(lx[i])}</text>`; });
  if (RC.m === 1) g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(616)}" y2="${Y(616)}" stroke="var(--au)" stroke-dasharray="6 4" stroke-width="1.6"/>`;
  [['u', 'var(--cu)'], ['f', 'var(--te)']].forEach(([k, c]) => {
    g += `<polyline fill="none" stroke="${c}" stroke-width="2.2" points="${R.map((p, i) => `${X(lx[i])},${Y(val(p, k))}`).join(' ')}"/>`;
    R.forEach((p, i) => { g += `<circle cx="${X(lx[i])}" cy="${Y(val(p, k))}" r="4" fill="${c}"><title>n = ${nf(p.n)}: ${nf(val(p, k), RC.m ? 0 : 4)} ${RC.m ? S_.gbs : S_.ms}</title></circle>`; });
  });
  s.innerHTML = g;
  $('rKey').innerHTML = RC.m ? `<i style="background:repeating-linear-gradient(90deg,var(--au) 0 5px,transparent 5px 8px)"></i>${S_.peak}` : '';
}
safe(() => {
  if (!R.length) return;
  const meta = recMeta('08-fusion_fusion');
  $('rL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> ${S_.rL} · ${esc(meta.device)}`;
  seg($('rM'), S_.rM, 0, i => { RC.m = i; safe(drawRec); });
  const a = R[0], z = R[R.length - 1];
  const bwf = R.map(p => BYTES.f * p.n / (p.fused_ms * 1e-3) / 1e9);
  /* the middle: the largest size whose fused traffic fits in the 5.5 MiB L2 */
  const L2 = 5.5 * 1048576, fit = R.map((p, i) => i).filter(i => BYTES.f * R[i].n <= L2), im = fit.length ? fit[fit.length - 1] : 0;
  $('rT').textContent = S_.rT(sup(Math.log2(a.n)), `${nf(a.unfused_ms * 1e3, 1)} ${S_.us} / ${nf(a.fused_ms * 1e3, 1)} ${S_.us}`, sup(Math.log2(R[im].n)), sup(Math.log2(z.n)), nf(z.unfused_ms / z.fused_ms, 2), nf(bwf[im]), nf(bwf[bwf.length - 1]));
  const k = Math.round(z.unfused_bytes / z.n / 4);
  if (k !== 8) $('rNote').textContent = S_.note(k);
  new ResizeObserver(() => safe(drawRec)).observe($('rF'));
});

/* ---------- chain model ---------- */
const C = {t: 0};
function drawChain() {
  const k = +$('cK').value, e = +$('cN').value, n = 2 ** e;
  $('cKv').textContent = String(k); $('cNv').textContent = sup(e);
  $('cK').setAttribute('aria-valuetext', String(k)); $('cN').setAttribute('aria-valuetext', `2^${e}, ${nf(n)}`);
  /* bytes per element: an op with a second input reads 2 and writes 1 (12 B), a unary one reads 1 and writes 1 (8 B);
     the recorded chain is two ops with a second input (mul, add), then unary ones */
  const nb = C.t === 0 ? Math.min(k, 2) : C.t === 2 ? k : 0;
  const bu = 12 * nb + 8 * (k - nb), bf = 4 * (1 + nb) + 4;
  const tu = mT(k, bu * n), tf = mT(1, bf * n), lu = CAL.l0 + (k - 1) * CAL.l1;
  const fmt = v => v < 1 ? nf(v * 1e3, 1) + ' ' + S_.us : nf(v, 2) + ' ' + S_.ms;
  $('cL').innerHTML = `<span class="tag mod">${G.t('model')}</span> ${S_.cL}`;
  bars($('cB'), [{label: S_.bars[0], value: tu, text: fmt(tu)}, {label: S_.bars[1], value: tf, cls: 'lo', text: fmt(tf)}]);
  $('cKV').innerHTML = [['×' + nf(tu / tf, 2), S_.ck[0]], [String(bu), S_.ck[1]], [String(bf), S_.ck[2]], [nf(lu / tu * 100) + '%', S_.ck[3]]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  $('cT').textContent = S_.cT(nf(CAL.l0 * 1e3, 1), nf(CAL.l1 * 1e3, 1), nf(CAL.bw));
}
seg($('cO'), S_.cO, 0, i => { C.t = i; safe(drawChain); });
['cK', 'cN'].forEach(id => $(id).addEventListener('input', () => safe(drawChain)));
safe(drawChain);

/* ---------- softmax kernels (WGSL) ---------- */
const HDR = `struct P { r: u32, c: u32 }
@group(0) @binding(0) var<storage, read> x: array<f32>;
@group(0) @binding(1) var<storage, read_write> y: array<f32>;
@group(0) @binding(2) var<storage, read_write> aux: array<f32>;
@group(0) @binding(3) var<uniform> p: P;
var<workgroup> red: array<f32, 256>;

fn rmax(t: u32, v: f32) -> f32 {                 ${S_.wc.max}
  red[t] = v;
  workgroupBarrier();
  for (var k = 128u; k > 0u; k >>= 1u) {
    if (t < k) { red[t] = max(red[t], red[t + k]); }
    workgroupBarrier();
  }
  let r = red[0];
  workgroupBarrier();
  return r;
}
fn rsum(t: u32, v: f32) -> f32 {                 ${S_.wc.sum}
  red[t] = v;
  workgroupBarrier();
  for (var k = 128u; k > 0u; k >>= 1u) {
    if (t < k) { red[t] = red[t] + red[t + k]; }
    workgroupBarrier();
  }
  let r = red[0];
  workgroupBarrier();
  return r;
}
`;
const ROW = `@compute @workgroup_size(256)
fn main(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let row = wg.x;
  let base = row * p.c;`;
const EW = body => `${HDR}
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) nw: vec3u) {
  let i = g.x + g.y * nw.x * 256u;
  if (i >= p.r * p.c) { return; }
    ${body}
}`;
const K_MAX = `${HDR}
${S_.wc.rmax}
${ROW}
  var m = -3.4e38;
  for (var j = t; j < p.c; j += 256u) { m = max(m, x[base + j]); }
  let r = rmax(t, m);
  if (t == 0u) { aux[row] = r; }
}`;
const K_SUM = `${HDR}
${S_.wc.rsum}
${ROW}
  var s = 0.0;
  for (var j = t; j < p.c; j += 256u) { s += y[base + j]; }
  let r = rsum(t, s);
  if (t == 0u) { aux[p.r + row] = r; }
}`;
const K_EXPSUM = `${HDR}
${S_.wc.es}
${ROW}
  let m = aux[row];
  var s = 0.0;
  for (var j = t; j < p.c; j += 256u) {
    let e = exp(x[base + j] - m);
    y[base + j] = e;
    s += e;
  }
  let r = rsum(t, s);
  if (t == 0u) { aux[p.r + row] = r; }
}`;
const K_DIV = EW('y[i] = y[i] / aux[p.r + i / p.c];');
const K_F3 = `${HDR}
${S_.wc.f3}
${ROW}
  var m = -3.4e38;
  for (var j = t; j < p.c; j += 256u) { m = max(m, x[base + j]); }
  let M = rmax(t, m);
  var s = 0.0;
  for (var j = t; j < p.c; j += 256u) { s += exp(x[base + j] - M); }
  let S = rsum(t, s);
  for (var j = t; j < p.c; j += 256u) { y[base + j] = exp(x[base + j] - M) / S; }
}`;
const K_REG = E => `${HDR}
${S_.wc.reg(E)}
${ROW}
  var v: array<f32, ${E}>;
  var m = -3.4e38;
  for (var q = 0u; q < ${E}u; q++) { v[q] = x[base + t + q * 256u]; m = max(m, v[q]); }
  let M = rmax(t, m);
  var s = 0.0;
  for (var q = 0u; q < ${E}u; q++) { v[q] = exp(v[q] - M); s += v[q]; }
  let S = rsum(t, s);
  for (var q = 0u; q < ${E}u; q++) { y[base + t + q * 256u] = v[q] / S; }
}`;
const VER = [
  {tr: 8, ln: 5, trips: 'k r k r w k r w k r k r w', ks: () => [['row', K_MAX], ['ew', EW('y[i] = x[i] - aux[i / p.c];')], ['ew', EW('y[i] = exp(y[i]);')], ['row', K_SUM], ['ew', K_DIV]]},
  {tr: 5, ln: 3, trips: 'k r k r w k r w', ks: () => [['row', K_MAX], ['row', K_EXPSUM], ['ew', K_DIV]]},
  {tr: 4, ln: 1, trips: 'k r r r w', ks: () => [['row', K_F3]]},
  {tr: 2, ln: 1, trips: 'k r w', ks: C => [['row', K_REG(C / 256)]]}];
safe(() => {
  $('vV').innerHTML = VER.map((v, i) => `<div class="panel"><h3>${esc(S_.vn[i])}</h3><p>${esc(S_.vd[i])}</p><div class="trips">${v.trips.split(' ').map(s => `<i class="${s}">${S_.trip[s]}</i>`).join('')}</div></div>`).join('');
  const all = [];
  VER.forEach((v, i) => { const ks = v.ks(1024); ks.forEach((k, j) => all.push([`${i + 1}${ks.length > 1 ? '.' + (j + 1) : ''}`, k[1]])); });
  seg($('vS'), all.map(a => esc(a[0])), 0, i => { $('vK').textContent = all[i][1]; });
  $('vK').textContent = all[0][1];
});

/* ---------- live softmax bench ---------- */
const CS = [256, 1024, 4096], ROWS = 4096;
/* results are stored under a new key: the old one held five versions, one of which (online softmax) moved to chapter 11 */
const B = {c: 1, res: store('fusion.sm4'), busy: false, g: null, bgl: null, pl: null};
function drawBench() {
  const mine = B.res && B.res.pts, C = mine ? B.res.c : CS[B.c], RCn = ROWS * C;
  const pts = mine ? B.res.pts : VER.map(v => ({t: mT(v.ln, v.tr * RCn * 4) * 1e-3, ok: null}));
  const mt = Math.max(...pts.map(p => p.t || 0)) || 1;
  $('bL').innerHTML = mine ? `<span class="tag live">${G.t('live')}</span> ${esc(S_.liveL(B.res.name, C))}` : `<span class="tag mod">${G.t('model')}</span> ${S_.modelL(C)}`;
  $('bB').innerHTML = VER.map((v, i) => { const p = pts[i]; return `<div class="sr${mine ? '' : ' md'}"><div class="nm"><b>${esc(S_.vn[i])}</b><span>${S_.launches(v.ln)}, ${S_.traffic(v.tr)}</span></div><div class="tt"><div class="a"><i style="width:${((p.t || 0) / mt * 100).toFixed(1)}%"></i></div><div class="b"><i style="width:${(v.tr / 8 * 100).toFixed(1)}%"></i></div></div><div class="v">${p.t ? nf(p.t * 1e3, p.t < 1e-3 ? 3 : 2) + ' ' + S_.ms : '—'}<small>${p.ok === true ? S_.ok : p.ok === false ? S_.bad : mine ? '' : S_.model}</small></div></div>`; }).join('');
  const best = Math.min(...pts.map(p => p.t || 1e9)), w = pts[0].t, gbs = 2 * RCn * 4 / best / 1e9;
  $('bKV').innerHTML = [[w && best < 1e9 ? '×' + nf(w / best, 1) : '—', S_.bk[0]], [best < 1e9 ? nf(gbs, gbs < 10 ? 2 : 0) + ' ' + S_.gbs : '—', S_.bk[1]], [nf(RCn * 4 / 1048576) + ' ' + S_.mb, S_.bk[2]]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  $('bT').textContent = mine ? S_.bTl : S_.bT;
}
async function initBench() {
  const g = await gpu($('bSt'));
  if (!g) return;
  const e = (b, t) => ({binding: b, visibility: GPUShaderStage.COMPUTE, buffer: {type: t}});
  B.bgl = g.dev.createBindGroupLayout({entries: [e(0, 'read-only-storage'), e(1, 'storage'), e(2, 'storage'), e(3, 'uniform')]});
  B.pl = g.dev.createPipelineLayout({bindGroupLayouts: [B.bgl]});
  B.g = {...g, short: g.info.description || g.info.vendor || g.name};
  $('bRun').disabled = false;
}
async function timeCB(dev, enc) {
  const go = async R => { const e = dev.createCommandEncoder(), ps = e.beginComputePass(); for (let r = 0; r < R; r++) enc(ps); ps.end(); const cb = e.finish(), t0 = performance.now(); dev.queue.submit([cb]); await dev.queue.onSubmittedWorkDone(); return (performance.now() - t0) / 1000; };
  dev.pushErrorScope('validation'); await go(1); const er = await dev.popErrorScope(); if (er) throw new Error(er.message);
  const t1 = await go(1), R = Math.max(1, Math.min(500, Math.ceil(.1 / Math.max(t1, 1e-6))));
  let best = 1e9; for (let k = 0; k < 3; k++) best = Math.min(best, await go(R) / R); return best;
}
async function readBack(dev, buf, n) {
  const r = dev.createBuffer({size: n * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST});
  const e = dev.createCommandEncoder(); e.copyBufferToBuffer(buf, 0, r, 0, n * 4); dev.queue.submit([e.finish()]);
  await r.mapAsync(GPUMapMode.READ); const a = new Float32Array(r.getMappedRange().slice(0)); r.unmap(); r.destroy(); return a;
}
async function runBench() {
  if (!B.g || B.busy) return;
  B.busy = true; $('bRun').setAttribute('aria-disabled', 'true');
  const dev = B.g.dev, C = CS[B.c], RCn = ROWS * C, U = GPUBufferUsage;
  let bx, by, ba, bu;
  try {
    const host = new Float32Array(RCn); { let s = 9; for (let i = 0; i < RCn; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; host[i] = ((s >>> 0) % 8000) / 1000 - 4; } }
    bx = dev.createBuffer({size: RCn * 4, usage: U.STORAGE | U.COPY_DST}); dev.queue.writeBuffer(bx, 0, host);
    by = dev.createBuffer({size: RCn * 4, usage: U.STORAGE | U.COPY_SRC | U.COPY_DST});
    ba = dev.createBuffer({size: 2 * ROWS * 4, usage: U.STORAGE});
    bu = dev.createBuffer({size: 16, usage: U.UNIFORM | U.COPY_DST}); dev.queue.writeBuffer(bu, 0, new Uint32Array([ROWS, C, 0, 0]));
    const bg = dev.createBindGroup({layout: B.bgl, entries: [bx, by, ba, bu].map((b, i) => ({binding: i, resource: {buffer: b}}))});
    const nwg = RCn / 256, ex = Math.min(32768, nwg), ey = nwg / ex;
    const pts = VER.map(() => ({t: 0, ok: null}));
    for (let i = 0; i < VER.length; i++) {
      $('bSt').innerHTML = S_.measuring(esc(S_.vn[i]), i + 1, VER.length);
      const ks = [];
      for (const [kind, code] of VER[i].ks(C)) ks.push([kind, await dev.createComputePipelineAsync({layout: B.pl, compute: {module: dev.createShaderModule({code}), entryPoint: 'main'}})]);
      const t = await timeCB(dev, ps => { ps.setBindGroup(0, bg); for (const [kind, pp] of ks) { ps.setPipeline(pp); if (kind === 'row') ps.dispatchWorkgroups(ROWS); else ps.dispatchWorkgroups(ex, ey); } });
      const out = await readBack(dev, by, RCn); let ok = true;
      for (let q = 0; q < 8 && ok; q++) {
        const r = (q * 523 + 7) % ROWS, b = r * C; let m = -1e30, s = 0;
        for (let j = 0; j < C; j++) m = Math.max(m, host[b + j]);
        for (let j = 0; j < C; j++) s += Math.exp(host[b + j] - m);
        for (let j = 0; j < C; j++) { const ref = Math.exp(host[b + j] - m) / s; if (!(Math.abs(out[b + j] - ref) <= 1e-6 + 1e-4 * ref)) { ok = false; break; } }
      }
      dev.queue.writeBuffer(by, 0, new Float32Array(RCn));
      pts[i] = {t, ok}; $('bPr').style.width = ((i + 1) / VER.length * 100) + '%';
      B.res = {pts: pts.slice(), c: C, name: B.g.short}; safe(drawBench);
    }
    store('fusion.sm4', B.res);
    $('bSt').innerHTML = S_.done(esc(B.g.short));
  } catch (e) { $('bSt').innerHTML = S_.broke + esc(e.message || e); }
  [bx, by, ba, bu].forEach(b => b && b.destroy());
  B.busy = false; $('bRun').removeAttribute('aria-disabled'); $('bRun').disabled = !B.g;
}
$('bRun').textContent = S_.run;
$('bRun').addEventListener('click', runBench);
if (B.res && B.res.c) B.c = Math.max(0, CS.indexOf(B.res.c));
seg($('bC'), CS.map(String), B.c, i => { B.c = i; if (!B.busy) B.res = null; safe(drawBench); });
safe(drawBench);
initBench();
}
