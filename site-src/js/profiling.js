/* Chapter 9, Profiling and the roofline: the RTX 2080 Ti roofline with the course's kernels placed
   from recorded times and model FLOP/byte counts, an intensity calculator, an occupancy and
   latency-hiding model, a "which wall" quiz, a bar chart of distance to the roof, and a live
   WebGPU measurement of the reader's own bandwidth and FP32 peak. */
{
const {$, esc, nf, safe, seg, rec, recMeta, gpu, timeIt, pass, bars, store, lang} = G;
const RU = lang === 'ru';
const L = (en, ru) => RU ? ru : en;

/* Vendor peaks of the RTX 2080 Ti (stated as "about" in the text). */
const BW = 616e9, P32 = 13.4e12, T16 = 107e12, T32 = T16 / 2;
const PEAK = {fp32: P32, tc32: T32, tc16: T16};
const fmtF = v => v >= 1e12 ? nf(v / 1e12, v < 1e13 ? 2 : 1) + L(' TFLOP/s', ' Тфлоп/с') : nf(v / 1e9, v < 1e10 ? 1 : 0) + L(' GFLOP/s', ' Гфлоп/с');
const fmtB = v => v >= 1e12 ? nf(v / 1e12, 2) + L(' TB/s', ' ТБ/с') : nf(v / 1e9, 0) + L(' GB/s', ' ГБ/с');
const fmtAI = a => nf(a, a < 1 ? 2 : a < 10 ? 1 : 0);
const FPB = L('FLOP/B', 'флоп/байт');
const tagRec = () => `<span class="tag rec">${G.t('recorded')}</span>`, tagMod = () => `<span class="tag mod">${G.t('model')}</span>`, tagLive = () => `<span class="tag live">${G.t('live')}</span>`;

/* ---------- the course's kernels: recorded ms, model FLOP and bytes ---------- */
const FAM = {
  saxpy: {c: 'var(--hn)', ch: 1, n: L('saxpy', 'saxpy')},
  reduce: {c: 'var(--te)', ch: 5, n: L('reduction', 'редукция')},
  matmul: {c: 'var(--cu)', ch: 6, n: L('matrix product', 'умножение матриц')},
  tensor: {c: 'var(--vi)', ch: 7, n: L('tensor cores', 'тензорные ядра')},
  fusion: {c: 'var(--hs)', ch: 8, n: L('fusion', 'слияние')},
  attention: {c: 'var(--hp)', ch: 11, n: L('attention', 'attention')},
  transpose: {c: 'var(--mut)', ch: 4, n: L('transpose', 'транспонирование')}};
const GELU_F = 11;  // mul + add + GELU's 8 arithmetic ops + tanhf counted as one
function build() {
  const K = [], p2 = n => `2^${Math.log2(n)}`;
  const sx = rec('01-workers_saxpy', 'size');
  if (sx) [65536, sx[sx.length - 1].n].forEach(n => { const r = sx.find(x => x.n === n); if (r) K.push({id: 'saxpy' + n, fam: 'saxpy', name: `saxpy, n = ${p2(n)}`, ms: r.ms, F: 2 * n, Bmin: 12 * n, Biss: 12 * n, roof: 'fp32',
    fx: L('2n FLOP; 12n bytes: read x and y, write y.', '2n флоп; 12n байт: чтение x и y, запись y.')}); });
  const rd = rec('05-reduction_reduce', 'steps'), N = 2 ** 25;
  if (rd) rd.forEach(r => K.push({id: 'red' + r.step, fam: 'reduce', name: `${L('reduction', 'редукция')} ${r.step}: ${r.kernel}`, ms: r.ms, F: N, Bmin: 4 * N, Biss: 4 * N, roof: 'fp32',
    fx: L('N = 2^25 adds; 4N bytes read.', 'N = 2^25 сложений; 4N байт чтения.')}));
  const mm = rec('06-matmul_matmul', 'kernels'), n6 = 2048;
  const TS = {naive: 1, coalesced: 1, smem_tiles: 32, register_tiles: 64};
  if (mm) mm.forEach(r => { const t = TS[r.kernel]; K.push({id: 'mm_' + r.kernel, fam: 'matmul', name: `matmul ${r.kernel}, n = ${n6}`, ms: r.ms, F: 2 * n6 ** 3, Bmin: 12 * n6 ** 2, Biss: t ? 8 * n6 ** 3 / t + 4 * n6 ** 2 : 12 * n6 ** 2, roof: 'fp32',
    fx: L(`2n³ FLOP; compulsory 3·4n² bytes; as issued ${t ? (t === 1 ? '8n³ (each thread reads a row and a column)' : `8n³/${t} (tiles of ${t})`) : 'unknown, library code: compulsory used'}.`,
          `2n³ флоп; обязательных 3·4n² байт; по коду ${t ? (t === 1 ? '8n³ (каждый поток читает строку и столбец)' : `8n³/${t} (тайлы по ${t})`) : 'неизвестно, код библиотеки: взяты обязательные'}.`)}); });
  const tc = rec('07-tensor_tensor', 'gemm'), n7 = 4096;
  const TC = {sgemm_fp32: [12, 'fp32'], fp16_in_fp32_acc: [8, 'tc32'], fp16_in_fp16_acc: [6, 'tc16'], wmma_simple: [8, 'tc32']};
  if (tc) tc.forEach(r => { const d = TC[r.kernel]; if (!d) return; const bm = d[0] * n7 ** 2; K.push({id: 'tc_' + r.kernel, fam: 'tensor', name: `${r.kernel}, n = ${n7}`, ms: r.ms, F: 2 * n7 ** 3, Bmin: bm, Biss: r.kernel === 'wmma_simple' ? n7 ** 3 / 4 + 4 * n7 ** 2 : bm, roof: d[1],
    fx: L(`2n³ FLOP; compulsory ${d[0]}n² bytes (${d[0] === 12 ? 'FP32 in and out' : d[0] === 8 ? 'FP16 in, FP32 out' : 'FP16 in and out'})${r.kernel === 'wmma_simple' ? '; as issued n³/4 (16 × 16 tiles per warp)' : ''}.`,
          `2n³ флоп; обязательных ${d[0]}n² байт (${d[0] === 12 ? 'FP32 на входе и выходе' : d[0] === 8 ? 'FP16 на входе, FP32 на выходе' : 'FP16 на входе и выходе'})${r.kernel === 'wmma_simple' ? '; по коду n³/4 (тайлы 16 × 16 на варп)' : ''}.`)}); });
  const fu = rec('08-fusion_fusion', 'fusion');
  if (fu) { const r = fu[fu.length - 1], n = r.n;
    K.push({id: 'fu_un', fam: 'fusion', name: `${L('unfused, 3 kernels', 'без слияния, 3 ядра')}, n = ${p2(n)}`, ms: r.unfused_ms, F: GELU_F * n, Bmin: r.unfused_bytes, Biss: r.unfused_bytes, roof: 'fp32',
      fx: L(`about ${GELU_F}n FLOP (tanhf counted as one); 8 accesses of n floats (mul reads 2 and writes 1, add 2 and 1, gelu 1 and 1), as the program reports them.`, `около ${GELU_F}n флоп (tanhf за одну); 8 обращений к массивам по n float (mul читает 2 и пишет 1, add 2 и 1, gelu 1 и 1), как их выводит программа.`)});
    K.push({id: 'fu_f', fam: 'fusion', name: `${L('fused', 'слитое')}, n = ${p2(n)}`, ms: r.fused_ms, F: GELU_F * n, Bmin: r.fused_bytes, Biss: r.fused_bytes, roof: 'fp32',
      fx: L(`about ${GELU_F}n FLOP; 4 arrays of n floats.`, `около ${GELU_F}n флоп; 4 массива по n float.`)}); }
  const at = rec('11-attention_attention', 'attention'), D = 64;
  if (at) { const r = at[at.length - 1], Lq = r.L, F = 4 * Lq * Lq * D;
    K.push({id: 'at_n', fam: 'attention', name: `${L('attention, naive', 'attention, наивное')}, L = ${Lq}`, ms: r.naive_ms, F, Bmin: 16 * Lq * D + 28 * Lq * Lq, Biss: 16 * D * Lq * Lq + 24 * Lq * Lq + 4 * Lq * D, roof: 'fp32',
      fx: L('4L²d FLOP; compulsory: Q, K, V, O once plus the score matrix, written once and passed 6 more times (softmax and PV): 28L² bytes.', '4L²d флоп; обязательных: Q, K, V, O по разу и матрица оценок, записанная один раз и пройденная ещё 6 раз (softmax и PV): 28L² байт.')});
    K.push({id: 'at_f', fam: 'attention', name: `${L('attention, flash', 'attention, flash')}, L = ${Lq}`, ms: r.flash_ms, F, Bmin: 16 * Lq * D, Biss: 8 * Lq * D * (Lq / 64) + 8 * Lq * D, roof: 'fp32',
      fx: L('4L²d FLOP; compulsory Q, K, V, O once; as issued K and V are reloaded by each block of 64 queries.', '4L²d флоп; обязательных Q, K, V, O по разу; по коду K и V заново читает каждый блок из 64 запросов.')}); }
  const tr = rec('04-banks_banks', 'transpose'), n4 = 4096;
  if (tr) tr.forEach(r => K.push({id: 'tr_' + r.kernel, fam: 'transpose', name: `transpose ${r.kernel}, n = ${n4}`, ms: r.ms, F: 0, Bmin: 8 * n4 * n4, Biss: 8 * n4 * n4, roof: 'fp32',
    fx: L('0 FLOP; 8n² bytes: read and write n² floats. No point on the chart: its only roof is bandwidth.', '0 флоп; 8n² байт: чтение и запись n² float. На графике точки нет: её единственная крыша — пропускная способность.')}));
  return K;
}
const KS = build();
const byId = id => KS.find(k => k.id === id);
/* where a kernel sits: intensity, performance, roof, fraction, wall */
function place(k, mode) {
  const B = mode ? k.Biss : k.Bmin, t = k.ms / 1e3, P = PEAK[k.roof];
  if (!k.F) { const bw = B / t; return {ai: 0, perf: 0, bw, roof: BW, frac: bw / BW, side: 'mem', wall: bw / BW >= .6 ? 'mem' : 'low'}; }
  const ai = k.F / B, perf = k.F / t, roof = Math.min(P, BW * ai), side = BW * ai < P ? 'mem' : 'cmp', frac = perf / roof;
  return {ai, perf, bw: B / t, roof, frac, side, wall: frac >= .6 ? side : 'low', ridge: P / BW};
}

/* ---------- a roofline chart ---------- */
function roof(svg, cfg) {
  const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
  const nar = W < 520, ml = nar ? 46 : 72, mr = 10, mt = 14, mb = 42;
  const [x0, x1] = cfg.xr, [y0, y1] = cfg.yr, lx0 = Math.log2(x0), lx1 = Math.log2(x1), ly0 = Math.log10(y0), ly1 = Math.log10(y1);
  const X = v => ml + (Math.log2(v) - lx0) / (lx1 - lx0) * (W - ml - mr), Y = v => mt + (1 - (Math.log10(v) - ly0) / (ly1 - ly0)) * (H - mt - mb);
  let g = '';
  const xl = v => v < 1 ? '1/' + (1 / v) : v >= 1024 ? v / 1024 + 'K' : String(v);
  let xi = 0;
  for (let v = x0; v <= x1 * 1.001; v *= 4, xi++) { g += `<line x1="${X(v)}" x2="${X(v)}" y1="${mt}" y2="${H - mb}" stroke="var(--ln)" stroke-width="1"/>`; if (!nar || xi % 2 === 0) g += `<text class="ax" x="${X(v)}" y="${H - mb + 16}" text-anchor="${v === x0 ? 'start' : v * 4 > x1 * 1.001 ? 'end' : 'middle'}">${xl(v)}</text>`; }
  const yl = v => v >= 1e12 ? v / 1e12 + ' T' : v / 1e9 + ' G';
  for (let e = Math.ceil(ly0); e <= ly1; e++) { const v = 10 ** e; g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)" stroke-width="1"/><text class="ax" x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end">${yl(v)}</text>`; }
  g += `<text class="ax" x="${(ml + W - mr) / 2}" y="${H - 6}" text-anchor="middle">${nar ? L('FLOP per byte', 'флоп на байт') : L('arithmetic intensity, FLOP per byte of DRAM traffic', 'арифметическая интенсивность, флоп на байт трафика DRAM')}</text>`;
  if (!nar) g += `<text class="ax" transform="translate(12 ${(mt + H - mb) / 2}) rotate(-90)" text-anchor="middle">FLOP/s</text>`;
  cfg.ceil.forEach(c => {
    const top = Math.max(...c.peaks.map(p => p.v)), rTop = Math.min(x1, top / c.bw);
    const xs = Math.max(x0, y0 / c.bw);
    g += `<line x1="${X(xs)}" y1="${Y(c.bw * xs)}" x2="${X(rTop)}" y2="${Y(c.bw * rTop)}" stroke="${c.col}" stroke-width="2.5" ${c.dash ? 'stroke-dasharray="7 5"' : ''}/>`;
    const lxv = Math.max(xs * 2, Math.min(rTop / 8, x0 * 4)), ang = Math.atan2(Y(c.bw * lxv * 2) - Y(c.bw * lxv), X(lxv * 2) - X(lxv)) * 180 / Math.PI;
    g += `<text x="${X(lxv)}" y="${Y(c.bw * lxv) - 8}" transform="rotate(${ang} ${X(lxv)} ${Y(c.bw * lxv) - 8})" class="lb" style="font-size:13px;fill:${c.col};font-weight:600">${esc(c.bl)}</text>`;
    c.peaks.forEach(p => {
      const r = p.v / c.bw; if (r > x1) return;
      g += `<line x1="${X(r)}" y1="${Y(p.v)}" x2="${X(x1)}" y2="${Y(p.v)}" stroke="${p.col || c.col}" stroke-width="2.5" ${p.dash || c.dash ? 'stroke-dasharray="7 5"' : ''}/>`;
      g += `<text class="lb" x="${W - mr - 4}" y="${Y(p.v) + (p.dash ? 15 : -6)}" text-anchor="end" style="font-size:13px;fill:${p.col || c.col};font-weight:600">${esc(p.l)}</text>`;
      if (p.ridge) g += `<circle cx="${X(r)}" cy="${Y(p.v)}" r="3.5" fill="${p.col || c.col}"/>`;
    });
  });
  (cfg.pts || []).forEach(p => {
    if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) return;
    g += `<g data-id="${p.id}" style="cursor:pointer"><title>${esc(p.tip)}</title><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${p.sel ? 9 : 6}" fill="${p.col}" stroke="${p.sel ? 'var(--ink)' : 'var(--s2)'}" stroke-width="${p.sel ? 3 : 1.5}" opacity="${p.dim ? .35 : 1}"/></g>`;
  });
  const s = (cfg.pts || []).find(p => p.sel && p.x >= x0 && p.x <= x1);
  if (s) { const x = X(s.x), y = Y(s.y), right = x < W * .6; g += `<text x="${right ? x + 14 : x - 14}" y="${y + 4}" text-anchor="${right ? 'start' : 'end'}" style="font-size:13px;font-weight:600;paint-order:stroke;stroke:var(--s2);stroke-width:4px">${esc(s.lab)}</text>`; }
  svg.innerHTML = g;
}
const CEIL_2080 = (dash, col) => [{bw: BW, col: col || 'var(--ink)', dash, bl: L('DRAM ≈ 616 GB/s', 'DRAM ≈ 616 ГБ/с'),
  peaks: [{v: T16, l: L('tensor, FP16 acc. ≈ 107 T', 'тензорные, FP16-накопл. ≈ 107 T'), col: col || 'var(--vi)', ridge: 1}, {v: T32, l: L('tensor, FP32 acc. ≈ 54 T', 'тензорные, FP32-накопл. ≈ 54 T'), col: col || 'var(--vi)', dash: 1}, {v: P32, l: L('FP32 ≈ 13.4 T', 'FP32 ≈ 13,4 T'), col: col || 'var(--cu)', ridge: 1}]}];

