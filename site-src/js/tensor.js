/* Chapter 7, Tensor cores and precision: number-format explorer, spacing chart,
   accumulation-error model, mma fragment layouts, recorded GEMM run, pipeline model,
   live FP16 rounding check. */
{
const {$, esc, nf, safe, RM, seg, rec, recMeta, gpu, timeIt, pass, bars, store, lang} = G;
const RU = lang === 'ru';
const PROG = '07-tensor_tensor';
const PK = {sgemm_fp32: 13.4, fp16_in_fp32_acc: 53.8, fp16_in_fp16_acc: 107.6, wmma_simple: 53.8};  // Turing whitepaper peaks for the RTX 2080 Ti, TFLOP/s

const S_ = RU ? {
  fd: ['обычный float', 'вход тензорных ядер', 'brain float', 'half', 'веса, активации', 'градиенты', 'с масштабом на блок'],
  hw: ['не вход: только аккумулятор и CUDA-ядра', 'Ampere и новее: не здесь', 'Ampere и новее: не здесь', 'да: вход и аккумулятор', 'Ada, Hopper и новее: не здесь', 'Ada, Hopper и новее: не здесь', 'Blackwell: не здесь'],
  sat: 'насыщение до максимума', inf: 'переполнение: ∞', uf: 'ушло в ноль', sub: 'субнормальное', exact: 'точно', err: 'ошибка', bitsOf: 'биты',
  enter: 'Введите число, например 0,1 или 1e-5.', upTo: 'до',
  uX: 'значение', uY: 'шаг между соседними числами',
  aM: ['накопление в FP16, по одному произведению', 'накопление в FP16, по 8 произведений за шаг', 'накопление в FP32 (входы FP16)'],
  aRec: 'запись, K = 4096', aX: 'длина скалярного произведения K',
  aT: (m0, m1, m2, r16, r32) => `При K = 4096 наибольшие ошибки модели на 16 случайных векторах равны ${m0}, ${m1} и ${m2}. Живой раздел ниже берёт наибольшую из 64. В записи cuBLAS даёт ${r16} с FP16-аккумулятором и ${r32} с FP32. Запись с FP16 ближе к сумме блоками по 8, чем к сумме по одному, что согласуется с тем, что тензорное ядро складывает несколько произведений до округления. Порядок сложений внутри cuBLAS модели неизвестен, поэтому совпадения до цифры ждать не стоит.`,
  mS: ['m16n8k8 (Turing, sm_75)', 'm16n8k16 (Ampere и новее)'],
  thr: 'поток', grp: 'группа', inG: 'номер в группе',
  names: {sgemm_fp32: 'SGEMM FP32, CUDA-ядра', fp16_in_fp32_acc: 'FP16, накопление в FP32', fp16_in_fp16_acc: 'FP16, накопление в FP16', wmma_simple: 'простое WMMA'},
  rL: 'ТФЛОП/с, n = 4096', eL: 'Наибольшая относительная ошибка, 64 элемента, логарифмическая шкала',
  rT: (a, b, c, pk, link) => `От паспортного пика (около ${pk} ТФЛОП/с): SGEMM — ${a}, FP16 с накоплением в FP32 — ${b}, с накоплением в FP16 — ${c}. Результат выше 100% означает, что карта должна была работать выше паспортной частоты Boost, ведь число операций фиксировано. Частоту под нагрузкой запись не сохраняет (см. ${link}).`, ch9: 'главу 9',
  rKV: ['накопление в FP16 быстрее, чем в FP32', 'ошибка с накоплением в FP16 больше', 'тензорные ядра (накопление в FP32) быстрее SGEMM', 'простое WMMA медленнее SGEMM'],
  eT: (x) => `У обоих путей с накоплением в FP32 на тензорных ядрах (cuBLAS и WMMA) ошибка одна и та же и в ${x} раз больше, чем у SGEMM. Статья «Numerical behavior of NVIDIA tensor cores» (PeerJ Computer Science, 2021), где измерены V100, T4 (видеокарта Turing) и A100, сообщает, что внутренние сложения отбрасывают младшие биты вместо округления к ближайшему и не хранят защитных битов. Такое поведение объяснило бы разницу, но этот прогон его не проверяет. Опорное значение для SGEMM посчитано из входов FP32, а для остальных — из входов, уже округлённых до FP16, поэтому ошибка округления входов здесь не учтена.`,
  pS1: (s, e) => `В записи накопление в FP16 быстрее в ${s} раза, а ошибка больше в ${e} ${G.pl(+String(e).replace(/\s/g, '').replace(',', '.'), 'раз', 'раза', 'раз')}.`,
  pS2: (x) => `В записи простое WMMA-ядро в ${x} раза медленнее SGEMM.`,
  bM: ['накопление в FP32', 'в FP16, по одному', 'в FP16, по 8'],
  run: 'Запустить проверку', measuring: '<b>Идёт расчёт</b> на видеокарте…', done: n => `<b>Готово.</b> Посчитано на ${n}. ${G.persist ? 'Результат сохранён в этом браузере.' : 'Результат хранится, пока вы не уйдёте с этой страницы.'}`, broke: '<b>Запуск прервался</b> из-за ошибки. Сообщение браузера: ',
  liveL: n => `Ваша видеокарта: ${n}. Наибольшая относительная ошибка из 64, логарифмическая шкала`,
  modelL: 'Модель на этой странице, те же входы. Наибольшая относительная ошибка из 64',
  same: 'Видеокарта дала те же суммы, что и модель на странице, до бита. Округление по IEEE детерминировано, если порядок сложений тот же.',
  diff: k => `Видеокарта и модель разошлись в ${k} суммах из 192. Обычно это значит, что компилятор шейдера изменил порядок или слил умножение со сложением (FMA). Величина ошибки от этого не меняется.`,
} : {
  fd: ['ordinary float', 'tensor-core input', 'brain float', 'half', 'weights, activations', 'gradients', 'with a block scale'],
  hw: ['not an input: accumulator and CUDA cores only', 'Ampere and later: not here', 'Ampere and later: not here', 'yes: input and accumulator', 'Ada, Hopper and later: not here', 'Ada, Hopper and later: not here', 'Blackwell: not here'],
  sat: 'saturates to the maximum', inf: 'overflow: ∞', uf: 'underflows to zero', sub: 'subnormal', exact: 'exact', err: 'error', bitsOf: 'bits of',
  enter: 'Type a number, for example 0.1 or 1e-5.', upTo: 'up to',
  uX: 'value', uY: 'step between neighbouring numbers',
  aM: ['FP16 accumulation, one product at a time', 'FP16 accumulation, 8 products per step', 'FP32 accumulation (FP16 inputs)'],
  aRec: 'record, K = 4096', aX: 'length of the dot product K',
  aT: (m0, m1, m2, r16, r32) => `At K = 4096 the model's largest errors over 16 random vectors are ${m0}, ${m1} and ${m2}. The live section below takes the largest of 64. In the record, cuBLAS gives ${r16} with an FP16 accumulator and ${r32} with FP32. The FP16 record is closer to the sum in blocks of 8 than to the one-at-a-time sum, which fits a tensor core that adds several products before it rounds. The model does not know the order cuBLAS uses, so do not expect agreement to the digit.`,
  mS: ['m16n8k8 (Turing, sm_75)', 'm16n8k16 (Ampere and later)'],
  thr: 'thread', grp: 'group', inG: 'index in group',
  names: {sgemm_fp32: 'SGEMM FP32, CUDA cores', fp16_in_fp32_acc: 'FP16, FP32 accumulation', fp16_in_fp16_acc: 'FP16, FP16 accumulation', wmma_simple: 'naive WMMA'},
  rL: 'TFLOP/s, n = 4096', eL: 'Largest relative error, 64 elements, log scale',
  rT: (a, b, c, pk, link) => `Of the documented peak (about ${pk} TFLOP/s): SGEMM ${a}, FP16 with FP32 accumulation ${b}, with FP16 accumulation ${c}. A record above 100% means the card must have run above the rated boost clock, since the FLOP count is fixed. The record does not log the clock under load (see ${link}).`, ch9: 'chapter 9',
  rKV: ['FP16 accumulation faster than FP32', 'larger error with FP16 accumulation', 'tensor cores (FP32 accumulation) over SGEMM', 'naive WMMA slower than SGEMM'],
  eT: x => `Both FP32-accumulation paths on the tensor cores (cuBLAS and WMMA) show the same error, ${x} times that of SGEMM. The paper "Numerical behavior of NVIDIA tensor cores" (PeerJ Computer Science, 2021), which measured V100, T4 (a Turing GPU) and A100, reports that the internal additions truncate instead of rounding to nearest and keep no guard bits, so low bits are dropped. That would explain the gap, but this run does not test it. The reference for SGEMM is computed from the FP32 inputs, and the reference for the others from inputs already rounded to FP16, so input rounding is not part of these errors.`,
  pS1: (s, e) => `In the record FP16 accumulation is ${s} times faster, and its error is ${e} times larger.`,
  pS2: x => `In the record the naive WMMA kernel is ${x} times slower than SGEMM.`,
  bM: ['FP32 accumulation', 'FP16, one at a time', 'FP16, 8 per step'],
  run: 'Run the check', measuring: '<b>Computing</b> on the GPU…', done: n => `<b>Done.</b> Computed on ${n}. ${G.persist ? 'The result is saved in this browser.' : 'The result is kept until you leave this page.'}`, broke: '<b>The run stopped</b> because of an error. The browser\'s message: ',
  liveL: n => `Your GPU: ${n}. Largest relative error of 64, log scale`,
  modelL: 'The model on this page, same inputs. Largest relative error of 64',
  same: 'The GPU produced the same sums as the model on this page, bit for bit. IEEE rounding is deterministic when the order of additions is the same.',
  diff: k => `The GPU and the model differ in ${k} of 192 sums. Usually this means the shader compiler reordered additions or fused a multiply with an add (FMA). The size of the error does not change.`,
};
const SUP = {'-': '⁻', '+': '', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹'};
/* EN keeps 1.2e-6; RU writes 1,2·10⁻⁶, since e-notation with a decimal comma reads badly */
const e2 = v => { const s = v.toExponential(1); if (!RU) return s; const [m, x] = s.split('e'); return m.replace('.', ',') + '·10' + [...x].map(c => SUP[c]).join(''); };

/* ---------- formats ---------- */
const FMT = [
  {n: 'FP32', E: 8, M: 23}, {n: 'TF32', E: 8, M: 10, pad: 13}, {n: 'BF16', E: 8, M: 7}, {n: 'FP16', E: 5, M: 10},
  {n: 'FP8 e4m3', E: 4, M: 3, fn: 1}, {n: 'FP8 e5m2', E: 5, M: 2}, {n: 'FP4 e2m1', E: 2, M: 1, fn: 2}];
const rne = v => { const f = Math.floor(v), d = v - f; return d > .5 ? f + 1 : d < .5 ? f : (f % 2 === 0 ? f : f + 1); };
const lg2 = a => { let e = Math.floor(Math.log2(a)); if (2 ** e > a) e--; if (2 ** (e + 1) <= a) e++; return e; };
function qz(x, f) {
  const bias = 2 ** (f.E - 1) - 1, emin = 1 - bias, emax = f.fn ? 2 ** f.E - 1 - bias : 2 ** f.E - 2 - bias;
  const max = f.fn === 1 ? (2 - 2 * 2 ** -f.M) * 2 ** emax : (2 - 2 ** -f.M) * 2 ** emax;
  const s = x < 0 || Object.is(x, -0) ? 1 : 0, a = Math.abs(x), r = {s, v: 0, ov: false, sub: false, uf: false, ef: 0, mf: 0, max};
  if (a === 0 || isNaN(a)) return r;
  const e = Math.max(isFinite(a) ? lg2(a) : emax + 1, emin), step = 2 ** (e - f.M);
  let q = isFinite(a) ? rne(a / step) * step : Infinity;
  if (q > max) { r.ov = true; q = f.fn ? max : Infinity; }
  r.v = s ? -q : q;
  if (q === Infinity) { r.ef = 2 ** f.E - 1; return r; }
  if (q === 0) { r.uf = true; return r; }
  const ee = lg2(q);
  if (ee < emin) { r.sub = true; r.mf = Math.round(q / 2 ** (emin - f.M)); } else { r.ef = ee + bias; r.mf = Math.round((q / 2 ** ee - 1) * 2 ** f.M); }
  return r;
}
const fmtV = v => { if (!isFinite(v)) return v > 0 ? '∞' : '−∞'; if (v === 0) return '0'; const a = Math.abs(v); let t = a >= 1e6 || a < 1e-4 ? v.toExponential(6) : String(Number(v.toPrecision(10))); if (RU) t = t.replace('.', ','); return t.replace('-', '−'); };
const fmtMax = v => v >= 1e6 ? e2(v) : nf(v, v < 10 ? 1 : 0);
function bitsHtml(r, f) {
  const b = [`<i class="s">${r.s}</i>`];
  for (let k = f.E - 1; k >= 0; k--) b.push(`<i class="e">${(r.ef >> k) & 1}</i>`);
  for (let k = f.M - 1; k >= 0; k--) b.push(`<i class="m">${Math.floor(r.mf / 2 ** k) % 2}</i>`);
  for (let k = 0; k < (f.pad || 0); k++) b.push('<i class="x">·</i>');
  return b.join('');
}
function drawFmt() {
  const raw = $('xIn').value.trim().replace(',', '.').replace('−', '-');
  const x = raw === '1/3' ? 1 / 3 : Number(raw);
  if (raw === '' || isNaN(x)) { $('xR').innerHTML = `<p class="m" style="padding:12px 0">${S_.enter}</p>`; return; }
  $('xR').innerHTML = FMT.map((f, i) => {
    const r = qz(x, f), err = x === 0 ? 0 : Math.abs(r.v - x) / Math.abs(x);
    const note = r.ov ? (f.fn ? S_.sat : S_.inf) : r.uf ? S_.uf : r.sub ? S_.sub : '';
    const errT = err === 0 ? S_.exact : !isFinite(err) ? '—' : err >= .01 ? nf(err * 100, 1) + '%' : e2(err);
    return `<div class="fr${i === 3 ? '' : i === 0 ? '' : ' off'}"><div class="nm"><b>${f.n}</b><span>${esc(S_.fd[i])}, 1 + ${f.E} + ${f.M}</span></div>`
      + `<div class="bt" aria-label="${S_.bitsOf} ${f.n}">${bitsHtml(r, f)}</div>`
      + `<div class="vl">${fmtV(r.v)}${note ? `<br><span class="${r.sub ? 'm' : 'ov'}">${note}</span>` : ''}</div>`
      + `<div class="er">${errT}<small>${err === 0 || !isFinite(err) ? `${S_.upTo} ${fmtMax(r.max)}` : S_.err}</small></div>`
      + `<div class="hw ${i === 3 ? 'y' : 'n'}">${esc(S_.hw[i])}</div></div>`;
  }).join('');
}
const XP = ['3.14159265', '0.1', '1/3', '1000.5', '65504', '70000', '0.00001', '448', '1e-8'];
seg($('xP'), XP.map(v => esc(RU ? v.replace('.', ',') : v)), 0, i => { $('xIn').value = XP[i]; drawFmt(); });
$('xIn').addEventListener('input', () => { $('xP').querySelectorAll('.btn').forEach(b => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); }); drawFmt(); });
safe(drawFmt);

/* ---------- spacing chart ---------- */
const UF = [{f: FMT[0], c: 'var(--te)'}, {f: FMT[2], c: 'var(--au)'}, {f: FMT[3], c: 'var(--cu)'}];
function drawUlp() {
  const s = $('uG'), W = s.clientWidth, Hh = s.clientHeight; if (!W || !Hh) return;
  const ml = 50, mr = 12, mt = 12, mb = 38, pw = W - ml - mr, ph = Hh - mt - mb;
  const x0 = -9, x1 = 6, y0 = -16, y1 = 4;
  const X = v => ml + (Math.log10(v) - x0) / (x1 - x0) * pw, Y = v => mt + ph - (Math.log10(v) - y0) / (y1 - y0) * ph;
  let g = `<defs><clipPath id="uClip"><rect x="${ml}" y="${mt}" width="${pw}" height="${ph}"/></clipPath></defs>`;
  const thinX = pw / 5 < 60;   // narrow: label every other decade triple, so 1e-9 and 1e-6 do not collide
  for (let e = x0; e <= x1; e += 3) g += `<line x1="${X(10 ** e)}" x2="${X(10 ** e)}" y1="${mt}" y2="${mt + ph}" stroke="var(--ln)"/>` + (thinX && (e - x0) % 6 ? '' : `<text class="ax" x="${X(10 ** e)}" y="${mt + ph + 16}" text-anchor="${e === x0 ? 'start' : 'middle'}">1e${e}</text>`);
  for (let e = y0; e <= y1; e += 4) g += `<line x1="${ml}" x2="${ml + pw}" y1="${Y(10 ** e)}" y2="${Y(10 ** e)}" stroke="var(--ln)"/><text class="ax" x="${ml - 6}" y="${Y(10 ** e) + 4}" text-anchor="end">1e${e}</text>`;
  UF.forEach(({f, c}) => {
    const bias = 2 ** (f.E - 1) - 1, emin = 1 - bias, emax = 2 ** f.E - 2 - bias, max = (2 - 2 ** -f.M) * 2 ** emax;
    const lo = Math.max(10 ** x0, 2 ** (emin - f.M)), hi = Math.min(10 ** x1, max);
    const pts = [];
    let v = lo;
    while (v < hi) {
      const e = Math.max(lg2(v), emin), st = 2 ** (e - f.M), nx = Math.min(hi, e < emin ? 2 ** emin : 2 ** (e + 1));
      const vv = v < 2 ** emin ? 2 ** (emin - f.M) : st;
      pts.push(`${X(v).toFixed(1)},${Y(vv).toFixed(1)}`, `${X(nx).toFixed(1)},${Y(vv).toFixed(1)}`);
      v = v < 2 ** emin ? 2 ** emin : nx;
    }
    g += `<polyline points="${pts.join(' ')}" fill="none" stroke="${c}" stroke-width="2" clip-path="url(#uClip)"/>`;
    if (max < 10 ** x1) { const ym = Y(2 ** (emax - f.M)); g += `<circle cx="${X(max)}" cy="${ym}" r="5" fill="${c}" stroke="var(--s2)" stroke-width="2"><title>${f.n}: max ${fmtMax(max)}</title></circle>`; }
  });
  g += `<text x="${ml + pw / 2}" y="${Hh - 4}" text-anchor="middle" style="font-size:13px;fill:var(--mut)">${S_.uX}</text>`;
  { const t = S_.uY, cut = t.indexOf(' ', t.length / 2), two = t.length * 7.2 > pw - 8 && cut > 0;
    g += two ? `<text x="${ml + 4}" y="${mt + 12}" style="font-size:13px;fill:var(--mut)"><tspan x="${ml + 4}">${t.slice(0, cut)}</tspan><tspan x="${ml + 4}" dy="15">${t.slice(cut + 1)}</tspan></text>`
      : `<text x="${ml + 4}" y="${mt + 12}" style="font-size:13px;fill:var(--mut)">${t}</text>`; }
  s.innerHTML = g;
  $('uK').innerHTML = UF.map(u => `<span><i style="background:${u.c}"></i>${u.f.n}</span>`).join('');
}
new ResizeObserver(() => safe(drawUlp)).observe($('uF'));