/* ---------- hero ---------- */
const H = {id: 'mm_register_tiles', mode: 0};
if (!byId(H.id) && KS.length) H.id = KS[0].id;
function drawHero() {
  const k = byId(H.id); if (!k) return;
  const p = place(k, H.mode), fam = FAM[k.fam];
  roof($('hG'), {xr: [1 / 16, 4096], yr: [1e10, 3e14], ceil: CEIL_2080(0),
    pts: KS.filter(x => x.F).map(x => { const q = place(x, H.mode); return {id: x.id, x: q.ai, y: q.perf, col: FAM[x.fam].c, sel: x.id === H.id, lab: x.name, tip: `${x.name}: ${fmtAI(q.ai)} ${FPB}, ${fmtF(q.perf)}`}; })});
  $('hK').innerHTML = (k.F ? [[fmtAI(p.ai), L('FLOP per byte', 'флоп на байт')], [fmtF(p.perf), L('achieved', 'достигнуто')], [fmtB(p.bw), L('bytes per second, this model', 'байт в секунду, эта модель')], [nf(p.frac * 100) + '%', L('of the roof at this intensity', 'от крыши при этой интенсивности')]]
    : [['0', L('FLOP', 'флоп')], [fmtB(p.bw), L('bytes per second', 'байт в секунду')], [nf(p.frac * 100) + '%', L('of DRAM peak', 'от пика DRAM')], [nf(k.ms, 3) + L(' ms', ' мс'), L('recorded time', 'записанное время')]]).map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  const w = $('hW');
  const above = k.F && p.frac > 1.2;
  w.className = 'wall ' + (above ? 'low' : p.wall);
  w.innerHTML = above ? L('<b>Above the DRAM roof.</b> With this byte count the kernel would need more bandwidth than DRAM has: caches served many of the reloads the model counts. Switch to "compulsory".', '<b>Выше крыши DRAM.</b> С таким счётом байтов ядру нужна была бы пропускная способность больше, чем у DRAM: многие повторные чтения, которые считает модель, обслужили кэши. Переключите на «обязательные».')
    : p.wall === 'mem' ? L('<b>Memory wall.</b> The kernel moves bytes close to the DRAM limit. Only fewer bytes make it faster.', '<b>Стена памяти.</b> Ядро гонит байты близко к пределу DRAM. Ускорить его можно, только уменьшив число байтов.')
    : p.wall === 'cmp' ? L('<b>Compute wall.</b> The kernel runs close to the peak of its units. Only faster units or fewer operations help.', '<b>Стена вычислений.</b> Ядро работает близко к пику своих блоков. Помогут только более быстрые блоки или меньше операций.')
    : L(`<b>Below both walls.</b> The roof here is ${p.side === 'mem' ? 'the DRAM slope' : 'the peak of the units'}, and the kernel reaches a small part of it: it is mostly waiting, on latency, launches, poor access patterns or more traffic than the model counts.`,
        `<b>Ниже обеих стен.</b> Крыша здесь — ${p.side === 'mem' ? 'наклон DRAM' : 'пик вычислительных блоков'}, а ядро достигает малой её части: оно в основном ждёт — задержек, запусков, неудачного доступа к памяти или трафика больше, чем считает модель.`);
  $('hT').innerHTML = `${L('Chapter', 'Глава')} ${fam.ch}. ${L('Recorded time', 'Записанное время')} ${nf(k.ms, k.ms < 1 ? 4 : 3)} ${L('ms', 'мс')}. ${esc(k.fx)}`;
}
safe(() => {
  if (!KS.length) return;
  const fams = Object.keys(FAM).filter(f => KS.some(k => k.fam === f));
  $('hS').innerHTML = fams.map(f => `<optgroup label="${esc(FAM[f].n)} · ${L('chapter', 'глава')} ${FAM[f].ch}">${KS.filter(k => k.fam === f).map(k => `<option value="${k.id}"${k.id === H.id ? ' selected' : ''}>${esc(k.name)}</option>`).join('')}</optgroup>`).join('');
  $('hS').addEventListener('change', e => { H.id = e.target.value; drawHero(); });
  seg($('hM'), [L('compulsory', 'обязательные'), L('as issued, no cache', 'по коду, без кэша')], 0, i => { H.mode = i; drawHero(); });
  $('hL').innerHTML = `${tagRec()} ${L('times', 'время')} · ${tagMod()} ${L('FLOP and bytes', 'флоп и байты')} · ${L('ceilings: vendor peaks', 'потолки: пики по спецификации')} · ${esc((recMeta('06-matmul_matmul') || {}).device || '')}`;
  $('hLg').innerHTML = fams.filter(f => f !== 'transpose').map(f => `<span><i style="background:${FAM[f].c}"></i>${esc(FAM[f].n)} (${FAM[f].ch})</span>`).join('');
  $('hG').addEventListener('click', e => { const t = e.target.closest('[data-id]'); if (t) { H.id = t.dataset.id; $('hS').value = H.id; drawHero(); } });
  new ResizeObserver(() => safe(drawHero)).observe($('hF'));
});