/* ---------- accumulation model ---------- */
function q16(x) {
  if (x === 0) return 0;
  const a = Math.abs(x); if (a >= 65520) return x > 0 ? Infinity : -Infinity;
  const e = Math.max(lg2(a), -14), st = 2 ** (e - 10);
  const q = rne(a / st) * st;
  return x < 0 ? -q : q;
}
const f32 = Math.fround;
const MODES = [
  (a, b, o, K) => { let s = 0; for (let i = 0; i < K; i++) s = q16(s + a[o + i] * b[o + i]); return s; },
  (a, b, o, K) => { let s = 0; for (let i = 0; i < K; i += 8) { let p = 0; for (let j = 0; j < 8; j++) p = f32(p + a[o + i + j] * b[o + i + j]); s = q16(s + p); } return s; },
  (a, b, o, K) => { let s = 0; for (let i = 0; i < K; i++) s = f32(s + a[o + i] * b[o + i]); return s; },
];
const MC = ['var(--cu)', 'var(--au)', 'var(--te)'];
const AK = [64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384];
let aseed = 17;
const arnd = () => (aseed = aseed * 16807 % 2147483647) / 2147483647;
let ACC = null;
function computeAcc() {
  ACC = MODES.map(() => AK.map(() => 0));
  AK.forEach((K, ki) => {
    for (let t = 0; t < 16; t++) {
      const a = new Float64Array(K), b = new Float64Array(K);
      for (let i = 0; i < K; i++) { a[i] = q16(arnd()); b[i] = q16(arnd()); }
      let ref = 0; for (let i = 0; i < K; i++) ref += a[i] * b[i];
      MODES.forEach((m, mi) => { ACC[mi][ki] = Math.max(ACC[mi][ki], Math.abs(m(a, b, 0, K) - ref) / ref); });
    }
  });
}
const recRows = () => rec(PROG, 'gemm') || [];
const recOf = k => recRows().find(r => r.kernel === k);
function drawAcc() {
  if (!ACC) computeAcc();
  const s = $('aG'), W = s.clientWidth, Hh = s.clientHeight; if (!W || !Hh) return;
  const ml = 50, mr = 14, mt = 12, mb = 40, pw = W - ml - mr, ph = Hh - mt - mb, y0 = -8, y1 = 0;
  const X = k => ml + (Math.log2(k) - 6) / 8 * pw, Y = v => mt + ph - (Math.log10(Math.max(v, 1e-8)) - y0) / (y1 - y0) * ph;
  let g = '';
  for (let e = y0; e <= y1; e += 2) g += `<line x1="${ml}" x2="${ml + pw}" y1="${Y(10 ** e)}" y2="${Y(10 ** e)}" stroke="var(--ln)"/><text class="ax" x="${ml - 6}" y="${Y(10 ** e) + 4}" text-anchor="end">${e === 0 ? '100%' : '1e' + e}</text>`;
  // narrow: every other length, and not the last one, which would run into 4,096
  const tight = pw / 8 < 70;
  AK.forEach((k, i) => { if (W < 520 && (i % 2 || i === AK.length - 1)) return; if (tight && i === AK.length - 2) return; g += `<text class="ax" x="${X(k)}" y="${mt + ph + 16}" text-anchor="${i === AK.length - 1 ? 'end' : i === 0 ? 'start' : 'middle'}">${nf(k)}</text>`; });
  g += `<line x1="${X(4096)}" x2="${X(4096)}" y1="${mt}" y2="${mt + ph}" stroke="var(--mut)" stroke-dasharray="3 3"/>`;
  ACC.forEach((r, mi) => {
    g += `<polyline points="${r.map((v, i) => X(AK[i]) + ',' + Y(v)).join(' ')}" fill="none" stroke="${MC[mi]}" stroke-width="2"${mi === 1 ? ' stroke-dasharray="6 4"' : ''}/>`;
    g += r.map((v, i) => `<circle cx="${X(AK[i])}" cy="${Y(v)}" r="4" fill="${MC[mi]}" stroke="var(--s2)" stroke-width="2"><title>${esc(S_.aM[mi])}, K = ${AK[i]}: ${e2(v)}</title></circle>`).join('');
  });
  [['fp16_in_fp16_acc', 'var(--cu)'], ['fp16_in_fp32_acc', 'var(--te)']].forEach(([k, c]) => {
    const p = recOf(k); if (!p) return;
    const x = X(4096), y = Y(p.max_rel_err), d = 7;
    g += `<path d="M${x} ${y - d}L${x + d} ${y}L${x} ${y + d}L${x - d} ${y}Z" fill="var(--s2)" stroke="${c}" stroke-width="2.5"><title>${esc(S_.names[k])}: ${e2(p.max_rel_err)}</title></path>`;
  });
  g += `<text x="${ml + pw / 2}" y="${Hh - 4}" text-anchor="middle" style="font-size:13px;fill:var(--mut)">${S_.aX}</text>`;
  s.innerHTML = g;
  $('aL').innerHTML = S_.aM.map((n, i) => `<span><i style="background:${i === 1 ? `repeating-linear-gradient(90deg,${MC[i]} 0 4px,transparent 4px 6px)` : MC[i]}"></i>${esc(n)}</span>`).join('') + `<span><i style="background:var(--s2);outline:2px solid var(--mut);transform:rotate(45deg) scale(.8)"></i>${S_.aRec}</span>`;
  const r16 = recOf('fp16_in_fp16_acc'), r32 = recOf('fp16_in_fp32_acc'), k4 = AK.indexOf(4096);
  if (r16 && r32) $('aT').textContent = S_.aT(e2(ACC[0][k4]), e2(ACC[1][k4]), e2(ACC[2][k4]), e2(r16.max_rel_err), e2(r32.max_rel_err));
}
$('aR').addEventListener('click', () => { aseed = (Date.now() % 9999) + 3; ACC = null; safe(drawAcc); });
new ResizeObserver(() => safe(drawAcc)).observe($('aF'));