/* ---------- predict and ridge numbers ---------- */
safe(() => {
  const ai = 10 / 4, rr = P32 / BW;
  $('pA').textContent = nf(ai, 1); $('pR').textContent = fmtF(BW * ai) + ' (' + L('model', 'модель') + ')'; $('pX').textContent = nf(rr * 4, 0);
  const s8 = (rec('05-reduction_reduce', 'steps') || []).find(r => r.step === 8);
  $('pT').textContent = s8 ? `${nf(s8.ms, 4)} ${L('ms', 'мс')}` : '—';
  $('aR').textContent = nf(rr, 1);
  $('rK').innerHTML = [[nf(P32 / BW, 1), L('FP32 cores', 'ядра FP32')], [nf(T32 / BW, 0), L('tensor cores, FP32 accumulation', 'тензорные ядра, накопление в FP32')], [nf(T16 / BW, 0), L('tensor cores, FP16 accumulation', 'тензорные ядра, накопление в FP16')]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  const fu = rec('08-fusion_fusion', 'fusion');
  if (fu) { const r = fu[fu.length - 1], x = r.unfused_ms / r.fused_ms, m = r.unfused_bytes / r.fused_bytes;
    $('tR').textContent = x > m * 1.05 ? L(`The recorded ratio at the largest size is ${nf(x, 2)}, more than the model's ${nf(m, 2)}: the three separate kernels also reach a lower fraction of the bandwidth than the fused one, and pay for two more launches.`, `Записанное отношение на самом большом размере — ${nf(x, 2)}, больше модельных ${nf(m, 2)}: три отдельных ядра ещё и достигают меньшей доли пропускной способности, чем слитое, и платят за два лишних запуска.`)
      : L(`The recorded ratio at the largest size is ${nf(x, 2)}, against the model's ${nf(m, 2)}.`, `Записанное отношение на самом большом размере — ${nf(x, 2)}, против модельных ${nf(m, 2)}.`); }
});

/* ---------- intensity calculator ---------- */
const OPS = [
  {n: 'c = a + b', f: n => n, b: (n, s) => 3 * n * s, r: [10, 28], v: 24},
  {n: 'saxpy', f: n => 2 * n, b: (n, s) => 3 * n * s, r: [10, 28], v: 24},
  {n: L('sum', 'сумма'), f: n => n, b: (n, s) => n * s, r: [10, 28], v: 25},
  {n: 'gelu(x·w + b)', f: n => GELU_F * n, b: (n, s) => 4 * n * s, r: [10, 28], v: 24},
  {n: L('matrix product', 'умножение матриц'), f: n => 2 * n ** 3, b: (n, s) => 3 * n * n * s, r: [5, 14], v: 11, mm: 1},
  {n: 'attention, d = 64', f: n => 4 * n * n * 64, b: (n, s) => 4 * n * 64 * s, r: [8, 16], v: 13, mm: 1}];
const A = {o: 4, p: 0};
function drawAI() {
  const o = OPS[A.o], k = +$('aN').value, n = 2 ** k, s = A.p ? 2 : 4, F = o.f(n), B = o.b(n, s), ai = F / B;
  const P = A.p && o.mm ? T16 : P32, ridge = P / BW, tMin = Math.max(F / P, B / BW);
  $('aNl').textContent = o.mm ? (A.o === 5 ? L('sequence length L', 'длина последовательности L') : L('matrix size n', 'размер матрицы n')) : L('elements n', 'элементов n');
  $('aNv').textContent = nf(n);
  $('aK').innerHTML = [[fmtAI(ai), L('FLOP per byte', 'флоп на байт')], [nf(ridge, 0), L('ridge of the units used', 'точка перегиба этих блоков')], [ai < ridge ? L('memory', 'память') : L('compute', 'вычисления'), L('the bound', 'ограничение')],
    [tMin < 1e-3 ? nf(tMin * 1e6, 1) + L(' µs', ' мкс') : nf(tMin * 1e3, 2) + L(' ms', ' мс'), L('fastest possible on an RTX 2080 Ti', 'быстрее нельзя на RTX 2080 Ti')]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  $('aT').textContent = (o.mm ? L(`Compulsory bytes only: two inputs and one output${A.o === 5 ? ' (Q, K, V, O)' : ''}. Intensity grows with size, so large problems are compute-bound. ${A.p ? 'FP16 counted at the tensor-core peak with FP16 accumulation.' : 'FP32 counted at the CUDA-core peak.'}`, `Только обязательные байты: два входа и выход${A.o === 5 ? ' (Q, K, V, O)' : ''}. Интенсивность растёт с размером, поэтому большие задачи упираются в вычисления. ${A.p ? 'FP16 считается по пику тензорных ядер с накоплением в FP16.' : 'FP32 считается по пику ядер CUDA.'}`)
    : L(`Intensity does not depend on n: an elementwise operation is memory-bound at any size. ${A.p ? 'Halving the bytes with FP16 doubles the intensity and halves the time.' : ''} Arithmetic counted at the FP32 peak.`, `Интенсивность не зависит от n: поэлементная операция упирается в память при любом размере. ${A.p ? 'FP16 вдвое уменьшает байты, вдвое поднимает интенсивность и вдвое сокращает время.' : ''} Арифметика считается по пику FP32.`));
}
safe(() => {
  const setRange = () => { const o = OPS[A.o], el = $('aN'); el.min = o.r[0]; el.max = o.r[1]; el.value = o.v; };
  seg($('aP'), OPS.map(o => esc(o.n)), A.o, i => { A.o = i; setRange(); drawAI(); });
  seg($('aPr'), ['FP32', 'FP16'], 0, i => { A.p = i; drawAI(); });
  $('aN').addEventListener('input', drawAI);
  setRange(); drawAI();
});

/* ---------- occupancy and latency hiding ---------- */
const BS = [32, 64, 128, 256, 512, 1024];
function drawOcc() {
  const bs = BS[+$('oB').value], rg = +$('oR').value, sm = +$('oS').value, ilp = +$('oI').value, lat = +$('oL').value;
  $('oBv').textContent = bs; $('oRv').textContent = rg; $('oSv').textContent = sm + L(' KB', ' КБ'); $('oIv').textContent = ilp; $('oLv').textContent = lat + L(' ns', ' нс');
  const wpb = bs / 32, rpw = Math.ceil(rg * 32 / 256) * 256;
  const lim = [[Math.floor(32 / wpb), L('warp slots (32 per SM)', 'места для варпов (32 на SM)')], [16, L('block slots (16 per SM)', 'места для блоков (16 на SM)')], [Math.floor(65536 / (rpw * wpb)), L('registers (65,536 per SM)', 'регистры (65 536 на SM)')]];
  if (sm > 0) lim.push([Math.floor(64 / sm), L('shared memory (64 KB per SM)', 'общая память (64 КБ на SM)')]);
  const m = lim.reduce((a, b) => b[0] < a[0] ? b : a), blocks = m[0], warps = blocks * wpb;
  const inflight = warps * 32 * ilp * 4, bw = Math.min(BW, 68 * inflight / (lat * 1e-9)), need = BW * lat * 1e-9 / 68;
  $('oK').innerHTML = [[`${warps} / 32`, L('warps per SM', 'варпов на SM')], [nf(warps / 32 * 100) + '%', L('occupancy', 'занятость')], [nf(inflight / 1000, 1) + L(' KB', ' КБ'), L(`in flight per SM; ${nf(need / 1000, 1)} KB needed`, `в пути на SM; нужно ${nf(need / 1000, 1)} КБ`)]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('');
  bars($('oBar'), [{label: L('sustainable', 'достижимо'), value: bw, cls: bw >= BW * .99 ? 'lo' : '', text: fmtB(bw)}, {label: L('DRAM peak', 'пик DRAM'), value: BW, cls: 'md', text: fmtB(BW)}], BW);
  $('oT').textContent = (blocks === 0 ? L('The block does not fit on an SM at all: the launch would fail. ', 'Блок вообще не помещается на SM: запуск завершится ошибкой. ')
    : L(`${blocks} block${blocks === 1 ? '' : 's'} per SM, limited by ${m[1]}. `, `${blocks} ${blocks === 1 ? 'блок' : blocks < 5 ? 'блока' : 'блоков'} на SM, предел — ${m[1]}. `))
    + (bw >= BW * .99 ? L('Enough bytes are in flight to cover the latency: the kernel can reach the memory roof.', 'В пути достаточно байтов, чтобы покрыть задержку: ядро может дойти до крыши памяти.')
      : L('Too few bytes in flight: the kernel waits on latency and stays below the memory roof. Raise the occupancy or the loads per thread.', 'Байтов в пути мало: ядро ждёт задержку и остаётся ниже крыши памяти. Поднимите занятость или число загрузок на поток.'));
}
safe(() => { ['oB', 'oR', 'oS', 'oI', 'oL'].forEach(id => $(id).addEventListener('input', drawOcc)); drawOcc(); });

/* ---------- quiz ---------- */
const QZ = ['red8', 'tc_sgemm_fp32', 'mm_naive', 'saxpy65536', 'tc_fp16_in_fp16_acc', 'fu_f'];
const QA = {mem: 'a', cmp: 'b', low: 'c'};
function drawQuiz() {
  const saved = store('profiling.quiz') || {};
  const items = QZ.map(byId).filter(Boolean);
  $('qZ').innerHTML = items.map(k => {
    const p = place(k, 0);
    return `<div class="panel" data-q="${k.id}"><h3>${esc(k.name)}</h3><div class="m">${tagRec()} ${nf(k.ms, k.ms < 1 ? 4 : 3)} ${L('ms', 'мс')} · ${tagMod()} ${fmtAI(p.ai)} ${FPB} · ${L('chapter', 'глава')} ${FAM[k.fam].ch}</div>
      <div class="opts"><button class="btn" data-o="a"><b>A</b>${L('memory bandwidth', 'пропускная способность памяти')}</button><button class="btn" data-o="b"><b>B</b>${L('compute', 'вычисления')}</button><button class="btn" data-o="c"><b>C</b>${L('neither: it is mostly waiting', 'ни то ни другое: оно в основном ждёт')}</button></div>
      <div class="ans" hidden></div></div>`;
  }).join('');
  const answer = (box, o, save) => {
    const k = byId(box.dataset.q), p = place(k, 0), right = QA[p.wall];
    box.querySelectorAll('.opts .btn').forEach(b => { b.classList.toggle('on', b.dataset.o === o); b.classList.toggle('right', b.dataset.o === right); b.classList.toggle('wrong', b.dataset.o === o && o !== right); });
    const a = box.querySelector('.ans'); a.hidden = false;
    a.innerHTML = `<b>${o === right ? G.t('right') : G.t('notQuite')}</b> ` + L(`${fmtF(p.perf)} at ${fmtAI(p.ai)} FLOP/B, where the roof is ${fmtF(p.roof)} (${p.side === 'mem' ? 'the DRAM slope' : 'the peak of its units'}): ${nf(p.frac * 100)}% of it.`,
      `${fmtF(p.perf)} при ${fmtAI(p.ai)} флоп/байт, где крыша — ${fmtF(p.roof)} (${p.side === 'mem' ? 'наклон DRAM' : 'пик его блоков'}): ${nf(p.frac * 100)}% от неё.`)
      + ' ' + (p.wall === 'low' ? (k.fam === 'saxpy' ? L('With so few elements the launch and the latency of the first loads dominate; the GPU is far from busy.', 'При так малом числе элементов главное — запуск и задержка первых загрузок; видеокарта далеко не загружена.') : L('The compulsory count puts it on the compute side, yet it is far below the peak: it reloads from memory much more than the compulsory bytes. Switch the chart to "as issued".', 'По обязательным байтам оно на стороне вычислений, но далеко ниже пика: оно перечитывает из памяти гораздо больше обязательного. Переключите график на «по коду».'))
        : p.wall === 'mem' ? L('Only fewer bytes would make it faster.', 'Ускорить его можно, только уменьшив число байтов.') : L('Only faster units or fewer operations would make it faster.', 'Ускорить его могут только более быстрые блоки или меньше операций.'));
    if (save) { const s = store('profiling.quiz') || {}; s[k.id] = o; store('profiling.quiz', s); }
    const s = store('profiling.quiz') || {}, done = items.filter(x => s[x.id]), ok = done.filter(x => s[x.id] === QA[place(x, 0).wall]);
    $('qS').textContent = done.length ? L(`${ok.length} of ${done.length} answered right so far.`, `Пока верно ${ok.length} из ${done.length}.`) : '';
  };
  $('qZ').querySelectorAll('[data-q]').forEach(box => {
    box.querySelector('.opts').addEventListener('click', e => { const b = e.target.closest('.btn'); if (b) answer(box, b.dataset.o, true); });
    if (saved[box.dataset.q]) answer(box, saved[box.dataset.q], false);
  });
}
safe(drawQuiz);

/* ---------- recorded: distance to the roof ---------- */
safe(() => {
  if (!KS.length) return;
  const it = KS.map(k => ({k, p: place(k, 0)}));
  const mx = Math.max(1, ...it.map(x => x.p.frac));
  $('bL').innerHTML = `${tagRec()} ${L('time', 'время')} · ${tagMod()} ${L('compulsory bytes and FLOP: percent of the roof at each kernel\'s intensity', 'обязательные байты и флоп: процент от крыши при интенсивности каждого ядра')}`;
  bars($('bB'), it.map(({k, p}) => ({label: `<span title="${esc(k.name)}">${esc(k.fam === 'saxpy' ? k.name.replace(', n = ', ' ') : k.name.replace(/, [nL] = .*/, '').replace(/:.*/, ''))}</span>`, value: p.frac, cls: p.frac >= .6 ? 'lo' : '', text: nf(p.frac * 100) + '%'})), mx);
  const over = it.filter(x => x.p.frac > 1).map(x => x.k.name);
  $('bT').textContent = L(`Teal: within 60% of the roof. Transposes are measured against DRAM bandwidth alone, since they do no arithmetic.${over.length ? ` Above 100%: ${over.join('; ')}. The ceiling is a vendor figure at the rated boost clock, and the card ran faster than that.` : ''}`,
    `Бирюзовые: не меньше 60% от крыши. Транспонирование сравнивается только с пропускной способностью DRAM, ведь арифметики в нём нет.${over.length ? ` Выше 100%: ${over.join('; ')}. Потолок — число из спецификации при номинальной частоте, а карта работала быстрее.` : ''}`);
});

/* ---------- live: your roofline ---------- */
const NV4 = 1 << 22, FMA_T = 256 * 1024, ITERS = 2048;
const COPY = '@group(0) @binding(0) var<storage, read> a: array<vec4f>;\n@group(0) @binding(1) var<storage, read_write> b: array<vec4f>;\n@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) g: vec3u) { b[g.x] = a[g.x]; }';
const FMA = $('vK').textContent.replace('ITERS', `${ITERS}u`);
const V = {g: null, res: store('profiling.res'), busy: false};
function drawLive() {
  const r = V.res, ceil = CEIL_2080(1, 'var(--mut)');
  ceil[0].peaks = ceil[0].peaks.filter(p => p.v === P32);
  if (r) ceil.push({bw: r.bw, col: 'var(--cu)', bl: L(`yours ≈ ${fmtB(r.bw)}`, `ваша ≈ ${fmtB(r.bw)}`), peaks: [{v: r.fp, l: L(`yours, FP32 ≈ ${fmtF(r.fp)}`, `ваша, FP32 ≈ ${fmtF(r.fp)}`), ridge: 1}]});
  roof($('yG'), {xr: [1 / 16, 256], yr: [1e9, 3e13], ceil});
  $('yL').innerHTML = r ? `${tagLive()} ${L('Your GPU', 'Ваша видеокарта')}: ${esc(r.name)} · ${L('dashed: RTX 2080 Ti, vendor peaks', 'пунктир: RTX 2080 Ti, пики по спецификации')}` : `${tagMod()} ${L('RTX 2080 Ti, vendor peaks; run the measurement to add yours', 'RTX 2080 Ti, пики по спецификации; запустите замер, чтобы добавить свою')}`;
  $('yK').innerHTML = r ? [[fmtB(r.bw), L('copy bandwidth', 'пропускная способность копии')], [fmtF(r.fp), L('FP32 FMA rate', 'темп FMA в FP32')], [nf(r.fp / r.bw, 1), L('your ridge, FLOP per byte', 'ваша точка перегиба, флоп на байт')]].map(a => `<div><b>${a[0]}</b>${a[1]}</div>`).join('') : '';
  $('yT').textContent = r ? L(`On your GPU a kernel needs about ${nf(r.fp / r.bw, 0)} FLOP per byte to stop being memory-bound; the RTX 2080 Ti needs about ${nf(P32 / BW, 0)}.`, `На вашей видеокарте ядру нужно около ${nf(r.fp / r.bw, 0)} флоп на байт, чтобы перестать упираться в память; RTX 2080 Ti — около ${nf(P32 / BW, 0)}.`) : '';
}
async function initLive() {
  const g = await gpu($('vSt')); if (!g) return;
  const mk = code => g.dev.createComputePipeline({layout: 'auto', compute: {module: g.dev.createShaderModule({code}), entryPoint: 'main'}});
  V.g = {...g, copy: mk(COPY), fma: mk(FMA), short: g.info.description || g.info.vendor || g.name};
  $('vRun').disabled = false;
}
async function runLive() {
  if (!V.g || V.busy) return;
  V.busy = true; $('vRun').disabled = true;
  const {dev} = V.g, nv = Math.min(NV4, Math.floor(V.g.limits.maxStorageBufferBindingSize / 16));
  const a = dev.createBuffer({size: nv * 16, usage: GPUBufferUsage.STORAGE}), b = dev.createBuffer({size: nv * 16, usage: GPUBufferUsage.STORAGE}), o = dev.createBuffer({size: FMA_T * 16, usage: GPUBufferUsage.STORAGE});
  try {
    $('vSt').innerHTML = L('<b>Measuring:</b> bandwidth…', '<b>Идёт замер:</b> пропускная способность…');
    const bgc = dev.createBindGroup({layout: V.g.copy.getBindGroupLayout(0), entries: [{binding: 0, resource: {buffer: a}}, {binding: 1, resource: {buffer: b}}]});
    const tc = await timeIt(dev, pass(V.g.copy, bgc, Math.ceil(nv / 256)));
    $('vPr').style.width = '50%';
    $('vSt').innerHTML = L('<b>Measuring:</b> FP32 peak…', '<b>Идёт замер:</b> пик FP32…');
    const bgf = dev.createBindGroup({layout: V.g.fma.getBindGroupLayout(0), entries: [{binding: 0, resource: {buffer: o}}]});
    const tf = await timeIt(dev, pass(V.g.fma, bgf, FMA_T / 256));
    $('vPr').style.width = '100%';
    V.res = {name: V.g.short, bw: 2 * nv * 16 / tc, fp: FMA_T * ITERS * 32 / tf};
    store('profiling.res', V.res); drawLive();
    $('vSt').innerHTML = L(`<b>Done.</b> Measured on: ${esc(V.g.short)}. The result is saved in this browser.`, `<b>Готово.</b> Замер на: ${esc(V.g.short)}. Результат сохранён в этом браузере.`);
  } catch (e) { $('vSt').innerHTML = L('<b>The measurement stopped:</b> ', '<b>Замер прервался:</b> ') + esc(e.message || e); }
  a.destroy(); b.destroy(); o.destroy(); V.busy = false; $('vRun').disabled = !V.g;
}
$('vRun').textContent = L('Measure both ceilings', 'Измерить оба потолка');
$('vRun').addEventListener('click', runLive);
new ResizeObserver(() => safe(drawLive)).observe($('yF'));
initLive();
}