/* ---------- mma fragments ---------- */
const SHAPES = [
  {k: 8, a: (l, i) => [(l >> 2) + 8 * (i >> 1), (l % 4) * 2 + (i & 1)], na: 4, b: (l, i) => [(l % 4) * 2 + i, l >> 2], nb: 2},
  {k: 16, a: (l, i) => [(l >> 2) + 8 * ((i >> 1) & 1), (l % 4) * 2 + (i & 1) + (i >= 4 ? 8 : 0)], na: 8, b: (l, i) => [(l % 4) * 2 + (i & 1) + (i >= 2 ? 8 : 0), l >> 2], nb: 4},
];
const cOwn = (l, i) => [(l >> 2) + (i >= 2 ? 8 : 0), (l % 4) * 2 + (i & 1)];
const MM = {l: 5, s: 0};
function owners(sh) {
  const o = {A: {}, B: {}, C: {}};
  for (let l = 0; l < 32; l++) {
    for (let i = 0; i < sh.na; i++) o.A[sh.a(l, i).join(',')] = [l, i];
    for (let i = 0; i < sh.nb; i++) o.B[sh.b(l, i).join(',')] = [l, i];
    for (let i = 0; i < 4; i++) o.C[cOwn(l, i).join(',')] = [l, i];
  }
  return o;
}
function drawMma() {
  const sh = SHAPES[MM.s], own = owners(sh), l = MM.l, grp = l >> 2;
  const cells = (K, R, Cn) => { let h = ''; for (let r = 0; r < R; r++) for (let c = 0; c < Cn; c++) { const o = own[K][r + ',' + c][0]; h += `<i class="${o === l ? 'on' : (o >> 2) === grp ? 'g' : ''}" data-l="${o}" title="${K}[${r}][${c}]: ${S_.thr} ${o}">${o}</i>`; } return h; };
  $('mA').style.gridTemplateColumns = `repeat(${sh.k},auto)`; $('mB').style.gridTemplateColumns = 'repeat(8,auto)'; $('mC').style.gridTemplateColumns = 'repeat(8,auto)';
  $('mA').innerHTML = cells('A', 16, sh.k); $('mB').innerHTML = cells('B', sh.k, 8); $('mC').innerHTML = cells('C', 16, 8);
  $('mAl').textContent = `A 16 × ${sh.k} (FP16)`; $('mBl').textContent = `B ${sh.k} × 8 (FP16)`; $('mCl').textContent = 'C 16 × 8 (FP32)';
  [...$('mL').children].forEach((b, i) => { b.classList.toggle('on', i === l); b.setAttribute('aria-pressed', i === l); });
  const list = K => Object.entries(own[K]).filter(([, v]) => v[0] === l).sort((a, b) => a[1][1] - b[1][1]).map(([k]) => `${K}[${k.replace(',', '][')}]`).join(' ');
  $('mH').innerHTML = `${S_.thr} ${l}: ${S_.grp} ${grp}, ${S_.inG} ${l % 4}<br>A: ${list('A')}<br>B: ${list('B')}<br>C: ${list('C')}`;
}
$('mL').innerHTML = Array.from({length: 32}, (_, i) => `<button type="button" data-l="${i}" aria-pressed="false">${i}</button>`).join('');
$('mL').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { MM.l = +b.dataset.l; drawMma(); } });
document.querySelector('.mg').addEventListener('click', e => { const c = e.target.closest('i[data-l]'); if (c) { MM.l = +c.dataset.l; drawMma(); } });
seg($('mS'), S_.mS, 0, i => { MM.s = i; drawMma(); });
safe(drawMma);

/* ---------- recorded run ---------- */
safe(() => {
  const r = recRows(), meta = recMeta(PROG);
  if (!r.length) return;
  const g = k => recOf(k);
  bars($('rB'), r.map(p => ({label: esc(S_.names[p.kernel] || p.kernel), value: p.tflops, cls: p.kernel.startsWith('fp16') ? 'lo' : '', text: nf(p.tflops, 1)})));
  $('rL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> ${S_.rL} · ${esc(meta.device)}`;
  const pc = k => nf(g(k).tflops / PK[k] * 100) + '%';
  $('rT').innerHTML = S_.rT(pc('sgemm_fp32'), pc('fp16_in_fp32_acc'), pc('fp16_in_fp16_acc'), (a => RU ? a.join('; ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1])([PK.sgemm_fp32, PK.fp16_in_fp32_acc, PK.fp16_in_fp16_acc].map(v => nf(v, 1))), `<a href="profiling.html#roofline">${S_.ch9}</a>`);
  const lo = -8;
  bars($('eB'), r.map(p => ({label: esc(S_.names[p.kernel] || p.kernel), value: Math.log10(p.max_rel_err) - lo, cls: p.kernel === 'fp16_in_fp16_acc' ? '' : 'lo', text: e2(p.max_rel_err)})), -lo);
  $('eL').innerHTML = `<span class="tag rec">${G.t('recorded')}</span> ${S_.eL}`;
  const a = g('fp16_in_fp32_acc'), h = g('fp16_in_fp16_acc'), sg = g('sgemm_fp32'), w = g('wmma_simple');
  $('rKV').innerHTML = [['×' + nf(a.ms / h.ms, 2), S_.rKV[0]], ['×' + nf(h.max_rel_err / a.max_rel_err), S_.rKV[1]], ['×' + nf(sg.ms / a.ms, 1), S_.rKV[2]], ['×' + nf(w.ms / sg.ms, 1), S_.rKV[3]]].map(x => `<div><b>${x[0]}</b>${x[1]}</div>`).join('');
  $('eT').textContent = S_.eT(nf(a.max_rel_err / sg.max_rel_err));
  $('pS1').textContent = S_.pS1(nf(a.ms / h.ms, 2), nf(h.max_rel_err / a.max_rel_err));
  $('pKV1').innerHTML = [[nf(a.ms, 2) + (RU ? ' мс' : ' ms'), S_.names.fp16_in_fp32_acc], [nf(h.ms, 2) + (RU ? ' мс' : ' ms'), S_.names.fp16_in_fp16_acc], [e2(a.max_rel_err), S_.names.fp16_in_fp32_acc], [e2(h.max_rel_err), S_.names.fp16_in_fp16_acc]].map(x => `<div><b>${x[0]}</b>${x[1]}</div>`).join('');
  $('pS2').textContent = S_.pS2(nf(w.ms / sg.ms, 1));
});

/* ---------- live: FP16 rounding on the reader's GPU ---------- */
const ND = 64, KD = 4096;
const LD = (() => {
  let s = 12345; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  const a = new Float32Array(ND * KD), b = new Float32Array(ND * KD);
  for (let i = 0; i < a.length; i++) { a[i] = q16(r()); b[i] = q16(r()); }
  const ref = [], model = [];
  for (let d = 0; d < ND; d++) {
    let x = 0; for (let k = 0; k < KD; k++) x += a[d * KD + k] * b[d * KD + k];
    ref.push(x);
    model.push(f32(MODES[2](a, b, d * KD, KD)), q16(MODES[0](a, b, d * KD, KD)), q16(MODES[1](a, b, d * KD, KD)));
  }
  return {a, b, ref, model};
})();
const maxErr = out => [0, 1, 2].map(m => { let e = 0; for (let d = 0; d < ND; d++) e = Math.max(e, Math.abs(out[d * 3 + m] - LD.ref[d]) / LD.ref[d]); return e; });
const LB = {g: null, res: store('tensor.res'), busy: false};
function drawLive() {
  const mine = LB.res && LB.res.err, err = mine ? LB.res.err : maxErr(LD.model), lo = -8;
  $('bL').innerHTML = mine ? `<span class="tag live">${G.t('live')}</span> ${S_.liveL(esc(LB.res.name))}` : `<span class="tag mod">${G.t('model')}</span> ${S_.modelL}`;
  bars($('bB'), err.map((e, i) => ({label: esc(S_.bM[i]), value: Math.max(.05, Math.log10(Math.max(e, 1e-9)) - lo), cls: mine ? (i === 0 ? 'lo' : '') : 'md', text: e2(e)})), -lo);
  $('bT').textContent = mine ? (LB.res.diff === 0 ? S_.same : S_.diff(LB.res.diff)) : '';
}
async function initLive() {
  const g = await gpu($('bSt'));
  if (!g) return;
  LB.g = {...g, short: g.info.description || g.info.vendor || g.name};
  $('bRun').disabled = false;
}
async function runLive() {
  if (!LB.g || LB.busy) return;
  LB.busy = true; $('bRun').setAttribute('aria-disabled', 'true'); $('bSt').innerHTML = S_.measuring;
  const {dev} = LB.g;
  const mk = src => { const b = dev.createBuffer({size: src.byteLength, usage: GPUBufferUsage.STORAGE, mappedAtCreation: true}); new Float32Array(b.getMappedRange()).set(src); b.unmap(); return b; };
  const a = mk(LD.a), b = mk(LD.b);
  const out = dev.createBuffer({size: ND * 3 * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC});
  const rd = dev.createBuffer({size: ND * 3 * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST});
  try {
    dev.pushErrorScope('validation');
    const pipe = await dev.createComputePipelineAsync({layout: 'auto', compute: {module: dev.createShaderModule({code: $('bK').textContent}), entryPoint: 'main'}});
    const bg = dev.createBindGroup({layout: pipe.getBindGroupLayout(0), entries: [a, b, out].map((x, j) => ({binding: j, resource: {buffer: x}}))});
    const er = await dev.popErrorScope(); if (er) throw new Error(er.message);
    const enc = dev.createCommandEncoder(); pass(pipe, bg, 1)(enc); enc.copyBufferToBuffer(out, 0, rd, 0, ND * 12); dev.queue.submit([enc.finish()]);
    await rd.mapAsync(GPUMapMode.READ); const o = new Float32Array(rd.getMappedRange().slice(0)); rd.unmap();
    let diff = 0; for (let i = 0; i < ND * 3; i++) if (o[i] !== f32(LD.model[i])) diff++;
    LB.res = {err: maxErr(o), diff, name: LB.g.short};
    store('tensor.res', LB.res);
    $('bSt').innerHTML = S_.done(esc(LB.g.short));
    drawLive();
  } catch (e) { $('bSt').innerHTML = S_.broke + esc(e.message || e); }
  [a, b, out, rd].forEach(x => x.destroy()); LB.busy = false; $('bRun').removeAttribute('aria-disabled'); $('bRun').disabled = !LB.g;
}
$('bRun').textContent = S_.run;
$('bRun').addEventListener('click', runLive);
safe(drawLive);
initLive();
}
